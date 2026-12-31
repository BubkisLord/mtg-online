// Every card of cards/scripts-loaded*.js, with its real text: it counts as fully automatic, its effects are ones the engine has, and a
// few turns of play with it (cast, its abilities, attacks, every question answered at random) never break the game.
import { SEED, rand } from './seed.js';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { loadedTable, LOADED, PLAINS } from './loaded-table.js';
import { GameError } from '../server/game/engine.js';
import { LOADED_SCRIPTS } from '../server/cards/scripts-loaded.js';
import { scriptStatus } from '../server/cards/status.js';
import { scriptByName } from '../server/cards/registry.js';
import { EFFECT_KINDS } from '../server/game/effects.js';
import { seedRandom } from '../server/game/util.js';
import { FX, IFS, OK } from '../server/game/loaded-kit.js';
import { abilitiesFor } from '../server/game/triggers.js';
import { castableFor } from '../server/game/mana.js';

const only = process.env.CARD ? new RegExp(process.env.CARD) : null, CARDS = LOADED.filter((n) => !only || only.test(n));
const T = loadedTable(CARDS), OPTIONS = new Set(['to', 'mark', 'ifMarked', 'ifNotMarked', 'onlyIf', 'may']);
test('every one of them runs fully', () => {
  const broken = [];
  const walk = (name, list) => { for (const e of list || []) { const k = Object.keys(e).find((x) => !OPTIONS.has(x)); if (!EFFECT_KINDS.includes(k) || (k === 'fx' && !FX[e.fx])) broken.push(`${name}: ${JSON.stringify(e)}`); if (e.reflex) walk(name, e.reflex.do); if (e.oneOf) for (const o of e.oneOf.options) walk(name, o.do); if (e.delayed) walk(name, e.delayed.do); } };
  for (const n of CARDS) {
    const card = T.db.named(n);
    if (scriptStatus(card) !== 'full') broken.push(`${n}: ${scriptStatus(card)}`);
    for (const f of [card.name, ...(card.faces?.length > 1 ? card.faces.map((x) => x.name) : [])]) { const s = scriptByName(f, card) || {}; for (const part of [...(s.spell || []), ...(s.modes || []), ...(s.overload || []), ...(s.triggers || []).flatMap((t) => [t, ...(t.modes || [])]), ...(s.activated || [])]) walk(n, part.do); }
  }
  assert.deepEqual(broken, []);
});

// Words a typing slip would leave silently unread: what a trigger is on, a condition's name, a static's, an ability's
test('their triggers, conditions, statics and costs are ones the engine reads', () => {
  const dir = new URL('../server/game/', import.meta.url), src = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n'), odd = [];
  const word = (n, w, what) => { if (!new RegExp(`\\b${w}\\b`).test(src)) odd.push(`${n}: ${what} ${w}`); };
  const cond = (n, c) => { if (Array.isArray(c)) c.forEach((x) => cond(n, x)); else if (c?.fx) { if (!IFS[c.fx]) odd.push(`${n}: condition ${c.fx}`); } else if (typeof c === 'string') word(n, c, 'condition'); else for (const [k, v] of Object.entries(c || {})) { if (!new RegExp(`\\bc(?:ond)?\\.${k}\\b|\\{ (?:[a-zA-Z, ]+, )?${k}\\b`).test(src)) odd.push(`${n}: condition ${k}`); if (['ability', 'not'].includes(k)) cond(n, v); } };
  for (const n of CARDS) {
    const s = LOADED_SCRIPTS[n] || {};
    for (const t of s.triggers || []) { if (t.on.startsWith('ev:') ? !src.includes(`type: '${t.on.slice(3)}'`) || (t.ok && !OK[t.ok]) : !src.includes(`'${t.on}'`)) odd.push(`${n}: trigger ${t.on}`); cond(n, t.if); }
    for (const t of [...(s.triggers || []), ...(s.spell || []), ...(s.modes || []), ...(s.activated || [])]) for (const e of t.do || []) cond(n, e.onlyIf);
    for (const t of s.static || []) { for (const k of Object.keys(t)) word(n, k, 'static'); cond(n, t.if); }
    for (const t of s.activated || []) { for (const k of Object.keys(t)) word(n, k, 'ability'); cond(n, t.activeIf); }
    for (const k of Object.keys(s)) if (!['plus', 'as'].includes(k)) word(n, k, 'script');
  }
  assert.deepEqual(odd, []);
});

