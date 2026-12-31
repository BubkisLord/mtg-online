// The second round of drafter templates and the engine pieces under them: surveil, Path of Ancestry's
// scry, modal spells, "Sacrifice a creature" costs, cost reductions by type, Fog, enters-with-counters
// (X too), attack taxes, the Map / Blood / Junk / Vibranium tokens, token copies, and what the card
// preview is told about how much of a card runs.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { draftScript } from '../server/cards/drafter.js';
import { scriptInfo } from '../server/cards/status.js';
import { characteristics } from '../server/game/layers.js';

const NAMES = ['Abrade', 'Goblin Bombardment', 'Viscera Seer', 'Etherium Sculptor', 'Fog', 'Walking Ballista', 'Propaganda', 'Cackling Counterpart', 'Bloodtithe Harvester', 'Break Down', 'Ornithopter', 'Consider', 'Dragonspeaker Shaman', 'Goblin Warchief', "Shuri's Fabricator", 'Spyglass Siren', 'Elvish Mystic', 'Goblin Guide', 'Path of Ancestry', 'Lightning Bolt', 'Grizzly Bears', 'Serra Angel'];
const T = table(Object.fromEntries(NAMES.map((n) => [n, 2]).concat([['Plains', 10], ['Island', 10], ['Mountain', 10], ['Forest', 10]])));
const { playing, zone, obj, toHand, put, lands, cast, resolveAll, choiceOf, life, tokens, abilities, throwsGame, db } = T;
const untapAll = (g, pid) => g.act(pid, { type: 'untapAll' });

test('the new wording drafts: surveil, modes, sacrifice costs, reductions, Fog, counters, taxes, copies', () => {
  const card = (name, type, text) => ({ name, type, text, layout: 'normal' });
  assert.deepEqual(draftScript(card('Sight Test', 'Sorcery', 'Surveil 2. Draw a card.')).spell[0].do, [{ surveil: 2 }, { draw: 1 }]);
  const abrade = draftScript(db.named('Abrade'));
  assert.deepEqual(abrade.modes.map((m) => [m.target, m.do]), [['creature', [{ damage: 3 }]], ['artifact', [{ destroy: true }]]]);
  assert.equal(draftScript(card('Mode Test', 'Instant', 'Choose one —\n• Draw a card.\n• Tap target creature and frobnicate it.')), null, 'every mode must be understood');
  assert.deepEqual(draftScript(db.named('Goblin Bombardment')).activated[0].sacrificeCost, 'creature.you');
  assert.deepEqual(draftScript(db.named('Dragonspeaker Shaman')).static, [{ costLess: 2, spells: 'Dragon' }]);
  assert.deepEqual(draftScript(db.named('Goblin Warchief')).static, [{ costLess: 1, spells: 'Goblin' }, { grant: ['haste'], filter: 'creature.you.Goblin' }]);
  assert.deepEqual(draftScript(db.named('Fog')).spell[0].do, [{ preventCombatDamage: true }]);
  assert.deepEqual(draftScript(card('Ox Test', 'Creature — Ox', 'This creature enters with two +1/+1 counters on it.')).entersWith, { '+1/+1': 2 });
  assert.deepEqual(draftScript(db.named('Walking Ballista')).entersWith, { '+1/+1': 'X' });
  assert.deepEqual(draftScript(db.named('Propaganda')).static, [{ attackTax: 2 }]);
  assert.deepEqual(draftScript(db.named('Cackling Counterpart')).spell[0], { do: [{ copyToken: 1 }], target: 'creature.you' });
  assert.deepEqual(draftScript(card('Junk Test', 'Sorcery', 'Exile the top card of your library. You may play that card this turn.')).spell[0].do, [{ impulse: 1 }]);
});

