// Bending (Avatar: The Last Airbender): waterbend costs, airbend, earthbend, firebending, experience counters, and the cards
// around them in the Avatar, Lyra Angels and Xenagos decks (drafter-bend.js, scripts-avatar.js, effects-bend.js).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor } from '../server/game/mana.js';
import { matches } from '../server/game/targets-filter.js';

const CARDS = [
  ["Airbender's Reversal","{R}","Instant — Lesson","Choose one —\n• Destroy target attacking creature.\n• Airbend target creature you control.","",["Airbend"]],
  ["Appa, Steadfast Guardian","{R}","Legendary Creature — Bison Ally","Flash\nFlying\nWhen Appa enters, airbend any number of other target nonland permanents you control.\nWhenever you cast a spell from exile, create a 1/1 white Ally creature token.","3/4",["Flying","Airbend","Flash"]],
  ["Aang's Iceberg","{R}","Enchantment","Flash\nWhen this enchantment enters, exile up to one other target nonland permanent until this enchantment leaves the battlefield.\nWaterbend {3}: Sacrifice this enchantment. If you do, scry 2.","",["Flash","Waterbend","Scry"]],
  ["Bumi, Unleashed","{R}","Legendary Creature — Human Noble Ally","Trample\nWhen Bumi enters, earthbend 4.\nWhenever Bumi deals combat damage to a player, untap all lands you control. After this phase, there is an additional combat phase. Only land creatures can attack during that combat phase.","5/4",["Trample","Earthbend"]],
  ["Bumi, King of Three Trials","{R}","Legendary Creature — Human Noble Ally","When Bumi enters, choose up to X, where X is the number of Lesson cards in your graveyard —\n• Put three +1/+1 counters on Bumi.\n• Target player scries 3.\n• Earthbend 3.","4/4",["Earthbend","Scry"]],
  ["Bumi Bash","{R}","Sorcery","Choose one —\n• Bumi Bash deals damage equal to the number of lands you control to target creature.\n• Destroy target land creature or nonbasic land.","",[]],
  ["Elemental Teachings","{R}","Instant — Lesson","Search your library for up to four land cards with different names and reveal them. An opponent chooses two of those cards. Put the chosen cards into your graveyard and the rest onto the battlefield tapped, then shuffle.","",[]],
  ["Toph, Greatest Earthbender","{2}{R}","Legendary Creature — Human Warrior Ally","When Toph enters, earthbend X, where X is the amount of mana spent to cast her.\nLand creatures you control have double strike.","3/3",["Earthbend"]],
  ["Toph, Hardheaded Teacher","{R}","Legendary Creature — Human Warrior Ally","When Toph enters, you may discard a card. If you do, return target instant or sorcery card from your graveyard to your hand.\nWhenever you cast a spell, earthbend 1. If that spell is a Lesson, put an additional +1/+1 counter on that land.","3/4",["Earthbend"]],
  ["Azula, Ruthless Firebender","{R}","Legendary Creature — Human Noble","Firebending 1\nWhenever Azula attacks, you may discard a card. Then you get an experience counter for each player who discarded a card this turn.\n{2}{B}: Until end of turn, Azula gets +1/+1 for each experience counter you have and gains menace.","3/3",["Firebending"]],
  ["Boiling Rock Rioter","{R}","Creature — Human Rogue Ally","Firebending 1\nTap an untapped Ally you control: Exile target card from a graveyard.\nWhenever this creature attacks, you may cast an Ally spell from among cards you own exiled with this creature.","3/3",["Firebending"]],
  ["Fire Nation Salvagers","{R}","Creature — Human Soldier","Menace\nWhen this creature enters, put a +1/+1 counter on target creature or Vehicle you control.\nWhenever one or more creatures you control with counters on them deal combat damage to a player, put target creature or Vehicle card from that player's graveyard onto the battlefield under your control.","3/3",["Menace"]],
  ["Lo and Li, Twin Tutors","{R}","Legendary Creature — Human Advisor","When Lo and Li enter, search your library for a Lesson or Noble card, reveal it, put it into your hand, then shuffle.\nNoble creatures you control and Lesson spells you control have lifelink.","2/2",[]],
  ["Zuko, Conflicted","{R}","Legendary Creature — Human Rogue","At the beginning of your first main phase, choose one that hasn't been chosen and you lose 2 life —\n• Draw a card.\n• Put a +1/+1 counter on Zuko.\n• Add {R}.\n• Exile Zuko, then return him to the battlefield under an opponent's control.","2/3",[]],
  ["Fire Lord Ozai","{R}","Legendary Creature — Human Noble","Whenever Fire Lord Ozai attacks, you may sacrifice another creature. If you do, add an amount of {R} equal to the sacrificed creature's power. Until end of combat, you don't lose this mana as steps end.\n{6}: Exile the top card of each opponent's library. Until end of turn, you may play one of those cards without paying its mana cost.","4/4",[]],
  ["Combustion Man","{R}","Legendary Creature — Human Assassin","Whenever Combustion Man attacks, destroy target permanent unless its controller has Combustion Man deal damage to them equal to his power.","4/6",[]],
  ["Ozai, the Phoenix King","{R}","Legendary Creature — Human Noble","Trample, firebending 4, haste\nIf you would lose unspent mana, that mana becomes red instead.\nOzai has flying and indestructible as long as you have six or more unspent mana.","7/7",["Haste","Trample","Firebending"]],
  ["War Balloon","{R}","Artifact — Vehicle","Flying\n{1}: Put a fire counter on this Vehicle.\nAs long as this Vehicle has three or more fire counters on it, it's an artifact creature.\nCrew 3","4/3",["Flying","Crew"]],
  ["Buzzard-Wasp Colony","{R}","Creature — Bird Insect","Flying\nWhen this creature enters, you may sacrifice an artifact or creature. If you do, draw a card.\nWhenever another creature you control dies, if it had counters on it, put its counters on this creature.","2/2",["Flying"]],
  ["Princess Yue","{R}","Legendary Creature — Human Noble Ally","When Princess Yue dies, if she was a nonland creature, return this card to the battlefield tapped under your control. She's a land named Moon. She gains \"{T}: Add {C}.\"\n{T}: Scry 2.","3/2",["Scry"]],
  ["Spirit Water Revival","{R}","Sorcery","As an additional cost to cast this spell, you may waterbend {6}.\nDraw two cards. If this spell's additional cost was paid, instead shuffle your graveyard into your library, draw seven cards, and you have no maximum hand size for the rest of the game.\nExile Spirit Water Revival.","",["Waterbend"]],
  ["Wan Shi Tong, Librarian","{X}{R}","Legendary Creature — Bird Spirit","Flash\nFlying, vigilance\nWhen Wan Shi Tong enters, put X +1/+1 counters on him. Then draw half X cards, rounded down.\nWhenever an opponent searches their library, put a +1/+1 counter on Wan Shi Tong and draw a card.","1/1",["Flying","Vigilance","Flash"]],
  ["The Unagi of Kyoshi Island","{R}","Legendary Creature — Serpent","Flash\nWard—Waterbend {4}.\nWhenever an opponent draws their second card each turn, you draw two cards.","5/5",["Ward","Flash","Waterbend"]],
  ["Ty Lee, Chi Blocker","{R}","Legendary Creature — Human Performer Ally","Flash\nProwess\nWhen Ty Lee enters, tap up to one target creature. It doesn't untap during its controller's untap step for as long as you control Ty Lee.","2/1",["Prowess","Flash"]],
  ["Teo, Spirited Glider","{R}","Legendary Creature — Human Pilot Ally","Flying\nWhenever one or more creatures you control with flying attack, draw a card, then discard a card. When you discard a nonland card this way, put a +1/+1 counter on target creature you control.","1/4",["Flying"]],
  ["Tui and La, Moon and Ocean","{R}","Legendary Creature — Fish Spirit","Whenever Tui and La become tapped, draw a card.\nWhenever Tui and La become untapped, put a +1/+1 counter on them.","3/3",[]],
  ["South Pole Voyager","{R}","Creature — Human Scout Ally","Whenever this creature or another Ally you control enters, you gain 1 life. If this is the second time this ability has resolved this turn, draw a card.","2/2",[]],
  ["Accumulate Wisdom","{R}","Instant — Lesson","Look at the top three cards of your library. Put one of those cards into your hand and the rest on the bottom of your library in any order. Put each of those cards into your hand instead if there are three or more Lesson cards in your graveyard.","",[]],
  ["Katara, Water Tribe's Hope","{R}","Legendary Creature — Human Warrior Ally","Vigilance\nWhen Katara enters, create a 1/1 white Ally creature token.\nWaterbend {X}: Creatures you control have base power and toughness X/X until end of turn. X can't be 0. Activate only during your turn.","3/3",["Vigilance","Waterbend"]],
  ["Esper Sentinel","{R}","Artifact Creature — Human Soldier","Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is this creature's power.","1/1",[]],
  ["Akroma's Will","{R}","Instant","Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Creatures you control gain flying, vigilance, and double strike until end of turn.\n• Creatures you control gain lifelink, indestructible, and protection from each color until end of turn.","",[]],
  ["Teferi's Protection","{R}","Instant","Until your next turn, your life total can't change and you gain protection from everything. All permanents you control phase out.\nExile Teferi's Protection.","",[]],
  ["Flawless Maneuver","{8}{R}","Instant","If you control a commander, you may cast this spell without paying its mana cost.\nCreatures you control gain indestructible until end of turn.","",[]],
  ["Ilharg, the Raze-Boar","{R}","Legendary Creature — Boar God","Trample\nWhenever Ilharg attacks, you may put a creature card from your hand onto the battlefield tapped and attacking. Return that creature to your hand at the beginning of the next end step.\nWhen Ilharg dies or is put into exile from the battlefield, you may put it into its owner's library third from the top.","6/6",["Trample"]],
  ["Siege Behemoth","{R}","Creature — Beast","Hexproof\nAs long as this creature is attacking, for each creature you control, you may have that creature assign its combat damage as though it weren't blocked.","7/4",["Hexproof"]],
  ["Twilight Shepherd","{R}","Creature — Angel","Flying, vigilance\nWhen this creature enters, return to your hand all cards in your graveyard that were put there from the battlefield this turn.\nPersist","5/5",["Flying","Persist","Vigilance"]],
  ["Unexpectedly Absent","{X}{R}","Instant","Put target nonland permanent into its owner's library just beneath the top X cards of that library.","",[]],
  ["Terastodon","{R}","Creature — Elephant","When this creature enters, you may destroy up to three target noncreature permanents. For each permanent put into a graveyard this way, its controller creates a 3/3 green Elephant creature token.","9/9",[]],
  ["Thundermaw Hellkite","{R}","Creature — Dragon","Flying\nHaste\nWhen this creature enters, it deals 1 damage to each creature with flying your opponents control. Tap those creatures.","5/5",["Flying","Haste"]],
  ["Archangel of Tithes","{R}","Creature — Angel","Flying\nAs long as this creature is untapped, creatures can't attack you or planeswalkers you control unless their controller pays {1} for each of those creatures.\nAs long as this creature is attacking, creatures can't block unless their controller pays {1} for each of those creatures.","3/5",["Flying"]],
  ["Realm of Koh","","Land","This land enters tapped unless you control a basic land.\n{T}: Add {B}.\n{3}{B}, {T}: Create a 1/1 colorless Spirit creature token with \"This token can't block or be blocked by non-Spirit creatures.\"","",[]],
  ["The Blue Spirit","{R}","Legendary Creature — Human Rogue Ally","You may cast the first creature spell you cast each turn as though it had flash.\nWhenever a nontoken creature you control enters during combat, draw a card.","2/4",[]],
  ["Waterbending Lesson","{R}","Sorcery — Lesson","Draw three cards. Then discard a card unless you waterbend {2}.","",["Waterbend"]],
  ["Water Whip","{R}","Sorcery — Lesson","As an additional cost to cast this spell, waterbend {5}.\nReturn up to two target creatures to their owners' hands. Draw two cards.","",["Waterbend"]],
  ["Fire Navy Trebuchet","{R}","Artifact Creature — Wall","Defender, reach\nWhenever you attack, create a 2/1 colorless Construct artifact creature token with flying named Ballistic Boulder that's tapped and attacking. Sacrifice that token at the beginning of the next end step.","0/4",["Reach","Defender"]],
  ["Zuko, Firebending Master","{R}","Legendary Creature — Human Noble Ally","First strike\nFirebending X, where X is the number of experience counters you have.\nWhenever you cast a spell during combat, you get an experience counter.","2/2",["First strike","Firebending"]],
  ["Earthbender Ascension","{R}","Enchantment","When this enchantment enters, earthbend 2. Then search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\nLandfall — Whenever a land you control enters, put a quest counter on this enchantment. When you do, if it has four or more quest counters on it, put a +1/+1 counter on target creature you control. It gains trample until end of turn.","",["Earthbend","Landfall"]],
  ["The Fire Nation Drill","{R}","Legendary Artifact — Vehicle","Trample\nWhen The Fire Nation Drill enters, you may tap it. When you do, destroy target creature with power 4 or less.\n{1}: Permanents your opponents control lose hexproof and indestructible until end of turn.\nCrew 2","6/3",["Crew","Trample"]],
  ["Fiery Confluence","{R}","Sorcery","Choose three. You may choose the same mode more than once.\n• Fiery Confluence deals 1 damage to each creature.\n• Fiery Confluence deals 2 damage to each opponent.\n• Destroy target artifact.","",[]],
  ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Bird', '{R}', 'Creature — Bird', 'Flying', '1/4', ['Flying']], ['Ogre', '{R}', 'Creature — Ogre', '', '6/6'],
  ['Pal', '{R}', 'Creature — Human Ally', '', '1/1'], ['Rock', '{R}', 'Artifact', '{T}: Add {C}.'], ['Zap', '{R}', 'Instant — Lesson', 'Zap deals 2 damage to any target.'],
  ['Cart', '{2}', 'Artifact — Vehicle', 'Crew 1', '3/2', ['Crew']],
  ['Pulse', '{R}', 'Instant', 'You gain 4 life. Then if an opponent has more life than you, return Pulse to its owner\'s hand.'],
  ['Relic Search', '{R}', 'Sorcery', 'Look at the top five cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Red Search', '{R}', 'Sorcery', 'Look at the top five cards of your library. You may reveal a red card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.'],
  ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Rubble', '', 'Land', '{T}: Add {C}.'],
];
const db = dbWith(CARDS);
const T = (...names) => table({ ...Object.fromEntries(names.map((n) => [n, 3])), Bear: 4, Mountain: 20, Swamp: 6 }, db);
const settle = (t, g) => { for (let i = 0; i < 6; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
function start(names, { lands = 8, n = 2 } = {}) {
  const t = T(...names), x = t.playing(n);
  for (const p of [x.a, x.b]) for (let i = 0; i < lands; i++) t.put(x.g, p.id, 'Mountain');
  const { g } = x, s = () => settle(t, g);
  return { ...t, ...x, s, o: (u) => g.objects.get(u),
    P: (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; },
    has: (u, k) => hasKeyword(g, g.objects.get(u), k),
    hand: (p) => g.zones.byPlayer[p.id].hand, yard: (p) => g.zones.byPlayer[p.id].graveyard, lib: (p) => g.zones.byPlayer[p.id].library,
    named: (us) => us.map((u) => g.cardName(g.objects.get(u))).sort(),
    // cast and resolve it; `ans` answers the prompts it brings, in order
    play(p, name, extra = {}, ...ans) { t.cast(g, p.id, name, extra); s(); for (const v of ans) this.answer(v); return g.zones.battlefield.findLast((u) => g.cardName(g.objects.get(u)) === name); },
    answer(v) { const c = g.choices[0]; assert.ok(c, `a prompt for ${JSON.stringify(v)}`); g.act(c.pid, { type: 'choose', id: c.id, values: typeof v === 'function' ? v(c) : [].concat(v) }); s(); },
    swing(p, q, ...us) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); for (const u of us) g.act(p.id, { type: 'attack', uid: u, target: q.id }); g.act(p.id, { type: 'declareAttackers' }); s(); },
    noBlock(q) { g.act(q.id, { type: 'declareBlockers' }); s(); },
    damage() { if (g.turn.step === 'blockers') g.act(g.turn.active, { type: 'nextStep' }); s(); },
    // on to the next player's turn, with small hands (no cleanup discards), taking the least of every prompt
    turn(ans = null) { const n = g.turn.number; for (let i = 0; i < 40 && g.turn.number === n; i++) { for (const p of g.players) this.hand(p).splice(3).forEach((u) => g.act(p.id, { type: 'move', uid: u, to: 'library' })); if (g.choices.length) this.answer(first(g.choices[0].min)); else g.act(g.turn.active, { type: 'endTurn' }); s(); } for (let i = 0; i < 9 && g.choices.length; i++) this.answer(ans || first(g.choices[0].min)); },
    use(p, u, i = 0, extra = {}) { g.act(p.id, { type: 'activate', uid: u, index: i, ...extra }); s(); },
    bury(p, name) { const u = t.toHand(g, p.id, name); g.act(p.id, { type: 'move', uid: u, to: 'graveyard' }); return g.zones.byPlayer[p.id].graveyard.at(-1); },
    abilities: (p, u) => g.stateFor(p.id).mana.abilities[u] || [],
  };
}
const label = (re) => (c) => { const o = c.options.find((x) => re.test(x.label)); assert.ok(o, `${re} among ${c.options.map((x) => x.label)}`); return [o.value]; };
const first = (n) => (c) => c.options.slice(0, n).map((o) => o.value);

