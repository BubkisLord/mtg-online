// The words in the table's sidebar (public/table/say.js): combat worked out ahead, what a spell does, the log read as "you".
import test from 'node:test';
import assert from 'node:assert/strict';
import { combatAhead, combatWords, damageAhead, fight, spellDamage, stackWords, logWords, handWords } from '../public/table/say.js';

const cards = {
  angel: { name: 'Serra Angel', type: 'Creature — Angel', pt: [4, 4], keywords: ['Flying', 'Vigilance'], text: 'Flying, vigilance' },
  knight: { name: 'Attended Knight', type: 'Creature — Human Knight', pt: [2, 2], keywords: ['First strike'], text: 'First strike' },
  guide: { name: 'Goblin Guide', type: 'Creature — Goblin Scout', pt: [2, 2], keywords: ['Haste'], text: 'Haste' },
  swift: { name: 'Monastery Swiftspear', type: 'Creature — Human Monk', pt: [1, 2], keywords: [], text: '' },
  rhino: { name: 'Big Rhino', type: 'Creature — Rhino', pt: [5, 5], keywords: ['Trample'], text: 'Trample' },
  snake: { name: 'Small Snake', type: 'Creature — Snake', pt: [1, 1], keywords: ['Deathtouch'], text: 'Deathtouch' },
  bolt: { name: 'Lightning Bolt', type: 'Instant', text: 'Lightning Bolt deals 3 damage to any target.' },
  counter: { name: 'Counterspell', type: 'Instant', text: 'Counter target spell.' },
  path: { name: 'Path to Exile', type: 'Instant', text: 'Exile target creature. Its controller may search…' },
  land: { name: 'Plains', type: 'Basic Land — Plains' },
};
function table({ active = 'me', step = 'attackers', objs = [], combat = {} } = {}) {
  const objects = Object.fromEntries(objs.map((o) => [o.uid, o]));
  return { phase: 'playing', turn: { number: 7, active, step }, combat: { declared: false, defenders: [active === 'me' ? 'ro' : 'me'], ...combat }, cards, objects, zones: { battlefield: objs.map((o) => o.uid), stack: [] },
    players: [{ id: 'me', name: 'Mitchell', life: 18, commanderDamage: { 'cmd-ro-0': 10 } }, { id: 'ro', name: 'Rowan', life: 14, commanderDamage: {} }] };
}
const obj = (uid, card, controller, x = {}) => ({ uid, card, controller, ...x });

test('an attack is worked out before it is sent: life left, and why it gets through', () => {
  const st = table({ objs: [obj('a', 'angel', 'me', { attacking: 'ro' }), obj('g', 'guide', 'ro')] });
  const w = combatWords(st, 'me');
  assert.equal(w.title, 'Your attack on Rowan');
  assert.deepEqual([w.life, w.after], [14, 10]);
  assert.match(w.text, /If nobody blocks\. Serra Angel flies, and Rowan has no flyers\./);
  assert.match(w.hint, /stays untapped/);
  assert.equal(damageAhead(st).get('ro'), 4);
});

test('with nothing picked it says to pick attackers, and outside combat it says nothing', () => {
  assert.equal(combatWords(table({ objs: [obj('a', 'angel', 'me')] }), 'me').pick, true);
  assert.equal(combatWords({ ...table(), turn: { active: 'me', step: 'main1' } }, 'me'), null);
  assert.equal(damageAhead({ ...table(), combat: null }).size, 0);
});

test('blocks: who survives, and who gets through', () => {
  const st = table({ active: 'ro', step: 'blockers', combat: { declared: true }, objs: [obj('g', 'guide', 'ro', { attacking: 'me' }), obj('s', 'swift', 'ro', { attacking: 'me' }), obj('k', 'knight', 'me', { blocking: 'g' })] });
  const w = combatWords(st, 'me');
  assert.equal(w.title, 'Rowan attacks you');
  assert.deepEqual([w.life, w.after], [18, 17]);
  assert.equal(w.text, 'Attended Knight blocks Goblin Guide and kills it. Monastery Swiftspear gets through.');
  assert.match(w.hint, /Click your creature/);
});

