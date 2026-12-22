import assert from 'node:assert/strict';
import test from 'node:test';
import { getNpmPackage, RegistryError, searchNpmPackages } from '../src/npm-registry.js';

test('npm search encodes input and normalizes optional metadata', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('text'), '@scope/package test');
    assert.equal(parsed.searchParams.get('size'), '5');
    return Response.json({
      objects: [{ package: { name: 'react', version: '19.0.0', keywords: ['ui', null] } }],
    });
  });
  const [result] = await searchNpmPackages(' @scope/package test ', 5);
  assert.equal(result.name, 'react');
  assert.equal(result.description, '');
  assert.deepEqual(result.keywords, ['ui']);
});

test('invalid queries and sizes fail before a registry request', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', () =>
    assert.fail('unexpected upstream request'),
  );
  for (const query of ['', 'x'.repeat(201)]) {
    await assert.rejects(searchNpmPackages(query), { statusCode: 400, code: 'INVALID_QUERY' });
  }
  for (const size of [0, 31, 1.5, NaN]) {
    await assert.rejects(searchNpmPackages('react', size), { statusCode: 400 });
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('registry network failures retain a safe public message and internal cause', async (t) => {
  const denied = new TypeError('fetch failed', {
    cause: Object.assign(new Error(), { code: 'EACCES' }),
  });
  t.mock.method(globalThis, 'fetch', async () => {
    throw denied;
  });
  await assert.rejects(searchNpmPackages('react'), (error) => {
    assert.ok(error instanceof RegistryError);
    assert.equal(error.statusCode, 502);
    assert.equal(error.code, 'REGISTRY_UNREACHABLE');
    assert.equal(error.cause, denied);
    assert.match(error.message, /outbound HTTPS/);
    return true;
  });
});

test('registry timeouts are distinguished from malformed responses', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  await assert.rejects(searchNpmPackages('react'), { statusCode: 504, code: 'REGISTRY_TIMEOUT' });
});

test('404, rate limiting and server errors remain distinct', async (t) => {
  let status;
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status }));
  for (const [upstream, expectedStatus, expectedCode] of [
    [404, 404, 'PACKAGE_NOT_FOUND'],
    [429, 503, 'REGISTRY_RATE_LIMITED'],
    [500, 502, 'REGISTRY_HTTP_ERROR'],
  ]) {
    status = upstream;
    await assert.rejects(getNpmPackage('react'), {
      statusCode: expectedStatus,
      code: expectedCode,
      upstreamStatus: upstream,
    });
  }
});

test('invalid JSON and malformed search payloads produce safe registry errors', async (t) => {
  let payload = '{broken';
  t.mock.method(globalThis, 'fetch', async () => new Response(payload));
  for (const value of ['{broken', '{}', '{"objects":[{}]}']) {
    payload = value;
    await assert.rejects(searchNpmPackages('react'), {
      statusCode: 502,
      code: 'REGISTRY_INVALID_RESPONSE',
    });
  }
});

test('scoped package details use the latest version and its publication time', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(url.endsWith('/%40scope%2Fpkg'));
    return Response.json({
      name: '@scope/pkg',
      'dist-tags': { latest: '1.2.3' },
      versions: { '1.2.3': { license: { type: 'MIT' }, keywords: ['cli'] } },
      time: { '1.2.3': '2026-01-01', modified: '2026-02-01' },
      maintainers: [{ name: 'author' }],
    });
  });
  const result = await getNpmPackage('@scope/pkg');
  assert.equal(result.version, '1.2.3');
  assert.equal(result.license, 'MIT');
  assert.equal(result.published, '2026-01-01');
  assert.equal(result.maintainers, 1);
});

test('details reject unsafe or incomplete package identifiers from the upstream', async (t) => {
  let version = '1.2.3; echo unsafe';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ name: 'react', 'dist-tags': { latest: version }, versions: { [version]: {} } }),
  );
  await assert.rejects(getNpmPackage('react'), { code: 'REGISTRY_INVALID_RESPONSE' });
  version = '';
  await assert.rejects(getNpmPackage('react'), { code: 'REGISTRY_INVALID_RESPONSE' });
});
