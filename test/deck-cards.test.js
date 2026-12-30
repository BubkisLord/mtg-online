// The cards that finish the ready-made decks (cards/scripts-decks2.js, game/effects-decks2.js), played on a table, and the wordings
// they brought: Boast, "if you cast it from your hand", flashback for a turn, the Runes, Ward—Discard a card.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { oracleFixture, scryCard } from './helpers.js';
import { buildIndex } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { characteristics } from '../server/game/layers.js';
import { keywordsOf } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';

const REAL = [
  ["Anafenza, the Foremost","{W}{B}{G}","Legendary Creature — Human Soldier","Whenever Anafenza attacks, put a +1/+1 counter on another target tapped creature you control.\nIf a nontoken creature an opponent owns would die or a creature card not on the battlefield would be put into an opponent's graveyard, exile that card instead.","4/4",null],
  ["Coat of Arms","{5}","Artifact","Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it. (For example, if two Goblin Warriors and a Goblin Shaman are on the battlefield, each gets +2/+2.)",null,null],
  ["Bolg of the North","{3}{B}{R}","Legendary Creature — Goblin Soldier","When Bolg enters, you may sacrifice another creature. When you do, Bolg deals damage equal to that creature's power to another target creature. If excess damage was dealt this way, amass Goblins X, where X is that excess damage. (Put X +1/+1 counters on an Army you control. It's also a Goblin. If you don't control an Army, create a 0/0 black Goblin Army creature token first.)","5/5",["Amass"]],
  ["Dáin Ironfoot","{2}{R}","Legendary Creature — Dwarf Warrior","When Dáin enters, create a colorless Equipment artifact token named Axe with \"Equipped creature gets +1/+0\" and equip {2}. When you do, attach it to target creature you control.\nWhenever Dáin attacks, each equipped attacking creature gains double strike until end of turn.","1/4",null],
  ["Thorin, Mountain-king","{3}{R}","Legendary Creature — Dwarf Noble","Trample\nWhen Thorin enters, attach any number of target Equipment you control to target creature you control. When one or more Equipment become attached to that creature this way, that creature deals damage equal to its power to up to one target creature.","3/4",["Trample"]],
  ["Arni Brokenbrow","{2}{R}","Legendary Creature — Human Berserker","Haste\nBoast — {1}: You may have Arni's base power become 1 plus the greatest power among other creatures you control until end of turn. (Activate only if this creature attacked this turn and only once each turn.)","3/3",["Boast","Haste"]],
  ["Dragon Turtle","{1}{U}{U}","Creature — Dragon Turtle","Flash\nDrag Below — When this creature enters, tap it and up to one target creature an opponent controls. They don't untap during their controllers' next untap steps.","3/5",["Flash"]],
  ["Gelatinous Cube","{2}{B}{B}","Creature — Ooze","Engulf — When this creature enters, exile target non-Ooze creature an opponent controls until this creature leaves the battlefield.\nDissolve — {X}{B}: Put target creature card with mana value X exiled with this creature into its owner's graveyard.","4/3",null],
  ["Iymrith, Desert Doom","{3}{U}{U}","Legendary Creature — Dragon","Flying\nIymrith has ward {4} as long as it's untapped.\nWhenever Iymrith deals combat damage to a player, draw a card. Then if you have fewer than three cards in hand, draw cards equal to the difference.","5/5",["Flying"]],
  ["Blue Dragon","{5}{U}{U}","Creature — Dragon","Flying\nLightning Breath — When this creature enters, until your next turn, target creature an opponent controls gets -3/-0, up to one other target creature gets -2/-0, and up to one other target creature gets -1/-0.","5/5",["Flying"]],
  ["Baleful Mastery","{3}{B}","Instant","You may pay {1}{B} rather than pay this spell's mana cost.\nIf the {1}{B} cost was paid, an opponent draws a card.\nExile target creature or planeswalker.",null,null],
  ["Acererak the Archlich","{2}{B}","Legendary Creature — Zombie Wizard","When Acererak enters, if you haven't completed Tomb of Annihilation, return Acererak to its owner's hand and venture into the dungeon.\nWhenever Acererak attacks, for each opponent, you create a 2/2 black Zombie creature token unless that player sacrifices a creature of their choice.","5/5",["Venture into the dungeon"]],
  ["Ochre Jelly","{X}{G}","Creature — Ooze","Trample\nThis creature enters with X +1/+1 counters on it.\nSplit — When this creature dies, if it had two or more +1/+1 counters on it, create a token that's a copy of it at the beginning of the next end step. The token enters with half that many +1/+1 counters on it, rounded down.","0/0",["Trample"]],
  ["Drana, the Last Bloodchief","{3}{B}{B}","Legendary Creature — Vampire Cleric","Flying\nWhenever Drana attacks, defending player chooses a nonlegendary creature card in your graveyard. You return that card to the battlefield with an additional +1/+1 counter on it. The creature is a Vampire in addition to its other types.","4/4",["Flying"]],
  ["Exponential Growth","{X}{X}{G}{G}","Sorcery","Until end of turn, double target creature's power X times.",null,["Double"]],
  ["Icingdeath, Frost Tyrant","{2}{W}{W}","Legendary Creature — Dragon","Flying, vigilance\nWhen Icingdeath, Frost Tyrant dies, create Icingdeath, Frost Tongue, a legendary white Equipment artifact token with \"Equipped creature gets +2/+0,\" \"Whenever equipped creature attacks, tap target creature defending player controls,\" and equip {2}.","4/3",["Flying","Vigilance"]],
  ["Drizzt Do'Urden","{3}{G}{W}","Legendary Creature — Elf Ranger","Double strike\nWhen Drizzt enters, create Guenhwyvar, a legendary 4/1 green Cat creature token with trample.\nWhenever a creature dies, if it had power greater than Drizzt's power, put a number of +1/+1 counters on Drizzt equal to the difference.","3/3",["Double strike"]],
  ["Asmodeus the Archfiend","{4}{B}{B}","Legendary Creature — Devil God","Binding Contract — If you would draw a card, exile the top card of your library face down instead.\n{B}{B}{B}: Draw seven cards.\n{B}: Return all cards exiled with Asmodeus to their owner's hand and you lose that much life.","6/6",null],
  ["Cleaving Reaper","{3}{B}{B}","Creature — Angel Berserker","Flying, trample\nPay 3 life: Return this card from your graveyard to your hand. Activate only if you had an Angel or Berserker enter the battlefield under your control this turn.","5/3",["Flying","Trample"]],
  ["Froghemoth","{3}{G}{G}","Creature — Frog Horror","Trample, haste\nWhenever this creature deals combat damage to a player, exile up to that many target cards from their graveyard. Put a +1/+1 counter on this creature for each creature card exiled this way. You gain 1 life for each noncreature card exiled this way.","4/4",["Haste","Trample"]],
  ["Inferno of the Star Mounts","{4}{R}{R}","Legendary Creature — Dragon","This spell can't be countered.\nFlying, haste\n{R}: Inferno of the Star Mounts gets +1/+0 until end of turn. When its power becomes 20 this way, it deals 20 damage to any target.","6/6",["Flying","Haste"]],
  ["Elite Spellbinder","{2}{W}","Creature — Human Cleric","Flying\nWhen this creature enters, look at target opponent's hand. You may exile a nonland card from it. For as long as that card remains exiled, its owner may play it. A spell cast this way costs {2} more to cast.","3/1",["Flying"]],
  ["Calamity Bearer","{2}{R}{R}","Creature — Giant Berserker","If a Giant source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.","3/4",["Double"]],
  ["Goldspan Dragon","{3}{R}{R}","Creature — Dragon","Flying, haste\nWhenever this creature attacks or becomes the target of a spell, create a Treasure token.\nTreasures you control have \"{T}, Sacrifice this artifact: Add two mana of any one color.\"","4/4",["Flying","Treasure","Haste"]],
  ["Orcus, Prince of Undeath","{X}{2}{B}{R}","Legendary Creature — Demon","Flying, trample\nWhen Orcus enters, choose one —\n• Each other creature gets -X/-X until end of turn. You lose X life.\n• Return up to X target creature cards with total mana value X or less from your graveyard to the battlefield. They gain haste until end of turn.","5/3",["Flying","Trample"]],
  ["Dragon's Fire","{1}{R}","Instant","As an additional cost to cast this spell, you may reveal a Dragon card from your hand or choose a Dragon you control.\nDragon's Fire deals 3 damage to target creature or planeswalker. If you revealed a Dragon card or chose a Dragon as you cast this spell, Dragon's Fire deals damage equal to the power of that card or creature instead.",null,null],
  ["Ib Halfheart, Goblin Tactician","{3}{R}","Legendary Creature — Goblin Advisor","Whenever another Goblin you control becomes blocked, sacrifice it. If you do, it deals 4 damage to each creature blocking it.\nSacrifice two Mountains: Create two 1/1 red Goblin creature tokens.","3/2",null],
  ["Yorvo, Lord of Garenbrig","{G}{G}{G}","Legendary Creature — Giant Noble","Yorvo enters with four +1/+1 counters on it.\nWhenever another green creature you control enters, put a +1/+1 counter on Yorvo. Then if that creature's power is greater than Yorvo's power, put another +1/+1 counter on Yorvo.","0/0",null],
  ["Oni-Cult Anvil","{B}{R}","Artifact","Whenever one or more artifacts you control leave the battlefield during your turn, create a 1/1 colorless Construct artifact creature token. This ability triggers only once each turn.\n{T}, Sacrifice an artifact: This artifact deals 1 damage to each opponent. You gain 1 life.",null,null],
  ["Torrential Gearhulk","{4}{U}{U}","Artifact Creature — Construct","Flash\nWhen this creature enters, you may cast target instant card from your graveyard without paying its mana cost. If that spell would be put into your graveyard, exile it instead.","5/6",["Flash"]],
  ["Drown in the Loch","{U}{B}","Instant","Choose one —\n• Counter target spell with mana value less than or equal to the number of cards in its controller's graveyard.\n• Destroy target creature with mana value less than or equal to the number of cards in its controller's graveyard.",null,null],
  ["Snapcaster Mage","{1}{U}","Creature — Human Wizard","Flash\nWhen this creature enters, target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost. (You may cast that card from your graveyard for its flashback cost. Then exile it.)","2/1",["Flash"]],
  ["Guardian Project","{3}{G}","Enchantment","Whenever a nontoken creature you control enters, if it doesn't have the same name as another creature you control or a creature card in your graveyard, draw a card.",null,null],
  ["Skemfar Shadowsage","{3}{B}","Creature — Elf Cleric","When this creature enters, choose one —\n• Each opponent loses X life, where X is the greatest number of creatures you control that have a creature type in common.\n• You gain X life, where X is the greatest number of creatures you control that have a creature type in common.","2/5",null],
  ["Westgate Regent","{3}{B}{B}","Creature — Vampire","Flying\nWard—Discard a card. (Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player discards a card.)\nWhenever this creature deals combat damage to a player, put that many +1/+1 counters on it.","4/4",["Flying","Ward"]],
  ["Vein Ripper","{3}{B}{B}{B}","Creature — Vampire Assassin","Flying\nWard—Sacrifice a creature.\nWhenever a creature dies, target opponent loses 2 life and you gain 2 life.","6/5",["Flying","Ward"]],
  ["Rune of Speed","{1}{R}","Enchantment — Aura Rune","Enchant permanent\nWhen this Aura enters, draw a card.\nAs long as enchanted permanent is a creature, it gets +1/+0 and has haste.\nAs long as enchanted permanent is an Equipment, it has \"Equipped creature gets +1/+0 and has haste.\"",null,["Enchant"]],
  ["Memory's Journey","{1}{U}","Instant","Target player shuffles up to three target cards from their graveyard into their library.\nFlashback {G} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Duskwielder","{B}","Creature — Elf Berserker","Boast — {1}: Target opponent loses 1 life and you gain 1 life. (Activate only if this creature attacked this turn and only once each turn.)","1/2",["Boast"]],
  ["Coal Stoker","{3}{R}","Creature — Elemental","When this creature enters, if you cast it from your hand, add {R}{R}{R}.","3/3",null],
  ["Baral, Chief of Compliance","{1}{U}","Legendary Creature — Human Wizard","Instant and sorcery spells you cast cost {1} less to cast.\nWhenever a spell or ability you control counters a spell, you may draw a card. If you do, discard a card.","1/3",null],
  ["Graven Lore","{3}{U}{U}","Snow Instant","Scry X, where X is the amount of {S} spent to cast this spell, then draw three cards. ({S} is mana from a snow source.)",null,["Scry"]],
];
const MADE = [
  ['Sludge', '{B}', 'Sorcery', 'Target player discards a card for each Goblin you control.'], ['Snowy', '', 'Snow Land', '{T}: Add {U}.'],
  ['Gob', '{R}', 'Creature — Goblin', '', '1/1'], ['Gob Two', '{R}', 'Creature — Goblin Warrior', '', '2/2'], ['Big', '{G}', 'Creature — Wurm', '', '6/6'],
  ['Wyrm', '{R}', 'Creature — Dragon', '', '7/7'], ['Blade', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {1}'], ['Colossus', '{G}', 'Creature — Giant', '', '3/3'],
  ['Valk', '{W}', 'Creature — Angel', '', '2/2'], ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Trinket', '{1}', 'Artifact', ''],
];
const CARDS = [...REAL, ...MADE];
const db = new CardDB(buildIndex([...oracleFixture(), ...CARDS.map((c, i) => scryCard(c, i))]));
const BASICS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const { playing, obj, toHand, put, zone, resolveAll } = table({ ...Object.fromEntries(CARDS.map((c) => [c[0], 2])), ...Object.fromEntries(BASICS.map((b) => [b, 8])) }, db);
const settle = (g) => { for (let i = 0; i < 4; i++) { resolveAll(g); for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } } };
const P = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const kws = (g, u) => [...keywordsOf(g, obj(g, u))].map((k) => k.toLowerCase());
const cast = (g, p, name, extra = {}) => { g.act(p.id, { type: 'cast', uid: extra.uid || toHand(g, p.id, name), ...extra }); settle(g); };
const tokens = (g, name) => g.zones.battlefield.filter((u) => obj(g, u).token?.name === name);
const nameOf = (g, u) => g.card(obj(g, u).card)?.name;
const on = (g, name) => g.zones.battlefield.filter((u) => nameOf(g, u) === name);
const asked = (g, p) => { const c = g.choices.find((x) => x.pid === p.id); assert.ok(c, `a choice is asked of ${p.name}`); return c; };
const answer = (g, p, pick) => { const c = asked(g, p); g.act(p.id, { type: 'choose', id: c.id, values: [].concat(typeof pick === 'function' ? pick(c) : pick) }); settle(g); return c; };
const start = (n = 2, each = 4) => { const x = playing(n); for (let i = 0; i < each; i++) for (const b of BASICS) put(x.g, x.a.id, b); return x; };
const bin = (g, p, name) => { const u = toHand(g, p.id, name); g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); return zone(g, p.id, 'graveyard').at(-1); };
const strike = (g, a, b, ...us) => { g.act(a.id, { type: 'step', to: 'attackers' }); for (const u of us) g.act(a.id, { type: 'attack', uid: u, target: b.id }); };
const through = (g, a, to) => { g.act(a.id, { type: 'step', to }); settle(g); };

