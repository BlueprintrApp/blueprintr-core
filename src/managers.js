import { getManager } from './install.js';
import { getEcosystem } from './registries/index.js';

export { OSV_SCANNER } from './manager-actions.js';

/**
 * What a check of someone's machine needs to know about each package manager: how it reports its
 * version, the lockfiles it writes, where to get it, and which version first had a command that
 * Blueprintr runs. A minimum belongs here only when it was confirmed by running the version
 * before it.
 */

const tool = (command, installUrl, { args = ['--version'], after, lockfiles, minimums } = {}) => ({
  version: { command, args, ...(after ? { after } : {}) },
  lockfiles: lockfiles ?? [],
  installUrl,
  minimums: minimums ?? [],
});

const NODE = 'https://docs.npmjs.com/downloading-and-installing-node-js-and-npm';
const PUBSPEC = { lockfiles: ['pubspec.lock'] };

const FACTS = {
  npm: {
    npm: tool('npm', NODE, { lockfiles: ['package-lock.json', 'npm-shrinkwrap.json'] }),
    pnpm: tool('pnpm', 'https://pnpm.io/installation', { lockfiles: ['pnpm-lock.yaml'] }),
    yarn: tool('yarn', 'https://yarnpkg.com/getting-started/install', {
      lockfiles: ['yarn.lock'],
    }),
    bun: tool('bun', 'https://bun.com/docs/installation', {
      lockfiles: ['bun.lock', 'bun.lockb'],
      minimums: [
        { version: '1.2.15', action: 'audit' },
        { version: '1.2.19', action: 'why' },
      ],
    }),
  },
  jsr: {
    deno: tool('deno', 'https://docs.deno.com/runtime/getting_started/installation/', {
      lockfiles: ['deno.lock'],
      minimums: [
        { version: '2.9.0', action: 'list' },
        { version: '2.1.0', action: 'outdated' },
        { version: '2.4.0', action: 'update' },
        { version: '2.6.0', action: 'audit' },
        { version: '2.8.0', action: 'why' },
      ],
    }),
    jsr: tool('npx', NODE),
  },
  pypi: {
    pip: tool('python', 'https://pip.pypa.io/en/stable/installation/', {
      args: ['-m', 'pip', '--version'],
    }),
    uv: tool('uv', 'https://docs.astral.sh/uv/getting-started/installation/', {
      lockfiles: ['uv.lock'],
      minimums: [{ version: '0.10.8', action: 'audit' }],
    }),
    poetry: tool('poetry', 'https://python-poetry.org/docs/', { lockfiles: ['poetry.lock'] }),
    pipenv: tool('pipenv', 'https://pipenv.pypa.io/en/latest/installation.html', {
      lockfiles: ['Pipfile.lock'],
    }),
    pdm: tool('pdm', 'https://pdm-project.org/en/latest/', { lockfiles: ['pdm.lock'] }),
  },
  conda: {
    conda: tool(
      'conda',
      'https://docs.conda.io/projects/conda/en/latest/user-guide/install/index.html',
    ),
    mamba: tool(
      'mamba',
      'https://mamba.readthedocs.io/en/latest/installation/mamba-installation.html',
    ),
    pixi: tool('pixi', 'https://pixi.prefix.dev/latest/installation/', {
      lockfiles: ['pixi.lock'],
    }),
  },
  nuget: { dotnet: tool('dotnet', 'https://dotnet.microsoft.com/download') },
  crates: { cargo: tool('cargo', 'https://rustup.rs', { lockfiles: ['Cargo.lock'] }) },
  go: { go: tool('go', 'https://go.dev/doc/install', { args: ['version'] }) },
  packagist: {
    composer: tool('composer', 'https://getcomposer.org/download/', {
      lockfiles: ['composer.lock'],
    }),
  },
  rubygems: {
    bundler: tool('bundle', 'https://bundler.io', { lockfiles: ['Gemfile.lock'] }),
    gem: tool('gem', 'https://www.ruby-lang.org/en/documentation/installation/'),
  },
  pub: {
    dart: tool('dart', 'https://dart.dev/get-dart', PUBSPEC),
    flutter: tool('flutter', 'https://docs.flutter.dev/install', PUBSPEC),
  },
  // The first line of `mix --version` is the version of Erlang.
  hex: {
    mix: tool('mix', 'https://elixir-lang.org/install.html', {
      after: 'Mix',
      lockfiles: ['mix.lock'],
    }),
  },
  cpan: { cpanm: tool('cpanm', 'https://metacpan.org/dist/App-cpanminus') },
};

/** Managers that Blueprintr never starts, such as Maven. */
const NEVER_STARTED = { version: null, lockfiles: [], installUrl: '', minimums: [] };

export function getManagerFacts(ecosystemId, managerId) {
  const ecosystem = getEcosystem(ecosystemId);
  const manager = getManager(ecosystem.id, managerId);
  return structuredClone(FACTS[ecosystem.id]?.[manager.id] ?? NEVER_STARTED);
}
