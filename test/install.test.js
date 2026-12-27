import assert from 'node:assert/strict';
import test from 'node:test';
import { listEcosystems } from '../src/ecosystems.js';
import {
  COMMAND_EXECUTABLES,
  getInstallPlan,
  listInstallPlans,
  listManagers,
  parsePackageSpec,
} from '../src/install.js';

// The same allow-list the CLI applies before it starts any process.
const SAFE_ARGUMENT = /^[A-Za-z0-9@._~^+/=:-]+$/;

test('package specs split at the last @ that does not start the name', () => {
  assert.deepEqual(parsePackageSpec('react'), { name: 'react', version: '' });
  assert.deepEqual(parsePackageSpec('react@19.0.0'), { name: 'react', version: '19.0.0' });
  assert.deepEqual(parsePackageSpec('@scope/pkg'), { name: '@scope/pkg', version: '' });
  assert.deepEqual(parsePackageSpec('@scope/pkg@1.2.3'), { name: '@scope/pkg', version: '1.2.3' });
  assert.deepEqual(parsePackageSpec('github.com/gorilla/mux@v1.8.1'), {
    name: 'github.com/gorilla/mux',
    version: 'v1.8.1',
  });
  assert.deepEqual(parsePackageSpec(' com.google.guava:guava@33.4.8-jre '), {
    name: 'com.google.guava:guava',
    version: '33.4.8-jre',
  });
});

test('native commands use each manager’s own add syntax', () => {
  const display = (request) => getInstallPlan(request).display;
  assert.equal(
    display({ ecosystem: 'npm', name: 'react', version: '19.0.0', dev: true }),
    'npm install --save-dev react@19.0.0',
  );
  assert.equal(display({ ecosystem: 'npm', manager: 'yarn', name: 'react' }), 'yarn add react');
  assert.equal(
    display({ ecosystem: 'jsr', manager: 'deno', name: '@std/path', version: '1.1.6' }),
    'deno add jsr:@std/path@1.1.6',
  );
  assert.equal(
    display({ ecosystem: 'jsr', manager: 'jsr', name: '@std/path' }),
    'npx jsr add @std/path',
  );
  assert.equal(
    display({ ecosystem: 'pypi', name: 'requests', version: '2.34.2' }),
    'python -m pip install requests==2.34.2',
  );
  assert.equal(
    display({ ecosystem: 'pypi', manager: 'uv', name: 'pytest', dev: true }),
    'uv add --dev pytest',
  );
  assert.equal(
    display({ ecosystem: 'pypi', manager: 'poetry', name: 'pytest', version: '8.0.0', dev: true }),
    'poetry add --group dev pytest==8.0.0',
  );
  assert.equal(
    display({ ecosystem: 'conda', name: 'numpy', version: '2.5.5' }),
    'conda install --channel conda-forge numpy==2.5.5',
  );
  assert.equal(
    display({ ecosystem: 'crates', name: 'serde', version: '1.0.230', dev: true }),
    'cargo add --dev serde@1.0.230',
  );
  assert.equal(
    display({ ecosystem: 'go', name: 'github.com/gorilla/mux' }),
    'go get github.com/gorilla/mux@latest',
  );
  assert.equal(
    display({ ecosystem: 'packagist', name: 'monolog/monolog', version: '3.14.0', dev: true }),
    'composer require --dev monolog/monolog:3.14.0',
  );
  assert.equal(
    display({ ecosystem: 'rubygems', name: 'rails', version: '8.1.4.1', dev: true }),
    'bundle add rails --version 8.1.4.1 --group development',
  );
  assert.equal(
    display({ ecosystem: 'nuget', name: 'Newtonsoft.Json', version: '13.0.4' }),
    'dotnet add package Newtonsoft.Json --version 13.0.4',
  );
  assert.equal(
    display({ ecosystem: 'pub', manager: 'flutter', name: 'http', version: '1.7.0', dev: true }),
    'flutter pub add dev:http:1.7.0',
  );
  assert.equal(
    display({ ecosystem: 'cpan', name: 'HTTP::Tiny', version: '0.088' }),
    'cpanm HTTP::Tiny@0.088',
  );
});

