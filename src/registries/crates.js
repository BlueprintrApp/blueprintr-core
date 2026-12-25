import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  exactFirst,
  firstText,
  invalidName,
  isSafeVersion,
  purl,
  summary,
  text,
} from './shared.js';

const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const api = 'https://crates.io/api/v1/crates';
const errors = registryErrors({
  subject: 'crates.io',
  host: 'crates.io',
  notFound: 'Crate not found on crates.io.',
});
// crates.io treats '-' and '_' as the same character in crate names.
const normalize = (name) => name.toLowerCase().replace(/_/g, '-');

const latest = (item) =>
  firstText(item?.default_version, item?.max_stable_version, item?.newest_version);

export const crates = {
  id: 'crates',
  name: 'crates.io',
  languages: ['Rust'],
  source: 'https://crates.io',
  searchMode: 'keyword',
  nameExample: 'serde',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: normalize,
  packageUrl: (name, version) =>
    `https://crates.io/crates/${encodeURIComponent(name)}${version ? `/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('cargo', [name], version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `${api}?q=${encodeURIComponent(search)}&per_page=${resultSize}`,
      errors,
      { signal },
    );
    if (!Array.isArray(data?.crates)) throw errors.invalid();
    const packages = data.crates
      .map((item) =>
        summary(crates, {
          name: item?.name,
          version: latest(item),
          description: item?.description,
          keywords: item?.keywords,
        }),
      )
      .filter(Boolean);
    return exactFirst(packages, search, normalize);
  },
  async getPackage(name, { signal } = {}) {
    if (!crates.isValidName(name)) throw invalidName('crates.io', crates.nameExample);
    const data = await requestRegistry(`${api}/${encodeURIComponent(name)}`, errors, {
      signal,
    });
    const item = data?.crate;
    if (!item || typeof item !== 'object') throw errors.invalid();
    const version = latest(item);
    const release = Array.isArray(data.versions)
      ? data.versions.find((entry) => entry?.num === version)
      : undefined;
    return details(
      crates,
      {
        name: item.name,
        version,
        description: item.description,
        license: text(release?.license),
        homepage: item.homepage || item.documentation,
        repository: item.repository,
        keywords: Array.isArray(data.keywords)
          ? data.keywords.map((entry) => entry?.keyword ?? entry?.id)
          : item.keywords,
        published: text(release?.created_at) || text(item.updated_at),
      },
      errors,
    );
  },
};
