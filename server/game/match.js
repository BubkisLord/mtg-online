// A best-of-three match (1v1 only). The host picks it in the waiting room (options.bestOf); the first
// start makes game.match, and it lives on the game across its games, saved with it. Between games the
// table goes back to the waiting room, where each player may sideboard and the last game's loser
// chooses who plays first. First to two wins; a drawn game counts for nobody and another is played.
//   match = { bestOf, wins: { pid: n }, games: [{ winner, turns }], decks: { pid: deck as it is now },
//     registered: { pid: { main, sideboard } as the match began }, chooser: pid|null, choice: 'play'|'draw', over, winner }
import { GameError } from './errors.js';

export const matchLive = (game) => !!game.match && !game.match.over;
const total = (list) => list.reduce((n, e) => n + e.qty, 0);
const copy = (list) => (list || []).map((e) => ({ ...e }));
const other = (game, pid) => game.players.find((p) => p.id !== pid)?.id || null;

export function beginMatch(game, decks) {
  game.match = {
    bestOf: game.options.bestOf, wins: Object.fromEntries(game.players.map((p) => [p.id, 0])), games: [],
    decks: Object.fromEntries(game.players.map((p) => [p.id, { ...decks[p.id], main: copy(decks[p.id]?.main), sideboard: copy(decks[p.id]?.sideboard) }])),
    registered: Object.fromEntries(game.players.map((p) => [p.id, { main: copy(decks[p.id]?.main), sideboard: copy(decks[p.id]?.sideboard) }])),
    chooser: null, choice: 'play', over: false, winner: null,
  };
}

// Who plays first in the next game: null for the first game (a coin flip).
export function matchFirst(game) {
  const m = game.match;
  if (!m?.chooser) return null;
  return m.choice === 'draw' ? other(game, m.chooser) : m.chooser;
}

export function recordMatchGame(game, winner) {
  const m = game.match;
  if (!matchLive(game)) return;
  m.games.push({ winner: winner || null, turns: game.turn?.number || 0 });
  if (winner) m.wins[winner] = (m.wins[winner] || 0) + 1;
  // The loser chooses who plays first; after a draw, whoever chose last time (the first game: the coin flip's winner).
  m.chooser = winner ? other(game, winner) : m.chooser || game.flipWinner || game.firstPlayer;
  m.choice = 'play';
  if (winner && m.wins[winner] > m.bestOf / 2) {
    m.over = true; m.winner = winner;
    game.emit('matchOver', { winner, text: `${game.playerName(winner)} wins the match ${m.wins[winner]}–${m.wins[other(game, winner)] || 0}.` }, { by: null, manual: false });
  }
}

// ---------- between games ----------
const between = (game) => { if (game.phase !== 'lobby' || !matchLive(game)) throw new GameError('Only between the games of a match'); };

// { main: [{ card, qty }] }: what this player starts the next game with; the rest of their registered cards are the sideboard.
export function sideboard(game, p, a) {
  between(game);
  const reg = game.match.registered[p.id];
  const pool = new Map();
  for (const e of [...reg.main, ...reg.sideboard]) { const x = pool.get(e.card); if (x) x.qty += e.qty; else pool.set(e.card, { ...e }); }
  if (!Array.isArray(a.main) || a.main.length > 300) throw new GameError('Bad deck list');
  const want = new Map();
  for (const e of a.main) {
    const have = pool.get(e?.card);
    if (!have || !Number.isInteger(e.qty) || e.qty < 1 || want.has(e.card) || e.qty > have.qty) throw new GameError('You can only use the cards you brought to the match');
    want.set(e.card, e.qty);
  }
  const main = [], side = [];
  for (const [card, e] of pool) {
    const n = want.get(card) || 0;
    if (n) main.push({ ...e, qty: n });
    if (e.qty > n) side.push({ ...e, qty: e.qty - n });
  }
  if (total(main) < game.mode.deckMin) throw new GameError(`Your deck needs at least ${game.mode.deckMin} cards (this has ${total(main)})`);
  const most = Math.max(15, total(reg.sideboard));
  if (total(side) > most) throw new GameError(`Your sideboard holds at most ${most} cards (this has ${total(side)})`);
  Object.assign(game.match.decks[p.id], { main, sideboard: side });
  p.ready = false;
}

export function chooseFirst(game, p, a) {
  between(game);
  if (game.match.chooser !== p.id) throw new GameError(`${game.playerName(game.match.chooser)} chooses who plays first`);
  if (!['play', 'draw'].includes(a.choice)) throw new GameError('Choose to play or to draw');
  game.match.choice = a.choice;
}

export function endMatch(game, p) {
  between(game);
  game.match = null;
  game.emit('info', { text: `${p.name} ended the match.` }, { by: p.id });
}

// What a viewer sees: the score for everyone; the deck lists only to their owner, between games.
export function matchView(game, pid) {
  const m = game.match;
  if (!m) return null;
  const mine = game.phase === 'lobby' && !m.over ? m.decks[pid] : null;
  return {
    bestOf: m.bestOf, wins: m.wins, games: m.games, over: m.over, winner: m.winner, chooser: m.chooser, choice: m.choice,
    ...(mine && { main: mine.main, sideboard: mine.sideboard, registered: m.registered[pid], sideMax: Math.max(15, total(m.registered[pid].sideboard)) }),
  };
}
