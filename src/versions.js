/** The parts of semantic versioning that npm packages need, so core stays without dependencies. */

const VERSION =
  /^[v=\s]*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;

/** "1.2.3-beta.4" in its parts, or null for anything that is not an exact version. */
export function parseVersion(value) {
  const match =
    typeof value === 'string' && value.length <= 256 ? VERSION.exec(value.trim()) : null;
  if (!match) return null;
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    early: match[4] ? match[4].split('.') : [],
  };
}

function compareEarly(a, b) {
  // A finished version comes after every early one of the same number.
  if (!a.length || !b.length) return Math.sign(b.length - a.length);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const [left, right] = [a[index], b[index]];
    if (left === right) continue;
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const [leftIsNumber, rightIsNumber] = [/^\d+$/.test(left), /^\d+$/.test(right)];
    if (leftIsNumber && rightIsNumber) {
      if (Number(left) === Number(right)) continue;
      return Number(left) < Number(right) ? -1 : 1;
    }
    if (leftIsNumber !== rightIsNumber) return leftIsNumber ? -1 : 1;
    return left < right ? -1 : 1;
  }
  return 0;
}

/** For sorting: older versions first. Both must be exact versions. */
export function compareVersions(a, b) {
  const [left, right] = [parseVersion(a), parseVersion(b)];
  if (!left || !right) throw new TypeError(`Not an exact version: ${left ? b : a}`);
  for (let index = 0; index < 3; index += 1) {
    if (left.numbers[index] !== right.numbers[index]) {
      return left.numbers[index] < right.numbers[index] ? -1 : 1;
    }
  }
  return compareEarly(left.early, right.early);
}

/** Whether `^from` in package.json accepts `to`: newer, and not expected to break anything. */
export function isCompatible(from, to) {
  const [old, next] = [parseVersion(from), parseVersion(to)];
  if (!old || !next || compareVersions(to, from) < 0) return false;
  if (next.early.length) {
    return old.early.length > 0 && old.numbers.every((part, at) => part === next.numbers[at]);
  }
  // The first number that is not 0 is the one that must stay.
  const kept = old.numbers.findIndex((part) => part > 0);
  const upTo = kept < 0 ? 2 : kept;
  return old.numbers.slice(0, upTo + 1).every((part, at) => part === next.numbers[at]);
}

/** Splits what is newer into safe and breaking, the way `^` in package.json does. */
export function newerThan(current, { versions, latest }) {
  if (!parseVersion(current)) return { safe: null, breaking: null };
  const upTo = parseVersion(latest) ? latest : null;
  // Past the latest one, versions are for people who try things out early.
  const usable = versions
    .filter((version) => {
      const parsed = parseVersion(version);
      return (
        parsed &&
        !parsed.early.length &&
        compareVersions(version, current) > 0 &&
        (!upTo || compareVersions(version, upTo) <= 0)
      );
    })
    .sort(compareVersions);
  const newest = usable.at(-1) ?? null;
  return {
    safe: usable.filter((version) => isCompatible(current, version)).at(-1) ?? null,
    breaking: newest && !isCompatible(current, newest) ? newest : null,
  };
}

const newerFixes = (version, fixedIn) =>
  parseVersion(version)
    ? fixedIn
        .filter((fixed) => parseVersion(fixed) && compareVersions(fixed, version) > 0)
        .sort(compareVersions)
    : [];

/** The smallest fixed version that is newer than the one in use, or null. */
export const nearestFix = (version, fixedIn) => newerFixes(version, fixedIn)[0] ?? null;

const majorOf = (version) => parseVersion(version).numbers[0];

/**
 * The smallest version that fixes every problem that can be fixed. `fixes` has the fixed versions
 * of each problem; one with several was fixed in several major versions.
 */
export function fixForAll(version, fixes) {
  let to = null;
  for (let before; before !== to;) {
    before = to;
    for (const fixedIn of fixes) {
      const at = to ?? version;
      const next = nearestFix(at, fixedIn);
      if (!next) continue;
      const last = newerFixes(version, fixedIn).findLast(
        (fixed) => compareVersions(fixed, at) <= 0,
      );
      // Already fixed here, unless this major version got its own, later fix.
      if (last && (majorOf(last) === majorOf(at) || majorOf(next) !== majorOf(at))) continue;
      to = next;
    }
  }
  return to;
}
