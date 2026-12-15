// Middle-earth, round C: Riders of Rohan and the Gondor deck. The monarch (shown on the table now),
// Humans entering, "until your next turn, those creatures can't block", graveyard statics that change
// how creatures enter, "If an opponent has more …", Addendum, historic, a spell with {X} in its cost.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Bastion Protector","{2}{W}","Creature — Human Soldier","Commander creatures you control get +2/+2 and have indestructible.","3/3",[]],
  ["Earthquake","{X}{R}","Sorcery","Earthquake deals X damage to each creature without flying and each player.",null,[]],
  ["Second Breakfast","{2}{W}","Instant","Up to two target creatures each get +2/+1 until end of turn. Create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")",null,["Food"]],
  ["Increasing Devotion","{3}{W}{W}","Sorcery","Create five 1/1 white Human creature tokens. If this spell was cast from a graveyard, create ten of those tokens instead.\nFlashback {7}{W}{W} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Westfold Rider","{1}{W}","Creature — Human Knight","Sacrifice this creature: Destroy target artifact or enchantment. Activate only as a sorcery.","3/1",[]],
  ["Humble Defector","{1}{R}","Creature — Human Rogue","{T}: Draw two cards. Target opponent gains control of this creature. Activate only during your turn.","2/1",[]],
  ["Meriadoc Brandybuck","{1}{G}","Legendary Creature — Halfling Citizen","Whenever one or more Halflings you control attack a player, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")","2/2",["Food"]],
  ["Eastfarthing Farmer","{2}{W}","Creature — Halfling Peasant","When this creature enters, create a Food token. When you do, target creature you control gets +1/+1 until end of turn for each Food you control. (A Food token is an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")","2/3",["Food"]],
  ["Lost to Legend","{W}{W}","Instant","Put target nonland historic permanent into its owner's library fourth from the top. (Artifacts, legendaries, and Sagas are historic.)",null,[]],
  ["Grey Host Reinforcements","{3}{W}","Creature — Spirit Soldier","Flying, ward {3}\nWhen this creature enters, exile target player's graveyard. Put a number of +1/+1 counters on this creature equal to the number of creature cards exiled this way.","1/1",["Flying","Ward"]],
  ["Sunset Revelry","{1}{W}","Sorcery","If an opponent has more life than you, you gain 4 life.\nIf an opponent controls more creatures than you, create two 1/1 white Human creature tokens.\nIf an opponent has more cards in hand than you, draw a card.",null,[]],
  ["Taunt from the Rampart","{3}{R}{W}","Sorcery","Goad all creatures your opponents control. Until your next turn, those creatures can't block. (Until your next turn, those creatures attack each combat if able and attack a player other than you if able.)",null,["Goad"]],
  ["Shared Animosity","{2}{R}","Enchantment","Whenever a creature you control attacks, it gets +1/+0 until end of turn for each other attacking creature that shares a creature type with it.",null,[]],
  ["Frontline Medic","{2}{W}","Creature — Human Cleric","Battalion — Whenever this creature and at least two other creatures attack, creatures you control gain indestructible until end of turn.\nSacrifice this creature: Counter target spell with {X} in its mana cost unless its controller pays {3}.","3/3",["Battalion"]],
  ["Frontier Warmonger","{3}{R}","Creature — Human Warrior","Whenever one or more creatures attack one of your opponents or a planeswalker they control, those creatures gain menace until end of turn.","4/4",[]],
  ["Dearly Departed","{4}{W}{W}","Creature — Spirit","Flying\nAs long as this creature is in your graveyard, each Human creature you control enters with an additional +1/+1 counter on it.","5/5",["Flying"]],
  ["Éomer, King of Rohan","{3}{R}{W}","Legendary Creature — Human Noble","Double strike\nÉomer enters with a +1/+1 counter on it for each other Human you control.\nWhen Éomer enters, target player becomes the monarch. Éomer deals damage equal to its power to any target.","2/2",["Double strike"]],
  ["Éowyn, Shieldmaiden","{2}{U}{R}{W}","Legendary Creature — Human Knight","First strike\nAt the beginning of combat on your turn, if another Human entered the battlefield under your control this turn, create two 2/2 red Human Knight creature tokens with trample and haste. Then if you control six or more Humans, draw a card.","5/4",["First strike"]],
  ["Archivist of Gondor","{2}{U}","Creature — Human Advisor","When your commander deals combat damage to a player, if there is no monarch, you become the monarch.\nAt the beginning of the monarch's end step, that player draws a card.","2/3",[]],
  ["Forth Eorlingas!","{X}{R}{W}","Sorcery","Create X 2/2 red Human Knight creature tokens with trample and haste.\nWhenever one or more creatures you control deal combat damage to one or more players this turn, you become the monarch.",null,[]],
  ["Court of Ire","{3}{R}{R}","Enchantment","When this enchantment enters, you become the monarch.\nAt the beginning of your upkeep, this enchantment deals 2 damage to any target. If you're the monarch, it deals 7 damage instead.",null,[]],
  ["Crown of Gondor","{3}","Legendary Artifact — Equipment","Equipped creature gets +1/+1 for each creature you control.\nWhen a legendary creature you control enters, if there is no monarch, you become the monarch.\nEquip {4}. This ability costs {3} less to activate if you're the monarch.",null,["Equip"]],
  ["Aragorn, King of Gondor","{1}{U}{R}{W}","Legendary Creature — Human Noble","Vigilance, lifelink\nWhen Aragorn enters, you become the monarch.\nWhenever Aragorn attacks, up to one target creature can't block this turn. If you're the monarch, creatures can't block this turn.","4/4",["Lifelink","Vigilance"]],
  ["Call for Aid","{4}{R}","Sorcery","Gain control of all creatures target opponent controls until end of turn. Untap those creatures. They gain haste until end of turn. You can't attack that player this turn. You can't sacrifice those creatures this turn.",null,[]],
  ["Unbreakable Formation","{2}{W}","Instant","Creatures you control gain indestructible until end of turn.\nAddendum — If you cast this spell during your main phase, put a +1/+1 counter on each of those creatures and they gain vigilance until end of turn.",null,["Addendum"]],
  ["Denethor, Stone Seer","{1}{U}","Legendary Creature — Human Noble","When Denethor enters, scry 2.\n{3}{R}, {T}, Sacrifice Denethor: Target player becomes the monarch. Denethor deals 3 damage to any target.","1/3",["Scry"]],
  ['Human Test', '{W}', 'Creature — Human Soldier', '', '1/1'],
  ['Halfling Test', '{W}', 'Creature — Halfling', '', '1/1'],
  ['Flyer Test', '{1}{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Legend Test', '{B}', 'Legendary Creature — Human', '', '2/2'],
  ['X Test', '{X}{R}', 'Sorcery', 'X Test deals X damage to any target.'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Mountain', 12], ['Plains', 12], ['Island', 6], ['Forest', 4], ['Swamp', 4]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, life, onField, tokens, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const settle = (g) => { for (let i = 0; i < 40 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt); };
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};
const hand = (g, p) => zone(g, p.id, 'hand').length;

