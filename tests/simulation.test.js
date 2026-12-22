import test from 'node:test';
import assert from 'node:assert/strict';
import { ChampionRun, Simulation } from '../src/simulation.js';
import { DEFAULT_CONFIG } from '../src/world.js';
import { seekerGenome } from './helpers.js';

function runGenerations(count, seed, overrides = {}) {
  const simulation = new Simulation({ ...DEFAULT_CONFIG, ...overrides }, seed);
  while (simulation.history.length < count) simulation.step();
  return simulation;
}

test('the same seed and settings reproduce a run exactly', () => {
  const a = runGenerations(4, 123);
  const b = runGenerations(4, 123);
  assert.deepEqual(a.history, b.history);
  assert.deepEqual(a.bestBrain().weights, b.bestBrain().weights);
  assert.notDeepEqual(a.history, runGenerations(4, 124).history);
});

test('a finished generation is recorded and its elites lead the next one', () => {
  const simulation = new Simulation({ ...DEFAULT_CONFIG }, 5);
  const first = simulation.world;
  while (simulation.generation === 1) simulation.step();

  const ranked = [...first.creatures].sort((a, b) => first.fitness(b) - first.fitness(a));
  assert.equal(simulation.history.length, 1);
  assert.equal(simulation.history[0].best, first.fitness(ranked[0]));
  assert.ok(simulation.history[0].average <= simulation.history[0].best);
  const { creatures } = simulation.world;
  assert.equal(creatures.length, DEFAULT_CONFIG.populationSize);
  assert.deepEqual(creatures[0].brain.weights, ranked[0].brain.weights);
  assert.deepEqual(creatures[1].brain.weights, ranked[1].brain.weights);
  assert.deepEqual(creatures.map((c) => c.elite).slice(0, 3), [true, true, false]);
});

test('a new population size takes effect in the next generation', () => {
  const simulation = new Simulation({ ...DEFAULT_CONFIG }, 5);
  simulation.config.populationSize = 25;
  assert.equal(simulation.world.creatures.length, 60);
  while (simulation.generation === 1) simulation.step();
  assert.equal(simulation.world.creatures.length, 25);
});

test('there is no best brain until something has eaten', () => {
  const simulation = new Simulation({ ...DEFAULT_CONFIG }, 1);
  assert.equal(simulation.bestBrain(), null);
  while (simulation.generation === 1) simulation.step();
  assert.ok(simulation.bestBrain().foodEaten > 0);
});

test('evolution at least doubles average fitness within 20 generations', () => {
  for (const seed of [1, 2, 3]) {
    const { history } = runGenerations(20, seed);
    const start = history[0].average;
    const end = history.slice(-5).reduce((sum, entry) => sum + entry.average, 0) / 5;
    assert.ok(end > start * 2, `seed ${seed}: ${start} -> ${end}`);
  }
});

test('a champion runs alone and each finished trial is recorded', () => {
  const run = new ChampionRun({ weights: Array.from(seekerGenome()) }, { ...DEFAULT_CONFIG }, 1);
  assert.equal(run.world.creatures.length, 1);
  while (run.results.length < 2) run.step();
  assert.ok(run.results.some((eaten) => eaten > 0));
});
