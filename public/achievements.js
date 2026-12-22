// Achievements, worked out from a player's record (server/stats.js), so nothing is stored and a new one counts for games
// already played. Used by the stats page and, for what a game just earned, by server/profiles-store.js. Pure; runs in Node too.
// Once earned they should stay earned, so each is built on numbers that only ever go up (or bests that only get better).
const BASICS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes'].flatMap((n) => [n, `Snow-Covered ${n}`]));
export const isBasic = (name) => BASICS.has(name);

const most = (list, f) => list.reduce((m, x) => Math.max(m, f(x) || 0), 0);
const cards = (s, k, lands = true) => most(Object.entries(s.cards || {}).filter(([n]) => lands || !isBasic(n)), ([, c]) => c?.[k]);
const people = (s) => Object.entries(s.vs || {}).filter(([id]) => id !== 'bots').map(([, v]) => v);
const wonBy = (reason) => (p, s) => s.ends?.won?.[reason];
const turn = (n) => `turn ${n}`;

// id, tier (1 bronze, 2 silver, 3 gold), title, text, need, how far along towards `need`, and for the yes-or-no ones how close they came
const LIST = [
  ['first-blood', 1, 'First Blood', 'Win a game', 1, (p) => p.wins],
  ['ten-down', 1, 'Ten Down', 'Win 10 games', 10, (p) => p.wins],
  ['fifty-up', 3, 'Fifty Up', 'Win 50 games', 50, (p) => p.wins],
  ['regular', 1, 'Regular', 'Play 25 games', 25, (p) => p.games],
  ['veteran', 3, 'Veteran', 'Play 100 games', 100, (p) => p.games],
  ['game-night', 1, 'Game Night', 'Play 5 games in one day', 5, (p, s) => most(Object.values(s.days || {}), (d) => d?.games)],
  ['hot-hand', 1, 'Hot Hand', 'Win 3 games in a row', 3, (p, s) => s.streak?.best],
  ['unstoppable', 3, 'Unstoppable', 'Win 7 games in a row', 7, (p, s) => s.streak?.best],
  // any streak but the worst itself means the worst one has ended, and only a win ends it
  ['bounce-back', 2, 'Bounce Back', 'Win again after losing 5 in a row', 1, (p, s) => (s.streak?.bounced || (s.streak?.worst <= -5 && s.streak.now > s.streak.worst) ? 1 : 0)],
  ['by-a-thread', 2, 'By a Thread', 'Win with exactly 1 life left', 1, (p, s) => (s.best?.close?.n === 1 ? 1 : 0), (s) => s.best?.close?.n && `Closest so far: ${s.best.close.n} life`],
  ['blitz', 2, 'Blitz', 'Win by turn 8', 1, (p, s) => (s.best?.quick?.n && s.best.quick.n <= 8 ? 1 : 0), (s) => s.best?.quick?.n && `Fastest so far: ${turn(s.best.quick.n)}`],
  ['marathon', 2, 'Marathon', 'Play a game that reaches turn 30', 30, (p, s) => s.best?.long?.n],
  ['big-swing', 1, 'Big Swing', 'Deal 10 damage to a player in one hit', 10, (p, s) => s.best?.hit?.n],
  ['colossal', 3, 'Colossal', 'Deal 20 damage to a player in one hit', 20, (p, s) => s.best?.hit?.n],
  ['wrecking-ball', 2, 'Wrecking Ball', 'Deal 60 damage to players in one game', 60, (p, s) => s.best?.damage?.n],
  ['high-life', 2, 'High Life', 'Reach 60 life', 60, (p, s) => s.best?.life?.n],
  ['no', 1, 'No.', 'Counter 10 spells', 10, (p, s) => s.countersWon],
  ['absolutely-not', 3, 'Absolutely Not', 'Counter 50 spells', 50, (p, s) => s.countersWon],
  ['chain-reaction', 2, 'Chain Reaction', 'Cast 20 spells in one game', 20, (p, s) => s.best?.spells?.n],
  ['spellslinger', 2, 'Spellslinger', 'Cast 500 spells', 500, (p, s) => s.spells],
  ['card-shark', 2, 'Card Shark', 'Draw 25 cards in one game', 25, (p, s) => s.best?.drawn?.n],
  ['old-faithful', 2, 'Old Faithful', 'Play the same card 50 times (basic lands don’t count)', 50, (p, s) => cards(s, 'played', false)],
  ['clean-up', 2, 'Clean-up Crew', 'Remove 25 permanents with one card', 25, (p, s) => cards(s, 'removed')],
  ['all-five', 2, 'All Five', 'Cast 20 spells of every colour', 5, (p, s) => ['W', 'U', 'B', 'R', 'G'].filter((c) => (s.colours?.[c] || 0) >= 20).length],
  ['toxic', 3, 'Toxic', 'Win by poison', 1, wonBy('poison')],
  ['commanding', 2, 'Commanding', 'Win by commander damage', 1, wonBy('commanderDamage')],
  ['librarian', 3, 'Librarian', 'Win because their library ran out', 1, wonBy('emptyLibrary')],
  ['old-rivals', 1, 'Old Rivals', 'Play 20 games against the same person', 20, (p, s) => most(people(s), (v) => v?.games)],
  ['toolbox', 2, 'Toolbox', 'Win with 5 different decks', 5, (p) => Object.values(p.byDeck || {}).filter((d) => d?.wins > 0).length],
  ['every-table', 2, 'Every Table', 'Win a 1v1, a free-for-all and a Commander game', 3, (p) => ['1v1', 'ffa', 'commander'].filter((m) => p.byMode?.[m]?.wins > 0).length],
];

