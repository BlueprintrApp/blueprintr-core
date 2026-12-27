import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ACTIONS, getActionPlan } from '../src/actions.js';
import { listEcosystems } from '../src/ecosystems.js';
import { COMMAND_EXECUTABLES, getInstallPlan, listManagers } from '../src/install.js';
import { detectYarnVariant } from '../src/package-manager.js';

// The same allow-list the CLI applies before it starts any process.
const SAFE_ARGUMENT = /^[A-Za-z0-9@._~^+/=:-]+$/;

/**
 * [ecosystem, manager, name, { list, all, outdated, update, updateAll, install, remove }].
 * `all` is `list` with `all: true`. A missing entry means the tool has no such command.
 */
const COMMANDS = [
  [
    'npm',
    'npm',
    'react',
    {
      list: 'npm ls --depth=0',
      all: 'npm ls --all',
      outdated: 'npm outdated',
      update: 'npm update react',
      updateAll: 'npm update',
      install: 'npm install',
      remove: 'npm uninstall react',
    },
  ],
  [
    'npm',
    'pnpm',
    'react',
    {
      list: 'pnpm list --depth 0',
      all: 'pnpm list --depth Infinity',
      outdated: 'pnpm outdated',
      update: 'pnpm update react',
      updateAll: 'pnpm update',
      install: 'pnpm install',
      remove: 'pnpm remove react',
    },
  ],
  [
    'npm',
    'yarn',
    'react',
    {
      list: 'yarn list --depth=0',
      all: 'yarn list',
      outdated: 'yarn outdated',
      update: 'yarn upgrade react',
      updateAll: 'yarn upgrade',
      install: 'yarn install',
      remove: 'yarn remove react',
    },
  ],
  [
    'npm',
    'yarn',
    'react',
    {
      list: 'yarn info --name-only',
      all: 'yarn info --name-only --all --recursive',
      update: 'yarn up react',
      install: 'yarn install',
      remove: 'yarn remove react',
    },
    'berry',
  ],
  [
    'npm',
    'bun',
    'react',
    {
      list: 'bun pm ls',
      all: 'bun pm ls --all',
      outdated: 'bun outdated',
      update: 'bun update react',
      updateAll: 'bun update',
      install: 'bun install',
      remove: 'bun remove react',
    },
  ],
  [
    'jsr',
    'deno',
    '@std/path',
    {
      list: 'deno list --depth 0',
      all: 'deno list',
      outdated: 'deno outdated',
      update: 'deno update @std/path',
      updateAll: 'deno update',
      install: 'deno install',
      remove: 'deno remove @std/path',
    },
  ],
  ['jsr', 'jsr', '@std/path', { remove: 'npx jsr remove @std/path' }],
  [
    'pypi',
    'pip',
    'requests',
    {
      list: 'python -m pip list',
      all: 'python -m pip list',
      outdated: 'python -m pip list --outdated',
      update: 'python -m pip install --upgrade requests',
      install: 'python -m pip install -r requirements.txt',
      remove: 'python -m pip uninstall --yes requests',
    },
  ],
  [
    'pypi',
    'uv',
    'requests',
    {
      list: 'uv tree --depth 1',
      all: 'uv tree',
      outdated: 'uv tree --depth 1 --outdated',
      update: 'uv sync --upgrade-package requests',
      updateAll: 'uv sync --upgrade',
      install: 'uv sync',
      remove: 'uv remove requests',
    },
  ],
  [
    'pypi',
    'poetry',
    'requests',
    {
      list: 'poetry show --top-level',
      all: 'poetry show',
      outdated: 'poetry show --top-level --outdated',
      update: 'poetry update requests',
      updateAll: 'poetry update',
      install: 'poetry install',
      remove: 'poetry remove requests',
    },
  ],
  [
    'pypi',
    'pipenv',
    'requests',
    {
      list: 'pipenv graph',
      all: 'pipenv graph',
      outdated: 'pipenv update --outdated',
      update: 'pipenv update requests',
      updateAll: 'pipenv update',
      install: 'pipenv install',
      remove: 'pipenv uninstall requests',
    },
  ],
  [
    'pypi',
    'pdm',
    'requests',
    {
      list: 'pdm list',
      all: 'pdm list',
      outdated: 'pdm outdated',
      update: 'pdm update requests',
      updateAll: 'pdm update',
      install: 'pdm install',
      remove: 'pdm remove requests',
    },
  ],
  ...['conda', 'mamba'].map((tool) => [
    'conda',
    tool,
    'numpy',
    {
      list: `${tool} list`,
      all: `${tool} list`,
      outdated: `${tool} update --all --dry-run`,
      update: `${tool} update numpy`,
      updateAll: `${tool} update --all`,
      remove: `${tool} remove numpy`,
    },
  ]),
  [
    'conda',
    'pixi',
    'numpy',
    {
      list: 'pixi list --explicit',
      all: 'pixi list',
      outdated: 'pixi update --dry-run',
      update: 'pixi update numpy',
      updateAll: 'pixi update',
      install: 'pixi install',
      remove: 'pixi remove numpy',
    },
  ],
  [
    'nuget',
    'dotnet',
    'Serilog',
    {
      list: 'dotnet list package',
      all: 'dotnet list package --include-transitive',
      outdated: 'dotnet list package --outdated',
      update: 'dotnet add package Serilog',
      install: 'dotnet restore',
      remove: 'dotnet remove package Serilog',
    },
  ],
  [
    'crates',
    'cargo',
    'serde',
    {
      list: 'cargo tree --depth 1',
      all: 'cargo tree',
      outdated: 'cargo update --dry-run --verbose',
      update: 'cargo update serde',
      updateAll: 'cargo update',
      install: 'cargo fetch',
      remove: 'cargo remove serde',
    },
  ],
  [
    'go',
    'go',
    'github.com/gorilla/mux',
    {
      list: 'go list -m all',
      all: 'go list -m all',
      outdated: 'go list -m -u all',
      update: 'go get -u github.com/gorilla/mux',
      updateAll: 'go get -u ./...',
      install: 'go mod download',
      remove: 'go get github.com/gorilla/mux@none',
    },
  ],
  [
    'packagist',
    'composer',
    'monolog/monolog',
    {
      list: 'composer show --direct',
      all: 'composer show',
      outdated: 'composer outdated --direct',
      update: 'composer update monolog/monolog',
      updateAll: 'composer update',
      install: 'composer install',
      remove: 'composer remove monolog/monolog',
    },
  ],
  [
    'rubygems',
    'bundler',
    'rails',
    {
      list: 'bundle list',
      all: 'bundle list',
      outdated: 'bundle outdated --only-explicit',
      update: 'bundle update rails',
      updateAll: 'bundle update --all',
      install: 'bundle install',
      remove: 'bundle remove rails',
    },
  ],
  [
    'rubygems',
    'gem',
    'rails',
    {
      list: 'gem list',
      all: 'gem list',
      outdated: 'gem outdated',
      update: 'gem update rails',
      updateAll: 'gem update',
      remove: 'gem uninstall rails --all --executables',
    },
  ],
  ...['dart', 'flutter'].map((tool) => [
    'pub',
    tool,
    'http',
    {
      list: `${tool} pub deps -s compact`,
      all: `${tool} pub deps -s compact`,
      outdated: `${tool} pub outdated`,
      update: `${tool} pub upgrade http`,
      updateAll: `${tool} pub upgrade`,
      install: `${tool} pub get`,
      remove: `${tool} pub remove http`,
    },
  ]),
  [
    'hex',
    'mix',
    'jason',
    {
      list: 'mix deps',
      all: 'mix deps.tree',
      outdated: 'mix hex.outdated',
      update: 'mix deps.update jason',
      updateAll: 'mix deps.update --all',
      install: 'mix deps.get',
    },
  ],
];