test('every one of these reads as automatic', () => {
  for (const c of CARDS) if (c[3]) assert.equal(scriptStatus(db.named(c[0])), 'full', c[0]);
});

test('waterbend: untapped artifacts and creatures help pay a spell\'s added cost', () => {
  const x = start(['Water Whip', 'Rock', 'Spirit Water Revival'], { lands: 2 }), { g, a, b } = x;
  const whip = x.toHand(g, a.id, 'Water Whip');
  assert.ok(!castableFor(g, a.id)[whip]?.some((f) => f.ok), 'two lands are not {R} and waterbend {5}');
  const mine = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Rock'), x.put(g, a.id, 'Rock')], theirs = x.put(g, b.id, 'Bear');
  x.play(a, 'Water Whip', { uid: whip, targets: [theirs] });
  assert.ok(!g.objects.has(theirs), 'the bear went to hand');
  assert.ok(mine.every((u) => x.o(u).tapped), 'all four helped');
});

test('"you may waterbend {6}": with it, the better half; without, the plain one', () => {
  const x = start(['Spirit Water Revival'], { lands: 10 }), { g, a } = x;
  let uid = x.toHand(g, a.id, 'Spirit Water Revival'), had = x.hand(a).length;
  x.play(a, 'Spirit Water Revival', { uid });
  assert.equal(x.hand(a).length, had - 1 + 2);
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.bury(a, 'Bear'); uid = x.toHand(g, a.id, 'Spirit Water Revival'); had = x.hand(a).length;
  x.play(a, 'Spirit Water Revival', { uid, kicked: true });
  assert.equal(x.hand(a).length, had - 1 + 7);
  assert.equal(x.yard(a).length, 0, 'the graveyard went into the library');
  assert.equal(x.named(g.zones.exile).filter((n) => n === 'Spirit Water Revival').length, 2);
});

