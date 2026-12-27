import type { Action } from './actions.js';

/** What a check of someone's machine needs to know about one package manager. */
export interface ManagerFacts {
  /**
   * The command that prints its version; null when Blueprintr never starts this manager. With
   * `after`, the version is the number that follows that word.
   */
  version: { command: string; args: string[]; after?: string } | null;
  /** The lockfiles it writes, by name. */
  lockfiles: string[];
  installUrl: string;
  /** The first version that has the command Blueprintr runs for an action. */
  minimums: { version: string; action: Action }[];
}

export function getManagerFacts(ecosystem: string, manager?: string): ManagerFacts;

/** Checks the packages of managers that have no audit command of their own. */
export const OSV_SCANNER: { readonly executable: 'osv-scanner'; readonly installUrl: string };
