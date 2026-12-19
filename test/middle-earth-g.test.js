// Middle-earth round G: the rest of the Tales of Middle-earth Commander decks and the Hobbit decks
// (Elven Council, Thorin's Company, Goblin Town and friends).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const EXTRA = [
  ["Tidings of War","{R}","Sorcery","Amass Goblins 1. If this spell was cast from a graveyard, amass Goblins 3 instead. (To amass Goblins X, put X +1/+1 counters on an Army you control. It's also a Goblin. If you don't control an Army, create a 0/0 black Goblin Army creature token first.)\nFlashback {3}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Amass","Flashback"]],
  ["Stone by Sunlight","{1}{W}","Instant","Choose one —\n• Destroy target creature with power 4 or greater.\n• Until end of turn, target creature becomes an artifact in addition to its other types and gains indestructible. (Damage and effects that say \"destroy\" don't destroy it.)",null,[]],
  ["Dwarven Mauler","{R}","Creature — Dwarf Warrior","Equip abilities you activate that target this creature cost {2} less to activate.","2/1",[]],
  ["Dwalin, Weaponmaster","{1}{R/W}","Legendary Creature — Dwarf Warrior","First strike\nWhenever Dwalin enters or attacks, put a hone counter on each Equipment you control. (Each hone counter on an Equipment grants +1/+0 to equipped creature.)","2/1",["First strike"]],
  ["Iron Hills Stalwart","{4}{R}","Creature — Dwarf Warrior","Reach, trample\nWhen this creature enters, attach target Equipment you control to up to one target creature you control.","4/5",["Reach","Trample"]],
  ["Vow to Erebor","{1}{W}","Instant","Untap target creature you control. It gets +2/+2 until end of turn. If it's a Dwarf, you may attach an Equipment you control to it.",null,[]],
  ["Galadhrim Ambush","{3}{G}","Instant","Create X 1/1 green Elf Warrior creature tokens, where X is the number of attacking creatures.\nPrevent all combat damage that would be dealt this turn by non-Elf creatures.",null,[]],
  ["Windswift Slice","{2}{G}","Instant","Target creature you control deals damage equal to its power to target creature you don't control. Create a number of 1/1 green Elf Warrior creature tokens equal to the amount of excess damage dealt this way.",null,[]],
  ["Colossal Whale","{5}{U}{U}","Creature — Whale","Islandwalk (This creature can't be blocked as long as defending player controls an Island.)\nWhenever this creature attacks, you may exile target creature defending player controls until this creature leaves the battlefield. (That creature returns under its owner's control.)","5/5",["Landwalk","Islandwalk"]],
  ["Lothlórien Blade","{3}","Artifact — Equipment","Whenever equipped creature attacks, it deals damage equal to its power to target creature defending player controls.\nEquip Elf {2}\nEquip {5}",null,["Equip"]],
  ["Fact or Fiction","{3}{U}","Instant","Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard.",null,[]],
  ["Mirror of Galadriel","{2}","Legendary Artifact","{5}, {T}: Scry 1, then draw a card. This ability costs {1} less to activate for each legendary creature you control.",null,["Scry"]],
  ["The Lonely Mountain","","Land — Mountain","({T}: Add {R}.)\nThis land enters tapped unless you control an Equipment.\n{4}{R}, {T}: Create a 2/2 red Dwarf creature token. This ability costs {1} less to activate for each Equipment you control. Activate only as a sorcery.",null,[]],
  ["Paradise Druid","{1}{G}","Creature — Elf Druid","This creature has hexproof as long as it's untapped. (It can't be the target of spells or abilities your opponents control.)\n{T}: Add one mana of any color.","2/1",[]],
  ["Elvish Archdruid","{1}{G}{G}","Creature — Elf Druid","Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.","2/2",[]],
  ["Relic of Sauron","{4}","Artifact","{T}: Add two mana in any combination of {U}, {B}, and/or {R}.\n{3}, {T}: Draw two cards, then discard a card.",null,[]],
  ["Song of Eärendil","{3}{G}{U}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Scry 2, then draw two cards.\nII — Create a Treasure token and a 2/2 blue Bird creature token with flying.\nIII — Put a flying counter on each creature you control without flying.",null,["Treasure","Scry"]],
  ["Haldir, Lórien Lieutenant","{X}{G}","Legendary Creature — Elf Soldier","Haldir enters with X +1/+1 counters on it.\nVigilance\n{5}{G}: Until end of turn, other Elves you control gain vigilance and get +1/+1 for each +1/+1 counter on Haldir.","0/0",["Vigilance"]],
  ["Realm Seekers","{4}{G}{G}","Creature — Elf Scout","This creature enters with X +1/+1 counters on it, where X is the total number of cards in all players' hands.\n{2}{G}, Remove a +1/+1 counter from this creature: Search your library for a land card, reveal it, put it into your hand, then shuffle.","0/0",[]],
  ["Smaug the Magnificent","{2}{R}{R}","Legendary Creature — Dragon","Flying, haste\nWhenever Smaug attacks, he deals damage equal to the number of Treasures you control to any target.\nAt the beginning of your upkeep, create a Treasure token.","4/3",["Flying","Treasure","Haste"]],
  ["The Great Goblin","{1}{B/R}{B/R}","Legendary Creature — Goblin Noble","Whenever you put one or more counters on a Goblin, Orc, or Army you control, The Great Goblin deals 2 damage to target opponent.\nWhenever another Goblin, Orc, or Army you control dies, exile the top card of your library. You may play it until the end of your next turn.","3/2",[]],
  ["Azog, Moria's Ruin","{2}{B}","Legendary Creature — Goblin Soldier","When Azog enters, destroy up to one other target creature. Its controller amasses Goblins X, where X is that creature's power. If you controlled that creature, draw a card. (To amass Goblins X, that player puts X +1/+1 counters on an Army they control. It's also a Goblin. If they don't control an Army, they create a 0/0 black Goblin Army creature token first.)","1/3",["Amass"]],
  ["Frodo, Determined Hero","{1}{W}","Legendary Creature — Halfling Warrior","Whenever Frodo enters or attacks, you may attach target Equipment you control with mana value 2 or 3 to Frodo.\nDuring your turn, prevent all damage that would be dealt to Frodo.","2/2",[]],
  ["Bilbo's Ring","{3}","Legendary Artifact — Equipment","During your turn, equipped creature has hexproof and can't be blocked.\nWhenever equipped creature attacks alone, you draw a card and you lose 1 life.\nEquip Halfling {1} ({1}: Attach to target Halfling you control. Equip only as a sorcery.)\nEquip {4} ({4}: Attach to target creature you control. Equip only as a sorcery.)",null,["Equip"]],
  ["Seeds of Renewal","{6}{G}","Sorcery","Undaunted (This spell costs {1} less to cast for each opponent.)\nReturn up to two target cards from your graveyard to your hand. Exile Seeds of Renewal.",null,["Undaunted"]],
  ["Cavern-Hoard Dragon","{7}{R}{R}","Creature — Dragon","This spell costs {X} less to cast, where X is the greatest number of artifacts an opponent controls.\nFlying, trample, haste\nWhenever this creature deals combat damage to a player, you create a Treasure token for each artifact that player controls.","6/6",["Flying","Treasure","Haste","Trample"]],
  ["Arwen, Weaver of Hope","{1}{G}","Legendary Creature — Elf Noble","Each other creature you control enters with a number of additional +1/+1 counters on it equal to Arwen's toughness.","1/3",[]],
  ['Dwarf Test', '{1}', 'Creature — Dwarf', '', '1/1'],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
  ['Goblin Test', '{R}', 'Creature — Goblin', '', '1/1'],
];
const SCRIPTED = EXTRA.map((c) => c[0]).filter((n) => !/Test$/.test(n));
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Hill Giant', 4], ['Bonesplitter', 2], ['Lightning Bolt', 2], ['Mountain', 12], ['Forest', 12], ['Island', 8], ['Swamp', 4], ['Plains', 8]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens, toHand } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const abIndex = (g, pid, uid, re) => g.stateFor(pid).mana.abilities[uid].find((x) => re.test(x.text || '')).index;
const attack = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};
const toDamage = (g, p) => { for (let i = 0; i < 30 && g.turn.step !== 'main2' && g.phase === 'playing'; i++) { if (choiceOf(g, p.id)) break; if (g.priority) g.tick(g.priority.endsAt); else if (g.turn.step === 'blockers' && g.combat?.defenders?.some((d) => !g.combat.blocksDone.includes(d))) g.act(g.combat.defenders.find((d) => !g.combat.blocksDone.includes(d)), { type: 'declareBlockers' }); else g.act(g.turn.active, { type: 'nextStep' }); } };
const army = (g, pid) => g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.controller === pid && /Army/.test(ch(g, o.uid).type));

