// Genetic operators. A genome is the flat weight array of a neural network.
// None of these functions modify their inputs.

import { createRng, gaussian, randomInt } from './rng.js';
import { WEIGHT_COUNT } from './nn.js';

/** Pick `size` random individuals (with replacement) and return the fittest. */
export function tournamentSelect(population, rng, size = 3) {
  let best = population[randomInt(rng, population.length)];
  for (let i = 1; i < size; i++) {
    const rival = population[randomInt(rng, population.length)];
    if (rival.fitness > best.fitness) best = rival;
  }
  return best;
}

/** Uniform crossover: each weight comes from either parent with equal chance. */
export function crossover(a, b, rng) {
  return a.map((weight, i) => (rng() < 0.5 ? weight : b[i]));
}

/** Add Gaussian noise (deviation = strength) to each weight with probability `rate`. */
export function mutate(weights, rng, rate, strength) {
  return weights.map((weight) => (rng() < rate ? weight + gaussian(rng) * strength : weight));
}

/**
 * Breed the next generation.
 * @param {{weights: Float64Array, fitness: number}[]} population evaluated individuals
 * @param {{populationSize: number, eliteCount: number, tournamentSize: number,
 *          mutationRate: number, mutationStrength: number}} config
 * @returns {Float64Array[]} genomes; the first `eliteCount` are the unchanged elites
 */
export function nextGeneration(population, config, rng) {
  const ranked = [...population].sort((a, b) => b.fitness - a.fitness);
  const next = ranked
    .slice(0, Math.min(config.eliteCount, config.populationSize))
    .map((individual) => individual.weights.slice());

  while (next.length < config.populationSize) {
    const mother = tournamentSelect(population, rng, config.tournamentSize);
    const father = tournamentSelect(population, rng, config.tournamentSize);
    const child = crossover(mother.weights, father.weights, rng);
    next.push(mutate(child, rng, config.mutationRate, config.mutationStrength));
  }
  return next;
}

/** Mean absolute weight over a list of genomes. */
export function averageWeightMagnitude(genomes) {
  let sum = 0;
  let count = 0;
  for (const genome of genomes) {
    for (const weight of genome) sum += Math.abs(weight);
    count += genome.length;
  }
  return count ? sum / count : 0;
}

// Fixed random directions used by genomeHue, the same in every run.
const projectionRng = createRng(0xc0105);
const PROJECTION_X = Float64Array.from({ length: WEIGHT_COUNT }, () => gaussian(projectionRng));
const PROJECTION_Y = Float64Array.from({ length: WEIGHT_COUNT }, () => gaussian(projectionRng));

/**
 * Hash a genome to a hue in [0, 360) such that similar genomes get similar hues.
 *
 * An ordinary hash would scramble the colour on the slightest mutation and hide
 * family ties. This is a locality-sensitive hash instead: project the 56
 * weights onto a fixed random plane and take the angle of the resulting point.
 * A small mutation moves the point a little, so relatives stay close in colour.
 */
export function genomeHue(weights) {
  let x = 0;
  let y = 0;
  for (let i = 0; i < weights.length; i++) {
    x += weights[i] * PROJECTION_X[i];
    y += weights[i] * PROJECTION_Y[i];
  }
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
