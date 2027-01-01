// The small helpers behind the screens: what they say and how they lay things out (the screens themselves are in scripts/smoke.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS } from '../server/game/zones.js';
import { laneOrder } from '../public/table/lanes.js';

// the modules below listen to the window as they load
globalThis.addEventListener ??= () => {};
globalThis.window ??= globalThis;
globalThis.document ??= { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, documentElement: { style: { setProperty() {} }, classList: { toggle() {} }, dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { wonText, deckTag, sinceText } = await import('../public/library.js');
const { groupedCards, sortedCards } = await import('../public/decks.js');
const { halves } = await import('../public/editor.js');
const { wordDiff } = await import('../public/reviews.js');
const { stackAt } = await import('../public/preview.js');
const { raiseAt } = await import('../public/kit.js');
const { KEY_ACTIONS, DEFAULTS } = await import('../public/settings.js');
const { PHASES, LADDER_LABEL } = await import('../public/table/table-panels.js');

test('the phase list holds every step once, in order, and each has a name', () => {
  assert.deepEqual(PHASES.map(([name]) => name), ['Start', 'Main 1', 'Combat', 'Main 2', 'End']);
  const steps = PHASES.flatMap(([, list]) => list);
  assert.deepEqual(steps, STEPS.filter((s) => steps.includes(s)));
  for (const s of STEPS) assert.ok(steps.includes(s), `${s} is in no phase`);
  for (const s of steps) assert.ok(LADDER_LABEL[s], `${s} has no name`);
});

test('every shortcut has a key of its own, and C counters', () => {
  assert.equal(DEFAULTS.keybinds.counter, 'C');
  const keys = KEY_ACTIONS.map((a) => a.def);
  assert.equal(new Set(keys).size, keys.length);
});

test('keyword popups stack up: each keeps its title in sight, and the newest stays on the screen', () => {
  assert.deepEqual(stackAt({ n: 1, h: 200, top: 100, vh: 800, margin: 10 }), { peeks: 0, max: 780, top: 100 });
  const three = stackAt({ n: 3, h: 200, top: 100, vh: 800, margin: 10 });
  assert.equal(three.peeks, 2); assert.equal(three.top, 100);
  // low on the screen the whole stack moves up
  const low = stackAt({ n: 3, h: 300, top: 700, vh: 800, margin: 10 }), title = (780 - three.max) / 2;
  assert.equal(low.top, 800 - 10 - 2 * title - 300);
  // too many for the screen: the oldest titles go, never the newest popup
  const many = stackAt({ n: 60, h: 400, top: 100, vh: 800, margin: 10 });
  assert.ok(many.peeks < 59 && many.peeks > 0); assert.equal(many.top, 10); assert.ok(many.max >= 200);
});

test('a deck says how it has done, and what it is waiting for', () => {
  assert.equal(wonText({ finished: 21, wins: 14, plays: 25 }), 'Won 14 of 21');
  assert.equal(wonText({ plays: 1 }), 'Played once');
  assert.equal(wonText({ plays: 3 }), 'Played 3 times');
  assert.equal(wonText({}), '');
  assert.equal(deckTag({ mine: true, cards: 60, approval: { status: 'in-review', of: 3, done: 1 } })[0], 'Waiting for 2 friends');
  assert.equal(deckTag({ cards: 60, approval: { status: 'in-review', of: 3, done: 1, waiting: true } })[0], 'Waiting for you');
  assert.deepEqual(deckTag({ mine: true, cards: 60, approval: { status: 'changes' } }), ['Changes asked for', 'warn']);
  assert.equal(deckTag({ mine: true, cards: 41 })[0], 'Draft');
  assert.equal(deckTag({ mine: true, cards: 60, format: 'commander' })[0], 'Draft');
  assert.equal(deckTag({ mine: true, cards: 60 })[0], '');
  assert.equal(deckTag({ cards: 41 })[0], ''); // somebody else's: not mine to finish
});

test('how long ago counts days by the calendar', () => {
  const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getTime(); };
  assert.equal(sinceText(Date.now()), 'today');
  assert.equal(sinceText(ago(1)), 'yesterday');
  assert.equal(sinceText(ago(12)), '12 days ago');
  assert.match(sinceText(ago(40)), /^on /);
});

test('a deck list goes in groups, by mana value and then name', () => {
  const cards = { a: { name: 'Zealot', type: 'Creature — Human', mv: 1 }, b: { name: 'Bears', type: 'Creature — Bear', mv: 2 }, c: { name: 'Bolt', type: 'Instant', mv: 1 }, d: { name: 'Forest', type: 'Basic Land — Forest', mv: 0 }, e: { name: 'Arbor', type: 'Land Creature — Forest Dryad', mv: 0 }, f: { name: 'Ants', type: 'Creature — Insect', mv: 2 } };
  const groups = groupedCards(Object.keys(cards).map((card) => ({ card, qty: 1 })), (r) => cards[r]);
  assert.deepEqual(groups.map((g) => [g.title, g.list.map((e) => cards[e.card].name)]), [['Creatures', ['Zealot', 'Ants', 'Bears']], ['Spells', ['Bolt']], ['Lands', ['Arbor', 'Forest']]]);
  assert.deepEqual(groupedCards([], () => null), []);
});

test('the card editor reads a line in two halves', () => {
  assert.deepEqual(halves('When Smoke Puff enters, draw a card.', 'Smoke Puff'), ['When Smoke Puff enters', 'Draw a card']);
  assert.deepEqual(halves('When Krenko, Mob Boss attacks, you gain 2 life.', 'Krenko, Mob Boss'), ['When Krenko, Mob Boss attacks', 'You gain 2 life']); // the comma in its name isn't the line's
  assert.deepEqual(halves('{T}: Add {G}.'), ['{T}', 'Add {G}']);
  assert.deepEqual(halves('Flying'), ['Flying', 'Keyword']);
  assert.deepEqual(halves('Draw two cards.'), ['Draw two cards.', '']);
});

test('a changed line shows what went and what came', () => {
  assert.deepEqual(wordDiff('Draw a card.', 'Draw a card.'), [['same', 'Draw a card.']]);
  assert.deepEqual(wordDiff('Draw a card.', 'Draw two cards.'), [['same', 'Draw '], ['del', 'a card.'], ['ins', 'two cards.']]);
  assert.deepEqual(wordDiff('', 'Flying').filter(([, t]) => t), [['ins', 'Flying']]);
  const [from, to] = ['Deal 2 damage to any target.', 'Deal 3 damage to any target. Draw a card.'], d = wordDiff(from, to);
  assert.equal(d.filter(([k]) => k !== 'ins').map(([, t]) => t).join(''), from);
  assert.equal(d.filter(([k]) => k !== 'del').map(([, t]) => t).join(''), to);
});

test('attack lines to several players are ordered to cross as little as they can', () => {
  const g = (to, ...from) => { const xs = [to, ...from]; return { end: { x: to }, from: from.map((x) => ({ x })), lo: Math.min(...xs), hi: Math.max(...xs) }; };
  assert.deepEqual(laneOrder([g(100, 300)]), [0]);
  // B (600 to 400) above would meet both A's card at 900 to 500 and A's arrow; A above meets neither
  assert.deepEqual(laneOrder([g(500, 900), g(400, 600)]), [0, 1]);
  assert.deepEqual(laneOrder([g(400, 600), g(500, 900)]), [1, 0]);
  assert.deepEqual([...laneOrder([g(1, 9), g(2, 8), g(3, 7), g(4, 6)])].sort((a, b) => a - b), [0, 1, 2, 3]);
});

test('a fanned card rises inside its panel and the others step aside', () => {
  const box = { left: -400, right: 340, top: -28, bottom: 260 }, at = (i) => raiseAt({ n: 3, i, fw: 174, step: 134, box });
  for (const i of [0, 1, 2]) {
    const c = at(i);
    assert.ok(c.scale > 1.08 && c.scale <= 1.36);
    assert.ok(c.y - c.halfH >= box.top - 0.01 && c.y + c.halfH <= box.bottom + 0.01 && c.x - c.halfW >= box.left - 0.01 && c.x + c.halfW <= box.right + 0.01, `card ${i} stays inside`);
    c.aside.forEach((x, j) => assert.equal(Math.sign(x), Math.sign(j - i)));
  }
  assert.equal(raiseAt({ n: 5, i: 2, fw: 200, step: 98, box: { left: -900, right: 900, top: -900, bottom: 900 } }).scale, 1.36); // plenty of room: as at the table
});

test('a deck’s cards are found by name, type or rules text, and sorted four ways', () => {
  const db = {
    bolt: { name: 'Lightning Bolt', type: 'Instant', mv: 1, colors: ['R'], text: 'Lightning Bolt deals 3 damage to any target.' },
    elf: { name: 'Llanowar Elves', type: 'Creature — Elf Druid', mv: 1, colors: ['G'], text: '{T}: Add {G}.' },
    grima: { name: 'Gríma, Saruman’s Footman', type: 'Legendary Creature — Human Advisor', mv: 4, colors: ['U', 'B'], text: 'Gríma can’t be blocked.' },
    ring: { name: 'Sol Ring', type: 'Artifact', mv: 1, colors: [], text: '{T}: Add {C}{C}.' },
    forest: { name: 'Forest', type: 'Basic Land — Forest', mv: 0, colors: [] },
  };
  const list = ['forest', 'ring', 'grima', 'elf', 'bolt'].map((card) => ({ card, qty: 1 })), of = (r) => db[r];
  const view = (o) => sortedCards(list, of, o).map((g) => `${g.title}: ${g.list.map((e) => e.card).join(' ')}`);
  assert.deepEqual(view(), ['Creatures: elf grima', 'Instants: bolt', 'Artifacts: ring', 'Lands: forest']);
  assert.deepEqual(view({ sort: 'cost' }), ['1 mana: bolt elf ring', '4 mana: grima', 'Lands: forest']);
  assert.deepEqual(view({ sort: 'colour' }), ['Red: bolt', 'Green: elf', 'More than one colour: grima', 'Colourless: ring', 'Lands: forest']);
  assert.deepEqual(view({ sort: 'name' }), [': forest grima bolt elf ring']);
  assert.deepEqual(view({ q: 'grima' }), ['Creatures: grima']);
  assert.deepEqual(view({ q: 'elf creature' }), ['Creatures: elf']);
  assert.deepEqual(view({ q: 'damage' }), ['Instants: bolt']);
  assert.deepEqual(view({ q: 'nothing here' }), []);
});

test('“No blocks” and “No attack” take the big button only when nothing of mine could block or attack', async () => {
  const { installCombat } = await import('../public/table/table-combat.js');
  const bear = { name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', keywords: [] }, land = { name: 'Forest', type: 'Basic Land — Forest', keywords: [] };
  const can = (mine, blockWhy = {}) => {
    const objects = Object.fromEntries(mine.map((o, i) => [`o${i}`, { uid: `o${i}`, controller: 'me', card: 'bear', counters: {}, temp: {}, ...o }])), tp = {};
    installCombat(tp, { ctx: { me: 'me', state: { players: [], cards: { bear, land }, objects, zones: { battlefield: Object.keys(objects) }, mana: { blockWhy } } }, el: {}, root: {}, ui: {} });
    return [tp.canAttackAny(), tp.canBlockAny()];
  };
  assert.deepEqual(can([]), [false, false]);
  assert.deepEqual(can([{ card: 'land' }, { controller: 'them' }]), [false, false]);
  assert.deepEqual(can([{}]), [true, true]);
  assert.deepEqual(can([{ tapped: true }], { o0: { why: 'it is tapped' } }), [false, false]);
  assert.deepEqual(can([{ summoningSick: true }]), [false, true]); // just played: it can block
  assert.deepEqual(can([{}], { o0: { by: { x: 'x has flying' } } }), [true, true]); // one attacker it can't block, another it can
  assert.deepEqual(can([{ faceDown: true, card: null }]), [true, true]); // a face-down creature counts
});

test('what is chosen glides from where it was to where it is', async () => {
  const { glideFrames } = await import('../public/glide.js');
  const from = { x: 0, y: 3, w: 40, h: 38 }, to = { x: 100, y: 3, w: 60, h: 38 };
  assert.deepEqual(glideFrames(from, to), [{ transform: 'translate(-100px, 0px)', width: '40px', height: '38px' }, { transform: 'translate(0px, 0px)', width: '60px', height: '38px' }]);
  for (const [a, b] of [[from, to], [to, from]]) { // the line stretches on the way, never past either end
    const [start, mid, end] = glideFrames(a, b, true), x = (f) => parseFloat(f.transform.slice(10)) + b.x, r = (f) => x(f) + parseFloat(f.width);
    assert.deepEqual([x(start), r(start), x(end), r(end)], [a.x, a.x + a.w, b.x, b.x + b.w]);
    assert.ok(x(mid) >= 0 && r(mid) <= 160 && parseFloat(mid.width) > 60);
  }
});