test('ecosystems without an add command produce a snippet for the named file', () => {
  const plan = getInstallPlan({
    ecosystem: 'maven',
    name: 'junit:junit',
    version: '4.13.2',
    dev: true,
  });
  assert.equal(plan.kind, 'snippet');
  assert.equal(plan.file, 'pom.xml');
  assert.match(plan.snippet, /<groupId>junit<\/groupId>[\s\S]*<scope>test<\/scope>/);
  const snippet = (request) => getInstallPlan(request).snippet;
  assert.equal(
    snippet({ ecosystem: 'maven', manager: 'gradle', name: 'junit:junit', version: '4.13.2' }),
    "implementation 'junit:junit:4.13.2'",
  );
  assert.equal(
    snippet({
      ecosystem: 'maven',
      manager: 'sbt',
      name: 'junit:junit',
      version: '4.13.2',
      dev: true,
    }),
    'libraryDependencies += "junit" % "junit" % "4.13.2" % Test',
  );
  assert.equal(
    snippet({ ecosystem: 'hex', name: 'jason', version: '1.4.5' }),
    '{:jason, "~> 1.4.5"}',
  );
  assert.equal(
    snippet({ ecosystem: 'hex', manager: 'rebar3', name: 'jason', version: '1.4.5' }),
    '{deps, [{jason, "1.4.5"}]}.',
  );
  assert.equal(
    snippet({ ecosystem: 'clojars', name: 'ring', version: '1.15.6' }),
    'ring/ring {:mvn/version "1.15.6"}',
  );
  assert.equal(
    snippet({ ecosystem: 'clojars', manager: 'lein', name: 'ring/ring', version: '1.15.6' }),
    '[ring "1.15.6"]',
  );
  assert.equal(snippet({ ecosystem: 'cran', name: 'dplyr' }), 'install.packages("dplyr")');
  assert.equal(
    snippet({ ecosystem: 'cran', manager: 'pak', name: 'dplyr', version: '1.2.1' }),
    'pak::pkg_install("dplyr@1.2.1")',
  );
  assert.equal(
    snippet({ ecosystem: 'hackage', name: 'aeson', version: '2.3.3.0' }),
    'build-depends: aeson ^>=2.3.3.0',
  );
  assert.equal(
    snippet({ ecosystem: 'nuget', manager: 'packagereference', name: 'Serilog', version: '4.0.0' }),
    '<PackageReference Include="Serilog" Version="4.0.0" />',
  );
  assert.throws(() => getInstallPlan({ ecosystem: 'maven', name: 'junit:junit' }), {
    code: 'VERSION_REQUIRED',
  });
});

test('names, versions and managers are validated before a plan exists', () => {
  const rejects = (request, code) =>
    assert.throws(() => getInstallPlan(request), { statusCode: 400, code });
  rejects({ ecosystem: 'npm', name: 'react && rm -rf ~' }, 'INVALID_PACKAGE_NAME');
  rejects({ ecosystem: 'pypi', name: 'requests', version: '2.0; echo' }, 'INVALID_VERSION');
  rejects(
    { ecosystem: 'maven', name: 'junit:junit', version: '4.13.2"/><evil' },
    'INVALID_VERSION',
  );
  rejects({ ecosystem: 'go', name: 'github.com/gorilla/mux', version: '1.8.1' }, 'INVALID_VERSION');
  rejects({ ecosystem: 'crates', manager: 'npm', name: 'serde' }, 'UNSUPPORTED_MANAGER');
  rejects({ ecosystem: 'pypi', manager: 'pip', name: 'pytest', dev: true }, 'DEV_UNSUPPORTED');
  rejects({ ecosystem: 'rust', name: 'serde' }, 'UNSUPPORTED_ECOSYSTEM');
});

test('npm keeps accepting tags and ranges on the command line', () => {
  assert.equal(
    getInstallPlan({ ecosystem: 'npm', name: 'react', version: '^18.2.0' }).display,
    'npm install react@^18.2.0',
  );
  assert.equal(
    getInstallPlan({ ecosystem: 'npm', name: 'react', version: 'latest' }).display,
    'npm install react@latest',
  );
});

test('canonical spellings are accepted for names that need them', () => {
  assert.equal(getInstallPlan({ ecosystem: 'cpan', name: 'HTTP-Tiny' }).name, 'HTTP::Tiny');
  assert.equal(
    getInstallPlan({ ecosystem: 'packagist', name: 'Monolog/Monolog' }).name,
    'monolog/monolog',
  );
  assert.equal(
    getInstallPlan({ ecosystem: 'clojars', manager: 'deps', name: 'ring', version: '1.0.0' }).name,
    'ring/ring',
  );
});

test('every command argument passes the CLI allow-list, for every manager of every ecosystem', () => {
  const examples = { version: { go: 'v1.2.3', hackage: '1.2.3.0' } };
  for (const { id, nameExample } of listEcosystems()) {
    for (const manager of listManagers(id)) {
      for (const dev of manager.dev ? [false, true] : [false]) {
        const plan = getInstallPlan({
          ecosystem: id,
          manager: manager.id,
          name: nameExample,
          version: examples.version[id] ?? '1.2.3',
          dev,
        });
        if (plan.kind !== 'command') continue;
        assert.ok(COMMAND_EXECUTABLES.includes(plan.command), plan.command);
        for (const argument of plan.args)
          assert.match(argument, SAFE_ARGUMENT, `${id}/${manager.id}`);
      }
    }
  }
  assert.ok(COMMAND_EXECUTABLES.every((name) => /^[a-z]+(?:-[a-z]+)*$/.test(name)));
});

test('a package page gets one plan per manager', () => {
  const plans = listInstallPlans({ ecosystem: 'pypi', name: 'requests', version: '2.34.2' });
  assert.deepEqual(
    plans.map((plan) => plan.manager),
    ['pip', 'uv', 'poetry', 'pipenv', 'pdm'],
  );
  assert.ok(plans.every((plan) => plan.display.includes('requests==2.34.2')));
});