test('waterbend abilities take helpers, X is at least 1, and "unless you waterbend" asks', () => {
  const x = start(['Katara, Water Tribe\'s Hope', 'Aang\'s Iceberg', 'Waterbending Lesson', 'Rock'], { lands: 1 }), { g, a, b } = x;
  const k = x.put(g, a.id, 'Katara, Water Tribe\'s Hope'); x.s();
  const bears = [x.put(g, a.id, 'Bear'), x.put(g, a.id, 'Bear')];
  const ab = x.abilities(a, k)[0];
  assert.equal(ab.maxX, 5, 'a land, Katara, her Ally and two bears'); 
  assert.throws(() => g.act(a.id, { type: 'activate', uid: k, index: 0, x: 9 }));
  x.use(a, k, 0, { x: 3, convoke: bears });
  assert.deepEqual(x.P(k), [3, 3]);
  assert.deepEqual(x.P(bears[0]), [3, 3]);
  assert.ok(bears.every((u) => x.o(u).tapped));
  const theirs = x.put(g, b.id, 'Bear');
  for (let i = 0; i < 4; i++) x.put(g, a.id, 'Mountain');
  const ice = x.play(a, 'Aang\'s Iceberg', {}, ...[]);
  if (g.choices.length) x.answer(theirs);
  assert.ok(!g.objects.has(theirs));
  x.use(a, ice);
  g.act(a.id, { type: 'peekDone', top: g.playerById(a.id).peek.uids }); x.s();
  assert.ok(x.onField(g, 'Bear').length >= 3, 'the bear is back');
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  const uid = x.toHand(g, a.id, 'Waterbending Lesson'), had = x.hand(a).length;
  x.play(a, 'Waterbending Lesson', { uid }, 'yes');
  assert.equal(x.hand(a).length, had - 1 + 3);
});