test('the preview is told how much runs, whether it was read from the text, and the lines left by hand', () => {
  const h = scriptInfo({ layout: 'normal', name: 'Half Test', type: 'Artifact', text: 'When this artifact enters, draw a card.\n{6}, {T}: Return target artifact card from outside the game to the moon.' }); // (a made-up card: the real ones get scripts)
  assert.equal(h.status, 'partial');
  assert.equal(h.drafted, true);
  assert.ok(h.manual.some((l) => /^\{6\}, \{T\}: Return target artifact card/.test(l)), 'the line it can\'t run');
  assert.deepEqual(scriptInfo(db.named('Grizzly Bears')), { status: 'full' });
});

test('surveil: the look sends cards to the graveyard, not the bottom', () => {
  const tdb = T.db;
  const consider = tdb.named('Consider');
  const was = consider.text;
  consider.text = 'Surveil 2.';
  try {
    const { g, a } = playing();
    lands(g, a.id, 'Island');
    cast(g, a.id, 'Consider');
    resolveAll(g);
    const peek = g.playerById(a.id).peek;
    assert.equal(peek.reason, 'surveil');
    throwsGame(() => g.act(a.id, { type: 'peekDone', bottom: [peek.uids[0]] }), /graveyard/);
    const yard = zone(g, a.id, 'graveyard').length;
    g.act(a.id, { type: 'peekDone', graveyard: [peek.uids[0]], top: [peek.uids[1]] });
    resolveAll(g);
    assert.equal(zone(g, a.id, 'graveyard').length, yard + 2, 'the surveilled card and the spell');
  } finally { consider.text = was; }
});

test("Path of Ancestry: its mana casting a creature that shares a type with your commander scries 1", () => {
  const { g, a } = playing();
  const cmd = [...zone(g, a.id, 'library'), ...zone(g, a.id, 'hand')].find((u) => obj(g, u).card === T.ref('Goblin Warchief'));
  obj(g, cmd).isCommander = true;
  const path = put(g, a.id, 'Path of Ancestry');
  obj(g, path).tapped = false;
  const guide = toHand(g, a.id, 'Goblin Guide');
  g.act(a.id, { type: 'tap', uid: path, mana: 'R' });
  g.act(a.id, { type: 'cast', uid: guide });
  resolveAll(g);
  const peek = g.playerById(a.id).peek;
  assert.ok(peek?.resume && peek.reason === 'scry', 'scry 1 from the Path');
  g.act(a.id, { type: 'peekDone', top: peek.uids });
  resolveAll(g);
  // a Bear shares no type with a Goblin commander: no scry
  untapAll(g, a.id);
  lands(g, a.id, 'Forest');
  g.act(a.id, { type: 'tap', uid: path, mana: 'G' });
  cast(g, a.id, 'Grizzly Bears');
  resolveAll(g);
  assert.ok(!g.playerById(a.id).peek);
});

test('a modal spell: the mode is chosen on cast, and its targets are that mode\'s', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const bears = put(g, b.id, 'Grizzly Bears');
  const thopter = put(g, b.id, 'Ornithopter');
  const uid = toHand(g, a.id, 'Abrade');
  const f = g.stateFor(a.id).mana.castable[uid][0];
  assert.deepEqual(f.modes.map((m) => [m.ok, m.targets.legal.includes(bears), m.targets.legal.includes(thopter)]), [[true, true, true], [true, false, true]]);
  throwsGame(() => g.act(a.id, { type: 'cast', uid, targets: [bears] }), /mode/);
  g.act(a.id, { type: 'cast', uid, modes: [0], targets: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears), undefined, '3 damage: the Bears die');
  cast(g, a.id, 'Abrade', { modes: [1], targets: [thopter] });
  resolveAll(g);
  assert.ok(!g.zones.battlefield.includes(thopter), 'the artifact is destroyed');
});

