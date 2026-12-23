import { RegistryError } from './http.js';
import { getEcosystem } from './registries/index.js';

/**
 * How each ecosystem adds a dependency. A `command` manager runs a native add command, built
 * from plain argument tokens only. A `snippet` manager has no add command (Maven, Gradle, Mix,
 * Leiningen and others), so Blueprintr shows the text to paste into the named file and never
 * edits a manifest itself.
 */

const at = (name, version) => (version ? `${name}@${version}` : name);
const pinned = (name, version) => (version ? `${name}==${version}` : name);
const flag = (enabled, ...values) => (enabled ? values : []);

function command(id, label, executable, args, { needsProject = true, dev = true } = {}) {
  return Object.freeze({ id, label, kind: 'command', executable, args, needsProject, dev });
}

function snippet(id, label, file, language, render, { dev = true, requiresVersion = true } = {}) {
  return Object.freeze({
    id,
    label,
    kind: 'snippet',
    file,
    language,
    render,
    dev,
    requiresVersion,
  });
}

const npmFamily = [
  command('npm', 'npm', 'npm', ({ name, version, dev }) => [
    'install',
    ...flag(dev, '--save-dev'),
    at(name, version),
  ]),
  command('pnpm', 'pnpm', 'pnpm', ({ name, version, dev }) => [
    'add',
    ...flag(dev, '--save-dev'),
    at(name, version),
  ]),
  command('yarn', 'Yarn', 'yarn', ({ name, version, dev }) => [
    'add',
    ...flag(dev, '--dev'),
    at(name, version),
  ]),
  command('bun', 'Bun', 'bun', ({ name, version, dev }) => [
    'add',
    ...flag(dev, '--dev'),
    at(name, version),
  ]),
];

