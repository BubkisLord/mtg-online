// A defeated Siege (rule 310.11, 704.5v): its trigger exiles it, then its controller may cast its back
// face without paying its mana cost. A real battle keeps its defence on its front face.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { scryCard } from './helpers.js';
import { CardDB } from '../server/scryfall/cards.js';
import { buildIndex } from '../server/scryfall/index.js';
import { oracleFixture } from './helpers.js';

const siege = {
  ...scryCard(['Siege Front // Back Horror', '{2}{R}', 'Battle — Siege // Creature — Phyrexian Horror', ''], 900),
  layout: 'transform', oracle_text: undefined, mana_cost: undefined,
  card_faces: [
    { name: 'Siege Front', mana_cost: '{2}{R}', type_line: 'Battle — Siege', oracle_text: '(As a Siege enters, choose an opponent to protect it. You and others can attack it. When it\'s defeated, exile it, then cast it transformed.)', defense: '3' },
    { name: 'Back Horror', mana_cost: '', type_line: 'Creature — Phyrexian Horror', oracle_text: '', power: '4', toughness: '4' },
  ],
};
const db = new CardDB(buildIndex([...oracleFixture(), siege]));
const T = table({ 'Siege Front // Back Horror': 2, 'Grizzly Bears': 10, Mountain: 48 }, db);
const { playing, obj, put, resolveAll } = T;
const where = (g, card) => [...g.objects.values()].filter((o) => o.card === card && ['battlefield', 'graveyard', 'exile', 'stack'].includes(o.zone));
const id = T.ref('Siege Front // Back Horror');

function defeat(g, a, b) {
  const s = put(g, a.id, 'Siege Front // Back Horror');
  assert.equal(obj(g, s).counters.defense, 3, 'defence from its front face');
  assert.equal(obj(g, s).protector, b.id);
  const bears = [put(g, a.id, 'Grizzly Bears'), put(g, a.id, 'Grizzly Bears')];
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  for (const u of bears) g.act(a.id, { type: 'attack', uid: u, at: s });
  g.act(a.id, { type: 'declareAttackers' });
  g.act(b.id, { type: 'declareBlockers' });
  g.act(a.id, { type: 'combatDamage' });
  resolveAll(g);
  const c = g.choices.find((x) => x.kind === 'castTransformed');
  assert.ok(c, 'asked to cast its back face');
  assert.equal(c.pid, a.id);
  assert.equal(where(g, id)[0].zone, 'exile');
  return c;
}

test('a defeated Siege is exiled, and its controller casts its back face free', () => {
  const { g, a, b } = playing();
  const c = defeat(g, a, b);
  g.act(a.id, { type: 'choose', id: c.id, values: ['cast'] });
  resolveAll(g);
  const back = where(g, id).find((o) => o.zone === 'battlefield');
  assert.ok(back, 'the back face is on the battlefield');
  assert.equal(back.face, 1);
  assert.equal(back.counters.defense, undefined);
  assert.equal(back.protector ?? null, null);
  assert.equal(back.controller, a.id);
});

test('a Siege whose back face isn\'t cast stays in exile, and can\'t be cast transformed later', () => {
  const { g, a, b } = playing();
  const c = defeat(g, a, b);
  g.act(a.id, { type: 'choose', id: c.id, values: ['no'] });
  const o = where(g, id)[0];
  assert.equal(o.zone, 'exile');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: o.uid, transformed: true }), /defeated Siege/);
});
