import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  firstText,
  invalidName,
  isSafeVersion,
  purl,
  strings,
  summary,
  text,
} from './shared.js';

const MODULE = /^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z0-9_]+){0,15}$/;
const api = 'https://fastapi.metacpan.org/v1';
const errors = registryErrors({
  subject: 'MetaCPAN',
  host: 'fastapi.metacpan.org',
  notFound: 'Module not found on CPAN. Enter a module name, such as Moose or HTTP::Tiny.',
});

/** A distribution name such as HTTP-Tiny names its main module HTTP::Tiny. */
const moduleName = (name) =>
  typeof name === 'string' && !name.includes('::') ? name.replace(/-/g, '::') : name;

/** MetaCPAN dates carry no zone; they are UTC. */
const utc = (value) => {
  const date = text(value);
  const parsed = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(date) ? date : `${date}Z`);
  return date && Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
};

export const cpan = {
  id: 'cpan',
  name: 'CPAN',
  languages: ['Perl'],
  source: 'https://metacpan.org',
  searchMode: 'keyword',
  nameExample: 'Moose',
  isValidName: (name) => typeof name === 'string' && name.length <= 200 && MODULE.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: moduleName,
  packageUrl: (name) => `https://metacpan.org/pod/${name}`,
  purl: (name, version) => purl('cpan', [name], version),
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    // MetaCPAN's documented Elasticsearch endpoint: latest authorized releases, with an exact
    // distribution name ranked first.
    const data = await requestRegistry(`${api}/release/_search`, errors, {
      method: 'POST',
      signal,
      body: {
        size: resultSize,
        query: {
          bool: {
            filter: [{ term: { status: 'latest' } }, { term: { authorized: true } }],
            must: [
              {
                multi_match: {
                  query: search,
                  fields: [
                    'distribution.analyzed^3',
                    'distribution.camelcase^2',
                    'abstract.analyzed',
                  ],
                  type: 'most_fields',
                },
              },
            ],
            should: [
              {
                term: {
                  'distribution.lowercase': search.replace(/::/g, '-').toLowerCase(),
                },
              },
            ],
          },
        },
        _source: ['distribution', 'version', 'abstract', 'main_module'],
      },
    });
    const hits = data?.hits?.hits;
    if (!Array.isArray(hits)) throw errors.invalid();
    return hits
      .map(({ _source: item } = {}) =>
        summary(cpan, {
          name: firstText(item?.main_module, moduleName(text(item?.distribution))),
          version: item?.version,
          description: item?.abstract,
        }),
      )
      .filter(Boolean);
  },
  async getPackage(input, { signal } = {}) {
    const name = moduleName(input);
    if (!cpan.isValidName(name)) throw invalidName('CPAN', cpan.nameExample);
    const module = await requestRegistry(`${api}/module/${name}`, errors, { signal });
    const distribution = text(module?.distribution);
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/.test(distribution)) throw errors.invalid();
    const release = await requestRegistry(`${api}/release/${distribution}`, errors, { signal });
    if (!release || typeof release !== 'object') throw errors.invalid();
    const resources = release.resources ?? {};
    return details(
      cpan,
      {
        name,
        version: firstText(release.version, module.version),
        description: firstText(module.abstract, release.abstract),
        license: strings(release.license).join(', '),
        homepage: resources.homepage,
        repository: firstText(resources.repository?.web, resources.repository?.url),
        published: utc(release.date),
      },
      errors,
    );
  },
};
