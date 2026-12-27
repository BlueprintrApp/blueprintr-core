import { RegistryError } from './http.js';
import { getManager, parsePackageSpec } from './install.js';
import { ACTIONS, managerActions, OSV_SCANNER } from './manager-actions.js';
import { getManagerFacts } from './managers.js';
import { resolvePackageName } from './package-name.js';
import { getEcosystem } from './registries/index.js';

export { ACTIONS } from './manager-actions.js';

const PHRASES = {
  list: 'list packages',
  outdated: 'check for newer versions',
  update: 'update packages',
  install: 'install a project’s packages',
  remove: 'remove packages',
  audit: 'check for known security problems',
  why: 'explain why a package is there',
};

/** Actions about one package, with the word for a request that does not name it. */
const NAMED = { update: '', remove: 'remove', why: 'explain' };

const badRequest = (message, code) => new RegistryError(message, 400, code);

/** The package an action is about, or '' when it covers the whole project. */
function actionName(ecosystem, commands, action, name) {
  if (!(action in NAMED)) return '';
  if (typeof name !== 'string' || !name.trim()) {
    if (NAMED[action]) throw badRequest(`Name the package to ${NAMED[action]}.`, 'NAME_REQUIRED');
    return '';
  }
  const spec = parsePackageSpec(name);
  if (spec.version) {
    throw badRequest(
      `Give the package name without a version: ${spec.name}.`,
      'VERSION_NOT_ALLOWED',
    );
  }
  if (commands.alsoNamedLike && !ecosystem.isValidName(spec.name)) {
    try {
      return resolvePackageName(getEcosystem(commands.alsoNamedLike), name);
    } catch {
      // Neither kind of name: report it in the terms of the project's own ecosystem.
    }
  }
  return resolvePackageName(ecosystem, name);
}

function unsupported(manager, commands, action, key, name) {
  const instead = commands.instead?.[key];
  if (instead) return badRequest(instead(name), 'ACTION_UNSUPPORTED');
  return badRequest(
    action === 'remove' && manager.file
      ? `${manager.label} has no remove command. Delete the dependency from ${manager.file}.`
      : `Blueprintr cannot ${PHRASES[action]} with ${manager.label} yet.`,
    'ACTION_UNSUPPORTED',
  );
}

const split = (command, name = '') =>
  command.split(' ').map((token) => token.replace('{name}', () => name));

/** The command for one action: the manager's own, or osv-scanner for an audit without one. */
function chooseCommand(commands, action, key, all) {
  if (action === 'audit' && !commands.audit && commands.auditFile) {
    return {
      executable: OSV_SCANNER.executable,
      command: `scan source --lockfile ${commands.auditFile}`,
    };
  }
  return {
    executable: commands.executable,
    command: (action === 'list' && all && commands.listAll) || commands[key],
  };
}

/** What the caller must know to run the command and to read its result correctly. */
function conditions(commands, action) {
  if (action === 'install' && commands.installFile) return { requiresFile: commands.installFile };
  if (action === 'why' && commands.whyEmptyMeansAbsent) return { emptyMeansAbsent: true };
  if (action !== 'audit') return {};
  if (commands.auditProblemText) return { problemText: commands.auditProblemText };
  if (commands.auditSnapshot) {
    return {
      snapshot: {
        command: commands.executable,
        args: split(commands.auditSnapshot),
        file: commands.auditFile,
      },
    };
  }
  return {
    ...(commands.auditFile ? { requiresFile: commands.auditFile } : {}),
    ...(commands.auditFileHint ? { requiresFileHint: commands.auditFileHint } : {}),
  };
}

/**
 * Builds the command that lists, checks, updates, installs, removes, audits or explains packages
 * with a project's own package manager. Names are validated before they reach a command. An
 * action the manager does not have is an ACTION_UNSUPPORTED error that says what to do instead.
 */
export function getActionPlan({
  ecosystem: ecosystemId,
  manager: managerId,
  action,
  name,
  all,
  yarn,
}) {
  const ecosystem = getEcosystem(ecosystemId);
  const manager = getManager(ecosystem.id, managerId);
  if (!ACTIONS.includes(action)) {
    throw badRequest(
      `Unsupported action "${String(action).slice(0, 40)}". Available: ${ACTIONS.join(', ')}.`,
      'UNSUPPORTED_ACTION',
    );
  }
  const commands = managerActions(ecosystem.id, manager.id, { yarn });
  const packageName = actionName(ecosystem, commands, action, name);
  const key = action === 'update' && !packageName ? 'updateAll' : action;
  const { executable, command } = chooseCommand(commands, action, key, all);
  if (!command) throw unsupported(manager, commands, action, key, packageName);

  const args = split(command, packageName);
  const scanner = executable === OSV_SCANNER.executable;
  return {
    ecosystem: ecosystem.id,
    manager: manager.id,
    managerLabel: manager.label,
    action,
    name: packageName,
    command: executable,
    args,
    display: [executable, ...args].join(' '),
    successCodes: commands[`${action}Codes`] ?? [0],
    toolLabel: scanner ? OSV_SCANNER.executable : manager.label,
    installUrl: (scanner ? OSV_SCANNER : getManagerFacts(ecosystem.id, manager.id)).installUrl,
    ...conditions(commands, action),
  };
}