test('the round G cards are scripted in full', () => {
  for (const n of SCRIPTED) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Tidings of War amasses Goblins 1; The Great Goblin pings an opponent when counters go on a Goblin', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'The Great Goblin');
  lands(g, a.id, 'Mountain', 'Mountain');
  const life = b.life;
  cast(g, a.id, 'Tidings of War'); resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [b.id]); resolveAll(g); }
  const x = army(g, a.id);
  assert.ok(x && x.counters['+1/+1'] === 1 && /Goblin/.test(ch(g, x.uid).type));
  assert.equal(g.playerById(b.id).life, life - 2);
});

test('Stone by Sunlight: destroy a big creature, or make one an indestructible artifact', () => {
  const { g, a, b } = playing();
  const giant = put(g, b.id, 'Hill Giant');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Stone by Sunlight'), modes: [1], targets: [bears] }); resolveAll(g);
  assert.match(ch(g, bears).type, /Artifact/);
  assert.ok(ch(g, bears).keywords.has('indestructible'));
  assert.ok(g.zones.battlefield.includes(giant));
});

test('Dwarven Mauler: equipping it costs {2} less; Dwalin hones each Equipment (+1/+0 each)', () => {
  const { g, a } = playing();
  const mauler = put(g, a.id, 'Dwarven Mauler');
  const axe = put(g, a.id, 'Bonesplitter');
  g.act(a.id, { type: 'activate', uid: axe, index: abIndex(g, a.id, axe, /Equip/), targets: [mauler] }); resolveAll(g); // {1}, no lands: free
  assert.equal(obj(g, axe).attachedTo, mauler);
  const p = ch(g, mauler).power;
  put(g, a.id, 'Dwalin, Weaponmaster'); resolveAll(g);
  assert.equal(obj(g, axe).counters.hone, 1);
  assert.equal(ch(g, mauler).power, p + 1);
});