// what the game asks for, at random
const some = (r, list, min, max) => { const n = min + Math.floor(r() * (Math.max(min, max) - min + 1)); return [...list].sort(() => r() - 0.5).slice(0, n); };
// (a pick it refuses, two permanents of one player say: then just one)
const answerAll = (x, r) => { for (let i = 0; i < 60 && x.g.choices.length; i++) { const c = x.g.choices[0]; const say = (n) => x.g.act(c.pid, { type: 'choose', id: c.id, values: some(r, c.options, c.min ?? 1, n).map((o) => o.value) }); if (!attempt(() => say(Math.min(c.max ?? 1, 4)))) say(Math.max(c.min ?? 1, 1)); x.s(); } assert.equal(x.g.choices.length, 0, 'questions end'); };
const attempt = (fn) => { try { fn(); return true; } catch (e) { if (e instanceof GameError) return false; throw e; } };
function play(name, r) {
  const x = T.start([name], { lands: 9, n: 3 }), { g, a, b, c } = x, done = [];
  const settle = () => { x.s(); answerAll(x, r); for (let i = 0; i < 5 && T.peeked(x); i++) answerAll(x, r); };
  for (const p of [a, b, c]) { for (const n of ['Bear', 'Zed', 'Golem', 'Rune']) { x.on(p, n); answerAll(x, r); } for (const n of ['Hero', 'Bolt', 'Rock', 'Isle', 'Vamp']) { x.dead(p, n); answerAll(x, r); } g.playerById(p.id).counters = { ...(g.playerById(p.id).counters || {}), energy: 9 }; }
  const card = T.db.named(name), uid = x.toHand(g, a.id, card.name);
  const inPlay = () => g.zones.battlefield.find((u) => x.o(u)?.card === card.id && !x.o(u).token);
  const land = /\bLand\b/.test(card.faces?.length > 1 ? card.faces[0].type : card.type);
  if (land) { attempt(() => g.act(a.id, { type: 'move', uid, to: 'battlefield', play: true })); settle(); }
  // cast it, every way it can be
  for (const f of castableFor(g, a.id)[uid] || []) {
    if (x.o(uid)?.zone !== 'hand') break;
    const t = f.targets, legal = t?.legal || [];
    const ok = attempt(() => g.act(a.id, { type: 'cast', uid, face: f.face, x: 2, ...(f.modes && { modes: some(r, f.modes.map((_, i) => i), 1, 1) }), ...(t && { targets: some(r, legal, Math.min(legal.length, t.min ?? 1), Math.min(legal.length, t.max ?? 1)) }) }));
    if (ok) done.push('cast');
    settle();
  }
  if (!inPlay() && /\b(Creature|Artifact|Enchantment|Planeswalker|Battle|Land)\b/.test(card.type)) { x.on(a, card.name); settle(); }
  for (let turn = 0; turn < 3; turn++) {
    for (let i = 0; i < 3; i++) for (const p of [a, b]) for (const [u, list] of Object.entries(abilitiesFor(g, p.id))) for (const ab of list) {
      if (x.o(u)?.card !== card.id || !ab.ok) continue;
      const legal = ab.targets || [], targets = legal.length ? some(r, legal, 1, Math.max(1, Math.min(ab.upTo || 1, 2))) : undefined;
      if (attempt(() => g.act(p.id, { type: 'activate', uid: u, index: ab.index, ...(targets && { targets }), ...(ab.hasX && { x: Math.min(2, ab.maxX) }), ...(ab.sacrifice && { sacrifice: some(r, ab.sacrifice.options || ab.sacrifice, 1, 1) }), ...(ab.discard && { discard: some(r, ab.discard.options || ab.discard, 1, 1) }), ...(ab.crew && { crew: ab.crew.creatures.map((q) => q.uid) }) }))) done.push(ab.text);
      settle();
    }
    for (const n of ['Study', 'Bear', 'Bolt', 'Rock']) { if (![...x.mine(a, 'library'), ...x.mine(a, 'hand')].some((q) => g.cardName(x.o(q)) === n)) continue; const u = x.toHand(g, a.id, n); attempt(() => g.act(a.id, { type: 'cast', uid: u, ...(n === 'Bolt' && { targets: [some(r, [b.id, ...g.zones.battlefield.filter((q) => x.ch(q).creature)], 1, 1)[0]] }) })); settle(); }
    for (let i = 0; i < 40 && g.turn.active === a.id && g.turn.step !== 'attackers'; i++) { if (!attempt(() => g.act(a.id, { type: 'nextStep' }))) break; settle(); }
    if (g.turn.step === 'attackers') { for (const u of [...g.zones.battlefield]) if (x.o(u)?.controller === a.id && x.ch(u).creature) attempt(() => g.act(a.id, { type: 'attack', uid: u, target: r() < 0.5 ? b.id : c.id })); if (!attempt(() => g.act(a.id, { type: 'declareAttackers' }))) attempt(() => g.act(a.id, { type: 'declareAttackers', force: true })); settle(); }
    // around the table, back to this player
    for (let i = 0, n = g.turn.number; i < 400 && g.phase === 'playing' && (g.turn.number === n || g.turn.active !== a.id || g.turn.step !== 'main1'); i++) {
      const p = g.turn.active;
      if (g.turn.step === 'blockers' && g.combat?.declared) for (const d of g.combat.defenders) if (!g.combat.blocksDone.includes(d)) { const at = g.zones.battlefield.find((u) => x.o(u).attacking === d), bl = g.zones.battlefield.find((u) => x.o(u).controller === d && x.ch(u).creature && !x.o(u).tapped); if (at && bl) attempt(() => g.act(d, { type: 'block', uid: bl, attacker: at })); if (!attempt(() => g.act(d, { type: 'declareBlockers' }))) attempt(() => g.act(d, { type: 'declareBlockers', force: true })); settle(); }
      if (g.turn.step === 'cleanup') while (g.zones.byPlayer[p].hand.length > 7) g.act(p, { type: 'move', uid: g.zones.byPlayer[p].hand[0], to: 'graveyard' });
      if (!attempt(() => g.act(p, { type: 'nextStep' })) && g.priority) g.tick(g.priority.endsAt);
      settle();
    }
    if (g.phase !== 'playing' || a.lost) break;
    for (const p of [a, b, c]) p.life = Math.max(p.life, 20);
  }
  const odd = g.events.filter((e) => /\[object|NaN|undefined/.test(e.text || '')).map((e) => e.text);
  assert.deepEqual(odd, []);
  for (const u of g.zones.battlefield) { const o = x.o(u), c = x.ch(u); assert.ok(!Number.isNaN(o.damage) && !Object.values(o.counters).some((n) => !(n >= 0)) && !Number.isNaN(c.power) && !Number.isNaN(c.toughness), `${c.name}: ${JSON.stringify([o.damage, o.counters, c.power, c.toughness])}`); }
  return done;
}
// slow (a second a card), so only when asked: PLAY=1 node --test test/loaded-run.test.js (CARD=name for some, GAMES=n, SEED=n)
if (process.env.PLAY || only) for (const name of CARDS) test(`${name} plays`, () => { for (let k = 0; k < (Number(process.env.GAMES) || 1); k++) seedRandom([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2 ** 31, SEED + k)), play(name, rand); });
assert.ok(PLAINS.length);
