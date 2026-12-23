import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  firstText,
  invalidName,
  isPrerelease,
  isSafeVersion,
  purl,
  stableVersion,
  summary,
  text,
} from './shared.js';

const PART = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
const errors = registryErrors({
  subject: 'Clojars',
  host: 'clojars.org',
  notFound: 'Artifact not found on Clojars.',
});

/** Clojars names are group/artifact; a bare name is its own group, as in Leiningen. */
const qualify = (name) =>
  typeof name === 'string' && !name.includes('/') ? `${name}/${name}` : name;

const parts = (name) => {
  const [group, artifact] = qualify(name).split('/');
  return { group, artifact };
};

export const clojars = {
  id: 'clojars',
  name: 'Clojars',
  languages: ['Clojure'],
  source: 'https://clojars.org',
  searchMode: 'keyword',
  nameExample: 'ring/ring-core',
  isValidName(name) {
    if (typeof name !== 'string') return false;
    const segments = name.split('/');
    return segments.length === 2 && segments.every((segment) => PART.test(segment));
  },
  isValidVersion: isSafeVersion,
  normalizeName: qualify,
  packageUrl: (name) => {
    const { group, artifact } = parts(name);
    return `https://clojars.org/${group === artifact ? artifact : `${group}/${artifact}`}`;
  },
  purl: (name, version) => {
    const { group, artifact } = parts(name);
    return purl('maven', [group, artifact], version, {
      repository_url: 'https://repo.clojars.org/',
    });
  },
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    const data = await requestRegistry(
      `https://clojars.org/search?q=${encodeURIComponent(search)}&format=json`,
      errors,
      { signal },
    );
    if (!Array.isArray(data?.results)) throw errors.invalid();
    const packages = data.results
      .map((item) =>
        summary(clojars, {
          name: `${text(item?.group_name)}/${text(item?.jar_name)}`,
          // The index lists snapshots and alphas; the artifact page has the stable release.
          version: isPrerelease(item?.version) ? '' : item?.version,
          description: item?.description,
        }),
      )
      .filter(Boolean);
    const wanted = search.toLowerCase();
    const exact = (item) =>
      item.name.toLowerCase() === wanted || parts(item.name).artifact.toLowerCase() === wanted;
    return [...packages.filter(exact), ...packages.filter((item) => !exact(item))].slice(
      0,
      resultSize,
    );
  },
  async getPackage(input, { signal } = {}) {
    const name = qualify(input);
    if (!clojars.isValidName(name)) throw invalidName('Clojars', clojars.nameExample);
    const { group, artifact } = parts(name);
    const item = await requestRegistry(
      `https://clojars.org/api/artifacts/${encodeURIComponent(group)}/${encodeURIComponent(artifact)}`,
      errors,
      { signal },
    );
    if (!item || typeof item !== 'object') throw errors.invalid();
    // Listed newest first.
    const recent = Array.isArray(item.recent_versions) ? item.recent_versions.toReversed() : [];
    return details(
      clojars,
      {
        name: `${text(item.group_name) || group}/${text(item.jar_name) || artifact}`,
        version: stableVersion(
          firstText(item.latest_release, item.latest_version),
          recent.map((entry) => entry?.version),
        ),
        description: item.description,
        license: Array.isArray(item.licenses)
          ? item.licenses
              .map((entry) => text(entry?.name))
              .filter(Boolean)
              .join(', ')
          : '',
        homepage: item.homepage,
        repository: item.scm?.url,
      },
      errors,
    );
  },
};
