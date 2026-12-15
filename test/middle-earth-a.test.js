// Middle-earth, round A: the Food and Fellowship deck (server/cards/scripts-me.js and the drafter's new
// templates). Food, Halflings and life gain: "Whenever you gain life", "Whenever you create a token",
// "Whenever you sacrifice a Food", devour, affinity for Foods, "the player to your right gains control".
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const EXTRA = [
  ["Field-Tested Frying Pan","{2}{W}","Artifact — Equipment","When this Equipment enters, create a Food token, then create a 1/1 white Halfling creature token and attach this Equipment to it.\nEquipped creature has \"Whenever you gain life, this creature gets +X/+X until end of turn, where X is the amount of life you gained.\"\nEquip {2}",null,["Food","Equip"]],
  ["Gollum, Obsessed Stalker","{1}{B}","Legendary Creature — Halfling Horror","Skulk (This creature can't be blocked by creatures with greater power.)\nAt the beginning of your end step, each opponent dealt combat damage this game by a creature named Gollum, Obsessed Stalker loses life equal to the amount of life you gained this turn.","1/1",["Skulk"]],
  ["Assemble the Entmoot","{3}{G}","Enchantment","Creatures you control have reach.\nSacrifice this enchantment: Create three tapped X/X green Treefolk creature tokens, where X is the amount of life you gained this turn. Put a reach counter on each of them.",null,[]],
  ["Feasting Hobbit","{1}{G}","Creature — Halfling Citizen","Devour Food 3 (As this creature enters, you may sacrifice any number of Foods. It enters with three times that many +1/+1 counters on it.)\nCreatures with power less than this creature's power can't block it.","2/2",["Devour"]],
  ["Motivated Pony","{4}{G}","Creature — Horse","Trample, haste\nWhenever this creature attacks, attacking creatures get +1/+1 until end of turn. If a Food entered the battlefield under your control this turn, untap those creatures and they get an additional +2/+2 until end of turn.","3/3",["Haste","Trample"]],
  ["Prize Pig","{1}{G}","Creature — Boar","Whenever you gain life, put that many ribbon counters on this creature. Then if there are three or more ribbon counters on this creature, remove those counters and untap it.\n{T}: Add one mana of any color.","0/3",[]],
  ["Banquet Guests","{X}{G}{W}","Creature — Halfling Citizen","Affinity for Foods (This spell costs {1} less to cast for each Food you control.)\nTrample\nThis creature enters with twice X +1/+1 counters on it.\n{2}, Sacrifice a Food: This creature gains indestructible until end of turn.","0/0",["Affinity","Trample"]],
  ["Bilbo, Birthday Celebrant","{W}{B}{G}","Legendary Creature — Halfling Rogue","If you would gain life, you gain that much life plus 1 instead.\n{2}{W}{B}{G}, {T}, Exile Bilbo: Search your library for any number of creature cards, put them onto the battlefield, then shuffle. Activate only if you have 111 or more life.","2/3",[]],
  ["Farmer Cotton","{X}{G}{W}","Legendary Creature — Halfling Peasant","When this creature enters, create X 1/1 white Halfling creature tokens and X Food tokens. (They're artifacts with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")","1/1",["Food"]],
  ["Hithlain Rope","{2}","Artifact","This artifact can't be sacrificed.\n{1}, {T}: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. The player to your right gains control of this artifact.\n{2}, {T}: Draw a card. The player to your right gains control of this artifact.",null,[]],
  ["Fell the Mighty","{4}{W}","Sorcery","Destroy all creatures with power greater than target creature's power.",null,[]],
  ["Fumigate","{3}{W}{W}","Sorcery","Destroy all creatures. You gain 1 life for each creature destroyed this way.",null,[]],
  ["Tireless Provisioner","{2}{G}","Creature — Elf Scout","Landfall — Whenever a land you control enters, create a Food token or a Treasure token. (Food is an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\" Treasure is an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","3/2",["Treasure","Food","Landfall"]],
  ["Butterbur, Bree Innkeeper","{2}{G}{W}","Legendary Creature — Human Peasant","At the beginning of your end step, if you don't control a Food, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")","3/3",["Food"]],
  ["Crypt Incursion","{2}{B}","Instant","Exile all creature cards from target player's graveyard. You gain 3 life for each card exiled this way.",null,[]],
  ["Great Oak Guardian","{5}{G}","Creature — Treefolk","Flash (You may cast this spell any time you could cast an instant.)\nReach\nWhen this creature enters, creatures target player controls get +2/+2 until end of turn. Untap them.","4/5",["Reach","Flash"]],
  ["Landroval, Horizon Witness","{4}{W}","Legendary Creature — Bird Noble","Flying\nWhenever two or more creatures you control attack a player, target attacking creature without flying gains flying until end of turn.","3/4",["Flying"]],
  ["Shire Shirriff","{1}{W}","Creature — Halfling Soldier","Vigilance\nWhen this creature enters, you may sacrifice a token. When you do, exile target creature an opponent controls until this creature leaves the battlefield.","2/2",["Vigilance"]],
  ["Pristine Talisman","{3}","Artifact","{T}: Add {C}. You gain 1 life.",null,[]],
  ["Rosie Cotton of South Lane","{2}{W}","Legendary Creature — Halfling Peasant","When Rosie Cotton enters, create a Food token. (It's an artifact with \"{2}, {T}, Sacrifice this token: You gain 3 life.\")\nWhenever you create a token, put a +1/+1 counter on target creature you control other than Rosie Cotton.","1/1",["Food"]],
  ["Well of Lost Dreams","{4}","Artifact","Whenever you gain life, you may pay {X}, where X is less than or equal to the amount of life you gained. If you do, draw X cards.",null,[]],
  ["Rapacious Guest","{2}{B}","Creature — Halfling Citizen","Menace\nWhenever one or more creatures you control deal combat damage to a player, create a Food token.\nWhenever you sacrifice a Food, put a +1/+1 counter on this creature.\nWhen this creature leaves the battlefield, target opponent loses life equal to its power.","2/2",["Food","Menace"]],
  ["Troll of Khazad-dûm","{5}{B}","Creature — Troll","This creature can't be blocked except by three or more creatures.\nSwampcycling {1} ({1}, Discard this card: Search your library for a Swamp card, reveal it, put it into your hand, then shuffle.)","6/5",["Landcycling","Typecycling","Cycling","Swampcycling"]],
  ['Halfling Test', '{W}', 'Creature — Halfling', '', '1/1'],
  ['Big Test', '{4}{G}', 'Creature — Beast', '', '5/5'],
  ['One Test', '{1}', 'Artifact', ''],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 10], ['Plains', 10], ['Swamp', 10]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, life, tokens, onField } = T;
