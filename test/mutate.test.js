// Mutate (game/mutate.js, 1 Jan 2027): a creature spell that goes over or under a creature you own, shown with Gemrazer's real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { castableFor } from '../server/game/mana.js';
import { stateFor } from '../server/game/view.js';

const { one, uidOf, toks, field, kill, names, grave, pt, has, alive, yes, myTurn } = loadedTable(['Gemrazer'], [
  ['Helm', '{2}', 'Artifact', ''], ['Ringer', '{2}', 'Artifact', ''], ['Bat', '{1}{B}', 'Creature — Bat', 'Flying\nWhenever this creature attacks, you gain 2 life.', '1/1', ['Flying']], ['Maker', '{W}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'], ['Squire', '{1}', 'Creature — Human Soldier', '', '1/1'],
]);
const side = (v, t) => (q) => (q.options.some((o) => o.value === v) ? [v] : t && q.options.some((o) => o.value === t) ? [t] : q.options.slice(0, q.min || 1).map((o) => o.value));
const mutate = (x, p, host, v, t) => { x.play(p, 'Gemrazer', { alt: 'mutate', targets: [host] }); yes(x, side(v, t)); };

test('over: it becomes Gemrazer with the other’s abilities, counters and place in combat, and its trigger destroys', () => {
  const { x, a, b } = one(['Gemrazer'], { lands: 12 });
  const bat = x.on(a, 'Bat'); x.o(bat).summoningSick = false; x.o(bat).counters['+1/+1'] = 1;
  const helm = x.on(b, 'Helm'); x.on(a, 'Squire');
  const u = uidOf(x, a, 'Gemrazer'), f = castableFor(x.g, a.id)[u][0]; assert.equal(f.alts.find((q) => q.alt === 'mutate').cost, '{1}{G}{G}');
  assert.deepEqual(stateFor(x.g, a.id).mana.castable[u][0].mutate.legal, [bat]); // not the Human
  assert.throws(() => x.g.act(a.id, { type: 'cast', uid: u, alt: 'mutate', targets: [field(x, a, 'Squire')[0]] }));
  mutate(x, a, bat, 'over', helm);
  assert.equal(x.ch(bat).name, 'Gemrazer'); assert.equal(pt(x, bat), '5/5'); assert.ok(['reach', 'trample', 'flying'].every((k) => has(x, bat, k))); assert.ok(!alive(x, helm)); assert.equal(x.g.zones.stack.length, 0);
  const l = a.id && x.g.playerById(a.id).life; x.attack(a, [bat], b); assert.equal(x.g.playerById(a.id).life, l + 2); x.hit(); // it could attack at once
  kill(x, a, bat); assert.deepEqual(names(x, a, 'graveyard').filter((n) => ['Gemrazer', 'Bat'].includes(n)).sort(), ['Bat', 'Gemrazer']);
});

test('under, twice, and onto a token: the top one shows, every Gemrazer triggers, and only cards go to the graveyard', () => {
  const { x, a, b } = one(['Gemrazer'], { lands: 16 });
  const bat = x.on(a, 'Bat'); x.on(b, 'Helm'); mutate(x, a, bat, 'under');
  assert.equal(x.ch(bat).name, 'Bat'); assert.equal(pt(x, bat), '1/1'); assert.deepEqual([...x.ch(bat).keywords].sort(), ['flying', 'mutate', 'reach', 'trample']); assert.equal(field(x, b, 'Helm').length, 0);
  x.on(b, 'Helm'); x.on(b, 'Ringer'); mutate(x, a, bat, 'over'); assert.equal(pt(x, bat), '4/4'); assert.ok(has(x, bat, 'flying')); assert.ok(field(x, b, 'Helm').length + field(x, b, 'Ringer').length <= 1);
  myTurn(x, a); x.g.act(a.id, { type: 'move', uid: bat, to: 'hand' }); x.s(); yes(x); assert.deepEqual(names(x, a, 'hand').filter((n) => n === 'Bat').length >= 1, true); assert.ok(names(x, a, 'hand').filter((n) => n === 'Gemrazer').length >= 2);
  x.play(a, 'Maker'); const t = toks(x, 'Soldier')[0].uid, n = names(x, a, 'graveyard').filter((q) => q === 'Gemrazer').length;
  mutate(x, a, t, 'over'); assert.equal(x.ch(t).name, 'Gemrazer'); assert.equal(pt(x, t), '4/4'); kill(x, a, t); assert.equal(names(x, a, 'graveyard').filter((q) => q === 'Gemrazer').length, n + 1); assert.ok(!alive(x, t));
});

test('with its target gone it enters as a creature; cast for its mana cost it always does', () => {
  const { x, a, b } = one(['Gemrazer'], { lands: 12 });
  const bat = x.on(a, 'Bat'), [z] = grave(x, a, 'Zed'); assert.ok(z && b);
  x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Gemrazer'), alt: 'mutate', targets: [bat] }); x.g.act(a.id, { type: 'move', uid: bat, to: 'graveyard' }); x.s(); yes(x);
  assert.equal(field(x, a, 'Gemrazer').length, 1); assert.equal(pt(x, field(x, a, 'Gemrazer')[0]), '4/4');
  x.play(a, 'Gemrazer'); assert.equal(field(x, a, 'Gemrazer').length, 2);
});
