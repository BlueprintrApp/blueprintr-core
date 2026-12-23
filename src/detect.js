import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectPackageManager } from './package-manager.js';
import { getEcosystem } from './registries/index.js';

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function npmManager(root) {
  try {
    return detectPackageManager(root);
  } catch {
    // A malformed package.json is reported when the project is opened for an install.
    return 'npm';
  }
}

function pythonManager(root) {
  const pyproject = read(path.join(root, 'pyproject.toml'));
  if (/^\[tool\.poetry\]/m.test(pyproject)) return 'poetry';
  if (/^\[tool\.pdm\]/m.test(pyproject)) return 'pdm';
  if (/^\[tool\.uv\]/m.test(pyproject)) return 'uv';
  return 'pip';
}

/**
 * Files that mark a project, per ecosystem, with the manager each implies. Earlier entries win
 * when several are present, so lockfiles come before generic manifests. `explicitOnly` markers
 * count only when the ecosystem was chosen, never for automatic detection.
 */
const MARKERS = {
  npm: [{ file: 'package.json', manager: npmManager }],
  jsr: [
    { file: 'deno.json', manager: 'deno' },
    { file: 'deno.jsonc', manager: 'deno' },
    { file: 'package.json', manager: 'jsr', explicitOnly: true },
  ],
  pypi: [
    { file: 'uv.lock', manager: 'uv' },
    { file: 'poetry.lock', manager: 'poetry' },
    { file: 'pdm.lock', manager: 'pdm' },
    { file: 'Pipfile', manager: 'pipenv' },
    { file: 'pyproject.toml', manager: pythonManager },
    { file: 'requirements.txt', manager: 'pip' },
    { file: 'setup.py', manager: 'pip' },
    { file: 'setup.cfg', manager: 'pip' },
  ],
  conda: [
    { file: 'pixi.toml', manager: 'pixi' },
    { file: 'environment.yml', manager: 'conda' },
    { file: 'environment.yaml', manager: 'conda' },
  ],
  maven: [
    { file: 'pom.xml', manager: 'maven' },
    { file: 'build.gradle.kts', manager: 'gradle-kotlin' },
    { file: 'settings.gradle.kts', manager: 'gradle-kotlin' },
    { file: 'build.gradle', manager: 'gradle' },
    { file: 'settings.gradle', manager: 'gradle' },
    { file: 'build.sbt', manager: 'sbt' },
  ],
  nuget: [{ pattern: /\.(?:cs|fs|vb)proj$/i, label: '*.csproj', manager: 'dotnet' }],
  crates: [{ file: 'Cargo.toml', manager: 'cargo' }],
  go: [{ file: 'go.mod', manager: 'go' }],
  packagist: [{ file: 'composer.json', manager: 'composer' }],
  rubygems: [
    { file: 'Gemfile', manager: 'bundler' },
    { pattern: /\.gemspec$/, label: '*.gemspec', manager: 'bundler' },
  ],
  pub: [
    {
      file: 'pubspec.yaml',
      manager: (root) =>
        /^\s+sdk:\s*flutter\s*$/m.test(read(path.join(root, 'pubspec.yaml'))) ? 'flutter' : 'dart',
    },
  ],
  hex: [
    { file: 'mix.exs', manager: 'mix' },
    { file: 'rebar.config', manager: 'rebar3' },
  ],
  cran: [
    { file: 'renv.lock', manager: 'renv' },
    {
      file: 'DESCRIPTION',
      manager: 'r',
      accept: (root) => /^Package:/m.test(read(path.join(root, 'DESCRIPTION'))),
    },
    { pattern: /\.Rproj$/, label: '*.Rproj', manager: 'r' },
  ],
  cpan: [
    { file: 'cpanfile', manager: 'cpanfile' },
    { file: 'Makefile.PL', manager: 'cpanm' },
    { file: 'Build.PL', manager: 'cpanm' },
    { file: 'dist.ini', manager: 'cpanm' },
  ],
  clojars: [
    { file: 'deps.edn', manager: 'deps' },
    { file: 'project.clj', manager: 'lein' },
  ],
  hackage: [
    { file: 'stack.yaml', manager: 'stack' },
    { file: 'cabal.project', manager: 'cabal' },
    { pattern: /\.cabal$/, label: '*.cabal', manager: 'cabal' },
    { file: 'package.yaml', manager: 'stack' },
  ],
};

/** The manifest each ecosystem looks for, in messages such as "No Cargo.toml found". */
export const PROJECT_FILES = Object.freeze(
  Object.fromEntries(
    Object.entries(MARKERS).map(([id, markers]) => [
      id,
      markers.filter((marker) => !marker.explicitOnly).map((marker) => marker.file ?? marker.label),
    ]),
  ),
);

function listDirectory(directory) {
  try {
    return fs.readdirSync(directory);
  } catch {
    return [];
  }
}

function matchMarker(root, entries, marker) {
  const found = marker.file
    ? entries.includes(marker.file)
      ? marker.file
      : ''
    : (entries.find((entry) => marker.pattern.test(entry)) ?? '');
  if (!found || (marker.accept && !marker.accept(root))) return null;
  return {
    marker: found,
    manager: typeof marker.manager === 'function' ? marker.manager(root) : marker.manager,
  };
}

function matchEcosystem(id, root, entries, { explicit }) {
  for (const marker of MARKERS[id]) {
    if (marker.explicitOnly && !explicit) continue;
    const match = matchMarker(root, entries, marker);
    if (match) return { ecosystem: id, ...match };
  }
  return null;
}

const comparable = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);

/**
 * Folders from `startDir` upward. Inside the home folder the walk stops at home, so a stray
 * manifest in a shared folder above it never decides what a project is.
 */
function* ancestors(startDir) {
  let current = path.resolve(startDir);
  const home = path.resolve(os.homedir());
  const relative = path.relative(comparable(home), comparable(current));
  const insideHome = !relative.startsWith('..') && !path.isAbsolute(relative);
  while (true) {
    yield current;
    if (insideHome && comparable(current) === comparable(home)) return;
    const parent = path.dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

/**
 * The nearest folder, from `startDir` upward, that holds any project manifest, and every
 * ecosystem it uses there; null when no folder does.
 */
export function detectEcosystems(startDir = process.cwd()) {
  for (const directory of ancestors(startDir)) {
    const entries = listDirectory(directory);
    if (!entries.length) continue;
    const ecosystems = Object.keys(MARKERS)
      .map((id) => matchEcosystem(id, directory, entries, { explicit: false }))
      .filter(Boolean);
    if (ecosystems.length) return { root: directory, ecosystems };
  }
  return null;
}

/** The nearest project of one ecosystem, from `startDir` upward, or null. */
export function findProject(ecosystemId, startDir = process.cwd()) {
  const ecosystem = getEcosystem(ecosystemId);
  for (const directory of ancestors(startDir)) {
    const entries = listDirectory(directory);
    if (!entries.length) continue;
    const match = matchEcosystem(ecosystem.id, directory, entries, { explicit: true });
    if (match) return { root: directory, ...match };
  }
  return null;
}
