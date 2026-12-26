import { RegistryError } from './http.js';
import { getManager, parsePackageSpec } from './install.js';
import { ACTIONS, managerActions } from './manager-actions.js';
import { resolvePackageName } from './package-name.js';
import { getEcosystem } from './registries/index.js';

export { ACTIONS } from './manager-actions.js';

const PHRASES = {
  list: 'list packages',
  outdated: 'check for newer versions',
  update: 'update packages',
  install: 'install a project’s packages',
  remove: 'remove packages',
};

const badRequest = (message, code) => new RegistryError(message, 400, code);

/** The package an action is about, or '' when it covers the whole project. */
function actionName(ecosystem, action, name) {
  if (action !== 'remove' && action !== 'update') return '';
  if (typeof name !== 'string' || !name.trim()) {
    if (action === 'remove') throw badRequest('Name the package to remove.', 'NAME_REQUIRED');
    return '';
  }
  const spec = parsePackageSpec(name);
  if (spec.version) {
    throw badRequest(
      `Give the package name without a version: ${spec.name}.`,
      'VERSION_NOT_ALLOWED',
    );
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

/**
 * Builds the command that lists, checks, updates, installs or removes packages with a project's
 * own package manager. Names are validated before they reach a command. An action the manager
 * does not have is an ACTION_UNSUPPORTED error that says what to do instead.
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
  const packageName = actionName(ecosystem, action, name);
  const commands = managerActions(ecosystem.id, manager.id, { yarn });
  const key = action === 'update' && !packageName ? 'updateAll' : action;
  const command = (action === 'list' && all && commands.listAll) || commands[key];
  if (!command) throw unsupported(manager, commands, action, key, packageName);

  const args = command.split(' ').map((token) => token.replace('{name}', () => packageName));
  return {
    ecosystem: ecosystem.id,
    manager: manager.id,
    managerLabel: manager.label,
    action,
    name: packageName,
    command: commands.executable,
    args,
    display: [commands.executable, ...args].join(' '),
    successCodes: (action === 'outdated' && commands.outdatedCodes) || [0],
    ...(action === 'install' && commands.installFile ? { requiresFile: commands.installFile } : {}),
  };
}
