// Connects the page's controls to the simulation, and runs the animation loop.

import { DEFAULT_CONFIG } from './world.js';
import { ChampionRun, Simulation } from './simulation.js';
import { deserializeBrain, serializeBrain } from './nn.js';
import { parseSeed } from './rng.js';
import { WorldRenderer } from './render.js';
import { LineChart } from './charts.js';
import { BrainStore } from './storage.js';

const $ = (id) => document.getElementById(id);

// Slider positions map to these values, so each notch is a useful change.
const SPEEDS = [1, 2, 5, 10, 20, 30, 60, 120, 300, 600, 1200, Infinity]; // ticks per second
const FOOD_INTERVALS = [40, 30, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1]; // ticks between clusters

const FRAME_BUDGET_MS = 12; // simulate for at most this long per frame, so the page stays responsive
const SMOOTH_UP_TO = 30; // ticks per second; above this, sliding between cells is not visible
const TABLE_ROWS = 100;
const MAX_IMPORT_BYTES = 100_000;

export class App {
  constructor() {
    this.config = { ...DEFAULT_CONFIG };
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.playing = false;
    this.speed = 20;
    this.pendingTicks = 0; // fraction of a tick carried over between frames
    this.lastFrame = 0;
    this.focus = null; // creature under the pointer
    this.champion = null; // ChampionRun while the demo is on; evolution waits meanwhile
    this.shownHistory = null;
    this.shownLength = -1;

    this.renderer = new WorldRenderer($('world'));
    // Best and average fitness get separate charts: best is often ten times larger,
    // which would flatten the average on a shared axis.
    this.charts = [
      new LineChart($('best-chart'), {
        key: 'best', label: 'best fitness', color: '#338ced', format: (value) => value.toFixed(1),
      }),
      new LineChart($('average-chart'), {
        key: 'average', label: 'average fitness', color: '#e76624', format: (value) => value.toFixed(1),
      }),
      new LineChart($('weight-chart'), {
        key: 'weightMagnitude', label: 'average |weight|', color: '#00a888', format: (value) => value.toFixed(3),
      }),
    ];
    this.store = new BrainStore({
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    });
  }

  start() {
    this.bindTransport();
    this.bindSettings();
    this.bindBrains();
    this.bindHover();
    this.refreshSlots();
    this.reset();
    this.setPlaying(!this.reducedMotion);
    requestAnimationFrame((time) => this.frame(time));
  }

  /** Whatever is on screen: the champion demo or the evolving population. */
  get run() {
    return this.champion ?? this.simulation;
  }

  // --- Animation loop ---

  frame(time) {
    // Capped so that returning to a background tab does not trigger a burst.
    const elapsed = Math.min(0.1, (time - this.lastFrame) / 1000);
    this.lastFrame = time;
    if (this.playing) this.advance(elapsed);
    this.draw();
    requestAnimationFrame((next) => this.frame(next));
  }

  advance(elapsed) {
    this.pendingTicks += elapsed * this.speed;
    const deadline = performance.now() + FRAME_BUDGET_MS;
    while (this.pendingTicks >= 1) {
      this.run.step();
      this.pendingTicks -= 1;
      if (performance.now() > deadline) {
        this.pendingTicks = 0; // cannot keep up: drop the backlog instead of falling behind
        break;
      }
    }
    if (!Number.isFinite(this.pendingTicks)) this.pendingTicks = 0;
  }

  draw() {
    const { world } = this.run;
    // A creature from a finished generation is no longer in the current world.
    if (this.focus && (!this.focus.alive || !world.creatures.includes(this.focus))) this.focus = null;
    // The champion is the only creature in its world, so it is always highlighted.
    if (this.champion) this.focus = world.creatures[0];
    const smooth = this.playing && this.speed <= SMOOTH_UP_TO && !this.reducedMotion;
    this.renderer.draw(world, {
      progress: smooth ? this.pendingTicks : 1,
      focus: this.focus,
      showSensing: $('show-sensing').checked,
    });
    this.updateReadouts(world);
    this.updateHistory();
  }

  // --- Readouts ---

