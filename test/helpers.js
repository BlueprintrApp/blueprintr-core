import assert from 'node:assert/strict';

/**
 * Replaces fetch with a router over recorded registry response shapes. Each route is
 * [pattern, handler]; the first pattern that matches the URL answers. An unmatched URL fails
 * the test, so no test can reach the network.
 */
export function mockRegistries(t, routes) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    for (const [pattern, handler] of routes) {
      const match = typeof pattern === 'string' ? url === pattern : url.match(pattern);
      if (match) return handler(new URL(url), init, match);
    }
    assert.fail(`Unexpected registry request: ${url}`);
  });
  return calls;
}

export const json = (value, init) => Response.json(value, init);
export const text = (value, init) => new Response(value, init);
export const notFound = () => new Response('not found', { status: 404 });
