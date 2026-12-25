import { registryErrors, requestRegistry } from '../http.js';
import {
  checkSearch,
  details,
  firstText,
  httpsUrl,
  invalidName,
  isSafeVersion,
  purl,
  stableVersion,
  summary,
  text,
  toSummary,
  xmlTag,
} from './shared.js';

const PART = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
const repository = 'https://repo1.maven.org/maven2';
// Sonatype serves Central's documented Solr search API on both hosts. search.maven.org often
// times out and lags behind, so central.sonatype.com answers first and search.maven.org is
// the fallback. Versions always come from the repository itself, never from this index.
const SEARCH_HOSTS = ['https://central.sonatype.com', 'https://search.maven.org'];
const SEARCH_TIMEOUT_MS = 6000;
// Artifacts that share a searched id are ranked by their release history: how many to read,
// how long to wait for them, and how much more a release counts under the project's own group.
const RANKED_ARTIFACTS = 12;
const RANK_TIMEOUT_MS = 3000;
const OWN_GROUP_WEIGHT = 20;
const MAX_PARENTS = 3;
const errors = registryErrors({
  subject: 'Maven Central',
  host: 'repo1.maven.org and search.maven.org',
  notFound:
    'Artifact not found on Maven Central. Use groupId:artifactId, such as com.squareup.okhttp3:okhttp.',
});

// Sections about the build, which can repeat any of the element names read here.
const BUILD =
  /<(build|profiles|dependencies|dependencyManagement|repositories|pluginRepositories|reporting|properties)>[\s\S]*?<\/\1>/g;
// Sections whose own <name>, <url> or <description> must not be read as the project's.
const NESTED =
  /<(parent|licenses|developers|contributors|scm|organization|issueManagement|ciManagement|distributionManagement|mailingLists)>[\s\S]*?<\/\1>/g;

const coordinates = (name) => {
  const [group, artifact] = name.split(':');
  return { group, artifact, path: `${group.replace(/\./g, '/')}/${artifact}` };
};

