export interface Starter {
  id: string;
  title: string;
  about: string;
  group: string;
}

export interface Extra {
  id: string;
  title: string;
  about: string;
  packages: { name: string; dev: boolean }[];
}

export interface ExtraGroup {
  id: string;
  title: string;
  choices: Extra[];
}

export interface CreatePlan {
  starter: string;
  title: string;
  manager: string;
  managerLabel: string;
  command: string;
  args: string[];
  /** The command line, for people to read. */
  display: string;
  /** Whether the starter also installs the packages. */
  installs: boolean;
}

/** The frameworks a project can start from. */
export function listStarters(): Starter[];
/** What can be added to a new project, by kind. */
export function listExtras(): ExtraGroup[];
/** The packages for the IDs of extras, such as ["drizzle", "zod"]. */
export function packagesForExtras(ids: readonly string[]): { name: string; dev: boolean }[];
/** Whether every starter takes this as a name: small letters, digits and dashes. */
export function isProjectName(name: unknown): name is string;
/** The command that starts a project in a new folder, with the framework's own starter. */
export function getCreatePlan(request: {
  starter: string;
  name: string;
  manager?: string;
  yarn?: 'classic' | 'berry';
}): CreatePlan;