test('ward—waterbend is paid with creatures too', () => {
  const x = start(['The Unagi of Kyoshi Island', 'Bolt'], { lands: 1 }), { g, a, b } = x;
  const u = x.put(g, b.id, 'The Unagi of Kyoshi Island');
  x.play(a, 'Bolt', { targets: [u] });
  assert.equal(x.o(u).damage || 0, 0, 'countered: nothing to pay with');
  for (const l of g.zones.battlefield) x.o(l).tapped = false;
  const help = [1, 2, 3, 4].map(() => x.put(g, a.id, 'Bear'));
  x.play(a, 'Bolt', { targets: [u] });
  assert.equal(x.o(u).damage, 3);
  assert.ok(help.every((h) => x.o(h).tapped));
});

test('airbend: exiled, and its owner may cast it for {2}', () => {
  const x = start(['Appa, Steadfast Guardian', 'Ogre', 'Rock', 'Airbender\'s Reversal']), { g, a } = x;
  const ogre = x.put(g, a.id, 'Ogre'), rock = x.put(g, a.id, 'Rock');
  x.toHand(g, a.id, 'Appa, Steadfast Guardian'); x.cast(g, a.id, 'Appa, Steadfast Guardian'); x.s();
  x.answer([ogre, rock]);
  assert.deepEqual(x.named(g.zones.exile), ['Ogre', 'Rock']);
  const ex = g.zones.exile.find((u) => g.cardName(x.o(u)) === 'Ogre');
  assert.equal(g.objects.get(ex).playableBy.cost, '{2}');
  const before = g.zones.battlefield.filter((u) => x.o(u).tapped).length;
  g.act(a.id, { type: 'cast', uid: ex }); x.s();
  assert.equal(x.onField(g, 'Ogre').length, 1);
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).tapped).length, before + 2);
  assert.equal(x.tokens(g, 'Ally').length, 1, 'cast from exile');
});

