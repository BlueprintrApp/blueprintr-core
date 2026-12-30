import { readBunLock } from './lockfiles/bun.js';
import { LockfileError, record } from './lockfiles/graph.js';
import { readPackageLock } from './lockfiles/npm.js';
import { readPnpmLock } from './lockfiles/pnpm.js';
import { readYarn1Lock, readYarnLock } from './lockfiles/yarn.js';

export { LockfileError, onlyPublic } from './lockfiles/graph.js';

export const LOCKFILES = Object.freeze([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
]);

async function fromYaml(content, parseYaml) {
  if (typeof parseYaml !== 'function') {
    throw new TypeError('This lockfile is YAML. Pass parseYaml to read it.');
  }
  try {
    return record(await parseYaml(content));
  } catch (cause) {
    throw new LockfileError('The lockfile is damaged. Run install to write a new one.', { cause });
  }
}

/**
 * Reads the lockfile of npm, pnpm, Yarn or Bun, without running anything. `files` has the content
 * of each file by its name, and package.json when there is one. Core has no YAML reader of its
 * own, so the caller passes one for pnpm and newer Yarn. It must refuse aliases, because they
 * let a small file become a huge one, and lockfiles have none.
 */
export async function readLockfile(files, { parseYaml } = {}) {
  const found = LOCKFILES.filter((name) => files.has(name));
  if (files.has('bun.lockb') && !found.length) {
    throw new LockfileError(
      'bun.lockb is Bun’s older format. Run bun install --save-text-lockfile to get a bun.lock.',
    );
  }
  if (found.length > 1) {
    throw new LockfileError(
      `There is more than one lockfile: ${found.join(', ')}. Delete the ones the project does not use.`,
    );
  }
  const [name] = found;
  if (!name) {
    throw new LockfileError(
      'There is no lockfile. Blueprintr reads package-lock.json, pnpm-lock.yaml, yarn.lock and bun.lock.',
    );
  }
  const content = files.get(name);
  const manifest = files.get('package.json');
  switch (name) {
    case 'pnpm-lock.yaml':
      return readPnpmLock(await fromYaml(content, parseYaml));
    case 'yarn.lock':
      return content.includes('# yarn lockfile v1')
        ? readYarn1Lock(content, manifest)
        : readYarnLock(await fromYaml(content, parseYaml), manifest);
    case 'bun.lock':
      return readBunLock(content);
    default:
      return readPackageLock(content);
  }
}

/**
 * Where package.json and the lockfile disagree about which packages the project lists. Versions
 * are not compared, because each manager writes ranges in its own way.
 */
export function compareWithManifest({ listed }, manifest) {
  const wanted = new Set(
    ['dependencies', 'devDependencies', 'optionalDependencies'].flatMap((list) =>
      Object.keys(record(manifest?.[list])),
    ),
  );
  const locked = new Set(listed);
  return {
    missing: [...wanted].filter((name) => !locked.has(name)).toSorted(),
    extra: [...locked].filter((name) => !wanted.has(name)).toSorted(),
  };
}
