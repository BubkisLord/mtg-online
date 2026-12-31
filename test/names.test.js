// Card names with awkward characters, through every way in: a pasted list, a collection file, a search (public/names.js, server/decks/text.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CardDB, nameInQuery } from '../server/scryfall/cards.js';
import { parseDeckText, resolveDeck, exportDeckText } from '../server/decks/text.js';
import { parseCollection, resolveCollection } from '../server/decks/collection-text.js';

// real names, as Scryfall spells them
const NAMES = ['Ratonhnhaké꞉ton', 'SP//dr, Piloted by Peni', 'Fire // Ice', "Lim-Dûl's Vault", 'Circle of Protection: Red', '"Ach! Hans, Run!"', 'Kongming, "Sleeping Dragon"', 'Hazmat Suit (Used)', 'Captain (Rank)',
  'Human—Time Lord Meta-Crisis', 'The Ultimate Nightmare of Wizards of the Coast® Customer Service', 'Borrowing 100,000 Arrows', '+2 Mace', 'X', 'Jötun Grunt', 'Troll of Khazad-dûm', "Urza's Saga", 'Who // What // When // Where // Why'];
const db = new CardDB({ cards: NAMES.map((name, i) => ({ id: `c${i}`, name, type: 'Card', text: 'Say “hello” — it’s fine.' })) });
const read = (line) => { const r = resolveDeck(parseDeckText(line), db); assert.deepEqual(r.unknown, [], line); const all = [...r.main, ...r.sideboard]; assert.equal(all.length, 1, line); assert.equal(all[0].qty, 1, line); return all[0].name; };

test('every awkward name is found in a pasted list, with and without its set', () => {
  for (const name of NAMES) for (const line of [`1 ${name}`, `1x ${name}`, `SB: 1 ${name}`, `1 ${name} (ABC) 123`, `1 ${name} [abc]`, `1x ${name} (ABC) 12 *F*`, name, exportDeckText({ main: [{ qty: 1, name }] })]) assert.equal(read(line), name);
});

test('typed on a keyboard, or tidied by a phone, it is the same name', () => {
  for (const [typed, name] of [['Ratonhnhaké:ton', 'Ratonhnhaké꞉ton'], ['ratonhnhake:ton', 'Ratonhnhaké꞉ton'], ['SP // dr, Piloted by Peni', 'SP//dr, Piloted by Peni'], ['Fire//Ice', 'Fire // Ice'], ['Lim‑Dul’s Vault', "Lim-Dûl's Vault"],
    ['“Ach! Hans, Run!”', '"Ach! Hans, Run!"'], ['Human-Time Lord Meta-Crisis', 'Human—Time Lord Meta-Crisis'], ['Urza`s Saga', "Urza's Saga"]]) assert.equal(read(`1 ${typed}`), name);
});

test('a collection file finds them too', () => {
  const csv = `Name,Quantity\n${[...NAMES, 'Ratonhnhaké:ton'].map((n) => `"${n.replace(/"/g, '""')}",1`).join('\n')}`;
  const got = resolveCollection(parseCollection(csv), db);
  assert.deepEqual(got.unknown, []);
  assert.equal(got.cards.c0, 2);
  assert.equal(Object.keys(got.cards).length, NAMES.length);
});

test('a search finds them, and knows a name with a colon from a filter', () => {
  for (const [q, name] of [['ratonhnhake:ton', NAMES[0]], ['Ratonhnhaké꞉ton', NAMES[0]], ['sp//dr', NAMES[1]], ['circle of protection: red', NAMES[4]]]) assert.deepEqual(db.search(q).map((c) => c.name), [name], q);
  assert.equal(nameInQuery('ratonhnhake:ton t:creature mv<=3 -goblin'), 'ratonhnhake:ton');
  assert.equal(nameInQuery('Circle of Protection: Red'), 'circle of protection: red');
  assert.equal(db.search('o:“say "hello”').length + db.search('o:“it’s fine”').length, NAMES.length, 'a phone’s curly quotes hold a phrase together');
});

test('a set code in either case is still taken off', () => {
  assert.deepEqual(parseDeckText('4 Bear (M10) 146\n2 Bear (m10)\n1 Bear [LEA]').main, [{ name: 'Bear', qty: 4 }, { name: 'Bear', qty: 2 }, { name: 'Bear', qty: 1 }]);
});
