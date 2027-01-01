// The table for the tests of the newest precons' cards (loaded*.test.js): their real text, from fixtures/loaded-cards.json
// (made from the Scryfall index), widen-table.js's short words and a few more.
import assert from 'node:assert/strict';
import { afterEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { widenTable } from './widen-table.js';
import { twoFaced } from './helpers.js';
import { castableFor } from '../server/game/mana.js';

const rows = JSON.parse(readFileSync(new URL('./fixtures/loaded-cards.json', import.meta.url), 'utf8'));
const nameOf = (r) => (Array.isArray(r) ? r[0] : r.faces.map((f) => f[0]).join(' // '));
export const LOADED = rows.map(nameOf);
export const real = (names) => [...new Map(names.map((n, i) => {
  const r = rows.find((x) => nameOf(x) === n || (!Array.isArray(x) && x.faces.some((f) => f[0] === n)));
  if (!r) throw new Error(`${n} is not in loaded-cards.json`);
  return Array.isArray(r) ? r : twoFaced(r.layout, [...r.faces[0].slice(0, 5), r.keywords], r.faces[1], 700 + i);
}).map((c) => [Array.isArray(c) ? c[0] : c.name, c])).values()];
// plain cards the tests play with, in every deck
const PLAIN = [
  ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Rune', '{W}', 'Enchantment', ''], ['Mend', '{W}', 'Sorcery', 'You gain 3 life.'], ['Peek', '{U}', 'Instant', 'Draw a card.'],
  ['Hero', '{1}{W}', 'Legendary Creature — Human', '', '2/2'], ['Pinger', '{1}{U}', 'Creature — Wizard', '{U}, {T}: Draw a card.', '1/1'], ['Wall', '{W}', 'Creature — Wall', '', '0/7'], ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'],
  ['Walker', '{3}{U}', 'Legendary Planeswalker — Jace', '+1: Draw a card.', '4', []], ['Rot', '{B}', 'Sorcery', 'Put a -1/-1 counter on target creature.'],
];
export const PLAINS = ['Bear', 'Giant', 'Bolt', 'Study', 'Rock', 'Blue Bird', 'Elf Mite', 'Zed', 'Vamp', 'Mage', 'Tank', 'Golem', 'Blade', 'Aegis', 'Forest Test', 'Plains', 'Nope', 'Bulk', 'Leech', 'Oops', ...PLAIN.map((x) => x[0])];
export function loadedTable(cards, more = []) {
  const t = widenTable([...real(cards), ...PLAIN], more), extra = more.map((m) => m[0]);
  const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };
  const trim = (x) => { for (const p of x.g.players) for (const u of x.mine(p, 'hand').slice(0, -6)) if (x.mine(p, 'hand').length > 6) act(x, p, { type: 'move', uid: u, to: 'library' }); };
  let last = null;
  if (process.env.LASTEV) afterEach((c) => { if (last && (c.passed === false || c.error)) console.log(`EV ${last.g.turn.step} ${last.g.events.slice(-7).map((e) => e.text).join(' ¦ ')} ¦¦ ${last.g.choices.map((q) => `${q.prompt} [${q.options.map((o) => o.label)}]`).join(' ¦ ')}`); last = null; }); // what a failing test had just done
  const me = { ...t, act,
    start: (names, opts) => t.start([...names, ...PLAINS, ...extra], { copies: 8, ...opts }),
    energy: (x, p, n) => { const q = x.g.playerById(p.id); if (n != null) q.counters = { ...(q.counters || {}), energy: n }; return q.counters?.energy || 0; },
    grave: (x, p, ...ns) => ns.map((n) => x.dead(p, n)),
    pt: (x, u) => [x.ch(u).power, x.ch(u).toughness].join('/'),
    minus: (x, u) => x.o(u).counters?.['-1/-1'] || 0,
    hand: (x, p) => x.mine(p, 'hand').length,
    has: (x, u, k) => x.ch(u).keywords.has(k),
    alive: (x, u) => x.o(u)?.zone === 'battlefield',
    face: (x, p, u, i = 0) => castableFor(x.g, p.id)[u]?.[i],
    exiled: (x, n) => x.g.zones.exile.find((u) => x.g.cardName(x.o(u)) === n),
    stack: (x, p, ...ns) => { const lib = x.mine(p, 'library'), used = []; for (const n of ns) { const u = lib.find((v) => x.g.cardName(x.o(v)) === n && !used.includes(v)); assert.ok(u, `${n} in the library`); used.push(u); } lib.splice(0, lib.length, ...used, ...lib.filter((u) => !used.includes(u))); },
    // cast and still on the stack
    put: (x, p, n, extra2 = {}) => { const uid = extra2.uid || x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'cast', ...extra2, uid }); return x.g.zones.stack.at(-1); },
    // finish a scry or a surveil, the cards left where they are
    peeked: (x) => { let n = 0; for (const p of x.g.players) { const pk = p.peek; if (pk?.resume) { n = (pk.uids || pk.cards).length; act(x, p, { type: 'peekDone', top: pk.uids || pk.cards }); } } return n; },
    // answer whatever is asked with its first answers until nothing is
    yes: (x, f = (c) => c.options.slice(0, Math.max(1, c.min ?? 1)).map((o) => o.value)) => { for (let i = 0; i < 30 && x.g.choices.length; i++) { const c = x.g.choices[0]; x.g.act(c.pid, { type: 'choose', id: c.id, values: f(c) }); x.s(); } },
    step: (x, to) => { for (let i = 0; i < 12; i++) { t.step(x, to); if (x.g.turn.step === to || !x.g.choices.length) return; me.yes(x); } }, // answering what comes up on the way
    nextTurn: (x) => { trim(x); t.nextTurn(x); },
    myTurn: (x, p) => { do { me.nextTurn(x); me.yes(x); } while (x.g.turn.active !== p.id); me.step(x, 'main1'); },
    emptyHand: (x, p) => { for (const u of [...x.mine(p, 'hand')]) act(x, p, { type: 'move', uid: u, to: 'library' }); },
    // a table with these cards in every deck: { x, a, b, … }
    one: (n, opts) => { const x = me.start([].concat(n), opts); last = x; return { x, ...x }; },
    ctr: (x, u, k = '+1/+1') => x.o(u).counters[k] || 0,
    uidOf: (x, p, n) => x.mine(p, 'hand').find((u) => x.g.cardName(x.o(u)) === n) || x.toHand(x.g, p.id, n),
    // answer the first question with the options whose label fits
    pickLabel: (x, ...res) => { const c = x.g.choices[0]; assert.ok(c, `a question for ${res}`); x.g.act(c.pid, { type: 'choose', id: c.id, values: res.map((re) => { const o = c.options.find((q) => re.test(q.label)); assert.ok(o, `${re} among ${c.options.map((q) => q.label)}`); return o.value; }) }); x.s(); },
    asked: (x) => x.g.choices.length,
    // attack with these and let it all happen, answering with first answers
    swing: (x, p, uids, at) => { x.attack(p, uids, at); for (let i = 0; i < 30 && !['endCombat', 'main2'].includes(x.g.turn.step); i++) { me.yes(x); me.peeked(x); x.hit(); } },
    mana: (x, p) => x.g.playerById(p.id).manaPool,
    says: (x, re) => x.g.events.some((e) => re.test(e.text || '')) };
  return me;
}
