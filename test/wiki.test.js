// The Ctrl+K rules wiki and the tutorials (public/wiki-data.js, public/tutorial-data.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARTICLES, KINDS, ENTRIES, resolveLink, entryByKey, searchWiki, browse, blocksText, wikiLinksForCard } from '../public/wiki-data.js';
import { TUTORIALS, GROUPS } from '../public/tutorial-data.js';
import { GLOSSARY } from '../public/glossary-data.js';

// Every string inside a list of blocks (paragraphs, headings, tips, lists, tables, key rows).
function strings(blocks) {
  const out = [];
  const walk = (v) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(blocks);
  return out;
}
const links = (s) => [...s.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].split('|')[0]);

const BLOCK_KEYS = ['h', 'list', 'steps', 'tip', 'cards', 'keys', 'table'];
function checkBlocks(where, blocks) {
  assert.ok(Array.isArray(blocks) && blocks.length, `${where}: has a body`);
  for (const b of blocks) {
    if (typeof b === 'string') { assert.ok(b.trim().length > 0, `${where}: empty paragraph`); continue; }
    const keys = Object.keys(b);
    assert.ok(keys.length === 1 && BLOCK_KEYS.includes(keys[0]), `${where}: unknown block ${JSON.stringify(b).slice(0, 80)}`);
    if (b.table) for (const r of b.table.rows) assert.equal(r.length, b.table.head.length, `${where}: table row width`);
    if (b.keys) for (const r of b.keys) assert.equal(r.length, 2, `${where}: key row`);
    if (b.cards) for (const c of b.cards) assert.equal(typeof c, 'string', `${where}: card name`);
  }
  for (const s of strings(blocks)) {
    for (const l of links(s)) {
      if (l.startsWith('card:')) { assert.ok(l.length > 5, `${where}: empty card link`); continue; }
      assert.ok(resolveLink(l), `${where}: link [[${l}]] goes nowhere`);
    }
  }
}

test('articles are well formed and every link resolves', () => {
  assert.ok(ARTICLES.length >= 50, `only ${ARTICLES.length} articles`);
  const ids = new Set();
  for (const a of ARTICLES) {
    assert.ok(!ids.has(a.id), `article id ${a.id} used twice`);
    ids.add(a.id);
    assert.ok(KINDS[a.kind], `${a.id}: kind ${a.kind}`);
    assert.ok(a.title && a.summary?.length > 20, `${a.id}: title and summary`);
    checkBlocks(a.id, a.body);
    for (const r of a.related || []) assert.ok(resolveLink(r), `${a.id}: related "${r}" goes nowhere`);
  }
});

test('tutorials are well formed, grouped, and every link resolves', () => {
  const groups = new Set(GROUPS.map((g) => g.id));
  const ids = new Set();
  for (const t of TUTORIALS) {
    assert.ok(!ids.has(t.id), `tutorial id ${t.id} used twice`);
    ids.add(t.id);
    assert.ok(groups.has(t.group), `${t.id}: group ${t.group}`);
    assert.ok(t.title && t.blurb && t.minutes > 0, `${t.id}: title, blurb and minutes`);
    assert.ok(t.pages.length >= 3, `${t.id}: at least three pages`);
    for (const [i, p] of t.pages.entries()) {
      assert.ok(p.title, `${t.id} page ${i + 1}: title`);
      checkBlocks(`${t.id} page ${i + 1}`, p.body);
    }
  }
  // the set the game-night feedback asked for
  for (const id of ['basics', 'app', 'ffa', 'commander']) assert.ok(ids.has(id), `missing tutorial ${id}`);
  assert.ok(TUTORIALS.filter((t) => t.group === 'deep').length >= 5, 'in-depth tutorials');
});

test('every article, term and tutorial has one search entry', () => {
  assert.equal(ENTRIES.length, ARTICLES.length + GLOSSARY.length + TUTORIALS.length);
  const keys = new Set(ENTRIES.map((e) => e.key));
  assert.equal(keys.size, ENTRIES.length, 'entry keys are unique');
  assert.equal(entryByKey('tutorial:basics').title, TUTORIALS.find((t) => t.id === 'basics').title);
  assert.equal(entryByKey('nope'), null);
});

