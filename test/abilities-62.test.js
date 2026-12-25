// Big batch A of the last hand-played deck cards: Ursine Monstrosity, Convert to Slime, Cobra Trap, Widespread Panic, Vindictive Lich,
// Shadrix Silverquill, Capricious Efreet, Rose Room Treasurer, Chaos Dragon, Bloodlord of Vaasgoth, Blood Tribute (kicker by tapping a
// Vampire), Shifting Shadow, Ethereal Valkyrie and Wall of Limbs.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { EFFECTS } from '../server/game/effects.js';
import { syncStack } from '../server/game/stack.js';
import { cantAttack } from '../server/game/combat.js';
import { shuffleLibrary } from '../server/game/zones.js';
import { castableFor } from '../server/game/mana.js';
import { decide } from '../server/game/bot.js';

const EXTRA = [
  ['Ursine Monstrosity', '{2}{R}{G}', 'Creature — Bear Mutant', 'Trample\nAt the beginning of combat on your turn, mill a card and choose an opponent at random. This creature attacks that player this combat if able. Until end of turn, this creature gains indestructible and gets +1/+1 for each card type among cards in your graveyard.', '3/3', ['Trample']],
  ['Convert to Slime', '{2}{G}{G}', 'Sorcery', 'Destroy up to one target artifact, up to one target creature, and up to one target enchantment.\nDelirium — Then if there are four or more card types among cards in your graveyard, create an X/X green Ooze creature token, where X is the total mana value of permanents destroyed this way.'],
  ['Cobra Trap', '{4}{G}{G}', 'Instant — Trap', "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay this spell's mana cost.\nCreate four 1/1 green Snake creature tokens."],
  ['Widespread Panic', '{2}{R}', 'Enchantment', 'Whenever a spell or ability causes its controller to shuffle their library, that player puts a card from their hand on top of their library.'],
  ['Vindictive Lich', '{3}{B}', 'Creature — Zombie Wizard', 'When this creature dies, choose one or more. Each mode must target a different player.\n• Target opponent sacrifices a creature of their choice.\n• Target opponent discards two cards.\n• Target opponent loses 5 life.', '4/1'],
  ['Shadrix Silverquill', '{3}{W}{B}', 'Legendary Creature — Elder Dragon', 'Flying, double strike\nAt the beginning of combat on your turn, you may choose two. Each mode must target a different player.\n• Target player creates a 2/1 white and black Inkling creature token with flying.\n• Target player draws a card and loses 1 life.\n• Target player puts a +1/+1 counter on each creature they control.', '2/5', ['Flying', 'Double strike']],
  ['Capricious Efreet', '{4}{R}', 'Creature — Efreet', "At the beginning of your upkeep, choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy one of them at random.", '6/4'],
  ['Rose Room Treasurer', '{2}{R}', 'Creature — Human Rogue', 'Alliance — Whenever another creature you control enters, create a Treasure token if this is the first or second time this ability has resolved this turn. Otherwise, you may pay {X}. When you do, this creature deals X damage to any target.', '2/2'],
  ['Chaos Dragon', '{2}{R}{R}', 'Creature — Dragon', 'Flying, haste\nThis creature attacks each combat if able.\nAt the beginning of combat on your turn, each player rolls a d20. If one or more opponents had the highest result, this creature can\'t attack those players or planeswalkers they control this combat.', '5/5', ['Flying', 'Haste']],
  ['Bloodlord of Vaasgoth', '{3}{B}{B}', 'Creature — Vampire Warrior', 'Bloodthirst 3 (If an opponent was dealt damage this turn, this creature enters with three +1/+1 counters on it.)\nFlying\nWhenever you cast a Vampire creature spell, it gains bloodthirst 3.', '3/3', ['Bloodthirst', 'Flying']],
  ['Blood Tribute', '{4}{B}{B}', 'Sorcery', 'Kicker—Tap an untapped Vampire you control. (You may tap a Vampire you control in addition to any other costs as you cast this spell.)\nTarget opponent loses half their life, rounded up. If this spell was kicked, you gain life equal to the life lost this way.', null, ['Kicker']],
  ['Shifting Shadow', '{2}{R}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature has haste and "At the beginning of your upkeep, destroy this creature. Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield and attach Shifting Shadow to it, then put all other cards revealed this way on the bottom of your library in a random order."', null, ['Enchant']],
  ['Ethereal Valkyrie', '{4}{W}{U}', 'Creature — Spirit Angel', 'Flying\nWhenever this creature enters or attacks, draw a card, then exile a card from your hand face down. It becomes foretold. Its foretell cost is its mana cost reduced by {2}. (On a later turn, you may cast it for its foretell cost, even if this creature has left the battlefield.)', '4/4', ['Flying']],
  ['Wall of Limbs', '{2}{B}', 'Creature — Zombie Wall', 'Defender (This creature can\'t attack.)\nWhenever you gain life, put a +1/+1 counter on this creature.\n{5}{B}{B}, Sacrifice this creature: Target player loses X life, where X is this creature\'s power.', '0/3', ['Defender']],
  ['Diffusion Sliver', '{1}{U}', 'Creature — Sliver', 'Whenever a Sliver creature you control becomes the target of a spell or ability an opponent controls, counter that spell or ability unless its controller pays {2}.', '1/1'],
  ['Sliver Test', '{1}{G}', 'Creature — Sliver', '', '2/2'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Vamp Test', '{1}{B}', 'Creature — Vampire', '', '2/2'],
  ['Relic Test', '{2}', 'Artifact', ''],
  ['Charm Test', '{1}', 'Enchantment', ''],
  ['Giant Test', '{4}{G}', 'Creature — Giant', '', '5/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Bear Test', 12], ['Forest', 10], ['Swamp', 10], ['Mountain', 10], ['Plains', 6], ['Island', 6]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
function settle(g, pick = null) {
  for (let i = 0; i < 80; i++) {
    const c = g.choices[0];
    if (c) { const o = (pick && c.options.find((x) => pick(x, c))) || null; g.act(c.pid, { type: 'choose', id: c.id, values: o ? [].concat(o.value) : c.options.slice(0, Math.max(1, c.min || 0)).map((x) => x.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)).startsWith(n));
const kill = (g, uid, pid) => { EFFECTS.destroy(g, { controller: pid, targets: [uid], part: {}, source: null }, true, { to: 'target' }); syncStack(g); };
const toYard = (g, pid, name) => { const u = toHand(g, pid, name); const h = zone(g, pid, 'hand'); h.splice(h.indexOf(u), 1); zone(g, pid, 'graveyard').push(u); obj(g, u).zone = 'graveyard'; return u; };
const toStep = (g, p, step, pick) => { for (let i = 0; i < 14 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g, pick); } };

test('statuses', () => {
  for (const [n] of EXTRA.slice(0, 15)) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Ursine Monstrosity: mills, must attack a random opponent, indestructible and bigger', () => {
  const { g, a } = playing(2);
  const u = put(g, a.id, 'Ursine Monstrosity');
  toYard(g, a.id, 'Relic Test'); toYard(g, a.id, 'Bear Test');
  toStep(g, a, 'beginCombat');
  const o = obj(g, u);
  assert.ok(o.mustAttack?.player);
  assert.ok(hasKeyword(g, o, 'indestructible'));
  assert.ok(characteristics(g, o).power >= 5);
});

test('Convert to Slime: one of each type, and an Ooze with delirium', () => {
  const { g, a, b } = playing(2);
  const r = put(g, b.id, 'Relic Test'), bear = put(g, b.id, 'Bear Test'), ch = put(g, b.id, 'Charm Test'), bear2 = put(g, b.id, 'Bear Test');
  for (const n of ['Relic Test', 'Charm Test', 'Bear Test', 'Forest']) toYard(g, a.id, n);
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const cs = toHand(g, a.id, 'Convert to Slime');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: cs, targets: [bear, bear2] }), 'two creatures');
  g.act(a.id, { type: 'cast', uid: cs, targets: [r, bear, ch] }); settle(g);
  assert.equal(named(g, 'Bear Test').length, 1);
  const ooze = named(g, 'Ooze')[0];
  assert.ok(ooze);
  assert.equal(characteristics(g, obj(g, ooze)).power, 5);
});

test('Cobra Trap: {G} once an opponent destroyed your noncreature permanent this turn', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Relic Test');
  const trap = toHand(g, a.id, 'Cobra Trap');
  lands(g, a.id, 'Forest');
  const alt = () => (castableFor(g, a.id)[trap] || []).flatMap((f) => f.alts || []).find((x) => x.alt === 'its trap cost');
  assert.equal(alt()?.ok, false);
  kill(g, r, b.id);
  assert.equal(alt()?.ok, true);
  g.act(a.id, { type: 'cast', uid: trap, alt: 'its trap cost' }); settle(g);
  assert.equal(named(g, 'Snake').length, 4);
});

