// The keyword glossary data used by the preview chain (public/glossary-data.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY, findTerm, TERM_PATTERN, normTerm } from '../public/glossary-data.js';

const matches = (text) => [...text.matchAll(TERM_PATTERN)].map((m) => m[1].toLowerCase());

test('every glossary entry is well formed', () => {
  assert.ok(GLOSSARY.length >= 70, `only ${GLOSSARY.length} entries`);
  for (const e of GLOSSARY) {
    assert.equal(typeof e.term, 'string', JSON.stringify(e));
    assert.equal(e.term, normTerm(e.term), `${e.term}: terms are stored lower-case and trimmed`);
    assert.ok(Array.isArray(e.aliases), `${e.term}: aliases`);
    assert.ok(['keyword', 'action', 'game'].includes(e.kind), `${e.term}: kind ${e.kind}`);
    assert.ok(e.text?.length > 20 && e.text.length < 400, `${e.term}: text length`);
    assert.ok(e.example?.length > 10, `${e.term}: example`);
    assert.match(e.rule, /^\d{3}(\.\d+[a-z]?)?$/, `${e.term}: rule number`);
    for (const r of e.related || []) assert.ok(findTerm(r), `${e.term}: related term "${r}" has no entry`);
  }
  const kinds = new Set(GLOSSARY.map((e) => e.kind));
  assert.deepEqual([...kinds].sort(), ['action', 'game', 'keyword']);
});

test('no term or alias is used twice', () => {
  const seen = new Map();
  for (const e of GLOSSARY) {
    for (const k of [e.term, ...e.aliases]) {
      const n = normTerm(k);
      assert.ok(!seen.has(n), `"${k}" is in both ${seen.get(n)} and ${e.term}`);
      seen.set(n, e.term);
    }
  }
});

test('findTerm is case- and alias-insensitive and handles simple inflections', () => {
  assert.equal(findTerm('Flying').term, 'flying');
  assert.equal(findTerm('  FIRST   strike ').term, 'first strike');
  assert.equal(findTerm('CMC').term, 'mana value');
  assert.equal(findTerm('converted mana cost').term, 'mana value');
  assert.equal(findTerm('tokens').term, 'token');
  assert.equal(findTerm('exiled').term, 'exile');
  assert.equal(findTerm('countered').term, 'counter');
  assert.equal(findTerm('counters').term, 'counters', 'plural "counters" means the markers, not countering');
  assert.equal(findTerm('untapped').term, 'tap');
  assert.equal(findTerm('stack').term, 'the stack');
  assert.equal(findTerm('Morph').term, 'morph');
  assert.equal(findTerm('nonsense'), null);
  assert.equal(findTerm(''), null);
  // every term the card frame underlines resolves to an entry
  for (const t of ['flying', 'reach', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'trample', 'vigilance', 'haste',
    'menace', 'defender', 'hexproof', 'indestructible', 'flash', 'ward', 'prowess', 'scry', 'surveil', 'mill', 'fight', 'proliferate',
    'sacrifice', 'exile', 'counter', 'token', 'equip', 'enchant', 'convoke', 'kicker', 'flashback', 'cycling', 'landfall', 'protection',
    'shroud', 'mana value', 'transform', 'investigate', 'treasure', 'food', 'clue']) assert.ok(findTerm(t), t);
});

test('TERM_PATTERN finds multiword terms before their shorter parts, word-bounded', () => {
  assert.deepEqual(matches('Flying, first strike'), ['flying', 'first strike']);
  assert.deepEqual(matches('Double strike'), ['double strike']);
  assert.deepEqual(matches('a card with mana value 3'), ['mana value']);
  assert.deepEqual(matches('Put a +1/+1 counter on it'), ['+1/+1 counter']);
  assert.deepEqual(matches('21 commander damage'), ['commander damage']);
  assert.deepEqual(matches('Flashback {2}{R}'), ['flashback'], 'flashback, not flash');
  assert.deepEqual(matches('millstone flashy wardrobe'), [], 'no matches inside other words');
  assert.deepEqual(matches('Exile target creature. Create two tokens.').map((m) => findTerm(m).term), ['exile', 'target', 'create', 'token']);
  assert.deepEqual(matches('first\nstrike'), ['first\nstrike'], 'whitespace inside a term may vary');
});

test('rarer keywords have entries, and everyday words link only where they are the keyword', () => {
  for (const k of ['Threshold', 'Raid', 'Manifest dread', 'Typecycling', 'Discover', 'Saddle', 'Hideaway', 'Domain', 'Support', "Council's dilemma", 'For Mirrodin!']) assert.ok(findTerm(k), k);
  assert.deepEqual(matches('Raid — When this enters, if you attacked this turn'), ['raid', 'enters', 'attacked']);
  assert.deepEqual(matches('Support 2.'), ['support']);
  assert.deepEqual(matches('Craft with artifact {2}'), ['craft']);
  assert.deepEqual(matches('a raid in support of the void champion, a gift of survival'), []);
});
