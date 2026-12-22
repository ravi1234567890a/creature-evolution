// The grid world: walls, food, creatures and the rules of one tick.
// No DOM access, so it runs the same in the browser and in Node.

import { NeuralNet } from './nn.js';
import { genomeHue } from './genetics.js';
import { gaussian, randomInt } from './rng.js';

export const EMPTY = 0;
export const WALL = 1;
export const FOOD = 2;

export const DEFAULT_CONFIG = Object.freeze({
  // World
  width: 60,
  height: 40,
  generationTicks: 400,
  // Food
  foodInterval: 5, // ticks between clusters: lower means more food
  clusterSize: 8, // pieces attempted per cluster
  clusterSpread: 1.5, // standard deviation of a cluster, in cells
  initialClusters: 12,
  // Creatures
  maxEnergy: 100,
  startEnergy: 100,
  energyDrain: 1, // per tick
  foodEnergy: 25, // per piece eaten
  sensingRadius: 10, // cells
  moveThreshold: 0.33, // an output must exceed this (in absolute value) to move on that axis
  survivalBonus: 0.5, // fitness for surviving a whole generation; one food is worth 1
  // Evolution
  populationSize: 60,
  eliteCount: 2,
  tournamentSize: 3,
  mutationRate: 0.1,
  mutationStrength: 0.4,
});

/** Every cell offset inside a circle, nearest first, so a search can stop at the first hit. */
function offsetsByDistance(radius) {
  const offsets = [];
  const reach = Math.floor(radius);
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const distance = Math.hypot(dx, dy);
      if (distance > 0 && distance <= radius) offsets.push({ dx, dy, distance });
    }
  }
  return offsets.sort((a, b) => a.distance - b.distance);
}

