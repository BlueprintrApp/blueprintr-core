import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPackages, settlePublic } from '../src/check.js';
import { json, mockRegistries, notFound } from './helpers.js';

const OSV = 'https://api.osv.dev/v1';
const minimist = {
  name: 'minimist',
  version: '0.0.8',
  direct: false,
  dev: false,
  via: { name: 'mkdirp', version: '0.5.1' },
};
const mkdirp = { name: 'mkdirp', version: '0.5.1', direct: true, dev: false };

const entry = (id, severity, fixed, more = {}) => ({
  id,
  summary: `Problem ${id}`,
  database_specific: { severity },
  affected: [
    {
      package: { name: 'minimist', ecosystem: 'npm' },
      ranges: fixed.map((version) => ({ events: [{ introduced: '0' }, { fixed: version }] })),
    },
  ],
  ...more,
});
const ENTRIES = {
  'GHSA-1': entry('GHSA-1', 'MODERATE', ['0.2.1', '1.2.3']),
  'GHSA-2': entry('GHSA-2', 'CRITICAL', ['0.2.4', '1.2.6']),
  'GHSA-3': entry('GHSA-3', 'HIGH', [], { withdrawn: '2026-01-01T00:00:00Z' }),
};

const vulnerabilities = [
  [
    `${OSV}/querybatch`,
    (_url, init) =>
      json({
        results: JSON.parse(init.body).queries.map(({ package: { name } }) =>
          name === 'minimist' ? { vulns: Object.keys(ENTRIES).map((id) => ({ id })) } : {},
        ),
      }),
  ],
  [/\/vulns\/(.+)$/, (_url, _init, match) => json(ENTRIES[match[1]])],
];
const releases = [
  'https://registry.npmjs.org/mkdirp',
  () =>
    json({
      'dist-tags': { latest: '3.0.1' },
      versions: {
        '0.5.1': { deprecated: 'Legacy versions are no longer supported.' },
        '0.5.6': {},
        '3.0.1': {},
      },
    }),
];

test('one report has vulnerabilities with the way to them, and updates', async (t) => {
  mockRegistries(t, [...vulnerabilities, releases]);

  const report = await checkPackages({ packages: [minimist, mkdirp] });

  assert.ok(report.vulnerabilities.ok);
  const [problem, ...others] = report.vulnerabilities.problems;
  assert.deepEqual(others, []);
  assert.deepEqual(problem.path, [
    { name: 'mkdirp', version: '0.5.1' },
    { name: 'minimist', version: '0.0.8' },
  ]);
  assert.equal(problem.fix, '0.2.4');
  assert.equal(problem.breaking, true);
  assert.deepEqual(
    problem.advisories.map(({ id, severity, fixedIn }) => [id, severity, fixedIn]),
    [
      ['GHSA-2', 'critical', '0.2.4'],
      ['GHSA-1', 'moderate', '0.2.1'],
    ],
  );
  assert.deepEqual(report.updates, {
    ok: true,
    updates: [{ name: 'mkdirp', version: '0.5.1', dev: false, safe: '0.5.6', breaking: '3.0.1' }],
    deprecated: [
      {
        name: 'mkdirp',
        version: '0.5.1',
        dev: false,
        message: 'Legacy versions are no longer supported.',
      },
    ],
  });
});

test('a part that cannot be checked says so and never looks healthy', async (t) => {
  mockRegistries(t, [
    [`${OSV}/querybatch`, () => json({ results: [] })],
    ['https://registry.npmjs.org/mkdirp', () => new Response('', { status: 503 })],
  ]);

  const report = await checkPackages({ packages: [mkdirp] });

  assert.equal(report.vulnerabilities.ok, false);
  assert.match(report.vulnerabilities.error, /OSV returned an invalid response/);
  assert.equal(report.updates.ok, false);
  assert.match(report.updates.error, /HTTP 503/);
});

test('reads every page of an OSV answer', async (t) => {
  mockRegistries(t, [
    [
      `${OSV}/querybatch`,
      (_url, init) =>
        json({
          results: JSON.parse(init.body).queries.map(({ page_token: page }) =>
            page
              ? { vulns: [{ id: 'GHSA-2' }] }
              : { vulns: [{ id: 'GHSA-1' }], next_page_token: 'a' },
          ),
        }),
    ],
    vulnerabilities[1],
  ]);

  const { vulnerabilities: found } = await checkPackages({ packages: [minimist] });

  assert.deepEqual(
    found.problems[0].advisories.map(({ id }) => id),
    ['GHSA-2', 'GHSA-1'],
  );
});

test('packages of an unsure scope are looked up, except those that settings keep private', async (t) => {
  const calls = mockRegistries(t, [
    ['https://registry.npmjs.org/%40hono%2Fzod-validator', () => new Response(null)],
    ['https://registry.npmjs.org/%40hono%2Fsecret', notFound],
  ]);
  const item = (name) => ({ name, version: '1.0.0', direct: true, dev: false });

  const list = await settlePublic(
    {
      packages: ['@acme/ui', '@hono/secret', '@hono/zod-validator', 'zod'].map(item),
      leftOut: [],
      unsure: ['@acme', '@hono'],
    },
    { isPrivateScope: (scope) => scope === '@acme' },
  );

  assert.deepEqual(
    list.packages.map(({ name }) => name),
    ['@hono/zod-validator', 'zod'],
  );
  assert.deepEqual(list.leftOut, ['@acme/ui', '@hono/secret']);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ init }) => init.method === 'HEAD'));
});

test('a scope that cannot be looked up stops the check', async (t) => {
  mockRegistries(t, [[/./, () => new Response('', { status: 500 })]]);
  await assert.rejects(
    settlePublic({
      packages: [{ name: '@hono/a', version: '1.0.0', direct: true, dev: false }],
      leftOut: [],
      unsure: ['@hono'],
    }),
    { code: 'REGISTRY_HTTP_ERROR' },
  );
});
