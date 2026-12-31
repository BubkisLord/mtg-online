// The cards of Ezio's Brotherhood, a deck played at the table (cards/scripts-assassins.js, game/effects-assassins.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widenTable } from './widen-table.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, altCostsFor } from '../server/game/mana.js';
import { ASSASSIN_SCRIPTS } from '../server/cards/scripts-assassins.js';

const REAL = [
  ["Ezio, Brash Novice","{1}{R/W}","Legendary Creature — Human","Whenever Ezio attacks, put a +1/+1 counter on it.\nAs long as Ezio has two or more counters on it, it has first strike and is an Assassin in addition to its other types.","1/1",[]],
  ["Altaïr Ibn-La'Ahad","{R}{W}{B}","Legendary Creature — Human Assassin","First strike\nWhenever Altaïr attacks, exile up to one target Assassin creature card from your graveyard with a memory counter on it. Then for each creature card you own in exile with a memory counter on it, create a tapped and attacking token that's a copy of it. Exile those tokens at end of combat.","3/3",["First strike"]],
  ["Adéwalé, Breaker of Chains","{1}{U}{B}","Legendary Creature — Human Assassin Pirate","When Adéwalé enters, reveal the top six cards of your library. Put an Assassin, Pirate, or Vehicle card from among them into your hand and the rest on the bottom of your library in a random order.\nWhenever a Vehicle you control deals combat damage to a player, you may return this card from your graveyard to your hand.","4/1",[]],
  ["Arbaaz Mir","{R}{W}","Legendary Creature — Human Assassin","Whenever Arbaaz Mir or another nontoken historic permanent you control enters, Arbaaz Mir deals 1 damage to each opponent and you gain 1 life. (Artifacts, legendaries, and Sagas are historic.)","2/2",[]],
  ["Aya of Alexandria","{2}{R}{W}","Legendary Creature — Human Assassin","Menace, lifelink\nWhenever a historic creature you control deals combat damage to a player, create a 1/1 black Assassin creature token with menace. (Artifacts, legendaries, and Sagas are historic.)","4/3",["Lifelink","Menace"]],
  ["Desmond Miles","{1}{B}","Legendary Creature — Human Assassin","Menace\nDesmond Miles gets +1/+0 for each other Assassin you control and each Assassin card in your graveyard.\nWhenever Desmond Miles deals combat damage to a player, surveil X, where X is the amount of damage it dealt to that player.","1/3",["Surveil","Menace"]],
  ["Edward Kenway","{2}{U}{B}{R}","Legendary Creature — Human Assassin Pirate","At the beginning of your end step, create a Treasure token for each tapped Assassin, Pirate, and/or Vehicle you control.\nWhenever a Vehicle you control deals combat damage to a player, look at the top card of that player's library, then exile it face down. You may play that card for as long as it remains exiled.","5/5",["Treasure"]],
  ["Eivor, Wolf-Kissed","{3}{R}{G}{W}","Legendary Creature — Human Assassin Warrior","Trample, haste\nWhenever Eivor deals combat damage to a player, you mill that many cards. You may put a Saga card and/or a land card from among them onto the battlefield.","7/6",["Haste","Trample","Mill"]],
  ["Evie Frye","{1}{U}","Legendary Creature — Human Assassin","Partner with Jacob Frye (When this creature enters, target player may put Jacob into their hand from their library, then shuffle.)\n{1}, {T}: Draw a card, then discard a card. When you discard a creature card this way, target creature you control can't be blocked this turn.","2/1",["Partner with","Partner"]],
  ["Jacob Frye","{2}{B}","Legendary Creature — Human Assassin","Partner with Evie Frye (When this creature enters, target player may put Evie into their hand from their library, then shuffle.)\nWhenever one or more Assassins you control deal combat damage to a player, exile up to one target Assassin card or card with freerunning from your graveyard. If you do, copy it. You may cast the copy.","3/2",["Partner with","Partner"]],
  ["Layla Hassan","{3}{W}","Legendary Creature — Human Assassin","First strike\nWhen Layla Hassan enters and whenever one or more Assassins you control deal combat damage to a player, return target historic card from your graveyard to your hand.","3/4",["First strike"]],
  ["Roshan, Hidden Magister","{3}{B}","Legendary Creature — Human Assassin","Other creatures you control are Assassins in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield.\nFace-down creatures you control have menace.\nWhenever a permanent you control is turned face up, you draw a card and you lose 1 life.","4/4",[]],
  ["Shao Jun","{1}{U}{R}","Legendary Creature — Human Assassin","Leap Strike — During your turn, Shao Jun has flying and first strike.\nRope Dart — Tap two untapped artifacts you control: Shao Jun deals 1 damage to each opponent.","3/3",["Leap Strike","Rope Dart"]],
  ["Shaun & Rebecca, Agents","{1}{G}{W}{U}","Legendary Creature — Human Assassin Scientist","Vigilance\nWhen Shaun & Rebecca enters, search your graveyard, hand, and library for a card named The Animus and put it onto the battlefield, then shuffle.\n{T}: Add {C}. When you do, mill two cards.","4/4",["Vigilance","Mill"]],
  ["Etrata, the Silencer","{2}{U}{B}","Legendary Creature — Vampire Assassin","Etrata can't be blocked.\nWhenever Etrata deals combat damage to a player, exile target creature that player controls and put a hit counter on that card. That player loses the game if they own three or more exiled cards with hit counters on them. Etrata's owner shuffles Etrata into their library.","3/5",[]],
  ["Mari, the Killing Quill","{1}{B}{B}","Legendary Creature — Vampire Assassin","Whenever a creature an opponent controls dies, exile it with a hit counter on it.\nAssassins, Mercenaries, and Rogues you control have deathtouch and \"Whenever this creature deals combat damage to a player, you may remove a hit counter from a card that player owns in exile. If you do, draw a card and create two Treasure tokens.\"","3/2",["Treasure"]],
  ["Olivia, Opulent Outlaw","{1}{R}{W}{B}","Legendary Creature — Vampire Assassin","Flying, lifelink\nWhenever one or more outlaws you control deal combat damage to a player, create a Treasure token. (Assassins, Mercenaries, Pirates, Rogues, and Warlocks are outlaws.)\n{3}, Sacrifice two Treasures: Put two +1/+1 counters on each creature you control. Activate only as a sorcery.","3/3",["Flying","Lifelink","Treasure"]],
  ["Queen Marchesa","{1}{R}{W}{B}","Legendary Creature — Human Assassin","Deathtouch, haste\nWhen Queen Marchesa enters, you become the monarch.\nAt the beginning of your upkeep, if an opponent is the monarch, create a 1/1 black Assassin creature token with deathtouch and haste.","3/3",["Haste","Deathtouch"]],
  ["Ramses, Assassin Lord","{2}{U}{B}","Legendary Creature — Human Assassin","Deathtouch\nOther Assassins you control get +1/+1.\nWhenever a player loses the game, if they were attacked this turn by an Assassin you controlled, you win the game.","4/4",["Deathtouch"]],
  ["The Animus","{2}","Legendary Artifact","At the beginning of your end step, exile up to one target legendary creature card from a graveyard with a memory counter on it.\n{T}: Until your next turn, target legendary creature you control becomes a copy of target creature card in exile with a memory counter on it. Activate only as a sorcery.",null,[]],
  ["The Revelations of Ezio","{2}{B}","Enchantment — Saga","(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Destroy target tapped creature an opponent controls.\nII — Whenever an Assassin you control attacks this turn, put a +1/+1 counter on it.\nIII — Return target Assassin creature card from your graveyard to the battlefield with an additional +1/+1 counter on it.",null,[]],
  ["Viewpoint Synchronization","{4}{G}","Sorcery","Freerunning {2}{G} (You may cast this spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)\nSearch your library for up to three basic land cards and reveal them. Put two of them onto the battlefield tapped and the other into your hand, then shuffle.",null,["Freerunning"]],
  ["Overpowering Attack","{3}{R}{R}","Sorcery","Freerunning {2}{R} (You may cast this spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)\nUntap all creatures you control that attacked this turn. If it's your main phase, there is an additional combat phase after this phase, followed by an additional main phase.",null,["Freerunning"]],
  ["Auditore Ambush","{2}{U}{B}","Sorcery","Choose one or both —\n• Return target creature to its owner's hand.\n• Target player searches their library and/or graveyard for a card named Ezio, Blade of Vengeance, reveals it, and puts it into their hand. If they search their library this way, they shuffle.",null,[]],
  ["Chain Assassination","{2}{B}{B}","Instant","Freerunning {1}{B} (You may cast this spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)\nDestroy target creature. If another creature died this turn, draw a card.",null,["Freerunning"]],
  ["Brotherhood Headquarters","","Land","{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast an Assassin spell or a spell that has freerunning, or to activate an ability of an Assassin source.",null,[]],
  ["Abstergo Entertainment","","Legendary Land","{T}: Add {C}.\n{1}, {T}: Add one mana of any color.\n{3}, {T}, Exile Abstergo Entertainment: Return up to one target historic card from your graveyard to your hand, then exile all graveyards. (Artifacts, legendaries, and Sagas are historic.)",null,[]],
  ["Ratonhnhaké꞉ton","{W}{U}{B}","Legendary Creature — Human Assassin","As long as Ratonhnhaké꞉ton hasn't dealt damage yet, it has hexproof and can't be blocked.\nWhenever Ratonhnhaké꞉ton deals combat damage to a player, create a 1/1 black Assassin creature token with menace. When you do, return target Equipment card from your graveyard to the battlefield, then attach it to that token.","3/3",[]],
  ["Ezio Auditore da Firenze","{1}{B}","Legendary Creature — Human Assassin","Menace\nAssassin spells you cast have freerunning {B}{B}. (You may cast a spell for its freerunning cost if you dealt combat damage to a player this turn with an Assassin or commander.)\nWhenever Ezio deals combat damage to a player, you may pay {W}{U}{B}{R}{G} if that player has 10 or less life. When you do, that player loses the game.","3/2",["Menace"]],
  ["Sorin Markov","{3}{B}{B}{B}","Legendary Planeswalker — Sorin","+2: Sorin Markov deals 2 damage to any target and you gain 2 life.\n−3: Target opponent's life total becomes 10.\n−7: You control target player during that player's next turn.","4",[]],
];
const { db, start: begin, use, life, toks, kill, step, nextTurn, inCommand, plus } = widenTable(REAL, [
  ['Killer', '{B}', 'Creature — Human Assassin', '', '2/2'], ['Boss', '{2}{B}', 'Legendary Creature — Human Noble', '', '4/4'], ['Story', '{1}{W}', 'Enchantment — Saga', ''],
  ['Relic', '{2}', 'Legendary Artifact', ''], ['Skiff', '{2}', 'Artifact — Vehicle', 'Crew 1', '3/3', ['Crew']], ['Ezio, Blade of Vengeance', '{3}{U}{B}', 'Legendary Creature — Human Assassin', '', '5/5'],
  ['Lurker', '{3}{G}', 'Creature — Beast', 'Morph {G}', '4/4', ['Morph']], ['Zap', '{R}', 'Instant', 'Zap deals 3 damage to target creature.'], ['Ping Rod', '{1}', 'Artifact', ''],
]);
const start = (cards, opts) => begin([...cards, 'Killer', 'Giant', 'Boss', 'Story', 'Relic', 'Skiff', 'Lurker', 'Zap', 'Blade', 'Golem', 'Forest Test', 'Plains', 'Study'], opts);
const named = (x, u) => x.g.cardName(x.o(u));
const cardIn = (x, p, z, n) => x.mine(p, z).find((u) => named(x, u) === n);
const hand = (x, p) => x.mine(p, 'hand').length;
const has = (x, u, k) => x.ch(u).keywords.has(k);
const exiled = (x, n) => x.g.zones.exile.filter((u) => named(x, u) === n);
const inPlay = (x, p, n) => x.g.zones.battlefield.find((u) => x.o(u).controller === p.id && named(x, u) === n);
const ready = (x, ...us) => us.forEach((u) => { x.o(u).summoningSick = false; });
const treasure = (x) => toks(x, 'Treasure').length;
// a card on top of its owner's library
const top = (x, p, n) => { x.g.act(p.id, { type: 'move', uid: x.toHand(x.g, p.id, n), to: 'library' }); const lib = x.mine(p, 'library'), u = lib.find((v) => named(x, v) === n); lib.splice(lib.indexOf(u), 1); lib.unshift(u); return u; };
// one creature swings at b, unblocked
const swing = (x, us, at = x.b) => { ready(x, ...[].concat(us)); x.fight(x.a, [].concat(us), at); };
const settle = (x) => { for (let i = 0; i < 9 && x.g.choices.length; i++) x.say(...x.g.choices[0].options.slice(0, x.g.choices[0].min).map((o) => o.value)); };
const pick = (x, u) => { if (x.g.choices[0]?.options.some((o) => o.value === u)) x.say(u); };