const osv = (file) => `osv-scanner scan source --lockfile ${file}`;

/** The same for audit and why, by ecosystem, manager and Yarn variant. */
const CHECKS = {
  'npm/npm': { audit: 'npm audit', why: 'npm explain react' },
  'npm/pnpm': { audit: 'pnpm audit', why: 'pnpm why react' },
  'npm/yarn': { audit: 'yarn audit', why: 'yarn why react' },
  'npm/yarn/berry': {
    audit: 'yarn npm audit --all --recursive',
    why: 'yarn why react --recursive',
  },
  'npm/bun': { audit: 'bun audit', why: 'bun why react' },
  'jsr/deno': { audit: 'deno audit', why: 'deno why @std/path' },
  'pypi/pip': { audit: osv('requirements.txt'), why: 'python -m pip show requests' },
  'pypi/uv': { audit: 'uv audit', why: 'uv tree --invert --package requests' },
  'pypi/poetry': { audit: osv('poetry.lock'), why: 'poetry show requests' },
  'pypi/pipenv': { audit: osv('Pipfile.lock'), why: 'pipenv graph --reverse' },
  'pypi/pdm': { audit: osv('pdm.lock'), why: 'pdm list --tree --reverse requests' },
  'conda/pixi': { why: 'pixi tree --invert numpy' },
  'nuget/dotnet': {
    audit: 'dotnet list package --vulnerable --include-transitive',
    why: 'dotnet nuget why Serilog',
  },
  'crates/cargo': { audit: osv('Cargo.lock'), why: 'cargo tree --invert serde' },
  'go/go': { audit: osv('go.mod'), why: 'go mod why -m github.com/gorilla/mux' },
  'packagist/composer': { audit: 'composer audit --locked', why: 'composer why monolog/monolog' },
  'rubygems/bundler': { audit: osv('Gemfile.lock'), why: 'bundle info rails' },
  'rubygems/gem': { why: 'gem dependency rails --reverse-dependencies' },
  'pub/dart': { audit: osv('pubspec.lock') },
  'pub/flutter': { audit: osv('pubspec.lock') },
  'hex/mix': { audit: 'mix hex.audit', why: 'mix hex.outdated jason' },
};
for (const row of COMMANDS) {
  Object.assign(row[3], CHECKS[[row[0], row[1], row[4]].filter(Boolean).join('/')]);
}
for (const [ecosystem, manager, name, file] of [
  ['maven', 'gradle', 'junit:junit', 'gradle.lockfile'],
  ['maven', 'gradle-kotlin', 'junit:junit', 'gradle.lockfile'],
  ['cran', 'renv', 'dplyr', 'renv.lock'],
  ['hackage', 'cabal', 'aeson', 'cabal.project.freeze'],
]) {
  COMMANDS.push([ecosystem, manager, name, { audit: osv(file) }]);
}

