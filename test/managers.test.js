import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIONS } from '../src/actions.js';
import { COMMAND_EXECUTABLES, listManagers } from '../src/install.js';
import { ECOSYSTEM_IDS } from '../src/ecosystems.js';
import { getManagerFacts, OSV_SCANNER } from '../src/managers.js';

const everyManager = ECOSYSTEM_IDS.flatMap((ecosystem) =>
  listManagers(ecosystem).map((manager) => ({ ecosystem, ...manager })),
);

test('every manager Blueprintr can start has a version command and an install page', () => {
  for (const { ecosystem, id, kind, actions } of everyManager) {
    const facts = getManagerFacts(ecosystem, id);
    const started = kind === 'command' || actions.includes('list');
    assert.equal(facts.version !== null, started, `${ecosystem}/${id}`);
    if (!started) continue;
    assert.ok(COMMAND_EXECUTABLES.includes(facts.version.command), facts.version.command);
    assert.match(facts.installUrl, /^https:\/\//, id);
  }
  assert.ok(COMMAND_EXECUTABLES.includes(OSV_SCANNER.executable));
});

test('version commands differ where the tools do', () => {
  const version = (ecosystem, id) => getManagerFacts(ecosystem, id).version;
  assert.deepEqual(version('npm', 'pnpm'), { command: 'pnpm', args: ['--version'] });
  assert.deepEqual(version('go', 'go'), { command: 'go', args: ['version'] });
  assert.deepEqual(version('pypi', 'pip'), { command: 'python', args: ['-m', 'pip', '--version'] });
  // Its first line is the version of Erlang.
  assert.deepEqual(version('hex', 'mix'), { command: 'mix', args: ['--version'], after: 'Mix' });
});

test('lockfiles name the manager that wrote them', () => {
  const lockfiles = (ecosystem, id) => getManagerFacts(ecosystem, id).lockfiles;
  assert.deepEqual(lockfiles('npm', 'npm'), ['package-lock.json', 'npm-shrinkwrap.json']);
  assert.deepEqual(lockfiles('npm', 'bun'), ['bun.lock', 'bun.lockb']);
  assert.deepEqual(lockfiles('pub', 'flutter'), ['pubspec.lock']);
  assert.deepEqual(lockfiles('pypi', 'pip'), []);
});

test('minimum versions belong to actions that exist', () => {
  assert.deepEqual(getManagerFacts('jsr', 'deno').minimums, [
    { version: '2.9.0', action: 'list' },
    { version: '2.1.0', action: 'outdated' },
    { version: '2.4.0', action: 'update' },
    { version: '2.6.0', action: 'audit' },
    { version: '2.8.0', action: 'why' },
  ]);
  for (const { ecosystem, id, actions } of everyManager) {
    for (const { version, action } of getManagerFacts(ecosystem, id).minimums) {
      assert.match(version, /^\d+\.\d+\.\d+$/);
      assert.ok(ACTIONS.includes(action) && actions.includes(action), `${id} ${action}`);
    }
  }
});

test('an unknown manager is refused', () => {
  assert.throws(() => getManagerFacts('npm', 'cargo'), { code: 'UNSUPPORTED_MANAGER' });
});
