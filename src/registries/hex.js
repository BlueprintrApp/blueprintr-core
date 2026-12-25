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
  strings,
  summary,
  text,
} from './shared.js';

const NAME = /^[a-z][a-z0-9_]{0,63}$/;
const api = 'https://hex.pm/api/packages';
const errors = registryErrors({
  subject: 'Hex',
  host: 'hex.pm',
  notFound: 'Package not found on Hex.',
});

const latest = (item) => firstText(item?.latest_stable_version, item?.latest_version);

function link(links, pattern) {
  if (!links || typeof links !== 'object') return '';
  const match = Object.entries(links).find(([label]) => pattern.test(label));
  return match ? httpsUrl(match[1]) : '';
}

export const hex = {
  id: 'hex',
  name: 'Hex',
  languages: ['Elixir', 'Erlang', 'Gleam'],
  source: 'https://hex.pm',
  searchMode: 'keyword',
  nameExample: 'jason',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  packageUrl: (name, version) =>
    `https://hex.pm/packages/${encodeURIComponent(name)}${version ? `/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('hex', [name], version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `${api}?search=${encodeURIComponent(search)}&sort=recent_downloads`,
      errors,
      { signal },
    );
    if (!Array.isArray(data)) throw errors.invalid();
    const packages = data
      .map((item) =>
        summary(hex, {
          name: item?.name,
          version: latest(item),
          description: item?.meta?.description,
        }),
      )
      .filter(Boolean);
    return exactFirst(packages, search).slice(0, resultSize);
  },
  async getPackage(name, { signal } = {}) {
    if (!hex.isValidName(name)) throw invalidName('Hex', hex.nameExample);
    const item = await requestRegistry(`${api}/${encodeURIComponent(name)}`, errors, { signal });
    if (!item || typeof item !== 'object') throw errors.invalid();
    const version = latest(item);
    const release = Array.isArray(item.releases)
      ? item.releases.find((entry) => entry?.version === version)
      : undefined;
    return details(
      hex,
      {
        name: item.name,
        version,
        description: item.meta?.description,
        license: strings(item.meta?.licenses).join(', '),
        homepage: firstText(
          link(item.meta?.links, /website|home ?page/i),
          httpsUrl(item.docs_html_url),
        ),
        repository: link(item.meta?.links, /github|gitlab|codeberg|bitbucket|source|repo/i),
        maintainers: Array.isArray(item.owners) ? item.owners.length : undefined,
        published: text(release?.inserted_at),
      },
      errors,
    );
  },
};
