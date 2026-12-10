// Deck text import, the deck JSON format, legality per mode and the deck store.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixtureDb, tempDir } from './helpers.js';

process.env.MTG_DATA = tempDir('decks');
const { parseDeckText, resolveDeck, exportDeckText } = await import('../server/decks/text.js');
const { cleanDeck, checkDeck, DeckError, isCardRef } = await import('../server/decks/format.js');
const { saveDeck, readDeck, listDecks, deleteDeck } = await import('../server/decks-store.js');
const { MODES } = await import('../server/game/engine.js');
const db = fixtureDb();
const ref = (n) => db.named(n).id;

test('the plain "4 Lightning Bolt" format, with x counts, set codes, comments and no count', () => {
  const p = parseDeckText('// burn\n4 Lightning Bolt\n4x Llanowar Elves (M19) 314\n2 Counterspell [7ED]\nSerra Angel\n20 Mountain *F*\n');
  assert.deepEqual(p.main, [
    { name: 'Lightning Bolt', qty: 4 }, { name: 'Llanowar Elves', qty: 4 }, { name: 'Counterspell', qty: 2 },
    { name: 'Serra Angel', qty: 1 }, { name: 'Mountain', qty: 20 },
  ]);
  assert.deepEqual(p.sideboard, []);
});

test('MTGA export: About/Name, Deck and Sideboard headers', () => {
  const p = parseDeckText('About\nName Red Burn\n\nDeck\n4 Lightning Bolt\n\nSideboard\n2 Fire // Ice\n');
  assert.equal(p.name, 'Red Burn');
  assert.deepEqual(p.main, [{ name: 'Lightning Bolt', qty: 4 }]);
  assert.deepEqual(p.sideboard, [{ name: 'Fire // Ice', qty: 2 }]);
});

test('no headers: a blank line starts the sideboard; SB: lines go there too', () => {
  const p = parseDeckText('4 Lightning Bolt\n\n2 Counterspell\nSB: 1 Serra Angel');
  assert.deepEqual(p.sideboard.map((e) => e.name), ['Counterspell', 'Serra Angel']);
});

test('Commander header, and *CMDR* markers from Moxfield', () => {
  assert.deepEqual(parseDeckText("Commander\n1 Atraxa, Praetors' Voice\nDeck\n1 Island").commander, [{ name: "Atraxa, Praetors' Voice", qty: 1 }]);
  assert.deepEqual(parseDeckText("1 Atraxa, Praetors' Voice *CMDR*\n1 Island").commander.map((e) => e.name), ["Atraxa, Praetors' Voice"]);
});

test('resolving merges duplicates, keeps names beside refs and reports unknown cards', () => {
  const r = resolveDeck(parseDeckText('2 Lightning Bolt\n2 lightning bolt\n1 Fire\n3 Notacard'), db);
  assert.deepEqual(r.main, [{ card: ref('Lightning Bolt'), qty: 4, name: 'Lightning Bolt' }, { card: ref('Fire // Ice'), qty: 1, name: 'Fire // Ice' }]);
  assert.deepEqual(r.unknown, ['Notacard']);
});

test('a 99 + 1 list with no headers is read as a commander deck', () => {
  const r = resolveDeck(parseDeckText("60 Island\n39 Relentless Rats\n\n1 Atraxa, Praetors' Voice"), db);
  assert.equal(r.commander, ref("Atraxa, Praetors' Voice"));
  assert.deepEqual(r.sideboard, []);
});

test('the deck format is checked and normalised', () => {
  assert.ok(isCardRef(ref('Island'))); assert.ok(isCardRef('star-wars/lightsaber-duel')); assert.ok(!isCardRef('Island'));
  assert.throws(() => cleanDeck({ name: '' }), DeckError);
  assert.throws(() => cleanDeck({ name: 'x', main: [{ card: 'Island', qty: 1 }] }), DeckError);
  assert.throws(() => cleanDeck({ name: 'x', main: [{ card: ref('Island'), qty: 0 }] }), DeckError);
  assert.throws(() => cleanDeck({ name: 'x', format: 'commander' }), /needs a commander/);
  const d = cleanDeck({ name: '  Burn  ', main: [{ card: ref('Island'), qty: 2 }, { card: ref('Island'), qty: 3 }], tags: ['Baseline', 'baseline'], source: 'nope' });
  assert.equal(d.name, 'Burn'); assert.equal(d.schema, 1); assert.equal(d.main[0].qty, 5); assert.deepEqual(d.tags, ['baseline']);
  assert.equal(d.source, 'built'); assert.equal(d.commander, null); assert.equal(d.format, 'constructed');
});

