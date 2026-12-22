// `npm run bot-games`: whole games between bots with random decks of fully scripted cards, two and four
// players, Commander included. Every intent must be accepted and every game must end (test/driver.js), so
// it finds refused moves, stalls and crashes that no single card's test covers. Needs no card index: the
// cards are the real ones in test/fixtures. The nightly GitHub check runs it.
//   npm run bot-games -- --games 20 --seed 7 [--only duel|ffa|commander]
//   --game 12   replay just that game of the seed
//   --generated  decks from the deck generator (any style, colours and theme) instead of random ones; each must be legal
//   --all        every automatic card in this computer's card index (data/), not only the fixtures'
//   --match "renown|modular"   half of each deck from the cards whose text says so
import fs from 'node:fs';
import path from 'node:path';
import { Game, MODES } from '../server/game/engine.js';
import { mulberry, seedRandom } from '../server/game/util.js';
import { CardDB } from '../server/scryfall/cards.js';
import { buildIndex } from '../server/scryfall/index.js';
import { scriptStatus } from '../server/cards/status.js';
import { generateDeck } from '../server/decks/generate.js';
import { checkDeck } from '../server/decks/format.js';
import { STYLES, THEMES } from '../public/deck-themes.js';
import { playGame } from '../test/driver.js';
import { DATA_DIR } from '../server/config.js';
import { FIXTURES, deckOf } from '../test/helpers.js';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const GAMES = Number(opt('games', 20)), SEED = Number(opt('seed', 1)), ONE = opt('game', null), ONLY = opt('only', null), GENERATED = process.argv.includes('--generated'), ALL = process.argv.includes('--all'), MATCH = opt('match', null) && new RegExp(opt('match'), 'i');
if (!Number.isInteger(GAMES) || GAMES < 1 || !Number.isInteger(SEED)) { console.error('--games and --seed are whole numbers'); process.exit(2); }

const real = new Map();
for (const f of fs.readdirSync(FIXTURES).filter((x) => x.endsWith('.json')).sort()) {
  const list = JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8'));
  if (Array.isArray(list)) for (const c of list) if (c.oracle_id && !real.has(c.oracle_id)) real.set(c.oracle_id, c);
}
const db = ALL ? CardDB.load(DATA_DIR) : new CardDB(buildIndex([...real.values()]));
const cards = db.real.filter((c) => !c.token && (!ALL || db.named(c.name) === c)).filter((c) => scriptStatus(c) === 'full' && !/\bToken\b/.test(c.type)).sort((a, b) => (a.id < b.id ? -1 : 1));
const spells = cards.filter((c) => !/\bBasic\b/.test(c.type));
const legends = cards.filter((c) => /\bLegendary\b.*\bCreature\b/.test(c.type));
const BASIC = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };
const KINDS = [{ id: 'duel', mode: '1v1', players: 2 }, { id: 'ffa', mode: 'ffa', players: 4 }, { id: 'commander', mode: 'commander', players: 4 }];
const kinds = KINDS.filter((k) => !ONLY || k.id === ONLY);
if (!kinds.length) { console.error('--only is duel, ffa or commander'); process.exit(2); }

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const within = (c, colours) => (c.identity || []).every((x) => colours.includes(x));
function randomDeck(rng, id, commander) {
  const cmd = commander ? pick(rng, legends) : null;
  const colours = cmd ? (cmd.identity || []) : [pick(rng, Object.keys(BASIC)), pick(rng, Object.keys(BASIC))];
  const pool = spells.filter((c) => c !== cmd && within(c, colours));
  const liked = MATCH ? pool.filter((c) => MATCH.test(c.text || '')) : [];
  const list = {};
  let left = commander ? 99 : 60;
  for (let n = Math.min(commander ? 62 : 36, pool.length); n > 0; n--) {
    const from = liked.length && n % 2 ? liked : pool;
    const i = Math.floor(rng() * from.length);
    const [c] = from.splice(i, 1);
    if (list[c.name]) continue; // already in as a liked one
    list[c.name] = 1; left--;
  }
  const lands = colours.length ? colours : ['G'];
  for (let i = 0; left > 0; i++, left--) { const b = BASIC[lands[i % lands.length]]; list[b] = (list[b] || 0) + 1; }
  return deckOf(db, id, list, { commander: cmd?.name || null });
}

// Any style, with up to three colours and now and then a theme. The small set of cards here can't fill every wish: then it asks again.
let made = 0;
function generated(rng, id, commander) {
  for (let tries = 0; tries < 20; tries++) {
    const colours = Object.keys(BASIC).filter(() => rng() < 0.35).slice(0, 3);
    let d;
    try { d = generateDeck({ format: commander ? 'commander' : 'constructed', style: pick(rng, Object.keys(STYLES)), colours, themes: rng() < 0.6 ? [pick(rng, [...Object.keys(THEMES), 'elves', 'goblins', 'zombies', 'dragons'])] : [], autoOnly: true }, db, { rng }); } catch (e) { if (/^(Only|No commander)/.test(e.message)) continue; throw e; }
    const r = checkDeck(d, MODES[commander ? 'commander' : '1v1'], db);
    if (!r.ok || r.warnings.length) throw new Error(`Illegal deck ${d.name}: ${[...r.errors, ...r.warnings].join('; ')}`);
    made++;
    return { ...d, schema: 1, id, owner: 'test', version: 1, tags: [], source: 'generated' };
  }
  throw new Error('No deck could be generated in 20 tries');
}

function play(n) {
  const kind = kinds[n % kinds.length];
  let state = (SEED * 1009 + n) >>> 0;
  const rng = () => { const [v, s] = mulberry(state); state = s; return v; };
  seedRandom((SEED * 7919 + n) >>> 0);
  const g = new Game('BOTS', { db });
  g.setOption('mode', kind.mode);
  g.setOption('sandbox', false); // every card here runs by itself: a bot's play must never count as by hand (by-hand.js)
  const decks = {};
  for (let i = 0; i < kind.players; i++) {
    const p = g.addPlayer(`Bot ${i + 1}`, { bot: true });
    decks[p.id] = (GENERATED ? generated : randomDeck)(rng, `random-${i + 1}`, kind.mode === 'commander');
    g.chooseDeck(p.id, decks[p.id]); g.setReady(p.id, true);
  }
  g.start(decks, { choose: true });
  playGame(g, { rng });
}

const todo = ONE !== null ? [Number(ONE)] : Array.from({ length: GAMES }, (_, i) => i);
const failed = [];
for (const n of todo) {
  try { play(n); } catch (e) {
    failed.push(n);
    console.error(`\nGame ${n} (${kinds[n % kinds.length].id}): ${e.message}\n  replay: npm run bot-games -- --seed ${SEED} --game ${n}${ONLY ? ` --only ${ONLY}` : ''}${GENERATED ? ' --generated' : ''}${ALL ? ' --all' : ''}${MATCH ? ` --match "${opt('match')}"` : ''}`);
    if (!/^(Refused|Stalled|No end)/.test(e.message)) console.error(e.stack);
  }
}
console.log(`\n${todo.length - failed.length} of ${todo.length} bot games finished (seed ${SEED}, ${cards.length} cards${GENERATED ? `, ${made} generated decks, all legal` : ''}).`);
process.exit(failed.length ? 1 : 0);