test('Iron Hills Stalwart attaches an Equipment as it enters; Vow to Erebor lets a Dwarf pick one up', () => {
  const { g, a } = playing();
  const axe = put(g, a.id, 'Bonesplitter');
  const bears = put(g, a.id, 'Grizzly Bears');
  put(g, a.id, 'Iron Hills Stalwart'); resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [axe, bears]); resolveAll(g); }
  assert.equal(obj(g, axe).attachedTo, bears);
  const dwarf = put(g, a.id, 'Dwarf Test');
  lands(g, a.id, 'Plains', 'Plains');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Vow to Erebor'), targets: [dwarf] }); resolveAll(g);
  answer(g, a.id, [axe]); resolveAll(g);
  assert.equal(obj(g, axe).attachedTo, dwarf);
  assert.equal(ch(g, dwarf).power, 1 + 2 + 2);
});

test('Galadhrim Ambush: Elf Warriors for the attackers, and non-Elves deal no combat damage', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears'), elf = put(g, a.id, 'Elf Test');
  lands(g, b.id, 'Forest', 'Forest', 'Forest', 'Forest');
  attack(g, a, [bears, elf], b);
  const life = g.playerById(b.id).life;
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Galadhrim Ambush') }); resolveAll(g);
  assert.equal(tokens(g, 'Elf Warrior').length, 2);
  toDamage(g, a);
  assert.equal(g.playerById(b.id).life, life - 1, 'only the Elf');
});

test('Windswift Slice: excess damage becomes Elf Warriors', () => {
  const { g, a, b } = playing();
  const giant = put(g, a.id, 'Hill Giant'), bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Windswift Slice'), targets: [giant, bears] }); resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  assert.equal(tokens(g, 'Elf Warrior').length, 1);
});

test('Colossal Whale exiles a defending creature as it attacks; Lothlórien Blade bites one', () => {
  const { g, a, b } = playing();
  const whale = put(g, a.id, 'Colossal Whale');
  const bears = put(g, b.id, 'Grizzly Bears');
  attack(g, a, [whale], b); resolveAll(g);
  answer(g, a.id, [bears]); resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(bears));
  const { g: g2, a: a2, b: b2 } = playing();
  const elf = put(g2, a2.id, 'Hill Giant'), blade = put(g2, a2.id, 'Lothlórien Blade');
  obj(g2, blade).attachedTo = elf;
  const prey = put(g2, b2.id, 'Grizzly Bears');
  attack(g2, a2, [elf], b2); resolveAll(g2);
  if (choiceOf(g2, a2.id)) { answer(g2, a2.id, [prey]); resolveAll(g2); }
  assert.ok(!g2.zones.battlefield.includes(prey));
});

