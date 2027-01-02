// The table for the tests of the most-played cards (widen.test.js, widen2.test.js): a game with the named cards in both decks, plenty of
// mana, plain cards to play them with, and short words for what a test does.
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { activatedOf } from '../server/game/triggers.js';
import { moveObject } from '../server/game/zones.js';

const FAKES = [
  ['Rainbow', '', 'Land', '{T}: Add one mana of any color.'], ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Giant', '{4}{R}', 'Creature — Giant', '', '5/5'],
  ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Study', '{R}', 'Sorcery', 'Draw two cards.'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'],
  ['Blue Bird', '{U}', 'Creature — Bird', '', '1/1'], ['Elf Mite', '{G}', 'Creature — Elf', '', '1/1'], ['Zed', '{B}', 'Creature — Zombie', '', '2/2'], ['Vamp', '{B}', 'Creature — Vampire', '', '2/2'],
  ['Mage', '{U}', 'Creature — Wizard', '', '1/1'], ['Rex', '{3}{G}', 'Creature — Dinosaur', '', '4/3'], ['Tank', '{2}', 'Artifact — Vehicle', 'Crew 4 (Tap any number of creatures you control with total power 4 or more: This Vehicle becomes an artifact creature until end of turn.)', '4/4', ['Crew']],
  ['Golem', '{2}', 'Artifact Creature — Golem', '', '3/3'], ['Blade', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nEquip {1}', null, ['Equip']], ['Aegis', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.', null, ['Enchant']],
  ['Goon', '{B}', 'Creature — Human Villain', '', '1/1'], ['Forest Test', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Plains', '', 'Basic Land — Plains', '({T}: Add {W}.)'], ['Swamp Test', '', 'Land — Swamp', '({T}: Add {B}.)'],
  ['Augury', '{1}{U}', 'Sorcery', 'Draw two cards.\nForetell {U} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)', null, ['Foretell']],
  ['Nope', '{U}', 'Instant', 'Counter target spell.'], ['Bulk', '{R}', 'Sorcery', 'Put two +1/+1 counters on target creature.'], ['Leech', '{B}', 'Sorcery', 'Target player loses 3 life.'], ['Oops', '{R}', 'Sorcery', 'Discard a card.'],
];
export function widenTable(real, more = []) {
  const db = dbWith([...real, ...FAKES, ...more]);
  const plus = (o) => o.counters?.['+1/+1'] || 0;
  const start = (names, { lands = 8, n = 2, copies = 4 } = {}) => {
    const t = table({ ...Object.fromEntries(names.map((x) => [x, copies])), Bear: 4, Bolt: 4, Rainbow: 60 }, db), x = t.playing(n), { g } = x;
    // all but the last straight there, for speed (table.js toHand)
    for (const p of g.players) for (let i = 0; i < lands - 1; i++) { const u = t.toHand(g, p.id, 'Rainbow'); const { obj } = moveObject(g, g.objects.get(u), 'battlefield', { by: null, quiet: true }); obj.summoningSick = false; }
    if (lands) for (const p of g.players) t.put(g, p.id, 'Rainbow'); // a real move settles the quiet ones
    const s = () => { for (let i = 0; i < 8; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
    s();
    const o = (u) => g.objects.get(u);
    const me = { ...t, ...x, s, o, mine: (p, z) => g.zones.byPlayer[p.id][z], ch: (u) => characteristics(g, o(u)), plus: (u) => plus(o(u)),
      on(p, name) { const u = t.put(g, p.id, name); s(); return u; },
      dead(p, name) { g.act(p.id, { type: 'move', uid: t.toHand(g, p.id, name), to: 'graveyard', free: true }); s(); return g.zones.byPlayer[p.id].graveyard.at(-1); },
      play(p, name, extra) { t.cast(g, p.id, name, extra); s(); },
      say(...values) { const c = g.choices[0]; assert.ok(c, `a question for ${values}`); g.act(c.pid, { type: 'choose', id: c.id, values: values.map((v) => c.options.find((q) => q.value === v || q.label === v)?.value ?? v) }); s(); return c; },
      attack(p, uids, at, blocks = []) {
        for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); s(); }
        for (const uid of uids) g.act(p.id, { type: 'attack', uid, target: at.id });
        g.act(p.id, { type: 'declareAttackers' }); s();
        me.blocks = [at, blocks];
      },
      // the declared blocks, then on to the end of combat
      hit() {
        const [at, blocks] = me.blocks;
        for (let i = 0; i < 30 && !['endCombat', 'main2'].includes(g.turn.step) && !g.choices.length; i++) {
          if (g.turn.step === 'blockers' && !g.combat?.blocksDone?.includes(at.id)) { for (const [uid, attacker] of blocks) g.act(at.id, { type: 'block', uid, attacker }); g.act(at.id, { type: 'declareBlockers' }); } else if (!g.priority) g.act(g.turn.active, { type: 'nextStep' });
          s();
        }
      },
      fight(p, uids, at, blocks) { me.attack(p, uids, at, blocks); me.hit(); } };
    return me;
  };


  const idx = (x, u, re) => activatedOf(x.g, x.o(u)).findIndex((a) => re.test(a.text));
  // activate the ability of `u` whose text fits
  const use = (x, p, u, re, extra = {}) => { const index = idx(x, u, re); assert.ok(index >= 0, `ability ${re}`); x.g.act(p.id, { type: 'activate', uid: u, index, ...extra }); x.s(); };
  const life = (x, p) => x.g.playerById(p.id).life;
  const toks = (x, name) => x.g.zones.battlefield.map((u) => x.o(u)).filter((o) => o.token && x.ch(o.uid).name === name);
  const field = (x, p, name) => x.g.zones.battlefield.filter((u) => x.o(u).controller === p.id && x.ch(u).name === name);
  const kill = (x, p, u) => { x.g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); x.s(); };
  const names = (x, p, z) => x.mine(p, z).map((u) => x.g.cardName(x.o(u)));
  // down to seven cards, so the turn can end
  const shrink = (x) => { const p = x.g.turn.active; while (x.g.turn.step === 'cleanup' && !x.g.choices.length && x.g.zones.byPlayer[p].hand.length > 7) x.g.act(p, { type: 'move', uid: x.g.zones.byPlayer[p].hand[0], to: 'graveyard' }); };
  const step = (x, to) => { for (let i = 0; i < 40 && ![to, ...(to === 'end' ? ['cleanup'] : [])].includes(x.g.turn.step) && !x.g.choices.length; i++) { if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'nextStep' }); x.s(); } };
  const nextTurn = (x) => { const n = x.g.turn.number; for (let i = 0; i < 60 && x.g.turn.number === n; i++) { shrink(x); if (x.g.choices.length) { const c = x.g.choices[0]; x.g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min).map((v) => v.value) }); } else if (!x.g.priority) x.g.act(x.g.turn.active, { type: 'endTurn' }); x.s(); } };
  const inCommand = (x, p, name) => { const o = x.o(x.toHand(x.g, p.id, name)); o.isCommander = true; o.commanderId = o.uid; const { obj } = moveObject(x.g, o, 'command', { by: null }); obj.isCommander = true; x.s(); return obj.uid; };
  const pool = (x, p) => Object.fromEntries(Object.entries(x.g.playerById(p.id).manaPool).filter(([, n]) => n > 0));
  const stops = (x, fn, re) => assert.throws(fn, (e) => re.test(e.message));
  return { db, start, idx, use, life, toks, field, kill, names, shrink, step, nextTurn, inCommand, pool, stops, plus };
}
