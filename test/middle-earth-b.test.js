// Middle-earth, round B: the Ring tempts you (Ring-bearer, the Ring's four abilities), the Hosts of Mordor
// and the Mordor deck: amass "when you do", Wraiths, reanimation, Living Death, "When you cast this spell",
// "When you cycle this card", "defending player sacrifices the least powerful creature".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["In the Darkness Bind Them","{2}{U}{B}{R}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after IV.)\nI, II, III — Create a 3/3 black Wraith creature token with menace. The Ring tempts you.\nIV — For each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain haste until end of turn. The Ring tempts you.",null,[]],
  ["Fiery Inscription","{2}{R}","Enchantment","When this enchantment enters, the Ring tempts you.\nWhenever you cast an instant or sorcery spell, this enchantment deals 2 damage to each opponent.",null,[]],
  ["Sauron, Lord of the Rings","{5}{U}{B}{R}","Legendary Creature — Avatar Horror","When you cast this spell, amass Orcs 5, mill five cards, then return a creature card from your graveyard to the battlefield.\nTrample\nWhenever a commander an opponent controls dies, the Ring tempts you.","9/9",["Amass","Trample","Mill"]],
  ["Lord of the Nazgûl","{3}{U}{B}","Legendary Creature — Wraith Noble","Flying\nWraiths you control have protection from Ring-bearers.\nWhenever you cast an instant or sorcery spell, create a 3/3 black Wraith creature token with menace. Then if you control nine or more Wraiths, Wraiths you control have base power and toughness 9/9 until end of turn.","4/3",["Flying"]],
  ["Reanimate","{B}","Sorcery","Put target creature card from a graveyard onto the battlefield under your control. You lose life equal to that card's mana value.",null,[]],
  ["Living Death","{3}{B}{B}","Sorcery","Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield.",null,[]],
  ["Decree of Pain","{6}{B}{B}","Sorcery","Destroy all creatures. They can't be regenerated. Draw a card for each creature destroyed this way.\nCycling {3}{B}{B} ({3}{B}{B}, Discard this card: Draw a card.)\nWhen you cycle this card, all creatures get -2/-2 until end of turn.",null,["Cycling"]],
  ["Voracious Fell Beast","{4}{B}{B}","Creature — Drake Beast","Flying\nWhen this creature enters, each opponent sacrifices a creature of their choice. Create a Food token for each creature sacrificed this way. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")","4/4",["Flying","Food"]],
  ["Witch-king, Bringer of Ruin","{4}{B}{B}","Legendary Creature — Wraith Noble","Flying\nWhenever Witch-king attacks, defending player sacrifices a creature with the least power among creatures they control.","5/3",["Flying"]],
  ["Nasty End","{1}{B}","Instant","As an additional cost to cast this spell, sacrifice a creature.\nDraw two cards. If the sacrificed creature was legendary, draw three cards instead.",null,[]],
  ["Forbidden Alchemy","{2}{U}","Instant","Look at the top four cards of your library. Put one of them into your hand and the rest into your graveyard.\nFlashback {6}{B} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Treason of Isengard","{2}{U}","Sorcery","Put up to one target instant or sorcery card from your graveyard on top of your library.\nAmass Orcs 2. (To amass Orcs 2, put two +1/+1 counters on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)",null,["Amass"]],
  ["Bitter Downfall","{3}{B}","Instant","This spell costs {3} less to cast if it targets a creature that was dealt damage this turn.\nDestroy target creature. Its controller loses 2 life.",null,[]],
  ["Wake the Dragon","{4}{B}{R}","Sorcery","Create a 6/6 black and red Dragon creature token with flying, menace, and \"Whenever this token deals combat damage to a player, gain control of target artifact that player controls.\"\nFlashback {6}{B}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Revenge of Ravens","{3}{B}","Enchantment","Whenever a creature attacks you or a planeswalker you control, that creature's controller loses 1 life and you gain 1 life.",null,[]],
  ["Uglúk of the White Hand","{2}{B}{R}","Legendary Creature — Orc Soldier","Whenever another creature you control dies, put a +1/+1 counter on Uglúk. If that creature was a Goblin or Orc, put two +1/+1 counters on Uglúk instead.","3/3",[]],
  ["Mauhúr, Uruk-hai Captain","{B}{R}","Legendary Creature — Orc Soldier","Menace\nIf one or more +1/+1 counters would be put on an Army, Goblin, or Orc you control, that many plus one +1/+1 counters are put on it instead.","2/2",["Menace"]],
  ["Gothmog, Morgul Lieutenant","{3}{B}","Legendary Creature — Human Soldier","When Gothmog enters, amass Orcs 1. (Put a +1/+1 counter on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)\nCreature tokens you control have deathtouch.","3/3",["Amass"]],
  ["Orcish Siegemaster","{2}{R}","Creature — Orc Soldier","Trample\nOther Orcs and Goblins you control have trample.\nWhenever this creature attacks, it gets +X/+0 until end of turn, where X is the greatest power among creatures you control.","0/5",["Trample"]],
  ["The Balrog, Flame of Udûn","{3}{B}{R}","Legendary Creature — Avatar Demon","Trample\nWhen a legendary creature an opponent controls dies, put The Balrog on the bottom of its owner's library.","7/7",["Trample"]],
  ["Grishnákh, Brash Instigator","{2}{R}","Legendary Creature — Goblin Soldier","When Grishnákh enters, amass Orcs 2. When you do, until end of turn, gain control of target nonlegendary creature an opponent controls with power less than or equal to the amassed Army's power. Untap that creature. It gains haste until end of turn.","1/1",["Amass"]],
  ["Foray of Orcs","{3}{R}","Sorcery","Amass Orcs 2. When you do, Foray of Orcs deals X damage to target creature an opponent controls, where X is the amassed Army's power. (To amass Orcs 2, put two +1/+1 counters on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)",null,["Amass"]],
  ["The Mouth of Sauron","{3}{U}{B}","Legendary Creature — Human Advisor","When The Mouth of Sauron enters, target player mills three cards. Then amass Orcs X, where X is the number of instant and sorcery cards in that player's graveyard. (Put X +1/+1 counters on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)","3/4",["Amass","Mill"]],
  ["Saruman, the White Hand","{1}{U}{B}{R}","Legendary Creature — Avatar Wizard","Whenever you cast a noncreature spell, amass Orcs X, where X is that spell's mana value. (Put X +1/+1 counters on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)\nGoblins and Orcs you control have ward {2}.","2/5",["Amass"]],
  ["Subjugate the Hobbits","{5}{U}{U}","Sorcery","Gain control of each noncommander creature with mana value 3 or less.",null,[]],
  ["Too Greedily, Too Deep","{5}{B}{R}","Sorcery","Put target creature card from a graveyard onto the battlefield under your control. That creature deals damage equal to its power to each other creature.",null,[]],
  ["Extract from Darkness","{3}{U}{B}","Sorcery","Each player mills two cards. Then you put a creature card from a graveyard onto the battlefield under your control.",null,["Mill"]],
  ["Moria Scavenger","{1}{B}{R}","Creature — Orc Rogue","Deathtouch, haste\n{T}, Discard a card: Draw a card. If the discarded card was a creature card, amass Orcs 1. (Put a +1/+1 counter on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)","1/4",["Amass","Haste","Deathtouch"]],
  ["Fire of Orthanc","{3}{R}","Sorcery","Destroy target artifact or land. Creatures without flying can't block this turn.",null,[]],
  ["The Balrog of Moria","{4}{B}{B}{R}","Legendary Creature — Avatar Demon","Trample, haste\nWhen The Balrog of Moria dies, you may exile it. When you do, for each opponent, exile up to one target creature that player controls.\nCycling {3}{R} ({3}{R}, Discard this card: Draw a card.)\nWhen you cycle this card, create two Treasure tokens.","8/8",["Treasure","Haste","Trample","Cycling"]],
  ["Rampaging War Mammoth","{5}{R}{R}","Creature — Elephant","Trample\nCycling {X}{2}{R} ({X}{2}{R}, Discard this card: Draw a card.)\nWhen you cycle this card, destroy up to X target artifacts.","9/7",["Trample","Cycling"]],
  ["Cavern-Hoard Dragon","{7}{R}{R}","Creature — Dragon","This spell costs {X} less to cast, where X is the greatest number of artifacts an opponent controls.\nFlying, trample, haste\nWhenever this creature deals combat damage to a player, you create a Treasure token for each artifact that player controls.","6/6",["Flying","Treasure","Haste","Trample"]],
  ["Fires of Mount Doom","{2}{R}","Legendary Enchantment","When Fires of Mount Doom enters, it deals 2 damage to target creature an opponent controls. Destroy all Equipment attached to that creature.\n{2}{R}: Exile the top card of your library. You may play that card this turn. When you play a card this way, Fires of Mount Doom deals 2 damage to each player.",null,[]],
  ["Goblin Cratermaker","{1}{R}","Creature — Goblin Warrior","{1}, Sacrifice this creature: Choose one —\n• This creature deals 2 damage to target creature.\n• Destroy target colorless nonland permanent.","2/2",[]],
  ["Corsairs of Umbar","{3}{U}","Creature — Human Pirate","{2}{U}: Target Goblin, Orc, or Pirate can't be blocked this turn.\nWhenever this creature deals combat damage to a player, amass Orcs 3. (Put three +1/+1 counters on an Army you control. It's also an Orc. If you don't control an Army, create a 0/0 black Orc Army creature token first.)","3/3",["Amass"]],
  ["Frodo, Adventurous Hobbit","{W}{B}","Legendary Creature — Halfling Scout","Partner with Sam, Loyal Attendant\nVigilance\nWhenever Frodo attacks, if you gained 3 or more life this turn, the Ring tempts you. Then if Frodo is your Ring-bearer and the Ring has tempted you two or more times this game, draw a card.","1/3",["Partner with","Vigilance","Partner"]],
  ["Scourge of the Throne","{4}{R}{R}","Creature — Dragon","Flying\nDethrone (Whenever this creature attacks the player with the most life or tied for most life, put a +1/+1 counter on it.)\nWhenever this creature attacks for the first time each turn, if it's attacking the player with the most life or tied for most life, untap all attacking creatures. After this phase, there is an additional combat phase.","5/5",["Flying","Dethrone"]],
  ['Orc Test', '{B}', 'Creature — Orc', '', '2/2'],
  ['Legend Test', '{B}', 'Legendary Creature — Human', '', '1/1'],
  ['Big Test', '{4}{G}', 'Creature — Beast', '', '5/5'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Gear Test', '{1}', 'Artifact — Equipment', 'Equip {1}'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Mountain', 10], ['Swamp', 10], ['Island', 10], ['Plains', 6], ['Forest', 6]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, life, tokens, onField, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const pow = (g, u) => ch(g, u).power;
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const untapAll = (g) => { for (const u of g.zones.battlefield) obj(g, u).tapped = false; };
const settle = (g) => { for (let i = 0; i < 40; i++) { if (g.priority && !g.choices.length) { g.tick(g.priority.endsAt); continue; } return; } };
const toStep = (g, p, step, attack = []) => {
  for (let i = 0; i < 20 && g.turn.step !== step; i++) {
    settle(g);
    if (g.choices.length) return;
    if (g.turn.step === 'attackers' && g.combat && !g.combat.declared) { g.act(p.id, { type: 'declareAttackers' }); continue; }
    if (g.turn.step === 'blockers' && g.combat && !g.combat.blocksDeclared) { try { g.act(g.players.find((x) => x.id !== p.id).id, { type: 'declareBlockers' }); } catch { g.act(p.id, { type: 'nextStep' }); } continue; }
    g.act(p.id, { type: 'nextStep' });
  }
};
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};
const tempt = (g, p, bearer) => { // a Fiery Inscription enters: the Ring tempts p
  lands(g, p.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, p.id, 'Fiery Inscription');
  resolveAll(g);
  if (choiceOf(g, p.id)) answer(g, p.id, [bearer]);
  resolveAll(g);
};

