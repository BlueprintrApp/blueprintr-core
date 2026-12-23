import { RegistryError } from './http.js';
import { listManagers } from './install.js';
import { checkSearch } from './npm-registry.js';
import { ECOSYSTEMS, getEcosystem } from './registries/index.js';

export { RegistryError } from './http.js';
export { getEcosystem } from './registries/index.js';

export const ECOSYSTEM_IDS = Object.freeze(ECOSYSTEMS.map((ecosystem) => ecosystem.id));

/** What a client needs to offer an ecosystem: identity, search capability and installers. */
export function describeEcosystem(id) {
  const ecosystem = getEcosystem(id);
  return {
    id: ecosystem.id,
    name: ecosystem.name,
    languages: [...ecosystem.languages],
    source: ecosystem.source,
    searchMode: ecosystem.searchMode,
    nameExample: ecosystem.nameExample,
    managers: listManagers(ecosystem.id),
  };
}

export function listEcosystems() {
  return ECOSYSTEM_IDS.map(describeEcosystem);
}

/** Resolves a list such as "npm,pypi" or "all" into known ecosystem ids, without duplicates. */
export function resolveEcosystemIds(value) {
  const entries = (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map((entry) => String(entry).trim().toLowerCase())
    .filter(Boolean);
  if (!entries.length || entries.includes('all')) return [...ECOSYSTEM_IDS];
  return [...new Set(entries.map((entry) => getEcosystem(entry).id))];
}

function publicError(error) {
  if (error instanceof RegistryError)
    return { code: error.code, message: error.message, statusCode: error.statusCode };
  return { code: 'SEARCH_FAILED', message: 'This registry search failed.', statusCode: 502 };
}

/**
 * Searches several registries at once. Each registry answers on its own: results keep the
 * registry's own order (exact name matches first) and are never merged into one ranking, and a
 * slow or failing registry is reported beside the others instead of failing the whole search.
 * onResult receives each registry's result as soon as it is ready, for a streamed response.
 */
export async function searchEcosystems(
  query,
  {
    ecosystems = ECOSYSTEM_IDS,
    size = 5,
    concurrency = 4,
    timeout = 8000,
    deadline = 12000,
    signal,
    onResult,
  } = {},
) {
  const { search, resultSize } = checkSearch(query, size);
  const ids = resolveEcosystemIds(ecosystems);
  const overall = AbortSignal.timeout(deadline);
  const shared = signal ? AbortSignal.any([overall, signal]) : overall;
  const results = new Array(ids.length);
  let next = 0;

  async function worker() {
    while (next < ids.length) {
      const index = next;
      next += 1;
      const ecosystem = getEcosystem(ids[index]);
      const started = Date.now();
      const base = {
        ecosystem: ecosystem.id,
        name: ecosystem.name,
        searchMode: ecosystem.searchMode,
      };
      try {
        const packages = await ecosystem.search(search, resultSize, {
          signal: AbortSignal.any([shared, AbortSignal.timeout(timeout)]),
        });
        results[index] = { ...base, status: 'ok', packages, elapsedMs: Date.now() - started };
      } catch (error) {
        const failure = publicError(error);
        results[index] = {
          ...base,
          status: failure.code === 'REGISTRY_TIMEOUT' ? 'timeout' : 'error',
          packages: [],
          error: failure,
          elapsedMs: Date.now() - started,
        };
      }
      onResult?.(results[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, ids.length)) }, () => worker()),
  );
  return { query: search, results };
}
