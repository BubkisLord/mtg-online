// Middle-earth, Mordor second pass: cards played from exile with mana of any type, "for as long as it
// remains exiled", a token created tapped and attacking (sacrificed at end of combat), and a spell cast
// free from a graveyard and exiled after.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ["Lidless Gaze","{2}{B}{R}","Sorcery","Exile the top card of each player's library. Until the end of your next turn, you may play those cards, and mana of any type can be spent to cast those spells.\nFlashback {2}{B}{R} (You may cast this card from your graveyard for its flashback cost. Then exile it.)",null,["Flashback"]],
  ["Hostage Taker","{2}{U}{B}","Creature — Human Pirate","When this creature enters, exile another target creature or artifact until this creature leaves the battlefield. You may cast that card for as long as it remains exiled, and mana of any type can be spent to cast that spell.","2/3",[]],
  ["Mordor Trebuchet","{2}{B}","Artifact Creature — Wall","Defender\nWhenever you attack with one or more Goblins and/or Orcs, create a 2/1 colorless Construct artifact creature token with flying named Ballistic Boulder that's tapped and attacking. Sacrifice that token at end of combat.","1/4",["Defender"]],
  ["Goblin Dark-Dwellers","{3}{R}{R}","Creature — Goblin","Menace (This creature can't be blocked except by two or more creatures.)\nWhen this creature enters, you may cast target instant or sorcery card with mana value 3 or less from your graveyard without paying its mana cost. If that spell would be put into your graveyard, exile it instead.","4/4",["Menace"]],
  ["Lightning Bolt","{R}","Instant","Lightning Bolt deals 3 damage to any target.",null,[]],
  ['Orc Test', '{B}', 'Creature — Orc', '', '2/2'],
  ['Blue Test', '{U}{U}', 'Creature — Bird', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Mountain', 16], ['Swamp', 16], ['Island', 6]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens } = T;
const named = (g, uids, n) => uids.filter((u) => g.cardName(obj(g, u)) === n);

test('these cards are scripted', () => {
  for (const n of ['Lidless Gaze', 'Hostage Taker', 'Mordor Trebuchet', 'Goblin Dark-Dwellers']) assert.equal(scriptStatus(db.named(n)), 'full', n);
});

test('Lidless Gaze: the top card of each library, playable with mana of any type', () => {
  const { g, a, b } = playing();
  const topB = zone(g, b.id, 'library')[0];
  const name = g.cardName(obj(g, topB));
  lands(g, a.id, 'Swamp', 'Swamp', 'Mountain', 'Mountain');
  cast(g, a.id, 'Lidless Gaze');
  resolveAll(g);
  const ex = named(g, g.zones.exile, name).find((u) => obj(g, u).playableBy?.pid === a.id);
  assert.ok(ex, 'exiled and playable by the caster');
  assert.ok(obj(g, ex).playableBy.anyMana);
});

test('Hostage Taker exiles until it leaves; its controller may cast that card with any mana', () => {
  const { g, a, b } = playing();
  const blue = put(g, b.id, 'Blue Test');
  put(g, a.id, 'Hostage Taker');
  resolveAll(g);
  if (choiceOf(g, a.id)) { g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [blue] }); resolveAll(g); }
  const ex = named(g, g.zones.exile, 'Blue Test')[0];
  assert.ok(ex);
  lands(g, a.id, 'Swamp', 'Swamp'); // no blue mana: any type will do
  g.act(a.id, { type: 'cast', uid: ex });
  resolveAll(g);
  assert.ok(g.zones.battlefield.some((u) => g.cardName(obj(g, u)) === 'Blue Test' && obj(g, u).controller === a.id));
});

test('Mordor Trebuchet: a Ballistic Boulder tapped and attacking, sacrificed at end of combat', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Mordor Trebuchet');
  const orc = put(g, a.id, 'Orc Test');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: orc, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  const [boulder] = tokens(g, 'Ballistic Boulder');
  assert.ok(boulder);
  assert.equal(boulder.attacking, b.id);
  assert.ok(boulder.tapped);
  for (let i = 0; i < 30 && g.turn.step !== 'main2'; i++) {
    if (g.combat?.declared && g.combat.defenders.includes(b.id) && !g.combat.blocksDone.includes(b.id) && g.turn.step === 'blockers') g.act(b.id, { type: 'declareBlockers' });
    else if (!g.priority && !g.choices.length) g.act(a.id, { type: 'nextStep' });
    resolveAll(g);
  }
  assert.equal(tokens(g, 'Ballistic Boulder').length, 0);
});

test('Goblin Dark-Dwellers casts an instant free from the graveyard, exiled after', () => {
  const { g, a, b } = playing();
  const bolt = T.toHand(g, a.id, 'Lightning Bolt');
  g.act(a.id, { type: 'move', uid: bolt, to: 'graveyard' });
  const gy = zone(g, a.id, 'graveyard').at(-1);
  const life = g.playerById(b.id).life;
  put(g, a.id, 'Goblin Dark-Dwellers');
  resolveAll(g);
  for (let i = 0; i < 4 && choiceOf(g, a.id); i++) {
    const c = choiceOf(g, a.id);
    const v = c.options.find((o) => String(o.value).includes(b.id)) || c.options.find((o) => o.value === gy) || c.options[0];
    g.act(a.id, { type: 'choose', id: c.id, values: [v.value] });
    resolveAll(g);
  }
  assert.equal(g.playerById(b.id).life, life - 3);
  assert.equal(named(g, g.zones.exile, 'Lightning Bolt').length, 1);
});
