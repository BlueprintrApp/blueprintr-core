import { isPublic, listOf, record, split, text, LockfileError } from './graph.js';

/** Reads a pnpm-lock.yaml of pnpm 8 or newer, already turned into an object. */
export function readPnpmLock(lock) {
  const format = Number.parseFloat(String(lock.lockfileVersion ?? ''));
  if (!format)
    throw new LockfileError('This is not a pnpm-lock.yaml. Run pnpm install to write a new one.');
  if (format < 6)
    throw new LockfileError(
      'This lockfile was written by pnpm 7 or older. Run pnpm install with a newer pnpm.',
    );
  if (format >= 10)
    throw new LockfileError('This pnpm-lock.yaml is newer than the ones Blueprintr can read.');

  const about = record(lock.packages);
  // Since version 9 what a package uses is in a list of its own.
  const uses = format >= 9 ? record(lock.snapshots) : about;
  // Version 6 writes a slash before each name.
  const clean = (id) => id.replace(/^\//, '');
  const plain = (id) => clean(id).replace(/\(.*$/, '');
  const described = new Map(Object.entries(about).map(([id, entry]) => [plain(id), record(entry)]));
  const nodes = new Map();
  /** A dependency is written as a version, or in full when it has another name. */
  const find = (name, value) => {
    const version = clean(text(value));
    return [`${name}@${version}`, version].find((id) => nodes.has(id));
  };
  const listed = (entry, lists) => lists.flatMap((list) => Object.entries(record(entry[list])));

  for (const id of Object.keys(uses)) {
    const { name, version } = split(plain(id));
    const entry = described.get(plain(id)) ?? {};
    const { tarball, integrity } = record(entry.resolution);
    nodes.set(clean(id), {
      name: text(entry.name) || name,
      version: text(entry.version) || version,
      // pnpm writes an address only when it is not the usual one of a registry.
      origin: tarball
        ? isPublic(tarball)
          ? 'public'
          : 'elsewhere'
        : integrity
          ? 'unsaid'
          : 'elsewhere',
      uses: [],
    });
  }
  for (const [id, entry] of Object.entries(uses)) {
    const node = nodes.get(clean(id));
    node.uses = listed(record(entry), ['dependencies', 'optionalDependencies']).map(([name, at]) =>
      find(name, at),
    );
  }

  const projects = Object.keys(record(lock.importers)).length
    ? Object.values(record(lock.importers)).map(record)
    : [lock];
  const needs = (lists) =>
    projects.flatMap((project) =>
      listed(project, lists).map(([name, at]) => find(name, record(at).version ?? at)),
    );
  return listOf({
    manager: 'pnpm',
    name: '',
    nodes,
    needs: needs(['dependencies', 'optionalDependencies']),
    needsForDevelopment: needs(['devDependencies']),
    listed: listed(record(record(lock.importers)['.'] ?? lock), [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
    ]).map(([name]) => name),
  });
}
