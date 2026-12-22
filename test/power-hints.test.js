// Power hints (server/cards/power-hints.js): a custom card beside the cheapest real card that does as much.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { powerHints } from '../server/cards/power-hints.js';

const real = (name, cost, mv, type, rarity, text = '', pt = null) => ({ id: name, name, cost, mv, type, rarity, text, legal: ['modern'], ...(pt && { pt: pt.split('/') }) });
const db = { real: [
  real('Bear', '{1}{G}', 2, 'Creature — Bear', 'common', '', '2/2'),
  real('Serra Angel', '{3}{W}{W}', 5, 'Creature — Angel', 'uncommon', 'Flying, vigilance', '4/4'),
  real('Mighty Rare', '{1}{W}', 2, 'Creature — Cat', 'mythic', 'Vigilance (It stays up.)', '4/4'),
  real('Catch', '{G}', 1, 'Creature — Beast', 'common', 'At the beginning of your upkeep, sacrifice Catch.', '9/9'),
  { ...real('Joke', '{G}', 1, 'Creature — Goat', 'common', '', '9/9'), legal: [] },
  real('Lightning Bolt', '{R}', 1, 'Instant', 'common', 'Lightning Bolt deals 3 damage to any target.'),
  real('Flame Slash', '{R}', 1, 'Sorcery', 'common', 'Flame Slash deals 4 damage to target creature.'),
  real('Divination', '{2}{U}', 3, 'Sorcery', 'common', 'Draw two cards.'),
] };
const hint = (...a) => powerHints({ ...real(...a), id: 'x/y' }, db);

test('a body is held against real creatures with the same abilities, those with a drawback or never legal left out', () => {
  assert.equal(hint('A', '{1}{G}', 2, 'Creature', 'common', '', '2/2')[0].level, 'ok');
  assert.equal(hint('A', '{1}{G}', 2, 'Creature', 'common', '', '3/3')[0].level, 'edge');
  const [h] = hint('A', '{2}{W}', 3, 'Creature', 'common', 'Flying', '4/4');
  assert.equal(h.level, 'high'); assert.match(h.text, /a 4\/4 with flying starts at 5 mana, on Serra Angel\. This costs 3/);
  assert.equal(hint('A', '{8}', 8, 'Creature', 'common', '', '9/9')[0].cards.length, 0, 'nothing to name');
  assert.match(hint('A', '{1}{G}', 2, 'Creature', 'common', 'When this creature enters, draw a card.', '2/2')[0].text, /body alone/);
  assert.equal(hint('A', '{1}{G}', 2, 'Creature', 'common', '', '*/*').length, 0);
});

test('a spell with one well-known effect is held against the same effect, at the same speed or faster', () => {
  assert.equal(hint('A', '{R}', 1, 'Instant', 'common', 'A deals 3 damage to any target.')[0].level, 'ok');
  assert.equal(hint('A', '{R}', 1, 'Sorcery', 'common', 'A deals 3 damage to target creature.')[0].cards[0].name, 'Lightning Bolt', 'any target covers a creature');
  assert.equal(hint('A', '{R}', 1, 'Instant', 'common', 'A deals 4 damage to target creature.')[0].level, 'high', 'Flame Slash is a sorcery');
  assert.match(hint('A', '{U}', 1, 'Sorcery', 'common', 'Draw two cards.')[0].text, /starts at 3 mana, on Divination/);
  assert.deepEqual(hint('A', '{U}', 1, 'Sorcery', 'common', 'Draw two cards.\nEveryone sings.'), [], 'anything more is for the reviewers');
});
