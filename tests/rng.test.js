import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, gaussian, parseSeed } from '../src/rng.js';

test('the same seed gives the same sequence, another seed does not', () => {
  const take = (seed) => Array.from({ length: 20 }, createRng(seed));
  assert.deepEqual(take(7), take(7));
  assert.notDeepEqual(take(7), take(8));
});

test('uniform values stay in [0, 1) and average about one half', () => {
  const values = Array.from({ length: 20000 }, createRng(1));
  assert.ok(values.every((v) => v >= 0 && v < 1));
  assert.ok(Math.abs(values.reduce((a, b) => a + b) / values.length - 0.5) < 0.01);
});

test('gaussian samples have mean 0 and variance 1', () => {
  const rng = createRng(3);
  const values = Array.from({ length: 20000 }, () => gaussian(rng));
  const mean = values.reduce((a, b) => a + b) / values.length;
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length;
  assert.ok(Math.abs(mean) < 0.03, `mean ${mean}`);
  assert.ok(Math.abs(variance - 1) < 0.05, `variance ${variance}`);
});

test('seeds can be digits or words', () => {
  assert.equal(parseSeed(' 42 '), 42);
  assert.equal(parseSeed('hello'), parseSeed('hello'));
  assert.notEqual(parseSeed('hello'), parseSeed('world'));
});
