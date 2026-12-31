import crypto from 'node:crypto';

// One shared random source for the game engine and bots. It is Math.random unless seeded,
// so tests (and simulations) can replay a run exactly with seedRandom(seed).
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => { const [v, next] = mulberry(a); a = next; return v; };
}
// One mulberry32 step as a pure function: a game keeps its state as a plain number, so a saved game
// resumes its random sequence exactly instead of replaying it from the seed.
export function mulberry(state) {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}
let source = Math.random;
let seeded = false;
let uses = 0; // how often anything random was asked for (undo.js: a second try at a roll isn't a takeback)
export const randomUses = () => uses;
export const countRandom = () => { uses += 1; };
// Everything unpredictable goes through draw(): reports.js taps it to record a step's values, and to play them back.
let tap = null;
export const draw = (fn) => (tap ? tap(fn) : fn());
export function tapRandom(fn) { const was = tap; tap = fn; return () => { tap = was; }; }
export const rand = () => { uses += 1; return draw(source); };
export function seedRandom(seed) { seeded = seed != null; source = seeded ? makeRng(seed) : Math.random; }
// A new game's seed: replayable under seedRandom (tests), otherwise from the OS's secure random source,
// since anyone who could guess it would know every library's order.
export const isSeeded = () => seeded;
export const randomSeed = () => (seeded ? Math.floor(rand() * 2 ** 31) : crypto.randomInt(2 ** 31));

let counter = 0;
export function uid(prefix = 'c') {
  counter += 1;
  return `${prefix}${counter.toString(36)}${rand().toString(36).slice(2, 6)}`;
}

// The attackers a creature blocks: the first, then any more (Brave the Sands: o.blockingToo, which counts only while o.blocking does).
export const blocksOf = (o) => (o?.blocking ? [o.blocking, ...(o.blockingToo || [])] : []);
export function stopBlocking(o, attacker) { const left = blocksOf(o).filter((u) => u !== attacker); o.blocking = left[0] ?? null; o.blockingToo = left.slice(1); }

export function shuffle(arr, rng = rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function randomCode(len = 4) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}