test('earthbend: X is the mana spent, a Lesson adds a counter, twice from Earthbender Ascension\'s kin', () => {
  const x = start(['Toph, Greatest Earthbender', 'Toph, Hardheaded Teacher', 'Zap', 'Bumi Bash'], { lands: 5 }), { g, a, b } = x;
  const land = x.onField(g, 'Mountain').find((u) => x.o(u).controller === a.id);
  x.play(a, 'Toph, Greatest Earthbender', {}, land);
  assert.deepEqual(x.P(land), [3, 3]);
  assert.ok(x.has(land, 'haste') && x.has(land, 'double strike'));
  x.put(g, a.id, 'Toph, Hardheaded Teacher'); x.s(); while (g.choices.length) x.answer([]);
  x.cast(g, a.id, 'Zap', { targets: [b.id] }); x.s(); x.answer(land);
  assert.deepEqual(x.P(land), [5, 5], 'earthbend 1, and one more for the Lesson');
});

test('Bumi: up to as many modes as Lessons in the graveyard; Bumi Bash', () => {
  const x = start(['Bumi, King of Three Trials', 'Zap', 'Bumi Bash', 'Rubble', 'Ogre']), { g, a, b } = x;
  let bumi = x.play(a, 'Bumi, King of Three Trials');
  assert.deepEqual([x.P(bumi), g.choices.length], [[4, 4], 0], 'no Lessons: nothing to choose');
  g.act(a.id, { type: 'move', uid: bumi, to: 'graveyard' });
  x.bury(a, 'Zap');
  bumi = x.play(a, 'Bumi, King of Three Trials');
  assert.equal(g.choices[0].max, 1);
  x.answer(label(/three \+1/));
  assert.deepEqual(x.P(bumi), [7, 7]);
  const ogre = x.put(g, b.id, 'Ogre');
  x.play(a, 'Bumi Bash', { modes: [0], targets: [ogre] });
  assert.ok(!g.objects.has(ogre), 'eight lands: 8 damage');
  const rub = x.put(g, b.id, 'Rubble');
  x.play(a, 'Bumi Bash', { modes: [1], targets: [rub] });
  assert.ok(!g.objects.has(rub));
});

test('Bumi, Unleashed: another combat, for land creatures only', () => {
  const x = start(['Bumi, Unleashed']), { g, a, b } = x;
  const land = x.onField(g, 'Mountain').find((u) => x.o(u).controller === a.id);
  const bumi = x.play(a, 'Bumi, Unleashed', {}, land); x.o(bumi).summoningSick = false;
  const bear = x.put(g, a.id, 'Bear');
  x.swing(a, b, bumi); x.noBlock(b); x.damage();
  for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) { g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.deepEqual([g.turn.step, g.turn.active], ['attackers', a.id], 'a second combat');
  x.o(bear).tapped = false;
  assert.throws(() => g.act(a.id, { type: 'attack', uid: bear, target: b.id }), /only land creatures/i);
  g.act(a.id, { type: 'attack', uid: land, target: b.id });
  assert.equal(x.o(land).attacking, b.id);
});

test('Elemental Teachings: an opponent sends two to the graveyard, the rest enter tapped', () => {
  const x = start(['Elemental Teachings', 'Rubble', 'Realm of Koh'], { lands: 1 }), { g, a, b } = x;
  x.play(a, 'Elemental Teachings');
  const seen = new Set(), names = (c) => c.options.filter((o) => { const n = g.cardName(x.o(o.value)); return !seen.has(n) && seen.add(n); }).map((o) => o.value);
  x.answer(names);
  assert.equal(g.choices[0].pid, b.id);
  x.answer(first(2));
  assert.equal(x.yard(a).length, 3, 'two lands and the spell');
  assert.equal(g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.o(u).tapped).length, 1 + seen.size - 2);
});

test('firebending: its own number, X, and mana that lasts the combat; Ozai keeps his', () => {
  const x = start(['Zuko, Firebending Master', 'Zap', 'Ozai, the Phoenix King']), { g, a, b } = x;
  const z = x.put(g, a.id, 'Zuko, Firebending Master'), oz = x.put(g, a.id, 'Ozai, the Phoenix King');
  a.counters = { experience: 2 };
  x.swing(a, b, z, oz);
  assert.equal(a.manaPool.R, 6);
  assert.ok(x.has(oz, 'flying') && x.has(oz, 'indestructible'), 'six unspent mana');
  x.noBlock(b);
  x.play(a, 'Zap', { targets: [b.id] });
  assert.equal(a.counters.experience, 3, 'cast during combat'); const kept = a.manaPool.R;
  g.act(a.id, { type: 'nextStep', to: 'main2' });
  assert.equal(a.manaPool.R, kept, 'the Phoenix King: unspent mana stays, as red');
});

test('Azula: experience for each player who discarded, and what it is worth', () => {
  const x = start(['Azula, Ruthless Firebender']), { g, a, b } = x;
  const z = x.put(g, a.id, 'Azula, Ruthless Firebender'); x.put(g, a.id, 'Swamp');
  x.swing(a, b, z); x.answer(first(1));
  assert.equal(a.counters.experience, 1);
  x.use(a, z);
  assert.deepEqual(x.P(z), [4, 4]);
  assert.ok(x.has(z, 'menace'));
});

test('Boiling Rock Rioter casts an Ally it exiled, in combat; the Salvagers raise what the player lost', () => {
  const x = start(['Boiling Rock Rioter', 'Pal', 'Fire Nation Salvagers', 'Ogre']), { g, a, b } = x;
  const r = x.put(g, a.id, 'Boiling Rock Rioter'), pal = x.put(g, a.id, 'Pal'), dead = x.bury(a, 'Pal'), ogre = x.bury(b, 'Ogre');
  x.use(a, r, 0, { targets: [dead], tapWith: [pal] });
  assert.equal(g.zones.exile.length, 1);
  const s = x.play(a, 'Fire Nation Salvagers', {}, (c) => [c.options.find((o) => o.value === r || g.cardName(x.o(o.value)) === 'Boiling Rock Rioter').value]);
  assert.ok(s && x.P(r)[0] === 4);
  x.swing(a, b, r); x.answer(first(1));
  x.noBlock(b);
  g.act(a.id, { type: 'cast', uid: g.zones.exile[0] }); x.s();
  assert.equal(x.onField(g, 'Pal').length, 2);
  x.damage(); if (g.choices.length) x.answer(ogre);
  assert.equal(x.onField(g, 'Ogre').filter((u) => x.o(u).controller === a.id).length, 1);
});

