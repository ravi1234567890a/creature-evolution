import test from 'node:test';
import assert from 'node:assert/strict';
import { NeuralNet, WEIGHT_COUNT, deserializeBrain, serializeBrain } from '../src/nn.js';
import { createRng } from '../src/rng.js';

test('the network has 5*8 + 8*2 weights and rejects other sizes', () => {
  assert.equal(WEIGHT_COUNT, 56);
  assert.throws(() => new NeuralNet([1, 2, 3]), /Expected 56/);
});

test('zero weights give zero output', () => {
  assert.deepEqual(new NeuralNet(new Float64Array(WEIGHT_COUNT)).forward([1, 1, 1, 1, 1]), [0, 0]);
});

test('forward pass matches a hand calculation', () => {
  const weights = new Float64Array(WEIGHT_COUNT);
  weights[2 * 5 + 0] = 0.5; // input 0 -> hidden 2
  weights[2 * 5 + 4] = -1; // input 4 -> hidden 2
  weights[7 * 5 + 1] = 2; // input 1 -> hidden 7
  weights[40 + 2] = 1.5; // hidden 2 -> output 0
  weights[40 + 8 + 2] = -0.5; // hidden 2 -> output 1
  weights[40 + 8 + 7] = 0.25; // hidden 7 -> output 1
  const h2 = Math.tanh(0.5 * 0.8 - 1);
  const h7 = Math.tanh(2 * -0.3);
  const [a, b] = new NeuralNet(weights).forward([0.8, -0.3, 0.9, 0.9, 1]);
  assert.ok(Math.abs(a - Math.tanh(1.5 * h2)) < 1e-12);
  assert.ok(Math.abs(b - Math.tanh(-0.5 * h2 + 0.25 * h7)) < 1e-12);
});

test('a brain survives a JSON round trip exactly', () => {
  const { weights } = NeuralNet.random(createRng(5));
  const record = serializeBrain(weights, { name: ' Fast ', fitness: 12.5, generation: 9, seed: 42 });
  const restored = deserializeBrain(JSON.parse(JSON.stringify(record)));
  assert.deepEqual(restored, record);
  assert.equal(restored.name, 'Fast');
  assert.deepEqual(Float64Array.from(restored.weights), weights);
});

test('invalid brain files are rejected with a clear message', () => {
  const good = serializeBrain(new Float64Array(WEIGHT_COUNT));
  assert.throws(() => deserializeBrain(null), /not a creature-evolution brain/);
  assert.throws(() => deserializeBrain({ hello: 1 }), /not a creature-evolution brain/);
  assert.throws(() => deserializeBrain({ ...good, version: 99 }), /version 99/);
  assert.throws(() => deserializeBrain({ ...good, layers: [5, 4, 2] }), /network shape/);
  assert.throws(() => deserializeBrain({ ...good, weights: [1] }), /56 finite weights/);
  assert.throws(() => deserializeBrain({ ...good, weights: good.weights.map(() => 'x') }), /56 finite weights/);
});

test('malformed details in an otherwise valid file are cleaned up', () => {
  const good = serializeBrain(new Float64Array(WEIGHT_COUNT));
  const brain = deserializeBrain({ ...good, name: 'n'.repeat(500), fitness: 'high' });
  assert.equal(brain.name.length, 40);
  assert.equal(brain.fitness, null);
});
