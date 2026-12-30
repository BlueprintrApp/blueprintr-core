import { RegistryError } from './http.js';
import { getManager } from './install.js';
import { isNpmPackageName } from './npm-registry.js';
import { parseVersion } from './versions.js';

const badRequest = (message, code) => new RegistryError(message, 400, code);

function checked({ name, version }) {
  if (!isNpmPackageName(name) || name.startsWith('-')) {
    throw badRequest('Enter a valid npm package name.', 'INVALID_PACKAGE_NAME');
  }
  if (version !== undefined && !/^[~^]?\d/.test(version)) {
    throw badRequest(`"${version}" is not a valid npm version.`, 'INVALID_VERSION');
  }
  if (version !== undefined && !parseVersion(version.replace(/^[~^]/, ''))) {
    throw badRequest(`"${version}" is not a valid npm version.`, 'INVALID_VERSION');
  }
  return version === undefined ? name : `${name}@${version}`;
}

function plan(manager, args) {
  const { id, label } = getManager('npm', manager);
  return {
    manager: id,
    managerLabel: label,
    command: id,
    args,
    display: [id, ...args].join(' '),
  };
}

/**
 * What to write in package.json for a newer version, in the way the project wrote the old one:
 * "^1.2.0" stays open for updates, and "1.2.0" stays exact. Null for anything else, such as ">=1",
 * a tag, another name or a workspace, which only a person can decide about.
 */
export function rangeFor(declared, version) {
  const match = /^([~^]?)(.+)$/.exec(String(declared ?? '').trim());
  return match && parseVersion(match[2]) && parseVersion(version) ? `${match[1]}${version}` : null;
}

const DEV_FLAG = { npm: '--save-dev', pnpm: '--save-dev', yarn: '--dev', bun: '--dev' };

/**
 * The commands that write new versions to package.json and install them. `version` is what
 * package.json should say, such as "^4.6.7" from rangeFor, or left out for the newest one. One
 * command takes all packages of a kind, so that those which need each other move together.
 */
export function getAddPlans({ manager: managerId, packages }) {
  const { id } = getManager('npm', managerId);
  const groups = new Map();
  for (const item of packages) {
    // Without the flag, npm writes ^1.2.0 when it is asked for 1.2.0.
    const exact = id === 'npm' && /^\d/.test(item.version ?? '');
    const flags = [...(item.dev ? [DEV_FLAG[id]] : []), ...(exact ? ['--save-exact'] : [])];
    const key = flags.join(' ');
    const group = groups.get(key) ?? { flags, specs: [] };
    group.specs.push(checked(item));
    groups.set(key, group);
  }
  const verb = id === 'npm' ? 'install' : 'add';
  return [...groups.values()].map(({ flags, specs }) => plan(id, [verb, ...flags, ...specs]));
}

/**
 * The command that renews packages deep in the tree, inside the ranges of what brought them in.
 * Null for managers that cannot: Yarn 1 has no such command, and Bun would add them to
 * package.json.
 */
export function getDeepUpdatePlan({ manager: managerId, yarn = 'classic', names }) {
  const { id } = getManager('npm', managerId);
  const specs = [...new Set(names)].map((name) => checked({ name }));
  if (!specs.length) return null;
  if (id === 'npm') return plan(id, ['update', ...specs]);
  // Without a depth, pnpm renews only what package.json lists. Since version 12 it takes no "Infinity".
  if (id === 'pnpm') return plan(id, ['update', '--depth', '100', ...specs]);
  if (id === 'yarn' && yarn === 'berry') return plan(id, ['up', '--recursive', ...specs]);
  return null;
}

/**
 * Lines to paste that force a version of a package deep in the tree, for when what brought it in
 * does not allow it. Blueprintr does not write them itself.
 */
export function getOverride({ manager: managerId, name, from, to }) {
  const { id } = getManager('npm', managerId);
  checked({ name, version: from });
  checked({ name, version: to });
  const one = `${name}@${from}`;
  if (id === 'pnpm') {
    return { file: 'pnpm-workspace.yaml', snippet: `overrides:\n  '${one}': '${to}'` };
  }
  const [field, key] = id === 'npm' ? ['overrides', one] : ['resolutions', name];
  return {
    file: 'package.json',
    snippet: `"${field}": {\n  ${JSON.stringify(key)}: ${JSON.stringify(to)}\n}`,
  };
}