test('Lo and Li: Lessons gain life', () => {
  const x = start(['Lo and Li, Twin Tutors', 'Zap', 'Bolt']), { g, a, b } = x;
  x.play(a, 'Lo and Li, Twin Tutors', {}, first(1));
  x.play(a, 'Zap', { targets: [b.id] });
  assert.deepEqual([a.life, b.life], [22, 18]);
  x.play(a, 'Bolt', { targets: [b.id] });
  assert.deepEqual([a.life, b.life], [22, 15], 'Bolt is no Lesson');
});

test('Combustion Man: take it, or lose it; Ozai: mana for a creature', () => {
  const x = start(['Combustion Man', 'Fire Lord Ozai', 'Rock', 'Ogre']), { g, a, b } = x;
  const cm = x.put(g, a.id, 'Combustion Man'), oz = x.put(g, a.id, 'Fire Lord Ozai'), rock = x.put(g, b.id, 'Rock'); x.put(g, a.id, 'Ogre');
  x.swing(a, b, cm, oz);
  for (let i = 0; i < 6 && g.choices.length; i++) {
    const c = g.choices[0];
    if (c.pid === b.id) x.answer('hurt');
    else if (c.options.some((o) => o.value === rock)) x.answer(rock);
    else if (c.options.some((o) => /Ogre/.test(o.label))) x.answer(label(/Ogre/));
    else x.answer(first(1));
  }
  assert.equal(b.life, 16);
  assert.ok(g.objects.has(rock));
  assert.equal(a.manaPool.R, 6);
});

test('War Balloon is a creature with three fire counters; the Colony takes a dead friend\'s counters', () => {
  const x = start(['War Balloon', 'Buzzard-Wasp Colony', 'Bolt']), { g, a } = x;
  const w = x.put(g, a.id, 'War Balloon');
  x.use(a, w); x.use(a, w);
  assert.ok(!characteristics(g, x.o(w)).creature);
  x.use(a, w);
  assert.ok(characteristics(g, x.o(w)).creature);
  assert.match(characteristics(g, x.o(w)).type, /Artifact Creature/);
  const col = x.put(g, a.id, 'Buzzard-Wasp Colony'); x.s(); while (g.choices.length) x.answer([]);
  const bear = x.put(g, a.id, 'Bear'); g.act(a.id, { type: 'counter', uid: bear, kind: '+1/+1', delta: 1 });
  x.play(a, 'Bolt', { targets: [bear] });
  assert.ok(!g.objects.has(bear));
  assert.deepEqual(x.P(col), [3, 3]);
});

test('Princess Yue returns as the Moon, a land', () => {
  const x = start(['Princess Yue', 'Bolt']), { g, a } = x;
  const y = x.put(g, a.id, 'Princess Yue');
  x.play(a, 'Bolt', { targets: [y] });
  const moon = g.zones.battlefield.map(x.o).find((o) => characteristics(g, o).name === 'Moon');
  assert.ok(moon?.tapped);
  assert.match(characteristics(g, moon).type, /Legendary Land/);
  assert.ok(!characteristics(g, moon).creature);
  g.act(a.id, { type: 'move', uid: moon.uid, to: 'graveyard' }); x.s();
  assert.ok(!g.zones.battlefield.map(x.o).some((o) => characteristics(g, o).name === 'Moon'), 'a land that dies stays dead');
});

test('Wan Shi Tong: X counters, half X cards; Accumulate Wisdom looks for Lessons', () => {
  const x = start(['Wan Shi Tong, Librarian', 'Accumulate Wisdom', 'Zap'], { lands: 9 }), { g, a } = x;
  const uid = x.toHand(g, a.id, 'Wan Shi Tong, Librarian'), had = x.hand(a).length;
  const w = x.play(a, 'Wan Shi Tong, Librarian', { uid, x: 5 });
  assert.deepEqual(x.P(w), [6, 6]);
  assert.equal(x.hand(a).length, had - 1 + 2);
  x.play(a, 'Accumulate Wisdom', { uid: x.toHand(g, a.id, 'Accumulate Wisdom') }, first(1));
  for (let i = 0; i < 2; i++) x.bury(a, 'Zap');
  const again = x.toHand(g, a.id, 'Accumulate Wisdom'), k = x.hand(a).length;
  x.play(a, 'Accumulate Wisdom', { uid: again });
  assert.equal(x.hand(a).length, k - 1 + 3);
});

test('Ty Lee holds a creature down while you control her', () => {
  const x = start(['Ty Lee, Chi Blocker', 'Bolt']), { g, a, b } = x;
  const bear = x.put(g, b.id, 'Bear');
  const ty = x.play(a, 'Ty Lee, Chi Blocker', {}, bear);
  assert.ok(x.o(bear).tapped);
  x.turn();
  assert.ok(x.o(bear).tapped, 'still down in its controller\'s untap step');
  x.turn(); g.act(a.id, { type: 'move', uid: ty, to: 'library' }); x.turn();
  assert.ok(!x.o(bear).tapped);
});

