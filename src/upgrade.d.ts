export interface UpgradePlan {
  manager: string;
  managerLabel: string;
  command: string;
  args: string[];
  /** The command line, for people to read. */
  display: string;
}

/**
 * What to write in package.json for a newer version, in the way the project wrote the old one.
 * Null for a range that only a person can decide about, such as ">=1" or a tag.
 */
export function rangeFor(declared: unknown, version: string): string | null;

/** The commands that write versions to package.json and install them, one for each kind. */
export function getAddPlans(request: {
  manager: string;
  packages: readonly { name: string; version?: string; dev?: boolean }[];
}): UpgradePlan[];

/** The command that renews packages deep in the tree, or null where the manager has none. */
export function getDeepUpdatePlan(request: {
  manager: string;
  yarn?: 'classic' | 'berry';
  names: readonly string[];
}): UpgradePlan | null;

/** Lines to paste that force a version of a package deep in the tree. */
export function getOverride(request: { manager: string; name: string; from: string; to: string }): {
  file: string;
  snippet: string;
};