test('the Mordor cards are scripted', () => {
  const partial = ['Lord of the Nazgûl', 'Bitter Downfall', 'The Balrog of Moria', 'Cavern-Hoard Dragon', 'Fires of Mount Doom', 'Rampaging War Mammoth', 'Goblin Cratermaker', 'Scourge of the Throne'];
  for (const [name] of EXTRA.filter(([n]) => !/Test$/.test(n) && !['Rampaging War Mammoth', 'Goblin Cratermaker', 'Scourge of the Throne'].includes(n))) assert.equal(scriptStatus(db.named(name)), partial.includes(name) ? 'partial' : 'full', name);
});

test('the Ring tempts you: choose a Ring-bearer; it is legendary and skulks; the emblem grows', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Orc Test');
  tempt(g, a, bears);
  const pa = g.playerById(a.id);
  assert.deepEqual([pa.ring.level, pa.ring.times, pa.ring.bearer], [1, 1, bears]);
  assert.match(ch(g, bears).type, /^Legendary Creature/);
  assert.equal(g.stateFor(a.id).players.find((p) => p.id === a.id).ring.bearer, bears);
  assert.ok(pa.emblems.some((e) => e.ring && /legendary/.test(e.text)));
  // a bigger creature can't block it
  const big = put(g, b.id, 'Big Test');
  attack(g, a, [bears], b);
  settle(g);
  T.throwsGame(() => g.act(b.id, { type: 'block', uid: big, attacker: bears }));
});