  updateReadouts(world) {
    const { champion, simulation } = this;
    if (champion) {
      const { results } = champion;
      const mean = results.reduce((sum, n) => sum + n, 0) / results.length;
      $('stat-round-label').textContent = 'Trial';
      $('stat-round').textContent = results.length + 1;
      $('stat-alive-label').textContent = 'Energy';
      $('stat-alive').textContent = Math.round(world.creatures[0].energy);
      $('stat-best-label').textContent = 'Eaten (mean of past trials)';
      $('stat-best').textContent =
        `${world.creatures[0].foodEaten} (${results.length ? mean.toFixed(1) : 'none yet'})`;
    } else {
      $('stat-round-label').textContent = 'Generation';
      $('stat-round').textContent = simulation.generation;
      $('stat-alive-label').textContent = 'Alive';
      $('stat-alive').textContent = `${world.aliveCount()} / ${world.creatures.length}`;
      $('stat-best-label').textContent = 'Best fitness this run';
      $('stat-best').textContent = simulation.record ? simulation.record.fitness.toFixed(1) : 'none yet';
    }
    $('stat-tick').textContent = `${world.tickCount} / ${this.config.generationTicks}`;
    $('stat-seed').textContent = simulation.seed;
    $('focus-info').textContent = this.focus
      ? `Creature ${this.focus.id + 1}: energy ${Math.round(this.focus.energy)}, eaten ${this.focus.foodEaten}` +
        `${this.focus.elite ? ', elite' : ''}`
      : 'Point at a creature to follow it.';
  }

  /** Redraw charts and the table only when a generation has been added. */
  updateHistory() {
    const { history } = this.simulation;
    if (history === this.shownHistory && history.length === this.shownLength) return;
    this.shownHistory = history;
    this.shownLength = history.length;
    for (const chart of this.charts) chart.update(history);
    if ($('data-table').open) this.renderTable();
  }

  renderTable() {
    const rows = this.simulation.history.slice(-TABLE_ROWS).reverse().map((entry) => {
      const row = document.createElement('tr');
      const values = [
        entry.generation,
        entry.best.toFixed(2),
        entry.average.toFixed(2),
        entry.weightMagnitude.toFixed(3),
      ];
      for (const value of values) row.insertCell().textContent = value;
      return row;
    });
    $('table-body').replaceChildren(...rows);
  }

  say(message, isError = false) {
    $('brain-status').textContent = message;
    $('brain-status').classList.toggle('error', isError);
  }

  // --- Play, pause, step, reset ---

  bindTransport() {
    $('play').addEventListener('click', () => this.setPlaying(true));
    $('pause').addEventListener('click', () => this.setPlaying(false));
    $('step').addEventListener('click', () => {
      this.setPlaying(false);
      this.run.step();
    });
    $('reset').addEventListener('click', () => {
      if (this.champion) this.startChampion(this.champion.brain);
      else this.reset();
    });

    const speed = $('speed');
    speed.max = SPEEDS.length - 1;
    speed.value = SPEEDS.indexOf(this.speed);
    const apply = () => {
      this.speed = SPEEDS[speed.value];
      const label = this.speed === Infinity ? 'as fast as possible' : `${this.speed} ticks/s`;
      $('speed-value').textContent = label;
      speed.setAttribute('aria-valuetext', label);
    };
    speed.addEventListener('input', apply);
    apply();
  }

  setPlaying(playing) {
    this.playing = playing;
    this.pendingTicks = 0;
    $('play').setAttribute('aria-pressed', playing);
    $('pause').setAttribute('aria-pressed', !playing);
  }

  /** Start evolution over from the seed in the box. */
  reset() {
    this.focus = null;
    this.pendingTicks = 0;
    this.simulation = new Simulation(this.config, parseSeed($('seed').value));
  }

  // --- Settings ---

  bindSettings() {
    const { config } = this;
    const bind = (id, { value, apply, label }) => {
      const input = $(id);
      input.value = value;
      const update = () => {
        apply(Number(input.value));
        const text = label();
        $(`${id}-value`).textContent = text;
        input.setAttribute('aria-valuetext', text);
      };
      input.addEventListener('input', update);
      update();
    };

    bind('population', {
      value: config.populationSize,
      apply: (value) => { config.populationSize = value; },
      label: () => String(config.populationSize),
    });
    bind('mutation-rate', {
      value: config.mutationRate * 100,
      apply: (value) => { config.mutationRate = value / 100; },
      label: () => `${Math.round(config.mutationRate * 100)}% of weights`,
    });
    bind('mutation-strength', {
      value: config.mutationStrength,
      apply: (value) => { config.mutationStrength = value; },
      label: () => config.mutationStrength.toFixed(2),
    });
    $('food-rate').max = FOOD_INTERVALS.length - 1;
    bind('food-rate', {
      value: FOOD_INTERVALS.indexOf(config.foodInterval),
      apply: (value) => { config.foodInterval = FOOD_INTERVALS[value]; },
      label: () => (config.foodInterval === 1 ? 'a cluster every tick' : `a cluster every ${config.foodInterval} ticks`),
    });

    $('random-seed').addEventListener('click', () => {
      $('seed').value = Math.floor(Math.random() * 1_000_000);
    });
    $('data-table').addEventListener('toggle', () => this.renderTable());
  }

