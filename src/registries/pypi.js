import { registryErrors, requestRegistry } from '../http.js';
import {
  details,
  exactSearch,
  firstText,
  httpsUrl,
  invalidName,
  isSafeVersion,
  purl,
  strings,
  text,
} from './shared.js';

// PEP 508 project names; PyPI treats runs of '-', '_' and '.' as one separator, case-insensitively.
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/;
const errors = registryErrors({
  subject: 'PyPI',
  host: 'pypi.org',
  notFound: 'Package not found on PyPI.',
});

export const normalizePypiName = (name) => name.toLowerCase().replace(/[-_.]+/g, '-');

function license(info) {
  const expression = text(info.license_expression);
  if (expression) return expression;
  // Older projects sometimes paste a whole license text into this field.
  const declared = text(info.license);
  if (declared && declared.length <= 80 && !declared.includes('\n')) return declared;
  const classifier = strings(info.classifiers).find((entry) => entry.startsWith('License ::'));
  return classifier ? classifier.split('::').pop().trim() : '';
}

function projectUrl(urls, pattern) {
  if (!urls || typeof urls !== 'object') return '';
  const match = Object.entries(urls).find(([label]) => pattern.test(label));
  return match ? httpsUrl(match[1]) : '';
}

async function lookup(name, signal) {
  if (!pypi.isValidName(name)) throw invalidName('PyPI', pypi.nameExample);
  const data = await requestRegistry(
    `https://pypi.org/pypi/${encodeURIComponent(normalizePypiName(name))}/json`,
    errors,
    { signal },
  );
  const info = data?.info;
  if (!info || typeof info !== 'object') throw errors.invalid();
  const files = Array.isArray(data.urls) ? data.urls : [];
  return details(
    pypi,
    {
      name: info.name,
      version: info.version,
      description: info.summary,
      license: license(info),
      homepage: firstText(
        httpsUrl(info.home_page),
        projectUrl(info.project_urls, /^home ?page$/i),
        projectUrl(info.project_urls, /^documentation$/i),
      ),
      repository: firstText(
        projectUrl(info.project_urls, /source|repository|code/i),
        projectUrl(info.project_urls, /github|gitlab/i),
      ),
      keywords: text(info.keywords)
        .split(/[,\s]+/)
        .filter(Boolean),
      published: text(files[0]?.upload_time_iso_8601),
      readme: info.description,
    },
    errors,
  );
}

export const pypi = {
  id: 'pypi',
  name: 'PyPI',
  languages: ['Python'],
  source: 'https://pypi.org',
  searchMode: 'exact',
  nameExample: 'requests',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: normalizePypiName,
  packageUrl: (name, version) =>
    `https://pypi.org/project/${encodeURIComponent(normalizePypiName(name))}/${version ? `${encodeURIComponent(version)}/` : ''}`,
  purl: (name, version) => purl('pypi', [normalizePypiName(name)], version),
  /** PyPI offers no search API, so a search is an exact project-name lookup. */
  search: (query, size = 20, { signal } = {}) =>
    exactSearch(pypi, query, size, (name) => lookup(name, signal)),
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
