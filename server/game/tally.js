// What each player and each of their cards did this game, for the results screen and the players' records. Kept on the
// game (so undo and a replay count right), by card name; never sent out before the game ends (view.js).
//   game.tally = { [pid]: { cards: { [name]: { card, played, damage, drawn, removed, countered } }, spells, lands, damage, drawn, gained,
//     countersTried, countersWon, countersLost, colours: { W: n … }, topLife, big: { n, name, card } } }
// damage: to opponents, combat and not (infect too), but not life lost. drawn: by the card's controller.
// removed: opponents' permanents destroyed, exiled or sacrificed because of a card: by its effect, or as they die the same turn
// of its damage, -N/-N or -1/-1 counters. Not a bounce, a flicker, or a creature that combat damage finished off.
// A card's name here is its whole name ("Fire // Ice"), whichever face did it, so it has one line.
const blank = () => ({ cards: {}, spells: 0, lands: 0, damage: 0, drawn: 0, gained: 0, countersTried: 0, countersWon: 0, countersLost: 0, colours: {}, topLife: 0, big: null });

export function tallyOf(game, pid) {
  game.tally ||= {};
  return (game.tally[pid] ||= blank());
}
const real = (game, pid) => !!pid && game.phase === 'playing' && game.players.some((p) => p.id === pid);

// What is acting now: the outermost spell or ability whose effect is running (effects.js), so that whatever leaves the
// battlefield or is drawn meanwhile, however deep, counts for that card. Not game state: it never outlasts one effect.
let acting = null;
const FLICKER = new Set(['exileReturnAtEnd', 'exileUntilEnd', 'exileUntilOwnersEnd', 'kayaBlink']); // exiled, but it comes back by itself
export function during(game, ctx, kind, run) {
  const was = acting;
  acting = { game, ctx: was?.ctx || ctx, kind, gone: was?.gone || new Map() };
  try { return run(); } finally { acting = was; }
}
const actingIn = (game) => (acting?.game === game ? acting : null);

// Which card an object (a permanent, a spell, an ability) is: { name, card }, or null when it has none to show.
function cardOf(game, src) {
  if (!src) return null;
  const o = (src.ability?.source && game.objects.get(src.ability.source)) || src;
  if (o.faceDown) return null;
  const token = o.token && !o.token.spellCopy;
  const name = token ? `${o.token.name} token` : o.card && (game.card(o.card) || !o.ability) ? game.cardNameByRef(o.card) : o.ability?.name;
  return name && name !== '__proto__' ? { name, card: (token ? o.token.card : o.card) || null } : null;
}
function line(game, pid, id) {
  if (!id) return null;
  const cards = tallyOf(game, pid).cards;
  if (!Object.hasOwn(cards, id.name)) cards[id.name] = { card: id.card, played: 0, damage: 0, drawn: 0, removed: 0, countered: 0 };
  return cards[id.name];
}
const sourceOf = (game, ctx) => game.objects.get(ctx?.stackUid) || game.objects.get(ctx?.source) || null;