  // --- Saved brains and the champion demo ---

  bindBrains() {
    $('save-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.saveBest();
    });
    $('load').addEventListener('click', () => this.withSelected((brain) => this.startChampion(brain)));
    $('export').addEventListener('click', () => this.withSelected((brain) => this.exportBrain(brain)));
    $('delete').addEventListener('click', () => this.withSelected((brain) => {
      if (!window.confirm(`Delete the saved brain "${brain.name}"?`)) return;
      this.tryStorage(() => {
        this.store.remove(brain.name);
        this.say(`Deleted "${brain.name}".`);
      });
      this.refreshSlots();
    }));
    $('import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', (event) => {
      const [file] = event.target.files;
      event.target.value = ''; // so choosing the same file again still fires
      if (file) this.importBrain(file);
    });
    $('exit-champion').addEventListener('click', () => {
      this.champion = null;
      this.focus = null;
      this.showMode();
    });
  }

  withSelected(action) {
    const brain = this.store.get($('slots').value);
    if (brain) action(brain);
    else this.refreshSlots(); // the slot was removed in another tab
  }

  /** Browsers can refuse localStorage (full, or blocked by privacy settings). */
  tryStorage(action) {
    try {
      action();
    } catch (error) {
      this.say(`The browser refused to store this: ${error.message}`, true);
    }
  }

  refreshSlots(selected) {
    let brains = [];
    this.tryStorage(() => { brains = this.store.list(); });
    const options = brains.map((brain) => {
      const detail = brain.fitness === null ? '' : ` (fitness ${brain.fitness.toFixed(1)})`;
      return new Option(brain.name + detail, brain.name, false, brain.name === selected);
    });
    $('slots').replaceChildren(...(options.length ? options : [new Option('No saved brains yet', '')]));
    for (const id of ['slots', 'load', 'export', 'delete']) $(id).disabled = brains.length === 0;
  }

  saveBest() {
    const best = this.simulation.bestBrain();
    if (!best) {
      this.say('Nothing has eaten yet, so there is no best brain to save.', true);
      return;
    }
    const brain = serializeBrain(best.weights, {
      name: $('brain-name').value.trim() || `Gen ${best.generation}, seed ${this.simulation.seed}`,
      fitness: best.fitness,
      generation: best.generation,
      seed: this.simulation.seed,
    });
    this.tryStorage(() => {
      if (this.store.get(brain.name) && !window.confirm(`Replace the saved brain "${brain.name}"?`)) return;
      this.store.save(brain);
      this.refreshSlots(brain.name);
      $('brain-name').value = '';
      this.say(`Saved "${brain.name}" (fitness ${brain.fitness.toFixed(1)}, generation ${brain.generation}).`);
    });
  }

  exportBrain(brain) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(brain, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${brain.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'brain'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.say(`Exported "${brain.name}".`);
  }

  async importBrain(file) {
    let brain;
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('The file is too large to be a brain.');
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('The file is not valid JSON.');
      }
      brain = deserializeBrain(data);
    } catch (error) {
      this.say(`Import failed. ${error.message}`, true);
      return;
    }
    this.tryStorage(() => {
      brain.name = this.store.freeName(brain.name);
      this.store.save(brain);
      this.refreshSlots(brain.name);
      this.say(`Imported "${brain.name}".`);
    });
  }

  startChampion(brain) {
    this.champion = new ChampionRun(brain, this.config, this.simulation.seed);
    this.setPlaying(true);
    this.showMode();
    // The button is below the world on most screens.
    document.querySelector('.stage').scrollIntoView({ behavior: this.reducedMotion ? 'auto' : 'smooth' });
  }

  showMode() {
    this.pendingTicks = 0;
    $('champion-bar').hidden = !this.champion;
    $('champion-name').textContent = this.champion?.brain.name ?? '';
    $('reset').textContent = this.champion ? 'Restart demo' : 'Reset';
  }

  // --- Following a creature with the pointer ---

  bindHover() {
    const canvas = $('world');
    const pick = (event) => {
      this.focus = this.renderer.creatureAt(this.run.world, event.offsetX, event.offsetY);
    };
    canvas.addEventListener('pointermove', pick);
    canvas.addEventListener('pointerdown', pick);
    canvas.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') this.focus = null; // a tapped creature stays selected
    });
  }
}