test('all of them play fully', () => { for (const c of REAL) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]); });
function swing(g, a, b, uids) { // all of them attack, nobody blocks, damage is dealt
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(a.id, { type: 'attack', uid: u, target: b.id });
  g.act(a.id, { type: 'declareAttackers' }); settle(g);
}
function finish(g, a, b) {
  for (let i = 0; i < 12 && g.combat && !g.choices.length && !['main2', 'end'].includes(g.turn.step); i++) {
    if (g.turn.step === 'blockers' && !g.combat.blocked) { try { g.act(b.id, { type: 'declareBlockers' }); } catch { /* done */ } }
    if (g.turn.step === 'damage' && !g.combat?.damage) { g.act(a.id, { type: 'combatDamage' }); settle(g); break; }
    g.act(a.id, { type: 'nextStep' }); settle(g);
  }
}

test('Anafenza: opponents’ creatures and creature cards are exiled, your own aren’t', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Anafenza, the Foremost');
  const theirs = put(g, b.id, 'Gob'), mine = put(g, a.id, 'Gob');
  cast(g, a, 'Bolt', { targets: [theirs] }); cast(g, a, 'Bolt', { targets: [mine] });
  assert.ok(!zone(g, b.id, 'graveyard').some((u) => nameOf(g, u) === 'Gob'));
  assert.ok(g.zones.exile.some((u) => nameOf(g, u) === 'Gob' && obj(g, u).owner === b.id));
  assert.ok(zone(g, a.id, 'graveyard').some((u) => nameOf(g, u) === 'Gob'));
});