test('links resolve to articles, glossary terms and tutorials', () => {
  assert.equal(resolveLink('flying').type, 'term');
  assert.equal(resolveLink('Creature').type, 'article');
  assert.equal(resolveLink('creatures').key, 'article:creature');
  assert.equal(resolveLink('tutorial:commander').type, 'tutorial');
  assert.equal(resolveLink('tutorial:nope'), null);
  assert.equal(resolveLink('not a real thing at all'), null);
});

test('search puts the obvious answer first', () => {
  const top = (q) => searchWiki(q)[0];
  assert.equal(top('fly').key, 'term:flying');
  assert.equal(top('flying').key, 'term:flying');
  assert.match(top('commander').title, /commander/i);
  assert.equal(top('ffa').kind === 'mode' || top('ffa').kind === 'tutorial', true, `ffa -> ${top('ffa').key}`);
  assert.equal(top('ctrl+k').kind, 'app');
  assert.equal(top('custom keywords').kind, 'app');
  assert.equal(top('equipment').key, 'article:equipment');
  // several words: all must match somewhere
  assert.ok(searchWiki('counter target spell').some((e) => e.key === 'term:counter' || e.id === 'counterspell'));
  assert.deepEqual(searchWiki(''), []);
  assert.deepEqual(searchWiki('zzzqqqxx'), []);
  // kinds filter
  assert.ok(searchWiki('flying', { kinds: ['tutorial'] }).every((e) => e.kind === 'tutorial'));
  assert.ok(searchWiki('a', { limit: 5 }).length <= 5);
});

test('browse lists one kind, alphabetically', () => {
  const kw = browse('keyword');
  assert.ok(kw.length >= 50);
  assert.ok(kw.every((e) => e.kind === 'keyword'));
  assert.deepEqual(kw.map((e) => e.title), [...kw.map((e) => e.title)].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(browse('tutorial').map((e) => e.id), TUTORIALS.map((t) => t.id));
});

test('blocksText flattens rich text for searching', () => {
  const s = blocksText(['Play **[[land|a land]]** with `Space`', { list: ['[[card:Lightning Bolt]]'] }, { keys: [['K', 'wiki']] }, { table: { head: ['A'], rows: [['[[flying]]']] } }]);
  assert.equal(s, 'Play a land with Space Lightning Bolt K wiki A flying');
});

test("a card's links into the wiki: its types, its effect, then its keywords and terms", () => {
  const keys = (c) => wikiLinksForCard(c).map((x) => x.key);
  assert.deepEqual(keys({ name: 'Serra Angel', type: 'Creature — Angel', text: 'Flying, vigilance', keywords: ['Flying', 'Vigilance'] }), ['article:creature', 'term:flying', 'term:vigilance']);
  assert.deepEqual(keys({ name: 'Lightning Bolt', type: 'Instant', text: 'Lightning Bolt deals 3 damage to any target.' }), ['term:instant', 'article:burn']);
  assert.ok(keys({ name: 'Cultivate', type: 'Sorcery', text: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.' }).includes('article:ramp'));
  assert.ok(keys({ name: 'Cultivate', type: 'Sorcery', text: 'Search your library for a basic land card.' }).every((k) => k !== 'article:tutor'), 'ramp, not a tutor');
  assert.deepEqual(keys({ name: 'Bonesplitter', type: 'Artifact — Equipment', text: 'Equipped creature gets +2/+0.\nEquip {1}' }), ['article:artifact', 'article:equipment', 'term:equip']);
  assert.deepEqual(keys({ name: 'Forest', type: 'Basic Land — Forest', text: '' }), ['article:basic land', 'article:land']);
  // reminder text and everyday words are left out; every key opens a page
  assert.ok(!keys({ name: 'X', type: 'Creature', text: 'Target creature (it can be any creature on the battlefield) gets +1/+1 until end of turn.' }).includes('term:target'));
  const all = wikiLinksForCard({ name: 'Y', type: 'Legendary Snow Artifact Creature — Equipment Vehicle', text: 'Flying, trample, deathtouch, lifelink, haste. When this enters, destroy target creature. Draw two cards. You gain 3 life.' });
  assert.equal(all.length, 8, 'at most eight');
  for (const l of all) assert.ok(entryByKey(l.key), l.key);
  assert.deepEqual(wikiLinksForCard(null), []);
});
