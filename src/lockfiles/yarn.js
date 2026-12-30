import { isPublic, listOf, record, split, text, LockfileError } from './graph.js';

const LISTS = ['dependencies', 'devDependencies', 'optionalDependencies'];
const unquoted = (words) => words.replace(/^"|"$/g, '');

/** The format of Yarn 1: names at the start of a line, and what belongs to them further in. */
function parse(content) {
  const entries = [];
  let inside = '';
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const words = line.trim();
    const deep = line.length - line.trimStart().length;
    if (!deep) {
      const asked = words.replace(/:$/, '').split(', ').map(unquoted);
      entries.push({ asked, version: '', resolved: '', uses: [] });
      inside = '';
      continue;
    }
    const entry = entries.at(-1);
    if (!entry) continue;
    const [, key = '', value = ''] = /^("[^"]+"|\S+)\s*(.*)$/.exec(words) ?? [];
    if (deep === 2) {
      inside = value ? '' : key;
      if (key === 'version') entry.version = unquoted(value);
      if (key === 'resolved') entry.resolved = unquoted(value);
    } else if (inside === 'dependencies:' || inside === 'optionalDependencies:')
      entry.uses.push([unquoted(key), unquoted(value)]);
  }
  return entries;
}

function parseManifest(manifest) {
  try {
    return record(JSON.parse(manifest));
  } catch (cause) {
    throw new LockfileError('The package.json is not valid JSON.', { cause });
  }
}

/** Reads a yarn.lock of Yarn 1. It does not say what the project lists, so package.json does. */
export function readYarn1Lock(content, manifest) {
  if (manifest === undefined)
    throw new LockfileError(
      'This yarn.lock is from Yarn 1, which does not say which packages you list yourself. It can only be read together with package.json.',
    );
  const own = parseManifest(manifest);
  const nodes = new Map();
  const idOf = new Map();
  const entries = parse(content);
  for (const [index, { asked, version, resolved }] of entries.entries()) {
    const id = String(index);
    for (const each of asked) idOf.set(each, id);
    // A package under another name is written as "old@npm:real@1".
    const { name, version: range } = split(asked[0]);
    nodes.set(id, {
      name: range.startsWith('npm:') ? split(range.slice(4)).name : name,
      version,
      origin: isPublic(resolved) ? 'public' : 'elsewhere',
      uses: [],
    });
  }
  for (const [index, { uses }] of entries.entries())
    nodes.get(String(index)).uses = uses.map(([name, range]) => idOf.get(`${name}@${range}`));
  const askedNames = new Set(entries.flatMap(({ asked }) => asked.map((each) => split(each).name)));
  const needs = (list) =>
    Object.entries(record(own[list])).map(([name, range]) => idOf.get(`${name}@${text(range)}`));
  return listOf({
    manager: 'yarn',
    name: text(own.name),
    nodes,
    needs: [...needs('dependencies'), ...needs('optionalDependencies')],
    needsForDevelopment: needs('devDependencies'),
    // What package.json lists and the lockfile has too.
    listed: LISTS.flatMap((list) => Object.keys(record(own[list]))).filter((each) =>
      askedNames.has(each),
    ),
  });
}

/**
 * Reads a yarn.lock of Yarn 2 or newer, already turned into an object. It does not say what is
 * only for development; with package.json, that is known for what the project lists itself.
 */
export function readYarnLock(lock, manifest) {
  const nodes = new Map();
  const idOf = new Map();
  const entries = Object.entries(lock)
    .filter(([asked]) => asked !== '__metadata')
    .map(([asked, entry]) => [asked, record(entry)]);
  const workspaces = [];
  let name = '';
  let root = '';
  for (const [asked, entry] of entries) {
    for (const each of asked.split(/,\s*/)) idOf.set(each, asked);
    const resolution = split(text(entry.resolution));
    if (resolution.version.startsWith('workspace:')) {
      workspaces.push(asked);
      if (resolution.version === 'workspace:.') {
        name = resolution.name;
        root = asked;
      }
      continue;
    }
    // A patched package is also listed as itself, so the patch is not named again.
    if (resolution.version.startsWith('patch:')) continue;
    const known = resolution.version.startsWith('npm:');
    nodes.set(asked, {
      name: resolution.name,
      version: text(entry.version),
      origin: !known || resolution.version.includes('::') ? 'elsewhere' : 'unsaid',
      uses: [],
    });
  }
  if (!workspaces.length)
    throw new LockfileError(
      'This is not a yarn.lock that Blueprintr can read. Run yarn install to write a new one.',
    );
  const listsOf = (entry) => ({
    ...record(entry.dependencies),
    ...record(entry.optionalDependencies),
  });
  const usesOf = (lists) =>
    Object.entries(lists).map(([used, range]) => {
      const asked = text(range);
      const id = idOf.get(`${used}@${asked}`) ?? idOf.get(`${used}@npm:${asked}`);
      if (id && nodes.has(id)) return id;
      // What is patched is the package inside the patch: patch:name@npm%3A1.0.0#...
      const inner = /^patch:([^#]+)#/.exec(asked)?.[1];
      return inner ? idOf.get(decodeURIComponent(inner)) : undefined;
    });
  for (const [asked, entry] of entries) {
    const node = nodes.get(asked);
    if (node) node.uses = usesOf(listsOf(entry));
  }
  const forDevelopment = new Set(
    manifest === undefined ? [] : Object.keys(record(parseManifest(manifest).devDependencies)),
  );
  const ofProject = Object.entries(listsOf(record(lock[root])));
  const inProject = (dev) =>
    Object.fromEntries(ofProject.filter(([each]) => forDevelopment.has(each) === dev));
  return listOf({
    manager: 'yarn',
    // Yarn makes up a name for a project that has none.
    name: name.startsWith('root-workspace-') ? '' : name,
    nodes,
    needs: [
      ...usesOf(inProject(false)),
      ...workspaces
        .filter((asked) => asked !== root)
        .flatMap((asked) => usesOf(listsOf(record(lock[asked])))),
    ],
    needsForDevelopment: usesOf(inProject(true)),
    listed: ofProject.map(([each]) => each),
  });
}