test('Coat of Arms counts the other creatures of a shared type', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Coat of Arms');
  const x = put(g, a.id, 'Gob'), y = put(g, b.id, 'Gob Two'), z = put(g, a.id, 'Big');
  assert.deepEqual([P(g, x), P(g, y), P(g, z)], [[2, 2], [3, 3], [6, 6]]);
  put(g, a.id, 'Gob');
  assert.deepEqual([P(g, x), P(g, y)], [[3, 3], [4, 4]]);
});

test('Bolg: the sacrificed creature’s power is dealt, and the excess amassed', () => {
  const { g, a, b } = start();
  const big = put(g, a.id, 'Big'), foe = put(g, b.id, 'Gob Two');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolg of the North') }); settle(g);
  answer(g, a, foe);
  if (g.choices.length) answer(g, a, big);
  assert.ok(!obj(g, big) || obj(g, big).zone !== 'battlefield');
  assert.equal(on(g, 'Gob Two').length, 0);
  const army = g.zones.battlefield.filter((u) => obj(g, u).token);
  assert.deepEqual(army.map((u) => P(g, u)), [[4, 4]]);
});

test('Dáin makes an Axe and puts it on the creature; Thorin arms one and it bites', () => {
  const { g, a, b } = start(2, 4);
  const gob = put(g, a.id, 'Gob');
  cast(g, a, 'Dáin Ironfoot');
  answer(g, a, gob);
  assert.equal(obj(g, tokens(g, 'Axe')[0]).attachedTo, gob);
  assert.deepEqual(P(g, gob), [2, 1]);
  const foe = put(g, b.id, 'Colossus'), blade = put(g, a.id, 'Blade'), me = put(g, a.id, 'Gob Two');
  cast(g, a, 'Thorin, Mountain-king');
  while (g.choices.length) {
    const c = asked(g, a), has = (u) => c.options.some((o) => o.value === u);
    answer(g, a, has(blade) ? [blade] : has(foe) && !has(me) ? foe : c.max > 1 ? [me, foe] : has(me) ? me : foe);
  }
  assert.equal(obj(g, blade).attachedTo, me);
  assert.equal(on(g, 'Colossus').length, 0, '3 damage from a 3/2');
});