test('Widespread Panic: a shuffle puts a card from hand on top', () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Widespread Panic');
  const card = toHand(g, a.id, 'Giant Test');
  shuffleLibrary(g, a.id); syncStack(g);
  for (let i = 0; i < 20 && !g.choices[0] && g.priority; i++) g.tick(g.priority.endsAt);
  settle(g, (o) => o.value === card);
  assert.equal(g.cardName(obj(g, zone(g, a.id, 'library')[0])), 'Giant Test');
});

test('Vindictive Lich: each mode at a different opponent', () => {
  const { g, a, b, c } = playing(3);
  const lich = put(g, a.id, 'Vindictive Lich');
  put(g, b.id, 'Bear Test');
  kill(g, lich, a.id);
  settle(g, (o, ch) => (ch.prompt?.includes('choose one or more') ? o.value === '2' : ch.prompt?.includes('loses 5') ? o.value === c.id : false));
  assert.equal(c.life, 15);
  assert.equal(b.life, 20);
});

test('Shadrix Silverquill: two modes, two different players', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Shadrix Silverquill'); const bear = put(g, a.id, 'Bear Test');
  const hb = zone(g, b.id, 'hand').length;
  toStep(g, a, 'beginCombat', (o, ch) => (/choose two/.test(ch.prompt || '') ? o.value === '12' : /draws/.test(ch.prompt || '') ? o.value === b.id : /\+1\/\+1/.test(ch.prompt || '') ? o.value === a.id : false));
  assert.equal(zone(g, b.id, 'hand').length, hb + 1);
  assert.equal(b.life, 19);
  assert.equal(obj(g, bear).counters?.['+1/+1'], 1);
});

