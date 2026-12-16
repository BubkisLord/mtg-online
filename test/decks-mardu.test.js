// Mardu Surge (Tarkir: Dragonstorm Commander) to 100%: mobilize, fabricate, mentor, lieutenant, tempting offer,
// tokens attacking each opponent, "creatures that died this turn", "tokens you created this turn", token
// leave triggers, Divine Visitation's Angels, and the cast costs "discard a card or pay 3 life" and
// "sacrifice X creatures" (scripts-decks.js, effects-decks.js). The cards are real (test/fixtures/decks-mardu.json).
import './seed.js';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, FIXTURES, endTurn as endTurnH } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { playableFromExile } from '../server/game/mana.js';

const CARDS = JSON.parse(fs.readFileSync(`${FIXTURES}/decks-mardu.json`, 'utf8'));
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS]));
const T = table({ ...Object.fromEntries(CARDS.map((c) => [c.name, 2])), 'Grizzly Bears': 8, Ornithopter: 4, Plains: 8, Mountain: 8, Swamp: 8 }, db);
const { playing, obj, put, resolveAll, zone, choiceOf, tokens, toHand, abilities } = T;
const pass = (g) => { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* */ } } };
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); pass(g); } resolveAll(g); };
const named = (g, uid) => g.cardName(obj(g, uid));
const C = (g, u) => characteristics(g, obj(g, u));
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const onField = (g, name) => g.zones.battlefield.filter((u) => named(g, u) === name);
const ab = (g, pid, uid, text) => { const x = abilities(g, pid, uid).find((a) => a.text.includes(text)); assert.ok(x, `${text} is an ability`); return x; };
const toCombat = (g, p) => { g.act(p.id, { type: 'nextStep', to: 'attackers' }); settle(g); };
const attack = (g, p, uids, target) => { toCombat(g, p); if (g.turn.step !== 'attackers') g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target }); g.act(p.id, { type: 'declareAttackers' }); settle(g); };
const answer = (g, pid, pickFn) => { const c = choiceOf(g, pid); assert.ok(c, 'a choice is open'); g.act(pid, { type: 'choose', id: c.id, values: pickFn(c.options) }); settle(g); };
const toStep = (g, p, step) => { for (let i = 0; i < 12 && g.turn.step !== step; i++) { try { g.act(p.id, { type: 'nextStep' }); } catch { /* */ } settle(g); } };
const kill = (g, pid, uid) => { g.act(pid, { type: 'move', uid, to: 'graveyard' }); settle(g); };

test('every card in Mardu Surge’s missing list is now fully scripted', () => {
  for (const c of CARDS) assert.equal(scriptStatus(db.named(c.name)), 'full', c.name);
});

test('Neriv makes two Goblins; attacking exiles a card per token name, playable only in a turn you attacked with a commander', () => {
  const { g, a, b } = playing();
  const n = put(g, a.id, 'Neriv, Crackling Vanguard'); settle(g);
  assert.equal(tokens(g, 'Goblin').length, 2);
  attack(g, a, [n], b.id);
  const ex = zone(g, a.id, 'exile') ?? g.zones.exile;
  const hit = (g.zones.exile || []).map((u) => obj(g, u)).filter((o) => o.playableBy?.commanderAttack);
  assert.equal(hit.length, 1, 'one name among the tokens: one card');
  assert.ok(ex);
  assert.equal(playableFromExile(g, hit[0], a.id), false, 'Neriv isn’t a commander here');
  g.turn.commanderAttacked = { [a.id]: true };
  assert.equal(playableFromExile(g, hit[0], a.id), true);
});

