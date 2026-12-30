import { isPublic, listOf, record, split, text, LockfileError } from './graph.js';

const UNREADABLE =
  'This is not a bun.lock that Blueprintr can read. Run bun install to write a new one.';

/** bun.lock is JSON with commas after the last entry. Text in quotes stays as it is. */
function parse(content) {
  try {
    return record(JSON.parse(content.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, '$1')));
  } catch {
    throw new LockfileError(UNREADABLE);
  }
}

/** "a/@b/c" in its packages: "a" and "@b/c". */
const stepsOf = (id) => id.match(/(?:@[^/]+\/)?[^/]+/g) ?? [];

/** Reads the bun.lock of Bun 1.2 or newer. */
export function readBunLock(content) {
  const lock = parse(content);
  const workspaces = Object.values(record(lock.workspaces)).map(record);
  if (!workspaces.length) throw new LockfileError(UNREADABLE);
  const nodes = new Map();
  const details = new Map();
  for (const [id, entry] of Object.entries(record(lock.packages))) {
    if (!Array.isArray(entry)) continue;
    const { name, version } = split(text(entry[0]));
    if (version.startsWith('workspace:')) continue;
    // From a registry there are four parts, and the second is its address when it is not npm.
    const fromRegistry = entry.length === 4;
    details.set(id, record(fromRegistry ? entry[2] : entry[1]));
    nodes.set(id, {
      name,
      version,
      origin: fromRegistry && (entry[1] === '' || isPublic(entry[1])) ? 'public' : 'elsewhere',
      uses: [],
    });
  }
  /** A package inside another one is found before the one that everybody shares. */
  const find = (from, name) => {
    for (let depth = from.length; depth >= 0; depth -= 1) {
      const id = [...from.slice(0, depth), name].join('/');
      if (nodes.has(id)) return id;
    }
    return undefined;
  };
  for (const [id, node] of nodes) {
    const about = details.get(id);
    node.uses = ['dependencies', 'optionalDependencies', 'peerDependencies']
      .flatMap((list) => Object.keys(record(about[list])))
      .map((name) => find(stepsOf(id), name));
  }
  const needs = (lists) =>
    workspaces.flatMap((workspace) => {
      const from = text(workspace.name) ? [text(workspace.name)] : [];
      return lists
        .flatMap((list) => Object.keys(record(workspace[list])))
        .map((name) => find(from, name));
    });
  return listOf({
    manager: 'bun',
    name: text(workspaces[0].name),
    nodes,
    needs: needs(['dependencies', 'optionalDependencies', 'peerDependencies']),
    needsForDevelopment: needs(['devDependencies']),
    listed: ['dependencies', 'devDependencies', 'optionalDependencies'].flatMap((list) =>
      Object.keys(record(record(record(lock.workspaces)[''])[list])),
    ),
  });
}
