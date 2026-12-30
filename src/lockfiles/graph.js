/** The file cannot be used. The message says why and what to do. */
export class LockfileError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'LockfileError';
    this.code = 'LOCKFILE_UNREADABLE';
  }
}

export const record = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const text = (value) => (typeof value === 'string' ? value : '');

const PUBLIC = /^https:\/\/registry\.(npmjs\.org|yarnpkg\.com)\//;
export const isPublic = (address) => PUBLIC.test(text(address));

/** "@scope/name@1.0.0" in its two parts. */
export function split(both) {
  const at = both.indexOf('@', 1);
  return at < 0
    ? { name: both, version: '' }
    : { name: both.slice(0, at), version: both.slice(at + 1) };
}

const scopeOf = (name) => (name.startsWith('@') ? name.slice(0, name.indexOf('/')) : '');

/**
 * The packages of a lockfile: one entry for each name and version.
 *
 *   nodes                every package, by an ID that only this file knows, with its name, version,
 *                        `uses` (IDs of what it needs) and `origin`: public, elsewhere, or unsaid
 *                        when the file does not name a registry
 *   needs                IDs of what the project and its workspaces list themselves
 *   needsForDevelopment  the same, for development only
 *   listed               the names that the file says package.json lists, or null when it does not
 */
export function listOf({ manager, name, nodes, needs, needsForDevelopment, listed }) {
  // Level by level from the project, so the first way to a package is the shortest. What is needed
  // to run comes first, so only what is left is for development.
  const reached = new Map();
  for (const [starts, dev] of [
    [needs, false],
    [needsForDevelopment, true],
  ]) {
    let level = starts.map((id) => ({ id }));
    while (level.length) {
      const next = [];
      for (const { id, by } of level) {
        const node = id === undefined ? undefined : nodes.get(id);
        if (!node || reached.has(id)) continue;
        reached.set(id, { by, dev });
        for (const used of node.uses) next.push({ id: used, by: node });
      }
      level = next;
    }
  }

  const direct = new Set([...needs, ...needsForDevelopment]);
  const packages = new Map();
  const leftOut = new Set();
  const unsure = new Set();
  for (const [id, node] of nodes) {
    if (node.origin === 'elsewhere' || !node.version) {
      leftOut.add(node.name);
      continue;
    }
    if (node.origin === 'unsaid' && scopeOf(node.name)) unsure.add(scopeOf(node.name));
    const way = reached.get(id);
    const key = `${node.name}@${node.version}`;
    const seen = packages.get(key);
    const isDirect = (node.direct ?? direct.has(id)) || Boolean(seen?.direct);
    // A private package on the way is not named.
    const by = way?.by && way.by.origin !== 'elsewhere' && way.by.version ? way.by : undefined;
    const via = isDirect
      ? undefined
      : (seen?.via ?? (by && { name: by.name, version: by.version }));
    packages.set(key, {
      name: node.name,
      version: node.version,
      direct: isDirect,
      dev: (node.dev ?? way?.dev ?? false) && (seen?.dev ?? true),
      ...(via ? { via } : {}),
    });
  }
  if (!packages.size)
    throw new LockfileError(
      leftOut.size
        ? 'The lockfile does not say that any of its packages come from the public npm registry, so there is nothing to check.'
        : 'This lockfile lists no packages.',
    );
  return {
    manager,
    name: name.slice(0, 100),
    packages: [...packages.values()].toSorted((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    ),
    leftOut: [...leftOut].toSorted(),
    unsure: [...unsure].toSorted(),
    listed: listed && [...new Set(listed)].toSorted(),
  };
}

/**
 * The list without packages that are not public. Asks `isPublicPackage(name, scope)` only about
 * those of scopes in `unsure`, for which the lockfile does not name a registry.
 */
export function onlyPublic(list, isPublicPackage) {
  const scopes = new Set(list.unsure);
  const isSecret = ({ name }) => scopes.has(scopeOf(name)) && !isPublicPackage(name, scopeOf(name));
  return {
    ...list,
    packages: list.packages
      .filter((item) => !isSecret(item))
      .map(({ via, ...item }) => (via && !isSecret(via) ? { ...item, via } : item)),
    leftOut: [
      ...new Set([...list.leftOut, ...list.packages.filter(isSecret).map(({ name }) => name)]),
    ].toSorted(),
  };
}