test('Teo: a nonland discard makes a counter; Tui and La; South Pole Voyager\'s second time', () => {
  const x = start(['Teo, Spirited Glider', 'Tui and La, Moon and Ocean', 'South Pole Voyager', 'Pal']), { g, a, b } = x;
  const teo = x.put(g, a.id, 'Teo, Spirited Glider'), tl = x.put(g, a.id, 'Tui and La, Moon and Ocean');
  const bear = x.toHand(g, a.id, 'Bear');
  x.swing(a, b, teo, tl);
  for (let i = 0; i < 5 && g.choices.length; i++) { const c = g.choices[0]; x.answer(c.options.some((o) => o.value === bear) ? bear : teo); }
  assert.deepEqual(x.P(teo), [2, 5]);
  x.turn(); x.turn();
  assert.deepEqual(x.P(tl), [4, 4]);
  const y = start(['South Pole Voyager', 'Pal']);
  y.play(y.a, 'South Pole Voyager'); const pal = y.toHand(y.g, y.a.id, 'Pal'), had = y.hand(y.a).length;
  y.play(y.a, 'Pal', { uid: pal });
  assert.equal(y.a.life, 22);
  assert.equal(y.hand(y.a).length, had, 'the second time this turn draws');
});

test('Esper Sentinel: the first noncreature spell of an opponent\'s turn, paid or a card', () => {
  const x = start(['Esper Sentinel', 'Zap']), { g, a, b } = x;
  x.put(g, b.id, 'Esper Sentinel');
  const n = x.hand(b).length;
  x.play(a, 'Zap', { targets: [b.id] }, 'no');
  assert.equal(x.hand(b).length, n + 1);
  x.play(a, 'Zap', { targets: [b.id] });
  assert.equal(x.hand(b).length, n + 1, 'only the first');
});

test('Teferi\'s Protection: gone until your next turn, and nothing touches you', () => {
  const x = start(['Teferi\'s Protection', 'Zap', 'Bolt']), { g, a, b } = x;
  const bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Teferi\'s Protection');
  assert.ok(!g.zones.battlefield.includes(bear) || x.o(bear).phasedOut);
  assert.throws(() => x.cast(g, b.id, 'Zap', { targets: [a.id] }));
  a.life -= 5; x.play(b, 'Zap', { targets: [b.id] });
  assert.equal(a.life, 20, 'the life total can\'t change');
  assert.equal(b.life, 18);
  x.turn(); x.turn();
  assert.ok(g.zones.battlefield.includes(bear), 'back');
  x.play(b, 'Bolt', { targets: [a.id] });
  assert.equal(a.life, 17);
});

test('with a commander out: Flawless Maneuver is free, Akroma\'s Will does both', () => {
  const x = start(['Flawless Maneuver', 'Akroma\'s Will'], { lands: 1 }), { g, a } = x;
  const bear = x.put(g, a.id, 'Bear'), fm = x.toHand(g, a.id, 'Flawless Maneuver');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: fm, alt: 'free' }));
  x.o(bear).isCommander = true;
  g.act(a.id, { type: 'cast', uid: fm, alt: 'free' }); x.s();
  assert.ok(x.has(bear, 'indestructible'));
  x.play(a, 'Akroma\'s Will', { modes: [0, 1] });
  assert.ok(x.has(bear, 'double strike') && x.has(bear, 'lifelink') && x.has(bear, 'protection from all colors'));
});

test('Ilharg brings a friend for the turn; Siege Behemoth ignores blockers; Archangel of Tithes takes a toll', () => {
  const x = start(['Ilharg, the Raze-Boar', 'Ogre', 'Siege Behemoth', 'Archangel of Tithes']), { g, a, b } = x;
  const il = x.put(g, a.id, 'Ilharg, the Raze-Boar'), sb = x.put(g, a.id, 'Siege Behemoth'), ogre = x.toHand(g, a.id, 'Ogre'), wall = x.put(g, b.id, 'Bear');
  x.swing(a, b, il, sb); x.answer(ogre);
  const og = x.onField(g, 'Ogre')[0];
  assert.equal(x.o(og).attacking, b.id);
  g.act(b.id, { type: 'block', uid: wall, attacker: sb }); g.act(b.id, { type: 'declareBlockers' }); x.s(); x.damage();
  assert.equal(b.life, 20 - 6 - 7 - 6);
  g.act(a.id, { type: 'nextStep', to: 'end' }); x.s();
  assert.equal(x.onField(g, 'Ogre').length, 0, 'back in hand');
  const y = start(['Archangel of Tithes'], { lands: 1 });
  const ang = y.put(y.g, y.a.id, 'Archangel of Tithes'), bears = [y.put(y.g, y.b.id, 'Bear'), y.put(y.g, y.b.id, 'Bear')], mine = y.put(y.g, y.a.id, 'Bear');
  y.swing(y.a, y.b, ang, mine);
  for (const u of bears) y.g.act(y.b.id, { type: 'block', uid: u, attacker: mine });
  assert.throws(() => y.g.act(y.b.id, { type: 'declareBlockers' }), /\{2\}/);
  y.g.act(y.b.id, { type: 'block', uid: bears[1], attacker: null });
  y.g.act(y.b.id, { type: 'declareBlockers' });
  assert.equal(y.g.zones.battlefield.filter((u) => y.o(u).controller === y.b.id && y.o(u).tapped).length, 1);
});

test('Twilight Shepherd, Unexpectedly Absent, Terastodon and Thundermaw', () => {
  const x = start(['Twilight Shepherd', 'Unexpectedly Absent', 'Terastodon', 'Thundermaw Hellkite', 'Rock', 'Bird'], { lands: 10 }), { g, a, b } = x;
  const fell = x.put(g, a.id, 'Bear'); x.bury(a, 'Rock');
  g.act(a.id, { type: 'move', uid: fell, to: 'graveyard' });
  x.play(a, 'Twilight Shepherd');
  assert.deepEqual(x.named(x.yard(a)), ['Rock'], 'only what fell from the battlefield came back');
  const rock = x.put(g, b.id, 'Rock');
  x.play(a, 'Unexpectedly Absent', { targets: [rock], x: 2 });
  assert.equal(g.cardName(x.o(x.lib(b)[2])), 'Rock');
  const r2 = x.put(g, b.id, 'Rock');
  x.play(a, 'Terastodon', {}, r2);
  assert.equal(x.tokens(g, 'Elephant').filter((o) => o.controller === b.id).length, 1);
  const bird = x.put(g, b.id, 'Bird');
  x.play(a, 'Thundermaw Hellkite');
  assert.deepEqual([x.o(bird).damage, x.o(bird).tapped], [1, true]);
});

