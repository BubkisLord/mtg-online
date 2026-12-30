// M3 scripting: every scripted card in the three baseline decks, cast and checked, plus the rules
// they lean on: targets (chosen, checked again on resolve, hexproof and shroud), triggers (enters,
// dies, attacks, casts) with choices, state-based actions (lethal damage, indestructible, the legend
// rule), layers (counters, pumps, anthems from equipment), alternative and additional costs
// (flashback, evoke, spectacle, sacrifice), activated abilities, and keywords from the registry.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game, GameError } from '../server/game/engine.js';
import { fixtureDb, deckOf } from './helpers.js';
import { ptOf, keywordsOf } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { SCRIPTS } from '../server/cards/scripts.js';
import { KEYWORDS } from '../server/cards/keywords.js';
import { EFFECT_KINDS, castTargetsFor } from '../server/game/effects.js';
import { parseDeckText } from '../server/decks/text.js';

const db = fixtureDb();
const ref = (name) => db.named(name).id;
const BASELINES = fs.readdirSync('decks/baseline').filter((f) => ['red-aggro.txt', 'wu-control.txt', 'bg-midrange.txt'].includes(f)).map((f) => parseDeckText(fs.readFileSync(`decks/baseline/${f}`, 'utf8')));
const SPELLS = [...new Set(BASELINES.flatMap((d) => d.main.map((c) => c.name)))].filter((n) => !/^(Plains|Island|Swamp|Mountain|Forest)$/.test(n));
const EXTRA = ['Bonesplitter', 'Safehold Elite', 'Young Wolf', 'Gladecover Scout', 'Darksteel Myr', 'Severed Legion', 'Bladetusk Boar', 'Waterfall Aerialist', 'Pincher Beetles', 'Grizzly Bears', 'Knight of the White Orchid'];
const DECK = Object.fromEntries([...SPELLS, ...EXTRA.filter((n) => db.named(n))].map((n) => [n, 4]).concat([['Plains', 10], ['Island', 10], ['Swamp', 10], ['Mountain', 10], ['Forest', 10]]));

function playing(n = 2) {
  const g = new Game('TEST', { db });
  if (n > 2) g.setOption('mode', 'ffa');
  const byPid = {};
  for (let i = 0; i < n; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    const d = deckOf(db, `deck-${i}`, DECK);
    g.chooseDeck(p.id, d); g.setReady(p.id, true);
    byPid[p.id] = d;
  }
  g.start(byPid);
  for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
  return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
}
const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
const obj = (g, uid) => g.objects.get(uid);
const names = (g, uids) => uids.map((u) => g.cardNameByRef(obj(g, u).card));
const throwsGame = (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message)));
function toHand(g, pid, name) {
  const lib = zone(g, pid, 'library');
  const uid = lib.find((u) => obj(g, u).card === ref(name));
  // every copy already drawn (some shuffles deal them all into the opening hand): use one of those
  const drawn = !uid && zone(g, pid, 'hand').find((u) => obj(g, u).card === ref(name));
  if (drawn) return drawn;
  assert.ok(uid, `${name} is in the library`);
  g.act(pid, { type: 'peek', n: lib.length });
  g.act(pid, { type: 'peekDone', hand: [uid] });
  return zone(g, pid, 'hand').at(-1);
}
// Onto the battlefield without casting (setting up a board), ready to attack and tap.
function put(g, pid, name) {
  g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true });
  const uid = g.zones.battlefield.findLast((u) => obj(g, u).card === ref(name));
  obj(g, uid).summoningSick = false;
  return uid;
}
const lands = (g, pid, ...ns) => ns.map((n) => put(g, pid, n));
const cast = (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: extra.uid || toHand(g, pid, name), ...extra }); return g.zones.stack.at(-1); };
// Let every window run out (nobody responds) until the stack is empty or someone must choose.
function resolveAll(g) {
  for (let i = 0; i < 50 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt);
}
const choiceOf = (g, pid) => g.choices.find((c) => c.pid === pid);
const choose = (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values });
const life = (g, p) => g.playerById(p.id).life;
const onField = (g, name) => g.zones.battlefield.filter((u) => obj(g, u).card === ref(name));