test('"Sacrifice a creature" costs: chosen on activation, and only what the filter allows', () => {
  const { g, a, b } = playing();
  const bomb = put(g, a.id, 'Goblin Bombardment');
  const bears = put(g, a.id, 'Grizzly Bears');
  const ab = abilities(g, a.id, bomb)[0];
  assert.deepEqual(ab.sacrifice, [bears]);
  throwsGame(() => g.act(a.id, { type: 'activate', uid: bomb, index: 0, targets: [b.id] }), /sacrifice/);
  const before = life(g, b);
  g.act(a.id, { type: 'activate', uid: bomb, index: 0, targets: [b.id], sacrifice: bears });
  resolveAll(g);
  assert.equal(life(g, b), before - 1);
  assert.equal(abilities(g, a.id, bomb)[0].ok, false, 'nothing left to sacrifice');
});

test('cost reductions by type; Walking Ballista enters with X counters', () => {
  const { g, a } = playing();
  put(g, a.id, 'Etherium Sculptor');
  lands(g, a.id, 'Island', 'Island', 'Island');
  // {X}{X} with X = 2 is {4}; an artifact spell costs {1} less: three lands pay it
  cast(g, a.id, 'Walking Ballista', { x: 2 });
  resolveAll(g);
  const wb = g.zones.battlefield.map((u) => obj(g, u)).find((o) => o.card === T.ref('Walking Ballista'));
  assert.equal(wb.counters['+1/+1'], 2);
  assert.equal(characteristics(g, wb).power, 2);
});

test('Fog prevents the combat damage of the turn; Propaganda makes attackers pay', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Grizzly Bears');
  const bears = g.zones.battlefield.find((u) => obj(g, u).card === T.ref('Grizzly Bears'));
  put(g, b.id, 'Propaganda');
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  throwsGame(() => g.act(a.id, { type: 'declareAttackers' }), /\{2\}/);
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  g.act(a.id, { type: 'declareAttackers' });
  assert.equal(zone(g, a.id, 'hand').length >= 0 && g.zones.battlefield.filter((u) => obj(g, u).controller === a.id && obj(g, u).tapped && /Land/.test(characteristics(g, obj(g, u)).type)).length, 2, 'two lands tapped for the tax');
  // b casts Fog before damage
  const { g: g2, a: a2, b: b2 } = playing();
  const atk = put(g2, a2.id, 'Grizzly Bears');
  lands(g2, b2.id, 'Forest');
  g2.act(b2.id, { type: 'cast', uid: toHand(g2, b2.id, 'Fog') });
  resolveAll(g2);
  g2.act(a2.id, { type: 'nextStep', to: 'attackers' });
  g2.act(a2.id, { type: 'attack', uid: atk, target: b2.id });
  g2.act(a2.id, { type: 'declareAttackers' });
  resolveAll(g2);
  g2.act(b2.id, { type: 'declareBlockers' });
  resolveAll(g2);
  const before = life(g2, b2);
  g2.act(a2.id, { type: 'combatDamage' });
  assert.equal(life(g2, b2), before, 'no combat damage');
});

test('Map: explore; Blood: discard a card to draw; Junk: play the exiled card this turn', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Island', 'Island');
  put(g, a.id, 'Spyglass Siren');
  resolveAll(g);
  const map = tokens(g, 'Map')[0];
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'activate', uid: map.uid, index: 0, targets: [bears] });
  resolveAll(g);
  const ch = choiceOf(g, a.id);
  if (ch) { g.act(a.id, { type: 'choose', id: ch.id, values: ['graveyard'] }); resolveAll(g); assert.equal(obj(g, bears).counters['+1/+1'], 1); }
  else assert.ok(!obj(g, bears).counters['+1/+1'], 'a land: to hand, no counter');
  // Blood
  put(g, a.id, 'Bloodtithe Harvester');
  resolveAll(g);
  const blood = tokens(g, 'Blood')[0];
  const ab = abilities(g, a.id, blood.uid)[0];
  assert.ok(ab.discard.length > 0);
  const hand = zone(g, a.id, 'hand').length;
  throwsGame(() => g.act(a.id, { type: 'activate', uid: blood.uid, index: 0 }), /discard/);
  g.act(a.id, { type: 'activate', uid: blood.uid, index: 0, discard: ab.discard[0] });
  resolveAll(g);
  assert.equal(zone(g, a.id, 'hand').length, hand, 'one discarded, one drawn');
  // Junk
  untapAll(g, a.id);
  const thopter = put(g, b.id, 'Ornithopter');
  cast(g, a.id, 'Break Down', { targets: [thopter] });
  resolveAll(g);
  const junk = tokens(g, 'Junk')[0];
  g.act(a.id, { type: 'activate', uid: junk.uid, index: 0 });
  resolveAll(g);
  const ex = g.zones.exile.map((u) => obj(g, u)).find((o) => o.playableBy?.pid === a.id);
  assert.ok(ex, 'exiled and playable');
  const land = /\bLand\b/.test(g.card(ex.card)?.type || '');
  if (!land) assert.ok(g.stateFor(a.id).mana.castable[ex.uid], 'castable from exile this turn');
});

