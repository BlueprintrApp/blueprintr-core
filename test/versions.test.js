import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareVersions,
  fixForAll,
  isCompatible,
  nearestFix,
  newerThan,
} from '../src/versions.js';

test('sorts versions, with early ones before the finished one', () => {
  const sorted = [
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-beta.2',
    '1.0.0-beta.10',
    '1.0.0',
    '1.0.10',
  ];
  assert.deepEqual(sorted.toReversed().sort(compareVersions), sorted);
  assert.throws(() => compareVersions('1.0.0', 'latest'), /Not an exact version: latest/);
});

for (const [from, to, expected] of [
  ['1.2.3', '1.9.0', true],
  ['1.2.3', '2.0.0', false],
  ['1.2.3', '1.2.2', false],
  ['0.2.3', '0.2.9', true],
  ['0.2.3', '0.3.0', false],
  ['0.0.3', '0.0.4', false],
  ['1.2.3', '1.3.0-beta.1', false],
  ['1.2.3', 'latest', false],
]) {
  test(`${to} is ${expected ? 'safe' : 'not safe'} for ^${from}`, () => {
    assert.equal(isCompatible(from, to), expected);
  });
}

test('splits newer versions into safe and breaking, up to the latest one', () => {
  const versions = ['1.0.0', '1.1.0', '1.2.0-beta.1', '2.0.0', '3.0.0'];
  assert.deepEqual(newerThan('1.0.0', { versions, latest: '2.0.0' }), {
    safe: '1.1.0',
    breaking: '2.0.0',
  });
  assert.deepEqual(newerThan('3.0.0', { versions, latest: '3.0.0' }), {
    safe: null,
    breaking: null,
  });
});

test('finds the nearest fix, and one version that fixes everything', () => {
  assert.equal(nearestFix('1.2.0', ['2.0.1', '1.2.5']), '1.2.5');
  assert.equal(nearestFix('1.2.0', ['1.1.0']), null);
  assert.equal(fixForAll('1.2.0', [['1.2.5', '2.0.1'], ['1.3.0']]), '1.3.0');
  // The second problem is only fixed in version 2, where the first one has a later fix.
  assert.equal(fixForAll('1.2.0', [['1.2.5', '2.0.1'], ['2.0.0']]), '2.0.1');
  assert.equal(fixForAll('1.2.0', [[]]), null);
});