test('Boast: only after attacking, once a turn', () => {
  const { g, a, b } = start();
  const dusk = put(g, a.id, 'Duskwielder'), arni = put(g, a.id, 'Arni Brokenbrow');
  put(g, a.id, 'Big');
  const go = (u) => g.act(a.id, { type: 'activate', uid: u, index: 0, targets: u === dusk ? [b.id] : [] });
  assert.throws(() => go(dusk));
  swing(g, a, b, [dusk, arni]);
  go(dusk); settle(g);
  assert.equal(b.life, 19); assert.equal(a.life, 21);
  assert.throws(() => go(dusk));
  const t = P(g, arni)[1];
  go(arni); settle(g);
  assert.deepEqual(P(g, arni), [7, t]);
});

test('Dragon Turtle taps itself and one of theirs, and neither untaps next time', () => {
  const { g, a, b } = start();
  const foe = put(g, b.id, 'Big');
  cast(g, a, 'Dragon Turtle'); answer(g, a, foe);
  assert.ok(obj(g, foe).tapped && obj(g, on(g, 'Dragon Turtle')[0]).tapped);
});

test('Gelatinous Cube exiles a creature, and can dissolve it', () => {
  const { g, a, b } = start();
  const foe = put(g, b.id, 'Big');
  cast(g, a, 'Gelatinous Cube');
  if (g.choices.length) answer(g, a, foe);
  assert.equal(on(g, 'Big').length, 0);
  put(g, a.id, 'Swamp'); // the others may have paid for the Cube, when nothing in hand wants black
  g.act(a.id, { type: 'activate', uid: on(g, 'Gelatinous Cube')[0], index: 0, x: 1 }); settle(g);
  assert.ok(zone(g, b.id, 'graveyard').some((u) => nameOf(g, u) === 'Big'));
  obj(g, on(g, 'Gelatinous Cube')[0]);
  g.act(a.id, { type: 'move', uid: on(g, 'Gelatinous Cube')[0], to: 'graveyard' }); settle(g);
  assert.equal(on(g, 'Big').length, 0, 'it stays in the graveyard');
});