async function solr(query, rows, signal) {
  let lastError;
  for (const host of SEARCH_HOSTS) {
    try {
      const data = await requestRegistry(
        `${host}/solrsearch/select?q=${encodeURIComponent(query)}&rows=${rows}&wt=json`,
        errors,
        { signal, timeout: SEARCH_TIMEOUT_MS },
      );
      if (!Array.isArray(data?.response?.docs)) throw errors.invalid();
      return data.response.docs;
    } catch (error) {
      // A missing result is an answer; only an outage moves on to the next host.
      if (error?.code === 'PACKAGE_NOT_FOUND' || signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/** The repository's own version list, which is authoritative where the search index lags. */
async function releases(name, signal, timeout) {
  const metadata = await requestRegistry(
    `${repository}/${coordinates(name).path}/maven-metadata.xml`,
    errors,
    { format: 'text', accept: 'application/xml', signal, timeout },
  );
  const versions = [...metadata.matchAll(/<version>([^<]+)<\/version>/g)].map((match) =>
    match[1].trim(),
  );
  // Maven's own "release" counts everything but snapshots, so it is often an alpha.
  const latest = stableVersion(
    firstText(
      xmlTag(metadata, ['versioning', 'release']),
      xmlTag(metadata, ['versioning', 'latest']),
    ),
    versions,
  );
  return { latest: maven.isValidVersion(latest) ? latest : '', count: versions.length };
}

/**
 * Orders artifacts that share the searched id. The index lists the newest upload first, which
 * puts re-uploads and look-alikes above the original, so the repository's release history
 * decides which one is established. A release counts for more under a group named after the
 * project, such as com.google.code.gson:gson, because repackagers can publish hundreds of
 * releases of other people's artifacts under their own group.
 */
async function rankArtifacts(artifact, names, signal) {
  const project = artifact
    .toLowerCase()
    .split(/[-_.]/)[0]
    .replace(/(?<=[a-z]{3})\d+$/, '');
  const own = (name) => coordinates(name).group.toLowerCase().includes(project);
  // junit:junit and similar are often missing from the index, so the repository is asked.
  const guess = `${artifact}:${artifact}`;
  const candidates = [...new Set([guess, ...names.filter(own), ...names])];
  const ranked = await Promise.all(
    candidates.map(async (name, index) => {
      const history =
        index < RANKED_ARTIFACTS
          ? await releases(name, signal, RANK_TIMEOUT_MS).catch(() => null)
          : null;
      return {
        name,
        version: history?.latest ?? '',
        score: (history?.count ?? 0) * (own(name) ? OWN_GROUP_WEIGHT : 1),
      };
    }),
  );
  return ranked
    .filter((item) => item.score || names.includes(item.name))
    .sort((left, right) => right.score - left.score);
}

async function readPom({ group, artifact, version }, signal) {
  const { body, headers } = await requestRegistry(
    `${repository}/${coordinates(`${group}:${artifact}`).path}/${encodeURIComponent(version)}/${artifact}-${encodeURIComponent(version)}.pom`,
    errors,
    { format: 'text', accept: 'application/xml', signal, includeHeaders: true },
  );
  const project = body.replace(/<!--[\s\S]*?-->/g, '').replace(BUILD, '');
  const own = project.replace(NESTED, '');
  // An address can hold a property, such as ${project.scm.tag}, that only Maven resolves.
  const link = (value) => (value.includes('${') ? '' : httpsUrl(value));
  const parent = {
    group: xmlTag(project, ['parent', 'groupId']),
    artifact: xmlTag(project, ['parent', 'artifactId']),
    version: xmlTag(project, ['parent', 'version']),
  };
  const modified = Date.parse(headers.get('last-modified') ?? '');
  return {
    description: firstText(xmlTag(own, ['description']), xmlTag(own, ['name'])),
    license: [...project.matchAll(/<license>([\s\S]*?)<\/license>/g)]
      .map((match) => xmlTag(match[1], ['name']))
      .filter(Boolean)
      .join(', '),
    homepage: link(xmlTag(own, ['url'])),
    repository: firstText(
      link(xmlTag(project, ['scm', 'url'])),
      link(xmlTag(project, ['scm', 'connection'])),
    ),
    maintainers: [...project.matchAll(/<developer>/g)].length,
    published: Number.isFinite(modified) ? new Date(modified).toISOString() : '',
    parent:
      maven.isValidName(`${parent.group}:${parent.artifact}`) &&
      maven.isValidVersion(parent.version)
        ? parent
        : null,
  };
}

/**
 * Fills in what a project leaves to its parent POMs, as Maven does. A license applies whoever
 * the parent is. A website, repository and maintainers are only taken from the same group,
 * because a shared parent such as org.apache:apache describes itself with them.
 */
async function withInherited(project, group, signal) {
  const facts = { ...project };
  let { parent } = project;
  for (let depth = 0; parent && depth < MAX_PARENTS; depth += 1) {
    const related = parent.group === group;
    if (facts.license && (!related || (facts.homepage && facts.repository))) break;
    // What is missing stays missing; the artifact itself was found.
    const inherited = await readPom(parent, signal).catch(() => null);
    if (!inherited) break;
    facts.license ||= inherited.license;
    if (related) {
      facts.homepage ||= inherited.homepage;
      facts.repository ||= inherited.repository;
      facts.maintainers ||= inherited.maintainers;
    }
    parent = inherited.parent;
  }
  return facts;
}

async function lookup(name, signal) {
  if (!maven.isValidName(name)) throw invalidName('Maven Central', maven.nameExample);
  const { group, artifact } = coordinates(name);
  const { latest: version } = await releases(name, signal);
  if (!version) throw errors.invalid();
  let project = {};
  try {
    project = await readPom({ group, artifact, version }, signal);
  } catch (error) {
    // A release with no POM still has coordinates and a version worth showing.
    if (error?.code !== 'PACKAGE_NOT_FOUND') throw error;
  }
  const facts = await withInherited(project, group, signal);
  return details(
    maven,
    {
      name: `${group}:${artifact}`,
      version,
      description: text(facts.description).replace(/\s+/g, ' '),
      license: facts.license,
      homepage: facts.homepage,
      repository: facts.repository,
      maintainers: facts.maintainers || undefined,
      published: facts.published,
    },
    errors,
  );
}

export const maven = {
  id: 'maven',
  name: 'Maven Central',
  languages: ['Java', 'Kotlin', 'Scala', 'Groovy'],
  source: 'https://central.sonatype.com',
  searchMode: 'keyword',
  nameExample: 'com.squareup.okhttp3:okhttp',
  isValidName(name) {
    if (typeof name !== 'string') return false;
    const parts = name.split(':');
    return parts.length === 2 && parts.every((part) => PART.test(part));
  },
  isValidVersion: isSafeVersion,
  packageUrl: (name, version) => {
    const { group, artifact } = coordinates(name);
    return `https://central.sonatype.com/artifact/${encodeURIComponent(group)}/${encodeURIComponent(artifact)}${version ? `/${encodeURIComponent(version)}` : ''}`;
  },
  purl: (name, version) => {
    const { group, artifact } = coordinates(name);
    return purl('maven', [group, artifact], version);
  },
  async search(query, size = 20, { signal } = {}) {
    const { search, resultSize } = checkSearch(query, size);
    // Exact coordinates go straight to the repository, which is fast and authoritative.
    if (maven.isValidName(search)) {
      try {
        return [toSummary(await lookup(search, signal))];
      } catch (error) {
        if (error?.code !== 'PACKAGE_NOT_FOUND') throw error;
        return [];
      }
    }
    // Central's keyword ranking rarely puts the artifact people mean first, so a single-word
    // search also asks for every artifact with exactly that id.
    const token = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(search) ? search : '';
    const [byArtifact, byText] = await Promise.all([
      token ? solr(`a:${token}`, 50, signal).catch(() => []) : [],
      solr(search, resultSize, signal),
    ]);
    const names = [...byArtifact, ...byText]
      .map((doc) => `${text(doc?.g)}:${text(doc?.a)}`)
      .filter(maven.isValidName);
    const sameNamed = token
      ? await rankArtifacts(
          token,
          names.filter((name) => coordinates(name).artifact.toLowerCase() === token.toLowerCase()),
          signal,
        )
      : [];
    // The index can lag the repository by months, so only versions read from the repository
    // are shown; the rest are read when a package is opened.
    const results = new Map(sameNamed.map((item) => [item.name, item]));
    for (const name of names) if (!results.has(name)) results.set(name, { name });
    return [...results.values()]
      .slice(0, resultSize)
      .map((item) => summary(maven, item))
      .filter(Boolean);
  },
  getPackage: (name, { signal } = {}) => lookup(name, signal),
};