test("the Ring's second and fourth abilities: loot on attack, 3 life from each opponent on combat damage", () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  g.playerById(a.id).ring = { level: 4, times: 4, bearer: bears };
  const hand = zone(g, a.id, 'hand').length;
  const l = life(g, b);
  attack(g, a, [bears], b);
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [choiceOf(g, a.id).options[0].value]); // the discard
  toStep(g, a, 'main2');
  assert.equal(zone(g, a.id, 'hand').length, hand, 'drew one, discarded one');
  assert.equal(life(g, b), l - 2 - 3);
});

test("the Ring's third ability: whatever blocks the Ring-bearer is sacrificed at end of combat", () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Big Test');
  g.playerById(a.id).ring = { level: 3, times: 3, bearer: bears };
  const blocker = put(g, b.id, 'Orc Test');
  obj(g, blocker).counters['+1/+1'] = 0;
  attack(g, a, [bears], b);
  settle(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [choiceOf(g, a.id).options[0].value]);
  settle(g);
  g.act(b.id, { type: 'block', uid: blocker, attacker: bears });
  g.act(b.id, { type: 'declareBlockers' });
  settle(g);
  assert.equal(obj(g, blocker).sacrificeAtEndCombat, g.turn.number);
});

test('Frodo: after 3 life, the Ring tempts you when he attacks; the second time, a card', () => {
  const { g, a, b } = playing();
  const frodo = put(g, a.id, 'Frodo, Adventurous Hobbit');
  g.playerById(a.id).ring = { level: 1, times: 1, bearer: frodo };
  g.act(a.id, { type: 'life', pid: a.id, delta: 3 });
  const hand = zone(g, a.id, 'hand').length;
  attack(g, a, [frodo], b);
  settle(g);
  assert.equal(g.playerById(a.id).ring.times, 2);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
});