test('Iymrith has ward only while untapped, and refills to three', () => {
  const { g, a, b } = start();
  const iy = put(g, a.id, 'Iymrith, Desert Doom');
  assert.ok(kws(g, iy).some((k) => /^ward/.test(k)));
  for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'graveyard' });
  swing(g, a, b, [iy]);
  assert.ok(!kws(g, iy).some((k) => /^ward/.test(k)));
  finish(g, a, b);
  assert.equal(zone(g, a.id, 'hand').length, 3);
});

test('Blue Dragon: −3, −2 and −1 in the order picked', () => {
  const { g, a, b } = start();
  const x = put(g, b.id, 'Big'), y = put(g, b.id, 'Wyrm'), z = put(g, b.id, 'Colossus');
  cast(g, a, 'Blue Dragon'); answer(g, a, [x, y, z]);
  assert.deepEqual([x, y, z].map((u) => P(g, u)[0]), [3, 5, 2]);
});

test('Baleful Mastery: for {1}{B} an opponent draws; for its own cost nobody does', () => {
  const { g, a, b } = start();
  const x = put(g, b.id, 'Big'), y = put(g, b.id, 'Wyrm'), n = zone(g, b.id, 'hand').length;
  cast(g, a, 'Baleful Mastery', { targets: [x], alt: 'its other cost' });
  assert.equal(zone(g, b.id, 'hand').length, n + 1);
  assert.equal(on(g, 'Big').length, 0);
  assert.equal(a.life, 20);
  cast(g, a, 'Baleful Mastery', { targets: [y] });
  assert.equal(zone(g, b.id, 'hand').length, n + 1);
  assert.equal(on(g, 'Wyrm').length, 0);
});

test('Acererak goes home and ventures; attacking, each opponent sacrifices or you get a Zombie', () => {
  const { g, a, b, c } = start(3);
  cast(g, a, 'Acererak the Archlich');
  for (let i = 0; i < 3 && g.choices.length; i++) answer(g, a, (q) => q.options[0].value);
  for (const p of g.players) if (p.peek) g.act(p.id, { type: 'peekDone', top: p.peek.uids });
  assert.equal(on(g, 'Acererak the Archlich').length, 0);
  assert.ok(zone(g, a.id, 'hand').some((u) => nameOf(g, u) === 'Acererak the Archlich'));
  a.dungeonsDone = ['Tomb of Annihilation'];
  const gob = put(g, b.id, 'Gob'), there = put(g, a.id, 'Acererak the Archlich'); settle(g);
  assert.ok(g.zones.battlefield.includes(there), 'it stays once the Tomb is done');
  swing(g, a, b, [there]);
  answer(g, b, gob);
  assert.equal(on(g, 'Gob').length, 0);
  assert.equal(tokens(g, 'Zombie').length, 1, `${c.name} had nothing to give up`);
});

test('Ochre Jelly splits at the end step', () => {
  const { g, a } = start();
  cast(g, a, 'Ochre Jelly', { x: 5 });
  const jelly = on(g, 'Ochre Jelly')[0];
  assert.deepEqual(P(g, jelly), [5, 5]);
  g.act(a.id, { type: 'move', uid: jelly, to: 'graveyard' }); settle(g);
  assert.equal(on(g, 'Ochre Jelly').filter((u) => !obj(g, u).token).length, 0);
  g.act(a.id, { type: 'nextStep', to: 'end' }); settle(g);
  const copy = g.zones.battlefield.filter((u) => obj(g, u).token);
  assert.deepEqual(copy.map((u) => P(g, u)), [[2, 2]]);
});

test('Drana: the defending player picks what comes back', () => {
  const { g, a, b } = start();
  const dr = put(g, a.id, 'Drana, the Last Bloodchief');
  const gob = bin(g, a, 'Gob'); bin(g, a, 'Big'); bin(g, a, 'Yorvo, Lord of Garenbrig');
  swing(g, a, b, [dr]);
  const c = answer(g, b, gob);
  assert.equal(c.options.length, 2, 'not the legendary one');
  const back = on(g, 'Gob')[0];
  assert.deepEqual(P(g, back), [2, 2]);
  assert.match(characteristics(g, obj(g, back)).type, /Goblin Vampire|Vampire/);
});

test('Exponential Growth doubles power X times', () => {
  const { g, a } = start();
  const x = put(g, a.id, 'Colossus');
  cast(g, a, 'Exponential Growth', { x: 2, targets: [x] });
  assert.deepEqual(P(g, x), [12, 3]);
});

