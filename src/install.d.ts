import type { Action } from './actions.js';

export interface ManagerDescriptor {
  id: string;
  label: string;
  kind: 'command' | 'snippet';
  /** Whether the manager can add a development-only dependency. */
  dev: boolean;
  /** What it can do beyond adding a package; see getActionPlan. */
  actions: Action[];
  /** Command managers: whether they must run inside a project of their ecosystem. */
  needsProject?: boolean;
  /** Snippet managers: where the snippet goes. */
  file?: string;
  /** Snippet managers: whether the snippet needs an exact version. */
  requiresVersion?: boolean;
}

interface PlanBase {
  ecosystem: string;
  manager: string;
  managerLabel: string;
  name: string;
  version: string;
  dev: boolean;
  /** A human-readable form: the command line, or the snippet. */
  display: string;
}

export interface CommandInstallPlan extends PlanBase {
  kind: 'command';
  command: string;
  args: string[];
  needsProject: boolean;
}

export interface SnippetInstallPlan extends PlanBase {
  kind: 'snippet';
  file: string;
  language: string;
  snippet: string;
}

export type InstallPlan = CommandInstallPlan | SnippetInstallPlan;

export const COMMAND_EXECUTABLES: readonly string[];
export function listManagers(ecosystem: string): ManagerDescriptor[];
export function getManager(ecosystem: string, manager?: string): ManagerDescriptor;
export function parsePackageSpec(spec: string): { name: string; version: string };
export function getInstallPlan(request: {
  ecosystem: string;
  manager?: string;
  name: string;
  version?: string;
  dev?: boolean;
}): InstallPlan;
export function listInstallPlans(request: {
  ecosystem: string;
  name: string;
  version: string;
}): InstallPlan[];
