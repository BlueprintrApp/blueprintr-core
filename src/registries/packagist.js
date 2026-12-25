import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  exactFirst,
  firstText,
  invalidName,
  isSafeVersion,
  purl,
  strings,
  summary,
} from './shared.js';

// Composer's own package-name pattern: vendor/package, lowercase.
const NAME = /^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]|-{1,2})?[a-z0-9]+)*$/;
// Composer normalizes pre-release versions to forms such as 4.0.0.0-RC1 or 1.0.0.0-alpha2.
const UNSTABLE = /-(?:dev|alpha|beta|rc)/i;
const errors = registryErrors({
  subject: 'Packagist',
  host: 'packagist.org',
  notFound: 'Package not found on Packagist.',
});

/** Expands Composer v2 "minified" metadata, where each release lists only changed fields. */
function expandReleases(entries) {
  const releases = [];
  let current = {};
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    current = { ...current, ...entry };
    for (const [key, value] of Object.entries(current)) {
      if (value === '__unset') delete current[key];
    }
    releases.push(current);
  }
  return releases;
}

export const packagist = {
  id: 'packagist',
  name: 'Packagist',
  languages: ['PHP'],
  source: 'https://packagist.org',
  searchMode: 'keyword',
  nameExample: 'monolog/monolog',
  isValidName: (name) => typeof name === 'string' && name.length <= 200 && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: (name) => name.toLowerCase(),
  packageUrl: (name) => `https://packagist.org/packages/${name}`,
  purl: (name, version) => purl('composer', name.split('/'), version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `https://packagist.org/search.json?q=${encodeURIComponent(search)}&per_page=${resultSize}`,
      errors,
      { signal },
    );
    if (!Array.isArray(data?.results)) throw errors.invalid();
    // Search results carry no version; the package page looks it up.
    const packages = data.results
      .map((item) => summary(packagist, { name: item?.name, description: item?.description }))
      .filter(Boolean);
    // "monolog" names monolog/monolog: the package part counts as the name.
    return exactFirst(packages, search, undefined, (item) => [item.name, item.name.split('/')[1]]);
  },
  async getPackage(input, { signal } = {}) {
    const name = typeof input === 'string' ? input.toLowerCase() : input;
    if (!packagist.isValidName(name)) throw invalidName('Packagist', packagist.nameExample);
    const data = await requestRegistry(`https://repo.packagist.org/p2/${name}.json`, errors, {
      signal,
    });
    const entries = data?.packages?.[name];
    if (!Array.isArray(entries)) throw errors.invalid();
    const releases = expandReleases(entries);
    const release =
      releases.find(
        (entry) =>
          typeof entry.version === 'string' &&
          !UNSTABLE.test(entry.version_normalized ?? entry.version),
      ) ?? releases[0];
    if (!release) throw errors.invalid();
    return details(
      packagist,
      {
        name: release.name ?? name,
        version: release.version,
        description: release.description,
        license: strings(release.license).join(', '),
        homepage: release.homepage,
        repository: firstText(release.source?.url, release.support?.source),
        keywords: release.keywords,
        published: release.time,
      },
      errors,
    );
  },
};