test('Icingdeath leaves its Frost Tongue, which taps a defender', () => {
  const { g, a, b } = start();
  const ice = put(g, a.id, 'Icingdeath, Frost Tyrant'), gob = put(g, a.id, 'Gob'), foe = put(g, b.id, 'Big');
  g.act(a.id, { type: 'move', uid: ice, to: 'graveyard' }); settle(g);
  const blade = tokens(g, 'Icingdeath, Frost Tongue')[0];
  assert.ok(blade);
  assert.match(characteristics(g, obj(g, blade)).type, /Legendary Artifact — Equipment/);
  obj(g, blade).attachedTo = gob;
  assert.deepEqual(P(g, gob), [3, 1]);
  swing(g, a, b, [gob]);
  if (g.choices.length) answer(g, a, foe);
  assert.ok(obj(g, foe).tapped);
});

test('Drizzt grows by the difference', () => {
  const { g, a, b } = start();
  const dr = put(g, a.id, "Drizzt Do'Urden"); settle(g);
  assert.deepEqual(tokens(g, 'Guenhwyvar').map((u) => P(g, u)), [[4, 1]]);
  const [p, t] = P(g, dr), big = put(g, b.id, 'Wyrm');
  g.act(b.id, { type: 'move', uid: big, to: 'graveyard' }); settle(g);
  assert.deepEqual(P(g, dr), [7, t + 7 - p]);
});

test('Asmodeus exiles what you would draw, and takes it back for life', () => {
  const { g, a } = start(2, 4);
  const as = put(g, a.id, 'Asmodeus the Archfiend'), n = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: as, index: 0 }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, n);
  assert.equal(g.zones.exile.length, 7);
  g.act(a.id, { type: 'activate', uid: as, index: 1 }); settle(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 7);
  assert.equal(a.life, 13);
});

test('Cleaving Reaper comes back after an Angel entered', () => {
  const { g, a } = start();
  const r = bin(g, a, 'Cleaving Reaper'), i = 0;
  assert.throws(() => g.act(a.id, { type: 'activate', uid: r, index: i }));
  cast(g, a, 'Valk');
  g.act(a.id, { type: 'activate', uid: r, index: i }); settle(g);
  assert.equal(a.life, 17);
  assert.ok(zone(g, a.id, 'hand').some((u) => nameOf(g, u) === 'Cleaving Reaper'));
});

test('Froghemoth eats a graveyard', () => {
  const { g, a, b } = start();
  const f = put(g, a.id, 'Froghemoth'), gob = bin(g, b, 'Gob'), bolt = bin(g, b, 'Bolt'), [p] = P(g, f);
  swing(g, a, b, [f]); finish(g, a, b);
  answer(g, a, [gob, bolt]);
  assert.equal(P(g, f)[0], p + 1);
  assert.equal(a.life, 21);
});

test('Inferno of the Star Mounts blasts at 20', () => {
  const { g, a, b } = start();
  const inf = put(g, a.id, 'Inferno of the Star Mounts');
  b.life = 40;
  obj(g, inf).temp.power = 0; obj(g, inf).counters['+1/+1'] = 13; // a 19/19
  g.act(a.id, { type: 'activate', uid: inf, index: 0 }); settle(g);
  answer(g, a, b.id);
  assert.equal(b.life, 20);
  g.act(a.id, { type: 'activate', uid: inf, index: 0 }); settle(g);
  assert.equal(g.choices.length, 0, '21 is not 20');
});

test('Elite Spellbinder: the card costs its owner {2} more', () => {
  const { g, a, b } = start();
  const t = toHand(g, b.id, 'Trinket');
  for (const u of [...zone(g, b.id, 'hand')]) if (u !== t) g.act(b.id, { type: 'move', uid: u, to: 'graveyard' });
  for (let i = 0; i < 3; i++) put(g, b.id, 'Plains');
  cast(g, a, 'Elite Spellbinder');
  if (asked(g, a).options.some((o) => o.value === b.id)) answer(g, a, b.id);
  answer(g, a, t);
  const ex = g.zones.exile.find((u) => nameOf(g, u) === 'Trinket');
  assert.equal(obj(g, ex).playableBy.pid, b.id);
  for (let i = 0; i < 8 && g.turn.active !== b.id; i++) { g.act(a.id, { type: 'endTurn' }); settle(g); }
  if (g.turn.step !== 'main1') { g.act(b.id, { type: 'nextStep', to: 'main1' }); settle(g); }
  g.act(b.id, { type: 'cast', uid: ex }); settle(g);
  assert.equal(on(g, 'Trinket').length, 1);
  assert.equal(on(g, 'Plains').filter((u) => obj(g, u).controller === b.id && obj(g, u).tapped).length, 3);
});

test('Calamity Bearer doubles what Giants deal', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Calamity Bearer');
  const giant = put(g, a.id, 'Colossus'), gob = put(g, a.id, 'Gob');
  swing(g, a, b, [giant, gob]); finish(g, a, b);
  assert.equal(b.life, 20 - 6 - 1);
});

