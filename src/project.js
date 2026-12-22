import fs from 'node:fs';
import path from 'node:path';

export function resolveProjectRoot(startDir = process.cwd()) {
  let currentDir = path.resolve(startDir);

  while (true) {
    const packageJsonPath = path.join(currentDir, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      return currentDir;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return null;
    }

    currentDir = parentDir;
  }
}

export function readPackageJson(projectRoot) {
  const packageJsonPath = path.join(projectRoot, 'package.json');
  try {
    return JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (cause) {
    throw new Error(`Could not read ${packageJsonPath}. Fix its JSON and try again.`, { cause });
  }
}

export function validateProject(startDir = process.cwd()) {
  const projectRoot = resolveProjectRoot(startDir);

  if (!projectRoot) {
    throw new Error(
      `No package.json found in ${path.resolve(startDir)} or any parent directory. Run Blueprintr inside an existing JavaScript project.`
    );
  }

  const packageJson = readPackageJson(projectRoot);

  return {
    projectRoot,
    packageJsonPath: path.join(projectRoot, 'package.json'),
    packageJson,
  };
}