// ---------------- the baselines are fully scripted ----------------
test('every card in the three baseline decks runs on the engine alone (status full)', () => {
  for (const name of SPELLS) assert.equal(scriptStatus(db.named(name)), 'full', name);
  // every script uses only effects and keywords the engine knows
  for (const [name, s] of Object.entries(SCRIPTS)) {
    const parts = [...(s.spell || []), ...(s.triggers || []), ...(s.activated || [])];
    for (const p of parts) for (const e of p.do || []) assert.ok(EFFECT_KINDS.includes(Object.keys(e).find((k) => k !== 'to')), `${name}: ${JSON.stringify(e)}`);
  }
  assert.equal(scriptStatus(db.named('Lim-Dûl\'s Vault')), 'manual');
  assert.equal(scriptStatus(db.named('Grizzly Bears')), 'full', 'a vanilla creature');
  assert.equal(scriptStatus(db.named('Waterfall Aerialist')), 'full', 'flying and ward: keywords only');
});

// ---------------- targets ----------------
test('Lightning Bolt: asks for a target when there is a choice, kills a creature, hits a player', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears');
  throwsGame(() => cast(g, a.id, 'Lightning Bolt'), /Choose a target/);
  const castable = g.stateFor(a.id).mana.castable;
  const boltUid = zone(g, a.id, 'hand').find((u) => obj(g, u).card === ref('Lightning Bolt'));
  assert.deepEqual(castable[boltUid][0].targets.legal.slice(0, 2), [b.id, a.id], 'opponents first');
  assert.ok(castable[boltUid][0].targets.legal.includes(bears));
  cast(g, a.id, 'Lightning Bolt', { uid: boltUid, targets: [bears] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Grizzly Bears'), [], 'lethal damage: it dies at once');
  assert.ok(g.events.some((e) => e.type === 'dies' && /Grizzly Bears dies/.test(e.text)));
  cast(g, a.id, 'Shock', { targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), 18);
  cast(g, a.id, 'Searing Spear', { targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), 15);
});

test('a target that is gone by resolution: the spell does nothing (fizzles)', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Lightning Bolt', { targets: [bears] });
  g.act(b.id, { type: 'move', uid: bears, to: 'hand' }); // gone another way
  resolveAll(g);
  assert.ok(g.events.some((e) => e.type === 'resolve' && /no legal target left/.test(e.text)));
  assert.equal(life(g, b), 20);
});

test('hexproof stops opponents targeting it (not its controller); shroud stops everyone', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  lands(g, b.id, 'Mountain');
  const scout = put(g, b.id, 'Gladecover Scout');
  const beetles = put(g, b.id, 'Pincher Beetles');
  throwsGame(() => cast(g, a.id, 'Lightning Bolt', { targets: [scout] }), /can't target/);
  throwsGame(() => cast(g, a.id, 'Lightning Bolt', { targets: [beetles] }), /can't target/);
  const shock = obj(g, toHand(g, b.id, 'Shock'));
  const legal = castTargetsFor(g, shock, 0, b.id).legal;
  assert.ok(legal.includes(scout) && !legal.includes(beetles), 'its own controller may target hexproof, not shroud');
});

test('Lava Spike targets players only; Doom Blade only nonblack creatures', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Swamp', 'Swamp');
  const rats = put(g, b.id, 'Typhoid Rats');
  const elves = put(g, b.id, 'Llanowar Elves');
  throwsGame(() => cast(g, a.id, 'Lava Spike', { targets: [elves] }), /can't target/);
  cast(g, a.id, 'Lava Spike', { targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), 17);
  throwsGame(() => cast(g, a.id, 'Doom Blade', { targets: [rats] }), /can't target/);
  cast(g, a.id, 'Doom Blade', { targets: [elves] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Llanowar Elves'), []);
  assert.deepEqual(names(g, zone(g, b.id, 'graveyard')), ['Llanowar Elves']);
});

test('Swords to Plowshares exiles a creature and its controller gains life equal to its power', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains');
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Swords to Plowshares', { targets: [angel] });
  resolveAll(g);
  assert.equal(life(g, b), 24);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === ref('Serra Angel')));
});

test('Wrath of God destroys every creature but not indestructible ones; Supreme Verdict cannot be countered', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Island', 'Island', 'Island');
  lands(g, b.id, 'Island', 'Island');
  put(g, a.id, 'Serra Angel'); put(g, b.id, 'Grizzly Bears'); put(g, b.id, 'Darksteel Myr');
  cast(g, a.id, 'Wrath of God');
  resolveAll(g);
  assert.deepEqual(names(g, g.zones.battlefield.filter((u) => /Creature/.test(db.get(obj(g, u).card).type))), ['Darksteel Myr']);
  put(g, b.id, 'Grizzly Bears');
  const verdict = cast(g, a.id, 'Supreme Verdict');
  cast(g, b.id, 'Counterspell', { targets: [verdict] });
  resolveAll(g);
  assert.ok(g.events.some((e) => /Supreme Verdict can't be countered/.test(e.text)));
  assert.deepEqual(onField(g, 'Grizzly Bears'), []);
});

// ---------------- card draw, scry, flashback ----------------
test('Opt: scry 1 first (the spell waits for the choice), then draw', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Island');
  const hand = zone(g, a.id, 'hand').length;
  const opt = cast(g, a.id, 'Opt');
  resolveAll(g);
  const top = zone(g, a.id, 'library')[0];
  assert.equal(g.playerById(a.id).peek.reason, 'scry');
  assert.deepEqual(g.zones.stack, [opt], 'Opt waits on the stack');
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), /stack/);
  g.act(a.id, { type: 'peekDone', bottom: [top] });
  assert.equal(zone(g, a.id, 'library').at(-1), top);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1, 'fetched, cast, one card drawn');
  assert.ok(!zone(g, a.id, 'hand').includes(top));
  assert.deepEqual(names(g, zone(g, a.id, 'graveyard')), ['Opt']);
});