const MANAGERS = {
  npm: npmFamily,
  jsr: [
    command('deno', 'Deno', 'deno', ({ name, version, dev }) => [
      'add',
      ...flag(dev, '--dev'),
      `jsr:${at(name, version)}`,
    ]),
    command('jsr', 'npx jsr', 'npx', ({ name, version, dev }) => [
      'jsr',
      'add',
      ...flag(dev, '--save-dev'),
      at(name, version),
    ]),
  ],
  pypi: [
    command(
      'pip',
      'pip',
      'python',
      ({ name, version }) => ['-m', 'pip', 'install', pinned(name, version)],
      { needsProject: false, dev: false },
    ),
    command('uv', 'uv', 'uv', ({ name, version, dev }) => [
      'add',
      ...flag(dev, '--dev'),
      pinned(name, version),
    ]),
    command('poetry', 'Poetry', 'poetry', ({ name, version, dev }) => [
      'add',
      ...flag(dev, '--group', 'dev'),
      pinned(name, version),
    ]),
    command('pipenv', 'Pipenv', 'pipenv', ({ name, version, dev }) => [
      'install',
      ...flag(dev, '--dev'),
      pinned(name, version),
    ]),
    command('pdm', 'PDM', 'pdm', ({ name, version, dev }) => [
      'add',
      ...flag(dev, '--dev'),
      pinned(name, version),
    ]),
  ],
  conda: [
    command(
      'conda',
      'conda',
      'conda',
      ({ name, version }) => ['install', '--channel', 'conda-forge', pinned(name, version)],
      { needsProject: false, dev: false },
    ),
    command(
      'mamba',
      'mamba',
      'mamba',
      ({ name, version }) => ['install', '--channel', 'conda-forge', pinned(name, version)],
      { needsProject: false, dev: false },
    ),
    command('pixi', 'pixi', 'pixi', ({ name, version }) => ['add', pinned(name, version)], {
      dev: false,
    }),
  ],
  maven: [
    snippet('maven', 'Maven', 'pom.xml', 'xml', ({ name, version, dev }) => {
      const [group, artifact] = name.split(':');
      return [
        '<dependency>',
        `  <groupId>${group}</groupId>`,
        `  <artifactId>${artifact}</artifactId>`,
        `  <version>${version}</version>`,
        ...(dev ? ['  <scope>test</scope>'] : []),
        '</dependency>',
      ].join('\n');
    }),
    snippet(
      'gradle',
      'Gradle (Groovy)',
      'build.gradle',
      'groovy',
      ({ name, version, dev }) =>
        `${dev ? 'testImplementation' : 'implementation'} '${name}:${version}'`,
    ),
    snippet(
      'gradle-kotlin',
      'Gradle (Kotlin)',
      'build.gradle.kts',
      'kotlin',
      ({ name, version, dev }) =>
        `${dev ? 'testImplementation' : 'implementation'}("${name}:${version}")`,
    ),
    snippet('sbt', 'sbt', 'build.sbt', 'scala', ({ name, version, dev }) => {
      const [group, artifact] = name.split(':');
      return `libraryDependencies += "${group}" % "${artifact}" % "${version}"${dev ? ' % Test' : ''}`;
    }),
  ],
  nuget: [
    command(
      'dotnet',
      '.NET CLI',
      'dotnet',
      ({ name, version }) => [
        'add',
        'package',
        name,
        ...flag(Boolean(version), '--version', version),
      ],
      { dev: false },
    ),
    snippet(
      'packagereference',
      'PackageReference',
      'your .csproj or .fsproj file',
      'xml',
      ({ name, version }) => `<PackageReference Include="${name}" Version="${version}" />`,
      { dev: false },
    ),
  ],
  crates: [
    command('cargo', 'Cargo', 'cargo', ({ name, version, dev }) => [
      'add',
      ...flag(dev, '--dev'),
      at(name, version),
    ]),
  ],
  go: [
    command(
      'go',
      'go get',
      'go',
      ({ name, version }) => ['get', `${name}@${version || 'latest'}`],
      {
        dev: false,
      },
    ),
  ],
  packagist: [
    command('composer', 'Composer', 'composer', ({ name, version, dev }) => [
      'require',
      ...flag(dev, '--dev'),
      version ? `${name}:${version}` : name,
    ]),
  ],
  rubygems: [
    command('bundler', 'Bundler', 'bundle', ({ name, version, dev }) => [
      'add',
      name,
      ...flag(Boolean(version), '--version', version),
      ...flag(dev, '--group', 'development'),
    ]),
    command(
      'gem',
      'gem',
      'gem',
      ({ name, version }) => ['install', name, ...flag(Boolean(version), '--version', version)],
      { needsProject: false, dev: false },
    ),
  ],
  pub: [
    command('dart', 'Dart', 'dart', ({ name, version, dev }) => [
      'pub',
      'add',
      `${dev ? 'dev:' : ''}${name}${version ? `:${version}` : ''}`,
    ]),
    command('flutter', 'Flutter', 'flutter', ({ name, version, dev }) => [
      'pub',
      'add',
      `${dev ? 'dev:' : ''}${name}${version ? `:${version}` : ''}`,
    ]),
  ],
  hex: [
    snippet(
      'mix',
      'Mix',
      'mix.exs (deps)',
      'elixir',
      ({ name, version, dev }) =>
        `{:${name}, "~> ${version}"${dev ? ', only: [:dev, :test], runtime: false' : ''}}`,
    ),
    snippet('rebar3', 'rebar3', 'rebar.config', 'erlang', ({ name, version, dev }) =>
      dev
        ? `{profiles, [{test, [{deps, [{${name}, "${version}"}]}]}]}.`
        : `{deps, [{${name}, "${version}"}]}.`,
    ),
  ],
  cran: [
    snippet('r', 'R', 'the R console', 'r', ({ name }) => `install.packages("${name}")`, {
      dev: false,
      requiresVersion: false,
    }),
    snippet(
      'renv',
      'renv',
      'the R console',
      'r',
      ({ name, version }) => `renv::install("${at(name, version)}")`,
      { dev: false, requiresVersion: false },
    ),
    snippet(
      'pak',
      'pak',
      'the R console',
      'r',
      ({ name, version }) => `pak::pkg_install("${at(name, version)}")`,
      { dev: false, requiresVersion: false },
    ),
  ],
  cpan: [
    command('cpanm', 'cpanm', 'cpanm', ({ name, version }) => [at(name, version)], {
      needsProject: false,
      dev: false,
    }),
    snippet(
      'cpanfile',
      'cpanfile',
      'cpanfile',
      'perl',
      ({ name, version, dev }) => {
        const line = `requires '${name}'${version ? `, '${version}'` : ''};`;
        return dev ? `on 'develop' => sub {\n    ${line}\n};` : line;
      },
      { requiresVersion: false },
    ),
  ],
  clojars: [
    snippet('deps', 'Clojure CLI', 'deps.edn', 'clojure', ({ name, version, dev }) => {
      const coordinate = `${name} {:mvn/version "${version}"}`;
      return dev ? `:aliases {:dev {:extra-deps {${coordinate}}}}` : coordinate;
    }),
    snippet('lein', 'Leiningen', 'project.clj', 'clojure', ({ name, version, dev }) => {
      const [group, artifact] = name.split('/');
      const vector = `[${group === artifact ? artifact : name} "${version}"]`;
      return dev ? `:profiles {:dev {:dependencies [${vector}]}}` : vector;
    }),
  ],
  hackage: [
    snippet(
      'cabal',
      'Cabal',
      'your .cabal file (build-depends)',
      'cabal',
      ({ name, version }) => `build-depends: ${name} ^>=${version}`,
      { dev: false },
    ),
    snippet(
      'stack',
      'Stack',
      'package.yaml',
      'yaml',
      ({ name, version }) => `dependencies:\n  - ${name} ^>=${version}`,
      { dev: false },
    ),
  ],
};