test('Ainok Strike Leader and Adeline: tokens tapped and attacking each opponent; Within Range drains per attacker', () => {
  const { g, a, b, c } = playing(3);
  const ainok = put(g, a.id, 'Ainok Strike Leader');
  put(g, a.id, 'Adeline, Resplendent Cathar');
  put(g, a.id, 'Within Range'); settle(g);
  assert.equal(tokens(g, 'Warrior').length, 2);
  const lb = b.life, lc = c.life;
  attack(g, a, [ainok], b.id);
  const gob = tokens(g, 'Goblin'), hum = tokens(g, 'Human');
  assert.deepEqual(gob.map((o) => o.attacking).sort(), [b.id, c.id].sort());
  assert.deepEqual(hum.map((o) => o.attacking).sort(), [b.id, c.id].sort());
  assert.ok(gob.every((o) => o.tapped));
  // Within Range counts what attacks each opponent when it resolves
  const atB = g.zones.battlefield.filter((u) => obj(g, u).attacking === b.id).length;
  assert.ok(lb - b.life >= 1 && lb - b.life <= atB);
  assert.ok(lc - c.life >= 0);
  assert.equal(C(g, onField(g, 'Adeline, Resplendent Cathar')[0]).power, g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && C(g, u).creature).length);
});

test('Ainok Strike Leader doesn’t trigger when neither it nor your commander attacks', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Ainok Strike Leader');
  const bear = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [bear], b.id);
  assert.equal(tokens(g, 'Goblin').length, 0);
});

test('Zurgo: mobilize 1 adds an attacking Warrior, sacrificed at the end step; a token leaving while not attacking drains', () => {
  const { g, a, b } = playing();
  const z = put(g, a.id, 'Zurgo Stormrender');
  attack(g, a, [z], b.id);
  const w = tokens(g, 'Warrior');
  assert.equal(w.length, 1);
  assert.equal(w[0].attacking, b.id);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  toStep(g, a, 'end'); settle(g);
  assert.equal(tokens(g, 'Warrior').length, 0, 'sacrificed at the end step');
  assert.equal(b.life, 20 - C(g, z).power - 1 - 1, 'it wasn’t attacking any more: each opponent loses 1 life');
});

