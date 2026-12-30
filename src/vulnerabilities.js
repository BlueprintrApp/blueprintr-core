import { registryErrors, requestRegistry } from './http.js';
import { inBatches } from './batches.js';

/** Worst first. OSV does not name a severity for every problem; that is "unknown". */
export const SEVERITIES = Object.freeze([
  'malicious',
  'critical',
  'high',
  'moderate',
  'low',
  'unknown',
]);

const API = 'https://api.osv.dev/v1';
/** The most that OSV takes in one question. */
const MOST_QUERIES = 1000;
const MOST_ROUNDS = 20;
const TIMEOUT = 30_000;
const AT_ONCE = 8;

const errors = registryErrors({
  subject: 'OSV',
  host: 'api.osv.dev',
  notFound: 'Not found in OSV.',
});
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const record = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const list = (value) => (Array.isArray(value) ? value.map(record) : []);

function severityOf(id, entry) {
  if (id.startsWith('MAL-')) return 'malicious';
  const named = text(record(entry.database_specific).severity).toLowerCase();
  return SEVERITIES.includes(named) ? named : 'unknown';
}

/** The parts of an OSV entry that matter to a project. */
export function readAdvisory(entry) {
  const id = text(entry?.id);
  if (!id) throw errors.invalid();
  const fixed = {};
  for (const affected of list(entry.affected)) {
    const about = record(affected.package);
    if (about.ecosystem !== 'npm') continue;
    const versions = list(affected.ranges)
      .flatMap((range) => list(range.events))
      .map((event) => text(event.fixed))
      .filter(Boolean);
    const name = text(about.name);
    fixed[name] = [...new Set([...(fixed[name] ?? []), ...versions])];
  }
  return {
    id,
    summary: (text(entry.summary) || text(entry.details).split('\n')[0] || id).slice(0, 300),
    severity: severityOf(id, entry),
    url: `https://osv.dev/vulnerability/${encodeURIComponent(id)}`,
    fixed,
    withdrawn: Boolean(entry.withdrawn),
  };
}

const ask = (path, options) =>
  requestRegistry(API + path, errors, { timeout: TIMEOUT, ...options });

/** Which entries OSV has for each package. An answer that is not complete is an error. */
async function matchBatch(packages, signal) {
  const matches = [];
  let asked = packages.map((item) => ({ item, page: '' }));
  for (let round = 0; asked.length; round += 1) {
    if (round === MOST_ROUNDS) throw errors.invalid();
    const answer = await ask('/querybatch', {
      method: 'POST',
      signal,
      body: {
        queries: asked.map(({ item: { name, version }, page }) => ({
          package: { name, ecosystem: 'npm' },
          version,
          ...(page ? { page_token: page } : {}),
        })),
      },
    });
    const results = list(answer?.results);
    if (results.length !== asked.length) throw errors.invalid();
    const next = [];
    for (const [index, result] of results.entries()) {
      const { item } = asked[index];
      for (const found of list(result.vulns)) matches.push({ item, id: text(found.id) });
      const page = text(result.next_page_token);
      if (page) next.push({ item, page });
    }
    asked = next;
  }
  return matches;
}

/**
 * The known problems of npm packages, from OSV, the public vulnerability database. It is told
 * their names and versions. Resolves to one entry for each package with a problem, with its
 * advisories worst first. Any failure is an error, never "no problems".
 */
export async function findVulnerabilities(packages, { signal } = {}) {
  const matches = [];
  for (let start = 0; start < packages.length; start += MOST_QUERIES) {
    matches.push(...(await matchBatch(packages.slice(start, start + MOST_QUERIES), signal)));
  }
  const ids = [...new Set(matches.map(({ id }) => id))];
  const read = await inBatches(ids, AT_ONCE, async (id) =>
    readAdvisory(await ask(`/vulns/${encodeURIComponent(id)}`, { signal })),
  );
  const advisories = new Map(ids.map((id, index) => [id, read[index]]));
  const found = new Map();
  for (const { item, id } of matches) {
    const { withdrawn, fixed, ...advisory } = advisories.get(id);
    if (withdrawn) continue;
    const known = found.get(item) ?? [];
    known.push({ ...advisory, fixedIn: fixed[item.name] ?? [] });
    found.set(item, known);
  }
  const rank = ({ severity }) => SEVERITIES.indexOf(severity);
  return [...found].map(([item, problems]) => ({
    package: item,
    advisories: problems.sort((a, b) => rank(a) - rank(b)),
  }));
}