const ch = (g, u) => characteristics(g, obj(g, u));
const pow = (g, u) => ch(g, u).power;
// answer the player's open choice with these values (or the option labelled so)
const answer = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const answerLabel = (g, pid, re) => answer(g, pid, [choiceOf(g, pid).options.find((o) => re.test(o.label)).value]);
const gain = (g, p, n) => { g.act(p.id, { type: 'life', pid: p.id, delta: n }); resolveAll(g); }; // a life gain the triggers see
const foodsOf = (g, pid) => tokens(g, 'Food').filter((o) => o.controller === pid);
const attackWith = (g, p, uids, target) => {
  g.act(p.id, { type: 'nextStep', to: 'attackers' });
  for (const u of uids) g.act(p.id, { type: 'attack', uid: u, target: target.id });
  g.act(p.id, { type: 'declareAttackers' });
};

test('the Food and Fellowship cards are scripted', () => {
  for (const [name] of EXTRA.filter(([n]) => !/Test$/.test(n))) assert.equal(scriptStatus(db.named(name)), name === 'Bilbo, Birthday Celebrant' ? 'partial' : 'full', name);
});

test('Fumigate gains 1 life per creature destroyed; Fell the Mighty spares the small', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Grizzly Bears'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Big Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  const l = life(g, a);
  cast(g, a.id, 'Fumigate');
  resolveAll(g);
  assert.equal(onField(g, 'Grizzly Bears').length + onField(g, 'Big Test').length, 0);
  assert.equal(life(g, a), l + 3);

  const bears = put(g, a.id, 'Grizzly Bears');
  const big = put(g, b.id, 'Big Test');
  const small = put(g, b.id, 'Halfling Test');
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Fell the Mighty', { targets: [bears] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(big));
  assert.ok(g.zones.battlefield.includes(bears) && g.zones.battlefield.includes(small));
});

test("Crypt Incursion: exile the creature cards from a graveyard, 3 life each", () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(b.id, { type: 'move', uid: bears, to: 'graveyard' });
  const forest = put(g, b.id, 'Forest');
  g.act(b.id, { type: 'move', uid: forest, to: 'graveyard' });
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const l = life(g, a);
  cast(g, a.id, 'Crypt Incursion', { targets: [b.id] });
  resolveAll(g);
  assert.equal(zone(g, b.id, 'graveyard').length, 1, 'the land stays');
  assert.equal(life(g, a), l + 3);
});