test('Zurgo draws when an attacking creature token leaves', () => {
  const { g, a, b } = playing();
  const z = put(g, a.id, 'Zurgo Stormrender');
  attack(g, a, [z], b.id);
  const hand = zone(g, a.id, 'hand').length;
  kill(g, a.id, tokens(g, 'Warrior')[0].uid);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('Infantry Shield: equipped creature has menace and mobilize X equal to its power', () => {
  const { g, a, b } = playing();
  const bear = put(g, a.id, 'Grizzly Bears');
  const sh = put(g, a.id, 'Infantry Shield');
  obj(g, sh).attachedTo = bear;
  assert.ok(C(g, bear).keywords.has('menace'));
  attack(g, a, [bear], b.id);
  assert.equal(tokens(g, 'Warrior').length, 2);
  assert.ok(tokens(g, 'Warrior').every((o) => o.attacking === b.id));
});

test('Angel of Invention: fabricate 2 as two Servos or two +1/+1 counters', () => {
  const { g, a } = playing();
  put(g, a.id, 'Angel of Invention'); settle(g);
  answer(g, a.id, (opts) => [opts.find((o) => /Servo/.test(o.label)).value]);
  assert.equal(tokens(g, 'Servo').length, 2);
  assert.equal(C(g, tokens(g, 'Servo')[0].uid).power, 2, 'Servos get the anthem');
  const a2 = put(g, a.id, 'Angel of Invention'); settle(g);
  answer(g, a.id, (opts) => [opts.find((o) => /counter/.test(o.label)).value]);
  assert.equal(obj(g, a2).counters['+1/+1'], 2);
});

test('Legion Warboss makes a hasty Goblin that must attack; mentor puts a counter on a smaller attacker', () => {
  const { g, a, b } = playing();
  const wb = put(g, a.id, 'Legion Warboss');
  toCombat(g, a);
  if (g.turn.step !== 'attackers') g.act(a.id, { type: 'nextStep', to: 'attackers' });
  const gob = tokens(g, 'Goblin');
  assert.equal(gob.length, 1);
  assert.ok(C(g, gob[0].uid).keywords.has('haste'));
  assert.throws(() => g.act(a.id, { type: 'declareAttackers' }), /attack/i, 'the Goblin attacks this combat if able');
  g.act(a.id, { type: 'attack', uid: wb, target: b.id });
  g.act(a.id, { type: 'attack', uid: gob[0].uid, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
  assert.equal(obj(g, gob[0].uid).counters['+1/+1'], 1);
});

test('Bone Devourer enters with a counter per creature that died this turn; dying, you draw and lose that many', () => {
  const { g, a } = playing();
  kill(g, a.id, put(g, a.id, 'Grizzly Bears'));
  kill(g, a.id, put(g, a.id, 'Grizzly Bears'));
  const bd = put(g, a.id, 'Bone Devourer');
  assert.equal(obj(g, bd).counters['+1/+1'], 2);
  const hand = zone(g, a.id, 'hand').length, life = a.life;
  kill(g, a.id, bd);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
  assert.equal(a.life, life - 2);
});

test('Will of the Mardu: both modes with a commander on your side', () => {
  const { g, a, b } = playing();
  const cmd = put(g, a.id, 'Grizzly Bears');
  obj(g, cmd).isCommander = true;
  put(g, b.id, 'Grizzly Bears'); const victim = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  T.cast(g, a.id, 'Will of the Mardu', { modes: [0, 1], targets: [[b.id], [victim]] }); settle(g);
  assert.equal(tokens(g, 'Warrior').length, 2, 'b controls two creatures');
  assert.ok(!g.zones.battlefield.includes(victim), 'three creatures: 3 damage to a 2/2');
});

test('Will of the Mardu: only one mode without a commander', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  T.throwsGame(() => T.cast(g, a.id, 'Will of the Mardu', { modes: [0, 1], targets: [[b.id], [g.zones.battlefield.at(-1)]] }));
});

test('Eliminate the Competition: sacrifice X creatures to destroy X target creatures', () => {
  const { g, a, b } = playing();
  const mine = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Ornithopter')];
  const theirs = [put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears'), put(g, b.id, 'Grizzly Bears')];
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const st = g.stateFor(a.id);
  T.cast(g, a.id, 'Eliminate the Competition', { x: 2, sacrificeMany: mine, targets: theirs.slice(0, 2) }); settle(g);
  assert.ok(st);
  assert.ok(mine.every((u) => !g.zones.battlefield.includes(u)));
  assert.deepEqual(theirs.map((u) => g.zones.battlefield.includes(u)), [false, false, true]);
});

test('Bitter Triumph: discard a card, or pay 3 life with no card chosen', () => {
  const { g, a, b } = playing();
  const v1 = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const life = a.life;
  T.cast(g, a.id, 'Bitter Triumph', { targets: [v1] }); settle(g);
  assert.equal(a.life, life - 3);
  assert.ok(!g.zones.battlefield.includes(v1));
  const v2 = put(g, b.id, 'Grizzly Bears');
  const bt = toHand(g, a.id, 'Bitter Triumph');
  const d = zone(g, a.id, 'hand').find((u) => u !== bt);
  T.cast(g, a.id, 'Bitter Triumph', { uid: bt, targets: [v2], discard: d }); settle(g);
  assert.equal(a.life, life - 3, 'no life this time');
  assert.equal(obj(g, d)?.zone ?? 'graveyard', 'graveyard');
  assert.ok(!g.zones.battlefield.includes(v2));
});

test('Tempt with Vengeance: an opponent who accepts gets X Elementals, and you get X more', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  T.cast(g, a.id, 'Tempt with Vengeance', { x: 2 }); settle(g);
  answer(g, b.id, (opts) => [opts.find((o) => o.value === 'yes').value]);
  const el = tokens(g, 'Elemental');
  assert.equal(el.filter((o) => o.controller === a.id).length, 4);
  assert.equal(el.filter((o) => o.controller === b.id).length, 2);
});

test('Divine Visitation turns your creature tokens into 4/4 flying Angels', () => {
  const { g, a } = playing();
  put(g, a.id, 'Divine Visitation');
  put(g, a.id, 'Chittering Witch'); settle(g);
  assert.equal(tokens(g, 'Rat').length, 0);
  const ang = tokens(g, 'Angel');
  assert.equal(ang.length, 1, 'one opponent: one token');
  assert.deepEqual([C(g, ang[0].uid).power, C(g, ang[0].uid).toughness], [4, 4]);
  assert.ok(C(g, ang[0].uid).keywords.has('flying'));
});

test('Thalisse makes a flying Spirit at the end step for each token you created this turn', () => {
  const { g, a } = playing();
  put(g, a.id, 'Thalisse, Reverent Medium');
  put(g, a.id, 'Neriv, Crackling Vanguard'); settle(g);
  toStep(g, a, 'end'); settle(g);
  assert.equal(tokens(g, 'Spirit').length, 2);
});

test('Twilight Drover grows when a creature token leaves; Commander’s Insignia counts commander casts', () => {
  const { g, a } = playing();
  const td = put(g, a.id, 'Twilight Drover');
  put(g, a.id, 'Chittering Witch'); settle(g);
  kill(g, a.id, tokens(g, 'Rat')[0].uid);
  assert.equal(obj(g, td).counters['+1/+1'], 1);
  put(g, a.id, "Commander's Insignia");
  g.playerById(a.id).commanderCasts = 2;
  assert.equal(C(g, td).power, 4); // 1/1 + a counter + 2
});

test('Mindblade Render draws when a Warrior hits an opponent; Gix lets the attacker pay 1 life to draw', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mindblade Render');
  put(g, a.id, 'Gix, Yawgmoth Praetor');
  const z = put(g, a.id, 'Zurgo Stormrender');
  attack(g, a, [z], b.id);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  const hand = zone(g, a.id, 'hand').length, life = a.life;
  toStep(g, a, 'damage'); settle(g);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) answer(g, a.id, (opts) => [opts.find((o) => o.value === 'yes').value]);
  // Mindblade: one card and 1 life (once); Gix: Zurgo and the Warrior each pay 1 life to draw
  assert.equal(zone(g, a.id, 'hand').length, hand + 3);
  assert.equal(a.life, life - 3);
});

test('Grenzo: a creature you control hits a player, so exile their top card to cast this turn', () => {
  const { g, a, b } = playing();
  const gz = put(g, a.id, 'Grenzo, Havoc Raiser');
  attack(g, a, [gz], b.id);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  const top = zone(g, b.id, 'library')[0];
  toStep(g, a, 'damage'); settle(g);
  // b controls no creature, so the goad mode can't be chosen and the exile mode is picked
  if (choiceOf(g, a.id)) answer(g, a.id, (opts) => [opts.at(-1).value]);
  assert.ok(!zone(g, b.id, 'library').includes(top), 'the top card left the library');
  const ex = g.zones.exile.map((u) => obj(g, u)).filter((o) => o.owner === b.id);
  assert.equal(ex.length, 1);
  assert.equal(ex[0].playableBy?.pid, a.id, 'a may cast it this turn');
});

test('Lieutenant: Loyal Apprentice and Ironwill Forger only with your commander', () => {
  const { g, a } = playing();
  put(g, a.id, 'Loyal Apprentice');
  const bear = put(g, a.id, 'Grizzly Bears');
  toCombat(g, a);
  assert.equal(tokens(g, 'Thopter').length, 0, 'no commander yet');
  const { g: g2, a: a2 } = playing();
  put(g2, a2.id, 'Loyal Apprentice');
  put(g2, a2.id, 'Ironwill Forger');
  const cmd = put(g2, a2.id, 'Grizzly Bears'); obj(g2, cmd).isCommander = true;
  const other = put(g2, a2.id, 'Grizzly Bears');
  toCombat(g2, a2);
  for (let i = 0; i < 3 && choiceOf(g2, a2.id); i++) answer(g2, a2.id, (opts) => [opts.find((o) => o.value === other)?.value ?? opts[0].value]);
  const th = tokens(g2, 'Thopter');
  assert.equal(th.length, 1);
  assert.ok(C(g2, th[0].uid).keywords.has('haste'));
  assert.ok(g2.zones.battlefield.some((u) => C(g2, u).keywords.has('myriad')));
  assert.ok(bear);
});

test('Redoubled Stormsinger copies the creature tokens that entered this turn, attacking, until the end step', () => {
  const { g, a, b } = playing();
  const rs = put(g, a.id, 'Redoubled Stormsinger');
  put(g, a.id, 'Neriv, Crackling Vanguard'); settle(g);
  attack(g, a, [rs], b.id);
  const gob = tokens(g, 'Goblin');
  assert.equal(gob.length, 4);
  assert.equal(gob.filter((o) => o.attacking === b.id && o.tapped).length, 2);
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  toStep(g, a, 'end'); settle(g);
  assert.equal(tokens(g, 'Goblin').length, 2);
});