test('Realm of Koh\'s Spirit, the Trebuchet\'s boulder, the Drill, Fiery Confluence', () => {
  const x = start(['Realm of Koh', 'Fire Navy Trebuchet', 'The Fire Nation Drill', 'Fiery Confluence', 'Rock']), { g, a, b } = x;
  const realm = x.put(g, a.id, 'Realm of Koh'); x.put(g, a.id, 'Swamp'); x.o(realm).tapped = false;
  x.use(a, realm);
  const spirit = x.tokens(g, 'Spirit')[0]; assert.ok(spirit); spirit.summoningSick = false;
  x.put(g, a.id, 'Fire Navy Trebuchet');
  const bear = x.put(g, b.id, 'Bear');
  for (const u of g.zones.battlefield) x.o(u).tapped = false;
  x.play(a, 'Fiery Confluence', { modes: [1, 1, 1] });
  assert.equal(b.life, 14);
  x.play(a, 'The Fire Nation Drill', {}, 'yes', bear);
  assert.ok(!g.objects.has(bear));
  const wall = x.put(g, b.id, 'Bear');
  x.swing(a, b, spirit.uid);
  assert.equal(x.tokens(g, 'Ballistic Boulder')[0]?.attacking, b.id);
  assert.throws(() => g.act(b.id, { type: 'block', uid: wall, attacker: spirit.uid }), /only by Spirits/);
  x.noBlock(b); x.damage();
  assert.equal(b.life, 11);
  g.act(a.id, { type: 'nextStep', to: 'end' }); x.s();
  assert.equal(x.tokens(g, 'Ballistic Boulder').length, 0);
});

test('The Blue Spirit: the first creature each turn has flash, and a card for one that comes in combat', () => {
  const x = start(['The Blue Spirit', 'Pal']), { g, a, b } = x;
  const bs = x.put(g, a.id, 'The Blue Spirit');
  x.swing(a, b, bs); x.noBlock(b);
  const pal = x.toHand(g, a.id, 'Pal'), had = x.hand(a).length;
  x.play(a, 'Pal', { uid: pal });
  assert.equal(x.hand(a).length, had, 'played one, drew one');
  const p2 = x.toHand(g, a.id, 'Bear');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: p2 }));
});

test('Zuko, Conflicted: each choice once, two life each', () => {
  const x = start(['Zuko, Conflicted']), { g, a, b } = x;
  x.put(g, a.id, 'Zuko, Conflicted');
  x.turn(); x.turn(label(/opponent/));
  const z = x.onField(g, 'Zuko, Conflicted')[0];
  assert.equal(x.o(z).controller, b.id);
  assert.equal(a.life, 18);
});

test('a spell that returns itself to hand; a look for historic or red cards', () => {
  const x = start(['Pulse', 'Relic Search', 'Red Search', 'Rock']), { g, a } = x;
  const count = () => x.named(x.hand(a)).filter((n) => n === 'Pulse').length;
  const uid = x.toHand(g, a.id, 'Pulse'), n = count();
  a.life = 5; x.play(a, 'Pulse', { uid });
  assert.deepEqual([a.life, count()], [9, n], 'back in hand: an opponent has more life');
  a.life = 30; x.play(a, 'Pulse', { uid: x.hand(a).find((u) => g.cardName(x.o(u)) === 'Pulse') });
  assert.equal(count(), n - 1);
  for (const [spell, want] of [['Relic Search', 'Rock'], ['Red Search', 'Bear']]) {
    const su = x.toHand(g, a.id, spell);
    for (const name of ['Mountain', want]) { const u = x.toHand(g, a.id, name); g.act(a.id, { type: 'move', uid: u, to: 'library' }); }
    x.cast(g, a.id, spell, { uid: su }); x.s();
    const c = g.choices[0], ok = c.options.filter((o) => !o.disabled).map((o) => o.label);
    assert.ok(ok.includes(want) && !ok.includes('Mountain'), `${spell}: ${ok}`);
    x.answer([]);
  }
});

test('a crewed Vehicle is a creature for targets, until end of turn', () => {
  const x = start(['Cart', 'Bolt']), { g, a } = x;
  const cart = x.put(g, a.id, 'Cart');
  const rider = x.put(g, a.id, 'Bear');
  const fits = () => matches(g, 'creature.you', x.o(cart), { controller: a.id });
  assert.equal(fits(), false);
  x.o(rider).sick = false;
  g.act(a.id, { type: 'activate', uid: cart, index: g.stateFor(a.id).mana.abilities[cart].find((v) => v.crew).index, crew: [rider] }); x.s();
  assert.equal(fits(), true, 'crewed');
  const bolt = x.toHand(g, a.id, 'Bolt');
  x.play(a, 'Bolt', { uid: bolt, targets: [cart] });
  assert.ok(!g.zones.battlefield.includes(cart), 'Bolt hit it');
});

// effects.js puts every file's effects in one table: a second one of the same name would quietly replace the first
test('no bending effect takes the name of another file\'s effect', async () => {
  const fs = await import('node:fs');
  const dir = new URL('../server/game/', import.meta.url);
  const { BEND_EFFECTS } = await import('../server/game/effects-bend.js');
  for (const f of fs.readdirSync(dir).filter((x) => /^effects.*\.js$/.test(x) && x !== 'effects-bend.js')) {
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    for (const k of Object.keys(BEND_EFFECTS)) assert.ok(!new RegExp(`^  ${k}(\\(|:)`, 'm').test(text), `${k} is in ${f} too`);
  }
});
