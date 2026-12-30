export interface Releases {
  versions: readonly string[];
  /** The one its authors call the latest. */
  latest: string | null;
}

/** Newer versions than the one in use. Null where there is none. */
export interface Newer {
  /** The newest that should not break anything. */
  safe: string | null;
  /** The newest of all, when moving to it may break something. */
  breaking: string | null;
}

/** For sorting: older versions first. Throws for anything that is not an exact version. */
export function compareVersions(a: string, b: string): number;
/** Whether `^from` in package.json accepts `to`: newer, and not expected to break anything. */
export function isCompatible(from: string, to: string): boolean;
export function newerThan(current: string, releases: Releases): Newer;
/** The smallest fixed version that is newer than the one in use, or null. */
export function nearestFix(version: string, fixedIn: readonly string[]): string | null;
/** The smallest version that fixes every problem that can be fixed, or null. */
export function fixForAll(version: string, fixes: readonly (readonly string[])[]): string | null;