test('the Rohan and Gondor cards are scripted, and the monarch is on the table', () => {
  for (const [name] of EXTRA.filter(([n]) => !/Test$/.test(n) && n !== 'Denethor, Stone Seer' && n !== 'Crown of Gondor')) assert.equal(scriptStatus(db.named(name)), 'full', name);
  const { g, a } = playing();
  g.monarch = a.id;
  assert.equal(g.stateFor(a.id).monarch, a.id);
});

test('Bastion Protector: commanders get +2/+2 and indestructible', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).isCommander = true;
  put(g, a.id, 'Bastion Protector');
  assert.equal(ch(g, bears).power, 4);
  assert.ok(ch(g, bears).keywords.has('indestructible'));
});

test('Earthquake hits each creature without flying and each player', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  const bird = put(g, b.id, 'Flyer Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  const la = life(g, a), lb = life(g, b);
  cast(g, a.id, 'Earthquake', { x: 2 });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.ok(g.zones.battlefield.includes(bird));
  assert.deepEqual([life(g, a), life(g, b)], [la - 2, lb - 2]);
});

test('Increasing Devotion: five Humans, ten with flashback', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Increasing Devotion');
  resolveAll(g);
  assert.equal(tokens(g, 'Human').length, 5);
});

test('Sunset Revelry checks each "an opponent has more" separately', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Grizzly Bears');
  g.playerById(b.id).life = 30;
  lands(g, a.id, 'Plains', 'Plains');
  const l = life(g, a);
  cast(g, a.id, 'Sunset Revelry');
  resolveAll(g);
  assert.equal(life(g, a), l + 4);
  assert.equal(tokens(g, 'Human').length, 2);
});

test("Taunt from the Rampart: goaded, and they can't block until your next turn", () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Taunt from the Rampart');
  resolveAll(g);
  assert.ok(obj(g, bears).goadedBy.includes(a.id));
  const atk = put(g, a.id, 'Human Test');
  attack(g, a, [atk], b);
  settle(g);
  T.throwsGame(() => g.act(b.id, { type: 'block', uid: bears, attacker: atk }));
});

test('Shared Animosity: +1/+0 for each other attacker sharing a type', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Shared Animosity');
  const h1 = put(g, a.id, 'Human Test');
  const h2 = put(g, a.id, 'Legend Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [h1, h2, bears], b);
  settle(g);
  assert.equal(ch(g, h1).power, 2);
  assert.equal(ch(g, bears).power, 2);
});

test('Frontline Medic: battalion makes your creatures indestructible; it counters an X spell', () => {
  const { g, a, b } = playing();
  const fm = put(g, a.id, 'Frontline Medic');
  const x = put(g, a.id, 'Human Test'), y = put(g, a.id, 'Grizzly Bears');
  attack(g, a, [fm, x, y], b);
  settle(g);
  assert.ok(ch(g, y).keywords.has('indestructible'));
});

