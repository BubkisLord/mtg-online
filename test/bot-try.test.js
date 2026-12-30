// The bot tries a spell on a copy of the game before it casts it (server/game/bot-try.js): what it casts, what it keeps,
// and that a try changes nothing in the real game and sees nothing the bot can't.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { decide } from '../server/game/bot.js';
import { copyOf } from '../server/game/bot-try.js';

const EXTRA = [
  ['Rock Test', '{2}', 'Artifact', '{T}: Add {C}.'],
  ['Ramp Test', '{1}{G}', 'Sorcery', 'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.'],
  ['Squad Test', '{2}{W}', 'Sorcery', 'Create two 1/1 white Soldier creature tokens.'],
  ['Banner Test', '{1}{W}', 'Enchantment', 'Creatures you control get +1/+1.'],
  ['Wipe Test', '{2}{W}{W}', 'Sorcery', 'Destroy all creatures.'],
  ['Raise Test', '{1}{B}', 'Sorcery', 'Return target creature card from your graveyard to the battlefield.'],
  ['Shatter Test', '{1}{R}', 'Sorcery', 'Destroy target artifact.'],
  ['Rally Test', '{2}{R}', 'Sorcery', 'Creatures you control get +2/+0 until end of turn.'],
  ['Pain Test', '{1}{B}', 'Sorcery', 'You lose 5 life.'],
  ['Shield Test', '{1}{G}', 'Instant', 'Permanents you control gain hexproof and indestructible until end of turn.'],
  ['Walker Test', '{3}{W}', 'Legendary Planeswalker — Test', '+1: You gain 2 life.', '4'],
  ['Abjure Test', '{U}', 'Instant', 'As an additional cost to cast this spell, sacrifice a creature.\nCounter target spell.'],
  ['Tithe Test', '{W}', 'Creature — Angel', 'As long as this creature is attacking, creatures can\'t block unless their controller pays {1} for each of those creatures.', '1/1'],
  ['Bear Guy', '{1}{G}', 'Creature — Bear', '', '2/2'], ['Ogre Guy', '{4}{G}', 'Creature — Ogre', '', '5/5'],
];
const T = table(Object.fromEntries([...EXTRA.map(([n]) => [n, 3]), ['Plains', 5], ['Island', 4], ['Swamp', 4], ['Mountain', 4], ['Forest', 4]]), dbWith(EXTRA));
const { playing, put, lands, toHand, zone } = T;
const name = (g, u) => g.cardName(g.objects.get(u));
// a hand of just these, and seven lands of every colour
function holding(cards, { each = 2, foe = [], mine = [], yard = [], life } = {}) {
  const { g, a, b } = playing();
  for (const p of [a, b]) for (const u of [...zone(g, p.id, 'hand')]) g.act(p.id, { type: 'move', uid: u, to: 'library' });
  for (let i = 0; i < each; i++) lands(g, a.id, 'Plains', 'Swamp', 'Mountain', 'Forest');
  for (const n of mine) g.objects.get(put(g, a.id, n)).summoningSick = false;
  for (const n of foe) put(g, b.id, n);
  for (const n of yard) g.act(a.id, { type: 'move', uid: toHand(g, a.id, n), to: 'graveyard' });
  for (const n of cards) toHand(g, a.id, n);
  if (life) g.playerById(b.id).life = life;
  return { g, a, b };
}
// what the bot does until it leaves the main phase
function casts({ g, a, b }) {
  const out = [];
  for (let i = 0; i < 60 && g.turn.step === 'main1'; i++) {
    const p = [a, b].find((x) => decide(g, x.id)), act = p && decide(g, p.id);
    if (!act) { g.tick(g.priority.endsAt); continue; }
    if (act.type === 'cast') out.push([name(g, act.uid), ...(act.targets || []).map((t) => (g.objects.has(t) ? name(g, t) : t === a.id ? 'me' : 'them'))]);
    if (act.type === 'nextStep') break;
    g.act(p.id, act);
  }
  return out;
}