test('first strike, trample, deathtouch and double blocks', () => {
  const st = table({ objs: [obj('r', 'rhino', 'me'), obj('k', 'knight', 'ro'), obj('s', 'snake', 'ro'), obj('g', 'guide', 'ro')] });
  const o = st.objects;
  assert.deepEqual(fight(st, o.r, [o.k]), { attackerDies: false, dead: ['k'], through: 3 });
  assert.deepEqual(fight(st, o.r, [o.s]), { attackerDies: true, dead: ['s'], through: 4 });
  assert.deepEqual(fight(st, o.g, [o.k]), { attackerDies: true, dead: [], through: 0 });
  assert.deepEqual(fight(st, o.r, [o.k, o.g]), { attackerDies: false, dead: ['k', 'g'], through: 1 });
});

test('commander damage is added up, and an attack on a planeswalker costs the player nothing', () => {
  const st = table({ active: 'ro', step: 'blockers', combat: { declared: true }, objs: [obj('c', 'rhino', 'ro', { attacking: 'me', isCommander: true, commanderId: 'cmd-ro-0' })] });
  assert.match(combatWords(st, 'me').text, /Big Rhino brings their commander damage on you to 15 of 21\./);
  const pw = table({ objs: [obj('a', 'angel', 'me', { attacking: 'ro', attackPerm: 'x' })] });
  assert.equal(combatAhead(pw)[0].damage, 0);
});

test('what the spell on top of the stack does, in a line', () => {
  const st = table({ objs: [obj('a', 'angel', 'me')] });
  const bolt = obj('b', 'bolt', 'ro', { targets: ['me'] });
  assert.equal(stackWords(st, bolt, 'me'), '3 damage to you');
  assert.deepEqual(spellDamage(st, bolt), { pid: 'me', n: 3 });
  assert.equal(stackWords(st, { ...bolt, targets: ['a'] }, 'me'), '3 damage to Serra Angel');
  assert.equal(spellDamage(st, { ...bolt, targets: ['a'] }), null);
  assert.equal(stackWords(st, obj('p', 'path', 'ro', { targets: ['a'] }), 'me'), 'Exiles Serra Angel');
  assert.equal(stackWords(st, obj('z', 'angel', 'ro'), 'me'), 'A 4/4 creature');
  st.objects.z = obj('z', 'angel', 'ro');
  assert.equal(stackWords(st, obj('q', 'counter', 'me', { targets: ['z'] }), 'me'), 'Counters Serra Angel');
});

test('the log in the reader’s words', () => {
  const st = table();
  const say = (text, me = 'me') => { const w = logWords(st, { text }, me); return [w.who, w.rest].filter(Boolean).join(' '); };
  assert.equal(say('Mitchell ended their turn.'), 'You ended your turn.');
  assert.equal(say('Mitchell has no cards left.'), 'You have no cards left.');
  assert.equal(say('Rowan attacked Mitchell with Goblin Guide.'), 'Rowan attacked you with Goblin Guide.');
  assert.equal(say('Mitchell’s Serra Angel dies.'), 'Your Serra Angel dies.');
  assert.equal(say('Goblin Guide deals 2 damage to Mitchell.'), 'Goblin Guide deals 2 damage to you.');
  assert.equal(say('Mitchell plays Island.'), 'You play Island.');
  assert.equal(say('Mitchell passes the turn.'), 'You pass the turn.');
  assert.equal(say('Mitchell chose to play: Mitchell plays first.'), 'You chose to play: you play first.');
  assert.equal(say('Mitchell chose to draw: Rowan plays first.'), 'You chose to draw: Rowan plays first.');
  assert.equal(say('Mitchell: Mitchell -1 life (19).'), 'You: −1 life (19).');
  assert.equal(say('Mitchell: Rowan -1 life (19).'), 'You: Rowan −1 life (19).');
  assert.equal(say('Mitchell took that back: “Mitchell: Mitchell -1 life (19)”'), 'You took that back: “you: −1 life (19)”');
  assert.equal(say('Mitchell drew a card.', null), 'Mitchell drew a card.');
});

test('an opening hand in a line', () => {
  assert.equal(handWords([cards.land, cards.land, cards.land, cards.angel, cards.bolt, cards.path, cards.guide]), 'Three lands, four spells');
  assert.equal(handWords([cards.land, cards.angel]), 'One land, one spell');
});
