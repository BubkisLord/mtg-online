// Activated abilities and static effects, forty-second round: one-off cards from the decks. Two targeted sentences in
// one ability where one step counters a spell or has a player gain life or draw ("Counter target spell. … Untap target
// land." — Sokka's Haiku; "~ deals 3 damage to any target. Target player gains 3 life." — Lorehold Command).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ['Haiku Test', '{3}{U}{U}', 'Instant', 'Counter target spell.\nDraw a card, then mill three cards.\nUntap target land.'],
  ['Command Test', '{3}{R}{W}', 'Instant', 'Choose two —\n• Create a 3/2 red and white Spirit creature token.\n• Creatures you control get +1/+0 and gain indestructible and haste until end of turn.\n• Command Test deals 3 damage to any target. Target player gains 3 life.\n• Sacrifice a permanent, then draw two cards.'],
  ['Bolt Test', '{R}', 'Instant', 'Bolt Test deals 3 damage to any target.'],
  ['Bear Test', '{1}{G}', 'Creature — Bear', '', '2/2'],
  ['Harbinger Test', '{U}', 'Creature — Human Wizard', '{T}: Add {U}. Spend this mana only to foretell a card from your hand or cast an instant or sorcery spell.', '1/1'],
  ['Foretell Test', '{3}{U}', 'Instant', 'Draw two cards.\nForetell {1}{U}', null, ['Foretell']],
  ['Elf Test', '{U}', 'Creature — Elf', '', '1/1'],
  ['Attendant Test', '{1}{G}', 'Creature — Ape Druid', '{T}: Add one mana of any color. If that mana is spent to cast a non-Human creature spell, that creature enters with an additional +1/+1 counter on it.', '1/1'],
  ['Human Test', '{1}{G}', 'Creature — Human', '', '2/2'],
  ['Vanquisher Test', '{1}{G}', 'Creature — Elf Warrior', "As an additional cost to cast this spell, reveal an Elf card from your hand or pay {3}.\nDeathtouch", '3/3', ['Deathtouch']],
  ['Ambush Test', '{3}{G}', 'Creature — Elf', 'Forests you control are 1/1 green Elf creatures that are still lands.\n{1}{G}, Sacrifice an Elf: Target creature gets +3/+3 until end of turn.', '2/2'],
  ['Rider Test', '{5}{G}{G}', 'Creature — Elf Lizard', "You may exile two green cards from your hand rather than pay this spell's mana cost.\nRider Test's power and toughness are each equal to 1 plus the number of lands you control.", '*/*'],
];
EXTRA.push(
  ['Ascendant Spirit', '{U}', 'Snow Creature — Spirit', '{S}{S}: This creature becomes a Spirit Warrior with base power and toughness 2/3.\n{S}{S}{S}: If this creature is a Warrior, put a flying counter on it and it becomes a Spirit Warrior Angel with base power and toughness 4/4.\n{S}{S}{S}{S}: If this creature is an Angel, put two +1/+1 counters on it and it gains "Whenever this creature deals combat damage to a player, draw a card."', '1/1'],
  ['Florian, Voldaren Scion', '{1}{B}{R}', 'Legendary Creature — Vampire Noble', 'First strike\nAt the beginning of each of your postcombat main phases, look at the top X cards of your library, where X is the total amount of life your opponents lost this turn. Exile one of those cards and put the rest on the bottom of your library in a random order. You may play the exiled card this turn.', '3/3', ['First strike']],
  ['Snow Island Test', '', 'Basic Snow Land — Island', '({T}: Add {U}.)'],
  ['Dancing Sword', '{2}', 'Artifact — Equipment', "Equipped creature gets +2/+1.\nWhen equipped creature dies, you may have this Equipment become a 2/1 Construct artifact creature with flying and ward {1}. If you do, it isn't an Equipment.\nEquip {1}", null, ['Equip']],
  ['Icebreaker Kraken', '{7}{U}{U}', 'Snow Creature — Kraken', "Affinity for snow lands\nWhen this creature enters, artifacts and creatures target opponent controls don't untap during that player's next untap step.\nReturn three snow lands you control to their owner's hand: Return this creature to its owner's hand.", '8/8', ['Affinity']],
);
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 4]), ['Island', 8], ['Mountain', 8], ['Plains', 4], ['Forest', 10], ['Snow Island Test', 10]]), db);
const { playing, obj, lands, put, cast, zone, toHand } = T;
const named = (g, n) => g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === n);
function settle(g) {
  for (let i = 0; i < 40; i++) {
    const c = g.choices[0];
    if (c) { g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, Math.max(1, c.min || 0)).map((o) => o.value) }); continue; }
    if (g.zones.stack.length) { for (const p of g.players) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    return;
  }
}