// A card cast or a land played. `face`: the face it was cast as (mana.js castFaces), for its colours.
export function notePlay(game, pid, o, { land = false, face = null, script = null } = {}) {
  if (!real(game, pid)) return;
  const t = tallyOf(game, pid);
  if (land) t.lands++;
  else {
    const card = o.faceDown ? null : game.card(o.card);
    const colors = card?.faces?.length > 1 && face?.cost ? [...new Set(face.cost.match(/[WUBRG]/g) || [])] : card?.colors || [];
    t.spells++;
    for (const x of colors.length ? colors : ['C']) t.colours[x] = (t.colours[x] || 0) + 1;
    if (!o.faceDown && isCounterspell(script)) t.countersTried++;
  }
  const c = o.token ? null : line(game, pid, cardOf(game, o)); // a copy that is cast is a spell, not a card played
  if (c) c.played++;
}
// n damage by `pid` to player `to`, from `src` (an object) or, with none, from the spell or ability resolving (ctx)
export function noteDamage(game, pid, to, src, n, ctx = null) {
  if (!real(game, pid) || pid === to || !(n > 0)) return;
  const t = tallyOf(game, pid), id = cardOf(game, src || sourceOf(game, ctx) || sourceOf(game, actingIn(game)?.ctx)), c = line(game, pid, id);
  t.damage += n;
  if (c) { c.damage += n; if (n > (t.big?.n || 0)) t.big = { n, name: id.name, card: c.card }; }
}
// `ctx`: what made them draw, when it isn't what is acting now (Notion Thief)
export function noteDrawn(game, pid, n, ctx = null) {
  if (!real(game, pid) || !(n > 0)) return;
  tallyOf(game, pid).drawn += n;
  const by = ctx || actingIn(game)?.ctx, src = sourceOf(game, by);
  const c = src && (src.controller ?? by.controller) === pid ? line(game, pid, cardOf(game, src)) : null; // an opponent's card that makes you draw isn't yours
  if (c) c.drawn += n;
}
// A permanent was hurt by an effect (damage, -N/-N, -1/-1 counters): if it dies of that this turn, that card removed it.
export function noteHurt(game, o, src = null, pid = null) {
  const a = actingIn(game), by = a?.ctx.controller ?? src?.controller ?? pid;
  if (!real(game, by) || by === o.controller) return;
  const id = cardOf(game, (a && sourceOf(game, a.ctx)) || src);
  if (!id) return;
  const turn = game.turn?.number ?? 0;
  if (game.tallyHurt?.turn !== turn) game.tallyHurt = { turn, by: {} };
  game.tallyHurt.by[o.uid] = { pid: by, ...id };
}
export function forgetHurt(game, uid) { if (game.tallyHurt) delete game.tallyHurt.by[uid]; } // combat damage hit it too
// `o` left the battlefield for a graveyard or exile (zones.js). was: its characteristics then; now: its new uid.
export function noteGone(game, o, was, { now = null, sacrifice = false } = {}) {
  const a = actingIn(game), hurt = game.tallyHurt?.turn === (game.turn?.number ?? 0) ? game.tallyHurt.by[o.uid] : null;
  forgetHurt(game, o.uid);
  let pid = null, id = null;
  if (a) {
    if (FLICKER.has(a.kind) && !o.token) return;
    pid = a.ctx.controller; id = cardOf(game, sourceOf(game, a.ctx));
  } else if (hurt && !sacrifice && ((was?.creature && was.toughness != null && (o.damage || 0) >= was.toughness) || o.deathtouched
    || (o.loyaltySet && !(o.counters.loyalty > 0)) || (o.defenseSet && !(o.counters.defense > 0)))) ({ pid, ...id } = hurt);
  if (!real(game, pid) || pid === o.controller) return;
  const c = line(game, pid, id);
  if (!c) return;
  c.removed++;
  if (a && now) a.gone.set(now, c);
}
// Exiled and returned by the same effect: it wasn't removed after all.
export function noteBack(game, uid) { const a = actingIn(game), c = a?.gone.get(uid); if (c) { c.removed--; a.gone.delete(uid); } }
export function noteCountered(game, ctx, spell) {
  if (!real(game, ctx?.controller) || spell.controller === ctx.controller) return;
  tallyOf(game, ctx.controller).countersWon++;
  if (real(game, spell.controller)) tallyOf(game, spell.controller).countersLost++;
  const c = line(game, ctx.controller, cardOf(game, sourceOf(game, ctx)));
  if (c) c.countered++;
}
export function noteLife(game, p, gained = 0) {
  if (!real(game, p.id)) return;
  const t = tallyOf(game, p.id);
  t.gained += gained;
  t.topLife = Math.max(t.topLife, p.life);
}
// Does this script counter a spell? Of a modal spell being cast, only the modes chosen count (effects.js withModes).
export const isCounterspell = (script) => /"counter(Unless|ThenTokens)?":/.test(JSON.stringify(script?.spell || script?.modes || null));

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
// Each player's numbers, for the results screen. Called once, as the game ends: life gained by whatever ended it is
// counted here, since nothing looks at life totals again (triggers.js track).
export function totals(game) {
  for (const p of game.players) if (p.lastLife != null && game.tally?.[p.id]) {
    const t = game.tally[p.id];
    t.gained += Math.max(0, p.life - p.lastLife); t.topLife = Math.max(t.topLife, p.life); p.lastLife = p.life;
  }
  delete game.tallyHurt;
  return Object.fromEntries(game.players.map((p) => {
    const { cards, colours, ...t } = game.tally?.[p.id] || blank();
    return [p.id, t];
  }));
}
