import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  invalidName,
  isSafeVersion,
  stableVersion,
  summary,
  text,
} from './shared.js';

const NAME = /^@[a-z0-9][a-z0-9-]{1,39}\/[a-z0-9][a-z0-9-]{1,57}$/;
const api = 'https://api.jsr.io';
const errors = registryErrors({
  subject: 'JSR',
  host: 'api.jsr.io',
  notFound: 'Package not found on JSR.',
});

const packageApi = (name) => {
  const [scope, packageName] = name.slice(1).split('/');
  return `${api}/scopes/${scope}/packages/${packageName}`;
};

/** JSR names no latest version for a package that has only published pre-releases. */
async function newestPrerelease(name, signal) {
  const listed = await requestRegistry(`${packageApi(name)}/versions`, errors, { signal });
  if (!Array.isArray(listed?.items)) throw errors.invalid();
  const versions = listed.items.filter((entry) => !entry?.yanked);
  // Listed newest first.
  return stableVersion('', versions.map((entry) => entry?.version).toReversed());
}

const repository = (item) => {
  const owner = text(item?.githubRepository?.owner);
  const name = text(item?.githubRepository?.name);
  return owner && name ? `https://github.com/${owner}/${name}` : '';
};

export const jsr = {
  id: 'jsr',
  name: 'JSR',
  languages: ['TypeScript', 'JavaScript'],
  source: 'https://jsr.io',
  searchMode: 'keyword',
  nameExample: '@std/path',
  isValidName: (name) => typeof name === 'string' && NAME.test(name),
  isValidVersion: isSafeVersion,
  normalizeName: (name) => name.toLowerCase(),
  packageUrl: (name, version) => `https://jsr.io/${name}${version ? `@${version}` : ''}`,
  // Package URL has no registered type for JSR yet.
  purl: () => '',
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const wanted = search.toLowerCase();
    // JSR lists matches by scope name and stops at one page, so the package a bare name means
    // can be missing. Its likeliest homes are asked for directly: the standard library and the
    // scope named after the package, such as @std/csv and @oak/oak.
    const likely = jsr.isValidName(wanted)
      ? [wanted]
      : [`@std/${wanted}`, `@${wanted}/${wanted}`].filter(jsr.isValidName);
    const [data, ...direct] = await Promise.all([
      requestRegistry(`${api}/packages?query=${encodeURIComponent(search)}&limit=100`, errors, {
        signal,
      }),
      ...likely.map((name) =>
        requestRegistry(packageApi(name), errors, { signal }).catch(() => null),
      ),
    ]);
    if (!Array.isArray(data?.items)) throw errors.invalid();
    const items = new Map();
    for (const item of [...direct, ...data.items]) {
      const name = `@${text(item?.scope)}/${text(item?.name)}`;
      // Scopes can reserve a name without ever publishing to it.
      if ((item?.latestVersion || item?.versionCount) && !items.has(name)) items.set(name, item);
    }
    const isExact = ([name, item]) => name === wanted || text(item.name) === wanted;
    // Many scopes publish the same bare name. A package with a stable release comes before one
    // without, for which JSR names no latest version. Then the standard library, kept by JSR's own
    // maintainers, comes first, then packages JSR features, then the longest release history.
    // JSR's score rates documentation, and most packages reach the maximum.
    const standing = ([, item]) => [
      item.latestVersion ? 1 : 0,
      item.scope === 'std' ? 1 : 0,
      item.whenFeatured ? 1 : 0,
      Number(item.versionCount) || 0,
    ];
    const byStanding = (left, right) => {
      const [a, b] = [standing(left), standing(right)];
      const decisive = a.findIndex((value, index) => value !== b[index]);
      return decisive < 0 ? 0 : b[decisive] - a[decisive];
    };
    const entries = [...items];
    return [
      ...entries.filter(isExact).sort(byStanding),
      ...entries.filter((entry) => !isExact(entry)),
    ]
      .map(([name, item]) =>
        summary(jsr, { name, version: item.latestVersion, description: item.description }),
      )
      .filter(Boolean)
      .slice(0, resultSize);
  },
  async getPackage(input, { signal } = {}) {
    const name = typeof input === 'string' ? input.toLowerCase() : input;
    if (!jsr.isValidName(name)) throw invalidName('JSR', jsr.nameExample);
    const item = await requestRegistry(packageApi(name), errors, { signal });
    if (!item || typeof item !== 'object') throw errors.invalid();
    const version = text(item.latestVersion) || (await newestPrerelease(name, signal));
    if (!version) throw errors.status(404);
    let published = '';
    let license = '';
    if (jsr.isValidVersion(version)) {
      try {
        const release = await requestRegistry(
          `${packageApi(name)}/versions/${encodeURIComponent(version)}`,
          errors,
          { signal },
        );
        published = text(release?.createdAt);
        license = text(release?.license);
      } catch {
        // The license and publication time are optional enrichment.
      }
    }
    return details(
      jsr,
      {
        name,
        version,
        description: item.description,
        license,
        repository: repository(item),
        published: published || item.updatedAt,
      },
      errors,
    );
  },
};