test('Lothlórien Blade: equip Elf {2}, otherwise {5}', () => {
  const { g, a } = playing();
  const blade = put(g, a.id, 'Lothlórien Blade'), elf = put(g, a.id, 'Elf Test');
  lands(g, a.id, 'Forest', 'Forest');
  const abs = g.stateFor(a.id).mana.abilities[blade];
  const elfEquip = abs.find((x) => /Equip Elf/.test(x.text || ''));
  assert.ok(elfEquip?.ok, JSON.stringify(abs.map((x) => x.text)));
  g.act(a.id, { type: 'activate', uid: blade, index: elfEquip.index, targets: [elf] }); resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, elf);
});

test('Fact or Fiction: one pile to hand, the other to the graveyard', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  const hand = zone(g, a.id, 'hand').length, yard = zone(g, a.id, 'graveyard').length;
  cast(g, a.id, 'Fact or Fiction'); resolveAll(g);
  answer(g, b.id, choiceOf(g, b.id).options.slice(0, 2).map((o) => o.value)); resolveAll(g);
  answer(g, a.id, ['1']); resolveAll(g); // pile 2: three cards
  assert.equal(zone(g, a.id, 'hand').length, hand + 3);
  assert.equal(zone(g, a.id, 'graveyard').length, yard + 2 + 1);
});

test('Mirror of Galadriel and The Lonely Mountain cost {1} less per legend / per Equipment', () => {
  const { g, a } = playing();
  const mirror = put(g, a.id, 'Mirror of Galadriel');
  put(g, a.id, 'Smaug the Magnificent');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  const h = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: mirror, index: abIndex(g, a.id, mirror, /Scry/) }); resolveAll(g);
  if (g.stateFor(a.id).peek) g.act(a.id, { type: 'peekDone' });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  const { g: g2, a: a2 } = playing();
  const mtn = put(g2, a2.id, 'The Lonely Mountain');
  put(g2, a2.id, 'Bonesplitter');
  obj(g2, mtn).tapped = false;
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain'); // {4}{R} less 1: {3}{R}
  g2.act(a2.id, { type: 'activate', uid: mtn, index: abIndex(g2, a2.id, mtn, /Dwarf/) }); resolveAll(g2); // {3}{R}: three Mountains and itself? no: {T} is its own cost
  assert.equal(tokens(g2, 'Dwarf').length, 1);
});

test('Paradise Druid has hexproof only while untapped; Elvish Archdruid taps for {G} per Elf; Relic of Sauron for U/B/R pairs', () => {
  const { g, a } = playing();
  const druid = put(g, a.id, 'Paradise Druid');
  assert.ok(ch(g, druid).keywords.has('hexproof'));
  obj(g, druid).tapped = true;
  assert.ok(!ch(g, druid).keywords.has('hexproof'));
  const arch = put(g, a.id, 'Elvish Archdruid');
  put(g, a.id, 'Elf Test');
  assert.deepEqual(manaAbilitiesOf(g, obj(g, arch))[0].choices, [['G', 'G', 'G']]);
  const relic = put(g, a.id, 'Relic of Sauron');
  assert.equal(manaAbilitiesOf(g, obj(g, relic))[0].choices.length, 6);
  assert.equal(scriptStatus(db.named('Elvish Archdruid')), 'full');
});

test('Song of Eärendil: draw, then a Treasure and a Bird, then flying counters', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Island', 'Island', 'Island');
  const bears = put(g, a.id, 'Grizzly Bears');
  const song = toHand(g, a.id, 'Song of Eärendil'); // (the opening hand may already hold it)
  const hand = zone(g, a.id, 'hand').length - 1;
  cast(g, a.id, 'Song of Eärendil', { uid: song }); resolveAll(g);
  if (g.stateFor(a.id).peek) g.act(a.id, { type: 'peekDone' });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
  for (let turn = 0; turn < 2; turn++) {
    endTurn(g, a.id); endTurn(g, b.id);
    for (let i = 0; i < 20 && g.turn.step !== 'main1'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); }
    resolveAll(g);
  }
  assert.equal(tokens(g, 'Bird').length, 1);
  assert.ok(tokens(g, 'Treasure').length >= 1);
  assert.ok(ch(g, bears).keywords.has('flying'));
});

