// Keywords at the table (card-frame.js, preview.js): which icon a keyword wears, and every icon's keyword has
// a glossary entry, so right-clicking it on a card and the hover's reminder boxes always explain it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kwIconKey } from '../public/card-frame.js';
import { findTerm } from '../public/glossary-data.js';

test('keywords map to their icon: landwalk, protection from…, toxic N, ward N', () => {
  assert.equal(kwIconKey('Swampwalk'), 'landwalk');
  assert.equal(kwIconKey('Islandwalk'), 'landwalk');
  assert.equal(kwIconKey('Protection from red'), 'protection');
  assert.equal(kwIconKey('Toxic 2'), 'toxic');
  assert.equal(kwIconKey('Ward'), 'ward');
  assert.equal(kwIconKey('Flying'), 'flying');
});

test('every keyword with an icon has a glossary line', () => {
  for (const k of ['flying', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'trample', 'vigilance', 'haste', 'menace', 'reach', 'hexproof', 'shroud', 'ward', 'protection', 'indestructible', 'infect', 'toxic', 'prowess', 'swampwalk', 'defender', 'flash']) {
    assert.ok(findTerm(k)?.text, k);
  }
});
