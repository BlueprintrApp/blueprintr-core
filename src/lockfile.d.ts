import type { JavaScriptPackageManager } from './package-manager.js';

export interface NameAndVersion {
  name: string;
  version: string;
}

export interface LockedPackage extends NameAndVersion {
  /** The project or one of its workspaces lists it. */
  direct: boolean;
  /** Only needed for development. */
  dev: boolean;
  /** What brought it in, on the shortest way from the project. */
  via?: NameAndVersion;
}

export interface PackageList {
  manager: JavaScriptPackageManager;
  /** The project's own name in the file, or empty. */
  name: string;
  packages: LockedPackage[];
  /** Names of packages that are not from the public npm registry. */
  leftOut: string[];
  /** Scopes, such as "@acme", of packages for which the file does not name a registry. */
  unsure: string[];
  /** The names that the file says package.json lists. */
  listed: string[];
}

/** The file cannot be used. The message says why and what to do. */
export class LockfileError extends Error {
  code: 'LOCKFILE_UNREADABLE';
}

export const LOCKFILES: readonly string[];

/**
 * Reads the lockfile of npm, pnpm, Yarn or Bun, without running anything. `files` has the content
 * of each file by its name, and package.json when there is one. pnpm and newer Yarn need
 * `parseYaml`, which must refuse aliases.
 */
export function readLockfile(
  files: ReadonlyMap<string, string>,
  options?: { parseYaml?: (content: string) => unknown },
): Promise<PackageList>;

/** The list without packages that are not public. Asks only about those of scopes in `unsure`. */
export function onlyPublic(
  list: PackageList,
  isPublicPackage: (name: string, scope: string) => boolean,
): PackageList;

/** Where package.json and the lockfile disagree about which packages the project lists. */
export function compareWithManifest(
  list: Pick<PackageList, 'listed'>,
  manifest: Record<string, unknown>,
): { missing: string[]; extra: string[] };
