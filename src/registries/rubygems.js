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

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const api = 'https://rubygems.org/api/v1';
const errors = registryErrors({
  subject: 'RubyGems.org',
  host: 'rubygems.org',
  notFound: 'Gem not found on RubyGems.org.',
});

export const rubygems = {
  id: 'rubygems',
  name: 'RubyGems',
  languages: ['Ruby'],
  source: 'https://rubygems.org',
  searchMode: 'keyword',
  nameExample: 'rails',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  packageUrl: (name, version) =>
    `https://rubygems.org/gems/${encodeURIComponent(name)}${version ? `/versions/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('gem', [name], version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `${api}/search.json?query=${encodeURIComponent(search)}`,
      errors,
      { signal },
    );
    if (!Array.isArray(data)) throw errors.invalid();
    const packages = data
      .map((item) =>
        summary(rubygems, { name: item?.name, version: item?.version, description: item?.info }),
      )
      .filter(Boolean);
    return exactFirst(packages, search).slice(0, resultSize);
  },
  async getPackage(name, { signal } = {}) {
    if (!rubygems.isValidName(name)) throw invalidName('RubyGems', rubygems.nameExample);
    const item = await requestRegistry(`${api}/gems/${encodeURIComponent(name)}.json`, errors, {
      signal,
    });
    if (!item || typeof item !== 'object') throw errors.invalid();
    return details(
      rubygems,
      {
        name: item.name,
        version: item.version,
        description: item.info,
        license: strings(item.licenses).join(', '),
        homepage: item.homepage_uri,
        repository: firstText(item.source_code_uri, item.metadata?.source_code_uri),
        published: item.version_created_at,
      },
      errors,
    );
  },
};
