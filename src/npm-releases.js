import { RegistryError, registryErrors, requestRegistry } from './http.js';
import { isNpmPackageName } from './npm-registry.js';
import { parseVersion } from './versions.js';

const REGISTRY = 'https://registry.npmjs.org';
const errors = registryErrors({
  subject: 'the npm registry',
  host: 'registry.npmjs.org',
  notFound: 'Package not found on npm.',
});

function addressOf(name) {
  if (!isNpmPackageName(name)) {
    throw new RegistryError('Enter a valid npm package name.', 400, 'INVALID_PACKAGE_NAME');
  }
  return `${REGISTRY}/${encodeURIComponent(name)}`;
}

const orNotFound = (value) => (error) => {
  if (error instanceof RegistryError && error.code === 'PACKAGE_NOT_FOUND') return value;
  throw error;
};

/** Whether the public npm registry has a package of this name that everybody can see. */
export async function isOnNpm(name, { signal } = {}) {
  return requestRegistry(addressOf(name), errors, { method: 'HEAD', format: 'text', signal }).then(
    () => true,
    orNotFound(false),
  );
}

/** The versions of a package on npm, or null for a name that npm does not have. */
export async function getNpmReleases(name, { signal } = {}) {
  const answer = await requestRegistry(addressOf(name), errors, {
    accept: 'application/vnd.npm.install-v1+json',
    signal,
  }).catch(orNotFound(null));
  if (answer === null) return null;
  if (!answer.versions || typeof answer.versions !== 'object') throw errors.invalid();
  const known = Object.entries(answer.versions).filter(([version]) => parseVersion(version));
  const isDeprecated = ([, about]) => Boolean(about?.deprecated);
  const latest = answer['dist-tags']?.latest;
  return {
    versions: known.filter((entry) => !isDeprecated(entry)).map(([version]) => version),
    latest: typeof latest === 'string' ? latest : null,
    /** What the authors say about each version that they gave up. */
    deprecated: Object.fromEntries(
      known.filter(isDeprecated).map(([version, { deprecated }]) => [version, String(deprecated)]),
    ),
  };
}