test('In the Darkness Bind Them: chapter I makes a Wraith and the Ring tempts you', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island', 'Swamp', 'Mountain', 'Swamp', 'Swamp');
  cast(g, a.id, 'In the Darkness Bind Them');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [choiceOf(g, a.id).options[0].value]);
  resolveAll(g);
  assert.equal(tokens(g, 'Wraith').length, 1);
  assert.equal(g.playerById(a.id).ring.level, 1);
});

test('Reanimate costs life; Too Greedily, Too Deep deals its power to each other creature', () => {
  const { g, a, b } = playing();
  const big = put(g, b.id, 'Big Test');
  g.act(b.id, { type: 'move', uid: big, to: 'graveyard' });
  const [dead] = zone(g, b.id, 'graveyard').slice(-1);
  lands(g, a.id, 'Swamp');
  const l = life(g, a);
  cast(g, a.id, 'Reanimate', { targets: [dead] });
  resolveAll(g);
  assert.equal(onField(g, 'Big Test').length, 1);
  assert.equal(life(g, a), l - 5);

  const bears = put(g, b.id, 'Grizzly Bears');
  const [mine] = onField(g, 'Big Test');
  g.act(a.id, { type: 'move', uid: mine, to: 'graveyard' });
  const corpse = zone(g, b.id, 'graveyard').slice(-1)[0];
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain');
  cast(g, a.id, 'Too Greedily, Too Deep', { targets: [corpse] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears), 'the Bears took 5');
});

