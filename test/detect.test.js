import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { detectEcosystems, findProject, PROJECT_FILES } from '../src/detect.js';

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blueprintr-detect-'));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  return root;
}

const managerOf = (files, ecosystem) => findProject(ecosystem, project(files))?.manager;

test('Python projects pick the manager their lockfile or pyproject names', () => {
  assert.equal(managerOf({ 'uv.lock': '', 'pyproject.toml': '' }, 'pypi'), 'uv');
  assert.equal(managerOf({ 'pyproject.toml': '[tool.poetry]\nname = "x"\n' }, 'pypi'), 'poetry');
  assert.equal(
    managerOf({ 'pyproject.toml': '[project]\nname = "x"\n[tool.pdm]\n' }, 'pypi'),
    'pdm',
  );
  assert.equal(managerOf({ Pipfile: '' }, 'pypi'), 'pipenv');
  assert.equal(managerOf({ 'requirements.txt': 'requests\n' }, 'pypi'), 'pip');
  assert.equal(managerOf({ 'pyproject.toml': '[project]\nname = "x"\n' }, 'pypi'), 'pip');
});

test('manifest files identify the other ecosystems and their managers', () => {
  assert.equal(managerOf({ 'Cargo.toml': '' }, 'crates'), 'cargo');
  assert.equal(managerOf({ 'go.mod': 'module example.com/x\n' }, 'go'), 'go');
  assert.equal(managerOf({ 'build.gradle.kts': '' }, 'maven'), 'gradle-kotlin');
  assert.equal(managerOf({ 'pom.xml': '', 'build.gradle': '' }, 'maven'), 'maven');
  assert.equal(managerOf({ 'App.csproj': '<Project />' }, 'nuget'), 'dotnet');
  assert.equal(
    managerOf({ 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n' }, 'pub'),
    'flutter',
  );
  assert.equal(managerOf({ 'pubspec.yaml': 'name: cli\n' }, 'pub'), 'dart');
  assert.equal(managerOf({ 'demo.gemspec': '' }, 'rubygems'), 'bundler');
  assert.equal(managerOf({ 'rebar.config': '' }, 'hex'), 'rebar3');
  assert.equal(managerOf({ DESCRIPTION: 'Package: demo\nVersion: 1.0\n' }, 'cran'), 'r');
  assert.equal(findProject('cran', project({ DESCRIPTION: 'Just some notes' })), null);
  assert.equal(managerOf({ cpanfile: '' }, 'cpan'), 'cpanfile');
  assert.equal(managerOf({ 'project.clj': '' }, 'clojars'), 'lein');
  assert.equal(managerOf({ 'demo.cabal': '' }, 'hackage'), 'cabal');
  assert.equal(managerOf({ 'package.json': '{}', 'pnpm-lock.yaml': '' }, 'npm'), 'pnpm');
});

test('automatic detection lists every ecosystem in the nearest project folder', () => {
  const root = project({
    'package.json': '{"name":"web"}',
    'pyproject.toml': '[tool.poetry]\n',
    'services/api/Cargo.toml': '',
  });
  const nested = path.join(root, 'services', 'api', 'src');
  fs.mkdirSync(nested, { recursive: true });

  // The nearest folder with a manifest wins, even inside a larger project.
  const inner = detectEcosystems(nested);
  assert.equal(inner.root, path.join(root, 'services', 'api'));
  assert.deepEqual(
    inner.ecosystems.map((entry) => entry.ecosystem),
    ['crates'],
  );

  const outer = detectEcosystems(root);
  assert.equal(outer.root, root);
  assert.deepEqual(
    outer.ecosystems.map((entry) => [entry.ecosystem, entry.manager]),
    [
      ['npm', 'npm'],
      ['pypi', 'poetry'],
    ],
  );
  // A chosen ecosystem walks up past folders that only hold other ecosystems.
  assert.equal(findProject('pypi', nested).root, root);
});

test('a package.json counts for JSR only when JSR is chosen', () => {
  const root = project({ 'package.json': '{}' });
  assert.deepEqual(
    detectEcosystems(root).ecosystems.map((entry) => entry.ecosystem),
    ['npm'],
  );
  assert.equal(findProject('jsr', root).manager, 'jsr');
  assert.equal(managerOf({ 'deno.json': '{}' }, 'jsr'), 'deno');
});

test('a malformed package.json does not break detection', () => {
  const root = project({ 'package.json': '{broken' });
  assert.equal(detectEcosystems(root).ecosystems[0].manager, 'npm');
});

test('project file names are listed for messages', () => {
  assert.deepEqual(PROJECT_FILES.crates, ['Cargo.toml']);
  assert.deepEqual(PROJECT_FILES.nuget, ['*.csproj']);
  assert.ok(!PROJECT_FILES.jsr.includes('package.json'));
});