test('Vibranium mana casts only artifact spells; a token copy is the creature it copies', () => {
  const { g, a } = playing();
  put(g, a.id, "Shuri's Fabricator");
  resolveAll(g);
  const vib = tokens(g, 'Vibranium');
  assert.equal(vib.length, 2);
  assert.ok(vib.every((o) => o.tapped));
  untapAll(g, a.id);
  throwsGame(() => cast(g, a.id, 'Grizzly Bears'), /mana/);
  cast(g, a.id, 'Walking Ballista', { x: 1 });
  resolveAll(g);
  assert.equal(tokens(g, 'Vibranium').filter((o) => o.tapped).length, 2, 'the artifact spell used them');
  // Cackling Counterpart
  const { g: g2, a: a2 } = playing();
  lands(g2, a2.id, 'Island', 'Island', 'Island');
  const bears = put(g2, a2.id, 'Grizzly Bears');
  cast(g2, a2.id, 'Cackling Counterpart', { targets: [bears] });
  resolveAll(g2);
  const copy = g2.zones.battlefield.map((u) => obj(g2, u)).find((o) => o.token && o.uid !== bears);
  assert.ok(copy);
  const c = characteristics(g2, copy);
  assert.deepEqual([c.name, c.power, c.toughness, copy.card], ['Grizzly Bears', 2, 2, obj(g2, bears).card]);
});

test('keywords by hand until end of turn: the rules use them, other changes stay, and they wear off', () => {
  const { g, a, b } = playing();
  const bears = put(g, a.id, 'Grizzly Bears');
  const wall = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'pt', uid: bears, pt: [3, 3] });
  g.act(a.id, { type: 'keywords', uid: bears, keywords: ['Flying', 'menace', 'flying'] });
  assert.deepEqual(obj(g, bears).temp.keywords, ['flying', 'menace']);
  assert.deepEqual(obj(g, bears).temp.pt, [3, 3], 'the P/T change stays');
  assert.ok(characteristics(g, obj(g, bears)).keywords.has('flying'));
  throwsGame(() => g.act(a.id, { type: 'keywords', uid: bears, keywords: 'flying' }), /list/);
  // a flier can't be blocked by a creature without flying or reach
  g.act(a.id, { type: 'nextStep', to: 'attackers' });
  g.act(a.id, { type: 'attack', uid: bears, target: b.id });
  g.act(a.id, { type: 'declareAttackers' });
  resolveAll(g);
  throwsGame(() => g.act(b.id, { type: 'block', uid: wall, attacker: bears }));
  g.act(b.id, { type: 'declareBlockers' });
  resolveAll(g);
  g.act(a.id, { type: 'combatDamage' });
  for (let i = 0; i < 20 && g.turn.active === a.id; i++) { resolveAll(g); if (g.turn.active === a.id) g.act(a.id, { type: g.turn.step === 'cleanup' ? 'endTurn' : 'nextStep' }); }
  assert.deepEqual(obj(g, bears).temp.keywords, [], 'gone at end of turn');
});