test('Divination draws two; Think Twice draws one, then flashback from the graveyard exiles it', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island');
  put(g, b.id, 'Ash Zealot');
  let n = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Divination');
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 2); // fetched, cast, two drawn
  n = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Think Twice');
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 1); n += 1;
  const inYard = zone(g, a.id, 'graveyard').find((u) => obj(g, u).card === ref('Think Twice'));
  const st = g.stateFor(a.id).mana.castable[inYard];
  assert.equal(st[0].from, 'graveyard');
  assert.deepEqual(st[0].alts.map((x) => [x.alt, x.cost]), [['flashback', '{2}{U}']]);
  g.act(a.id, { type: 'cast', uid: inYard });
  assert.match(g.events.findLast((e) => e.type === 'cast').text, /\(flashback\)/);
  resolveAll(g); // Ash Zealot triggers first: 3 damage to the caster
  assert.equal(life(g, a), 17, 'Ash Zealot punished the graveyard cast');
  assert.equal(zone(g, a.id, 'hand').length, n + 1);
  assert.ok(g.zones.exile.some((u) => obj(g, u).card === ref('Think Twice')), 'flashback: exiled after');
});

test('Village Rites needs a creature to sacrifice; Pelakka Wurm gains 7 on entering and draws when it dies', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp');
  throwsGame(() => cast(g, a.id, 'Village Rites'), /sacrifice/);
  put(g, a.id, 'Pelakka Wurm');
  resolveAll(g);
  assert.equal(life(g, a), 27);
  const wurm = onField(g, 'Pelakka Wurm')[0];
  const n = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Village Rites', { sacrifice: wurm });
  resolveAll(g);
  // +1 fetched, -1 cast, +1 (Wurm dies), +2 (Rites)
  assert.equal(zone(g, a.id, 'hand').length, n + 3);
});

// ---------------- counters and morbid ----------------
test('Hunger of the Howlpack: one +1/+1 counter, or three if a creature died this turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Mountain');
  const bears = put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Hunger of the Howlpack', { targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  assert.deepEqual(ptOf(g, obj(g, bears)), { power: 3, toughness: 3 });
  const elves = put(g, b.id, 'Llanowar Elves');
  cast(g, a.id, 'Lightning Bolt', { targets: [elves] });
  resolveAll(g);
  cast(g, a.id, 'Hunger of the Howlpack', { targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 4);
});

// ---------------- enters and dies triggers, choices ----------------
test('Elvish Visionary draws on entering; Mulldrifter draws two, and evoked it is sacrificed too', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Island', 'Island', 'Island', 'Island', 'Island');
  let n = zone(g, a.id, 'hand').length;
  cast(g, a.id, 'Elvish Visionary');
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 1, '+1 fetched, -1 cast, +1 drawn');
  n = zone(g, a.id, 'hand').length;
  const md = toHand(g, a.id, 'Mulldrifter');
  const st = g.stateFor(a.id).mana.castable[md][0];
  assert.deepEqual(st.alts.map((x) => x.alt), ['evoke']);
  g.act(a.id, { type: 'cast', uid: md, alt: 'evoke' });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 2, '+1 fetched, -1 cast, +2 drawn');
  assert.deepEqual(onField(g, 'Mulldrifter'), [], 'evoked: sacrificed');
  assert.ok(zone(g, a.id, 'graveyard').some((u) => obj(g, u).card === ref('Mulldrifter')));
});

