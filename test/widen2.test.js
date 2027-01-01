// The second batch of the most-played Commander cards (cards/scripts-widen2.js, game/effects-widen2.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';
import { cantBlock } from '../server/game/combat.js';

const REAL = [
  ["Roaming Throne","{4}","Artifact Creature — Golem","Ward {2}\nAs this creature enters, choose a creature type.\nThis creature is the chosen type in addition to its other types.\nIf a triggered ability of another creature you control of the chosen type triggers, it triggers an additional time.","4/4",["Ward"]],
  ["Harmonic Prodigy","{1}{R}","Creature — Human Wizard","Prowess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)\nIf a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time.","1/3",["Prowess"]],
  ["Ancient Greenwarden","{4}{G}{G}","Creature — Elemental","Reach (This creature can block creatures with flying.)\nYou may play lands from your graveyard.\nIf a land entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","5/7",["Reach"]],
  ["Bolas's Citadel","{3}{B}{B}{B}","Legendary Artifact","You may look at the top card of your library any time.\nYou may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.\n{T}, Sacrifice ten nonland permanents: Each opponent loses 10 life.","",[]],
  ["Six","{2}{G}","Legendary Creature — Treefolk","Reach\nWhenever Six attacks, mill three cards. You may put a land card from among them into your hand.\nDuring your turn, nonland permanent cards in your graveyard have retrace. (You may cast permanent cards from your graveyard by discarding a land card in addition to paying their other costs.)","2/4",["Reach","Mill"]],
  ["Snuff Out","{3}{B}","Instant","If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost.\nDestroy target nonblack creature. It can't be regenerated.","",[]],
  ["Mindbreak Trap","{2}{U}{U}","Instant — Trap","If an opponent cast three or more spells this turn, you may pay {0} rather than pay this spell's mana cost.\nExile any number of target spells.","",[]],
  ["Borne Upon a Wind","{1}{U}","Instant","You may cast spells this turn as though they had flash.\nDraw a card.","",[]],
  ["Imp's Mischief","{1}{B}","Instant","Change the target of target spell with a single target. You lose life equal to that spell's mana value.","",[]],
  ["Strionic Resonator","{2}","Artifact","{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy. (A triggered ability uses the words \"when,\" \"whenever,\" or \"at.\")","",[]],
  ["Rite of Flame","{R}","Sorcery","Add {R}{R}, then add {R} for each card named Rite of Flame in each graveyard.","",[]],
  ["Sevinne's Reclamation","{2}{W}","Sorcery","Return target permanent card with mana value 3 or less from your graveyard to the battlefield. If this spell was cast from a graveyard, you may copy this spell and may choose a new target for the copy.\nFlashback {4}{W} (You may cast this card from your graveyard for its flashback cost. Then exile it.)","",["Flashback"]],
  ["Torment of Hailfire","{X}{B}{B}","Sorcery","Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card.","",[]],
  ["Archdruid's Charm","{G}{G}{G}","Instant","Choose one —\n• Search your library for a creature or land card and reveal it. Put it onto the battlefield tapped if it's a land card. Otherwise, put it into your hand. Then shuffle.\n• Put a +1/+1 counter on target creature you control. It deals damage equal to its power to target creature you don't control.\n• Exile target artifact or enchantment.","",[]],
  ["Braids, Arisen Nightmare","{1}{B}{B}","Legendary Creature — Nightmare","At the beginning of your end step, you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card.","3/3",[]],
  ["Selvala, Heart of the Wilds","{1}{G}{G}","Legendary Creature — Elf Scout","Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.","2/3",[]],
  ["Kutzil, Malamet Exemplar","{1}{G}{W}","Legendary Creature — Cat Warrior","Your opponents can't cast spells during your turn.\nWhenever one or more creatures you control each with power greater than its base power deals combat damage to a player, draw a card.","3/3",[]],
  ["Ripples of Undeath","{1}{B}","Enchantment","At the beginning of your first main phase, mill three cards. Then you may pay {1} and 3 life. If you do, put a card from among those cards into your hand.","",["Mill"]],
  ["Mangara, the Diplomat","{3}{W}","Legendary Creature — Human Cleric","Lifelink\nWhenever an opponent attacks with creatures, if two or more of those creatures are attacking you and/or planeswalkers you control, draw a card.\nWhenever an opponent casts their second spell each turn, draw a card.","2/4",["Lifelink"]],
  ["Trouble in Pairs","{2}{W}{W}","Enchantment","If an opponent would begin an extra turn, that player skips that turn instead.\nWhenever an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn, you draw a card.","",[]],
  ["Aftermath Analyst","{1}{G}","Creature — Elf Detective","When this creature enters, mill three cards. (Put the top three cards of your library into your graveyard.)\n{3}{G}, Sacrifice this creature: Return all land cards from your graveyard to the battlefield tapped.","1/3",["Mill"]],
  ["Tribute to the World Tree","{G}{G}{G}","Enchantment","Whenever a creature you control enters, draw a card if its power is 3 or greater. Otherwise, put two +1/+1 counters on it.","",[]],
  ["Caretaker's Talent","{2}{W}","Enchantment — Class","(Gain the next level as a sorcery to add its ability.)\nWhenever one or more tokens you control enter, draw a card. This ability triggers only once each turn.\n{W}: Level 2\nWhen this Class becomes level 2, create a token that's a copy of target token you control.\n{3}{W}: Level 3\nCreature tokens you control get +2/+2.","",[]],
  ["Chasm Skulker","{2}{U}","Creature — Squid Horror","Whenever you draw a card, put a +1/+1 counter on this creature.\nWhen this creature dies, create X 1/1 blue Squid creature tokens with islandwalk, where X is the number of +1/+1 counters on this creature. (They can't be blocked as long as defending player controls an Island.)","1/1",[]],
  ["Midnight Clock","{2}{U}","Artifact","{T}: Add {U}.\n{2}{U}: Put an hour counter on this artifact.\nAt the beginning of each upkeep, put an hour counter on this artifact.\nWhen the twelfth hour counter is put on this artifact, shuffle your hand and graveyard into your library, then draw seven cards. Exile this artifact.","",[]],
  ["Dauthi Voidwalker","{B}{B}","Creature — Dauthi Rogue","Shadow (This creature can block or be blocked by only creatures with shadow.)\nIf a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it.\n{T}, Sacrifice this creature: Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost.","3/2",["Shadow"]],
  ["Mondrak, Glory Dominus","{2}{W}{W}","Legendary Creature — Phyrexian Horror","If one or more tokens would be created under your control, twice that many of those tokens are created instead.\n{1}{W/P}{W/P}, Sacrifice two other artifacts and/or creatures: Put an indestructible counter on Mondrak. ({W/P} can be paid with either {W} or 2 life.)","4/4",[]],
  ["Kami of Whispered Hopes","{2}{G}","Creature — Spirit","If one or more +1/+1 counters would be put on a permanent you control, that many plus one +1/+1 counters are put on that permanent instead.\n{T}: Add X mana of any one color, where X is this creature's power.","1/1",[]],
  ["Incubation Druid","{1}{G}","Creature — Elf Druid","{T}: Add one mana of any type that a land you control could produce. If this creature has a +1/+1 counter on it, add three mana of that type instead.\n{3}{G}{G}: Adapt 3. (If this creature has no +1/+1 counters on it, put three +1/+1 counters on it.)","0/2",["Adapt"]],
  ["Deathrite Shaman","{B/G}","Creature — Elf Shaman","{T}: Exile target land card from a graveyard. Add one mana of any color. (Activate only as an instant.)\n{B}, {T}: Exile target instant or sorcery card from a graveyard. Each opponent loses 2 life.\n{G}, {T}: Exile target creature card from a graveyard. You gain 2 life.","1/2",[]],
  ["Commander's Plate","{1}","Artifact — Equipment","Equipped creature gets +3/+3 and has protection from each color that's not in your commander's color identity.\nEquip commander {3}\nEquip {5}","",["Equip"]],
  ["Trailblazer's Boots","{2}","Artifact — Equipment","Equipped creature has nonbasic landwalk. (It can't be blocked as long as defending player controls a nonbasic land.)\nEquip {2}","",["Equip"]],
  ["Altar of Dementia","{2}","Artifact","Sacrifice a creature: Target player mills cards equal to the sacrificed creature's power.","",["Mill"]],
  ["Banner of Kinship","{5}","Artifact","As this artifact enters, choose a creature type. This artifact enters with a fellowship counter on it for each creature you control of the chosen type.\nCreatures you control of the chosen type get +1/+1 for each fellowship counter on this artifact.","",[]],
  ["Talon Gates of Madara","","Land — Gate","When this land enters, up to one target creature phases out.\n{T}: Add {C}.\n{1}, {T}: Add one mana of any color.\n{4}: Put this card from your hand onto the battlefield.","",[]],
  ["Nesting Grounds","","Land","{T}: Add {C}.\n{1}, {T}: Move a counter from target permanent you control onto a second target permanent. Activate only as a sorcery.","",[]],
  ["Starting Town","","Land — Town","This land enters tapped unless it's your first, second, or third turn of the game.\n{T}: Add {C}.\n{T}, Pay 1 life: Add one mana of any color.","",[]],
  ["Urza's Saga","","Enchantment Land — Urza's Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — This Saga gains \"{T}: Add {C}.\"\nII — This Saga gains \"{2}, {T}: Create a 0/0 colorless Construct artifact creature token with 'This token gets +1/+1 for each artifact you control.'\"\nIII — Search your library for an artifact card with mana cost {0} or {1}, put it onto the battlefield, then shuffle.","",[]],
];
const { db, start, idx, use, life, toks, field, kill, names, step, nextTurn, inCommand, pool, stops, plus } = widenTable(REAL, [
  ['Seer', '{U}', 'Creature — Human Wizard', 'When this creature enters, you gain 1 life.', '1/1'], ['Martyr', '{B}', 'Creature — Vampire', 'When this creature dies, you gain 2 life.', '1/1'],
  ['Meadow', '{G}', 'Enchantment', 'Landfall — Whenever a land you control enters, you gain 1 life.'], ['Encore', '{U}', 'Sorcery', 'Take an extra turn after this one.'], ['Squad', '{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'],
  ['Wall Test', '{W}', 'Creature — Wall', 'Defender', '0/4', ['Defender']], ['Isle', '', 'Basic Land — Island', '({T}: Add {U}.)'], ['Trinket', '{1}', 'Artifact', ''], ['Costly', '{2}', 'Artifact', ''],
]);
const top = (x, p, n) => { const u = x.toHand(x.g, p.id, n); x.g.act(p.id, { type: 'move', uid: u, to: 'library', index: 0 }); x.s(); return x.mine(p, 'library')[0]; };
const tapped = (x, p) => x.g.zones.battlefield.filter((u) => x.o(u).controller === p.id && x.o(u).tapped).length;
const manaOf = (x, u) => manaAbilitiesOf(x.g, x.o(u)).flatMap((a) => a.choices.map((c) => c.join('')));
const hand = (x, p) => x.mine(p, 'hand').length;
const act = (x, p, a) => { x.g.act(p.id, a); x.s(); };

