// A small fixed-shape feedforward network: 5 inputs -> 8 hidden -> 2 outputs.
//
// All weights live in one flat array, so genetic operators can treat a brain
// as a plain list of numbers. Layout:
//   [ input->hidden, one row of INPUTS per hidden neuron | hidden->output, one row of HIDDEN per output ]
//
// There are no separate bias weights: the fifth input is a constant 1, and its
// weights play that role for the hidden layer.

export const INPUTS = 5;
export const HIDDEN = 8;
export const OUTPUTS = 2;
export const WEIGHT_COUNT = INPUTS * HIDDEN + HIDDEN * OUTPUTS; // 56

export const BRAIN_FORMAT = 'creature-evolution-brain';
export const BRAIN_VERSION = 1;
const MAX_NAME_LENGTH = 40;

export class NeuralNet {
  /** @param {ArrayLike<number>} weights */
  constructor(weights) {
    if (weights.length !== WEIGHT_COUNT) {
      throw new Error(`Expected ${WEIGHT_COUNT} weights, got ${weights.length}`);
    }
    this.weights = Float64Array.from(weights);
    this.hidden = new Float64Array(HIDDEN); // reused to avoid allocating every tick
  }

  /** Random brain with weights uniform in [-1, 1). */
  static random(rng) {
    return new NeuralNet(Float64Array.from({ length: WEIGHT_COUNT }, () => rng() * 2 - 1));
  }

  /**
   * Forward pass. Each neuron outputs tanh(sum of weight * input), so every
   * value stays in (-1, 1).
   * @param {ArrayLike<number>} inputs
   * @returns {[number, number]}
   */
  forward(inputs) {
    const { weights, hidden } = this;
    let w = 0;
    for (let h = 0; h < HIDDEN; h++) {
      let sum = 0;
      for (let i = 0; i < INPUTS; i++) sum += weights[w++] * inputs[i];
      hidden[h] = Math.tanh(sum);
    }
    const outputs = [0, 0];
    for (let o = 0; o < OUTPUTS; o++) {
      let sum = 0;
      for (let h = 0; h < HIDDEN; h++) sum += weights[w++] * hidden[h];
      outputs[o] = Math.tanh(sum);
    }
    return outputs;
  }
}

const finiteOrNull = (value) => (Number.isFinite(value) ? value : null);

/**
 * Turn a brain into a plain JSON-safe record.
 * @param {ArrayLike<number>} weights
 * @param {{name?: string, fitness?: number, generation?: number, seed?: number}} [info]
 */
export function serializeBrain(weights, info = {}) {
  return {
    format: BRAIN_FORMAT,
    version: BRAIN_VERSION,
    layers: [INPUTS, HIDDEN, OUTPUTS],
    activation: 'tanh',
    name: String(info.name ?? '').trim().slice(0, MAX_NAME_LENGTH) || 'Unnamed brain',
    fitness: finiteOrNull(info.fitness),
    generation: finiteOrNull(info.generation),
    seed: finiteOrNull(info.seed),
    weights: Array.from(weights),
  };
}

/**
 * Check an untrusted record (an imported file, or localStorage) and return a
 * clean copy. Throws an Error with a readable message if it is not usable.
 */
export function deserializeBrain(data) {
  if (data === null || typeof data !== 'object' || data.format !== BRAIN_FORMAT) {
    throw new Error('This is not a creature-evolution brain file.');
  }
  if (data.version !== BRAIN_VERSION) {
    throw new Error(`Brain file version ${data.version} is not supported.`);
  }
  if (String(data.layers) !== String([INPUTS, HIDDEN, OUTPUTS]) || data.activation !== 'tanh') {
    throw new Error(`This brain has a different network shape. Expected ${INPUTS}-${HIDDEN}-${OUTPUTS} with tanh.`);
  }
  if (!Array.isArray(data.weights) || data.weights.length !== WEIGHT_COUNT || !data.weights.every(Number.isFinite)) {
    throw new Error(`The brain file must contain ${WEIGHT_COUNT} finite weights.`);
  }
  return serializeBrain(data.weights, data);
}
