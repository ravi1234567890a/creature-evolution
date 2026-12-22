// Named brain slots in localStorage. The storage object is passed in so this
// can be tested in Node with a stand-in.

import { deserializeBrain } from './nn.js';

export const STORAGE_KEY = 'creature-evolution.brains';

export class BrainStore {
  /** @param {{getItem(key: string): string | null, setItem(key: string, value: string): void}} storage */
  constructor(storage) {
    this.storage = storage;
  }

  /** All readable slots. Damaged entries are skipped rather than breaking the page. */
  list() {
    let entries;
    try {
      entries = JSON.parse(this.storage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      return [];
    }
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry) => {
      try {
        return [deserializeBrain(entry)];
      } catch {
        return [];
      }
    });
  }

  get(name) {
    return this.list().find((brain) => brain.name === name) ?? null;
  }

  /** Save under brain.name, replacing any slot with that name. */
  save(brain) {
    const others = this.list().filter((existing) => existing.name !== brain.name);
    this.storage.setItem(STORAGE_KEY, JSON.stringify([...others, brain]));
  }

  remove(name) {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.list().filter((brain) => brain.name !== name)));
  }

  /** `name`, or `name (2)`, `name (3)`... if that slot is taken. */
  freeName(name) {
    const taken = new Set(this.list().map((brain) => brain.name));
    if (!taken.has(name)) return name;
    let n = 2;
    // Shorten the base so the suffix survives the name length limit.
    while (taken.has(`${name.slice(0, 34)} (${n})`)) n++;
    return `${name.slice(0, 34)} (${n})`;
  }
}
