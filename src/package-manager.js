import fs from 'node:fs';
import path from 'node:path';
import { isNpmPackageSpec } from './npm-registry.js';
import { readPackageJson } from './project.js';

export const SUPPORTED_PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'];

function readPackageManagerField(projectRoot) {
  if (!fs.existsSync(path.join(projectRoot, 'package.json'))) {
    return null;
  }

  const field = readPackageJson(projectRoot)?.packageManager;
  return typeof field === 'string' ? field : null;
}

export function detectPackageManager(projectRoot) {
  const packageManagerField = readPackageManagerField(projectRoot);
  if (packageManagerField) {
    const detected = packageManagerField.split('@')[0]?.trim();
    if (SUPPORTED_PACKAGE_MANAGERS.includes(detected)) {
      return detected;
    }
  }

  if (fs.existsSync(path.join(projectRoot, 'pnpm-lock.yaml'))) {
    return 'pnpm';
  }

  if (fs.existsSync(path.join(projectRoot, 'yarn.lock'))) {
    return 'yarn';
  }

  if (fs.existsSync(path.join(projectRoot, 'bun.lock')) || fs.existsSync(path.join(projectRoot, 'bun.lockb'))) {
    return 'bun';
  }

  if (fs.existsSync(path.join(projectRoot, 'package-lock.json'))) {
    return 'npm';
  }

  return 'npm';
}

/** Yarn 2 and newer (berry) has other commands than Yarn 1 (classic). */
export function detectYarnVariant(projectRoot) {
  const version = /^yarn@(\d+)/.exec(readPackageManagerField(projectRoot) ?? '');
  if (version) return Number(version[1]) >= 2 ? 'berry' : 'classic';
  return fs.existsSync(path.join(projectRoot, '.yarnrc.yml')) ? 'berry' : 'classic';
}

function getExecutableName(commandName) {
  return process.platform === 'win32' ? `${commandName}.cmd` : commandName;
}

export function getInstallCommand(packageManager, packageName, { dev = false } = {}) {
  if (!isNpmPackageSpec(packageName)) {
    throw new Error('Enter a valid npm package name, optionally followed by a version.');
  }
  const commandMap = {
    npm: { command: getExecutableName('npm'), args: ['install', ...(dev ? ['--save-dev'] : []), packageName] },
    pnpm: { command: getExecutableName('pnpm'), args: ['add', ...(dev ? ['--save-dev'] : []), packageName] },
    yarn: { command: getExecutableName('yarn'), args: ['add', ...(dev ? ['--dev'] : []), packageName] },
    bun: { command: getExecutableName('bun'), args: ['add', ...(dev ? ['--dev'] : []), packageName] },
  };

  const config = commandMap[packageManager];
  if (!config) {
    throw new Error(
      `Unsupported package manager: ${packageManager}. Supported managers: ${SUPPORTED_PACKAGE_MANAGERS.join(', ')}`
    );
  }

  return config;
}