const deck60 = () => cleanDeck({ name: 'Burn', main: [{ card: ref('Lightning Bolt'), qty: 4 }, { card: ref('Mountain'), qty: 56 }] });

test('constructed: 60 cards minimum, 4 copies max, basics and "any number" cards exempt', () => {
  assert.equal(checkDeck(deck60(), MODES['1v1'], db).ok, true);
  const five = cleanDeck({ name: 'x', main: [{ card: ref('Lightning Bolt'), qty: 5 }, { card: ref('Mountain'), qty: 55 }] });
  assert.match(checkDeck(five, MODES['1v1'], db).errors[0], /Lightning Bolt: 5 copies/);
  const rats = cleanDeck({ name: 'x', main: [{ card: ref('Relentless Rats'), qty: 30 }, { card: ref('Mountain'), qty: 30 }] });
  assert.equal(checkDeck(rats, MODES.ffa, db).ok, true);
  const short = cleanDeck({ name: 'x', main: [{ card: ref('Mountain'), qty: 59 }] });
  assert.match(checkDeck(short, MODES['1v1'], db).errors[0], /at least 60/);
});

test('commander: exactly 100 with the commander, singleton, colour identity, a legal commander', () => {
  const atraxa = ref("Atraxa, Praetors' Voice");
  const ok = cleanDeck({ name: 'c', format: 'commander', commander: atraxa, main: [{ card: ref('Island'), qty: 60 }, { card: ref('Relentless Rats'), qty: 38 }, { card: ref('Counterspell'), qty: 1 }] });
  assert.deepEqual(checkDeck(ok, MODES.commander, db).errors, []);
  const bad = cleanDeck({ name: 'c', format: 'commander', commander: ref('Llanowar Elves'), main: [{ card: ref('Lightning Bolt'), qty: 2 }, { card: ref('Black Lotus'), qty: 1 }] });
  const r = checkDeck(bad, MODES.commander, db);
  assert.ok(r.errors.some((e) => /exactly 100/.test(e)));
  assert.ok(r.errors.some((e) => /Lightning Bolt: 2 copies/.test(e)));
  assert.ok(r.errors.some((e) => /can't be a commander/.test(e)));
  assert.ok(r.errors.some((e) => /outside the commander's colour identity/.test(e)));
  assert.ok(r.warnings.some((w) => /Black Lotus is banned/.test(w)));
});

test('a legendary Vehicle or Spacecraft with P/T can be a commander; one without P/T cannot', () => {
  const fake = { get: (r) => ({ v: { name: 'Ship', type: 'Legendary Artifact — Spacecraft', pt: ['5', '5'], identity: [] }, n: { name: 'Hull', type: 'Legendary Artifact — Spacecraft', identity: [] } }[r]) };
  const mk = (cmd) => ({ commander: cmd, main: [], sideboard: [] });
  const errs = (cmd) => checkDeck(mk(cmd), MODES.commander, fake).errors.filter((e) => /commander/.test(e));
  assert.deepEqual(errs('v'), []);
  assert.match(errs('n')[0], /can't be a commander/);
});

test('export writes the standard text format back, commander first', () => {
  const d = cleanDeck({ name: 'c', format: 'commander', commander: ref("Atraxa, Praetors' Voice"), main: [{ card: ref('Island'), qty: 99, name: 'Island' }], sideboard: [] });
  assert.equal(exportDeckText(d, (r) => db.get(r).name), "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n99 Island\n");
  const back = resolveDeck(parseDeckText(exportDeckText(d, (r) => db.get(r).name)), db);
  assert.equal(back.commander, d.commander); assert.deepEqual(back.main, d.main);
});

test('the store saves, lists, bumps the version on edit, guards ownership and deletes', () => {
  const saved = saveDeck(deck60(), { owner: 'mitchell' });
  assert.match(saved.id, /^burn-[0-9a-f]{6}$/);
  assert.equal(saved.version, 1); assert.equal(saved.owner, 'mitchell');
  const edited = saveDeck({ ...saved, name: 'Burn 2' }, { id: saved.id, owner: 'mitchell' });
  assert.equal(edited.version, 2); assert.equal(readDeck(saved.id).name, 'Burn 2');
  assert.throws(() => saveDeck(saved, { id: saved.id, owner: 'sam' }), /owner/);
  assert.equal(listDecks().find((d) => d.id === saved.id).cards, 60);
  assert.throws(() => saveDeck(saved, { id: saved.id, create: true }), /taken/);
  assert.equal(readDeck('../../etc/passwd'), null);
  deleteDeck(saved.id);
  assert.equal(readDeck(saved.id), null);
});
