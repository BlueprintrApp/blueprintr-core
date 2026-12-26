export const SUPPORTED_PACKAGE_MANAGERS: readonly ['npm', 'pnpm', 'yarn', 'bun'];
export type JavaScriptPackageManager = (typeof SUPPORTED_PACKAGE_MANAGERS)[number];

export function detectPackageManager(projectRoot: string): JavaScriptPackageManager;
/** Yarn 2 and newer (berry) has other commands than Yarn 1 (classic). */
export function detectYarnVariant(projectRoot: string): 'classic' | 'berry';
export function getInstallCommand(
  packageManager: string,
  packageName: string,
  options?: { dev?: boolean },
): { command: string; args: string[] };