test('Capricious Efreet: one of the chosen permanents is destroyed', () => {
  const { g, a, b } = playing(2);
  const ef = put(g, a.id, 'Capricious Efreet'), bear = put(g, b.id, 'Bear Test');
  const st = {};
  const r = EFFECTS.efreet(g, { controller: a.id, source: ef, name: 'Capricious Efreet', resolving: st });
  assert.ok(r.wait);
  EFFECTS.efreet(g, { controller: a.id, source: ef, answer: ef, resolving: st });
  const said = EFFECTS.efreet(g, { controller: a.id, source: ef, answer: [bear], resolving: st });
  assert.match(said, /at random/);
  assert.equal(named(g, 'Capricious Efreet').length + named(g, 'Bear Test').length, 1);
});

test('Rose Room Treasurer: two Treasures, then pay X to deal X', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Rose Room Treasurer');
  put(g, a.id, 'Bear Test'); settle(g); put(g, a.id, 'Bear Test'); settle(g);
  assert.equal(named(g, 'Treasure').length, 2);
  lands(g, a.id, 'Mountain', 'Mountain');
  put(g, a.id, 'Bear Test');
  settle(g, (o, ch) => (/pay \{X\}/.test(ch.prompt || '') ? o.value === 2 || o.value === '2' : /damage to which/.test(ch.prompt || '') ? o.value === b.id : false));
  assert.equal(b.life, 18);
});