test('Haldir pumps the other Elves by its counters; Realm Seekers enters with a counter per card in hand', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Haldir, Lórien Lieutenant', { x: 2 }); resolveAll(g);
  const haldir = g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === 'Haldir, Lórien Lieutenant');
  assert.equal(obj(g, haldir).counters['+1/+1'], 2);
  const elf = put(g, a.id, 'Elf Test');
  for (const u of g.zones.battlefield) if (obj(g, u).controller === a.id) obj(g, u).tapped = false;
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'activate', uid: haldir, index: abIndex(g, a.id, haldir, /Elves/) }); resolveAll(g);
  assert.equal(ch(g, elf).power, 3);
  assert.ok(ch(g, elf).keywords.has('vigilance'));
  const inHand = toHand(g, a.id, 'Realm Seekers'); // (from the library, or the opening hand's copy)
  const cards = zone(g, a.id, 'hand').length - 1 + zone(g, b.id, 'hand').length; // the hands as it enters
  g.act(a.id, { type: 'move', uid: inHand, to: 'battlefield', free: true });
  const seek = g.zones.battlefield.findLast((u) => g.cardName(obj(g, u)) === 'Realm Seekers'); resolveAll(g);
  assert.equal(obj(g, seek).counters['+1/+1'], cards);
});

test('Smaug the Magnificent hits for each Treasure as he attacks', () => {
  const { g, a, b } = playing();
  const smaug = put(g, a.id, 'Smaug the Magnificent');
  for (const u of [1, 2]) { g.act(a.id, { type: 'token', kind: 'Treasure' }); }
  const n = tokens(g, 'Treasure').length;
  attack(g, a, [smaug], b); resolveAll(g);
  const life = g.playerById(b.id).life;
  answer(g, a.id, [b.id]); resolveAll(g);
  assert.equal(g.playerById(b.id).life, life - n);
  assert.ok(n >= 0);
});

test("Azog destroys a creature and its controller amasses its power", () => {
  const { g, a, b } = playing();
  const giant = put(g, b.id, 'Hill Giant');
  put(g, a.id, "Azog, Moria's Ruin"); resolveAll(g);
  answer(g, a.id, [giant]); resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(giant));
  assert.equal(army(g, b.id)?.counters['+1/+1'], 3);
  const mine = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: g.zones.battlefield.find((u) => g.cardName(obj(g, u)) === "Azog, Moria's Ruin"), to: 'graveyard' });
  put(g, a.id, "Azog, Moria's Ruin"); resolveAll(g);
  const h = zone(g, a.id, 'hand').length; // (a copy from the opening hand may have been used)
  answer(g, a.id, [mine]); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1, 'mine: draw');
  assert.equal(army(g, a.id)?.counters['+1/+1'], 2);
});

test('Frodo, Determined Hero picks up an Equipment and takes no damage on his turn', () => {
  const { g, a, b } = playing();
  const blade = put(g, a.id, 'Lothlórien Blade');
  const frodo = put(g, a.id, 'Frodo, Determined Hero'); resolveAll(g);
  answer(g, a.id, [blade]); resolveAll(g);
  assert.equal(obj(g, blade).attachedTo, frodo);
  lands(g, b.id, 'Mountain');
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Lightning Bolt'), targets: [frodo] }); resolveAll(g);
  assert.ok(g.zones.battlefield.includes(frodo));
});

test("Bilbo's Ring: hexproof and unblockable on your turn; attacking alone draws", () => {
  const { g, a, b } = playing();
  const ring = put(g, a.id, "Bilbo's Ring"), bears = put(g, a.id, 'Grizzly Bears');
  obj(g, ring).attachedTo = bears;
  assert.ok(ch(g, bears).keywords.has('hexproof') && ch(g, bears).keywords.has('unblockable'));
  const h = zone(g, a.id, 'hand').length, life = g.playerById(a.id).life;
  attack(g, a, [bears], b); resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, h + 1);
  assert.equal(g.playerById(a.id).life, life - 1);
});

test('Seeds of Renewal costs {1} less per opponent; Cavern-Hoard Dragon less per artifact the richest opponent has', () => {
  const { g, a, b } = playing(3);
  const seeds = toHand(g, a.id, 'Seeds of Renewal');
  assert.equal(g.stateFor(a.id).mana.castable[seeds][0].cost, '{4}{G}'); // two opponents
  put(g, b.id, 'Bonesplitter'); put(g, b.id, 'Bonesplitter');
  const dragon = toHand(g, a.id, 'Cavern-Hoard Dragon');
  assert.equal(g.stateFor(a.id).mana.castable[dragon][0].cost, '{5}{R}{R}');
});

test("Arwen: other creatures enter with counters equal to her toughness", () => {
  const { g, a } = playing();
  put(g, a.id, 'Arwen, Weaver of Hope');
  const bears = put(g, a.id, 'Grizzly Bears');
  assert.equal(obj(g, bears).counters['+1/+1'], 3);
});
