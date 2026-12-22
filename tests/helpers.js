import { DEFAULT_CONFIG, World } from '../src/world.js';
import { WEIGHT_COUNT } from '../src/nn.js';
import { createRng } from '../src/rng.js';

export const zeroGenome = () => new Float64Array(WEIGHT_COUNT);

/** An empty world with creatures at known positions. By default they have all-zero brains and stand still. */
export function makeWorld({ positions = [[10, 10]], genomes, config = {}, seed = 1 } = {}) {
  const world = new World({
    genomes: genomes ?? positions.map(zeroGenome),
    config: { ...DEFAULT_CONFIG, initialClusters: 0, foodInterval: 1e9, ...config },
    rng: createRng(seed),
  });
  positions.forEach(([x, y], i) => Object.assign(world.creatures[i], { x, y, prevX: x, prevY: y }));
  return world;
}

/**
 * Hand-built brain that walks straight at the food it senses:
 * hidden neuron 0 reads the x direction, neuron 1 the y direction, and each drives its own output.
 */
export function seekerGenome() {
  const genome = zeroGenome();
  genome[0 * 5 + 0] = 3; // input 0 (x direction) -> hidden 0
  genome[1 * 5 + 1] = 3; // input 1 (y direction) -> hidden 1
  genome[40 + 0 * 8 + 0] = 3; // hidden 0 -> output 0
  genome[40 + 1 * 8 + 1] = 3; // hidden 1 -> output 1
  return genome;
}