const REQUESTS = {
  list: { action: 'list' },
  all: { action: 'list', all: true },
  outdated: { action: 'outdated' },
  update: { action: 'update', named: true },
  updateAll: { action: 'update' },
  install: { action: 'install' },
  remove: { action: 'remove', named: true },
  audit: { action: 'audit' },
  why: { action: 'why', named: true },
};

const request = (ecosystem, manager, name, key, yarn) => {
  const { named, ...rest } = REQUESTS[key];
  return { ecosystem, manager, ...rest, ...(named ? { name } : {}), ...(yarn ? { yarn } : {}) };
};

for (const [ecosystem, manager, name, commands, yarn] of COMMANDS) {
  test(`${manager}${yarn ? ` (${yarn})` : ''} runs its own command for each action`, () => {
    for (const key of Object.keys(REQUESTS)) {
      const planned = () => getActionPlan(request(ecosystem, manager, name, key, yarn));
      if (commands[key]) assert.equal(planned().display, commands[key], key);
      else assert.throws(planned, { statusCode: 400, code: 'ACTION_UNSUPPORTED' }, key);
    }
  });
}

test('every manager is either in the table above or supports no action', () => {
  const listed = new Set(COMMANDS.map(([ecosystem, manager]) => `${ecosystem}/${manager}`));
  for (const { id, managers } of listEcosystems()) {
    for (const manager of managers) {
      if (listed.has(`${id}/${manager.id}`)) continue;
      assert.deepEqual(manager.actions, [], `${id}/${manager.id}`);
    }
  }
});

