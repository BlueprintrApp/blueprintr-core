export interface ProjectPackageJson extends Record<string, unknown> {
  name?: string;
  packageManager?: string;
}

export interface ValidatedProject {
  projectRoot: string;
  packageJsonPath: string;
  packageJson: ProjectPackageJson;
}

export function resolveProjectRoot(startDir?: string): string | null;
export function readPackageJson(projectRoot: string): ProjectPackageJson;
export function validateProject(startDir?: string): ValidatedProject;
