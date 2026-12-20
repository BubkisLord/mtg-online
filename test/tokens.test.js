// Tokens: the predefined ones (Treasure, Gold, Food, Clue) and their abilities, tokens with their own
// abilities (Iron Hills Blacksmith's Axe, Beledros's Pests), the drafter's token wording, and cards
// whose token-making lines run while their other lines stay manual (status partial).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { parseCreate, draftScript } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const T = table(Object.fromEntries(['Iron Hills Blacksmith', 'Rapacious Dragon', 'Gilded Goose', 'Tireless Tracker', 'Beledros Witherbloom', 'Hornet Queen', 'Siege-Gang Commander', 'Spyglass Siren', 'Grizzly Bears', 'Serra Angel', 'Raise the Alarm'].map((n) => [n, 4]).concat([['Plains', 15], ['Mountain', 15], ['Forest', 15], ['Swamp', 15]])));
const { playing, zone, obj, put, lands, cast, resolveAll, choiceOf, life, onField, tokens } = T;

test('token wording: predefined, creature tokens with keywords, named tokens with quoted abilities', () => {
  assert.deepEqual(parseCreate('a Treasure token'), { kind: 'Treasure' });
  assert.deepEqual(parseCreate('two tapped Treasure tokens'), { kind: 'Treasure', n: 2, tapped: true });
  assert.deepEqual(parseCreate('three Food tokens'), { kind: 'Food', n: 3 });
  const bird = parseCreate('a 1/1 blue Bird creature token with flying and vigilance');
  assert.deepEqual([bird.name, bird.pt, bird.colors, bird.keywords, bird.types], ['Bird', [1, 1], ['U'], ['flying', 'vigilance'], 'Token Creature — Bird']);
  const pest = parseCreate('a 1/1 black and green Pest creature token with "When this token dies, you gain 1 life."');
  assert.deepEqual(pest.colors, ['B', 'G']);
  assert.deepEqual(pest.script.triggers.map((t) => [t.on, t.do]), [['dies', [{ gainLife: 1 }]]]);
  const axe = parseCreate('a colorless Equipment artifact token named Axe with "Equipped creature gets +1/+0" and equip {2}');
  assert.deepEqual([axe.name, axe.types, axe.keywords, axe.pt], ['Axe', 'Token Artifact — Equipment', ['Equip'], null]);
  assert.deepEqual(axe.script.static, [{ anthem: [1, 0], filter: 'creature.equipped' }]);
  assert.deepEqual(parseCreate('a Map token'), { kind: 'Map' });
  assert.deepEqual(parseCreate('two tapped Vibranium tokens'), { kind: 'Vibranium', n: 2, tapped: true });
  assert.deepEqual(parseCreate('a 1/1 black Rat creature token with "This creature can\'t block."').script.static, [{ grant: ['cantBlock'], filter: 'creature.self' }]);
  for (const s of ['a Mystery token', 'X 1/1 red Goblin creature tokens', 'a token that\'s a copy of target creature']) assert.equal(parseCreate(s), null, s);
});

test('a permanent whose lines all draft runs fully (Gilded Goose)', () => {
  const goose = draftScript(T.db.named('Gilded Goose'));
  assert.equal(goose.status, 'full', '"{T}, Sacrifice a Food: Add one mana" runs too (drafter-abilities.js)');
  assert.deepEqual(goose.triggers.map((t) => t.on), ['etb']);
  assert.equal(goose.activated.length, 2);
  assert.deepEqual(goose.activated[1].do, [{ addManaCombo: { n: 1 } }]);
  assert.equal(goose.activated[1].sacrificeCost, 'permanent.you.Food');
  assert.equal(scriptStatus(T.db.named('Siege-Gang Commander')), 'full', 'its Goblins and "Sacrifice a Goblin" both run');
  assert.equal(scriptStatus(T.db.named('Rapacious Dragon')), 'full');
  assert.equal(scriptStatus(T.db.named('Iron Hills Blacksmith')), 'full');
  assert.equal(draftScript({ name: 'Spell', type: 'Sorcery', layout: 'normal', text: 'Create a Treasure token.\nEach player shuffles their hand into their library.' }), null, 'a spell is all or nothing');
});

