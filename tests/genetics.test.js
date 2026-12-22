import test from 'node:test';
import assert from 'node:assert/strict';
import {
  averageWeightMagnitude, crossover, genomeHue, mutate, nextGeneration, tournamentSelect,
} from '../src/genetics.js';
import { NeuralNet } from '../src/nn.js';
import { createRng } from '../src/rng.js';

const config = { populationSize: 20, eliteCount: 2, tournamentSize: 3, mutationRate: 1, mutationStrength: 0.5 };
const randomPopulation = (size) => {
  const rng = createRng(11);
  return Array.from({ length: size }, (_, i) => ({ weights: NeuralNet.random(rng).weights, fitness: i }));
};

test('tournament selection returns the fittest of three random entrants', () => {
  const population = randomPopulation(10);
  for (let seed = 0; seed < 50; seed++) {
    const replay = createRng(seed);
    const entrants = [0, 1, 2].map(() => Math.floor(replay() * 10));
    assert.equal(tournamentSelect(population, createRng(seed), 3).fitness, Math.max(...entrants));
  }
});

test('uniform crossover takes each weight from one parent, about half from each', () => {
  const child = crossover(new Float64Array(10000).fill(1), new Float64Array(10000).fill(2), createRng(1));
  const fromFirst = child.filter((w) => w === 1).length;
  assert.equal(fromFirst + child.filter((w) => w === 2).length, 10000);
  assert.ok(Math.abs(fromFirst - 5000) < 200);
});

test('mutation respects its rate and strength and leaves the parent alone', () => {
  const parent = new Float64Array(20000).fill(1);
  assert.deepEqual(mutate(parent, createRng(1), 0, 5), parent);

  const changes = [...mutate(parent, createRng(1), 0.1, 0.5)].map((w) => w - 1).filter((d) => d !== 0);
  assert.ok(Math.abs(changes.length / 20000 - 0.1) < 0.01);
  const deviation = Math.sqrt(changes.reduce((sum, d) => sum + d * d, 0) / changes.length);
  assert.ok(Math.abs(deviation - 0.5) < 0.05, `deviation ${deviation}`);
  assert.ok(parent.every((w) => w === 1));
});

test('the two best brains are carried over unchanged, even at full mutation', () => {
  const population = randomPopulation(20);
  const next = nextGeneration(population, config, createRng(2));
  assert.equal(next.length, 20);
  assert.deepEqual(next[0], population[19].weights);
  assert.deepEqual(next[1], population[18].weights);
  assert.notEqual(next[0], population[19].weights, 'should be a copy');
  assert.notDeepEqual(next[2], population[19].weights);
});

test('the population can grow or shrink between generations', () => {
  const population = randomPopulation(20);
  for (const populationSize of [1, 5, 50]) {
    assert.equal(nextGeneration(population, { ...config, populationSize }, createRng(2)).length, populationSize);
  }
});

test('average weight magnitude is the mean absolute weight', () => {
  assert.equal(averageWeightMagnitude([Float64Array.of(-1, 1), Float64Array.of(-4, 2)]), 2);
  assert.equal(averageWeightMagnitude([]), 0);
});

test('relatives get close hues, unrelated genomes usually do not', () => {
  const rng = createRng(4);
  const hueGap = (a, b) => {
    const gap = Math.abs(genomeHue(a) - genomeHue(b));
    return Math.min(gap, 360 - gap);
  };
  let related = 0;
  let unrelated = 0;
  for (let i = 0; i < 200; i++) {
    const a = NeuralNet.random(rng).weights;
    related += hueGap(a, mutate(a, rng, 0.1, 0.4)) / 200;
    unrelated += hueGap(a, NeuralNet.random(rng).weights) / 200;
    assert.ok(genomeHue(a) >= 0 && genomeHue(a) < 360);
  }
  assert.ok(related < 25, `related ${related}`);
  assert.ok(unrelated > 70, `unrelated ${unrelated}`);
});
