export type Action = 'list' | 'outdated' | 'update' | 'install' | 'remove' | 'audit' | 'why';

export const ACTIONS: readonly Action[];

/** A package manager's own command for one action, ready to run in the project folder. */
export interface ActionPlan {
  ecosystem: string;
  manager: string;
  managerLabel: string;
  action: Action;
  /** The package it is about; empty when the action covers the whole project. */
  name: string;
  command: string;
  args: string[];
  /** The command line, for people to read. */
  display: string;
  /** Exit codes that mean success. Some tools exit with 1 when they find newer versions. */
  successCodes: readonly number[];
  /** A file that must exist in the project folder for the command to work. */
  requiresFile?: string;
  /** How to create requiresFile. */
  requiresFileHint?: string;
  /** The program that runs: the manager's label, or osv-scanner for managers without an audit. */
  toolLabel: string;
  /** Where to get that program. */
  installUrl: string;
  /** Audit: output that contains this text means a problem, even when the exit code is 0. */
  problemText?: string;
  /** Why: no output means that the package is not in the project. */
  emptyMeansAbsent?: true;
  /**
   * Audit: run this first, save its output as `file` in an empty folder, and run the plan
   * there. Without it, the plan runs in the project folder.
   */
  snapshot?: { command: string; args: string[]; file: string };
}

export function getActionPlan(request: {
  ecosystem: string;
  manager?: string;
  action: Action;
  /** The package to update, remove or explain, without a version. */
  name?: string;
  /** With list: include everything the direct dependencies pull in, where the tool can. */
  all?: boolean;
  /** Which Yarn the project uses; see detectYarnVariant. Defaults to classic. */
  yarn?: 'classic' | 'berry';
}): ActionPlan;