test('Treasure: auto-pay uses it last and sacrifices it; tapped by hand it is sacrificed for a colour', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Rapacious Dragon');
  resolveAll(g);
  assert.equal(tokens(g, 'Treasure').length, 2);
  g.act(a.id, { type: 'untapAll' });
  lands(g, a.id, 'Forest');
  // Grizzly Bears {1}{G}: the Forest and a Mountain, no Treasure
  cast(g, a.id, 'Grizzly Bears');
  assert.equal(tokens(g, 'Treasure').length, 2, 'lands first');
  resolveAll(g);
  // Serra Angel {3}{W}{W}: four Mountains left, no white source: both Treasures go
  cast(g, a.id, 'Serra Angel');
  assert.equal(tokens(g, 'Treasure').length, 0, 'sacrificed for {W}{W}');
  resolveAll(g);
  const { g: g2, a: a2 } = playing();
  lands(g2, a2.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  cast(g2, a2.id, 'Rapacious Dragon');
  resolveAll(g2);
  const t = tokens(g2, 'Treasure')[0];
  g2.act(a2.id, { type: 'tap', uid: t.uid, mana: 'U' });
  assert.equal(g2.playerById(a2.id).manaPool.U, 1);
  assert.equal(tokens(g2, 'Treasure').length, 1, 'sacrificed');
});

test('Food and Clue: activated from the token; Gilded Goose makes Food, Tireless Tracker investigates on landfall', () => {
  const { g, a } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  const goose = put(g, a.id, 'Gilded Goose');
  resolveAll(g);
  assert.equal(tokens(g, 'Food').length, 1, 'enters: a Food');
  assert.equal(scriptStatus(T.db.named('Gilded Goose')), 'full');
  g.playerById(a.id).life = 10;
  g.act(a.id, { type: 'activate', uid: tokens(g, 'Food')[0].uid, index: 0 });
  resolveAll(g);
  assert.equal(life(g, a), 13);
  assert.equal(tokens(g, 'Food').length, 0);
  g.act(a.id, { type: 'untapAll' });
  obj(g, goose).summoningSick = false;
  g.act(a.id, { type: 'activate', uid: goose, index: 0 });
  resolveAll(g);
  assert.equal(tokens(g, 'Food').length, 1, '{1}{G}, {T}: a Food');
  put(g, a.id, 'Tireless Tracker');
  put(g, a.id, 'Plains');
  resolveAll(g);
  assert.equal(tokens(g, 'Clue').length, 1, 'landfall: investigate');
  g.act(a.id, { type: 'untapAll' });
  const n = zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: tokens(g, 'Clue')[0].uid, index: 0 });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, n + 1);
});

test("Iron Hills Blacksmith's Axe is an Equipment token: equip {2}, +1/+0", () => {
  const { g, a } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Plains', 'Mountain', 'Mountain', 'Mountain');
  cast(g, a.id, 'Iron Hills Blacksmith');
  resolveAll(g);
  const axe = tokens(g, 'Axe')[0];
  assert.ok(axe, 'the Axe token');
  const bears = put(g, a.id, 'Grizzly Bears');
  const ab = g.stateFor(a.id).mana.abilities[axe.uid];
  assert.equal(ab[0].text, 'Equip {2}');
  g.act(a.id, { type: 'activate', uid: axe.uid, index: 0, targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, axe.uid).attachedTo, bears);
  assert.equal(characteristics(g, obj(g, bears)).power, 3);
});

test("tokens with their own triggers: Beledros's Pests gain you a life when they die; Hornet Queen's Insects fly and have deathtouch", () => {
  const { g, a } = playing();
  put(g, a.id, 'Beledros Witherbloom');
  // to a's next upkeep
  for (const p of g.players) for (const u of zone(g, p.id, 'hand').slice(2)) g.act(p.id, { type: 'move', uid: u, to: 'graveyard' });
  const start = g.turn.number;
  for (let i = 0; i < 40 && !(g.turn.number > start && g.turn.step === 'main1'); i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    g.act(g.turn.active, { type: 'nextStep' });
  }
  const pest = tokens(g, 'Pest')[0];
  assert.ok(pest, 'each upkeep: a Pest');
  const before = life(g, a);
  g.act(a.id, { type: 'move', uid: pest.uid, to: 'graveyard' });
  resolveAll(g);
  assert.equal(life(g, a), before + 1);
  const q = put(g, a.id, 'Hornet Queen');
  resolveAll(g);
  const insects = tokens(g, 'Insect');
  assert.equal(insects.length, 4);
  assert.ok(['flying', 'deathtouch'].every((k) => characteristics(g, insects[0]).keywords.has(k)));
  assert.ok(q);
});
