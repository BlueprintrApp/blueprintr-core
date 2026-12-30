import assert from 'node:assert/strict';
import test from 'node:test';
import { getCreatePlan, isProjectName, listStarters, packagesForExtras } from '../src/create.js';
import { COMMAND_EXECUTABLES } from '../src/install.js';
import { getAddPlans, getDeepUpdatePlan, getOverride, rangeFor } from '../src/upgrade.js';

const SAFE_ARGUMENT = /^[A-Za-z0-9@._~^+/=:-]+$/;
const MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'];

for (const [declared, expected] of [
  ['^1.2.0', '^2.0.0'],
  ['~1.2.0', '~2.0.0'],
  ['1.2.0', '2.0.0'],
  ['>=1', null],
  ['*', null],
  ['latest', null],
  ['workspace:*', null],
  ['npm:other@1.0.0', null],
  [undefined, null],
]) {
  test(`${declared} becomes ${expected}`, () => {
    assert.equal(rangeFor(declared, '2.0.0'), expected);
  });
}

test('one command takes all packages of a kind', () => {
  const packages = [
    { name: 'react', version: '^19.0.0' },
    { name: 'react-dom', version: '^19.0.0' },
    { name: 'mkdirp', version: '3.0.1' },
    { name: 'vitest', dev: true },
  ];
  const commands = (manager) => getAddPlans({ manager, packages }).map(({ display }) => display);

  assert.deepEqual(commands('npm'), [
    'npm install react@^19.0.0 react-dom@^19.0.0',
    'npm install --save-exact mkdirp@3.0.1',
    'npm install --save-dev vitest',
  ]);
  assert.deepEqual(commands('pnpm'), [
    'pnpm add react@^19.0.0 react-dom@^19.0.0 mkdirp@3.0.1',
    'pnpm add --save-dev vitest',
  ]);
  assert.equal(commands('yarn')[1], 'yarn add --dev vitest');
  assert.equal(commands('bun')[1], 'bun add --dev vitest');
});

test('refuses names and versions that are not plain', () => {
  for (const item of [
    { name: '--global' },
    { name: 'a b' },
    { name: 'zod', version: '1.0.0 && x' },
    { name: 'zod', version: 'latest' },
    { name: 'zod', version: '1.0' },
  ]) {
    assert.throws(() => getAddPlans({ manager: 'npm', packages: [item] }), { statusCode: 400 });
  }
});

test('renews deep packages where the manager can', () => {
  const plan = (manager, yarn) =>
    getDeepUpdatePlan({ manager, yarn, names: ['minimist', 'minimist'] })?.display ?? null;

  assert.equal(plan('npm'), 'npm update minimist');
  assert.equal(plan('pnpm'), 'pnpm update --depth 100 minimist');
  assert.equal(plan('yarn', 'berry'), 'yarn up --recursive minimist');
  assert.equal(plan('yarn', 'classic'), null);
  assert.equal(plan('bun'), null);
  assert.equal(getDeepUpdatePlan({ manager: 'npm', names: [] }), null);
});

test('writes the lines that force a version, for each manager', () => {
  const lines = (manager) => getOverride({ manager, name: 'minimist', from: '0.0.8', to: '0.2.4' });

  assert.deepEqual(lines('npm'), {
    file: 'package.json',
    snippet: '"overrides": {\n  "minimist@0.0.8": "0.2.4"\n}',
  });
  assert.deepEqual(lines('pnpm'), {
    file: 'pnpm-workspace.yaml',
    snippet: "overrides:\n  'minimist@0.0.8': '0.2.4'",
  });
  assert.match(lines('yarn').snippet, /"resolutions": \{\n {2}"minimist": "0\.2\.4"/);
});

test('every starter has a plain command for every manager', () => {
  for (const { id } of listStarters()) {
    for (const manager of MANAGERS) {
      const plan = getCreatePlan({ starter: id, name: 'my-app', manager });
      assert.ok(COMMAND_EXECUTABLES.includes(plan.command), plan.display);
      assert.ok(plan.args.includes('my-app'), plan.display);
      assert.ok(
        plan.args.every((argument) => SAFE_ARGUMENT.test(argument)),
        plan.display,
      );
    }
  }
  assert.equal(
    getCreatePlan({ starter: 'react', name: 'shop', manager: 'pnpm' }).display,
    'pnpm dlx create-vite@latest shop --template react-ts --no-interactive',
  );
});

test('refuses unknown starters and extras, and names that are paths or options', () => {
  assert.throws(() => getCreatePlan({ starter: 'cobol', name: 'a' }), { code: 'UNKNOWN_STARTER' });
  assert.throws(() => packagesForExtras(['nope']), { code: 'UNKNOWN_EXTRA' });
  for (const name of ['../a', '-a', 'A', 'a b', 'a/b', '', '1a', undefined]) {
    assert.equal(isProjectName(name), false);
    assert.throws(() => getCreatePlan({ starter: 'next', name }), { code: 'INVALID_PROJECT_NAME' });
  }
});

test('extras bring their companions once', () => {
  assert.deepEqual(packagesForExtras(['drizzle', 'zod', 'zod']), [
    { name: 'drizzle-orm', dev: false },
    { name: 'drizzle-kit', dev: true },
    { name: 'zod', dev: false },
  ]);
});