test('every one of them runs fully', () => { for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n); });

// ---- triggers that happen again
test('Roaming Throne: another creature of the chosen type triggers twice', () => {
  const x = start(['Roaming Throne', 'Seer', 'Martyr']), { a, b } = x, t = x.on(a, 'Roaming Throne'); x.o(t).chosenType = 'Wizard';
  let n = life(x, a); x.on(a, 'Seer'); assert.equal(life(x, a), n + 2); n = life(x, b); x.on(b, 'Seer'); assert.equal(life(x, b), n + 1, 'only yours');
  const m = x.on(a, 'Martyr'); n = life(x, a); kill(x, a, m); assert.equal(life(x, a), n + 2, 'not a Wizard');
  x.o(t).chosenType = 'Vampire'; const m2 = x.on(a, 'Martyr'); n = life(x, a); kill(x, a, m2); assert.equal(life(x, a), n + 4, 'it died: as it last was');
});
test('Roaming Throne is the chosen type itself', () => {
  const x = start(['Roaming Throne']), t = x.on(x.a, 'Roaming Throne'); assert.match(x.ch(t).type, new RegExp(x.o(t).chosenType)); assert.ok([...x.ch(t).keywords].some((k) => /ward/i.test(k)) || /Ward/.test(x.ch(t).text));
});
test('Harmonic Prodigy: Shamans and other Wizards', () => {
  const x = start(['Harmonic Prodigy', 'Seer', 'Martyr']), { a } = x; x.on(a, 'Harmonic Prodigy'); let n = life(x, a); x.on(a, 'Seer'); assert.equal(life(x, a), n + 2);
  const m = x.on(a, 'Martyr'); n = life(x, a); kill(x, a, m); assert.equal(life(x, a), n + 2);
});
test('Ancient Greenwarden: landfall twice, and lands from the graveyard', () => {
  const x = start(['Ancient Greenwarden', 'Meadow']), { a } = x; x.on(a, 'Ancient Greenwarden'); x.on(a, 'Meadow');
  const l = x.dead(a, 'Rainbow'), n = life(x, a); act(x, a, { type: 'move', uid: l, to: 'battlefield', play: true }); assert.equal(life(x, a), n + 2); assert.ok(!x.mine(a, 'graveyard').includes(l));
});