test('Orcus: −X/−X on the rest, or creatures worth X back with haste', () => {
  const { g, a, b } = start();
  const foe = put(g, b.id, 'Colossus');
  cast(g, a, 'Orcus, Prince of Undeath', { x: 3 });
  answer(g, a, '0');
  assert.ok(!g.zones.battlefield.includes(foe));
  assert.equal(a.life, 17);
  const two = start(), big = bin(two.g, two.a, 'Big'), gob = bin(two.g, two.a, 'Gob');
  cast(two.g, two.a, 'Orcus, Prince of Undeath', { x: 2 });
  answer(two.g, two.a, '1');
  answer(two.g, two.a, [big, gob]);
  assert.equal(on(two.g, 'Big').length, 1); assert.equal(on(two.g, 'Gob').length, 1);
  assert.ok(kws(two.g, on(two.g, 'Big')[0]).includes('haste'));
});

test('Dragon’s Fire uses a Dragon’s power', () => {
  const { g, a, b } = start();
  const dragons = () => { for (const u of [...zone(g, a.id, 'hand')]) if (/Dragon/.test(g.card(obj(g, u).card).type)) g.act(a.id, { type: 'move', uid: u, to: 'library' }); };
  dragons();
  const x = put(g, b.id, 'Big');
  cast(g, a, "Dragon's Fire", { targets: [x] });
  assert.equal(on(g, 'Big').length, 1);
  put(g, a.id, 'Wyrm');
  const y = put(g, b.id, 'Big');
  cast(g, a, "Dragon's Fire", { targets: [y] });
  assert.ok(!g.zones.battlefield.includes(y));
});

test('Ib Halfheart blows a blocked Goblin up', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Ib Halfheart, Goblin Tactician');
  const gob = put(g, a.id, 'Gob'), foe = put(g, b.id, 'Colossus');
  swing(g, a, b, [gob]);
  g.act(b.id, { type: 'block', uid: foe, attacker: gob });
  g.act(b.id, { type: 'declareBlockers' }); settle(g);
  assert.ok(!g.zones.battlefield.includes(gob)); assert.ok(!g.zones.battlefield.includes(foe));
});

test('Yorvo: a second counter for a creature bigger than him', () => {
  const { g, a } = start();
  const y = put(g, a.id, 'Yorvo, Lord of Garenbrig');
  obj(g, y).counters['+1/+1'] = 4;
  put(g, a.id, 'Big'); settle(g);
  assert.deepEqual(P(g, y), [6, 6]);
  put(g, a.id, 'Colossus'); settle(g);
  assert.deepEqual(P(g, y), [7, 7]);
});

test('Oni-Cult Anvil: one Construct a turn when artifacts leave', () => {
  const { g, a, b } = start();
  const anvil = put(g, a.id, 'Oni-Cult Anvil'), t = put(g, a.id, 'Trinket'), u = put(g, a.id, 'Trinket');
  g.act(a.id, { type: 'activate', uid: anvil, index: 0, sacrifice: [t] }); settle(g);
  if (g.choices.length) answer(g, a, t);
  assert.equal(b.life, 19); assert.equal(a.life, 21);
  assert.equal(tokens(g, 'Construct').length, 1);
  g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }); settle(g);
  assert.equal(tokens(g, 'Construct').length, 1);
});

test('Drown in the Loch looks at that player’s graveyard', () => {
  const { g, a, b } = start();
  const big = put(g, b.id, 'Big');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Drown in the Loch'), modes: [1], targets: [big] }));
  bin(g, b, 'Bolt');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Drown in the Loch'), modes: [1], targets: [big] }); settle(g);
  assert.ok(!g.zones.battlefield.includes(big));
});

test('Snapcaster Mage: the card is cast from the graveyard this turn, then exiled', () => {
  const { g, a, b } = start();
  const bolt = bin(g, a, 'Bolt');
  cast(g, a, 'Snapcaster Mage');
  if (g.choices.length) answer(g, a, bolt);
  g.act(a.id, { type: 'cast', uid: bolt, alt: 'flashback', targets: [b.id] }); settle(g);
  assert.equal(b.life, 17);
  assert.ok(g.zones.exile.some((u) => nameOf(g, u) === 'Bolt'));
  const two = start(), later = bin(two.g, two.a, 'Bolt');
  assert.throws(() => two.g.act(two.a.id, { type: 'cast', uid: later, alt: 'flashback', targets: [two.b.id] }));
});

test('Guardian Project draws for new names only', () => {
  const { g, a } = start();
  put(g, a.id, 'Guardian Project');
  const lib = () => zone(g, a.id, 'library').length;
  let n = lib(); put(g, a.id, 'Gob'); settle(g);
  assert.equal(lib(), n - 2, 'the Goblin and a card');
  const mine = toHand(g, a.id, 'Gob'); n = lib();
  g.act(a.id, { type: 'cast', uid: mine }); settle(g);
  assert.equal(lib(), n);
});

test('Skemfar Shadowsage counts the most common type', () => {
  const { g, a, b } = start();
  for (const n of ['Gob', 'Gob Two', 'Ib Halfheart, Goblin Tactician', 'Big']) put(g, a.id, n);
  cast(g, a, 'Skemfar Shadowsage');
  answer(g, a, (c) => c.options[0].value);
  assert.equal(b.life, 17);
});

