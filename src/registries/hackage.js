import { registryErrors, requestRegistry } from '../http.js';
import { details, exactSearch, invalidName, purl, strings, text } from './shared.js';

// Cabal package names: hyphen-separated words, each containing at least one letter.
const NAME = /^[A-Za-z0-9]*[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]*[A-Za-z][A-Za-z0-9]*)*$/;
const VERSION = /^\d+(?:\.\d+){0,7}$/;
const site = 'https://hackage.haskell.org';
const errors = registryErrors({
  subject: 'Hackage',
  host: 'hackage.haskell.org',
  notFound: 'Package not found on Hackage.',
});

function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

/** Reads top-level `field: value` entries from a .cabal file, joining continuation lines. */
export function cabalFields(source) {
  const fields = {};
  let current = '';
  for (const line of source.split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z][A-Za-z0-9-]*)\s*:(.*)$/);
    if (field) {
      current = field[1].toLowerCase();
      fields[current] = field[2].trim();
    } else if (current && /^\s+\S/.test(line)) {
      fields[current] = `${fields[current]} ${line.trim()}`.trim();
    } else if (/^\S/.test(line)) {
      current = '';
    }
  }
  const repository = source.match(
    /^source-repository\s+head\b[\s\S]*?^\s+location\s*:\s*(\S+)/im,
  )?.[1];
  return { ...fields, 'repository-location': text(repository) };
}

async function lookup(name, signal) {
  if (!hackage.isValidName(name)) throw invalidName('Hackage', hackage.nameExample);
  const preferred = await requestRegistry(
    `${site}/package/${encodeURIComponent(name)}/preferred`,
    errors,
    { signal },
  );
  const versions = strings(preferred?.['normal-version']).filter((entry) => VERSION.test(entry));
  if (!versions.length) throw errors.invalid();
  const version = versions.sort(compareVersions).at(-1);
  const release = `${name}-${version}`;
  const cabal = await requestRegistry(
    `${site}/package/${encodeURIComponent(release)}/${encodeURIComponent(name)}.cabal`,
    errors,
    { format: 'text', accept: 'text/plain', signal },
  );
  let published = '';
  try {
    published = text(
      await requestRegistry(`${site}/package/${encodeURIComponent(release)}/upload-time`, errors, {
        format: 'text',
        accept: 'text/plain',
        signal,
      }),
    );
  } catch {
    // The upload time is optional enrichment.
  }
  const fields = cabalFields(cabal);
  return details(
    hackage,
    {
      name: fields.name || name,
      version,
      description: fields.synopsis,
      license: fields.license,
      homepage: fields.homepage,
      repository: fields['repository-location'],
      keywords: text(fields.category)
        .split(',')
        .map((entry) => entry.trim()),
      published: Number.isFinite(Date.parse(published)) ? published : '',
    },
    errors,
  );
}

export const hackage = {
  id: 'hackage',
  name: 'Hackage',
  languages: ['Haskell'],
  source: 'https://hackage.haskell.org',
  searchMode: 'exact',
  nameExample: 'aeson',
  isValidName: (name) => typeof name === 'string' && name.length <= 100 && NAME.test(name),
  isValidVersion: (version) => typeof version === 'string' && VERSION.test(version),
  packageUrl: (name, version) =>
    `${site}/package/${encodeURIComponent(version ? `${name}-${version}` : name)}`,
  purl: (name, version) => purl('hackage', [name], version),
  /** Hackage's search returns names only, so Blueprintr looks the query up as an exact name. */
  search: (query, size = 20, { signal } = {}) =>
    exactSearch(hackage, query, size, (name) => lookup(name, signal)),
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