test('a plan carries what the CLI needs to run it', () => {
  assert.deepEqual(
    getActionPlan({ ecosystem: 'pypi', manager: 'uv', action: 'remove', name: ' requests ' }),
    {
      ecosystem: 'pypi',
      manager: 'uv',
      managerLabel: 'uv',
      action: 'remove',
      name: 'requests',
      command: 'uv',
      args: ['remove', 'requests'],
      display: 'uv remove requests',
      successCodes: [0],
      toolLabel: 'uv',
      installUrl: 'https://docs.astral.sh/uv/getting-started/installation/',
    },
  );
});

test('exit code 1 is accepted only where it means that updates exist', () => {
  const accepting = [];
  for (const [ecosystem, manager, name, commands, yarn] of COMMANDS) {
    for (const key of Object.keys(commands)) {
      const { successCodes } = getActionPlan(request(ecosystem, manager, name, key, yarn));
      if (successCodes.includes(1)) accepting.push(`${manager} ${key}`);
      else assert.deepEqual(successCodes, [0]);
    }
  }
  assert.deepEqual(accepting, [
    'npm outdated',
    'pnpm outdated',
    'yarn outdated',
    'bundler outdated',
    'mix outdated',
    'mix why',
  ]);
});

test('pip install needs a requirements.txt', () => {
  const plan = getActionPlan({ ecosystem: 'pypi', manager: 'pip', action: 'install' });
  assert.equal(plan.requiresFile, 'requirements.txt');
});

test('unsupported actions say what to do instead', () => {
  const cases = [
    [
      'maven',
      'maven',
      'remove',
      'junit:junit',
      'Maven has no remove command. Delete the dependency from pom.xml.',
    ],
    ['maven', 'maven', 'list', '', 'Blueprintr cannot list packages with Maven yet.'],
    [
      'maven',
      'maven',
      'outdated',
      '',
      'Blueprintr cannot check for newer versions with Maven yet.',
    ],
    ['maven', 'maven', 'update', '', 'Blueprintr cannot update packages with Maven yet.'],
    [
      'maven',
      'maven',
      'install',
      '',
      'Blueprintr cannot install a project’s packages with Maven yet.',
    ],
    [
      'clojars',
      'lein',
      'remove',
      'ring/ring',
      'Leiningen has no remove command. Delete the dependency from project.clj.',
    ],
    [
      'hex',
      'mix',
      'remove',
      'jason',
      'Mix has no remove command. Delete the dependency from mix.exs, then run "mix deps.clean --unused --unlock".',
    ],
    [
      'cran',
      'r',
      'remove',
      'dplyr',
      'R has no remove command. Run remove.packages("dplyr") in the R console.',
    ],
    [
      'cran',
      'renv',
      'remove',
      'dplyr',
      'renv has no remove command. Run renv::remove("dplyr") in the R console.',
    ],
    [
      'cran',
      'pak',
      'remove',
      'dplyr',
      'pak has no remove command. Run pak::pkg_remove("dplyr") in the R console.',
    ],
    [
      'cpan',
      'cpanm',
      'remove',
      'Moo',
      'Blueprintr cannot remove packages with cpanm yet. Run "cpanm --uninstall Moo".',
    ],
    [
      'pypi',
      'pip',
      'update',
      '',
      'pip cannot update everything at once. Name the package to update.',
    ],
    [
      'nuget',
      'dotnet',
      'update',
      '',
      'Name the package to update, or run "dotnet package update" (.NET 10 SDK or newer).',
    ],
    [
      'jsr',
      'jsr',
      'list',
      '',
      'JSR packages in package.json are managed by npm. Use --ecosystem npm.',
    ],
    [
      'jsr',
      'jsr',
      'update',
      '@std/path',
      'JSR packages in package.json are managed by npm. Use --ecosystem npm.',
    ],
  ];
  for (const [ecosystem, manager, action, name, message] of cases) {
    assert.throws(() => getActionPlan({ ecosystem, manager, action, name }), {
      name: 'RegistryError',
      statusCode: 400,
      code: 'ACTION_UNSUPPORTED',
      message,
    });
  }
  for (const action of ['outdated', 'update']) {
    assert.throws(
      () => getActionPlan({ ecosystem: 'npm', manager: 'yarn', yarn: 'berry', action }),
      {
        code: 'ACTION_UNSUPPORTED',
        message: 'Run "yarn upgrade-interactive" to see and choose newer versions.',
      },
    );
  }
});