// ---- casting
test("Bolas's Citadel: life instead of mana from the top", () => {
  const x = start(["Bolas's Citadel", 'Giant'], { lands: 0 }), { a } = x; x.on(a, "Bolas's Citadel"); const g = top(x, a, 'Giant'), n = life(x, a);
  assert.equal(castableFor(x.g, a.id)[g][0].ok, true); act(x, a, { type: 'cast', uid: g }); assert.equal(field(x, a, 'Giant').length, 1); assert.equal(life(x, a), n - 5);
  a.life = 4; const g2 = top(x, a, 'Giant'); assert.equal(castableFor(x.g, a.id)[g2][0].ok, false); stops(x, () => x.g.act(a.id, { type: 'cast', uid: g2 }), /life/);
  const l = top(x, a, 'Rainbow'); act(x, a, { type: 'move', uid: l, to: 'battlefield', play: true }); assert.equal(field(x, a, 'Rainbow').length, 1);
});
test("Bolas's Citadel: ten nonland permanents for 10 life each", () => {
  const x = start(["Bolas's Citadel", 'Rock', 'Giant']), { a, b } = x, c = x.on(a, "Bolas's Citadel"), bs = [...Array.from({ length: 4 }, () => x.on(a, 'Bear')), ...Array.from({ length: 4 }, () => x.on(a, 'Rock')), x.on(a, 'Giant'), x.on(a, 'Giant')], n = life(x, b);
  stops(x, () => use(x, a, c, /ten/, { sacrifice: bs.slice(1) }), /10/); use(x, a, c, /ten/, { sacrifice: bs }); assert.equal(life(x, b), n - 10); assert.equal(field(x, a, 'Bear').length, 0);
});
test('Six: retrace for permanent cards on your turn', () => {
  const x = start(['Six', 'Giant', 'Study']), { a } = x, s = x.on(a, 'Six'), g = x.dead(a, 'Giant'), st = x.dead(a, 'Study'), l = x.toHand(x.g, a.id, 'Rainbow');
  assert.ok(castableFor(x.g, a.id)[g]); assert.equal(castableFor(x.g, a.id)[st], undefined);
  act(x, a, { type: 'cast', uid: g, alt: 'retrace', discard: l }); assert.equal(field(x, a, 'Giant').length, 1); assert.ok(names(x, a, 'graveyard').includes('Rainbow'));
  const g2 = x.dead(a, 'Giant'); for (const u of ['Rainbow', 'Bear', 'Rainbow'].map((n) => x.toHand(x.g, a.id, n))) act(x, a, { type: 'move', uid: u, to: 'library', index: 0 });
  x.attack(a, [s], x.b); assert.equal(x.g.choices[0].options.length, 2); const h = hand(x, a); x.say('Rainbow'); assert.equal(hand(x, a), h + 1);
  nextTurn(x); assert.equal(castableFor(x.g, a.id)[g2], undefined, 'not on their turn');
});
test('Snuff Out: 4 life with a Swamp', () => {
  const x = start(['Snuff Out', 'Zed', 'Swamp Test'], { lands: 0 }), { a, b } = x, c = x.on(b, 'Bear'), z = x.on(b, 'Zed'), n = life(x, a);
  stops(x, () => x.play(a, 'Snuff Out', { alt: '4 life', targets: [c] }), /./); x.on(a, 'Swamp Test'); stops(x, () => x.play(a, 'Snuff Out', { alt: '4 life', targets: [z] }), /./);
  x.play(a, 'Snuff Out', { alt: '4 life', targets: [c] }); assert.equal(life(x, a), n - 4); assert.equal(field(x, b, 'Bear').length, 0);
});
test('Mindbreak Trap: free after three spells; exiles them', () => {
  const x = start(['Mindbreak Trap'], { lands: 4 }), { a, b } = x, alt = () => { const u = x.toHand(x.g, b.id, 'Mindbreak Trap'); return castableFor(x.g, b.id)[u][0].alts?.[0]; };
  x.play(a, 'Bear'); x.play(a, 'Bear'); assert.ok(!alt()?.ok); const u = x.toHand(x.g, a.id, 'Bear'); x.g.act(a.id, { type: 'cast', uid: u }); const w = alt(); assert.ok(w?.ok);
  const sp = x.g.zones.stack.at(-1); x.play(b, 'Mindbreak Trap', { alt: w.alt, targets: [sp] }); assert.equal(tapped(x, b), 0); assert.equal(field(x, a, 'Bear').length, 2); assert.ok(x.g.zones.exile.some((v) => x.g.cardName(x.o(v)) === 'Bear'));
});
test('Borne Upon a Wind: sorceries at instant speed', () => {
  const x = start(['Borne Upon a Wind', 'Study']), { a, b } = x; nextTurn(x); assert.equal(x.g.turn.active, b.id); stops(x, () => x.play(a, 'Study'), /./);
  const h = hand(x, a); x.play(a, 'Borne Upon a Wind'); assert.equal(hand(x, a), h + 1); x.play(a, 'Study'); assert.equal(names(x, a, 'graveyard').filter((n) => n === 'Study').length, 1);
});
test("Imp's Mischief: the Bolt goes elsewhere, for life", () => {
  const x = start(["Imp's Mischief"]), { a, b } = x, n = life(x, a), m = life(x, b), u = x.toHand(x.g, b.id, 'Bolt'); x.g.act(b.id, { type: 'cast', uid: u, targets: [a.id] });
  x.play(a, "Imp's Mischief", { targets: [x.g.zones.stack.at(-1)] }); x.say(b.id); x.s(); assert.equal(life(x, b), m - 3); assert.equal(life(x, a), n - 1);
});
test('Strionic Resonator: a triggered ability again', () => {
  const x = start(['Strionic Resonator', 'Seer']), { a } = x, r = x.on(a, 'Strionic Resonator'), n = life(x, a); x.put(x.g, a.id, 'Seer');
  const t = x.g.zones.stack.at(-1); assert.ok(x.o(t).ability); use(x, a, r, /Copy/, { targets: [t] }); assert.equal(life(x, a), n + 2);
});
test('Strionic Resonator: not an activated ability', () => {
  const x = start(['Strionic Resonator', 'Midnight Clock']), { a } = x, r = x.on(a, 'Strionic Resonator'), c = x.on(a, 'Midnight Clock'); x.g.act(a.id, { type: 'activate', uid: c, index: idx(x, c, /hour/) });
  stops(x, () => use(x, a, r, /Copy/, { targets: [x.g.zones.stack.at(-1)] }), /./);
});
test('Rite of Flame: more for each in a graveyard', () => {
  const x = start(['Rite of Flame']), { a, b } = x; x.play(a, 'Rite of Flame'); assert.equal(pool(x, a).R, 2); x.dead(b, 'Rite of Flame'); x.play(a, 'Rite of Flame', { pay: [] }); assert.equal(pool(x, a).R, 2 - 1 + 4);
});
test("Sevinne's Reclamation: copied from the graveyard", () => {
  const x = start(["Sevinne's Reclamation", 'Giant', 'Rock'], { lands: 12 }), { a } = x, big = x.dead(a, 'Giant'), c = x.dead(a, 'Bear'); stops(x, () => x.play(a, "Sevinne's Reclamation", { targets: [big] }), /./);
  x.play(a, "Sevinne's Reclamation", { targets: [c] }); assert.equal(field(x, a, 'Bear').length, 1); assert.equal(x.g.choices.length, 0);
  const c2 = x.dead(a, 'Bear'), r = x.dead(a, 'Rock'), s = x.mine(a, 'graveyard').find((u) => x.g.cardName(x.o(u)) === "Sevinne's Reclamation"); act(x, a, { type: 'cast', uid: s, targets: [c2] });
  x.say('yes'); if (x.g.choices.length) x.say(r); assert.equal(field(x, a, 'Bear').length, 2); assert.equal(field(x, a, 'Rock').length, 1);
});
test('Torment of Hailfire: each time, a permanent, a card or 3 life', () => {
  const x = start(['Torment of Hailfire']), { a, b } = x, c = x.on(b, 'Bear'), n = life(x, b); x.play(a, 'Torment of Hailfire', { x: 3 });
  assert.ok(!x.g.choices[0].options.some((o) => o.value !== 'life' && x.o(o.value)?.zone === 'battlefield' && x.ch(o.value).name === 'Rainbow')); x.say(c); assert.equal(field(x, b, 'Bear').length, 0);
  const h = hand(x, b); x.say(x.mine(b, 'hand')[0]); assert.equal(hand(x, b), h - 1); x.say('life'); assert.equal(life(x, b), n - 3); assert.equal(x.g.choices.length, 0); assert.equal(life(x, a), 20);
});
test("Archdruid's Charm: each of its three", () => {
  const x = start(["Archdruid's Charm", 'Giant', 'Rock'], { lands: 12 }), { a, b } = x, g = x.on(a, 'Giant'), t = x.on(b, 'Bear'), r = x.on(b, 'Rock');
  const lands = field(x, a, 'Rainbow').length; x.play(a, "Archdruid's Charm", { modes: [0] }); x.say('Rainbow'); assert.equal(field(x, a, 'Rainbow').length, lands + 1);
  x.play(a, "Archdruid's Charm", { modes: [1], targets: [g, t] }); assert.equal(x.plus(g), 1); assert.equal(field(x, b, 'Bear').length, 0);
  x.play(a, "Archdruid's Charm", { modes: [2], targets: [r] }); assert.equal(x.g.zones.exile.length, 1);
});

