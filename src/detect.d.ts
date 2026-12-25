export interface EcosystemMatch {
  ecosystem: string;
  /** The file that identified the project, such as Cargo.toml or app.csproj. */
  marker: string;
  /** The manager the project's files imply, such as poetry for a poetry.lock. */
  manager: string;
}

export const PROJECT_FILES: Readonly<Record<string, readonly string[]>>;
export function detectEcosystems(
  startDir?: string,
): { root: string; ecosystems: EcosystemMatch[] } | null;
export function findProject(
  ecosystem: string,
  startDir?: string,
): ({ root: string } & EcosystemMatch) | null;
