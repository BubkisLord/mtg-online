// Achievements, worked out from a player's record (server/stats.js), so nothing is stored and a new one counts for games
// already played. Used by the stats page and, for what a game just earned, by server/profiles-store.js.
const cards = (s, k) => Math.max(0, ...Object.values(s.cards || {}).map((c) => c[k] || 0));
// each: how far along (`at`) towards `need`
const LIST = [
  ['first-blood', 'First Blood', 'Win a game', 1, (p) => p.wins],
  ['regular', 'Regular', 'Play 25 games', 25, (p) => p.games],
  ['veteran', 'Veteran', 'Play 100 games', 100, (p) => p.games],
  ['hot-hand', 'Hot Hand', 'Win 3 games in a row', 3, (p, s) => s.streak?.best],
  ['unstoppable', 'Unstoppable', 'Win 7 games in a row', 7, (p, s) => s.streak?.best],
  ['bounce-back', 'Bounce Back', 'Win again after losing 5 in a row', 1, (p, s) => (s.streak?.worst <= -5 && s.streak?.now > 0 ? 1 : 0)],
  ['by-a-thread', 'By a Thread', 'Win with exactly 1 life left', 1, (p, s) => (s.best?.close?.n === 1 ? 1 : 0)],
  ['blitz', 'Blitz', 'Win by turn 8', 1, (p, s) => (s.best?.quick && s.best.quick.n <= 8 ? 1 : 0)],
  ['marathon', 'Marathon', 'Play a game that reaches turn 30', 30, (p, s) => s.best?.long?.n],
  ['big-swing', 'Big Swing', 'Deal 10 damage to a player in one hit', 10, (p, s) => s.best?.hit?.n],
  ['colossal', 'Colossal', 'Deal 20 damage to a player in one hit', 20, (p, s) => s.best?.hit?.n],
  ['high-life', 'High Life', 'Reach 60 life', 60, (p, s) => s.best?.life?.n],
  ['no', 'No.', 'Counter 10 spells', 10, (p, s) => s.countersWon],
  ['absolutely-not', 'Absolutely Not', 'Counter 50 spells', 50, (p, s) => s.countersWon],
  ['spellslinger', 'Spellslinger', 'Cast 500 spells', 500, (p, s) => s.spells],
  ['card-shark', 'Card Shark', 'Draw 25 cards in one game', 25, (p, s) => s.best?.drawn?.n],
  ['old-faithful', 'Old Faithful', 'Play the same card 50 times (lands don’t count)', 50, (p, s) => Math.max(0, ...Object.entries(s.cards || {}).filter(([n]) => !BASICS.has(n)).map(([, c]) => c.played))],
  ['clean-up', 'Clean-up Crew', 'Remove 25 permanents with one card', 25, (p, s) => cards(s, 'removed')],
  ['all-five', 'All Five', 'Cast 20 spells of every colour', 5, (p, s) => ['W', 'U', 'B', 'R', 'G'].filter((c) => (s.colours?.[c] || 0) >= 20).length],
  ['toxic', 'Toxic', 'Win by poison', 1, (p, s) => s.ends?.won?.poison],
  ['commanding', 'Commanding', 'Win by commander damage', 1, (p, s) => s.ends?.won?.commanderDamage],
  ['librarian', 'Librarian', 'Win because their library ran out', 1, (p, s) => s.ends?.won?.emptyLibrary],
  ['toolbox', 'Toolbox', 'Win with 5 different decks', 5, (p) => Object.values(p.byDeck || {}).filter((d) => d.wins > 0).length],
  ['every-table', 'Every Table', 'Win a 1v1, a free-for-all and a Commander game', 3, (p) => ['1v1', 'ffa', 'commander'].filter((m) => p.byMode?.[m]?.wins > 0).length],
];
const BASICS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes', 'Snow-Covered Plains', 'Snow-Covered Island', 'Snow-Covered Swamp', 'Snow-Covered Mountain', 'Snow-Covered Forest']);
export const isBasic = (name) => BASICS.has(name);

export function achievements(prof) {
  const s = prof?.stats || {};
  return LIST.map(([id, title, text, need, f]) => { const at = Math.min(need, Math.max(0, f(prof || {}, s) || 0)); return { id, title, text, need, at, done: at >= need }; });
}
export const earned = (prof) => achievements(prof).filter((x) => x.done);