test('Ravenous Chupacabra: one opposing creature is picked by itself; with two, its controller chooses', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  const bears = put(g, b.id, 'Grizzly Bears');
  cast(g, a.id, 'Ravenous Chupacabra');
  resolveAll(g);
  assert.deepEqual(onField(g, 'Grizzly Bears'), []);
  assert.equal(obj(g, bears), undefined);
  const elves = put(g, b.id, 'Llanowar Elves');
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Ravenous Chupacabra');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.deepEqual(c.options.map((o) => o.value).sort(), [elves, angel].sort());
  assert.equal(c.min, 1);
  throwsGame(() => g.act(a.id, { type: 'nextStep' }), /Choose first/);
  throwsGame(() => g.act(b.id, { type: 'pass' }), new RegExp(`Waiting for ${a.name} to choose`));
  assert.ok(!g.stateFor(b.id).choice?.options, 'the other player sees only that a choice is being made');
  choose(g, a.id, [angel]);
  resolveAll(g);
  assert.deepEqual(onField(g, 'Serra Angel'), []);
  assert.equal(onField(g, 'Llanowar Elves').length, 1);
});

test('Gravedigger may return a creature card from your graveyard; with none, nothing happens', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  cast(g, a.id, 'Gravedigger');
  resolveAll(g);
  assert.equal(choiceOf(g, a.id), undefined);
  const bears = toHand(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' });
  cast(g, a.id, 'Gravedigger');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.equal(c.min, 0, 'you may');
  choose(g, a.id, [c.options[0].value]);
  resolveAll(g);
  assert.ok(zone(g, a.id, 'hand').some((u) => obj(g, u).card === ref('Grizzly Bears')));
});

test('Restoration Angel has flash and may blink a non-Angel creature you control (it enters again)', () => {
  const { g, a, b } = playing();
  lands(g, b.id, 'Plains', 'Plains', 'Plains', 'Plains');
  const vis = put(g, b.id, 'Elvish Visionary');
  resolveAll(g);
  const n = zone(g, b.id, 'hand').length;
  cast(g, b.id, 'Restoration Angel'); // on P0's turn: flash
  resolveAll(g);
  const c = choiceOf(g, b.id);
  assert.deepEqual(c.options.map((o) => o.value), [vis], 'not an Angel, not an opponent\'s');
  choose(g, b.id, [vis]);
  resolveAll(g);
  assert.equal(obj(g, vis), undefined, 'a new object');
  assert.equal(onField(g, 'Elvish Visionary').length, 1);
  assert.equal(zone(g, b.id, 'hand').length, n + 1, '+1 fetched, -1 cast, +1 Visionary draws again');
});

test('Rishkar puts counters on up to two creatures, and creatures with counters tap for {G}', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  const bears = put(g, a.id, 'Grizzly Bears');
  cast(g, a.id, 'Rishkar, Peema Renegade');
  resolveAll(g);
  const rishkar = onField(g, 'Rishkar, Peema Renegade')[0];
  const c = choiceOf(g, a.id);
  assert.equal(c.max, 2);
  choose(g, a.id, [bears, rishkar]);
  resolveAll(g);
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
  assert.equal(obj(g, rishkar).counters['+1/+1'], 1);
  assert.ok(g.stateFor(a.id).mana.sources[bears], 'the bears tap for mana now');
  assert.ok(!g.stateFor(a.id).mana.sources[rishkar], 'Rishkar is summoning sick');
});

test('the legend rule: a second Rishkar makes its controller keep one', () => {
  const { g, a } = playing();
  const first = put(g, a.id, 'Rishkar, Peema Renegade');
  resolveAll(g); if (choiceOf(g, a.id)) choose(g, a.id, []);
  put(g, a.id, 'Rishkar, Peema Renegade');
  resolveAll(g);
  const c = g.choices.find((x) => x.kind === 'legend');
  assert.ok(c, 'the legend rule asks');
  choose(g, a.id, [first]);
  resolveAll(g); if (choiceOf(g, a.id)) choose(g, a.id, []);
  assert.deepEqual(onField(g, 'Rishkar, Peema Renegade'), [first]);
});

