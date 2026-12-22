// Runs worlds back to back: the evolving population, and the single-brain demo.
// Both classes expose `world` and `step()`, so the UI can drive either one.

import { NeuralNet } from './nn.js';
import { averageWeightMagnitude, nextGeneration } from './genetics.js';
import { createRng } from './rng.js';
import { World } from './world.js';

export class Simulation {
  /**
   * @param {object} config see DEFAULT_CONFIG; kept by reference so settings can change mid-run
   * @param {number} seed
   */
  constructor(config, seed) {
    this.config = config;
    this.seed = seed;
    this.rng = createRng(seed);
    this.generation = 1;
    /** One entry per finished generation. */
    this.history = [];
    /** Fittest individual from any finished generation. */
    this.record = null;
    const genomes = Array.from({ length: config.populationSize }, () => NeuralNet.random(this.rng).weights);
    this.world = new World({ genomes, config, rng: this.rng });
  }

  /** Advance one tick, rolling over to the next generation when this one ends. */
  step() {
    this.world.tick();
    if (this.world.isOver()) this.finishGeneration();
  }

  evaluate() {
    return this.world.creatures.map((creature) => ({
      weights: creature.brain.weights,
      fitness: this.world.fitness(creature),
      foodEaten: creature.foodEaten,
      generation: this.generation,
    }));
  }

  finishGeneration() {
    const { config, rng } = this;
    const population = this.evaluate();
    const best = population.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    this.history.push({
      generation: this.generation,
      best: best.fitness,
      average: population.reduce((sum, p) => sum + p.fitness, 0) / population.length,
      weightMagnitude: averageWeightMagnitude(population.map((p) => p.weights)),
    });
    if (!this.record || best.fitness > this.record.fitness) this.record = best;

    const genomes = nextGeneration(population, config, rng);
    this.generation++;
    this.world = new World({ genomes, config, rng, eliteCount: config.eliteCount });
  }

  /** Fittest brain seen so far, including the generation in progress. Null until something has eaten. */
  bestBrain() {
    let best = this.record;
    for (const candidate of this.evaluate()) {
      if (!best || candidate.fitness > best.fitness) best = candidate;
    }
    return best.foodEaten > 0 ? best : null;
  }
}

export class ChampionRun {
  /** Repeated solo trials of one saved brain, each with fresh food. */
  constructor(brain, config, seed) {
    this.brain = brain;
    this.config = config;
    this.rng = createRng(seed);
    /** Food eaten in each finished trial. */
    this.results = [];
    this.startTrial();
  }

  startTrial() {
    this.world = new World({
      genomes: [Float64Array.from(this.brain.weights)],
      config: this.config,
      rng: this.rng,
    });
  }

  step() {
    this.world.tick();
    if (this.world.isOver()) {
      this.results.push(this.world.creatures[0].foodEaten);
      this.startTrial();
    }
  }
}