// ---- triggers
test('Braids: share a type or lose 2 while you draw', () => {
  for (const pays of [true, false]) {
    const x = start(['Braids, Arisen Nightmare'], { lands: 1 }), { a, b } = x; x.on(a, 'Braids, Arisen Nightmare'); const m = x.on(a, 'Bear'), t = x.on(b, 'Bear'), n = life(x, b), h = hand(x, a);
    step(x, 'end'); x.say(m); assert.equal(x.g.choices[0].pid, b.id); assert.deepEqual(x.g.choices[0].options.map((o) => o.value), [t]); x.say(...(pays ? [t] : []));
    assert.equal(life(x, b), pays ? n : n - 2); assert.equal(hand(x, a), h + (pays ? 0 : 1)); assert.equal(field(x, b, 'Bear').length, pays ? 0 : 1);
  }
});
test('Selvala: the strongest draws; mana for the greatest power', () => {
  const x = start(['Selvala, Heart of the Wilds', 'Giant']), { a, b } = x, s = x.on(a, 'Selvala, Heart of the Wilds'); x.on(a, 'Giant'); let h = hand(x, a); x.say('yes'); assert.equal(hand(x, a), h + 1);
  x.on(b, 'Bear'); assert.equal(x.g.choices.length, 0); x.on(b, 'Giant'); assert.equal(x.g.choices.length, 0, 'no greater than the other Giant');
  x.o(s).summoningSick = false; use(x, a, s, /Add/); while (x.g.choices.length) x.say(...x.g.choices[0].options.slice(0, Math.max(1, x.g.choices[0].min)).map((v) => v.value)); assert.equal(Object.values(pool(x, a)).reduce((k, n) => k + n, 0), 5);
});
test('Kutzil: draws for creatures above their base power; no spells on your turn', () => {
  const x = start(['Kutzil, Malamet Exemplar']), { a, b } = x; x.on(a, 'Kutzil, Malamet Exemplar'); const c = x.on(a, 'Bear'), d = x.on(a, 'Bear'); stops(x, () => x.play(b, 'Bolt', { targets: [a.id] }), /./);
  let h = hand(x, a); x.fight(a, [c, d], b); assert.equal(hand(x, a), h); nextTurn(x); nextTurn(x);
  x.o(c).counters = { '+1/+1': 1 }; x.o(d).counters = { '+1/+1': 1 }; h = hand(x, a); x.fight(a, [c, d], b); assert.equal(hand(x, a), h + 1, 'once for both');
});
test('Ripples of Undeath: {1} and 3 life for one of the three', () => {
  const x = start(['Ripples of Undeath', 'Rock']), { a } = x; x.on(a, 'Ripples of Undeath'); nextTurn(x); nextTurn(x); for (let i = 0; i < 20 && x.g.turn.step !== 'main1' && !x.g.choices.length; i++) { if (!x.g.priority) x.g.act(a.id, { type: 'nextStep' }); x.s(); }
  const n = life(x, a), h = hand(x, a), y = x.mine(a, 'graveyard').length; assert.ok(y >= 3); assert.match(x.g.choices[0].prompt, /\{1\} and 3 life/); x.say('pay'); assert.equal(life(x, a), n - 3); if (x.g.choices.length) { assert.equal(x.g.choices[0].options.length, 3); x.say(x.g.choices[0].options[0].value); }
  assert.equal(hand(x, a), h + 1); assert.equal(x.mine(a, 'graveyard').length, y - 1);
});
test('Ripples of Undeath: nothing without the life', () => {
  const x = start(['Ripples of Undeath']), { a } = x; x.on(a, 'Ripples of Undeath'); a.life = 2; nextTurn(x); nextTurn(x); const h = hand(x, a); step(x, 'main1'); assert.equal(x.g.choices.length, 0); assert.equal(life(x, a), 2); assert.ok(hand(x, a) <= h + 1);
});
for (const who of ['Mangara, the Diplomat', 'Trouble in Pairs']) test(`${who}: two attackers, and a second spell`, () => {
  const x = start([who]), { a, b } = x; x.on(b, who); const c = x.on(a, 'Bear'), d = x.on(a, 'Bear'); let h = hand(x, b);
  x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(hand(x, b), h); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(hand(x, b), h + 1); x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(hand(x, b), h + 1);
  h = hand(x, b); x.fight(a, [c], b); assert.equal(hand(x, b), h, 'one attacker'); nextTurn(x); nextTurn(x); h = hand(x, b); x.attack(a, [c, d], b); assert.equal(hand(x, b), h + 1);
});
test('Trouble in Pairs: their second card, and no extra turns', () => {
  const x = start(['Trouble in Pairs', 'Study', 'Encore']), { a, b } = x; x.on(b, 'Trouble in Pairs'); const h = hand(x, b); x.play(a, 'Study'); assert.equal(hand(x, b), h + 1);
  x.play(a, 'Encore'); nextTurn(x); assert.equal(x.g.turn.active, b.id); x.play(b, 'Encore'); nextTurn(x); assert.equal(x.g.turn.active, b.id, 'its controller still takes theirs');
});
test('Aftermath Analyst: mills, then every land comes back tapped', () => {
  const x = start(['Aftermath Analyst']), { a } = x, y = x.mine(a, 'graveyard').length, u = x.on(a, 'Aftermath Analyst'); assert.equal(x.mine(a, 'graveyard').length, y + 3); x.dead(a, 'Rainbow'); x.dead(a, 'Rainbow');
  const gone = names(x, a, 'graveyard').filter((n) => n === 'Rainbow').length, n = field(x, a, 'Rainbow').length; use(x, a, u, /Return all/); assert.equal(field(x, a, 'Rainbow').length, n + gone); assert.ok(!names(x, a, 'graveyard').includes('Rainbow')); assert.ok(tapped(x, a) >= gone);
});
test('Tribute to the World Tree: a card or two counters', () => {
  const x = start(['Tribute to the World Tree', 'Giant']), { a } = x; x.on(a, 'Tribute to the World Tree'); const h = hand(x, a), b = x.on(a, 'Bear'); assert.equal(x.plus(b), 2); const h2 = hand(x, a), g = x.on(a, 'Giant'); assert.equal(x.plus(g), 0); assert.equal(hand(x, a), h2 + 1); assert.ok(h2 >= h - 1);
});
test("Caretaker's Talent: cards for tokens, a copy, then bigger ones", () => {
  const x = start(["Caretaker's Talent", 'Squad'], { lands: 12 }), { a } = x, c = x.on(a, "Caretaker's Talent"); const h = hand(x, a); x.play(a, 'Squad'); assert.equal(hand(x, a), h + 1, 'one card for the two');
  stops(x, () => use(x, a, c, /Level 3/), /level 2/); use(x, a, c, /Level 2/); if (x.g.choices.length) x.say(toks(x, 'Soldier')[0].uid); assert.equal(toks(x, 'Soldier').length, 3); use(x, a, c, /Level 3/); assert.deepEqual([x.ch(toks(x, 'Soldier')[0].uid).power, x.ch(toks(x, 'Soldier')[0].uid).toughness], [3, 3]);
});
test('Chasm Skulker: Squids for its counters', () => {
  const x = start(['Chasm Skulker', 'Study']), { a } = x, s = x.on(a, 'Chasm Skulker'); x.play(a, 'Study'); assert.equal(x.plus(s), 2); kill(x, a, s); const t = toks(x, 'Squid'); assert.equal(t.length, 2); assert.ok(x.ch(t[0].uid).keywords.has('islandwalk'));
});
test('Midnight Clock: on the twelfth hour, seven new cards', () => {
  const x = start(['Midnight Clock']), { a } = x, c = x.on(a, 'Midnight Clock'); x.dead(a, 'Bear'); nextTurn(x); assert.equal(x.o(c).counters.hour, 1, 'each upkeep'); x.o(c).counters.hour = 10; use(x, a, c, /hour/); assert.equal(x.o(c).counters.hour, 11);
  use(x, a, c, /hour/); assert.equal(hand(x, a), 7); assert.equal(x.mine(a, 'graveyard').length, 0); assert.equal(field(x, a, 'Midnight Clock').length, 0); assert.ok(x.g.zones.exile.some((u) => x.g.cardName(x.o(u)) === 'Midnight Clock'));
});