test('a check that is not possible says so', () => {
  const fails = (ecosystem, manager, action, message) =>
    assert.throws(() => getActionPlan({ ecosystem, manager, action, name: 'http' }), {
      code: 'ACTION_UNSUPPORTED',
      message,
    });
  fails(
    'conda',
    'conda',
    'audit',
    'Blueprintr cannot check for known security problems with conda yet.',
  );
  fails(
    'conda',
    'conda',
    'why',
    'Blueprintr cannot explain why a package is there with conda yet.',
  );
  fails(
    'pub',
    'flutter',
    'why',
    'Flutter has no why command. Run "flutter pub deps" and look for http.',
  );
  const npm = 'JSR packages in package.json are managed by npm. Use --ecosystem npm.';
  fails('jsr', 'jsr', 'audit', npm);
  assert.throws(
    () => getActionPlan({ ecosystem: 'jsr', manager: 'jsr', action: 'why', name: '@std/path' }),
    { message: npm },
  );
});

test('tools with no audit of their own are checked by osv-scanner', () => {
  const cargo = getActionPlan({ ecosystem: 'crates', action: 'audit' });
  assert.equal(cargo.managerLabel, 'Cargo');
  assert.equal(cargo.toolLabel, 'osv-scanner');
  assert.equal(cargo.installUrl, 'https://google.github.io/osv-scanner/installation/');
  assert.equal(cargo.requiresFile, 'Cargo.lock');
  assert.equal(cargo.requiresFileHint, 'Create it with "blueprintr install".');

  const hint = (ecosystem, manager) =>
    getActionPlan({ ecosystem, manager, action: 'audit' }).requiresFileHint;
  assert.match(hint('maven', 'gradle'), /gradle dependencies --write-locks/);
  assert.match(hint('cran', 'renv'), /renv::snapshot\(\)/);
  assert.match(hint('hackage', 'cabal'), /cabal freeze/);
});

test('audits that pass when nothing is installed need their lockfile', () => {
  for (const [ecosystem, manager, file] of [
    ['jsr', 'deno', 'deno.lock'],
    ['packagist', 'composer', 'composer.lock'],
  ]) {
    const plan = getActionPlan({ ecosystem, manager, action: 'audit' });
    assert.equal(plan.requiresFile, file);
    assert.equal(plan.toolLabel, plan.managerLabel);
  }
});

test('pip is checked by what is installed, because requirements may name no version', () => {
  const plan = getActionPlan({ ecosystem: 'pypi', manager: 'pip', action: 'audit' });
  assert.deepEqual(plan.snapshot, {
    command: 'python',
    args: ['-m', 'pip', 'list', '--format=freeze', '--exclude', 'pip'],
    file: 'requirements.txt',
  });
  assert.equal(plan.requiresFile, undefined);
});

test('plans mark the tools whose exit code does not tell the whole story', () => {
  const dotnet = getActionPlan({ ecosystem: 'nuget', action: 'audit' });
  assert.equal(dotnet.problemText, 'https://github.com/advisories/');

  const silent = [];
  for (const [ecosystem, manager, name, commands, yarn] of COMMANDS) {
    if (!commands.why) continue;
    const plan = getActionPlan(request(ecosystem, manager, name, 'why', yarn));
    if (plan.emptyMeansAbsent) silent.push(yarn ?? manager);
  }
  assert.deepEqual(silent, ['pnpm', 'berry', 'uv', 'pdm']);
});

