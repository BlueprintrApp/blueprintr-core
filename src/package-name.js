import { RegistryError } from './http.js';

/**
 * The package name as it may appear in a command or a file, or an INVALID_PACKAGE_NAME error.
 * Keeps the name as typed when it is valid; otherwise tries the registry's canonical spelling,
 * such as ring for ring/ring or HTTP-Tiny for HTTP::Tiny. A name that starts with a dash is
 * refused, because a package manager would read it as an option.
 */
export function resolvePackageName(ecosystem, name) {
  const raw = typeof name === 'string' ? name.trim() : '';
  const packageName =
    ecosystem.isValidName(raw) || !ecosystem.normalizeName ? raw : ecosystem.normalizeName(raw);
  if (!ecosystem.isValidName(packageName) || packageName.startsWith('-')) {
    throw new RegistryError(
      `Enter a valid ${ecosystem.name} package name, such as ${ecosystem.nameExample}.`,
      400,
      'INVALID_PACKAGE_NAME',
    );
  }
  return packageName;
}