test('Pristine Talisman gains a life for its mana; Bilbo adds one more', () => {
  const { g, a } = playing();
  put(g, a.id, 'Pristine Talisman');
  const l = life(g, a);
  cast(g, a.id, 'One Test');
  assert.equal(life(g, a), l + 1);
  resolveAll(g);
  put(g, a.id, 'Bilbo, Birthday Celebrant');
  g.act(a.id, { type: 'untapAll' });
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  cast(g, a.id, 'One Test');
  assert.equal(life(g, a), l + 3);
});

test('Prize Pig: ribbon counters for life gained; at three it untaps', () => {
  const { g, a } = playing();
  const pig = put(g, a.id, 'Prize Pig');
  obj(g, pig).tapped = true;
  gain(g, a, 2);
  assert.equal(obj(g, pig).counters.ribbon, 2);
  assert.ok(obj(g, pig).tapped);
  gain(g, a, 1);
  assert.ok(!obj(g, pig).counters.ribbon);
  assert.ok(!obj(g, pig).tapped);
});

test('Farmer Cotton makes X Halflings and X Foods; Banquet Guests enter with twice X counters', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Plains', 'Forest', 'Plains');
  cast(g, a.id, 'Farmer Cotton', { x: 2 });
  resolveAll(g);
  assert.equal(tokens(g, 'Halfling').length, 2);
  assert.equal(foodsOf(g, a.id).length, 2);
  // two Foods: Banquet Guests with X=2 costs {2}{G}{W} - 2
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  const guests = cast(g, a.id, 'Banquet Guests', { x: 2 });
  assert.ok(guests);
  resolveAll(g);
  const [gu] = onField(g, 'Banquet Guests');
  assert.equal(obj(g, gu).counters['+1/+1'], 4);
});

test('Field-Tested Frying Pan: a Food, a Halfling wearing it, and the Halfling grows when you gain life', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Field-Tested Frying Pan');
  resolveAll(g);
  const [pan] = onField(g, 'Field-Tested Frying Pan');
  const [hal] = tokens(g, 'Halfling');
  assert.equal(foodsOf(g, a.id).length, 1);
  assert.equal(obj(g, pan).attachedTo, hal.uid);
  gain(g, a, 3);
  assert.equal(pow(g, hal.uid), 4);
});

test('Feasting Hobbit devours Foods for three counters each', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Plains', 'Plains', 'Forest', 'Plains');
  cast(g, a.id, 'Farmer Cotton', { x: 2 });
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  resolveAll(g);
  const foods = foodsOf(g, a.id).map((o) => o.uid);
  cast(g, a.id, 'Feasting Hobbit');
  resolveAll(g);
  answer(g, a.id, foods);
  resolveAll(g);
  const [h] = onField(g, 'Feasting Hobbit');
  assert.equal(obj(g, h).counters['+1/+1'], 6);
  assert.equal(foodsOf(g, a.id).length, 0);
});

test('Hithlain Rope: draw, then the player to your right controls it', () => {
  const { g, a, b } = playing();
  const rope = put(g, a.id, 'Hithlain Rope');
  lands(g, a.id, 'Plains', 'Plains');
  const hand = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: rope, index: 1 });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(obj(g, rope).controller, b.id);
});

test("Butterbur makes a Food at your end step only when you have none", () => {
  const { g, a } = playing();
  put(g, a.id, 'Butterbur, Bree Innkeeper');
  for (let i = 0; i < 12 && g.turn.step !== 'end'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); if (g.combat && !g.combat.declared && g.turn.step === 'attackers') g.act(a.id, { type: 'declareAttackers' }); }
  resolveAll(g);
  assert.equal(foodsOf(g, a.id).length, 1);
});

test('Tireless Provisioner: landfall, a Food or a Treasure', () => {
  const { g, a } = playing();
  put(g, a.id, 'Tireless Provisioner');
  const f = T.toHand(g, a.id, 'Forest');
  g.act(a.id, { type: 'move', uid: f, to: 'battlefield' });
  for (let i = 0; i < 5 && !choiceOf(g, a.id); i++) g.tick(g.priority?.endsAt);
  answerLabel(g, a.id, /Treasure/);
  resolveAll(g);
  assert.equal(tokens(g, 'Treasure').length, 1);
});

test('Great Oak Guardian pumps and untaps the creatures of the player it targets', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, bears).tapped = true;
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Great Oak Guardian');
  resolveAll(g);
  if (choiceOf(g, a.id)) answer(g, a.id, [a.id]);
  resolveAll(g);
  assert.equal(pow(g, bears), 4);
  assert.ok(!obj(g, bears).tapped);
});

