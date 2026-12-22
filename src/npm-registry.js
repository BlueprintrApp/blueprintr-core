const registryUrl = 'https://registry.npmjs.org';
const PACKAGE_NAME = /^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/i;
const PACKAGE_SPEC = /^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+(?:@(?:latest|[a-z0-9._~^+-]+))?$/i;

export class RegistryError extends Error {
  constructor(message, statusCode, code, { cause, upstreamStatus } = {}) {
    super(message, { cause });
    this.name = 'RegistryError';
    this.statusCode = statusCode;
    this.code = code;
    if (upstreamStatus !== undefined) this.upstreamStatus = upstreamStatus;
  }
}

function connectionError(cause) {
  const timedOut = cause?.name === 'TimeoutError' || cause?.name === 'AbortError';
  return new RegistryError(
    timedOut
      ? 'The npm registry request timed out. Please try again.'
      : 'Unable to reach the npm registry. Check outbound HTTPS access to registry.npmjs.org.',
    timedOut ? 504 : 502,
    timedOut ? 'REGISTRY_TIMEOUT' : 'REGISTRY_UNREACHABLE',
    { cause },
  );
}

function invalidResponse(cause) {
  return new RegistryError(
    'The npm registry returned an invalid response. Please try again.',
    502,
    'REGISTRY_INVALID_RESPONSE',
    { cause },
  );
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

function keywords(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

async function readRegistryResponse(url) {
  let response;
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
  } catch (cause) {
    throw connectionError(cause);
  }
  if (!response.ok) {
    throw new RegistryError(
      response.status === 404
        ? 'Package not found on npm.'
        : response.status === 429
          ? 'The npm registry is limiting requests. Please try again shortly.'
          : `The npm registry returned HTTP ${response.status}. Please try again.`,
      response.status === 404 ? 404 : response.status === 429 ? 503 : 502,
      response.status === 404
        ? 'PACKAGE_NOT_FOUND'
        : response.status === 429
          ? 'REGISTRY_RATE_LIMITED'
          : 'REGISTRY_HTTP_ERROR',
      { upstreamStatus: response.status },
    );
  }
  try {
    return await response.json();
  } catch (cause) {
    if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError')
      throw connectionError(cause);
    throw invalidResponse(cause);
  }
}

export async function searchNpmPackages(query, size = 20) {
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
  const result = await readRegistryResponse(
    `${registryUrl}/-/v1/search?text=${encodeURIComponent(search)}&size=${resultSize}`,
  );
  if (
    !Array.isArray(result?.objects) ||
    result.objects.some((entry) => !text(entry?.package?.name) || !text(entry?.package?.version))
  ) {
    throw invalidResponse();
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

export async function getNpmPackage(name) {
  if (typeof name !== 'string' || !PACKAGE_NAME.test(name)) {
    throw new RegistryError('Enter a valid npm package name.', 400, 'INVALID_PACKAGE_NAME');
  }
  const data = await readRegistryResponse(`${registryUrl}/${encodeURIComponent(name)}`);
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
    throw invalidResponse();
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

export function isNpmPackageSpec(spec) {
  return typeof spec === 'string' && PACKAGE_SPEC.test(spec);
}
