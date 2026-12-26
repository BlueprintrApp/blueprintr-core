/**
 * What each package manager runs to list, check, update, install and remove packages.
 *
 * Commands are written as they are typed. They are split at the spaces first, and only then is
 * {name} replaced, so a name always stays inside one argument. An action that is not listed has
 * no command, and `instead` can say what to do about it.
 *
 *   list, listAll      direct dependencies; everything they pull in (listAll defaults to list)
 *   update, updateAll  one package; every package
 */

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
};

const deno = {
  executable: 'deno',
  list: 'list --depth 0',
  listAll: 'list',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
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
};

const pipenv = {
  executable: 'pipenv',
  list: 'graph',
  outdated: 'update --outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'uninstall {name}',
};

const pdm = {
  executable: 'pdm',
  list: 'list',
  outdated: 'outdated',
  update: 'update {name}',
  updateAll: 'update',
  install: 'install',
  remove: 'remove {name}',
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
};

const dotnet = {
  executable: 'dotnet',
  list: 'list package',
  listAll: 'list package --include-transitive',
  outdated: 'list package --outdated',
  update: 'add package {name}',
  install: 'restore',
  remove: 'remove package {name}',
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
};

const go = {
  executable: 'go',
  list: 'list -m all',
  outdated: 'list -m -u all',
  update: 'get -u {name}',
  updateAll: 'get -u ./...',
  install: 'mod download',
  remove: 'get {name}@none',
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
};

const pub = (executable) => ({
  executable,
  list: 'pub deps -s compact',
  outdated: 'pub outdated',
  update: 'pub upgrade {name}',
  updateAll: 'pub upgrade',
  install: 'pub get',
  remove: 'pub remove {name}',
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

const MANAGER_ACTIONS = {
  npm: { npm, pnpm, yarn: yarnClassic, bun },
  jsr: { deno, jsr },
  pypi: { pip, uv, poetry, pipenv, pdm },
  conda: { conda: conda('conda'), mamba: conda('mamba'), pixi },
  nuget: { dotnet },
  crates: { cargo },
  go: { go },
  packagist: { composer },
  rubygems: { bundler, gem },
  pub: { dart: pub('dart'), flutter: pub('flutter') },
  hex: { mix },
  cran: {
    r: inConsole('R', 'remove.packages'),
    renv: inConsole('renv', 'renv::remove'),
    pak: inConsole('pak', 'pak::pkg_remove'),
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

export const ACTIONS = Object.freeze(['list', 'outdated', 'update', 'install', 'remove']);

/** One manager's commands; empty when it has none. Yarn 2 and newer has its own set. */
export function managerActions(ecosystemId, managerId, { yarn } = {}) {
  if (ecosystemId === 'npm' && managerId === 'yarn' && yarn === 'berry') return yarnBerry;
  return MANAGER_ACTIONS[ecosystemId]?.[managerId] ?? {};
}

/** The actions one manager supports, in the order of ACTIONS. */
export function supportedActions(ecosystemId, managerId) {
  const commands = managerActions(ecosystemId, managerId);
  return ACTIONS.filter((action) => commands[action]);
}

/** Every executable the commands above start. */
export const ACTION_EXECUTABLES = Object.freeze([
  ...new Set(
    Object.values(MANAGER_ACTIONS)
      .flatMap((managers) => Object.values(managers))
      .map((commands) => commands.executable)
      .filter(Boolean),
  ),
]);
