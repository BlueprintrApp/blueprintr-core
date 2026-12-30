import type { Releases } from './versions.js';

export interface NpmReleases extends Releases {
  /** What the authors say about each version that they gave up. These are not in `versions`. */
  deprecated: Record<string, string>;
}

/** Whether the public npm registry has a package of this name that everybody can see. */
export function isOnNpm(name: string, options?: { signal?: AbortSignal }): Promise<boolean>;
/** The versions of a package on npm, or null for a name that npm does not have. */
export function getNpmReleases(
  name: string,
  options?: { signal?: AbortSignal },
): Promise<NpmReleases | null>;
