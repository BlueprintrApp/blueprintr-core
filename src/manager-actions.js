/**
 * What each package manager runs to list, check, update, install, remove, audit and explain
 * packages.
 *
 * Commands are written as they are typed. They are split at the spaces first, and only then is
 * {name} replaced, so a name always stays inside one argument. An action that is not listed has
 * no command, and `instead` can say what to do about it.
 *
 *   list, listAll      direct dependencies; everything they pull in (listAll defaults to list)
 *   update, updateAll  one package; every package
 *   alsoNamedLike      another ecosystem whose package names it accepts
 *   audit, auditFile   its own command, and the file it needs; without a command of its own,
 *                      osv-scanner checks that file
 */

/** How `blueprintr install` creates a missing lockfile. */
const INSTALL_HINT = 'Create it with "blueprintr install".';

/** Exit code 1 from these commands means that newer versions exist, not that they failed. */
const UPDATES_EXIST = [0, 1];

const npm = {
  executable: 'npm',
  list: 'ls --depth=0',
  listAll: 'ls --all',
  outdated: 'outdated',
  outdatedCodes: UPDATES_EXIST,
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'uninstall {name}',
  audit: 'audit',
  why: 'explain {name}',
};

const pnpm = {
  executable: 'pnpm',
  list: 'list --depth 0',
  listAll: 'list --depth Infinity',
  outdated: 'outdated',
  outdatedCodes: UPDATES_EXIST,
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  audit: 'audit',
  why: 'why {name}',
  whyEmptyMeansAbsent: true,
};

const yarnClassic = {
  executable: 'yarn',
  list: 'list --depth=0',
  listAll: 'list',
  outdated: 'outdated',
  outdatedCodes: UPDATES_EXIST,
  update: 'upgrade {name}',
  updateAll: 'upgrade',
  install: 'install',
  remove: 'remove {name}',
  audit: 'audit',
  why: 'why {name}',
};

const chooseInteractively = () =>
  'Run "yarn upgrade-interactive" to see and choose newer versions.';

const yarnBerry = {
  executable: 'yarn',
  list: 'info --name-only',
  listAll: 'info --name-only --all --recursive',
  update: 'up {name}',
  install: 'install',
  remove: 'remove {name}',
  audit: 'npm audit --all --recursive',
  why: 'why {name} --recursive',
  whyEmptyMeansAbsent: true,
  instead: { outdated: chooseInteractively, updateAll: chooseInteractively },
};

const bun = {
  executable: 'bun',
  list: 'pm ls',
  listAll: 'pm ls --all',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  audit: 'audit',
  why: 'why {name}',
};

const deno = {
  executable: 'deno',
  // deno.json lists npm packages too, under their own names.
  alsoNamedLike: 'npm',
  list: 'list --depth 0',
  listAll: 'list',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  // Without a lockfile it checks nothing, and still reports that all is well.
  audit: 'audit',
  auditFile: 'deno.lock',
  auditFileHint: INSTALL_HINT,
  why: 'why {name}',
};

const managedByNpm = () => 'JSR packages in package.json are managed by npm. Use --ecosystem npm.';

const jsr = {
  executable: 'npx',
  remove: 'jsr remove {name}',
  instead: {
    list: managedByNpm,
    outdated: managedByNpm,
    update: managedByNpm,
    updateAll: managedByNpm,
    install: managedByNpm,
    audit: managedByNpm,
    why: managedByNpm,
  },
};

const pip = {
  executable: 'python',
  list: '-m pip list',
  outdated: '-m pip list --outdated',
  update: '-m pip install --upgrade {name}',
  install: '-m pip install -r requirements.txt',
  installFile: 'requirements.txt',
  // Without --yes, pip asks a question and fails outside a terminal.
  remove: '-m pip uninstall --yes {name}',
  // requirements.txt may name packages without a version. osv-scanner cannot check those, and
  // still reports that all is well, so it gets the exact versions that are installed.
  auditFile: 'requirements.txt',
  auditSnapshot: '-m pip list --format=freeze --exclude pip',
  why: '-m pip show {name}',
  instead: {
    updateAll: () => 'pip cannot update everything at once. Name the package to update.',
  },
};

