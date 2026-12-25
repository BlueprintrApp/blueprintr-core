import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  exactFirst,
  firstText,
  httpsUrl,
  invalidName,
  isSafeVersion,
  purl,
  stableVersion,
  summary,
  toSummary,
} from './shared.js';

const NAME = /^[a-z0-9_][a-z0-9._-]{0,99}$/;
const CHANNEL = 'conda-forge';
// Anaconda.org answers slowly, often in several seconds.
const TIMEOUT_MS = 15000;
const errors = registryErrors({
  subject: 'Anaconda.org',
  host: 'api.anaconda.org',
  notFound: 'Package not found on the conda-forge channel.',
});

async function lookup(input, signal) {
  const name = typeof input === 'string' ? input.toLowerCase() : input;
  if (!conda.isValidName(name)) throw invalidName('conda-forge', conda.nameExample);
  const item = await requestRegistry(
    `https://api.anaconda.org/package/${CHANNEL}/${encodeURIComponent(name)}`,
    errors,
    // The last field lists every file of every release: megabytes for popular packages.
    { signal, timeout: TIMEOUT_MS, before: 'files' },
  );
  if (!item || typeof item !== 'object') throw errors.invalid();
  return details(
    conda,
    {
      name: item.name,
      version: stableVersion(item.latest_version, item.versions),
      description: firstText(item.summary, item.description),
      license: item.license,
      homepage: firstText(httpsUrl(item.home), httpsUrl(item.doc_url)),
      repository: firstText(httpsUrl(item.dev_url), httpsUrl(item.source_git_url)),
    },
    errors,
  );
}

/** Anaconda.org searches every channel by package name; Blueprintr keeps conda-forge's. */
async function channelSearch(query, signal) {
  const data = await requestRegistry(
    `https://api.anaconda.org/search?name=${encodeURIComponent(query)}`,
    errors,
    { signal, timeout: TIMEOUT_MS },
  );
  if (!Array.isArray(data)) throw errors.invalid();
  return data
    .filter((item) => item?.owner === CHANNEL || item?.owner?.login === CHANNEL)
    .map((item) =>
      summary(conda, {
        name: item.name,
        version: stableVersion(item.latest_version, item.versions),
        description: item.summary,
      }),
    )
    .filter(Boolean);
}

export const conda = {
  id: 'conda',
  name: 'conda-forge',
  languages: ['Python', 'R', 'C/C++'],
  source: 'https://anaconda.org/conda-forge',
  searchMode: 'keyword',
  nameExample: 'numpy',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: (name) => name.toLowerCase(),
  packageUrl: (name) => `https://anaconda.org/${CHANNEL}/${encodeURIComponent(name)}`,
  purl: (name, version) => purl('conda', [name], version, { channel: CHANNEL }),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    // The search stops at 100 matches across every channel, in no useful order, so a package
    // as common as pandas can be missing from its own results. Its exact name is asked for too.
    const [exact, listed] = await Promise.allSettled([
      conda.isValidName(search.toLowerCase()) ? lookup(search, signal) : null,
      channelSearch(search, signal),
    ]);
    const found = exact.status === 'fulfilled' && exact.value ? [toSummary(exact.value)] : [];
    // The exact package is worth showing even when the slow search does not answer in time.
    if (listed.status === 'rejected' && !found.length) throw listed.reason;
    const others = (listed.value ?? []).filter((item) => item.name !== found[0]?.name);
    return exactFirst([...found, ...others], search).slice(0, resultSize);
  },
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
