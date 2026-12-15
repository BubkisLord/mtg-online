// Smoke test: bots play whole Commander games with real precon decks (data/decks/precon-*), so every
// scripted and drafted card in them gets exercised. Every intent must be accepted and every game end.
//   node scripts/precon-games.mjs [games=6] [seed=1] [deck-file prefix=precon-]
//   (e.g. `node scripts/precon-games.mjs 16 1 library-commander-` plays the built Commander decks)
import fs from 'node:fs';
import path from 'node:path';
import { CardDB } from '../server/scryfall/cards.js';
import { Game } from '../server/game/engine.js';
import { playGame } from '../test/driver.js';
import { seedRandom } from '../server/game/util.js';

const DATA = process.env.MTG_DATA || 'data';
const games = Number(process.argv[2] || 6);
let state = Number(process.argv[3] || 1);
const rng = () => { const t0 = (state += 0x6d2b79f5) >>> 0; let t = t0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
seedRandom(Number(process.argv[3] || 1)); // seeded shuffles too
const db = CardDB.load(DATA);
const dir = path.join(DATA, 'decks');
const prefix = process.argv[4] || 'precon-';
const decks = fs.readdirSync(dir).filter((f) => f.startsWith(prefix)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((d) => d.format === 'commander' && d.commander);
const errs = [];
let ok = 0;
for (let i = 0; i < games; i++) {
  const g = new Game('SMOKE', { db });
  g.setOption('mode', 'commander');
  const byPid = {};
  const picked = [0, 1].map(() => decks[Math.floor(rng() * decks.length)]);
  picked.forEach((d, j) => {
    const p = g.addPlayer(`Bot${j}`, { account: `b${j}` });
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  });
  try {
    g.start(byPid);
    const r = playGame(g, { rng, maxActions: 30000 });
    ok++;
    console.log(`${picked.map((d) => d.name).join(' vs ')}: ${r.actions} actions, turn ${g.turn?.number}`);
  } catch (e) {
    errs.push(`${picked.map((d) => d.name).join(' vs ')}: ${e.message}`);
    console.log('ERROR', errs.at(-1));
  }
}
console.log({ ok, errs: errs.length });
process.exit(errs.length ? 1 : 0);
