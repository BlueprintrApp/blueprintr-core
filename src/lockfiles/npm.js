import { isPublic, listOf, record, text, LockfileError } from './graph.js';

const FOLDER = 'node_modules/';
const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const namesIn = (entry, lists) => lists.flatMap((list) => Object.keys(record(entry[list])));

/** Reads a package-lock.json, or an npm-shrinkwrap.json, which is the same. */
export function readPackageLock(content) {
  let lock;
  try {
    lock = record(JSON.parse(content));
  } catch {
    throw new LockfileError('This is not a package-lock.json. Run npm install to write a new one.');
  }
  if (lock.lockfileVersion === 1)
    throw new LockfileError(
      'This lockfile was written by npm 6 or older. Run npm install with a newer npm.',
    );
  if (lock.lockfileVersion !== 2 && lock.lockfileVersion !== 3)
    throw new LockfileError(
      'This is not a package-lock.json that Blueprintr can read. It must have lockfileVersion 2 or 3.',
    );

  const entries = new Map(
    Object.entries(record(lock.packages)).map(([path, entry]) => [path, record(entry)]),
  );
  /** The folder that Node.js would load a package from, the way it looks for one. */
  function find(from, name) {
    for (let folder = from; ;) {
      const path = `${folder ? `${folder}/` : ''}${FOLDER}${name}`;
      const entry = entries.get(path);
      if (entry) return entry.link === true ? text(entry.resolved) : path;
      if (!folder) return undefined;
      const up = folder.lastIndexOf(`/${FOLDER}`);
      if (up >= 0) folder = folder.slice(0, up);
      else if (folder.startsWith(FOLDER)) folder = '';
      else folder = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '';
    }
  }

  // The project and its workspaces: folders of your own, outside node_modules.
  const own = [...entries].filter(([path]) => !path.includes(FOLDER));
  const needsOf = (lists) =>
    own.flatMap(([path, entry]) => namesIn(entry, lists).map((name) => find(path, name)));
  const needs = needsOf(LISTS.filter((list) => list !== 'devDependencies'));
  const needsForDevelopment = needsOf(['devDependencies']);

  const nodes = new Map();
  for (const [path, entry] of entries) {
    const at = path.lastIndexOf(FOLDER);
    // A link points to one of your own folders.
    if (at < 0 || entry.link === true) continue;
    nodes.set(path, {
      name: text(entry.name) || path.slice(at + FOLDER.length),
      version: text(entry.version),
      origin: isPublic(entry.resolved) ? 'public' : 'elsewhere',
      uses: namesIn(
        entry,
        LISTS.filter((list) => list !== 'devDependencies'),
      ).map((name) => find(path, name)),
      dev: entry.dev === true,
    });
  }
  return listOf({
    manager: 'npm',
    name: text(record(record(lock.packages)['']).name) || text(lock.name),
    nodes,
    needs,
    needsForDevelopment,
    listed: namesIn(
      record(record(lock.packages)['']),
      LISTS.filter((list) => list !== 'peerDependencies'),
    ),
  });
}
