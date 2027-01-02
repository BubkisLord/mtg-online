// Seeds the engine's random source for this test file. Each file has a seed of its own that stays the same from run to
// run, so a test passes or fails by the code alone, never by the shuffle. SEED=random draws new ones: the nightly check
// does (.github/workflows/nightly.yml), to find the tests and rules that only work with a lucky shuffle.
// A failing file prints its seed; rerun with e.g.  SEED=12345 node --test test/rules.test.js
import path from 'node:path';
import { afterEach, after } from 'node:test';
import { seedRandom, rand } from '../server/game/util.js';

const ofFile = () => [...path.basename(process.argv[1] || '')].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261) >>> 1; // FNV-1a of the file's name
const asked = process.env.SEED;
if (asked && asked !== 'random' && !Number.isInteger(Number(asked))) throw new Error(`SEED is a whole number or "random", not "${asked}"`);
export const SEED = asked === 'random' ? Math.floor(Math.random() * 2 ** 31) : asked ? Number(asked) : ofFile();
seedRandom(SEED);

let failed = false;
afterEach((t) => { if (!t.passed) failed = true; });
after(() => { if (failed) console.log(`# reproduce with: SEED=${SEED} node --test ${process.argv[1]?.replace(process.cwd() + '/', '') ?? ''}`); });
export { rand };