// Done in one game, by going out of your way: id, tier, title, text. The game marks them (server/game/feats.js); they count
// from 22 December 2026 on. The wins among them need the others beaten, not conceding.
const FEATS = [
  ['pacifist', 3, 'Pacifist', 'Win without ever attacking'],
  ['not-a-scratch', 3, 'Not a Scratch', 'Win without losing a single point of life'],
  ['back-from-the-dead', 3, 'Back from the Dead', 'Drop to 3 life or less, then win with 20 or more'],
  ['glass-half-full', 2, 'Glass Half Full', 'Win after taking at least two mulligans'],
  ['shoestring', 3, 'Shoestring Budget', 'Win having played 3 lands or fewer'],
  ['nothing-left', 3, 'Nothing Left', 'Win with no cards in your library'],
  ['empty-stage', 3, 'Empty Stage', 'Win with nothing but lands on your side, or not even those'],
  ['full-spectrum', 2, 'Full Spectrum', 'Win a game in which you cast spells of all five colours'],
  ['peasants-revolt', 3, 'Peasants’ Revolt', 'Win with a deck of only commons and uncommons (commander aside)'],
  ['nobody-home', 3, 'Nobody Home', 'Win with no creatures in your deck (commander aside)'],
  ['highlander', 2, 'There Can Be Only One', 'Win a 60-card game with no two cards the same, basic lands aside'],
  ['machine-breaker', 3, 'Machine Breaker', 'Beat three Hard bots at one table'],
  ['double-kill', 3, 'Double Kill', 'Knock out two players in one turn with damage'],
  ['stolen-thunder', 2, 'Stolen Thunder', 'Finish someone off using a card an opponent owns'],
  ['token-gesture', 2, 'Token Gesture', 'Finish someone off with nothing but tokens'],
  ['no-you', 2, 'No, You', 'Counter a counterspell'],
  ['storm-warning', 2, 'Storm Warning', 'Cast 10 spells in one turn'],
  ['to-the-moon', 2, 'To the Moon', 'Cast a spell with X at 10 or more'],
  ['clean-sweep', 2, 'Clean Sweep', 'Remove 8 opposing permanents with one card in one turn'],
  ['groundhog-day', 2, 'Groundhog Day', 'Play the same card 5 times in one game (lands don’t count)'],
  ['family-reunion', 2, 'Family Reunion', 'Have 8 creatures that share a type as a turn starts, no tokens'],
  ['the-horde', 2, 'The Horde', 'Have 30 creatures as a turn starts'],
  ['absolute-unit', 2, 'Absolute Unit', 'Have a creature with 20 power as a turn starts'],
  ['war-council', 2, 'War Council', 'Have 3 planeswalkers as a turn starts'],
  ['grand-heist', 3, 'Grand Heist', 'Control 4 permanents your opponents own as a turn starts'],
  ['hoarder', 2, 'Hoarder', 'Have 15 cards in hand as a turn starts'],
];
// Kept quiet until earned: only the hint shows.
const SECRETS = [
  ['own-goal', 1, 'Own Goal', 'Knock yourself out with your own damage', 'Read your own cards carefully.'],
  ['paper-cut', 2, 'Paper Cut', 'Finish someone off with exactly 1 damage', 'It’s the little things that get you.'],
  ['overkill', 2, 'Overkill', 'Leave someone at -20 life or lower', 'They were already dead.'],
  ['everybody-loses', 3, 'Everybody Loses', 'End a game with no one left standing', 'What if nobody won?'],
  ['night-shift', 1, 'Night Shift', 'Finish a game between 2 and 5 in the morning', 'One more game, then bed.'],
];

// kind: 'career' (adds up over many games), 'feat' or 'secret' (with a hint)
// [{ id, kind, tier, title, text, need, at (0 to need), done, note (how close, or null) }]
export function achievements(prof) {
  const p = prof || {}, s = p.stats || {};
  const once = (kind) => ([id, tier, title, text, hint = null]) => { const done = !!s.feats && Object.hasOwn(s.feats, id); return { id, kind, tier, title, text, hint, need: 1, at: done ? 1 : 0, done, note: null }; };
  return [...FEATS.map(once('feat')), ...SECRETS.map(once('secret')), ...LIST.map(([id, tier, title, text, need, f, close]) => {
    const at = Math.min(need, Math.max(0, f(p, s) || 0)), done = at >= need;
    return { id, kind: 'career', tier, title, text, need, at, done, note: (!done && close?.(s)) || null };
  })];
}
export const earned = (prof) => achievements(prof).filter((x) => x.done);
