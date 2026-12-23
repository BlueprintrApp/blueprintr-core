import { RegistryError } from '../http.js';
import { checkSearch } from '../npm-registry.js';

export { checkSearch };

/**
 * Versions every ecosystem may hand to an installer or a snippet: no whitespace, quotes or
 * shell metacharacters, so a version can never break out of a command line or a manifest.
 */
const SAFE_VERSION = /^[A-Za-z0-9][A-Za-z0-9.+_~-]{0,127}$/;

export const text = (value) => (typeof value === 'string' ? value.trim() : '');

export const strings = (value) =>
  Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
    : [];

export const isSafeVersion = (version) => typeof version === 'string' && SAFE_VERSION.test(version);

// 1.0a1, 2.6.0rc1, 4.0.0-M1, 8.0.0.CR3, 2.1.0-SNAPSHOT. A lone letter is not one: tzdata
// 2026b and OpenSSL 1.1.1m are full releases.
const PRERELEASE =
  /(?:^|[\d._-])(?:[abm]\d+|(?:rc|cr|alpha|beta|milestone|pre|preview|dev|ea|eap|nightly|snapshot)\d*)(?:[._+-]|$)/i;

export const isPrerelease = (version) => PRERELEASE.test(text(version));

const numbers = (version) =>
  (/^v?(\d+(?:\.\d+)*)/i.exec(version)?.[1] ?? '').split('.').map(Number);

function compareNumbers(left, right) {
  const [a, b] = [numbers(left), numbers(right)];
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

// Some releases of the early 2000s are numbered by date, such as commons-collections 20040616.
// That number outranks the 3.x releases that followed it.
const EARLY_DATE = /^200\d{5}(?:\.|$)/;

/**
 * The version to offer for installing. Some registries name an alpha, a release candidate or an
 * early date-numbered release as their latest, so the highest ordinary version replaces it. A
 * package with nothing else to offer keeps what the registry names. Versions are listed oldest
 * first.
 */
export function stableVersion(latest, versions) {
  const named = text(latest);
  const listed = strings(versions);
  const onlyDates = listed.every((version) => EARLY_DATE.test(version));
  const ordinary = (version) => !isPrerelease(version) && (onlyDates || !EARLY_DATE.test(version));
  if (named && ordinary(named)) return named;
  const stable = listed.filter(ordinary);
  return stable.length
    ? stable.reduce((best, version) => (compareNumbers(version, best) >= 0 ? version : best))
    : named || (listed.at(-1) ?? '');
}

export const firstText = (...values) => values.map(text).find(Boolean) ?? '';

/** Returns an https URL with no credentials, accepting the common git and SCM spellings. */
export function httpsUrl(value) {
  let candidate = text(typeof value === 'object' && value ? value.url : value);
  if (!candidate) return '';
  candidate = candidate
    .replace(/^scm:git:/, '')
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^git@([^:/]+):/, 'https://$1/')
    // These hosts only serve https; older metadata still links to them over http.
    .replace(/^http:\/\/(?=(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/)/i, 'https://')
    .replace(/\.git$/, '');
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

/** Picks the first https URL from a comma- or whitespace-separated list (R's URL field). */
export function firstHttpsUrl(value, matching) {
  return (
    text(value)
      .split(/[\s,]+/)
      .map(httpsUrl)
      .find((url) => url && (!matching || matching.test(url))) ?? ''
  );
}

export function invalidName(ecosystemName, example) {
  return new RegistryError(
    `Enter a valid ${ecosystemName} package name, such as ${example}.`,
    400,
    'INVALID_PACKAGE_NAME',
  );
}

/**
 * Moves exact name matches to the front while keeping the registry's own order otherwise.
 * `names` lists the forms of a result that count as its name, such as the package part of
 * vendor/package.
 */
export function exactFirst(
  packages,
  query,
  normalize = (value) => value.toLowerCase(),
  names = (item) => [item.name],
) {
  const wanted = normalize(query.trim());
  const exact = (item) => names(item).some((name) => name && normalize(name) === wanted);
  return [...packages.filter(exact), ...packages.filter((item) => !exact(item))];
}

/** Builds a search summary, or null when the registry supplied an unusable identity. */
export function summary(ecosystem, item) {
  const name = text(item.name);
  const version = text(item.version);
  if (!ecosystem.isValidName(name) || (version && !ecosystem.isValidVersion(version))) return null;
  return {
    ecosystem: ecosystem.id,
    name,
    version,
    description: text(item.description).slice(0, 600),
    keywords: strings(item.keywords).slice(0, 12),
  };
}

/** Builds package details in the shape every ecosystem shares. */
export function details(ecosystem, item, errors) {
  const name = text(item.name);
  const version = text(item.version);
  if (!ecosystem.isValidName(name) || !ecosystem.isValidVersion(version)) throw errors.invalid();
  return {
    ecosystem: ecosystem.id,
    name,
    version,
    description: text(item.description),
    license: text(item.license),
    homepage: httpsUrl(item.homepage),
    repository: httpsUrl(item.repository),
    keywords: strings(item.keywords).slice(0, 20),
    maintainers: Number.isInteger(item.maintainers) ? item.maintainers : null,
    published: text(item.published),
    readme: text(item.readme),
    registryUrl: ecosystem.packageUrl(name, version),
    purl: ecosystem.purl(name, version),
  };
}

/** Reads one tag's text from a small, trusted-shape XML document such as a POM or nuspec. */
export function xmlTag(xml, path) {
  let scope = xml;
  for (const tag of path) {
    const match = scope.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
    if (!match) return '';
    scope = match[1];
  }
  return decodeXml(scope.replace(/<!--[\s\S]*?-->/g, '').trim());
}

export function xmlAttribute(xml, tag, attribute) {
  const element = xml.match(new RegExp(`<${tag}\\s[^>]*>`))?.[0] ?? '';
  return decodeXml(element.match(new RegExp(`\\s${attribute}="([^"]*)"`))?.[1] ?? '');
}

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** A Package URL: each path segment percent-encoded as the purl spec requires (':' stays). */
export function purl(type, segments, version, qualifiers = {}) {
  const encode = (value) => encodeURIComponent(value).replace(/%3A/gi, ':');
  const path = segments.map(encode).join('/');
  const query = Object.entries(qualifiers)
    .map(([key, value]) => `${key}=${encode(value)}`)
    .join('&');
  return `pkg:${type}/${path}${version ? `@${encode(version)}` : ''}${query ? `?${query}` : ''}`;
}

/** Details reduced to the fields a search result carries. */
export const toSummary = (item) => ({
  ecosystem: item.ecosystem,
  name: item.name,
  version: item.version,
  description: item.description,
  keywords: item.keywords,
});

/**
 * For registries with no search API: the query is looked up as an exact package name, and an
 * unknown name is an empty result rather than an error.
 */
export async function exactSearch(ecosystem, query, size, lookup) {
  const { search } = checkSearch(query, size);
  if (!ecosystem.isValidName(search)) return [];
  try {
    return [toSummary(await lookup(search))];
  } catch (error) {
    if (error?.code === 'PACKAGE_NOT_FOUND') return [];
    throw error;
  }
}