test('Sakura-Tribe Elder: sacrifice it to search for a basic land, put onto the battlefield tapped', () => {
  const { g, a } = playing();
  const elder = put(g, a.id, 'Sakura-Tribe Elder');
  const abil = g.stateFor(a.id).mana.abilities[elder];
  assert.equal(abil.length, 1);
  assert.equal(abil[0].ok, true);
  g.act(a.id, { type: 'activate', uid: elder, index: 0 });
  assert.deepEqual(onField(g, 'Sakura-Tribe Elder'), [], 'sacrificed as the cost');
  resolveAll(g);
  const c = choiceOf(g, a.id);
  assert.ok(c.options.length >= 5 && c.options.every((o) => /Plains|Island|Swamp|Mountain|Forest/.test(o.label)), 'one option per basic land name');
  assert.ok(!g.stateFor(g.players[1].id).choice?.options, 'the library stays hidden from the others');
  const mine = g.stateFor(a.id);
  assert.ok(mine.choice.options.every((o) => o.card && mine.cards[o.card]), 'the chooser gets each offered card, to show it');
  const forest = c.options.find((o) => o.label === 'Forest').value;
  choose(g, a.id, [forest]);
  resolveAll(g);
  const f = onField(g, 'Forest').at(-1);
  assert.equal(obj(g, f).tapped, true);
});

test('Glacial Fortress enters tapped unless you control a Plains or an Island', () => {
  const { g, a } = playing();
  const gf = put(g, a.id, 'Glacial Fortress');
  assert.equal(obj(g, gf).tapped, true);
  put(g, a.id, 'Island');
  const gf2 = put(g, a.id, 'Glacial Fortress');
  assert.equal(obj(g, gf2).tapped, false);
});

// ---------------- attacks and casts ----------------
const toAttackers = (g, p) => g.act(p.id, { type: 'nextStep', to: 'attackers' });

test('Goblin Guide reveals the defender\'s top card (a land goes to their hand); Hellrider pings per attacker', () => {
  const { g, a, b } = playing();
  for (const p of g.players) g.act(p.id, { type: 'stops', skip: false }); // play waits at each prompt
  const guide = put(g, a.id, 'Goblin Guide');
  const hell = put(g, a.id, 'Hellrider');
  // the defender's top card: a land
  const lib = zone(g, b.id, 'library');
  const land = lib.find((u) => obj(g, u).card === ref('Forest'));
  lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  const hand = zone(g, b.id, 'hand').length;
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: guide, target: b.id });
  g.act(a.id, { type: 'attack', uid: hell, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  assert.equal(g.zones.stack.length, 3, 'Guide\'s trigger and two Hellrider triggers');
  resolveAll(g);
  assert.equal(life(g, b), 18);
  assert.equal(zone(g, b.id, 'hand').length, hand + 1);
});

test('Fervent Champion pumps another attacking Knight; prowess grows Monastery Swiftspear', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain');
  const champ = put(g, a.id, 'Fervent Champion');
  const knight = db.named('Knight of the White Orchid') ? put(g, a.id, 'Knight of the White Orchid') : null;
  const spear = put(g, a.id, 'Monastery Swiftspear');
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: champ, target: b.id });
  if (knight) g.act(a.id, { type: 'attack', uid: knight, target: b.id });
  g.act(a.id, { type: 'attack', uid: spear, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  if (knight) assert.equal(ptOf(g, obj(g, knight)).power, 3);
  if (g.turn.step === 'blockers' && !g.combat.blocksDone.includes(b.id)) g.act(b.id, { type: 'declareBlockers' }); // the attacker casts once blocks are in (rule 509.1)
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] });
  assert.equal(g.zones.stack.length, 2, 'prowess triggered');
  resolveAll(g);
  assert.deepEqual(ptOf(g, obj(g, spear)), { power: 2, toughness: 3 });
});

test('Brineborn Cutthroat gets a counter when you cast a spell on an opponent\'s turn', () => {
  const { g, a, b } = playing();
  const islands = lands(g, b.id, 'Island', 'Island');
  lands(g, b.id, 'Mountain');
  const bolt = toHand(g, b.id, 'Lightning Bolt');
  const cut = cast(g, b.id, 'Brineborn Cutthroat', { pay: islands }); // flash, on P0's turn
  resolveAll(g);
  const c = onField(g, 'Brineborn Cutthroat')[0];
  assert.ok(c && cut);
  cast(g, b.id, 'Lightning Bolt', { uid: bolt, targets: [a.id] });
  resolveAll(g);
  assert.equal(obj(g, c).counters['+1/+1'], 1);
});