const uv = {
  executable: 'uv',
  list: 'tree --depth 1',
  listAll: 'tree',
  outdated: 'tree --depth 1 --outdated',
  update: 'sync --upgrade-package {name}',
  updateAll: 'sync --upgrade',
  install: 'sync',
  remove: 'remove {name}',
  audit: 'audit',
  why: 'tree --invert --package {name}',
  whyEmptyMeansAbsent: true,
};

const poetry = {
  executable: 'poetry',
  list: 'show --top-level',
  listAll: 'show',
  outdated: 'show --top-level --outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  auditFile: 'poetry.lock',
  auditFileHint: INSTALL_HINT,
  why: 'show {name}',
};

const pipenv = {
  executable: 'pipenv',
  list: 'graph',
  outdated: 'update --outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'uninstall {name}',
  // `pipenv audit` stops to ask whether it may install pip-audit.
  auditFile: 'Pipfile.lock',
  auditFileHint: INSTALL_HINT,
  why: 'graph --reverse',
};

const pdm = {
  executable: 'pdm',
  list: 'list',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  auditFile: 'pdm.lock',
  auditFileHint: INSTALL_HINT,
  why: 'list --tree --reverse {name}',
  whyEmptyMeansAbsent: true,
};

const conda = (executable) => ({
  executable,
  list: 'list',
  outdated: 'update --all --dry-run',
  update: 'update {name}',
  updateAll: 'update --all',
  remove: 'remove {name}',
});

const pixi = {
  executable: 'pixi',
  list: 'list --explicit',
  listAll: 'list',
  outdated: 'update --dry-run',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  why: 'tree --invert {name}',
};

const dotnet = {
  executable: 'dotnet',
  list: 'list package',
  listAll: 'list package --include-transitive',
  outdated: 'list package --outdated',
  update: 'add package {name}',
  install: 'restore',
  remove: 'remove package {name}',
  audit: 'list package --vulnerable --include-transitive',
  // It exits with 0 even when it lists vulnerable packages, each with a link to its advisory.
  auditProblemText: 'https://github.com/advisories/',
  why: 'nuget why {name}',
  instead: {
    updateAll: () =>
      'Name the package to update, or run "dotnet package update" (.NET 10 SDK or newer).',
  },
};

const cargo = {
  executable: 'cargo',
  list: 'tree --depth 1',
  listAll: 'tree',
  outdated: 'update --dry-run --verbose',
  update: 'update {name}',
  updateAll: 'update',
  install: 'fetch',
  remove: 'remove {name}',
  auditFile: 'Cargo.lock',
  auditFileHint: INSTALL_HINT,
  why: 'tree --invert {name}',
};

const go = {
  executable: 'go',
  list: 'list -m all',
  outdated: 'list -m -u all',
  update: 'get -u {name}',
  updateAll: 'get -u ./...',
  install: 'mod download',
  remove: 'get {name}@none',
  auditFile: 'go.mod',
  why: 'mod why -m {name}',
};

const composer = {
  executable: 'composer',
  list: 'show --direct',
  listAll: 'show',
  outdated: 'outdated --direct',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
  // Without --locked it checks what is installed, and passes when that is nothing.
  audit: 'audit --locked',
  auditFile: 'composer.lock',
  auditFileHint: INSTALL_HINT,
  why: 'why {name}',
};

const bundler = {
  executable: 'bundle',
  list: 'list',
  outdated: 'outdated --only-explicit',
  outdatedCodes: UPDATES_EXIST,
  update: 'update {name}',
  updateAll: 'update --all',
  install: 'install',
  remove: 'remove {name}',
  auditFile: 'Gemfile.lock',
  auditFileHint: INSTALL_HINT,
  why: 'info {name}',
};

const gem = {
  executable: 'gem',
  list: 'list',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  // With several versions installed, gem asks which one. Outside a terminal it then removes
  // nothing and still reports success, so every version is named up front.
  remove: 'uninstall {name} --all --executables',
  why: 'dependency {name} --reverse-dependencies',
};