// ---- permanents
test('Dauthi Voidwalker: their cards go to the void, and one is free', () => {
  const x = start(['Dauthi Voidwalker', 'Giant', 'Squad'], { lands: 1 }), { a, b } = x, d = x.on(a, 'Dauthi Voidwalker'), g = x.on(b, 'Giant'); kill(x, b, g); x.dead(b, 'Bear'); x.play(b, 'Bolt', { targets: [a.id] });
  assert.equal(x.mine(b, 'graveyard').length, 0); assert.equal(x.g.zones.exile.filter((u) => x.o(u).counters?.void === 1).length, 3); x.dead(a, 'Bear'); assert.equal(x.mine(a, 'graveyard').length, 1, 'yours go there as ever');
  use(x, a, d, /void/); x.say('Giant'); const u = x.g.zones.exile.find((v) => x.g.cardName(x.o(v)) === 'Giant'); act(x, a, { type: 'cast', uid: u }); assert.equal(field(x, a, 'Giant').length, 1); assert.equal(tapped(x, a), 0);
});
test('Mondrak: twice the tokens; indestructible for two others', () => {
  const x = start(['Mondrak, Glory Dominus', 'Squad', 'Rock']), { a } = x, m = x.on(a, 'Mondrak, Glory Dominus'); x.play(a, 'Squad'); assert.equal(toks(x, 'Soldier').length, 4); const r = x.on(a, 'Rock'), c = x.on(a, 'Bear');
  stops(x, () => use(x, a, m, /indestructible/, { sacrifice: [m, c] }), /./); use(x, a, m, /indestructible/, { sacrifice: [r, c] }); assert.ok(x.ch(m).keywords.has('indestructible'));
});
test('Kami of Whispered Hopes: one more counter, and mana for its power', () => {
  const x = start(['Kami of Whispered Hopes', 'Bulk']), { a } = x, k = x.on(a, 'Kami of Whispered Hopes'), p = x.ch(k).power; assert.ok(manaOf(x, k).includes('G'.repeat(p))); x.play(a, 'Bulk', { targets: [k] }); assert.equal(x.plus(k), 3); assert.ok(manaOf(x, k).includes('U'.repeat(p + 3)));
});
test('Incubation Druid: one mana, or three with a counter', () => {
  const x = start(['Incubation Druid', 'Swamp Test'], { lands: 0 }), { a } = x, d = x.on(a, 'Incubation Druid'); x.on(a, 'Swamp Test'); assert.deepEqual(manaOf(x, d), ['B']); x.o(d).counters = { '+1/+1': 1 }; assert.deepEqual(manaOf(x, d), ['BBB']);
});
test('Incubation Druid adapts', () => { const x = start(['Incubation Druid']), d = x.on(x.a, 'Incubation Druid'); use(x, x.a, d, /Adapt/); assert.equal(x.plus(d), 3); });
test('Deathrite Shaman: a land, a spell, a creature', () => {
  const x = start(['Deathrite Shaman', 'Rock']), { a, b } = x, d = x.on(a, 'Deathrite Shaman'), ready = () => { x.o(d).summoningSick = false; x.o(d).tapped = false; }, l = x.dead(b, 'Rainbow'), s = x.dead(b, 'Bolt'), c = x.dead(a, 'Bear');
  ready(); stops(x, () => use(x, a, d, /land card/, { targets: [s] }), /./); use(x, a, d, /land card/, { targets: [l] }); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(Object.values(pool(x, a)).reduce((k, n) => k + n, 0), 1);
  const n = life(x, a), m = life(x, b); ready(); use(x, a, d, /instant/, { targets: [s] }); assert.equal(life(x, b), m - 2); ready(); use(x, a, d, /creature card/, { targets: [c] }); assert.equal(life(x, a), n + 2); assert.equal(x.g.zones.exile.length, 3);
});
test("Commander's Plate: protection from what the commander isn't; cheap for the commander", () => {
  const x = start(["Commander's Plate", 'Giant'], { lands: 3 }), { a } = x, p = x.on(a, "Commander's Plate"), g = x.on(a, 'Giant'); const cmd = inCommand(x, a, 'Bear');
  stops(x, () => use(x, a, p, /commander/, { targets: [g] }), /./); x.o(g).isCommander = true; use(x, a, p, /commander/, { targets: [g] }); assert.equal(x.o(p).attachedTo, g); assert.equal(x.ch(g).power, 8); assert.equal(tapped(x, a), 3);
  const ids = x.g.card(x.o(cmd).card).identity || []; for (const [c, w] of [['W', 'white'], ['U', 'blue'], ['B', 'black'], ['R', 'red'], ['G', 'green']]) assert.equal(x.ch(g).keywords.has(`protection from ${w}`), !ids.includes(c), w);
});
test("Trailblazer's Boots: no blocks from a player with a nonbasic land", () => {
  for (const basic of [true, false]) { const x = start(["Trailblazer's Boots", 'Isle'], { lands: 4 }), { a, b } = x; if (basic) for (const u of field(x, b, 'Rainbow')) x.g.act(b.id, { type: 'move', uid: u, to: 'hand' }); x.on(b, 'Isle');
    const t = x.on(a, "Trailblazer's Boots"), c = x.on(a, 'Bear'), d = x.on(b, 'Bear'); use(x, a, t, /Equip/, { targets: [c] }); const why = cantBlock(x.g, x.o(d), x.o(c)) || null; if (basic) assert.equal(why, null); else assert.match(why, /nonbasic/); }
});
test('Altar of Dementia: mills the power', () => {
  const x = start(['Altar of Dementia', 'Giant']), { a, b } = x, t = x.on(a, 'Altar of Dementia'), g = x.on(a, 'Giant'), n = x.mine(b, 'graveyard').length; use(x, a, t, /mills/, { sacrifice: g, targets: [b.id] }); assert.equal(x.mine(b, 'graveyard').length, n + 5);
});
test('Banner of Kinship: a counter for each of the type', () => {
  const x = start(['Banner of Kinship', 'Giant']), { a, b } = x, c = x.on(a, 'Bear'), g = x.on(a, 'Giant'); x.on(a, 'Bear'); const u = x.toHand(x.g, a.id, 'Banner of Kinship'); act(x, a, { type: 'cast', uid: u, chooseType: 'Bear' });
  const f = field(x, a, 'Banner of Kinship')[0]; assert.equal(x.o(f).chosenType, 'Bear'); assert.equal(x.o(f).counters.fellowship, 2); assert.equal(x.ch(c).power, 4); assert.equal(x.ch(g).power, 5); assert.equal(x.ch(x.on(b, 'Bear')).power, 2);
});