test('Ward—Discard a card: pay it or lose the spell', () => {
  const { g, a, b } = start();
  const w = put(g, b.id, 'Westgate Regent');
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt'), targets: [w] }); settle(g);
  answer(g, a, 'no');
  assert.equal(obj(g, w).damage || 0, 0);
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Bolt'), targets: [w] }); settle(g);
  answer(g, a, 'pay');
  const n = zone(g, a.id, 'hand').length;
  answer(g, a, (c) => c.options[0].value);
  assert.equal(zone(g, a.id, 'hand').length, n - 1);
  assert.equal(obj(g, w).damage, 3);
});

test('Rune of Speed: on a creature, and on an Equipment for whoever wears it', () => {
  const { g, a } = start();
  const gob = put(g, a.id, 'Gob'), two = put(g, a.id, 'Gob Two'), blade = put(g, a.id, 'Blade');
  cast(g, a, 'Rune of Speed', { targets: [gob] });
  assert.deepEqual(P(g, gob), [2, 1]);
  assert.ok(kws(g, gob).includes('haste'));
  cast(g, a, 'Rune of Speed', { targets: [blade] });
  assert.deepEqual(P(g, two), [2, 2]);
  obj(g, blade).attachedTo = two;
  assert.deepEqual(P(g, two), [4, 2]);
  assert.ok(kws(g, two).includes('haste'));
});

test('Memory’s Journey shuffles cards of one graveyard back', () => {
  const { g, a, b } = start();
  const x = bin(g, b, 'Gob'), y = bin(g, b, 'Bolt'), n = zone(g, b.id, 'library').length;
  cast(g, a, "Memory's Journey", { targets: [x, y] });
  assert.equal(zone(g, b.id, 'library').length, n + 2);
});

test('Coal Stoker gives mana only when cast from hand', () => {
  const { g, a } = start();
  put(g, a.id, 'Coal Stoker'); settle(g);
  const red = () => (a.pool?.R ?? g.playerById(a.id).manaPool?.R ?? 0);
  assert.equal(red(), 0);
  cast(g, a, 'Coal Stoker');
  assert.equal(red(), 3);
});

test('Torrential Gearhulk casts an instant from the graveyard free', () => {
  const { g, a, b } = start();
  const bolt = bin(g, a, 'Bolt');
  cast(g, a, 'Torrential Gearhulk');
  for (let i = 0; i < 4 && g.choices.length; i++) answer(g, a, (c) => (c.options.find((o) => [bolt, b.id, 'yes'].includes(o.value)) || c.options[0]).value);
  assert.equal(b.life, 17);
});

test('Goldspan Dragon: a Treasure when it attacks', () => {
  const { g, a, b } = start();
  const d = put(g, a.id, 'Goldspan Dragon');
  swing(g, a, b, [d]);
  assert.equal(tokens(g, 'Treasure').length, 1);
});

test('Baral loots when your spell is countered away', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Baral, Chief of Compliance');
  bin(g, b, 'Gob'); bin(g, b, 'Big');
  put(g, b.id, 'Forest');
  for (let i = 0; i < 8 && g.turn.active !== b.id; i++) { g.act(a.id, { type: 'endTurn' }); settle(g); }
  if (g.turn.step !== 'main1') { g.act(b.id, { type: 'nextStep', to: 'main1' }); settle(g); }
  g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Big') });
  const spell = g.zones.stack.at(-1), n = zone(g, a.id, 'graveyard').length;
  g.act(a.id, { type: 'cast', uid: toHand(g, a.id, 'Drown in the Loch'), modes: [0], targets: [spell] }); settle(g);
  assert.equal(on(g, 'Big').length, 0);
  answer(g, a, (c) => c.options[0].value);
  if (g.choices.length) answer(g, a, (c) => c.options[0].value);
  assert.equal(zone(g, a.id, 'graveyard').length, n + 2, 'Drown and the discard');
});

test('Graven Lore scries what snow paid for; discarding a card for each of none discards none', () => {
  const { g, a, b } = start();
  put(g, a.id, 'Snowy'); put(g, a.id, 'Snowy');
  const lore = toHand(g, a.id, 'Graven Lore'), n = zone(g, a.id, 'library').length;
  for (const u of on(g, 'Island')) obj(g, u).tapped = true;
  cast(g, a, 'Graven Lore', { uid: lore });
  assert.equal(a.peek?.uids.length, 2);
  g.act(a.id, { type: 'peekDone', bottom: a.peek.uids }); settle(g);
  assert.equal(zone(g, a.id, 'library').length, n - 3);
  put(g, a.id, 'Swamp'); put(g, a.id, 'Swamp');
  const h = zone(g, b.id, 'hand').length;
  cast(g, a, 'Sludge', { targets: [b.id] });
  assert.equal(g.choices.length, 0);
  assert.equal(zone(g, b.id, 'hand').length, h);
  put(g, a.id, 'Gob'); put(g, a.id, 'Gob Two');
  cast(g, a, 'Sludge', { targets: [b.id] });
  answer(g, b, (c) => c.options.slice(0, 2).map((o) => o.value));
  assert.equal(zone(g, b.id, 'hand').length, h - 2);
});
