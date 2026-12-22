import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, FOOD, WALL, World } from '../src/world.js';
import { NeuralNet } from '../src/nn.js';
import { createRng } from '../src/rng.js';
import { makeWorld, seekerGenome } from './helpers.js';

const countFood = (world) => world.cells.filter((cell) => cell === FOOD).length;

test('the border is wall and the inside is not', () => {
  const world = makeWorld();
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 60; x++) {
      const border = x === 0 || y === 0 || x === 59 || y === 39;
      assert.equal(world.cellAt(x, y) === WALL, border);
    }
  }
  assert.equal(world.cellAt(-1, 5), WALL);
  assert.equal(world.cellAt(60, 5), WALL);
});

test('sensors report direction, distance, energy and bias', () => {
  const world = makeWorld();
  world.creatures[0].energy = 50;
  world.placeFood(13, 14); // 3 right, 4 down: distance 5
  world.placeFood(10, 18); // further away, ignored
  const expected = [0.6, 0.8, 0.5, 0.5, 1];
  world.sense(world.creatures[0]).forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-12));
});

test('food outside the sensing radius is not seen', () => {
  const world = makeWorld();
  world.placeFood(21, 10); // distance 11, radius 10
  assert.deepEqual(world.sense(world.creatures[0]), [0, 0, 1, 1, 1]);
  world.placeFood(20, 10); // exactly on the radius
  assert.deepEqual(world.sense(world.creatures[0]), [1, 0, 1, 1, 1]);
});

test('energy drains every tick and the creature dies at zero', () => {
  const world = makeWorld({ config: { startEnergy: 3 } });
  const [creature] = world.creatures;
  world.tick();
  assert.equal(creature.energy, 2);
  world.tick();
  world.tick();
  assert.equal(creature.energy, 0);
  assert.equal(creature.alive, false);
  assert.equal(creature.ticksAlive, 3);
  assert.ok(world.isOver());
  world.tick();
  assert.equal(world.tickCount, 3, 'a finished world no longer advances');
});

test('eating refills a fixed amount, capped at the maximum, and removes the food', () => {
  const world = makeWorld();
  const [creature] = world.creatures;
  creature.energy = 40;
  world.placeFood(10, 10);
  world.tick();
  assert.equal(creature.energy, 40 + 25 - 1);
  assert.equal(creature.foodEaten, 1);
  assert.equal(countFood(world), 0);

  creature.energy = 95;
  world.placeFood(10, 10);
  world.tick();
  assert.equal(creature.energy, 100 - 1);
});

test('one piece of food feeds one creature, with no advantage for list order', () => {
  const wins = [0, 0];
  for (let seed = 0; seed < 200; seed++) {
    const world = makeWorld({ positions: [[10, 10], [10, 10]], seed });
    world.placeFood(10, 10);
    world.tick();
    assert.equal(world.creatures[0].foodEaten + world.creatures[1].foodEaten, 1);
    wins[world.creatures[0].foodEaten ? 0 : 1]++;
  }
  assert.ok(Math.min(...wins) > 70, `wins ${wins}`);
});

test('a food-seeking brain walks to food and eats it', () => {
  const world = makeWorld({ genomes: [seekerGenome()] });
  world.placeFood(15, 7);
  for (let i = 0; i < 5; i++) world.tick();
  assert.equal(world.creatures[0].foodEaten, 1);
});

test('walls stop movement, and diagonal steps slide along them', () => {
  const world = makeWorld({ positions: [[1, 5]] });
  const [creature] = world.creatures;
  world.move(creature, -1, 0);
  assert.deepEqual([creature.x, creature.y], [1, 5]);
  world.move(creature, -1, 1);
  assert.deepEqual([creature.x, creature.y], [1, 6]);
});

test('over a busy run, creatures move at most one cell and the food count stays right', () => {
  const rng = createRng(9);
  const genomes = Array.from({ length: 40 }, () => NeuralNet.random(rng).weights);
  const world = new World({ genomes, config: { ...DEFAULT_CONFIG, foodInterval: 2 }, rng });
  while (!world.isOver()) {
    const before = world.creatures.map(({ x, y }) => [x, y]);
    world.tick();
    world.creatures.forEach((creature, i) => {
      assert.ok(Math.abs(creature.x - before[i][0]) <= 1 && Math.abs(creature.y - before[i][1]) <= 1);
      assert.notEqual(world.cellAt(creature.x, creature.y), WALL);
    });
    assert.equal(world.foodCount, countFood(world));
  }
});

test('food arrives in clusters every foodInterval ticks', () => {
  const world = makeWorld({ config: { foodInterval: 5 } });
  for (let i = 0; i < 4; i++) world.tick();
  assert.equal(world.foodCount, 0);
  world.tick();
  assert.ok(world.foodCount > 0 && world.foodCount <= DEFAULT_CONFIG.clusterSize);
  const cells = [...world.cells.keys()].filter((i) => world.cells[i] === FOOD);
  const xs = cells.map((i) => i % world.width);
  assert.ok(Math.max(...xs) - Math.min(...xs) <= 12, 'pieces should be close together');
});

test('a generation ends after a fixed number of ticks', () => {
  const world = makeWorld({ config: { generationTicks: 10 } });
  for (let i = 0; i < 9; i++) world.tick();
  assert.equal(world.isOver(), false);
  world.tick();
  assert.equal(world.isOver(), true);
});

test('fitness is food eaten plus a survival bonus worth less than one food', () => {
  const world = makeWorld();
  const { generationTicks } = DEFAULT_CONFIG;
  assert.equal(world.fitness({ foodEaten: 3, ticksAlive: generationTicks / 2 }), 3.25);
  assert.ok(world.fitness({ foodEaten: 0, ticksAlive: generationTicks }) < world.fitness({ foodEaten: 1, ticksAlive: 1 }));
});