test('statuses', () => {
  for (const n of ['Haiku Test', 'Command Test', 'Harbinger Test', 'Attendant Test', 'Vanquisher Test', 'Ambush Test', 'Rider Test', 'Ascendant Spirit', 'Florian, Voldaren Scion', 'Dancing Sword', 'Icebreaker Kraken']) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test("Sokka's Haiku counters the spell, draws, mills three and untaps the land", () => {
  const { g, a, b } = playing(2);
  lands(g, b.id, 'Mountain');
  const bolt = cast(g, b.id, 'Bolt Test', { targets: [a.id] });
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  const isl = named(g, 'Island').filter((u) => obj(g, u).controller === a.id);
  const haiku = toHand(g, a.id, 'Haiku Test');
  const lib = zone(g, a.id, 'library').length, gy = zone(g, a.id, 'graveyard').length;
  cast(g, a.id, 'Haiku Test', { uid: haiku, targets: [bolt, isl[0]] });
  settle(g);
  assert.equal(a.life, 20);
  assert.equal(zone(g, a.id, 'library').length, lib - 4);
  assert.equal(zone(g, a.id, 'graveyard').length, gy + 4); // three milled and the Haiku itself
  assert.equal(obj(g, isl[0]).tapped, false);
});

test('Lorehold Command: 3 damage to one target and 3 life to a player, with a Spirit', () => {
  const { g, a, b } = playing(2);
  const bear = put(g, b.id, 'Bear Test');
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Plains');
  a.life = 15;
  const cmd = toHand(g, a.id, 'Command Test');
  g.act(a.id, { type: 'cast', uid: cmd, modes: [0, 2], targets: [bear, a.id] });
  settle(g);
  assert.ok(zone(g, b.id, 'graveyard').some((u) => g.cardName(obj(g, u)) === 'Bear Test'));
  assert.equal(a.life, 18);
  assert.equal(T.tokens(g, 'Spirit').length, 1);
});

test("Karfell Harbinger's mana pays to foretell or for an instant, not for a creature", () => {
  const { g, a } = playing(2);
  put(g, a.id, 'Harbinger Test');
  lands(g, a.id, 'Island');
  assert.throws(() => cast(g, a.id, 'Elf Test', { pay: g.zones.battlefield.filter((u) => g.cardName(obj(g, u)) === 'Harbinger Test') }));
  const u = toHand(g, a.id, 'Foretell Test');
  g.act(a.id, { type: 'activate', uid: u, index: g.stateFor(a.id).mana.abilities[u].findIndex((x) => /^Foretell/.test(x.text)) });
  assert.ok(g.zones.exile.some((x) => obj(g, x).foretold != null), 'foretold with the Harbinger and an Island');
});

test("Animal Attendant's mana puts a +1/+1 counter on a non-Human creature, not on a Human", () => {
  const { g, a } = playing(2);
  const att = put(g, a.id, 'Attendant Test');
  const [f1, f2] = lands(g, a.id, 'Forest', 'Forest');
  cast(g, a.id, 'Bear Test', { pay: [att, f1] }); settle(g);
  const bear = named(g, 'Bear Test')[0];
  assert.equal(obj(g, bear).counters?.['+1/+1'] || 0, 1);
  obj(g, att).tapped = false;
  cast(g, a.id, 'Human Test', { pay: [att, f2] }); settle(g);
  assert.equal(obj(g, named(g, 'Human Test')[0]).counters?.['+1/+1'] || 0, 0);
});

test("Wren's Run Vanquisher: reveal an Elf, or pay {3} more", () => {
  const { g, a } = playing(2);
  lands(g, a.id, 'Forest', 'Forest');
  const elf = toHand(g, a.id, 'Elf Test');
  cast(g, a.id, 'Vanquisher Test', { reveal: elf }); settle(g);
  assert.equal(named(g, 'Vanquisher Test').length, 1);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  assert.throws(() => cast(g, a.id, 'Vanquisher Test'), /mana/i); // two lands can't pay {1}{G}{3}
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.zones.byPlayer[a.id].hand.filter((u) => g.cardName(obj(g, u)) === 'Elf Test').forEach((u) => g.act(a.id, { type: 'move', uid: u, to: 'graveyard' }));
  cast(g, a.id, 'Vanquisher Test', { uid: g.zones.byPlayer[a.id].hand.find((u) => g.cardName(obj(g, u)) === 'Vanquisher Test') }); settle(g);
  assert.equal(named(g, 'Vanquisher Test').length, 2);
  assert.ok(named(g, 'Forest').every((u) => obj(g, u).tapped));
});

test('Ambush Commander: your Forests are 1/1 green Elf creatures', () => {
  const { g, a, b } = playing(2);
  const [f] = lands(g, a.id, 'Forest');
  const [bf] = lands(g, b.id, 'Forest');
  put(g, a.id, 'Ambush Test');
  const ch = (u) => import('../server/game/layers.js').then((L) => L.characteristics(g, obj(g, u)));
  return Promise.all([ch(f), ch(bf)]).then(([x, y]) => {
    assert.ok(x.creature && /\bElf\b/.test(x.type) && /\bLand\b/.test(x.type), x.type);
    assert.equal(x.power, 1); assert.equal(x.toughness, 1);
    assert.ok(!y.creature, "the opponent's Forest stays a land");
  });
});

test('Allosaurus Rider: cast by exiling two green cards; 1 plus your lands', async () => {
  const { characteristics } = await import('../server/game/layers.js');
  const { g, a } = playing(2);
  lands(g, a.id, 'Island', 'Island');
  toHand(g, a.id, 'Bear Test'); toHand(g, a.id, 'Ambush Test');
  const r = toHand(g, a.id, 'Rider Test');
  g.act(a.id, { type: 'cast', uid: r, alt: 'exile two green cards' }); settle(g);
  const u = named(g, 'Rider Test')[0];
  assert.ok(u, 'cast');
  assert.equal(g.zones.exile.filter((x) => obj(g, x).owner === a.id).length, 2);
  assert.equal(characteristics(g, obj(g, u)).power, 3);
});

test('Ascendant Spirit climbs: Warrior 2/3, Angel 4/4 with flying, then +2 and a card on each hit', async () => {
  const { characteristics } = await import('../server/game/layers.js');
  const { g, a } = playing(2);
  const sp = put(g, a.id, 'Ascendant Spirit');
  lands(g, a.id, ...Array(8).fill('Snow Island Test'));
  const act = (i) => { g.act(a.id, { type: 'activate', uid: sp, index: i }); settle(g); };
  act(1); // not a Warrior yet: nothing
  assert.equal(characteristics(g, obj(g, sp)).power, 1);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  act(0);
  let c = characteristics(g, obj(g, sp));
  assert.ok(/Warrior/.test(c.type)); assert.equal(c.power, 2); assert.equal(c.toughness, 3);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  act(1);
  c = characteristics(g, obj(g, sp));
  assert.ok(/Angel/.test(c.type) && c.keywords.has('flying')); assert.equal(c.power, 4);
  for (const u of g.zones.battlefield) obj(g, u).tapped = false;
  act(2);
  assert.equal(characteristics(g, obj(g, sp)).power, 6);
  assert.ok(obj(g, sp).ascended);
});

test('Florian: after combat, look at as many cards as opponents lost life, exile one to play this turn', () => {
  const { g, a, b } = playing(2);
  put(g, a.id, 'Florian, Voldaren Scion');
  b.life -= 3;
  const names = g.zones.byPlayer[a.id].library.slice(0, 3).map((u) => g.cardName(obj(g, u)));
  for (let i = 0; i < 12 && g.turn.step !== 'main2'; i++) { try { g.act(a.id, { type: 'nextStep' }); } catch { /* */ } settle(g); }
  settle(g);
  const ex = g.zones.exile.find((u) => obj(g, u).playableBy?.pid === a.id);
  assert.ok(ex && names.includes(g.cardName(obj(g, ex))), 'one of the top three exiled to play');
  assert.deepEqual(g.zones.byPlayer[a.id].library.slice(-2).map((u) => g.cardName(obj(g, u))).sort(), (() => { const r = [...names]; r.splice(r.indexOf(g.cardName(obj(g, ex))), 1); return r.sort(); })(), 'the rest on the bottom');
});

test('Dancing Sword becomes a 2/1 flying Construct when its creature dies', async () => {
  const { characteristics } = await import('../server/game/layers.js');
  const { g, a } = playing(2);
  const bear = put(g, a.id, 'Bear Test');
  const sw = put(g, a.id, 'Dancing Sword');
  obj(g, sw).attachedTo = bear;
  assert.equal(characteristics(g, obj(g, bear)).power, 4);
  g.act(a.id, { type: 'move', uid: bear, to: 'graveyard' });
  settle(g);
  const c = characteristics(g, obj(g, sw));
  assert.ok(c.creature && /Construct/.test(c.type) && !/Equipment/.test(c.type), c.type);
  assert.equal(c.power, 2); assert.ok(c.keywords.has('flying'));
});

test('Icebreaker Kraken costs less per snow land and goes home for three of them', () => {
  const { g, a } = playing(2);
  const isl = lands(g, a.id, ...Array(7).fill('Snow Island Test'));
  cast(g, a.id, 'Icebreaker Kraken'); settle(g);
  const k = named(g, 'Icebreaker Kraken')[0];
  assert.ok(k, 'cast for {U}{U} with seven snow lands');
  for (const u of isl) obj(g, u).tapped = false;
  const before = g.zones.byPlayer[a.id].hand.length;
  g.act(a.id, { type: 'activate', uid: k, index: 0, sacrifice: isl.slice(0, 3) }); settle(g);
  assert.ok(g.zones.byPlayer[a.id].hand.some((u) => g.cardName(obj(g, u)) === 'Icebreaker Kraken'));
  assert.equal(g.zones.byPlayer[a.id].hand.length, before + 4);
});