/** npm accepts tags and ranges such as latest or ^18.2.0 on the command line. */
const NPM_REQUEST = /^(?:latest|[~^]?[A-Za-z0-9][A-Za-z0-9.+_~-]{0,127})$/;

/** Every executable a command manager may start, for an installer's allow-list. */
export const COMMAND_EXECUTABLES = Object.freeze([
  ...new Set(
    Object.values(MANAGERS)
      .flat()
      .filter((manager) => manager.kind === 'command')
      .map((manager) => manager.executable),
  ),
]);

export function listManagers(ecosystemId) {
  const ecosystem = getEcosystem(ecosystemId);
  return MANAGERS[ecosystem.id].map(
    ({ id, label, kind, file, needsProject, dev, requiresVersion }) => ({
      id,
      label,
      kind,
      dev,
      ...(kind === 'command' ? { needsProject } : { file, requiresVersion }),
    }),
  );
}

export function getManager(ecosystemId, managerId) {
  const ecosystem = getEcosystem(ecosystemId);
  const managers = MANAGERS[ecosystem.id];
  if (managerId === undefined || managerId === null || managerId === '') return managers[0];
  const manager = managers.find((entry) => entry.id === String(managerId).toLowerCase());
  if (!manager) {
    throw new RegistryError(
      `${ecosystem.name} packages install with ${managers.map((entry) => entry.id).join(', ')}, not "${managerId}".`,
      400,
      'UNSUPPORTED_MANAGER',
    );
  }
  return manager;
}

/**
 * Splits `name@version` at the last '@' that does not start the name, so scoped names such as
 * @scope/pkg and Go module paths keep their own '@'-free shape.
 */
export function parsePackageSpec(spec) {
  const value = typeof spec === 'string' ? spec.trim() : '';
  const separator = value.lastIndexOf('@');
  if (separator <= 0) return { name: value, version: '' };
  return { name: value.slice(0, separator), version: value.slice(separator + 1) };
}

/**
 * Builds the install plan for one package: a command to run, or a snippet to paste. Every
 * name and version is validated against its ecosystem before it reaches a command or a file.
 */
export function getInstallPlan({ ecosystem: ecosystemId, manager: managerId, name, version, dev }) {
  const ecosystem = getEcosystem(ecosystemId);
  const manager = getManager(ecosystem.id, managerId);
  const raw = typeof name === 'string' ? name.trim() : '';
  // Keep the name as typed when it is valid; otherwise try the registry's canonical spelling,
  // such as ring for ring/ring or HTTP-Tiny for HTTP::Tiny.
  const packageName =
    ecosystem.isValidName(raw) || !ecosystem.normalizeName ? raw : ecosystem.normalizeName(raw);
  if (!ecosystem.isValidName(packageName)) {
    throw new RegistryError(
      `Enter a valid ${ecosystem.name} package name, such as ${ecosystem.nameExample}.`,
      400,
      'INVALID_PACKAGE_NAME',
    );
  }
  const requested = typeof version === 'string' ? version.trim() : '';
  const validVersion =
    ecosystem.id === 'npm' ? NPM_REQUEST.test(requested) : ecosystem.isValidVersion(requested);
  if (requested && !validVersion) {
    throw new RegistryError(
      `"${requested}" is not a valid ${ecosystem.name} version.`,
      400,
      'INVALID_VERSION',
    );
  }
  if (dev && !manager.dev) {
    throw new RegistryError(
      `${manager.label} has no development-only dependency option. Add it without --dev, or choose another manager.`,
      400,
      'DEV_UNSUPPORTED',
    );
  }
  const input = { name: packageName, version: requested, dev: Boolean(dev) };
  const base = {
    ecosystem: ecosystem.id,
    manager: manager.id,
    managerLabel: manager.label,
    name: packageName,
    version: requested,
    dev: Boolean(dev),
  };
  if (manager.kind === 'snippet') {
    if (manager.requiresVersion && !requested) {
      throw new RegistryError(
        `${manager.label} needs an exact version. Add one, such as ${packageName}@1.2.3.`,
        400,
        'VERSION_REQUIRED',
      );
    }
    const text = manager.render(input);
    return {
      ...base,
      kind: 'snippet',
      file: manager.file,
      language: manager.language,
      snippet: text,
      display: text,
    };
  }
  const args = manager.args(input);
  return {
    ...base,
    kind: 'command',
    command: manager.executable,
    args,
    needsProject: manager.needsProject,
    display: [manager.executable, ...args].join(' '),
  };
}

/** Every manager's plan for one exact version: what a package page offers to copy. */
export function listInstallPlans({ ecosystem, name, version }) {
  return MANAGERS[getEcosystem(ecosystem).id].map((manager) =>
    getInstallPlan({ ecosystem, manager: manager.id, name, version }),
  );
}