test('Skewer the Critics: spectacle for {R} only once an opponent lost life this turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain');
  const sk = toHand(g, a.id, 'Skewer the Critics');
  throwsGame(() => g.act(a.id, { type: 'cast', uid: sk, alt: 'spectacle', targets: [b.id] }), /opponent lost life/);
  assert.equal(g.stateFor(a.id).mana.castable[sk][0].alts[0].met, false);
  cast(g, a.id, 'Lightning Bolt', { targets: [b.id] });
  resolveAll(g);
  assert.equal(g.stateFor(a.id).mana.castable[sk][0].alts[0].met, true);
  assert.equal(g.stateFor(a.id).mana.castable[sk][0].alts[0].ok, true);
  g.act(a.id, { type: 'cast', uid: sk, alt: 'spectacle', targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), 14);
});

// ---------------- keywords ----------------
test('the keyword registry: every keyword has a glossary entry', async () => {
  const { findTerm } = await import('../public/glossary-data.js');
  for (const [k, def] of Object.entries(KEYWORDS)) assert.ok(findTerm(def.glossary), k);
  assert.ok(Object.keys(KEYWORDS).length >= 28, 'about 30 keywords');
});

test('undying and persist bring a creature back once; indestructible survives lethal damage', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const wolf = put(g, b.id, 'Young Wolf');
  cast(g, a.id, 'Shock', { targets: [wolf] });
  resolveAll(g);
  const back = onField(g, 'Young Wolf')[0];
  assert.ok(back, 'undying');
  assert.equal(obj(g, back).counters['+1/+1'], 1);
  cast(g, a.id, 'Lightning Bolt', { targets: [back] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Young Wolf'), [], 'it had a +1/+1 counter: gone for good');
  const elite = put(g, b.id, 'Safehold Elite');
  cast(g, a.id, 'Shock', { targets: [elite] });
  resolveAll(g);
  const again = onField(g, 'Safehold Elite')[0];
  assert.deepEqual(ptOf(g, obj(g, again)), { power: 1, toughness: 1 }, 'persist: back with a -1/-1 counter');
  const myr = put(g, b.id, 'Darksteel Myr');
  cast(g, a.id, 'Searing Spear', { targets: [myr] });
  resolveAll(g);
  assert.equal(onField(g, 'Darksteel Myr').length, 1);
});

test('ward: a spell targeting it is countered unless its caster pays (paid by itself when they can)', () => {
  const { g, a, b } = playing();
  const aer = put(g, b.id, 'Waterfall Aerialist');
  lands(g, a.id, 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [aer] });
  resolveAll(g);
  assert.ok(g.events.some((e) => e.type === 'countered' && /Lightning Bolt was countered/.test(e.text)));
  assert.equal(onField(g, 'Waterfall Aerialist').length, 1);
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Lightning Bolt', { targets: [aer] });
  resolveAll(g);
  assert.ok(g.events.some((e) => /paid \{2\} for ward/.test(e.text)));
  assert.deepEqual(onField(g, 'Waterfall Aerialist'), []);
});

test('equip: attach at sorcery speed; the equipment\'s bonus applies to the equipped creature', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain');
  const bs = put(g, a.id, 'Bonesplitter');
  const bears = put(g, a.id, 'Grizzly Bears');
  const ab = g.stateFor(a.id).mana.abilities[bs];
  assert.equal(ab[0].text, 'Equip {1}');
  assert.deepEqual(ab[0].targets, [bears]);
  g.act(a.id, { type: 'activate', uid: bs, index: 0, targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bs).attachedTo, bears);
  assert.deepEqual(ptOf(g, obj(g, bears)), { power: 4, toughness: 2 });
});

test('fear and intimidate limit blockers', () => {
  const { g, a, b } = playing();
  const legion = put(g, a.id, 'Severed Legion');
  const boar = put(g, a.id, 'Bladetusk Boar');
  const bears = put(g, b.id, 'Grizzly Bears');
  const myr = put(g, b.id, 'Darksteel Myr');
  toAttackers(g, a);
  g.act(a.id, { type: 'attack', uid: legion, target: b.id });
  g.act(a.id, { type: 'attack', uid: boar, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  throwsGame(() => g.act(b.id, { type: 'block', uid: bears, attacker: legion }), /fear/);
  throwsGame(() => g.act(b.id, { type: 'block', uid: bears, attacker: boar }), /intimidate/);
  g.act(b.id, { type: 'block', uid: myr, attacker: legion }); // an artifact creature may
  assert.ok(keywordsOf(g, obj(g, legion)).has('fear'));
});