const pub = (executable, label) => ({
  executable,
  list: 'pub deps -s compact',
  outdated: 'pub outdated',
  update: 'pub upgrade {name}',
  updateAll: 'pub upgrade',
  install: 'pub get',
  remove: 'pub remove {name}',
  auditFile: 'pubspec.lock',
  auditFileHint: INSTALL_HINT,
  instead: {
    why: (name) =>
      `${label} has no why command. Run "${executable} pub deps" and look for ${name}.`,
  },
});

const mix = {
  executable: 'mix',
  list: 'deps',
  listAll: 'deps.tree',
  outdated: 'hex.outdated',
  outdatedCodes: UPDATES_EXIST,
  update: 'deps.update {name}',
  updateAll: 'deps.update --all',
  install: 'deps.get',
  audit: 'hex.audit',
  // Lists who requires the package, and whether they allow its newest version.
  why: 'hex.outdated {name}',
  whyCodes: UPDATES_EXIST,
  instead: {
    remove: () =>
      'Mix has no remove command. Delete the dependency from mix.exs, then run "mix deps.clean --unused --unlock".',
  },
};

const inConsole = (label, call) => ({
  instead: {
    remove: (name) => `${label} has no remove command. Run ${call}("${name}") in the R console.`,
  },
});

const gradle = {
  auditFile: 'gradle.lockfile',
  auditFileHint:
    'Turn on dependency locking in the build file, then create it with "gradle dependencies --write-locks".',
};

const MANAGER_ACTIONS = {
  npm: { npm, pnpm, yarn: yarnClassic, bun },
  jsr: { deno, jsr },
  pypi: { pip, uv, poetry, pipenv, pdm },
  conda: { conda: conda('conda'), mamba: conda('mamba'), pixi },
  // Maven and Stack have no audit on purpose. osv-scanner skips the versions that a pom.xml
  // inherits and the packages of a Stack snapshot, and still reports that all is well.
  maven: { gradle, 'gradle-kotlin': gradle },
  nuget: { dotnet },
  crates: { cargo },
  go: { go },
  packagist: { composer },
  rubygems: { bundler, gem },
  pub: { dart: pub('dart', 'Dart'), flutter: pub('flutter', 'Flutter') },
  hex: { mix },
  cran: {
    r: inConsole('R', 'remove.packages'),
    renv: {
      ...inConsole('renv', 'renv::remove'),
      auditFile: 'renv.lock',
      auditFileHint: 'Create it with renv::snapshot() in the R console.',
    },
    pak: inConsole('pak', 'pak::pkg_remove'),
  },
  hackage: {
    cabal: {
      auditFile: 'cabal.project.freeze',
      auditFileHint: 'Create it with "cabal freeze".',
    },
  },
  cpan: {
    cpanm: {
      instead: {
        remove: (name) =>
          `Blueprintr cannot remove packages with cpanm yet. Run "cpanm --uninstall ${name}".`,
      },
    },
  },
};

export const ACTIONS = Object.freeze([
  'list',
  'outdated',
  'update',
  'install',
  'remove',
  'audit',
  'why',
]);

/** Checks the packages of managers that have no audit command of their own. */
export const OSV_SCANNER = Object.freeze({
  executable: 'osv-scanner',
  installUrl: 'https://google.github.io/osv-scanner/installation/',
});

/** One manager's commands; empty when it has none. Yarn 2 and newer has its own set. */
export function managerActions(ecosystemId, managerId, { yarn } = {}) {
  if (ecosystemId === 'npm' && managerId === 'yarn' && yarn === 'berry') return yarnBerry;
  return MANAGER_ACTIONS[ecosystemId]?.[managerId] ?? {};
}

/** The actions one manager supports, in the order of ACTIONS. */
export function supportedActions(ecosystemId, managerId) {
  const commands = managerActions(ecosystemId, managerId);
  return ACTIONS.filter((action) => commands[action] || (action === 'audit' && commands.auditFile));
}

/** Every executable the commands above start. */
export const ACTION_EXECUTABLES = Object.freeze([
  ...new Set([
    ...Object.values(MANAGER_ACTIONS)
      .flatMap((managers) => Object.values(managers))
      .map((commands) => commands.executable)
      .filter(Boolean),
    OSV_SCANNER.executable,
  ]),
]);