test('Living Death swaps the battlefield and the graveyards', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Big Test');
  g.act(b.id, { type: 'move', uid: big, to: 'graveyard' });
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Living Death');
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  const [back] = onField(g, 'Big Test');
  assert.equal(obj(g, back).controller, b.id);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => obj(g, u).card === T.ref('Grizzly Bears')));
});

test('Decree of Pain draws for each creature destroyed; cycled, it shrinks every creature', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Orc Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const decree = toHand(g, a.id, 'Decree of Pain');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Decree of Pain', { uid: decree });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand - 1 + 3);

  untapAll(g);
  const big = put(g, b.id, 'Big Test');
  const second = toHand(g, a.id, 'Decree of Pain');
  const ab = T.abilities(g, a.id, second);
  g.act(a.id, { type: 'activate', uid: second, index: 0 });
  resolveAll(g);
  assert.equal(pow(g, big), 3);
  assert.ok(ab);
});

test('Voracious Fell Beast: each opponent sacrifices a creature; a Food for each', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Voracious Fell Beast');
  resolveAll(g);
  if (choiceOf(g, b.id)) answer(g, b.id, [choiceOf(g, b.id).options[0].value]);
  resolveAll(g);
  assert.equal(onField(g, 'Grizzly Bears').length, 0);
  assert.equal(tokens(g, 'Food').length, 1);
});

test('Witch-king: the defending player sacrifices their least powerful creature', () => {
  const { g, a, b } = playing();
  const wk = put(g, a.id, 'Witch-king, Bringer of Ruin');
  const small = put(g, b.id, 'Legend Test');
  const big = put(g, b.id, 'Big Test');
  attack(g, a, [wk], b);
  settle(g);
  if (choiceOf(g, b.id)) { assert.deepEqual(choiceOf(g, b.id).options.map((o) => o.value), [small]); answer(g, b.id, [small]); }
  settle(g);
  assert.ok(!g.zones.battlefield.includes(small));
  assert.ok(g.zones.battlefield.includes(big));
});

test('Nasty End draws three when the sacrificed creature was legendary', () => {
  const { g, a } = playing();
  const legend = put(g, a.id, 'Legend Test');
  lands(g, a.id, 'Swamp', 'Swamp');
  const spell = toHand(g, a.id, 'Nasty End');
  const hand = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Nasty End', { uid: spell, sacrifice: legend });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand - 1 + 3);
});

test('Treason of Isengard: an instant back on top, and amass Orcs 2', () => {
  const { g, a } = playing();
  const bolt = toHand(g, a.id, 'Bolt Test');
  g.act(a.id, { type: 'move', uid: bolt, to: 'graveyard' });
  const inYard = zone(g, a.id, 'graveyard').slice(-1)[0];
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Treason of Isengard', { targets: [inYard] });
  resolveAll(g);
  assert.equal(obj(g, zone(g, a.id, 'library')[0]).card, T.ref('Bolt Test'));
  assert.equal(tokens(g, 'Orc Army')[0].counters['+1/+1'], 2);
});

test('Foray of Orcs: amass Orcs 2, then damage equal to the Army; Mauhúr adds a counter', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mauhúr, Uruk-hai Captain');
  const target = put(g, b.id, 'Big Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Foray of Orcs', { targets: [target] });
  resolveAll(g);
  assert.equal(tokens(g, 'Orc Army')[0].counters['+1/+1'], 3, 'Mauhúr: one more');
  assert.equal(obj(g, target).damage, 3);
});

test('Saruman amasses Orcs equal to a noncreature spell\'s mana value; The Mouth of Sauron counts spells', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Saruman, the White Hand');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Fiery Inscription');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [choiceOf(g, a.id).options[0].value]);
  resolveAll(g);
  assert.equal(tokens(g, 'Orc Army')[0].counters['+1/+1'], 3);
  const orc = put(g, a.id, 'Orc Test');
  assert.ok([...ch(g, orc).keywords].some((k) => /^ward/.test(k)), 'Orcs have ward {2}');
});

test('Revenge of Ravens drains each attacker', () => {
  const { g, a, b } = playing();
  put(g, b.id, 'Revenge of Ravens');
  const x = put(g, a.id, 'Grizzly Bears');
  const y = put(g, a.id, 'Orc Test');
  const la = life(g, a), lb = life(g, b);
  attack(g, a, [x, y], b);
  settle(g);
  assert.equal(life(g, a), la - 2);
  assert.equal(life(g, b), lb + 2);
});

