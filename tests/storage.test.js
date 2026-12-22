import test from 'node:test';
import assert from 'node:assert/strict';
import { BrainStore, STORAGE_KEY } from '../src/storage.js';
import { WEIGHT_COUNT, serializeBrain } from '../src/nn.js';

function makeStore(initial) {
  const items = new Map(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return new BrainStore({
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  });
}
const brain = (name, fitness = 1) => serializeBrain(new Float64Array(WEIGHT_COUNT).fill(0.1), { name, fitness });

test('named slots can be saved, read, replaced and removed', () => {
  const store = makeStore();
  assert.deepEqual(store.list(), []);
  store.save(brain('a'));
  store.save(brain('b'));
  assert.deepEqual(store.get('a'), brain('a'));
  store.save(brain('a', 9));
  assert.equal(store.list().length, 2);
  assert.equal(store.get('a').fitness, 9);
  store.remove('a');
  assert.equal(store.get('a'), null);
  assert.deepEqual(store.list().map((b) => b.name), ['b']);
});

test('damaged storage is tolerated', () => {
  assert.deepEqual(makeStore('not json').list(), []);
  assert.deepEqual(makeStore('{"a":1}').list(), []);
  const mixed = JSON.stringify([{ junk: true }, brain('ok')]);
  assert.deepEqual(makeStore(mixed).list().map((b) => b.name), ['ok']);
});

test('freeName avoids slots that are taken and respects the length limit', () => {
  const store = makeStore();
  assert.equal(store.freeName('a'), 'a');
  store.save(brain('a'));
  assert.equal(store.freeName('a'), 'a (2)');
  store.save(brain('a (2)'));
  assert.equal(store.freeName('a'), 'a (3)');
  const long = 'x'.repeat(40);
  store.save(brain(long));
  assert.ok(store.freeName(long).length <= 40);
});
