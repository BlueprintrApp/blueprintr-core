import { registryErrors, requestRegistry } from '../http.js';
import { details, exactSearch, invalidName, purl, text } from './shared.js';

// A module path starts with a lowercase domain name; later elements may use mixed case.
const MODULE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[A-Za-z0-9._~-]+)*$/;
const VERSION = /^v\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?$/;
const errors = registryErrors({
  subject: 'the Go module proxy',
  host: 'proxy.golang.org',
  notFound:
    'Module not found on the Go module proxy. Enter a full module path, such as github.com/gorilla/mux.',
});

/** The module proxy protocol escapes each uppercase letter as '!' plus its lowercase form. */
const escapePath = (module) => module.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`);

async function lookup(name, signal) {
  if (!go.isValidName(name)) throw invalidName('Go', go.nameExample);
  const data = await requestRegistry(
    `https://proxy.golang.org/${escapePath(name)}/@latest`,
    errors,
    { signal },
  );
  if (!data || typeof data !== 'object') throw errors.invalid();
  return details(
    go,
    {
      name,
      version: data.Version,
      // The proxy serves no description or license; pkg.go.dev shows them.
      homepage: `https://pkg.go.dev/${name}`,
      repository: text(data.Origin?.URL),
      published: data.Time,
    },
    errors,
  );
}

export const go = {
  id: 'go',
  name: 'Go modules',
  languages: ['Go'],
  source: 'https://proxy.golang.org',
  searchMode: 'exact',
  nameExample: 'github.com/gorilla/mux',
  isValidName: (name) =>
    typeof name === 'string' &&
    name.length <= 300 &&
    MODULE.test(name) &&
    !name.split('/').some((element) => element === '.' || element === '..'),
  isValidVersion: (version) => typeof version === 'string' && VERSION.test(version),
  packageUrl: (name, version) => `https://pkg.go.dev/${name}${version ? `@${version}` : ''}`,
  purl: (name, version) => purl('golang', name.split('/'), version),
  /** The module proxy has no search API, so a search is an exact module-path lookup. */
  search: (query, size = 20, { signal } = {}) =>
    exactSearch(go, query, size, (name) => lookup(name, signal)),
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