test('Uglúk: one counter for a creature, two for an Orc', () => {
  const { g, a } = playing();
  const ug = put(g, a.id, 'Uglúk of the White Hand');
  const bears = put(g, a.id, 'Grizzly Bears');
  const orc = put(g, a.id, 'Orc Test');
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' });
  resolveAll(g);
  g.act(a.id, { type: 'move', uid: orc, to: 'graveyard' });
  resolveAll(g);
  assert.equal(obj(g, ug).counters['+1/+1'], 3);
});

test('Gothmog: amass Orcs 1; creature tokens have deathtouch. Orcish Siegemaster: +X/+0 on attack', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Gothmog, Morgul Lieutenant');
  resolveAll(g);
  const [army] = tokens(g, 'Orc Army');
  assert.ok(ch(g, army.uid).keywords.has('deathtouch'));
  const sm = put(g, a.id, 'Orcish Siegemaster');
  const orc = put(g, a.id, 'Orc Test');
  assert.ok(ch(g, orc).keywords.has('trample'));
  attack(g, a, [sm], b);
  settle(g);
  assert.equal(pow(g, sm), 3, "Gothmog's 3 power");
});

test('The Balrog, Flame of Udûn goes to the bottom when an opposing legend dies', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'The Balrog, Flame of Udûn');
  const legend = put(g, b.id, 'Legend Test');
  g.act(b.id, { type: 'move', uid: legend, to: 'graveyard' });
  resolveAll(g);
  assert.equal(onField(g, 'The Balrog, Flame of Udûn').length, 0);
  assert.equal(obj(g, zone(g, a.id, 'library').at(-1)).card, T.ref('The Balrog, Flame of Udûn'));
});

test('Grishnákh: amass Orcs 2 and borrow a small creature', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  obj(g, bears).tapped = true;
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Grishnákh, Brash Instigator');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [bears]);
  resolveAll(g);
  assert.equal(obj(g, bears).controller, a.id);
  assert.ok(!obj(g, bears).tapped);
});

test('Subjugate the Hobbits takes the small noncommander creatures', () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Big Test');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Subjugate the Hobbits');
  resolveAll(g);
  assert.equal(obj(g, bears).controller, a.id);
  assert.equal(obj(g, big).controller, b.id);
});

test('Moria Scavenger: discard a creature card to draw and amass Orcs 1', () => {
  const { g, a } = playing();
  const ms = put(g, a.id, 'Moria Scavenger');
  const orc = toHand(g, a.id, 'Orc Test');
  g.act(a.id, { type: 'activate', uid: ms, index: 0, discard: orc });
  resolveAll(g);
  assert.equal(tokens(g, 'Orc Army').length, 1);
});

test("Fire of Orthanc: destroy an artifact; creatures without flying can't block", () => {
  const { g, a, b } = playing();
  const gear = put(g, b.id, 'Gear Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Fire of Orthanc', { targets: [gear] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(gear));
  assert.ok(ch(g, bears).keywords.has('cantBlock'));
});

test('Sauron: when cast, amass Orcs 5, mill five, return a creature', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' });
  lands(g, a.id, 'Island', 'Swamp', 'Mountain', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Sauron, Lord of the Rings');
  for (let i = 0; i < 10 && !choiceOf(g, a.id); i++) g.tick(g.priority?.endsAt);
  answer(g, a.id, [choiceOf(g, a.id).options.find((o) => o.card === T.ref('Grizzly Bears')).value]);
  resolveAll(g);
  assert.equal(tokens(g, 'Orc Army')[0].counters['+1/+1'], 5);
  assert.equal(onField(g, 'Grizzly Bears').length, 1);
  assert.equal(onField(g, 'Sauron, Lord of the Rings').length, 1);
});

test('Corsairs of Umbar make an Orc unblockable', () => {
  const { g, a } = playing();
  const cors = put(g, a.id, 'Corsairs of Umbar');
  const orc = put(g, a.id, 'Orc Test');
  lands(g, a.id, 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'activate', uid: cors, index: 0, targets: [orc] });
  resolveAll(g);
  assert.ok(ch(g, orc).keywords.has('unblockable'));
});