export class World {
  /**
   * @param {object} options
   * @param {Float64Array[]} options.genomes one creature is created per genome
   * @param {typeof DEFAULT_CONFIG} options.config read live, so the food rate can change mid-run
   * @param {() => number} options.rng
   * @param {number} [options.eliteCount] how many leading genomes to flag as elites
   */
  constructor({ genomes, config, rng, eliteCount = 0 }) {
    this.config = config;
    this.rng = rng;
    this.width = config.width;
    this.height = config.height;
    this.tickCount = 0;
    this.foodCount = 0;
    this.creatures = [];
    this.sensorOffsets = offsetsByDistance(config.sensingRadius);

    this.cells = new Uint8Array(this.width * this.height);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const border = x === 0 || y === 0 || x === this.width - 1 || y === this.height - 1;
        if (border) this.cells[this.index(x, y)] = WALL;
      }
    }

    for (let i = 0; i < config.initialClusters; i++) this.spawnCluster();
    this.creatures = genomes.map((genome, i) => this.createCreature(genome, i, i < eliteCount));
  }

  index(x, y) {
    return y * this.width + x;
  }

  cellAt(x, y) {
    const inside = x >= 0 && y >= 0 && x < this.width && y < this.height;
    return inside ? this.cells[this.index(x, y)] : WALL;
  }

  createCreature(genome, id, elite) {
    // Look for a cell without food; give up after a while if food is everywhere.
    let x;
    let y;
    let attempts = 0;
    do {
      x = 1 + randomInt(this.rng, this.width - 2);
      y = 1 + randomInt(this.rng, this.height - 2);
    } while (this.cellAt(x, y) !== EMPTY && ++attempts < 100);
    return {
      id,
      elite,
      brain: new NeuralNet(genome),
      hue: genomeHue(genome),
      x,
      y,
      prevX: x, // position one tick ago, for smooth drawing
      prevY: y,
      energy: this.config.startEnergy,
      alive: true,
      foodEaten: 0,
      ticksAlive: 0,
    };
  }

  placeFood(x, y) {
    if (this.cellAt(x, y) !== EMPTY) return false;
    this.cells[this.index(x, y)] = FOOD;
    this.foodCount++;
    return true;
  }

  /** Scatter food around a random centre. Pieces landing on walls, food or creatures are lost. */
  spawnCluster() {
    const { clusterSize, clusterSpread } = this.config;
    const centreX = 1 + randomInt(this.rng, this.width - 2);
    const centreY = 1 + randomInt(this.rng, this.height - 2);
    const occupied = new Set(this.creatures.filter((c) => c.alive).map((c) => this.index(c.x, c.y)));
    for (let i = 0; i < clusterSize; i++) {
      const x = Math.round(centreX + gaussian(this.rng) * clusterSpread);
      const y = Math.round(centreY + gaussian(this.rng) * clusterSpread);
      if (!occupied.has(this.index(x, y))) this.placeFood(x, y);
    }
  }

  /** Nearest food within the sensing radius, or null. */
  nearestFood(x, y) {
    for (const { dx, dy, distance } of this.sensorOffsets) {
      if (this.cellAt(x + dx, y + dy) === FOOD) return { x: x + dx, y: y + dy, dx, dy, distance };
    }
    return null;
  }

  /**
   * Network inputs: unit direction to the nearest food (x, y), its distance as
   * a fraction of the sensing radius, energy as a fraction, and a constant bias.
   * With no food in range the direction is (0, 0) and the distance is 1.
   */
  sense(creature) {
    const food = this.nearestFood(creature.x, creature.y);
    const energy = creature.energy / this.config.maxEnergy;
    if (!food) return [0, 0, 1, energy, 1];
    return [
      food.dx / food.distance,
      food.dy / food.distance,
      food.distance / this.config.sensingRadius,
      energy,
      1,
    ];
  }

  /** Turn the two network outputs into a step of -1, 0 or 1 cells on each axis. */
  decideMove(creature) {
    const threshold = this.config.moveThreshold;
    return creature.brain
      .forward(this.sense(creature))
      .map((value) => (Math.abs(value) > threshold ? Math.sign(value) : 0));
  }

  /** Move by one cell. A diagonal step into a wall slides along it. */
  move(creature, dx, dy) {
    creature.prevX = creature.x;
    creature.prevY = creature.y;
    for (const [stepX, stepY] of [[dx, dy], [dx, 0], [0, dy]]) {
      if (this.cellAt(creature.x + stepX, creature.y + stepY) !== WALL) {
        creature.x += stepX;
        creature.y += stepY;
        return;
      }
    }
  }

  /** Feed creatures standing on food. If several share a cell, one is picked at random. */
  feed(living) {
    const claims = new Map();
    for (const creature of living) {
      const cell = this.index(creature.x, creature.y);
      if (this.cells[cell] !== FOOD) continue;
      if (!claims.has(cell)) claims.set(cell, []);
      claims.get(cell).push(creature);
    }
    for (const [cell, claimants] of claims) {
      const winner = claimants[claimants.length === 1 ? 0 : randomInt(this.rng, claimants.length)];
      winner.foodEaten++;
      winner.energy = Math.min(this.config.maxEnergy, winner.energy + this.config.foodEnergy);
      this.cells[cell] = EMPTY;
      this.foodCount--;
    }
  }

  /** Advance the world by one tick. Does nothing once the generation is over. */
  tick() {
    if (this.isOver()) return;
    const living = this.creatures.filter((creature) => creature.alive);

    // Everyone decides from the same state before anyone moves, so list order gives no advantage.
    const moves = living.map((creature) => this.decideMove(creature));
    living.forEach((creature, i) => this.move(creature, ...moves[i]));
    this.feed(living);

    for (const creature of living) {
      creature.ticksAlive++;
      creature.energy -= this.config.energyDrain;
      if (creature.energy <= 0) {
        creature.energy = 0;
        creature.alive = false;
      }
    }

    this.tickCount++;
    if (this.tickCount % this.config.foodInterval === 0) this.spawnCluster();
  }

  aliveCount() {
    return this.creatures.reduce((count, creature) => count + (creature.alive ? 1 : 0), 0);
  }

  isOver() {
    return this.tickCount >= this.config.generationTicks || this.aliveCount() === 0;
  }

  /** Food eaten, plus a small bonus proportional to time survived. */
  fitness(creature) {
    const { survivalBonus, generationTicks } = this.config;
    return creature.foodEaten + (survivalBonus * creature.ticksAlive) / generationTicks;
  }
}