test('it casts what helps: mana, tokens, a team bonus, a planeswalker', () => {
  for (const [card, mine] of [['Rock Test', []], ['Ramp Test', []], ['Squad Test', []], ['Banner Test', ['Bear Guy', 'Ogre Guy']], ['Walker Test', []]]) assert.deepEqual(casts(holding([card], { mine, each: 1 })), [[card]], card);
});
test('mana first, while it is early', () => {
  assert.deepEqual(casts(holding(['Rock Test', 'Bear Guy'], { each: 1 })).map((c) => c[0]), ['Rock Test', 'Bear Guy']);
});
test('it leaves alone what would hurt it, or do nothing now', () => {
  assert.deepEqual(casts(holding(['Pain Test'])), []);
  assert.deepEqual(casts(holding(['Shield Test'], { mine: ['Ogre Guy'] })), [], 'kept for something to answer');
  assert.deepEqual(casts(holding(['Shatter Test'], { mine: ['Rock Test'] })), [], 'its own is the only artifact');
  assert.deepEqual(casts(holding(['Rally Test'])), [], 'no creatures');
});
test('it aims at what gains most: their artifact, its own best creature card', () => {
  assert.deepEqual(casts(holding(['Shatter Test'], { mine: ['Rock Test'], foe: ['Rock Test'] })), [['Shatter Test', 'Rock Test']]);
  const x = holding(['Shatter Test'], { mine: ['Rock Test'], foe: ['Rock Test'] });
  assert.equal(x.g.objects.get(decide(x.g, x.a.id).targets[0]).controller, x.b.id);
  assert.deepEqual(casts(holding(['Raise Test'], { yard: ['Bear Guy', 'Ogre Guy'] })), [['Raise Test', 'Ogre Guy']]);
});
test('a board wipe only when they lose more', () => {
  assert.deepEqual(casts(holding(['Wipe Test'], { foe: ['Ogre Guy', 'Ogre Guy', 'Bear Guy'] })), [['Wipe Test']]);
  assert.deepEqual(casts(holding(['Wipe Test'], { mine: ['Ogre Guy', 'Ogre Guy'], foe: ['Bear Guy'] })), []);
});
test('a spell for this turn is judged by the attack it leads to', () => {
  assert.deepEqual(casts(holding(['Rally Test'], { mine: ['Bear Guy', 'Bear Guy'], life: 8 })), [['Rally Test']], 'it wins the game');
});
test('a try changes nothing: not the game, its dice, or what a replay would draw', () => {
  const { g, a } = holding(['Squad Test', 'Raise Test', 'Ramp Test'], { yard: ['Ogre Guy'], foe: ['Bear Guy'] });
  const shot = () => JSON.stringify(g.toJSON());
  const was = shot(), counter = g.uidCounter, rng = g.rngState;
  assert.equal(decide(g, a.id).type, 'cast');
  assert.equal(shot(), was);
  assert.deepEqual([g.uidCounter, g.rngState], [counter, rng]);
  assert.deepEqual(decide(g, a.id), decide(g, a.id), 'and it says the same again');
});
test('the copy hides what the bot can\'t see', () => {
  const { g, a, b } = playing();
  const cards = (game, pid, z) => zone(game, pid, z).map((u) => game.objects.get(u).card);
  const { g: copy } = copyOf(g, a.id);
  assert.deepEqual(cards(copy, a.id, 'hand'), cards(g, a.id, 'hand'), 'its own hand is as it is');
  assert.notDeepEqual(cards(copy, a.id, 'library'), cards(g, a.id, 'library'));
  assert.notDeepEqual([...cards(copy, b.id, 'hand'), ...cards(copy, b.id, 'library')], [...cards(g, b.id, 'hand'), ...cards(g, b.id, 'library')]);
  assert.deepEqual([...cards(copy, b.id, 'hand'), ...cards(copy, b.id, 'library')].sort(), [...cards(g, b.id, 'hand'), ...cards(g, b.id, 'library')].sort(), 'the same cards, though');
});
test('a counterspell that costs a sacrifice is only cast with something to spare', () => {
  for (const spare of [false, true]) {
    const { g, a, b } = playing();
    lands(g, a.id, 'Island', 'Island'); lands(g, b.id, 'Forest', 'Forest', 'Forest');
    for (const u of [...zone(g, a.id, 'hand')]) g.act(a.id, { type: 'move', uid: u, to: 'library' });
    toHand(g, a.id, 'Abjure Test');
    if (spare) g.act(a.id, { type: 'token', name: 'Soldier', pt: [1, 1], colors: ['U'] });
    g.act(a.id, { type: 'endTurn' });
    for (let i = 0; i < 20 && g.turn.step !== 'main1'; i++) { if (g.priority) g.tick(g.priority.endsAt); else g.act(b.id, { type: 'nextStep' }); }
    g.act(b.id, { type: 'cast', uid: toHand(g, b.id, 'Bear Guy') });
    const act = decide(g, a.id);
    assert.equal(act?.type, spare ? 'cast' : 'pass');
    if (spare) { g.act(a.id, act); assert.ok(!g.zones.battlefield.some((u) => g.objects.get(u).token)); }
  }
});
test('blocks that cost mana: no more than it can pay for', () => {
  for (const n of [0, 1, 2]) {
    const { g, a, b } = playing();
    lands(g, b.id, ...Array(n).fill('Forest'));
    const foes = ['Tithe Test', 'Bear Guy', 'Bear Guy'].map((x) => put(g, a.id, x));
    for (const u of [...foes, put(g, b.id, 'Ogre Guy'), put(g, b.id, 'Ogre Guy'), put(g, b.id, 'Ogre Guy')]) g.objects.get(u).summoningSick = false;
    g.act(a.id, { type: 'nextStep', to: 'attackers' });
    for (const u of foes) g.act(a.id, { type: 'attack', uid: u, target: b.id });
    g.act(a.id, { type: 'declareAttackers' });
    while (g.priority) g.tick(g.priority.endsAt);
    for (let i = 0; i < 9 && !g.combat.blocksDone.includes(b.id); i++) g.act(b.id, decide(g, b.id));
    assert.equal(g.zones.battlefield.filter((u) => g.objects.get(u).blocking).length, n);
  }
});