test('every one of them runs fully', () => {
  for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n);
  for (const n of Object.keys(ASSASSIN_SCRIPTS)) assert.ok(REAL.some((r) => r[0] === n), `${n} is tested here`);
});
test('Ezio, Brash Novice: a counter each attack; at two he has first strike and is an Assassin, for other cards too', () => {
  const x = start(['Ezio, Brash Novice', 'Ramses, Assassin Lord']);
  const u = x.on(x.a, 'Ezio, Brash Novice');
  x.on(x.a, 'Ramses, Assassin Lord');
  swing(x, u);
  assert.equal(plus(x.o(u)), 1);
  assert.ok(!has(x, u, 'first strike') && !/Assassin/.test(x.ch(u).type) && x.ch(u).power === 2);
  x.o(u).counters['+1/+1'] = 2; x.g.stateVersion = (x.g.stateVersion || 0) + 1;
  assert.ok(has(x, u, 'first strike') && /Assassin/.test(x.ch(u).type));
  assert.equal(x.ch(u).power, 4); // 1, two counters, Ramses
});
test("Altaïr: exiles an Assassin with a memory counter and brings back every one remembered, until end of combat", () => {
  const x = start(["Altaïr Ibn-La'Ahad"]);
  const u = x.on(x.a, "Altaïr Ibn-La'Ahad"), dead = x.dead(x.a, 'Killer');
  ready(x, u);
  x.attack(x.a, [u], x.b);
  pick(x, dead);
  assert.equal(x.o(exiled(x, 'Killer')[0]).counters.memory, 1);
  const [t] = toks(x, 'Killer');
  assert.ok(t.tapped && t.attacking === x.b.id);
  const was = life(x, x.b);
  x.hit();
  assert.equal(life(x, x.b), was - 5);
  step(x, 'main2');
  assert.equal(toks(x, 'Killer').length, 0);
});
test('Adéwalé: takes the Assassin, Pirate or Vehicle, the rest go to the bottom', () => {
  const x = start(['Adéwalé, Breaker of Chains']);
  top(x, x.a, 'Giant'); top(x, x.a, 'Skiff'); top(x, x.a, 'Killer');
  const n = x.mine(x.a, 'library').length;
  x.on(x.a, 'Adéwalé, Breaker of Chains');
  const c = x.g.choices[0];
  assert.ok(c.options.every((o) => !['Giant'].includes(o.label)));
  x.say('Skiff');
  assert.ok(cardIn(x, x.a, 'hand', 'Skiff'));
  assert.equal(x.mine(x.a, 'library').length, n - 2); // Adéwalé came from there too
  assert.ok(x.mine(x.a, 'library').slice(-5).some((u) => named(x, u) === 'Giant'));
});
test('Adéwalé: back to hand from the graveyard when a Vehicle connects', () => {
  const x = start(['Adéwalé, Breaker of Chains']);
  x.dead(x.a, 'Adéwalé, Breaker of Chains');
  const v = x.on(x.a, 'Skiff'), k = x.on(x.a, 'Killer');
  ready(x, v, k);
  use(x, x.a, v, /Crew/i, { tapped: [k], crew: [k], tap: [k] });
  swing(x, v);
  x.say(x.g.choices[0].options[0].value);
  assert.ok(cardIn(x, x.a, 'hand', 'Adéwalé, Breaker of Chains'));
});
test('Arbaaz Mir: himself and each other nontoken historic permanent', () => {
  const x = start(['Arbaaz Mir']);
  const [a, b] = [life(x, x.a), life(x, x.b)];
  x.on(x.a, 'Arbaaz Mir');
  assert.deepEqual([life(x, x.a), life(x, x.b)], [a + 1, b - 1]);
  x.on(x.a, 'Golem'); x.on(x.a, 'Giant');
  assert.deepEqual([life(x, x.a), life(x, x.b)], [a + 2, b - 2]);
});
test('Aya of Alexandria: an Assassin for each historic creature that connects', () => {
  const x = start(['Aya of Alexandria']);
  const u = x.on(x.a, 'Aya of Alexandria'), boss = x.on(x.a, 'Boss'), giant = x.on(x.a, 'Giant');
  swing(x, [u, boss, giant]);
  const t = toks(x, 'Assassin');
  assert.equal(t.length, 2);
  assert.ok(has(x, t[0].uid, 'menace'));
});
test('Desmond Miles: bigger for Assassins in play and in the graveyard; surveils the damage', () => {
  const x = start(['Desmond Miles']);
  const u = x.on(x.a, 'Desmond Miles');
  x.on(x.a, 'Killer'); x.dead(x.a, 'Killer');
  assert.deepEqual([x.ch(u).power, x.ch(u).toughness], [3, 3]);
  ready(x, u); x.attack(x.a, [u], x.b);
  for (let i = 0; i < 30 && !x.g.playerById(x.a.id).peek; i++) { if (x.g.turn.step === 'blockers' && !x.g.combat?.blocksDone?.includes(x.b.id)) x.g.act(x.b.id, { type: 'declareBlockers' }); else if (!x.g.priority) x.g.act(x.a.id, { type: 'nextStep' }); x.s(); }
  assert.equal(x.g.playerById(x.a.id).peek.uids.length, 3);
});
test('Edward Kenway: a Treasure for each tapped Assassin, Pirate or Vehicle', () => {
  const x = start(['Edward Kenway']);
  const u = x.on(x.a, 'Edward Kenway'), k = x.on(x.a, 'Killer'), g = x.on(x.a, 'Giant');
  for (const v of [u, k, g]) x.o(v).tapped = true;
  step(x, 'end');
  assert.equal(treasure(x), 2);
});
test('Edward Kenway: a Vehicle that connects takes the top card of their library, playable while exiled', () => {
  const x = start(['Edward Kenway']);
  x.on(x.a, 'Edward Kenway');
  const v = x.on(x.a, 'Skiff'), k = x.on(x.a, 'Killer');
  top(x, x.b, 'Killer');
  ready(x, v, k);
  use(x, x.a, v, /Crew/i, { tapped: [k], crew: [k], tap: [k] });
  swing(x, v);
  const [c] = exiled(x, 'Killer');
  assert.ok(x.o(c).faceDown && x.o(c).revealedTo.includes(x.a.id) && x.o(c).hiddenFromOwner);
  step(x, 'main2');
  assert.ok(castableFor(x.g, x.a.id)[c]?.[0].ok);
  x.g.act(x.a.id, { type: 'cast', uid: c }); x.s();
  assert.ok(x.g.zones.battlefield.some((q) => named(x, q) === 'Killer' && x.o(q).owner === x.b.id && x.o(q).controller === x.a.id));
});
test('Eivor: mills the damage; a Saga and a land from among them, not two of a kind', () => {
  const x = start(['Eivor, Wolf-Kissed']);
  const u = x.on(x.a, 'Eivor, Wolf-Kissed');
  const lands = x.g.zones.battlefield.length;
  top(x, x.a, 'Story'); top(x, x.a, 'Forest Test'); top(x, x.a, 'Plains'); top(x, x.a, 'Giant');
  swing(x, u);
  assert.equal(x.g.choices[0].max, 2);
  assert.ok(!x.g.choices[0].options.some((o) => o.label === 'Giant'));
  x.say('Story', 'Forest Test');
  assert.ok(inPlay(x, x.a, 'Story') && inPlay(x, x.a, 'Forest Test'));
  assert.equal(x.g.zones.battlefield.length, lands + 2);
});
test('Evie Frye: fetches Jacob; a creature discarded makes a creature unblockable', () => {
  const x = start(['Evie Frye', 'Jacob Frye']);
  const u = x.on(x.a, 'Evie Frye');
  for (let i = 0; i < 3 && x.g.choices.length; i++) { const c = x.g.choices[0]; const o = c.options.find((q) => q.value === x.a.id || /Jacob/.test(q.label) || q.value === 'yes'); x.say(o.value); }
  assert.ok(cardIn(x, x.a, 'hand', 'Jacob Frye'));
  const k = x.on(x.a, 'Killer'), g = x.toHand(x.g, x.a.id, 'Giant');
  ready(x, u);
  use(x, x.a, u, /Draw a card/);
  x.say(g);
  pick(x, k);
  assert.ok(has(x, k, 'unblockable'));
});
test('Evie Frye: a noncreature card discarded does nothing more', () => {
  const x = start(['Evie Frye']);
  const u = x.on(x.a, 'Evie Frye'); settle(x);
  const r = x.toHand(x.g, x.a.id, 'Relic');
  ready(x, u);
  use(x, x.a, u, /Draw a card/);
  x.say(r);
  assert.ok(!x.g.choices.length && !has(x, u, 'unblockable'));
});
test('Jacob Frye: exiles an Assassin card and casts a copy of it; the card stays in exile', () => {
  const x = start(['Jacob Frye']);
  const u = x.on(x.a, 'Jacob Frye'); settle(x);
  const dead = x.dead(x.a, 'Killer');
  swing(x, u);
  pick(x, dead);
  const [c] = exiled(x, 'Killer');
  x.g.act(x.a.id, { type: 'cast', uid: c }); x.s();
  assert.equal(toks(x, 'Killer').length, 1);
  assert.equal(exiled(x, 'Killer').length, 1);
  assert.throws(() => x.g.act(x.a.id, { type: 'cast', uid: c }));
});
test('Jacob Frye: a card with freerunning, its copy cast for the freerunning cost', () => {
  const x = start(['Jacob Frye', 'Chain Assassination'], { lands: 2 });
  const u = x.on(x.a, 'Jacob Frye'); settle(x);
  const dead = x.dead(x.a, 'Chain Assassination'), g = x.on(x.b, 'Giant');
  swing(x, u);
  pick(x, dead);
  const [c] = exiled(x, 'Chain Assassination'), f = castableFor(x.g, x.a.id)[c][0];
  assert.ok(f.ok && !f.normal && f.alts[0].alt === 'freerunning');
  x.g.act(x.a.id, { type: 'cast', uid: c, alt: 'freerunning', targets: [g] }); x.s();
  assert.ok(!inPlay(x, x.b, 'Giant'));
});
test('Layla Hassan: a historic card back as she enters and when Assassins connect', () => {
  const x = start(['Layla Hassan']);
  const r = x.dead(x.a, 'Relic'); x.dead(x.a, 'Giant');
  const u = x.on(x.a, 'Layla Hassan'); pick(x, r);
  assert.ok(cardIn(x, x.a, 'hand', 'Relic'));
  const b = x.dead(x.a, 'Boss');
  swing(x, u); pick(x, b);
  assert.ok(cardIn(x, x.a, 'hand', 'Boss') && cardIn(x, x.a, 'graveyard', 'Giant'));
});
test('Roshan: your creatures are Assassins everywhere, for what looks for Assassins', () => {
  const x = start(['Roshan, Hidden Magister', 'Ramses, Assassin Lord', 'Desmond Miles', 'Ezio Auditore da Firenze']);
  const g = x.on(x.a, 'Giant'), theirs = x.on(x.b, 'Giant'), d = x.on(x.a, 'Desmond Miles');
  x.dead(x.a, 'Giant'); x.dead(x.a, 'Relic');
  x.on(x.a, 'Ramses, Assassin Lord');
  assert.deepEqual([x.ch(g).power, x.ch(d).power], [5, 3]);
  const r = x.on(x.a, 'Roshan, Hidden Magister');
  assert.match(x.ch(g).type, /Giant.*Assassin/);
  assert.deepEqual([x.ch(g).power, x.ch(theirs).power], [6, 5]);
  assert.equal(x.ch(d).power, 1 + 1 + 3 + 1); // Ramses' bonus; Giant, Ramses, Roshan; the Giant card, not the Relic
  x.on(x.a, 'Ezio Auditore da Firenze');
  const h = x.toHand(x.g, x.a.id, 'Giant'), alt = () => altCostsFor(x.g, x.a.id, x.g.card(x.o(h).card), x.o(h)).some((q) => q.alt === 'freerunning');
  assert.ok(alt());
  kill(x, x.a, r);
  assert.ok(!alt() && x.ch(g).power === 6 - 1);
});
test('Roshan: face-down creatures have menace; turning one up draws a card for 1 life', () => {
  const x = start(['Roshan, Hidden Magister', 'Ramses, Assassin Lord']);
  x.on(x.a, 'Roshan, Hidden Magister');
  const u = x.on(x.a, 'Lurker'); x.o(u).faceDown = true; x.g.stateVersion = (x.g.stateVersion || 0) + 1;
  assert.ok(has(x, u, 'menace') && x.ch(u).power === 2);
  assert.match(x.ch(u).type, /Assassin/);
  const h = hand(x, x.a), l = life(x, x.a);
  use(x, x.a, u, /face up|Morph/i);
  assert.equal(x.o(u).faceDown, false);
  assert.deepEqual([hand(x, x.a), life(x, x.a)], [h + 1, l - 1]);
});
test('Shao Jun: flies on your turn only; two artifacts tapped for 1 damage', () => {
  const x = start(['Shao Jun']);
  const u = x.on(x.a, 'Shao Jun'), r = x.on(x.a, 'Relic'), g = x.on(x.a, 'Golem'), was = life(x, x.b);
  assert.ok(has(x, u, 'flying') && has(x, u, 'first strike'));
  use(x, x.a, u, /Rope Dart/, { tapped: [r, g], tap: [r, g] });
  assert.equal(life(x, x.b), was - 1);
  assert.ok(x.o(r).tapped && x.o(g).tapped);
  nextTurn(x);
  assert.ok(!has(x, u, 'flying'));
});
test('Shaun & Rebecca: find The Animus; their mana mills two', () => {
  const x = start(['Shaun & Rebecca, Agents', 'The Animus']);
  const u = x.on(x.a, 'Shaun & Rebecca, Agents');
  x.say(x.g.choices[0].options[0].value);
  assert.ok(inPlay(x, x.a, 'The Animus'));
  const n = x.mine(x.a, 'graveyard').length;
  ready(x, u);
  x.g.act(x.a.id, { type: 'tap', uid: u, mana: 'C' }); x.s();
  assert.equal(x.mine(x.a, 'graveyard').length, n + 2);
});
test('Etrata: exiles a creature with a hit counter and goes back to the library', () => {
  const x = start(['Etrata, the Silencer'], { n: 3 });
  const g = x.on(x.b, 'Giant'), u = x.on(x.a, 'Etrata, the Silencer');
  swing(x, u); pick(x, g);
  assert.equal(x.o(exiled(x, 'Giant')[0]).counters.hit, 1);
  assert.ok(!inPlay(x, x.a, 'Etrata, the Silencer') && x.mine(x.a, 'library').some((v) => named(x, v) === 'Etrata, the Silencer'));
  assert.ok(!x.g.playerById(x.b.id).lost);
});
test('Etrata: the third exiled card with a hit counter loses them the game', () => {
  const x = start(['Etrata, the Silencer'], { n: 3 });
  for (let i = 0; i < 2; i++) { x.g.act(x.b.id, { type: 'move', uid: x.on(x.b, 'Giant'), to: 'exile' }); x.s(); x.o(exiled(x, 'Giant').at(-1)).counters.hit = 1; }
  const k = x.on(x.b, 'Killer'), u = x.on(x.a, 'Etrata, the Silencer');
  swing(x, u); pick(x, k);
  assert.ok(x.g.playerById(x.b.id).lost && !x.g.playerById(x.c?.id ?? x.g.players[2].id).lost);
});
test('Mari: their dead creatures are exiled with hit counters; a hit counter pays for a card and two Treasures', () => {
  const x = start(['Mari, the Killing Quill']);
  x.on(x.a, 'Mari, the Killing Quill');
  const k = x.on(x.a, 'Killer'), g = x.on(x.b, 'Giant'), own = x.on(x.a, 'Giant');
  assert.ok(has(x, k, 'deathtouch') && !has(x, own, 'deathtouch'));
  kill(x, x.b, g);
  const [e] = exiled(x, 'Giant');
  assert.equal(x.o(e).counters.hit, 1);
  swing(x, k);
  const h = hand(x, x.a);
  x.say(e);
  assert.deepEqual([hand(x, x.a), treasure(x), x.o(e).counters.hit], [h + 1, 2, undefined]);
});
test('Mari: her own hits count too, and nothing happens without a hit counter', () => {
  const x = start(['Mari, the Killing Quill']);
  const u = x.on(x.a, 'Mari, the Killing Quill');
  assert.ok(has(x, u, 'deathtouch'));
  swing(x, u);
  assert.ok(!x.g.choices.length && treasure(x) === 0);
});
test('Olivia: one Treasure however many outlaws connect', () => {
  const x = start(['Olivia, Opulent Outlaw']);
  const u = x.on(x.a, 'Olivia, Opulent Outlaw'), k = x.on(x.a, 'Killer');
  swing(x, [u, k]);
  assert.equal(treasure(x), 1);
});
test('Queen Marchesa: monarch; an Assassin in your upkeep only while an opponent has the crown', () => {
  const x = start(['Queen Marchesa']);
  x.on(x.a, 'Queen Marchesa');
  assert.equal(x.g.monarch, x.a.id);
  nextTurn(x); nextTurn(x); step(x, 'main1');
  assert.equal(toks(x, 'Assassin').length, 0);
  x.g.monarch = x.b.id;
  nextTurn(x); nextTurn(x); step(x, 'main1');
  const [t] = toks(x, 'Assassin');
  assert.ok(has(x, t.uid, 'deathtouch') && has(x, t.uid, 'haste'));
});
test('Ramses: a player who loses after an Assassin of yours attacked them wins you the game', () => {
  const x = start(['Ramses, Assassin Lord'], { n: 3 });
  x.on(x.a, 'Ramses, Assassin Lord');
  const k = x.on(x.a, 'Killer');
  assert.equal(x.ch(k).power, 3);
  x.g.playerById(x.b.id).life = 2;
  assert.throws(() => swing(x, k), /game is over/);
  assert.equal(x.g.winner?.id ?? x.g.winner, x.a.id);
});
test('Ramses: not for a player who was only attacked by something else', () => {
  const x = start(['Ramses, Assassin Lord'], { n: 3 });
  x.on(x.a, 'Ramses, Assassin Lord');
  const g = x.on(x.a, 'Giant');
  x.g.playerById(x.b.id).life = 2;
  swing(x, g);
  assert.ok(x.g.playerById(x.b.id).lost && !x.g.winner);
});
test('The Animus: remembers a legendary creature card; yours becomes a copy of it until your next turn', () => {
  const x = start(['The Animus', 'Ramses, Assassin Lord']);
  const an = x.on(x.a, 'The Animus'), boss = x.on(x.a, 'Boss'), dead = x.dead(x.b, 'Ramses, Assassin Lord');
  step(x, 'end'); pick(x, dead);
  const [e] = exiled(x, 'Ramses, Assassin Lord');
  assert.equal(x.o(e).counters.memory, 1);
  nextTurn(x); nextTurn(x); step(x, 'main1');
  use(x, x.a, an, /becomes a copy/, { targets: [boss, e] });
  assert.equal(x.ch(boss).name, 'Ramses, Assassin Lord');
  nextTurn(x);
  assert.equal(x.ch(boss).name, 'Ramses, Assassin Lord');
  nextTurn(x);
  assert.equal(x.ch(boss).name, 'Boss');
});
test('The Revelations of Ezio: each chapter', () => {
  const x = start(['The Revelations of Ezio']);
  const g = x.on(x.b, 'Giant'), k = x.on(x.a, 'Killer'), dead = x.dead(x.a, 'Killer');
  x.o(g).tapped = true;
  x.play(x.a, 'The Revelations of Ezio'); pick(x, g);
  assert.ok(!inPlay(x, x.b, 'Giant'));
  nextTurn(x); nextTurn(x); step(x, 'main1');
  swing(x, k);
  assert.equal(plus(x.o(k)), 1);
  nextTurn(x); nextTurn(x); step(x, 'main1'); pick(x, dead);
  const back = x.g.zones.battlefield.filter((u) => named(x, u) === 'Killer' && u !== k);
  assert.equal(back.length, 1);
  assert.equal(plus(x.o(back[0])), 1);
});
test('Viewpoint Synchronization: two basics onto the battlefield tapped, the third to hand', () => {
  const x = start(['Viewpoint Synchronization']);
  x.play(x.a, 'Viewpoint Synchronization');
  const c = x.g.choices[0];
  assert.equal(c.max, 3);
  x.say(...c.options.slice(0, 3).map((o) => o.value)); settle(x);
  const got = x.g.zones.battlefield.filter((u) => ['Forest Test', 'Plains'].includes(named(x, u)));
  assert.deepEqual([got.length, got.every((u) => x.o(u).tapped)], [2, true]);
  assert.ok(cardIn(x, x.a, 'hand', 'Forest Test') || cardIn(x, x.a, 'hand', 'Plains'));
});
test('Overpowering Attack: the attackers untap, another combat and main phase; freerunning only the turn an Assassin hit', () => {
  const x = start(['Overpowering Attack'], { lands: 3 });
  const k = x.on(x.a, 'Killer'), g = x.on(x.a, 'Giant');
  x.o(g).tapped = true;
  swing(x, k); step(x, 'main2');
  x.play(x.a, 'Overpowering Attack', { alt: 'freerunning' });
  assert.ok(!x.o(k).tapped && x.o(g).tapped);
  const was = life(x, x.b);
  step(x, 'attackers'); x.fight(x.a, [k], x.b);
  assert.equal(life(x, x.b), was - 2);
  nextTurn(x); nextTurn(x); step(x, 'main1');
  const u = x.toHand(x.g, x.a.id, 'Overpowering Attack');
  assert.ok(!altCostsFor(x.g, x.a.id, x.g.card(x.o(u).card), x.o(u)).find((q) => q.alt === 'freerunning').ok);
});
test('Auditore Ambush: both: a creature bounced, and a player finds Ezio in their graveyard or library', () => {
  const x = start(['Auditore Ambush', 'Ezio, Blade of Vengeance']);
  const g = x.on(x.b, 'Giant'), dead = x.dead(x.a, 'Ezio, Blade of Vengeance');
  x.play(x.a, 'Auditore Ambush', { modes: [0, 1], targets: [[g], [x.a.id]] });
  assert.ok(!inPlay(x, x.b, 'Giant'));
  x.say(dead);
  assert.ok(cardIn(x, x.a, 'hand', 'Ezio, Blade of Vengeance'));
});
test('Chain Assassination: draws only if another creature died this turn', () => {
  const x = start(['Chain Assassination']);
  const [g, h] = [x.on(x.b, 'Giant'), x.on(x.b, 'Killer')];
  let uid = x.toHand(x.g, x.a.id, 'Chain Assassination'), n = hand(x, x.a);
  x.play(x.a, 'Chain Assassination', { uid, targets: [g] });
  assert.equal(hand(x, x.a), n - 1);
  x.g.zones.battlefield.forEach((v) => { x.o(v).tapped = false; });
  uid = x.toHand(x.g, x.a.id, 'Chain Assassination'); n = hand(x, x.a);
  x.play(x.a, 'Chain Assassination', { uid, targets: [h] });
  assert.equal(hand(x, x.a), n);
});
test('Brotherhood Headquarters: colours for Assassins and freerunning only, colorless for anything', () => {
  const x = start(['Brotherhood Headquarters', 'Chain Assassination', 'Roshan, Hidden Magister'], { lands: 0 });
  x.on(x.a, 'Brotherhood Headquarters');
  const ok = (n) => { const u = x.toHand(x.g, x.a.id, n); return castableFor(x.g, x.a.id)[u][0].ok; };
  assert.deepEqual([ok('Killer'), ok('Bear')], [true, false]);
  x.on(x.a, 'Roshan, Hidden Magister');
  assert.equal(ok('Bear'), true);
  for (let i = 0; i < 3; i++) x.on(x.a, 'Brotherhood Headquarters');
  assert.equal(ok('Chain Assassination'), true);
  assert.equal(ok('Study'), false);
});
test('Abstergo Entertainment: a historic card back, then every graveyard exiled', () => {
  const x = start(['Abstergo Entertainment']);
  const u = x.on(x.a, 'Abstergo Entertainment'), r = x.dead(x.a, 'Relic'); x.dead(x.a, 'Giant'); x.dead(x.b, 'Giant');
  use(x, x.a, u, /exile all graveyards/i, { targets: [r] });
  assert.ok(cardIn(x, x.a, 'hand', 'Relic') && !inPlay(x, x.a, 'Abstergo Entertainment'));
  assert.deepEqual([x.mine(x.a, 'graveyard').length, x.mine(x.b, 'graveyard').length], [0, 0]);
});
test('Ratonhnhaké꞉ton: hidden until it deals damage; an Assassin token takes up an Equipment', () => {
  const x = start(['Ratonhnhaké꞉ton']);
  const u = x.on(x.a, 'Ratonhnhaké꞉ton'), b = x.dead(x.a, 'Blade');
  assert.ok(has(x, u, 'hexproof') && has(x, u, 'unblockable'));
  swing(x, u); pick(x, b);
  assert.ok(!has(x, u, 'hexproof') && !has(x, u, 'unblockable'));
  const [t] = toks(x, 'Assassin');
  assert.equal(x.o(inPlay(x, x.a, 'Blade')).attachedTo, t.uid);
  assert.equal(x.ch(t.uid).power, 2);
});
test('Ezio Auditore da Firenze: Assassin spells for {B}{B} after a hit, from the hand and the command zone', () => {
  const x = start(['Ezio Auditore da Firenze', 'Edward Kenway'], { lands: 2 });
  const u = x.on(x.a, 'Ezio Auditore da Firenze'), cmd = inCommand(x, x.a, 'Edward Kenway'), h = x.toHand(x.g, x.a.id, 'Killer');
  const alt = (v) => altCostsFor(x.g, x.a.id, x.g.card(x.o(v).card), x.o(v)).find((q) => q.alt === 'freerunning');
  assert.ok(alt(h) && !alt(h).ok && !alt(x.toHand(x.g, x.a.id, 'Giant')));
  swing(x, u); settle(x); step(x, 'main2');
  assert.ok(alt(cmd).ok);
  x.g.act(x.a.id, { type: 'cast', uid: cmd, alt: 'freerunning' }); x.s();
  assert.ok(inPlay(x, x.a, 'Edward Kenway'));
});
test('Ezio Auditore da Firenze: five colours finish a player at 10 or less', () => {
  const x = start(['Ezio Auditore da Firenze'], { n: 3 });
  const u = x.on(x.a, 'Ezio Auditore da Firenze');
  x.g.playerById(x.b.id).life = 14;
  swing(x, u);
  assert.ok(!x.g.choices.length); // 11 left: not asked
  nextTurn(x); nextTurn(x); nextTurn(x); step(x, 'main1');
  swing(x, u); // 8 left
  x.say(x.g.choices[0].options.find((o) => !/^(no|none)$/.test(o.value)).value);
  assert.ok(x.g.playerById(x.b.id).lost);
});
test("Sorin Markov: −7 controls a player's next turn", () => {
  const x = start(['Sorin Markov']);
  const u = x.on(x.a, 'Sorin Markov'); x.o(u).counters.loyalty = 7;
  use(x, x.a, u, /control target player/, { targets: [x.b.id] });
  nextTurn(x);
  assert.equal(x.g.turn.active, x.b.id);
  assert.equal(x.g.driver.by, x.a.id);
  assert.ok(!x.g.extraTurns?.length); // no extra turn for them afterwards, unlike Emrakul
});
test('Edward Kenway: a stolen card with freerunning costs its usual cost unless an Assassin or commander hit', () => {
  const x = start(['Edward Kenway', 'Chain Assassination']);
  x.on(x.a, 'Edward Kenway');
  const v = x.on(x.a, 'Skiff'), k = x.on(x.a, 'Killer');
  top(x, x.b, 'Chain Assassination');
  ready(x, v, k);
  use(x, x.a, v, /Crew/i, { tapped: [k], crew: [k], tap: [k] });
  swing(x, v);
  const [c] = exiled(x, 'Chain Assassination'), f = castableFor(x.g, x.a.id)[c][0];
  assert.equal(f.alts[0].ok, false); // a Vehicle hit, not an Assassin
  assert.ok(f.normal && f.ok);
});
