import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  exactFirst,
  firstHttpsUrl,
  firstText,
  invalidName,
  isSafeVersion,
  purl,
  summary,
  text,
} from './shared.js';

const NAME = /^[A-Za-z][A-Za-z0-9.]{0,98}[A-Za-z0-9]$/;
// R-universe's CRAN universe mirrors every CRAN package with a JSON API.
const universe = 'https://cran.r-universe.dev/api';
const REPOSITORY_HOST = /^https:\/\/(?:github\.com|gitlab\.com|codeberg\.org|bitbucket\.org)\//;
const errors = registryErrors({
  subject: 'R-universe (CRAN)',
  host: 'cran.r-universe.dev',
  notFound: 'Package not found on CRAN.',
});

/** CRAN writes publication times as "2026-04-03 08:11:40 UTC". */
function publication(value) {
  const parsed = Date.parse(
    text(value)
      .replace(' ', 'T')
      .replace(/\s*UTC$/, 'Z'),
  );
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
}

export const cran = {
  id: 'cran',
  name: 'CRAN',
  languages: ['R'],
  source: 'https://cran.r-project.org',
  searchMode: 'keyword',
  nameExample: 'dplyr',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  packageUrl: (name) => `https://cran.r-project.org/package=${encodeURIComponent(name)}`,
  purl: (name, version) => purl('cran', [name], version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `${universe}/search?q=${encodeURIComponent(search)}&limit=${resultSize}`,
      errors,
      { signal },
    );
    if (!Array.isArray(data?.results)) throw errors.invalid();
    // Search results carry no version; the package page looks it up.
    const packages = data.results
      .map((item) =>
        summary(cran, {
          name: item?.Package,
          description: firstText(item?.Description, item?.Title).replace(/\s+/g, ' '),
        }),
      )
      .filter(Boolean);
    return exactFirst(packages, search);
  },
  async getPackage(name, { signal } = {}) {
    if (!cran.isValidName(name)) throw invalidName('CRAN', cran.nameExample);
    const item = await requestRegistry(`${universe}/packages/${encodeURIComponent(name)}`, errors, {
      signal,
    });
    if (!item || typeof item !== 'object') throw errors.invalid();
    const bugReports = firstHttpsUrl(item.BugReports, REPOSITORY_HOST).replace(/\/issues\/?$/, '');
    return details(
      cran,
      {
        name: item.Package,
        version: item.Version,
        description: firstText(item.Description, item.Title).replace(/\s+/g, ' '),
        license: item.License,
        homepage: firstHttpsUrl(item.URL),
        repository: firstText(firstHttpsUrl(item.URL, REPOSITORY_HOST), bugReports),
        keywords: item._topics,
        maintainers: text(item.Maintainer) ? 1 : undefined,
        published: publication(item['Date/Publication']) || text(item._published),
      },
      errors,
    );
  },
};