// ---- lands
test('Talon Gates of Madara: phases one out, from the hand too', () => {
  const x = start(['Talon Gates of Madara']), { a, b } = x, c = x.on(b, 'Bear'), u = x.toHand(x.g, a.id, 'Talon Gates of Madara'); use(x, a, u, /hand onto/); x.say(c); assert.equal(field(x, b, 'Bear').length, 0); const t = field(x, a, 'Talon Gates of Madara')[0]; assert.ok(t);
  x.o(t).tapped = false; use(x, a, t, /any color/); if (x.g.choices.length) x.say(x.g.choices[0].options[0].value); assert.equal(Object.values(pool(x, a)).reduce((k, n) => k + n, 0), 1);
});
test('Nesting Grounds: one counter, of the kind chosen', () => {
  const x = start(['Nesting Grounds']), { a, b } = x, n = x.on(a, 'Nesting Grounds'), c = x.on(a, 'Bear'), d = x.on(b, 'Bear'); x.o(c).counters = { '+1/+1': 2, stun: 1 }; use(x, a, n, /Move/, { targets: [c, d] }); x.say('stun'); assert.deepEqual(x.o(d).counters, { stun: 1 }); assert.deepEqual(x.o(c).counters, { '+1/+1': 2 });
});
test('Starting Town: untapped in the first three turns; a life for a color', () => {
  const x = start(['Starting Town'], { lands: 0 }), { a } = x; assert.ok(!x.o(x.on(a, 'Starting Town')).tapped); x.g.playerById(a.id).turnsTaken = 4; const t = x.on(a, 'Starting Town'); assert.ok(x.o(t).tapped);
  x.o(t).tapped = false; assert.ok(manaOf(x, t).includes('C') && manaOf(x, t).includes('W'));
});
test('Starting Town counts your own turns', () => {
  const x = start(['Starting Town'], { lands: 0 }), { a, b } = x; for (let i = 0; i < 4; i++) nextTurn(x); assert.equal(x.g.turn.active, a.id); assert.equal(x.g.playerById(a.id).turnsTaken, 3); assert.ok(!x.o(x.on(a, 'Starting Town')).tapped); assert.ok(x.o(x.on(b, 'Starting Town')).tapped, 'not their turn');
  nextTurn(x); nextTurn(x); assert.ok(x.o(x.on(a, 'Starting Town')).tapped);
});
test("Urza's Saga: mana, Constructs, then a cheap artifact", () => {
  const x = start(["Urza's Saga", 'Trinket', 'Costly']), { a } = x, u = x.on(a, "Urza's Saga"); assert.deepEqual(manaOf(x, u), ['C']); assert.equal(idx(x, u, /Construct/), -1); nextTurn(x); nextTurn(x); step(x, 'main1'); assert.equal(x.o(u).counters.lore, 2);
  use(x, a, u, /Construct/); const [c] = toks(x, 'Construct'); assert.ok(c); assert.equal(x.ch(c.uid).power, 1); x.on(a, 'Trinket'); assert.equal(x.ch(c.uid).power, 2);
  top(x, a, 'Trinket'); top(x, a, 'Costly'); nextTurn(x); nextTurn(x); step(x, 'main1'); // one left to find, under the card drawn for the turn
  assert.ok(x.g.choices.length); const o = x.g.choices[0].options.map((v) => v.label); assert.ok(o.includes('Trinket') && !o.includes('Costly')); x.say('Trinket'); assert.equal(field(x, a, 'Trinket').length, 2); assert.equal(field(x, a, "Urza's Saga").length, 0, 'sacrificed');
});
