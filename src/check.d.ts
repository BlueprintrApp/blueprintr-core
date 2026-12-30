import type { NameAndVersion, PackageList } from './lockfile.js';
import type { Newer } from './versions.js';
import type { Advisory } from './vulnerabilities.js';

export interface PackageProblem extends NameAndVersion {
  direct: boolean;
  dev: boolean;
  /** The shortest way from the project to the package, the package itself last. */
  path: NameAndVersion[];
  /** The smallest version without the problems that have a fix, or null. */
  fix: string | null;
  /** Moving to the fix may break something. */
  breaking: boolean;
  /** Worst first, at least one. */
  advisories: (Advisory & { fixedIn: string | null })[];
}

export interface PackageUpdate extends NameAndVersion, Newer {
  dev: boolean;
}

export interface DeprecatedPackage extends NameAndVersion {
  dev: boolean;
  /** What its authors say. */
  message: string;
}

/** A part of the report that could not be checked. It never counts as healthy. */
export interface NotChecked {
  ok: false;
  error: string;
}

export interface PackageReport {
  vulnerabilities: { ok: true; problems: PackageProblem[] } | NotChecked;
  /** About the packages that the project lists itself. */
  updates: { ok: true; updates: PackageUpdate[]; deprecated: DeprecatedPackage[] } | NotChecked;
}

/**
 * The list with only what the public npm registry has. Packages of a scope for which the lockfile
 * names no registry are looked up there, except those that `isPrivateScope` holds back.
 */
export function settlePublic(
  list: PackageList,
  options?: { isPrivateScope?: (scope: string) => boolean; signal?: AbortSignal },
): Promise<PackageList>;

export function checkPackages(
  list: Pick<PackageList, 'packages'>,
  options?: { signal?: AbortSignal },
): Promise<PackageReport>;
