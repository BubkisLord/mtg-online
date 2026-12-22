// `npm run win-rate`: two decks play each other 200 times, bot against bot, and this prints who wins how often.
//   npm run win-rate -- "<deck A>" "<deck B>" [--games 200] [--seed 1] [--mode 1v1|commander] [--level easy|medium|hard] [--json]
//   A deck is its name or id, part of either, or a list under decks/. With no decks: every deck there is.
//   --game 12     play just that game of the seed, and print its log
//   --threads 4   how many games at a time (else one per core); it doesn't change the result
import { DATA_DIR } from '../server/config.js';
import { CardDB } from '../server/scryfall/cards.js';
import { DeckError } from '../server/decks/format.js';
import { allDecks, findDeck, winRate } from '../server/decks/win-rate.js';

const VALUES = ['games', 'seed', 'mode', 'level', 'game', 'threads'];
const USAGE = 'npm run win-rate -- "<deck A>" "<deck B>" [--games 200] [--seed 1] [--mode 1v1|commander] [--level easy|medium|hard] [--json]';
const quit = (text) => { console.error(text); process.exit(2); };

const opts = {}, names = [];
const args = process.argv.slice(2);
while (args.length) {
  const a = args.shift(), key = a.slice(2);
  if (!a.startsWith('--')) names.push(a);
  else if (key === 'json') opts.json = true;
  else if (!VALUES.includes(key)) quit(`There is no option ${a}.\n${USAGE}`);
  else if (!args.length || args[0].startsWith('--')) quit(`${a} needs a value.\n${USAGE}`);
  else opts[key] = args.shift();
}
const number = (key, min, d) => {
  if (opts[key] === undefined) return d;
  const n = Number(opts[key]);
  if (!Number.isInteger(n) || n < min) quit(`--${key} is a whole number, ${min} or more`);
  return n;
};
const games = number('games', 1, 200), seed = number('seed', 0, 1), only = number('game', 1, null), threads = number('threads', 1, undefined);
if (!names.length) quit(`${USAGE}\n\nDecks:\n${allDecks().map((d) => `  ${d.id}  ${d.name}`).join('\n')}`);
if (names.length !== 2) quit(`Name two decks, each in quotes.\n${USAGE}`);

const db = CardDB.load(DATA_DIR);
if (!db.size) quit('The card index is empty: run `npm run scryfall` first.');

const tty = process.stderr.isTTY;
let shown = 0;
const onProgress = (done, total) => {
  if (tty) process.stderr.write(`\r${done} of ${total} games${done === total ? '\n' : ''}`);
  else if (done === total || done - shown >= total / 10) { shown = done; console.error(`${done} of ${total} games`); }
};

let r;
try {
  r = await winRate({ db, decks: names.map((n) => findDeck(n, db)), games, seed, mode: opts.mode, level: opts.level, only, workers: threads, onProgress });
} catch (e) {
  if (e instanceof DeckError) quit(e.message);
  throw e;
}

const replay = (n) => `npm run win-rate -- "${r.decks[0].id}" "${r.decks[1].id}" --mode ${r.mode} --level ${r.level} --seed ${r.seed} --game ${n}`;
const troubled = r.results.filter((x) => x.problem || x.refused.length).map((x) => ({ game: x.game, ...x.problem, refused: x.refused, replay: replay(x.game) }));
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const of = ({ wins, games: n }) => (n ? `${pct(wins / n)} (${wins} of ${n})` : 'no games');
const say = (...l) => console.log(l.join('\n'));
const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const [a, b] = r.decks;
if (opts.json) console.log(JSON.stringify({ ...r, troubled }, null, 2));
else print();
process.exitCode = r.unfinished ? 1 : 0;

function print() {
  const head = (what) => `${a.name} v ${b.name}: ${what}, ${r.mode === 'commander' ? 'Commander' : r.mode}, ${r.level} bots, seed ${r.seed}`;
  if (only) {
    const g = r.results[0];
    say(...(g.log || []), '', head(`game ${only}`), g.problem ? 'It did not finish.' : `${g.draw ? 'A draw' : `${r.decks[g.winner].name} wins`} on turn ${g.turns}.`);
  } else totals(head);
  for (const w of r.warnings) say('', `Warning: ${w}`);
  for (const d of r.decks) if (d.byHand.length) say('', `Warning: ${d.name} has ${some(d.byHand.length, 'card')} played by hand, which bots can't do in full, so it may be stronger than this says:`, `  ${d.byHand.join('; ')}`);
  for (const t of troubled) {
    say('', `Game ${t.game} ${t.kind === 'crash' ? `crashed: ${t.message}` : t.kind ? `stalled: ${t.message}` : 'finished, but a move was refused (a bug in the bot or the rules)'}`, ...t.refused.slice(0, 3).map((x) => `  ${x}`), `  replay: ${t.replay}`);
    if (only && t.stack) say(t.stack);
  }
}

function totals(head) {
  say('', head(some(r.games, 'game')), '');
  const wide = Math.max(a.name.length, b.name.length);
  r.decks.forEach((d, i) => say(`  ${d.name.padEnd(wide)}  ${String(r.wins[i]).padStart(4)} won${r.interval[i] ? `  ${pct(r.winRate[i]).padStart(6)}  (95% sure it is between ${r.interval[i].map(pct).join(' and ')})` : ''}`));
  say(`  ${'Draws'.padEnd(wide)}  ${String(r.draws).padStart(4)}`, `  ${'Unfinished'.padEnd(wide)}  ${String(r.unfinished).padStart(4)}`, '');
  if (r.interval[0] && r.interval[0][0] <= 0.5 && r.interval[0][1] >= 0.5) say('Too close to call from this many games.', '');
  if (r.turns !== null) say(`Average length: ${r.turns.toFixed(1)} turns, counting both players'`);
  say(`Whoever goes first wins ${of(r.goingFirst)}`);
  r.decks.forEach((d, i) => say(`  ${d.name}: going first ${of(r.byStart[i].first)}, second ${of(r.byStart[i].second)}`));
  const HOW = { life: 'out of life', poison: 'ten poison counters', commanderDamage: '21 damage from one commander', emptyLibrary: 'out of cards', concede: 'conceded, with no way back', effect: 'a card said so', other: 'some other way' };
  const ends = Object.entries(r.ends).sort((x, y) => y[1] - x[1]);
  if (ends.length) say(`How the loser went out: ${ends.map(([k, n]) => `${HOW[k] || k} ${n}`).join(', ')}`);
}
