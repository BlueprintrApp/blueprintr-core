import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveEcosystemIds, searchEcosystems } from '../src/ecosystems.js';
import { json, mockRegistries } from './helpers.js';

test('ecosystem lists resolve "all", trim, lowercase and drop duplicates', () => {
  assert.equal(resolveEcosystemIds('all').length, 16);
  assert.equal(resolveEcosystemIds('').length, 16);
  assert.deepEqual(resolveEcosystemIds(' NPM, pypi,npm '), ['npm', 'pypi']);
  assert.throws(() => resolveEcosystemIds('npm,swift'), { code: 'UNSUPPORTED_ECOSYSTEM' });
});

test('a failing registry is reported beside the others instead of failing the search', async (t) => {
  mockRegistries(t, [
    [
      /registry\.npmjs\.org/,
      () => json({ objects: [{ package: { name: 'serde-ish', version: '1.0.0' } }] }),
    ],
    [/crates\.io/, () => json({ crates: [{ name: 'serde', max_stable_version: '1.0.230' }] })],
    [/rubygems\.org/, () => new Response('', { status: 500 })],
  ]);
  const { query, results } = await searchEcosystems(' serde ', {
    ecosystems: 'npm,crates,rubygems',
    size: 3,
  });
  assert.equal(query, 'serde');
  assert.deepEqual(
    results.map((result) => [
      result.ecosystem,
      result.status,
      result.packages.map((item) => item.name),
    ]),
    [
      ['npm', 'ok', ['serde-ish']],
      ['crates', 'ok', ['serde']],
      ['rubygems', 'error', []],
    ],
  );
  assert.equal(results[2].error.code, 'REGISTRY_HTTP_ERROR');
  assert.equal(results[1].searchMode, 'keyword');
});

test('a registry that misses the per-registry deadline times out on its own', async (t) => {
  t.mock.method(globalThis, 'fetch', (url, { signal }) =>
    String(url).includes('crates.io')
      ? new Promise((_resolve, reject) => {
          // Keeps Node running as an open connection would; a deadline signal alone does not.
          const connection = setInterval(() => {}, 1000);
          signal.addEventListener(
            'abort',
            () => {
              clearInterval(connection);
              reject(signal.reason);
            },
            { once: true },
          );
        })
      : Promise.resolve(json({ objects: [] })),
  );
  const { results } = await searchEcosystems('serde', {
    ecosystems: ['npm', 'crates'],
    timeout: 50,
  });
  assert.equal(results[0].status, 'ok');
  assert.equal(results[1].status, 'timeout');
  assert.equal(results[1].error.code, 'REGISTRY_TIMEOUT');
});

test('searches run with bounded concurrency', async (t) => {
  // Registries whose search is a single request, so in-flight requests equal running searches.
  const singleRequest = 'npm,crates,rubygems,hex,cran,packagist,clojars,cpan';
  let active = 0;
  let peak = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return json({});
  });
  const { results } = await searchEcosystems('anything', {
    ecosystems: singleRequest,
    concurrency: 3,
  });
  assert.equal(results.length, 8);
  assert.ok(peak <= 3, `peak concurrency was ${peak}`);
});

test('an invalid query fails before any registry is asked', async (t) => {
  const calls = mockRegistries(t, []);
  await assert.rejects(searchEcosystems('   '), { code: 'INVALID_QUERY', statusCode: 400 });
  await assert.rejects(searchEcosystems('react', { size: 99 }), { statusCode: 400 });
  assert.equal(calls.length, 0);
});

test('each registry result is reported as soon as it is ready', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).includes('crates.io')) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return json({ crates: [{ name: 'serde', max_stable_version: '1.0.230' }] });
    }
    return json({ objects: [] });
  });
  const seen = [];
  const { results } = await searchEcosystems('serde', {
    ecosystems: 'crates,npm',
    onResult: (result) => seen.push(result.ecosystem),
  });
  assert.deepEqual(seen, ['npm', 'crates']);
  assert.deepEqual(
    results.map((result) => result.ecosystem),
    ['crates', 'npm'],
  );
});
