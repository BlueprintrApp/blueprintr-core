import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compareWithManifest, onlyPublic, readLockfile } from '../src/lockfile.js';

const saved = (name) => readFile(new URL(`./lockfiles/${name}`, import.meta.url), 'utf8');
/** What a YAML reader makes of the saved files. Core has none of its own. */
const asObject = async (name) => JSON.parse(await saved(`${name}.json`));

const from = (name, version, more = {}) => ({
  version,
  resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`,
  ...more,
});
const npm = (packages, more = {}) =>
  readLockfile(
    new Map([
      [
        'package-lock.json',
        JSON.stringify({ name: 'shop', lockfileVersion: 3, packages, ...more }),
      ],
    ]),
  );

const via = (name, version) => ({ via: { name, version } });
/** One small project, installed with every package manager. The files are what those tools wrote. */
const SHOP = [
  { name: '@hono/zod-validator', version: '0.4.1', direct: true, dev: false },
  { name: 'ansi-styles', version: '4.3.0', direct: false, dev: true, ...via('chalk', '4.1.2') },
  { name: 'chalk', version: '4.1.2', direct: true, dev: true },
  {
    name: 'color-convert',
    version: '2.0.1',
    direct: false,
    dev: true,
    ...via('ansi-styles', '4.3.0'),
  },
  {
    name: 'color-name',
    version: '1.1.4',
    direct: false,
    dev: true,
    ...via('color-convert', '2.0.1'),
  },
  {
    name: 'has-flag',
    version: '4.0.0',
    direct: false,
    dev: true,
    ...via('supports-color', '7.2.0'),
  },
  { name: 'hono', version: '4.6.0', direct: true, dev: false },
  { name: 'minimist', version: '0.0.8', direct: false, dev: false, ...via('mkdirp', '0.5.1') },
  { name: 'mkdirp', version: '0.5.1', direct: true, dev: false },
  { name: 'supports-color', version: '7.2.0', direct: false, dev: true, ...via('chalk', '4.1.2') },
  { name: 'zod', version: '3.23.8', direct: true, dev: false },
];

const YAML = ['pnpm-lock-9.yaml', 'pnpm-lock-6.yaml', 'yarn-berry.lock'];
for (const [who, file, name, manager, unsure] of [
  ['npm', 'package-lock.json', 'package-lock.json', 'npm', []],
  ['pnpm 9 and newer', 'pnpm-lock-9.yaml', 'pnpm-lock.yaml', 'pnpm', ['@hono']],
  ['pnpm 8', 'pnpm-lock-6.yaml', 'pnpm-lock.yaml', 'pnpm', ['@hono']],
  ['Yarn 1', 'yarn-1.lock', 'yarn.lock', 'yarn', []],
  ['Yarn 2 and newer', 'yarn-berry.lock', 'yarn.lock', 'yarn', ['@hono']],
  ['Bun', 'bun.lock', 'bun.lock', 'bun', []],
]) {
  test(`every manager gives the same list: ${who}`, async () => {
    const manifest = await saved('package.json');
    const parsed = YAML.includes(file) ? await asObject(file) : undefined;
    const list = await readLockfile(
      new Map([
        [name, await saved(file)],
        ['package.json', manifest],
      ]),
      { parseYaml: () => parsed },
    );
    assert.equal(list.manager, manager);
    assert.deepEqual(list.unsure, unsure);
    assert.deepEqual(list.leftOut, []);
    assert.deepEqual(list.packages, SHOP);
    assert.deepEqual(compareWithManifest(list, JSON.parse(manifest)), { missing: [], extra: [] });
  });
}

test('names what package.json and the lockfile disagree about', async () => {
  const list = await npm({
    '': { dependencies: { zod: '^4.0.0', old: '1' } },
    'node_modules/zod': from('zod', '4.6.7'),
  });

  assert.deepEqual(
    compareWithManifest(list, {
      dependencies: { zod: '^4.0.0' },
      devDependencies: { vitest: '^4.0.0' },
      peerDependencies: { react: '*' },
    }),
    { missing: ['vitest'], extra: ['old'] },
  );
});

test('leaves out everything that is not provably public', async () => {
  const { packages, leftOut } = await npm({
    '': { dependencies: {} },
    'node_modules/zod': from('zod', '4.6.7'),
    'node_modules/@corp/secret': {
      version: '1.0.0',
      resolved: 'https://npm.corp.example/@corp/secret-1.0.0.tgz',
    },
    'node_modules/imitation': {
      version: '1.0.0',
      resolved: 'https://registry.npmjs.org.evil.example/imitation.tgz',
    },
    'node_modules/from-git': { version: '1.0.0', resolved: 'git+ssh://git@github.com/a/b.git#1' },
    'node_modules/no-origin': { version: '1.0.0' },
  });
  assert.deepEqual(
    packages.map(({ name }) => name),
    ['zod'],
  );
  assert.deepEqual(leftOut, ['@corp/secret', 'from-git', 'imitation', 'no-origin']);
});

test('understands workspaces, links and renamed packages', async () => {
  const { packages, leftOut } = await npm({
    '': { workspaces: ['apps/*'] },
    'apps/web': { name: '@shop/web', dependencies: { next: '*', old: 'npm:zod@3' } },
    'node_modules/@shop/web': { resolved: 'apps/web', link: true },
    'node_modules/next': from('next', '16.5.3'),
    'apps/web/node_modules/old': from('zod', '3.0.0', { name: 'zod' }),
    'apps/web/node_modules/deep': from('deep', '1.0.0'),
  });
  assert.deepEqual(leftOut, []);
  assert.deepEqual(packages, [
    { name: 'deep', version: '1.0.0', direct: false, dev: false },
    { name: 'next', version: '16.5.3', direct: true, dev: false },
    { name: 'zod', version: '3.0.0', direct: true, dev: false },
  ]);
});

test('a private package is not named as the way to another one', async () => {
  const lock = {
    workspaces: { '': { name: 'shop', dependencies: { '@corp/ui': '1.0.0' } } },
    packages: {
      '@corp/ui': [
        '@corp/ui@1.0.0',
        'https://npm.corp.example/',
        { dependencies: { zod: '4' } },
        '',
      ],
      zod: ['zod@4.6.7', '', {}, 'sha512-x'],
    },
  };
  const { packages, leftOut } = await readLockfile(new Map([['bun.lock', JSON.stringify(lock)]]));

  assert.deepEqual(packages, [{ name: 'zod', version: '4.6.7', direct: false, dev: false }]);
  assert.deepEqual(leftOut, ['@corp/ui']);
});

test('onlyPublic asks about unsure scopes only, and names what it leaves out', () => {
  const asked = [];
  const list = onlyPublic(
    {
      packages: [
        { name: '@acme/ui', version: '1.0.0', direct: true, dev: false },
        { name: 'zod', version: '4.6.7', direct: false, dev: false, ...via('@acme/ui', '1.0.0') },
      ],
      leftOut: ['other'],
      unsure: ['@acme'],
    },
    (name) => {
      asked.push(name);
      return false;
    },
  );

  assert.deepEqual([...new Set(asked)], ['@acme/ui']);
  assert.deepEqual(list.packages, [{ name: 'zod', version: '4.6.7', direct: false, dev: false }]);
  assert.deepEqual(list.leftOut, ['@acme/ui', 'other']);
});

for (const [what, files, words] of [
  ['no lockfile', { 'package.json': '{}' }, /no lockfile/],
  ['two lockfiles', { 'yarn.lock': '', 'bun.lock': '' }, /more than one lockfile: yarn\.lock, bun/],
  ['Bun’s older format', { 'bun.lockb': '' }, /--save-text-lockfile/],
  ['Yarn 1 alone', { 'yarn.lock': '# yarn lockfile v1' }, /together with package\.json/],
  ['an old pnpm', { 'pnpm-lock.yaml': '{"lockfileVersion":5.4}' }, /pnpm 7 or older/],
  ['a pnpm from the future', { 'pnpm-lock.yaml': '{"lockfileVersion":"10.0"}' }, /newer than/],
  ['another YAML file', { 'pnpm-lock.yaml': '{"a":1}' }, /not a pnpm-lock\.yaml/],
  ['a damaged YAML file', { 'pnpm-lock.yaml': '{' }, /damaged/],
  ['a file that is not JSON', { 'package-lock.json': 'a: 1' }, /not a package-lock\.json/],
  ['an old npm', { 'package-lock.json': '{"lockfileVersion":1}' }, /npm 6 or older/],
  ['no packages', { 'package-lock.json': '{"lockfileVersion":3}' }, /lists no packages/],
  ['a damaged bun.lock', { 'bun.lock': '{' }, /bun\.lock that Blueprintr can read/],
]) {
  test(`${what} is explained`, async () => {
    await assert.rejects(
      readLockfile(new Map(Object.entries(files)), { parseYaml: JSON.parse }),
      (error) => error.code === 'LOCKFILE_UNREADABLE' && words.test(error.message),
    );
  });
}
