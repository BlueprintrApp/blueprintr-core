export type Action = 'list' | 'outdated' | 'update' | 'install' | 'remove';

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
}

export function getActionPlan(request: {
  ecosystem: string;
  manager?: string;
  action: Action;
  /** The package to update or remove, without a version. */
  name?: string;
  /** With list: include everything the direct dependencies pull in, where the tool can. */
  all?: boolean;
  /** Which Yarn the project uses; see detectYarnVariant. Defaults to classic. */
  yarn?: 'classic' | 'berry';
}): ActionPlan;
