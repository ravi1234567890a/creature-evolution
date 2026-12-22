# Creature Evolution

A grid world where creatures with small neural networks evolve to find food. It runs entirely in the browser: plain HTML, CSS and JavaScript modules, with no frameworks, dependencies or build step.

You can watch evolution at one tick per second or thousands, change the settings while it runs, save the best brain, and load it later to watch it forage alone.

## Run locally

Browsers do not load JavaScript modules from `file://`, so serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

To run the tests you need Node 22 or newer. There is nothing to install.

```bash
npm test
```

## Deploy to GitHub Pages

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. This is needed once.
2. Push to `main`. `.github/workflows/pages.yml` runs the tests and publishes the site.

If a deployment ran before step 1, it will have failed. Start it again from the **Actions** tab. The address is shown on the finished run, normally `https://<user>.github.io/<repository>/`.

`.github/workflows/test.yml` runs the tests on every push and pull request.

## Using it

- **Play, Pause, Step, Speed**: Step advances one tick. The top speed runs as many ticks as fit in each frame.
- **Reset** starts over from the seed in the box.
- **Point at a creature** (or tap it) to follow it. This shows its sensing radius, a line to the food it senses, its energy, and what it has eaten.
- **Save best brain** stores the fittest brain seen since the last Reset in a named slot in this browser's `localStorage`.
- **Load brain** starts the champion demo: the brain forages alone in repeated trials while evolution waits. **Back to evolution** continues where you left off.
- **Export and Import JSON** move brains between browsers. Imported files are checked, and never replace an existing slot.

## How it works

### The world

The grid is 60×40 cells with walls on the border. On each tick:

1. Every living creature senses and decides, all from the same state.
2. Each moves at most one cell, diagonals included. Walls block movement, and a diagonal step slides along them. Creatures can share a cell.
3. A creature standing on food eats it and gains 25 energy, up to 100. If several share the cell, one is picked at random.
4. Everyone loses 1 energy, and dies at 0.
5. Every few ticks, a new cluster of food appears at a random place.

A generation ends after 400 ticks, or sooner if everyone dies.

### The neural network

Each brain is a feedforward network with 5 inputs, 8 hidden neurons and 2 outputs, using tanh throughout. That makes 5×8 + 8×2 = 56 weights.

| Input | Meaning | Range |
|---|---|---|
| 1, 2 | Direction to the nearest food within the sensing radius (unit vector x, y) | −1 to 1 |
| 3 | Distance to that food, as a fraction of the radius | 0 to 1 |
| 4 | Energy, as a fraction of the maximum | 0 to 1 |
| 5 | Bias, always 1 | 1 |

With no food in range, the direction is (0, 0) and the distance is 1.

The outputs form a movement vector. On each axis, a value above 0.33 moves one cell forward, below −0.33 one cell back, and anything between stays put.

There is no training within a lifetime. A creature keeps its weights from birth to death, and only evolution changes them.

### Evolution

**Fitness** is the food eaten plus up to 0.5 for time survived, so survival mostly breaks ties. To build the next generation:

1. **Elitism**: the two fittest brains are copied unchanged. They have a white ring.
2. **Selection**: for each other place, two parents are chosen. Each is the fittest of 3 randomly drawn creatures.
3. **Crossover**: each weight is taken from either parent with equal chance.
4. **Mutation**: each weight has a 10% chance of getting Gaussian noise with a standard deviation of 0.4.

### Colors

A creature's color is a hash of its genome. An ordinary hash would give a child a completely different color after the smallest mutation, so this one projects the weights onto a fixed random plane and uses the angle as the hue. Similar brains get similar colors, and you can see a successful family take over the grid. Unrelated brains can still share a color by coincidence.

### Reading the charts

- **Average fitness** climbs quickly, then levels off. The population shares a limited food supply, so the ceiling is roughly the food available divided by the population size.
- **Best fitness** is noisy, because it depends on where creatures and food happen to appear. It often *falls* in later generations: an early good forager has little competition, while later ones compete with equals.
- **Average weight magnitude** tends to drift upward, since mutation keeps adding noise and nothing penalizes large weights.

### Reproducibility

All randomness comes from one seeded generator. The same seed and settings give the same run in the same browser. Changing a setting mid-run changes what follows. Different browser engines may diverge over time, because JavaScript does not fix the last digits of functions such as `Math.tanh`.

## Tuning parameters

On the page:

| Setting | Default | Effect |
|---|---|---|
| Food spawn rate | every 5 ticks | More food lets more creatures survive but weakens selection. Very little food makes results depend on luck. Applies right away. |
| Population size | 60 | More variety, but more competition for the same food. Raise the food rate with it. Applies from the next generation. |
| Mutation rate | 10% | Low values refine and can get stuck. High values explore but damage good brains. Applies from the next generation. |
| Mutation strength | 0.40 | Size of each change. Above about 1, children barely resemble their parents. Applies from the next generation. |
| Seed | 42 | A number or any text. Applies on Reset. |

The rest are in `DEFAULT_CONFIG` in [`src/world.js`](src/world.js):

| Name | Default | Effect |
|---|---|---|
| `width`, `height` | 60, 40 | Grid size. The page assumes a 3:2 shape; if you change it, update `aspect-ratio` in `style.css`. |
| `generationTicks` | 400 | Longer generations judge brains more reliably, but take longer. |
| `clusterSize`, `clusterSpread` | 8, 1.5 | Pieces per cluster, and how far they scatter. |
| `initialClusters` | 12 | Food present when a generation starts. |
| `startEnergy`, `maxEnergy` | 100, 100 | Starting reserve and cap. |
| `energyDrain`, `foodEnergy` | 1, 25 | Together, how often a creature must eat. |
| `sensingRadius` | 10 | Smaller values make exploring matter more. |
| `moveThreshold` | 0.33 | How strong an output must be to cause movement. |
| `survivalBonus` | 0.5 | Keep it below 1 so that eating always matters more. |
| `eliteCount`, `tournamentSize` | 2, 3 | Higher values favor the current best and reduce variety. |

To try: set mutation to 0% and see how far shuffling the starting weights gets, or cut the food rate and watch how many survive.

## Code

| File | Contents |
|---|---|
| `src/nn.js` | Network, forward pass, serialization and validation |
| `src/genetics.js` | Selection, crossover, mutation, genome color |
| `src/world.js` | Grid, food, creatures, tick logic, default settings |
| `src/simulation.js` | Runs generations back to back, and the champion demo |
| `src/rng.js` | Seeded random numbers |
| `src/storage.js` | Named brain slots |
| `src/render.js`, `src/charts.js` | Canvas drawing |
| `src/ui.js`, `src/main.js` | Controls, animation loop, entry point |
| `tests/` | Unit tests, using Node's built-in runner |

Only `render.js`, `charts.js`, `ui.js` and `main.js` touch the page. Everything else runs in Node.

All graphics are vector shapes drawn with canvas primitives. No image assets are used.
