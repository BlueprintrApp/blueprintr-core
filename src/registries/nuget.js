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
  text,
  xmlAttribute,
  xmlTag,
} from './shared.js';

const NAME = /^[A-Za-z0-9_](?:[A-Za-z0-9_.-]{0,98}[A-Za-z0-9_])?$/;
const SERVICE_INDEX = 'https://api.nuget.org/v3/index.json';
// The index names a primary and a secondary search host. The primary gets less time, so the
// secondary can still answer within a search across every registry.
const PRIMARY_TIMEOUT_MS = 4000;
const errors = registryErrors({
  subject: 'NuGet',
  host: 'api.nuget.org',
  notFound: 'Package not found on NuGet.',
});

/** NuGet clients must discover service URLs from the service index rather than hard-code them. */
async function services(signal) {
  const index = await requestRegistry(SERVICE_INDEX, errors, { signal });
  const resources = Array.isArray(index?.resources) ? index.resources : [];
  const find = (...types) => [
    ...new Set(
      resources
        .filter((entry) => types.includes(entry?.['@type']))
        .map((entry) => text(entry['@id']))
        .filter((url) => url.startsWith('https://')),
    ),
  ];
  const search = find(
    'SearchQueryService/3.5.0',
    'SearchQueryService/3.0.0-rc',
    'SearchQueryService',
  );
  if (!search.length) throw errors.invalid();
  return {
    search,
    packages: find('PackageBaseAddress/3.0.0')[0],
    registrations: find('RegistrationsBaseUrl/3.6.0', 'RegistrationsBaseUrl/3.4.0')[0],
  };
}

async function query(hosts, search, take, signal, prerelease = false) {
  let lastError;
  for (const [index, host] of hosts.entries()) {
    try {
      const data = await requestRegistry(
        `${host}?q=${encodeURIComponent(search)}&take=${take}&semVerLevel=2.0.0${prerelease ? '&prerelease=true' : ''}`,
        errors,
        { signal, ...(index < hosts.length - 1 ? { timeout: PRIMARY_TIMEOUT_MS } : {}) },
      );
      if (!Array.isArray(data?.data)) throw errors.invalid();
      return data.data;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/** Optional enrichment: a failed nuspec or registration lookup leaves those facts empty. */
async function optional(request) {
  try {
    return await request();
  } catch {
    return undefined;
  }
}

export const nuget = {
  id: 'nuget',
  name: 'NuGet',
  languages: ['C#', 'F#', 'Visual Basic'],
  source: 'https://www.nuget.org',
  searchMode: 'keyword',
  nameExample: 'Newtonsoft.Json',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: (name) => name.toLowerCase(),
  packageUrl: (name, version) =>
    `https://www.nuget.org/packages/${encodeURIComponent(name)}${version ? `/${encodeURIComponent(version)}` : ''}`,
  purl: (name, version) => purl('nuget', [name], version),
  async search(input, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(input, size);
    const { search: service } = await services(signal);
    const packages = (await query(service, search, resultSize, signal))
      .map((item) =>
        summary(nuget, {
          name: item?.id,
          version: item?.version,
          description: firstText(item?.summary, item?.description),
          keywords: item?.tags,
        }),
      )
      .filter(Boolean);
    return exactFirst(packages, search);
  },
  async getPackage(name, { signal } = {}) {
    if (!nuget.isValidName(name)) throw invalidName('NuGet', nuget.nameExample);
    const endpoints = await services(signal);
    const find = (prerelease) =>
      query(endpoints.search, `packageid:${name}`, 1, signal, prerelease);
    // The search leaves out packages that have no stable release unless it is asked for them.
    const item = (await find(false))[0] ?? (await find(true))[0];
    if (!item) throw errors.status(404);
    const id = text(item.id);
    const version = text(item.version);
    if (!nuget.isValidName(id) || !nuget.isValidVersion(version)) throw errors.invalid();
    const lowerId = id.toLowerCase();
    const lowerVersion = version.toLowerCase();
    const [nuspec, registration] = await Promise.all([
      endpoints.packages &&
        optional(() =>
          requestRegistry(
            `${endpoints.packages}${lowerId}/${lowerVersion}/${lowerId}.nuspec`,
            errors,
            { format: 'text', accept: 'application/xml', signal },
          ),
        ),
      endpoints.registrations &&
        optional(() =>
          requestRegistry(`${endpoints.registrations}${lowerId}/${lowerVersion}.json`, errors, {
            signal,
          }),
        ),
    ]);
    const manifest = typeof nuspec === 'string' ? nuspec : '';
    const licenseType = xmlAttribute(manifest, 'license', 'type');
    // Either an SPDX expression or a file in the package, written the way npm writes it.
    const licenseText = xmlTag(manifest, ['license']);
    return details(
      nuget,
      {
        name: id,
        version,
        description: firstText(xmlTag(manifest, ['description']), item.description),
        license:
          licenseType === 'file' && licenseText
            ? `SEE LICENSE IN ${licenseText}`
            : licenseType === 'expression'
              ? licenseText
              : '',
        homepage: firstText(xmlTag(manifest, ['projectUrl']), item.projectUrl),
        repository: xmlAttribute(manifest, 'repository', 'url'),
        keywords: strings(item.tags),
        maintainers: Array.isArray(item.owners) ? item.owners.length : undefined,
        published: text(registration?.published),
      },
      errors,
    );
  },
};