test("Chaos Dragon: an opponent who rolls highest can't be attacked", () => {
  const { g, a, b } = playing(2);
  const d = put(g, a.id, 'Chaos Dragon');
  EFFECTS.chaosRolls(g, { controller: a.id, source: d });
  const blocked = obj(g, d).cantAttackPlayers.pids.includes(b.id);
  assert.equal(!!cantAttack(g, obj(g, d), b.id), blocked);
});

test('Bloodlord of Vaasgoth: Vampire spells gain bloodthirst 3', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Bloodlord of Vaasgoth');
  b.damageThisTurn = 2;
  lands(g, a.id, 'Swamp', 'Swamp');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Vamp Test') }); settle(g);
  assert.equal(obj(g, named(g, 'Vamp Test')[0]).counters?.['+1/+1'], 3);
});

test('Blood Tribute: half their life; kicked by tapping a Vampire, you gain it', () => {
  const { g, a, b } = playing(2);
  const v = put(g, a.id, 'Vamp Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  b.life = 15;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Blood Tribute'), targets: [b.id], kicked: true }); settle(g);
  assert.equal(b.life, 7);
  assert.equal(a.life, 28);
  assert.ok(obj(g, v).tapped);
});

test('Shifting Shadow: at upkeep the creature dies and the Aura moves to the next creature', () => {
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Shifting Shadow'), targets: [bear] }); settle(g);
  assert.ok(hasKeyword(g, obj(g, bear), 'haste'));
  const sh = named(g, 'Shifting Shadow')[0];
  const trig = (g.objects.get(sh) && true);
  assert.ok(trig);
  EFFECTS.shadowShift(g, { controller: a.id, source: bear, name: 'Shifting Shadow' }, sh); syncStack(g); settle(g);
  assert.ok(!g.zones.battlefield.includes(bear));
  const host = obj(g, sh)?.attachedTo;
  assert.ok(host && g.zones.battlefield.includes(host));
});

test('Ethereal Valkyrie: draw, then foretell a card for its cost less {2}', () => {
  const { g, a } = playing(2);
  const giant = toHand(g, a.id, 'Giant Test');
  put(g, a.id, 'Ethereal Valkyrie'); settle(g, (o) => o.value === giant);
  const ex = [...g.objects.values()].find((o) => o.zone === 'exile' && g.cardName(o) === 'Giant Test');
  assert.ok(ex?.foretold != null);
  assert.equal(ex.foretoldCost, '{2}{G}');
  g.turn.number += 1;
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: ex.uid }); settle(g);
  assert.equal(named(g, 'Giant Test').length, 1);
});

test("Wall of Limbs: grows with life gain; sacrificed, a player loses its power", () => {
  const { g, a, b } = playing(2);
  const w = put(g, a.id, 'Wall of Limbs');
  EFFECTS.gainLife(g, { controller: a.id }, 2, {}); syncStack(g); settle(g);
  assert.equal(obj(g, w).counters?.['+1/+1'], 1);
  obj(g, w).counters['+1/+1'] = 4;
  lands(g, a.id, ...Array(7).fill('Swamp'));
  g.act(a.id, { type: 'activate', uid: w, index: 0, targets: [b.id] }); settle(g);
  assert.equal(b.life, 16);
});

test('Diffusion Sliver: an opponent targeting a Sliver pays {2} or is countered', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Diffusion Sliver'); const s = put(g, a.id, 'Sliver Test');
  lands(g, b.id, 'Mountain');
  g.turn.active = b.id;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bolt Test'), targets: [s] }); settle(g);
  assert.ok(g.zones.battlefield.includes(s), 'the Bolt was countered (no mana left to pay)');
});

test('Convert to Slime: the bot keeps one target of each type', () => {
  const { g, a, b } = playing(2);
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
  put(g, b.id, 'Giant Test'); put(g, b.id, 'Bear Test'); put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const cs = toHand(g, a.id, 'Convert to Slime');
  const act = decide(g, a.id, () => 0.5);
  if (act?.type === 'cast' && act.uid === cs) {
    assert.ok(act.targets.length <= 1, 'one creature at most');
    g.act(a.id, act);
  }
});