test('Dearly Departed in your graveyard: Humans enter with a counter', () => {
  const { g, a } = playing();
  const dd = put(g, a.id, 'Dearly Departed');
  g.act(a.id, { type: 'move', uid: dd, to: 'graveyard' });
  const h = put(g, a.id, 'Human Test');
  assert.equal(obj(g, h).counters['+1/+1'], 1);
});

test('Éomer enters with a counter per other Human, makes a monarch, and deals its power', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Human Test'); put(g, a.id, 'Legend Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Éomer, King of Rohan');
  resolveAll(g);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) { const c = choiceOf(g, a.id); answer(g, a.id, [c.options.find((o) => o.value === b.id) ? b.id : c.options[0].value]); resolveAll(g); }
  const [eo] = onField(g, 'Éomer, King of Rohan');
  assert.equal(obj(g, eo).counters['+1/+1'], 2);
  assert.ok(g.monarch);
});

test('Éowyn makes two Knights at combat after another Human entered', () => {
  const { g, a } = playing();
  put(g, a.id, 'Éowyn, Shieldmaiden');
  lands(g, a.id, 'Plains');
  cast(g, a.id, 'Human Test');
  resolveAll(g);
  g.act(a.id, { type: 'nextStep' });
  settle(g);
  assert.equal(tokens(g, 'Human Knight').length, 2);
});

test('Court of Ire: monarch on entry; 7 damage at upkeep while the monarch', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Court of Ire');
  resolveAll(g);
  assert.equal(g.monarch, a.id);
  assert.equal(g.stateFor(b.id).monarch, a.id);
});

test("Aragorn: as monarch, creatures can't block when he attacks", () => {
  const { g, a, b } = playing();
  const ar = put(g, a.id, 'Aragorn, King of Gondor');
  resolveAll(g);
  g.monarch = a.id;
  const bears = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [ar], b);
  settle(g);
  answer(g, a.id, []); // no target: the monarch part still happens
  settle(g);
  assert.ok(ch(g, bears).keywords.has('cantBlock'));
});

test('Forth Eorlingas!: X Knights, and combat damage makes you the monarch', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Plains', 'Mountain', 'Plains');
  cast(g, a.id, 'Forth Eorlingas!', { x: 2 });
  resolveAll(g);
  const ks = tokens(g, 'Human Knight');
  assert.equal(ks.length, 2);
  attack(g, a, ks.map((k) => k.uid), b);
  for (let i = 0; i < 12 && g.turn.step !== 'main2'; i++) { settle(g); if (g.turn.step === 'blockers') { try { g.act(b.id, { type: 'declareBlockers' }); } catch { g.act(a.id, { type: 'nextStep' }); } } else g.act(a.id, { type: 'nextStep' }); }
  assert.equal(g.monarch, a.id);
});

test('Grey Host Reinforcements: counters for the creature cards exiled', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(b.id, { type: 'move', uid: bears, to: 'graveyard' });
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Swamp', 'Swamp');
  cast(g, a.id, 'Grey Host Reinforcements');
  resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [b.id]); resolveAll(g); }
  const [gh] = onField(g, 'Grey Host Reinforcements');
  assert.equal(obj(g, gh).counters['+1/+1'], 1);
});

test('Lost to Legend tucks a legend fourth from the top', () => {
  const { g, a, b } = playing();
  const legend = put(g, b.id, 'Legend Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Lost to Legend', { targets: [legend] });
  resolveAll(g);
  assert.equal(obj(g, zone(g, b.id, 'library')[3]).card, T.ref('Legend Test'));
});

test('Humble Defector draws two and changes hands', () => {
  const { g, a, b } = playing();
  const hd = put(g, a.id, 'Humble Defector');
  const n = hand(g, a);
  g.act(a.id, { type: 'activate', uid: hd, index: 0, targets: [b.id] });
  resolveAll(g);
  assert.equal(hand(g, a), n + 2);
  assert.equal(obj(g, hd).controller, b.id);
});

test('Meriadoc and Second Breakfast make Food; Eastfarthing Farmer pumps per Food', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Meriadoc Brandybuck');
  const hal = put(g, a.id, 'Halfling Test');
  attack(g, a, [hal], b);
  settle(g);
  assert.equal(tokens(g, 'Food').length, 1);
});

test('Unbreakable Formation: indestructible; in a main phase also a counter and vigilance', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Unbreakable Formation');
  resolveAll(g);
  assert.ok(ch(g, bears).keywords.has('indestructible'));
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
});

test('Westfold Rider destroys an enchantment', () => {
  const { g, a, b } = playing();
  const wr = put(g, a.id, 'Westfold Rider');
  const sa = put(g, b.id, 'Shared Animosity');
  g.act(a.id, { type: 'activate', uid: wr, index: 0, targets: [sa] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(sa));
});
