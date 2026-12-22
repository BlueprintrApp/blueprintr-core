import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { validateProject, resolveProjectRoot, readPackageJson } from '../src/project.js';
import { detectPackageManager, getInstallCommand } from '../src/package-manager.js';
import { isNpmPackageSpec } from '../src/npm-registry.js';

function makeTempProject(files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blueprintr-'));
  if (!files['package.json']) {
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ name: 'demo-app' }, null, 2),
    );
  }

  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }

  return root;
}

test('resolveProjectRoot finds package.json in the current directory', () => {
  const root = makeTempProject();
  assert.equal(resolveProjectRoot(root), root);
});

test('validateProject throws a clear error when package.json is missing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blueprintr-missing-'));
  assert.throws(() => validateProject(root), /No package.json found in .* or any parent directory/);
});

test('detectPackageManager prefers packageManager field when present', () => {
  const root = makeTempProject({
    'package.json': JSON.stringify({ name: 'demo-app', packageManager: 'pnpm@9.0.0' }, null, 2),
  });

  assert.equal(detectPackageManager(root), 'pnpm');
});

test('detectPackageManager falls back to lockfiles', () => {
  const yarnRoot = makeTempProject({ 'yarn.lock': '' });
  assert.equal(detectPackageManager(yarnRoot), 'yarn');

  const pnpmRoot = makeTempProject({ 'pnpm-lock.yaml': 'lockfileVersion: 9.0' });
  assert.equal(detectPackageManager(pnpmRoot), 'pnpm');
});

test('readPackageJson reports a malformed package.json with the file path', () => {
  const root = makeTempProject({ 'package.json': '{ "name": ' });

  assert.throws(() => readPackageJson(root), (error) => {
    assert.match(error.message, /Could not read .*package\.json\. Fix its JSON/);
    assert.ok(error.cause, 'original parse error is kept as the cause');
    return true;
  });
});

test('detectPackageManager ignores a non-string packageManager field', () => {
  const root = makeTempProject({
    'package.json': JSON.stringify({ name: 'demo-app', packageManager: 42 }),
    'yarn.lock': '',
  });
  assert.equal(detectPackageManager(root), 'yarn');
});

test('isNpmPackageSpec accepts npm names and rejects non-string input', () => {
  assert.equal(isNpmPackageSpec('react'), true);
  assert.equal(isNpmPackageSpec('@scope/pkg@^1.2.3'), true);
  assert.equal(isNpmPackageSpec(undefined), false);
  assert.equal(isNpmPackageSpec(null), false);
  assert.equal(isNpmPackageSpec('bad name; rm -rf'), false);
});

test('getInstallCommand builds commands for supported package managers', () => {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const yarnCommand = process.platform === 'win32' ? 'yarn.cmd' : 'yarn';
  const bunCommand = process.platform === 'win32' ? 'bun.cmd' : 'bun';

  assert.deepEqual(getInstallCommand('npm', 'axios'), {
    command: npmCommand,
    args: ['install', 'axios'],
  });
  assert.deepEqual(getInstallCommand('pnpm', 'axios'), {
    command: pnpmCommand,
    args: ['add', 'axios'],
  });
  assert.deepEqual(getInstallCommand('yarn', 'axios'), {
    command: yarnCommand,
    args: ['add', 'axios'],
  });
  assert.deepEqual(getInstallCommand('bun', 'axios'), {
    command: bunCommand,
    args: ['add', 'axios'],
  });
});
