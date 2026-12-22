export const SUPPORTED_PACKAGE_MANAGERS: readonly ['npm', 'pnpm', 'yarn', 'bun'];
export type JavaScriptPackageManager = (typeof SUPPORTED_PACKAGE_MANAGERS)[number];

export function detectPackageManager(projectRoot: string): JavaScriptPackageManager;
export function getInstallCommand(
  packageManager: string,
  packageName: string,
  options?: { dev?: boolean },
): { command: string; args: string[] };
