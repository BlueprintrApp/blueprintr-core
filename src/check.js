import { inBatches } from './batches.js';
import { onlyPublic } from './lockfile.js';
import { getNpmReleases, isOnNpm } from './npm-releases.js';
import { compareVersions, fixForAll, isCompatible, nearestFix, newerThan } from './versions.js';
import { findVulnerabilities, SEVERITIES } from './vulnerabilities.js';

const AT_ONCE = 12;
const keyOf = ({ name, version }) => `${name}@${version}`;
const byName = (a, b) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : compareVersions(a.version, b.version);

/**
 * The list with only what the public npm registry has. Packages of a scope for which the lockfile
 * names no registry are looked up there; `isPrivateScope` keeps those that the project's settings
 * send to another registry from being named at all.
 */
export async function settlePublic(list, { isPrivateScope = () => false, signal } = {}) {
  const unsure = new Set(list.unsure.filter((scope) => !isPrivateScope(scope)));
  const names = [
    ...new Set(
      list.packages
        .map(({ name }) => name)
        .filter((name) => name.startsWith('@') && unsure.has(name.slice(0, name.indexOf('/')))),
    ),
  ];
  const answers = await inBatches(names, AT_ONCE, (name) => isOnNpm(name, { signal }));
  const known = new Set(names.filter((_name, index) => answers[index]));
  return { ...onlyPublic(list, (name) => known.has(name)), unsure: [] };
}

/** The shortest way from the project to a package, the package itself last. */
function pathTo(item, byKey) {
  const path = [];
  const passed = new Set();
  for (let at = item; at && !passed.has(at); at = at.via && byKey.get(keyOf(at.via))) {
    passed.add(at);
    path.unshift({ name: at.name, version: at.version });
  }
  return path;
}

async function findProblems(packages, signal) {
  const byKey = new Map(packages.map((item) => [keyOf(item), item]));
  const found = await findVulnerabilities(packages, { signal });
  const rank = ({ advisories }) => SEVERITIES.indexOf(advisories[0].severity);
  return found
    .map(({ package: item, advisories }) => {
      const to = fixForAll(
        item.version,
        advisories.map(({ fixedIn }) => fixedIn),
      );
      return {
        name: item.name,
        version: item.version,
        direct: item.direct,
        dev: item.dev,
        path: pathTo(item, byKey),
        /** The smallest version without the problems that have a fix, or null. */
        fix: to,
        breaking: to !== null && !isCompatible(item.version, to),
        advisories: advisories.map(({ fixedIn, ...advisory }) => ({
          ...advisory,
          fixedIn: nearestFix(item.version, fixedIn),
        })),
      };
    })
    .sort((a, b) => rank(a) - rank(b) || byName(a, b));
}

async function findUpdates(packages, signal) {
  const direct = packages.filter((item) => item.direct);
  const names = [...new Set(direct.map(({ name }) => name))];
  const answers = await inBatches(names, AT_ONCE, (name) => getNpmReleases(name, { signal }));
  const releases = new Map(names.map((name, index) => [name, answers[index]]));
  const updates = [];
  const deprecated = [];
  for (const { name, version, dev } of direct) {
    const known = releases.get(name);
    if (!known) continue;
    const newer = newerThan(version, known);
    if (newer.safe || newer.breaking) updates.push({ name, version, dev, ...newer });
    const message = known.deprecated[version];
    if (message) deprecated.push({ name, version, dev, message });
  }
  return { updates: updates.sort(byName), deprecated: deprecated.sort(byName) };
}

const settled = (result) =>
  result.status === 'fulfilled'
    ? { ok: true, ...result.value }
    : { ok: false, error: result.reason?.message ?? String(result.reason) };

/**
 * One report about the packages of a project. Vulnerabilities and updates are looked up at the
 * same time, and each part says by itself whether it was checked: `ok: false` has an `error` and
 * no list, so that nothing looks healthy only because it could not be checked.
 */
export async function checkPackages({ packages }, { signal } = {}) {
  const [vulnerabilities, updates] = await Promise.allSettled([
    findProblems(packages, signal).then((problems) => ({ problems })),
    findUpdates(packages, signal),
  ]);
  return { vulnerabilities: settled(vulnerabilities), updates: settled(updates) };
}
