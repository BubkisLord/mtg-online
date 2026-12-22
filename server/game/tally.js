// What each player and each of their cards did this game, for the results screen and the players' records. Kept on the
// game (so undo and a replay count right), by card name; never sent out before the game ends (view.js).
//   game.tally = { [pid]: { cards: { [name]: { card, played, damage, drawn, removed, countered } }, spells, lands, damage, drawn, gained,
//     countersTried, countersWon, countersLost, colours: { W: n … }, topLife, big: { n, name, card } } }
// damage: to players, combat and not. removed: opponents' permanents destroyed or exiled by a spell or ability.
const blank = () => ({ cards: {}, spells: 0, lands: 0, damage: 0, drawn: 0, gained: 0, countersTried: 0, countersWon: 0, countersLost: 0, colours: {}, topLife: 0, big: null });

export function tallyOf(game, pid) {
  game.tally ||= {};
  return (game.tally[pid] ||= blank());
}
const real = (game, pid) => !!pid && game.phase === 'playing' && game.players.some((p) => p.id === pid);

// A card's line: `src` is the object (a permanent, a spell, an ability) or null.
function line(game, pid, src) {
  if (!src) return null;
  const from = src.ability?.source && game.objects.get(src.ability.source);
  const o = from || src;
  const name = src.ability?.name || game.cardName(o);
  if (!name || name === '__proto__' || o.faceDown) return null;
  const cards = tallyOf(game, pid).cards;
  if (!Object.hasOwn(cards, name)) cards[name] = { card: o.token ? o.token.card || null : o.card || src.card || null, played: 0, damage: 0, drawn: 0, removed: 0, countered: 0 };
  return cards[name];
}
const sourceOf = (game, ctx) => game.objects.get(ctx?.stackUid) || game.objects.get(ctx?.source) || null;

export function notePlay(game, pid, o, { land = false, colors = [], counters = false } = {}) {
  if (!real(game, pid)) return;
  const t = tallyOf(game, pid), c = line(game, pid, o);
  if (land) t.lands++; else { t.spells++; for (const x of colors.length ? colors : ['C']) t.colours[x] = (t.colours[x] || 0) + 1; }
  if (counters) t.countersTried++;
  if (c) c.played++;
}
// n damage to a player from `src` (an object) or, with none, from the spell or ability resolving (ctx)
export function noteDamage(game, pid, src, n, ctx = null) {
  if (!real(game, pid) || !(n > 0)) return;
  const t = tallyOf(game, pid), o = src || sourceOf(game, ctx), c = line(game, pid, o);
  t.damage += n;
  if (c) { c.damage += n; if (n > (t.big?.n || 0)) t.big = { n, name: o.ability?.name || game.cardName(o), card: c.card }; }
}
export function noteDrawn(game, pid, n, ctx = null) {
  if (!real(game, pid) || !(n > 0)) return;
  tallyOf(game, pid).drawn += n;
  const c = ctx && line(game, pid, sourceOf(game, ctx));
  if (c) c.drawn += n;
}
export function noteRemoved(game, ctx, o) {
  if (!real(game, ctx?.controller) || !o || o.controller === ctx.controller) return;
  const c = line(game, ctx.controller, sourceOf(game, ctx));
  if (c) c.removed++;
}
export function noteCountered(game, ctx, spell) {
  if (!real(game, ctx?.controller) || spell.controller === ctx.controller) return;
  tallyOf(game, ctx.controller).countersWon++;
  if (real(game, spell.controller)) tallyOf(game, spell.controller).countersLost++;
  const c = line(game, ctx.controller, sourceOf(game, ctx));
  if (c) c.countered++;
}
export function noteLife(game, p, gained = 0) {
  if (!real(game, p.id)) return;
  const t = tallyOf(game, p.id);
  t.gained += gained;
  t.topLife = Math.max(t.topLife, p.life);
}
export const isCounterspell = (script) => /"counter(Unless|Spell)?":/.test(JSON.stringify([script?.spell || null, script?.modes || null]));

// ---------- at the end ----------
// The game's best cards: the one that did most of each thing, by anyone. [{ kind, name, card, n, pid }]
export function bestCards(game) {
  const out = [];
  for (const [kind, least] of [['damage', 1], ['drawn', 2], ['removed', 1], ['countered', 1]]) {
    let best = null;
    for (const [pid, t] of Object.entries(game.tally || {})) for (const [name, c] of Object.entries(t.cards)) if (c[kind] >= least && c[kind] > (best?.n || 0)) best = { kind, name, card: c.card, n: c[kind], pid };
    if (best) out.push(best);
  }
  return out;
}
// Each player's numbers, for the results screen.
export function totals(game) {
  return Object.fromEntries(game.players.map((p) => {
    const { cards, colours, ...t } = game.tally?.[p.id] || blank();
    return [p.id, t];
  }));
}