test('names are checked before a command exists', () => {
  const rejects = (fields, code, message) =>
    assert.throws(() => getActionPlan({ ecosystem: 'npm', ...fields }), {
      statusCode: 400,
      code,
      ...(message ? { message } : {}),
    });
  for (const action of ['remove', 'update', 'why']) {
    rejects(
      { action, name: 'react@18' },
      'VERSION_NOT_ALLOWED',
      'Give the package name without a version: react.',
    );
    rejects({ action, name: 'react && rm' }, 'INVALID_PACKAGE_NAME');
  }
  rejects({ action: 'remove' }, 'NAME_REQUIRED', 'Name the package to remove.');
  rejects({ action: 'why' }, 'NAME_REQUIRED', 'Name the package to explain.');
  rejects({ action: 'publish' }, 'UNSUPPORTED_ACTION');
});

test('a Deno project can hold npm packages as well as JSR ones', () => {
  const display = (action, name) =>
    getActionPlan({ ecosystem: 'jsr', manager: 'deno', action, name }).display;
  assert.equal(display('why', 'minimist'), 'deno why minimist');
  assert.equal(display('remove', 'mkdirp'), 'deno remove mkdirp');
  assert.equal(display('update', '@types/node'), 'deno update @types/node');
  assert.throws(() => display('remove', 'a b'), { code: 'INVALID_PACKAGE_NAME' });
  assert.throws(
    () => getActionPlan({ ecosystem: 'jsr', manager: 'jsr', action: 'remove', name: 'mkdirp' }),
    { code: 'INVALID_PACKAGE_NAME' },
  );
});

test('a name can never be read as an option', () => {
  for (const { id } of listEcosystems()) {
    for (const name of ['--global', '-g', '--all']) {
      const invalid = { code: 'INVALID_PACKAGE_NAME' };
      assert.throws(() => getInstallPlan({ ecosystem: id, name, version: '1.2.3' }), invalid, id);
      assert.throws(() => getActionPlan({ ecosystem: id, action: 'remove', name }), invalid, id);
      assert.throws(() => getActionPlan({ ecosystem: id, action: 'update', name }), invalid, id);
    }
  }
});

test('every argument passes the CLI allow-list', () => {
  for (const { id, nameExample } of listEcosystems()) {
    for (const manager of listManagers(id)) {
      for (const action of manager.actions) {
        const plan = getActionPlan({
          ecosystem: id,
          manager: manager.id,
          action,
          name: nameExample,
        });
        assert.ok(COMMAND_EXECUTABLES.includes(plan.command), plan.command);
        for (const argument of plan.args) assert.match(argument, SAFE_ARGUMENT, plan.display);
      }
    }
  }
});

test('managers report the actions they support', () => {
  const actions = (ecosystem, id) =>
    listManagers(ecosystem).find((entry) => entry.id === id).actions;
  assert.deepEqual(actions('npm', 'npm'), [...ACTIONS]);
  assert.deepEqual(actions('hex', 'mix'), [
    'list',
    'outdated',
    'update',
    'install',
    'audit',
    'why',
  ]);
  assert.deepEqual(actions('jsr', 'jsr'), ['remove']);
  // osv-scanner skips versions that a pom.xml inherits, and packages of a Stack snapshot, and
  // still reports that all is well. No audit is better than a wrong one.
  assert.deepEqual(actions('maven', 'maven'), []);
  assert.deepEqual(actions('hackage', 'stack'), []);
  assert.deepEqual(actions('maven', 'gradle'), ['audit']);
});

test('Yarn 2 and newer is recognised by its version or its settings file', () => {
  const variant = (files) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blueprintr-yarn-'));
    for (const [file, content] of Object.entries(files))
      fs.writeFileSync(path.join(root, file), content);
    return detectYarnVariant(root);
  };
  assert.equal(variant({ 'package.json': '{"packageManager":"yarn@4.9.1"}' }), 'berry');
  assert.equal(variant({ 'package.json': '{}', '.yarnrc.yml': '' }), 'berry');
  assert.equal(variant({ 'package.json': '{"packageManager":"yarn@1.22.22"}' }), 'classic');
  assert.equal(variant({ 'package.json': '{}', 'yarn.lock': '' }), 'classic');
});