test('Shire Shirriff sacrifices a token to exile a creature until it leaves', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Forest', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Farmer Cotton', { x: 1 });
  resolveAll(g);
  const target = put(g, b.id, 'Big Test');
  cast(g, a.id, 'Shire Shirriff');
  resolveAll(g);
  if (choiceOf(g, a.id)?.options.some((o) => o.value === target)) answer(g, a.id, [target]);
  resolveAll(g);
  const c = choiceOf(g, a.id);
  answer(g, a.id, [c.options[0].value]);
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(target));
  const [sh] = onField(g, 'Shire Shirriff');
  g.act(a.id, { type: 'move', uid: sh, to: 'graveyard' });
  resolveAll(g);
  assert.ok(onField(g, 'Big Test').length === 1, 'it comes back');
});

test('Motivated Pony: +1/+1 to attackers, and after a Food, untap them and +2/+2 more', () => {
  const { g, a, b } = playing();
  const pony = put(g, a.id, 'Motivated Pony');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Plains', 'Forest');
  cast(g, a.id, 'Farmer Cotton', { x: 1 });
  resolveAll(g);
  attackWith(g, a, [pony, bears], b);
  resolveAll(g);
  assert.equal(pow(g, bears), 5);
  assert.ok(!obj(g, bears).tapped);
});

test('Landroval gives an attacker without flying flying when two attack', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Landroval, Horizon Witness');
  const x = put(g, a.id, 'Grizzly Bears');
  const y = put(g, a.id, 'Big Test');
  attackWith(g, a, [x, y], b);
  for (let i = 0; i < 5 && !choiceOf(g, a.id); i++) g.tick(g.priority?.endsAt);
  if (choiceOf(g, a.id)) answer(g, a.id, [y]);
  resolveAll(g);
  assert.ok(ch(g, y).keywords.has?.('flying') ?? ch(g, y).keywords.includes('flying'));
});

test('Gollum: at your end step, players it hit lose the life you gained this turn', () => {
  const { g, a, b } = playing();
  const gollum = put(g, a.id, 'Gollum, Obsessed Stalker');
  attackWith(g, a, [gollum], b);
  resolveAll(g);
  g.act(b.id, { type: 'declareBlockers' });
  for (let i = 0; i < 12 && g.turn.step !== 'main2'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(a.id, { type: 'nextStep' }); }
  gain(g, a, 4);
  const l = life(g, b);
  g.act(a.id, { type: 'nextStep', to: 'end' });
  resolveAll(g);
  assert.equal(life(g, b), l - 4);
});

test('Assemble the Entmoot: reach for your creatures; sacrifice it for X/X Treefolk', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const ent = put(g, a.id, 'Assemble the Entmoot');
  assert.ok([...ch(g, bears).keywords].includes('reach'));
  gain(g, a, 3);
  g.act(a.id, { type: 'activate', uid: ent, index: 0 });
  resolveAll(g);
  const trees = tokens(g, 'Treefolk');
  assert.equal(trees.length, 3);
  assert.equal(pow(g, trees[0].uid), 3);
  assert.ok(trees.every((t) => t.tapped));
});

test('Rapacious Guest: a counter per Food sacrificed; on leaving, an opponent loses its power', () => {
  const { g, a, b } = playing();
  const guest = put(g, a.id, 'Rapacious Guest');
  lands(g, a.id, 'Forest', 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Farmer Cotton', { x: 1 });
  resolveAll(g);
  for (const u of g.zones.battlefield) if (obj(g, u).card && /Plains|Forest/.test(g.cardName(obj(g, u)))) obj(g, u).tapped = false;
  const [food] = foodsOf(g, a.id);
  g.act(a.id, { type: 'activate', uid: food.uid, index: 0 });
  resolveAll(g);
  assert.equal(obj(g, guest).counters['+1/+1'], 1);
  const l = life(g, b);
  const p = pow(g, guest);
  g.act(a.id, { type: 'move', uid: guest, to: 'graveyard' });
  resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [b.id]); resolveAll(g); }
  assert.equal(life(g, b), l - p);
});

test('Rosie Cotton: a counter on another creature whenever you create a token', () => {
  const { g, a } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Plains', 'Plains', 'Plains');
  cast(g, a.id, 'Rosie Cotton of South Lane');
  resolveAll(g);
  if (choiceOf(g, a.id)) { answer(g, a.id, [bears]); resolveAll(g); }
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
});

test('Well of Lost Dreams: pay up to the life gained to draw that many', () => {
  const { g, a } = playing();
  put(g, a.id, 'Well of Lost Dreams');
  lands(g, a.id, 'Plains', 'Plains');
  const hand = zone(g, a.id, 'hand').length;
  gain(g, a, 3);
  const c = choiceOf(g, a.id);
  assert.ok(c, 'asked how much to pay');
  answer(g, a.id, [c.options.find((o) => /2/.test(o.label)).value]);
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 2);
});
