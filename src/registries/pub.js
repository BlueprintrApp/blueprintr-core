import { registryErrors, requestRegistry } from '../http.js';
import { details, exactSearch, firstText, invalidName, isSafeVersion, purl } from './shared.js';

const NAME = /^[a-z_][a-z0-9_]{0,63}$/;
const errors = registryErrors({
  subject: 'pub.dev',
  host: 'pub.dev',
  notFound: 'Package not found on pub.dev.',
});

const ACRONYMS = /^(?:mit|bsd|gpl|lgpl|agpl|mpl|epl|isc|cc0|cc|wtfpl|0bsd)$/i;

/** pub.dev reports a license as a score tag such as license:bsd-3-clause. */
function licenseFromTags(tags) {
  return (Array.isArray(tags) ? tags : [])
    .filter((tag) => typeof tag === 'string' && tag.startsWith('license:'))
    .map((tag) => tag.slice('license:'.length))
    .filter((value) => !['fsf-libre', 'osi-approved', 'unknown'].includes(value))
    .map((value) =>
      value
        .split('-')
        .map((part) =>
          ACRONYMS.test(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1),
        )
        .join('-'),
    )
    .join(', ');
}

async function lookup(name, signal) {
  if (!pub.isValidName(name)) throw invalidName('pub.dev', pub.nameExample);
  const [data, score] = await Promise.all([
    requestRegistry(`https://pub.dev/api/packages/${encodeURIComponent(name)}`, errors, {
      accept: 'application/vnd.pub.v2+json',
      signal,
    }),
    // The score is optional enrichment: it is the only API field that names the license.
    requestRegistry(`https://pub.dev/api/packages/${encodeURIComponent(name)}/score`, errors, {
      signal,
    }).catch(() => null),
  ]);
  const latest = data?.latest;
  const pubspec = latest?.pubspec;
  if (!pubspec || typeof pubspec !== 'object') throw errors.invalid();
  return details(
    pub,
    {
      name: data.name,
      version: latest.version,
      description: pubspec.description,
      license: licenseFromTags(score?.tags),
      homepage: firstText(pubspec.homepage, pubspec.documentation),
      repository: pubspec.repository,
      keywords: pubspec.topics,
      published: latest.published,
    },
    errors,
  );
}

export const pub = {
  id: 'pub',
  name: 'pub.dev',
  languages: ['Dart', 'Flutter'],
  source: 'https://pub.dev',
  searchMode: 'exact',
  nameExample: 'http',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  packageUrl: (name, version) =>
    `https://pub.dev/packages/${encodeURIComponent(name)}${version ? `/versions/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('pub', [name], version),
  /**
   * pub.dev's search endpoint is not offered for other clients, so a search is an exact
   * package-name lookup.
   */
  search: (query, size = 20, { signal } = {}) =>
    exactSearch(pub, query, size, (name) => lookup(name, signal)),
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
