// Draws a World onto a 2D canvas using plain shapes.

import { FOOD } from './world.js';

const COLORS = {
  ground: '#1b2224',
  gridLine: '#20292b',
  wall: '#3a4649',
  food: '#ece7d3',
  elite: '#ffffff',
};

/** Match the canvas backing store to its CSS size so lines stay sharp on any screen. */
export function fitCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width, height };
}

export const creatureColor = (creature) => `hsl(${creature.hue.toFixed(0)} 75% 62%)`;

function fillCircle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function strokeCircle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
}

export class WorldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
  }

  /** Living creature nearest to a point in CSS pixels, within about a cell and a half. */
  creatureAt(world, pixelX, pixelY) {
    const cell = this.canvas.clientWidth / world.width;
    let nearest = null;
    let nearestDistance = 1.5;
    for (const creature of world.creatures) {
      if (!creature.alive) continue;
      const distance = Math.hypot(pixelX / cell - 0.5 - creature.x, pixelY / cell - 0.5 - creature.y);
      if (distance < nearestDistance) {
        nearest = creature;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  /**
   * @param {import('./world.js').World} world
   * @param {object} [options]
   * @param {number} [options.progress] 0..1, how far to slide from the previous cell to the current one
   * @param {object | null} [options.focus] creature to highlight
   * @param {boolean} [options.showSensing] draw the sensing radius of the focused creature
   */
  draw(world, { progress = 1, focus = null, showSensing = true } = {}) {
    const { ctx, width, height } = fitCanvas(this.canvas);
    const cell = width / world.width;
    const centre = (gridPosition) => (gridPosition + 0.5) * cell;

    this.drawGround(ctx, world, width, height, cell);

    ctx.fillStyle = COLORS.food;
    const foodSize = cell * 0.36;
    for (let y = 1; y < world.height - 1; y++) {
      for (let x = 1; x < world.width - 1; x++) {
        if (world.cellAt(x, y) !== FOOD) continue;
        ctx.fillRect(centre(x) - foodSize / 2, centre(y) - foodSize / 2, foodSize, foodSize);
      }
    }

    // The dead first, as faint outlines, so the living are drawn on top.
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.3;
    for (const creature of world.creatures) {
      if (creature.alive) continue;
      ctx.strokeStyle = creatureColor(creature);
      strokeCircle(ctx, centre(creature.x), centre(creature.y), cell * 0.25);
    }
    ctx.globalAlpha = 1;

    for (const creature of world.creatures) {
      if (!creature.alive) continue;
      const x = centre(creature.prevX + (creature.x - creature.prevX) * progress);
      const y = centre(creature.prevY + (creature.y - creature.prevY) * progress);
      if (creature === focus) this.drawFocus(ctx, world, creature, x, y, cell, showSensing);
      this.drawCreature(ctx, world, creature, x, y, cell);
    }
  }

  drawGround(ctx, world, width, height, cell) {
    ctx.fillStyle = COLORS.wall;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = COLORS.ground;
    ctx.fillRect(cell, cell, width - 2 * cell, height - 2 * cell);
    ctx.strokeStyle = COLORS.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 2; x < world.width - 1; x++) {
      ctx.moveTo(x * cell, cell);
      ctx.lineTo(x * cell, height - cell);
    }
    for (let y = 2; y < world.height - 1; y++) {
      ctx.moveTo(cell, y * cell);
      ctx.lineTo(width - cell, y * cell);
    }
    ctx.stroke();
  }

  /** A circle that shrinks as energy runs out, with a nose showing the last step's direction. */
  drawCreature(ctx, world, creature, x, y, cell) {
    const radius = cell * (0.3 + 0.25 * (creature.energy / world.config.maxEnergy));
    const color = creatureColor(creature);
    ctx.fillStyle = color;
    fillCircle(ctx, x, y, radius);

    const dx = creature.x - creature.prevX;
    const dy = creature.y - creature.prevY;
    if (dx || dy) {
      const length = Math.hypot(dx, dy);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, cell * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (dx / length) * radius * 1.6, y + (dy / length) * radius * 1.6);
      ctx.stroke();
    }
    if (creature.elite) {
      ctx.strokeStyle = COLORS.elite;
      ctx.lineWidth = 1.5;
      strokeCircle(ctx, x, y, radius + 2);
    }
  }

  drawFocus(ctx, world, creature, x, y, cell, showSensing) {
    const color = creatureColor(creature);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    if (!showSensing) {
      strokeCircle(ctx, x, y, cell);
      return;
    }
    const radius = world.config.sensingRadius * cell;
    ctx.globalAlpha = 0.1;
    fillCircle(ctx, x, y, radius);
    ctx.globalAlpha = 0.8;
    strokeCircle(ctx, x, y, radius);
    const food = world.nearestFood(creature.x, creature.y);
    if (food) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo((food.x + 0.5) * cell, (food.y + 0.5) * cell);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}
