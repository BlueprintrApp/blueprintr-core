import { RegistryError, registryErrors, requestRegistry } from './http.js';

export { RegistryError } from './http.js';

const registryUrl = 'https://registry.npmjs.org';
const PACKAGE_NAME = /^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/i;
const PACKAGE_SPEC = /^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+(?:@(?:latest|[a-z0-9._~^+-]+))?$/i;
const errors = registryErrors({
  subject: 'the npm registry',
  host: 'registry.npmjs.org',
  notFound: 'Package not found on npm.',
});

function text(value) {
  return typeof value === 'string' ? value : '';
}

function keywords(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/** Validates a search term and result size before any registry request. */
export function checkSearch(query, size) {
  const search = String(query ?? '').trim();
  if (!search)
    throw new RegistryError('Enter a package name or search term.', 400, 'INVALID_QUERY');
  if (search.length > 200)
    throw new RegistryError('Search terms must be 200 characters or fewer.', 400, 'INVALID_QUERY');

  const resultSize = Number(size);
  if (!Number.isInteger(resultSize) || resultSize < 1 || resultSize > 30) {
    throw new RegistryError(
      'Result size must be a whole number from 1 to 30.',
      400,
      'INVALID_QUERY',
    );
  }
  return { search, resultSize };
}

export async function searchNpmPackages(query, size = 20, { signal } = {}) {
  const { search, resultSize } = checkSearch(query, size);
  const result = await requestRegistry(
    `${registryUrl}/-/v1/search?text=${encodeURIComponent(search)}&size=${resultSize}`,
    errors,
    { signal },
  );
  if (
    !Array.isArray(result?.objects) ||
    result.objects.some((entry) => !text(entry?.package?.name) || !text(entry?.package?.version))
  ) {
    throw errors.invalid();
  }
  return result.objects.map(({ package: item, score }) => ({
    name: item.name,
    version: item.version,
    description: text(item.description),
    keywords: keywords(item.keywords),
    score: Number.isFinite(score?.final) ? score.final : 0,
    links: item.links && typeof item.links === 'object' ? item.links : {},
  }));
}

export async function getNpmPackage(name, { signal } = {}) {
  if (!isNpmPackageName(name)) {
    throw new RegistryError('Enter a valid npm package name.', 400, 'INVALID_PACKAGE_NAME');
  }
  const data = await requestRegistry(`${registryUrl}/${encodeURIComponent(name)}`, errors, {
    signal,
  });
  const version = data?.['dist-tags']?.latest;
  const current = data?.versions?.[version];
  if (
    !text(data?.name) ||
    data.name.toLowerCase() !== name.toLowerCase() ||
    !text(version) ||
    !current ||
    typeof current !== 'object' ||
    !isNpmPackageSpec(`${data.name}@${version}`)
  )
    throw errors.invalid();
  return {
    name: data.name,
    description: text(current.description) || text(data.description),
    version,
    license: text(current.license) || text(current.license?.type),
    homepage: text(current.homepage) || text(data.homepage),
    repository: current.repository ?? data.repository ?? null,
    keywords: keywords(current.keywords ?? data.keywords),
    maintainers: Array.isArray(data.maintainers) ? data.maintainers.length : 0,
    published: text(data.time?.[version]) || text(data.time?.modified),
    readme: text(data.readme),
  };
}

export function isNpmPackageName(name) {
  return typeof name === 'string' && name.length <= 214 && PACKAGE_NAME.test(name);
}

export function isNpmPackageSpec(spec) {
  return typeof spec === 'string' && PACKAGE_SPEC.test(spec);
}
