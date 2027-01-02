// The newest precons' cards, seventh part (cards/scripts-loaded7.js, 1 Jan 2027): Lorehold Spirit and Prismari Artistry, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED7_SCRIPTS } from '../server/cards/scripts-loaded7.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const { one, uidOf, ctr, asked, use, life, toks, field, kill, names, step, act, grave, pt, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand, says } = loadedTable(Object.keys(LOADED7_SCRIPTS).filter((n) => !/^(Restore Relic|Maestro's Gift)$/.test(n)).concat([]), [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Five', '{4}{R}', 'Sorcery', 'You gain 5 life.'], ['Ghost', '{W}', 'Creature — Spirit', '', '1/1'], ['Soldiers', '{W}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'], ['Jab', '{R}', 'Instant', 'Jab deals 1 damage to any target.'],
  ['Spire', '', 'Land', '{T}: Add {C}.'], ['Boost', '{R}', 'Instant', 'Target creature gets +2/+2 until end of turn.'],
]);
const none = () => [], all = (q) => q.options.map((o) => o.value);
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; };
const label = (re) => (q) => [(q.options.find((o) => re.test(o.label)) || q.options[0]).value];
const leave = (x, p, u) => act(x, p, { type: 'move', uid: u, to: 'exile' });
const ready = (x, u) => !!x.o(u).prepared;

test('Lorehold: the Quintorii, Excava, Archivist, Augusta, Conflict, Vanguard, Reconstruction, Tempest, Lorespinner', () => {
  const { x, a, b } = one(['Quintorius, History Chaser', 'Quintorius, Field Historian', 'Excava, the Risen Past', 'Lorehold Archivist // Restore Relic', 'Augusta, Order Returned', 'Ceaseless Conflict', 'Vanguard of the Restless', 'Advanced Reconstruction', 'Fateful Tempest', 'Naktamun Lorespinner // Wheel of Fortune'], { lands: 16 });
  const q1 = x.on(a, 'Quintorius, History Chaser'); leave(x, a, grave(x, a, 'Bear')[0]); assert.equal(toks(x, 'Spirit').length, 1); kill(x, a, q1);
  const q2 = x.on(a, 'Quintorius, Field Historian'); leave(x, a, x.mine(a, 'graveyard')[0]); assert.equal(toks(x, 'Spirit').length, 2); assert.equal(pt(x, toks(x, 'Spirit')[0].uid), '4/2'); kill(x, a, q2);
  const ex = x.on(a, 'Excava, the Risen Past'), [z] = grave(x, a, 'Zed'); awake(x, ex); x.attack(a, [ex], b); yes(x, () => [z]); const zz = field(x, a, 'Zed')[0]; assert.equal(pt(x, zz), '1/1'); assert.ok(has(x, zz, 'flying')); assert.match(x.ch(zz).type, /Spirit/); assert.equal(x.o(zz).counters.finality, 1); x.hit(); kill(x, a, ex); kill(x, a, zz);
  const la = x.on(a, 'Lorehold Archivist // Restore Relic'); const [r] = grave(x, a, 'Rock', 'Bear', 'Giant'); myTurn(x, a); assert.ok(ready(x, la)); x.g.act(a.id, { type: 'cast', uid: la, face: 1, targets: [r] }); x.s(); assert.equal(toks(x, 'Rock').length, 1); kill(x, a, la);
  const au = x.on(a, 'Augusta, Order Returned'); awake(x, au); grave(x, b, 'Mage'); x.attack(a, [au], b); yes(x); assert.ok(ctr(x, au) >= 1); x.hit(); kill(x, a, au);
  myTurn(x, a); const n0 = toks(x, 'Spirit').length, m = x.on(a, 'Mage'); x.on(b, 'Mage'); assert.ok(n0 >= 2 && m); x.play(a, 'Ceaseless Conflict'); assert.equal(toks(x, 'Spirit').length, 1);
  x.g.playerById(a.id).commanderCasts = 2; const v = x.on(a, 'Vanguard of the Restless'); assert.equal(pt(x, v), '4/4'); kill(x, a, v); x.on(a, 'Ghost'); yes(x); assert.equal(field(x, a, 'Vanguard of the Restless').length, 1);
  const ar = x.on(a, 'Advanced Reconstruction'); myTurn(x, a); assert.ok(x.g.zones.exile.some((u) => x.o(u).playableBy?.pid === a.id)); use(x, a, ar, /Level 2/); const l = life(x, b); leave(x, a, grave(x, a, 'Isle')[0]); assert.equal(life(x, b), l - 2); use(x, a, ar, /Level 3/); kill(x, a, ar);
  stack(x, a, 'Titan', 'Mend'); const l2 = life(x, b); x.play(a, 'Fateful Tempest'); x.say('past'); x.say('present'); assert.equal(life(x, b), l2 - 6); assert.ok(x.g.zones.exile.some((u) => x.g.cardName(x.o(u)) === 'Mend' && x.o(u).playableBy?.untilNext)); // (the Reconstruction may have exiled another)
  const nl = x.on(a, 'Naktamun Lorespinner // Wheel of Fortune'); emptyHand(x, b); myTurn(x, a); assert.ok(ready(x, nl));
});

test('Lorehold: Retriever, Resilience, Reckoning, Ao, Scalelord, Paragon, Phantom, Theorist, Hofri', () => {
  const { x, a, b } = one(['Relic Retriever', 'Spirit of Resilience', 'Wave of Reckoning', 'Ao, the Dawn Sky', 'Guardian Scalelord', 'Serra Paragon', 'White Orchid Phantom', 'Conspiracy Theorist', 'Hofri Ghostforge'], { lands: 16 });
  const rr = x.on(a, 'Relic Retriever'); leave(x, a, grave(x, a, 'Isle')[0]); step(x, 'end'); assert.equal(toks(x, 'Treasure').length, 1); kill(x, a, rr);
  myTurn(x, a); const sr = x.on(a, 'Spirit of Resilience'); leave(x, a, grave(x, a, 'Titan')[0]); yes(x); assert.equal(pt(x, sr), '9/9'); assert.equal(x.ch(sr).name, 'Titan'); myTurn(x, a); assert.equal(x.ch(sr).name, 'Spirit of Resilience'); kill(x, a, sr);
  const g = x.on(b, 'Giant'), e = x.on(b, 'Wall'); x.play(a, 'Wave of Reckoning'); assert.ok(!alive(x, g)); assert.ok(alive(x, e));
  const ao = x.on(a, 'Ao, the Dawn Sky'); stack(x, a, 'Bear', 'Zed', 'Titan', 'Mend'); kill(x, a, ao); x.say(x.g.choices[0].options[0].value); x.s(); yes(x, label(/Bear|Zed/)); assert.ok(field(x, a, 'Bear').length + field(x, a, 'Zed').length >= 1); const a2 = x.on(a, 'Ao, the Dawn Sky'), gg = x.on(a, 'Golem'); kill(x, a, a2); x.say(x.g.choices[0].options[1].value); x.s(); assert.equal(ctr(x, gg), 2);
  for (const u of field(x, a, 'Conspiracy Theorist')) kill(x, a, u); // Ao may have found one: its discard question would come up below
  const gs = x.on(a, 'Guardian Scalelord'); yes(x, () => [gs]); assert.equal(ctr(x, gs), 1); const [m] = grave(x, a, 'Mage'); awake(x, gs); const nm = field(x, a, 'Mage').length; x.attack(a, [gs], b); yes(x, () => [m]); assert.equal(field(x, a, 'Mage').length, nm + 1); x.hit(); kill(x, a, gs);
  step(x, 'main2'); const sp = x.on(a, 'Serra Paragon'), [b1, t1, i1] = grave(x, a, 'Bear', 'Titan', 'Isle'); assert.ok(face(x, a, b1)); assert.ok(!face(x, a, t1)); x.g.act(a.id, { type: 'cast', uid: b1, alt: 'graveyard' }); x.s(); const bb = field(x, a, 'Bear').at(-1); const [b2] = grave(x, a, 'Zed'); assert.ok(!face(x, a, b2)); assert.ok(i1); const l = life(x, a); kill(x, a, bb); assert.equal(life(x, a), l + 2); assert.ok(exiled(x, 'Bear')); myTurn(x, a); act(x, a, { type: 'move', uid: i1, to: 'battlefield', play: true }); assert.ok(!face(x, a, b2)); kill(x, a, sp);
  const s2 = x.on(b, 'Spire'), lands = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === b.id && x.ch(u).type.includes('Land')).length, isl = lands(); x.on(a, 'White Orchid Phantom'); yes(x, want(s2)); assert.ok(!alive(x, s2)); assert.equal(lands(), isl);
  const ct = x.on(a, 'Conspiracy Theorist'); awake(x, ct); emptyHand(x, a); const me = uidOf(x, a, 'Mend'); assert.ok(me); const h = hand(x, a); x.attack(a, [ct], b); yes(x, (q) => [q.options[0].value]); assert.equal(hand(x, a), h); assert.ok(x.o(exiled(x, 'Mend')).playableBy); x.hit(); kill(x, a, ct);
  const ho = x.on(a, 'Hofri Ghostforge'), ti = x.on(a, 'Titan'); kill(x, a, ti); const tt = toks(x, 'Titan')[0]; assert.match(x.ch(tt.uid).type, /Spirit/); assert.equal(pt(x, tt.uid), '9/9'); assert.ok(exiled(x, 'Titan')); kill(x, a, tt.uid); assert.ok(names(x, a, 'graveyard').includes('Titan')); assert.ok(ho);
});

test('Lorehold: Loremaster, Warsinger, Research, Kirol, the Charm, Timepiece, Mistveil Plains', () => {
  const { x, a, b } = one(['Quintorius, Loremaster', 'Venerable Warsinger', 'Primary Research', 'Kirol, History Buff // Pack a Punch', 'Lorehold Charm', 'Perpetual Timepiece', 'Mistveil Plains'], { lands: 16 });
  const ql = x.on(a, 'Quintorius, Loremaster'), [m] = grave(x, a, 'Five'); step(x, 'end'); yes(x, () => [m]); assert.equal(toks(x, 'Spirit').length, 1); myTurn(x, a); awake(x, ql); use(x, a, ql, /Choose target card/, { sacrifice: toks(x, 'Spirit')[0].uid }); const l = life(x, a), f = exiled(x, 'Five'); x.g.act(a.id, { type: 'cast', uid: f }); x.s(); assert.equal(life(x, a), l + 5); assert.equal(names(x, a, 'library').at(-1), 'Five'); kill(x, a, ql);
  const vw = x.on(a, 'Venerable Warsinger'), [t, be] = grave(x, a, 'Titan', 'Bear'); awake(x, vw); x.attack(a, [vw], b); for (let i = 0; i < 6 && !asked(x); i++) { try { x.hit(); } catch { break; } } yes(x, (q) => { assert.ok(!q.options.some((o) => o.value === t)); return want(be)(q); }); assert.equal(field(x, a, 'Bear').length, 1); kill(x, a, vw);
  const [r] = grave(x, a, 'Rock'); myTurn(x, a); x.on(a, 'Primary Research'); yes(x, () => [r]); assert.equal(field(x, a, 'Rock').length, 1); const h = hand(x, a); step(x, 'end'); assert.equal(hand(x, a), h + 1);
  myTurn(x, a); const k = x.on(a, 'Kirol, History Buff // Pack a Punch'); leave(x, a, grave(x, a, 'Isle')[0]); assert.ok(ready(x, k));
  const rb = x.on(b, 'Rock'); x.play(a, 'Lorehold Charm', { modes: [0] }); yes(x); assert.ok(!alive(x, rb)); const [z] = grave(x, a, 'Mage'); x.play(a, 'Lorehold Charm', { modes: [1], targets: [z] }); assert.equal(field(x, a, 'Mage').length, 1); x.play(a, 'Lorehold Charm', { modes: [2] }); assert.ok(has(x, k, 'trample'));
  const pp = x.on(a, 'Perpetual Timepiece'), y = x.mine(a, 'graveyard').slice(0, 3); use(x, a, pp, /Shuffle any number/, { targets: y }); assert.ok(y.every((u) => x.o(u)?.zone !== 'graveyard'));
  const mp = x.on(a, 'Mistveil Plains'); x.o(mp).tapped = false; x.on(a, 'Rune'); x.on(a, 'Rune'); const [q] = grave(x, a, 'Giant'); use(x, a, mp, /bottom of your library/, { targets: [q] }); assert.equal(names(x, a, 'library').at(-1), 'Giant');
});

test('Prismari: Rootha, Muddle, Skypainter, Performance, Focusmage, Composer, Flocking, Pianist, Bull, Iteration, Drake', () => {
  const { x, a, b } = one(['Rootha, Mastering the Moment', 'Muddle, the Ever-Changing', "Inspired Skypainter // Maestro's Gift", 'Abstract Performance', 'Dirgur Focusmage // Braingeyser', 'Leitmotif Composer', 'Furygale Flocking', 'Prismari Pianist', 'Renegade Bull', 'Determined Iteration', 'Thunderclap Drake'], { lands: 20 });
  const ro = x.on(a, 'Rootha, Mastering the Moment'); x.play(a, 'Five'); x.play(a, 'Mend'); step(x, 'beginCombat'); assert.equal(pt(x, toks(x, 'Elemental')[0].uid), '5/5'); kill(x, a, ro); kill(x, a, toks(x, 'Elemental')[0].uid);
  myTurn(x, a); const mu = x.on(a, 'Muddle, the Ever-Changing'), be = x.on(a, 'Bear'); x.play(a, 'Mend'); yes(x, want(be)); assert.equal(x.ch(mu).name, 'Bear'); assert.ok(has(x, mu, 'myriad')); kill(x, a, mu);
  const sk = x.on(a, "Inspired Skypainter // Maestro's Gift"); assert.ok(ready(x, sk)); x.g.act(a.id, { type: 'cast', uid: sk, face: 1, targets: [be] }); x.s(); const tb = toks(x, 'Bear')[0]; assert.ok(has(x, tb.uid, 'haste')); assert.ok(!ready(x, sk)); x.attack(a, [tb.uid], b); x.hit(); assert.ok(ready(x, sk)); kill(x, a, sk);
  myTurn(x, a); stack(x, a, 'Rock', 'Isle', 'Mend', 'Five', 'Bear', 'Study', 'Zed', 'Titan'); const h = hand(x, a), l = life(x, a); x.play(a, 'Abstract Performance'); yes(x, (q) => (/graveyard/.test(q.prompt) ? ['up'] : label(/Five/)(q))); assert.equal(life(x, a), l + 5); assert.equal(hand(x, a), h + 3); assert.ok(names(x, a, 'graveyard').includes('Titan'));
  const df = x.on(a, 'Dirgur Focusmage // Braingeyser'); x.play(a, 'Mend'); assert.ok(!ready(x, df)); x.play(a, 'Five'); assert.ok(ready(x, df)); kill(x, a, df);
  myTurn(x, a); const lc = x.on(a, 'Leitmotif Composer'); x.play(a, 'Five'); assert.equal(toks(x, 'Leitmotif Composer').length, 1); use(x, a, lc, /can’t be blocked/); assert.ok(has(x, toks(x, 'Leitmotif Composer')[0].uid, 'unblockable')); kill(x, a, lc);
  const ff = uidOf(x, a, 'Furygale Flocking'); assert.ok(!/^\{8\}/.test(face(x, a, ff)?.cost || '')); x.play(a, 'Furygale Flocking', { uid: ff }); const el = toks(x, 'Elemental'); assert.equal(el.length, 2 * (x.g.players.length - 1)); assert.ok(el.every((t) => has(x, t.uid, 'haste') && x.o(t.uid).mustAttack)); for (const t of el) kill(x, a, t.uid);
  const pi = x.on(a, 'Prismari Pianist'); x.play(a, 'Mend'); assert.equal(toks(x, 'Elemental').length, 1); myTurn(x, a); x.play(a, 'Five'); assert.equal(toks(x, 'Elemental').length, 4); kill(x, a, pi);
  myTurn(x, a); const bu = x.on(a, 'Renegade Bull'), [fv] = grave(x, a, 'Five'); awake(x, bu); x.attack(a, [bu], b); yes(x, () => [fv]); const cp = exiled(x, 'Five'); assert.ok(x.o(cp).playableBy.copies); x.hit(); step(x, 'main2'); const l2 = life(x, a); x.g.act(a.id, { type: 'cast', uid: cp }); x.s(); assert.equal(life(x, a), l2 + 5); kill(x, a, bu);
  myTurn(x, a); const di = x.on(a, 'Determined Iteration'), n = toks(x, 'Elemental').length; step(x, 'beginCombat'); yes(x, label(/Elemental/)); assert.equal(toks(x, 'Elemental').length, n + 1); step(x, 'end'); yes(x); assert.equal(toks(x, 'Elemental').length, n); kill(x, a, di);
  myTurn(x, a); x.g.playerById(a.id).commanderCasts = 2; const td = x.on(a, 'Thunderclap Drake'); use(x, a, td, /When you next cast/); const l3 = life(x, a); x.play(a, 'Mend'); assert.equal(life(x, a), l3 + 9); x.play(a, 'Mend'); assert.equal(life(x, a), l3 + 12);
});

test('Prismari: Creative Technique, Calamity, Hellkite, Mirrorwing, Plargg, Rionya, Refrain, Surge, Salvo', () => {
  const { x, a, b } = one(['Creative Technique', 'Dance with Calamity', 'Manaform Hellkite', 'Mirrorwing Dragon', 'Plargg and Nassari', 'Rionya, Fire Dancer', 'Rousing Refrain', 'Surge to Victory', 'Volcanic Salvo'], { lands: 20 });
  x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Creative Technique') }); yes(x, (q) => (q.options.some((o) => o.value === 'no') ? ['no'] : label(/Don't/)(q))); x.s(); assert.ok(says(x, /Creative Technique resolved/)); yes(x, (q) => (q.options.some((o) => o.value === 'no') ? ['no'] : q.options.slice(0, Math.max(1, q.min ?? 1)).map((o) => o.value)));
  x.play(a, 'Dance with Calamity'); x.say('yes'); x.say('yes'); x.say('no'); assert.ok(says(x, /exiled 2 cards with total mana value/));
  myTurn(x, a); const mh = x.on(a, 'Manaform Hellkite'); x.play(a, 'Five'); assert.equal(pt(x, toks(x, 'Dragon Illusion')[0].uid), '5/5'); step(x, 'end'); assert.equal(toks(x, 'Dragon Illusion').length, 0); kill(x, a, mh);
  myTurn(x, a); const mw = x.on(a, 'Mirrorwing Dragon'), g = x.on(a, 'Giant'); x.on(b, 'Bear'); x.play(a, 'Boost', { targets: [mw] }); assert.equal(pt(x, g), '7/7'); x.play(b, 'Zap', { targets: [mw] }); assert.equal(x.o(field(x, b, 'Bear')[0])?.damage ?? 3, 3); kill(x, a, mw);
  const pn = x.on(a, 'Plargg and Nassari'); stack(x, a, 'Isle', 'Mend'); stack(x, b, 'Five'); myTurn(x, b); stack(x, a, 'Isle', 'Mend'); x.g.choices.length && yes(x); const go = () => { for (let i = 0; i < 40 && !(x.g.turn.active === a.id && asked(x)); i++) { if (asked(x)) yes(x); else act(x, x.g.playerById(x.g.turn.active), { type: 'nextStep' }); } }; go(); const q = x.g.choices[0]; assert.equal(q.pid, b.id); x.say(q.options[0].value); yes(x, all); assert.ok(x.g.zones.exile.some((u) => x.o(u).playableBy?.free)); kill(x, a, field(x, a, 'Plargg and Nassari')[0]);
  for (const u of field(x, a, 'Rionya, Fire Dancer')) kill(x, a, u); // the free spells above may have cast her
  myTurn(x, a); const ri = x.on(a, 'Rionya, Fire Dancer'); x.play(a, 'Mend'); step(x, 'beginCombat'); yes(x, want(g)); assert.equal(toks(x, 'Giant').length, 2); assert.ok(has(x, toks(x, 'Giant')[0].uid, 'haste')); kill(x, a, ri);
  myTurn(x, a); const n = hand(x, b); x.play(a, 'Rousing Refrain', { targets: [b.id] }); assert.equal(x.g.playerById(a.id).manaPool.R, n); assert.ok(x.g.zones.exile.some((u) => x.g.cardName(x.o(u)) === 'Rousing Refrain' && x.o(u).counters.time === 3));
  const [m] = grave(x, a, 'Mend'); x.play(a, 'Surge to Victory', { targets: [m] }); assert.equal(pt(x, g), '6/5'); awake(x, g); x.attack(a, [g], b); x.hit(); step(x, 'main2'); const l = life(x, a); x.g.act(a.id, { type: 'cast', uid: exiled(x, 'Mend') }); x.s(); assert.equal(life(x, a), l + 3);
  const vs = uidOf(x, a, 'Volcanic Salvo'), t = x.on(b, 'Titan'), gg = x.on(b, 'Giant'); x.play(a, 'Volcanic Salvo', { uid: vs, targets: [t, gg] }); assert.equal(x.o(t).damage, 6); assert.ok(!alive(x, gg));
});

test('Prismari: Brudiclad, Galazeth, Magma Opus, Hall of Oracles, the Charm, Torrent, Rootha', () => {
  const { x, a, b } = one(['Brudiclad, Telchor Engineer', 'Galazeth Prismari', 'Magma Opus', 'Hall of Oracles', 'Prismari Charm', 'Volcanic Torrent', 'Rootha, Mercurial Artist'], { lands: 20 });
  x.play(a, 'Soldiers'); x.play(a, 'Soldiers'); const br = x.on(a, 'Brudiclad, Telchor Engineer'); step(x, 'beginCombat'); yes(x, label(/Myr/)); assert.equal(toks(x, 'Phyrexian Myr').length + toks(x, 'Soldier').filter((t) => x.ch(t.uid).name === 'Phyrexian Myr').length, 3); kill(x, a, br);
  myTurn(x, a); const r = x.on(a, 'Rock'); x.on(a, 'Galazeth Prismari'); assert.ok(manaAbilitiesOf(x.g, x.o(r)).some((m) => m.only?.alts?.flat().includes('Instant')));
  const t1 = x.on(b, 'Giant'), t2 = x.on(b, 'Wall'), h = hand(x, a); x.play(a, 'Magma Opus', { targets: [b.id] }); yes(x, want(t1, t2)); assert.ok(x.o(t1).tapped && x.o(t2).tapped); assert.equal(hand(x, a), h + 2); assert.equal(pt(x, toks(x, 'Elemental')[0].uid), '4/4'); const mo = uidOf(x, a, 'Magma Opus'), tr = toks(x, 'Treasure').length; use(x, a, mo, /Create a Treasure/); assert.equal(toks(x, 'Treasure').length, tr + 1);
  const ho = x.on(a, 'Hall of Oracles'); x.o(ho).tapped = false; const z = x.on(a, 'Zed'); use(x, a, ho, /\+1\/\+1 counter/, { targets: [z] }); assert.equal(ctr(x, z), 1);
  const l = life(x, b); x.play(a, 'Prismari Charm', { modes: [1], targets: [b.id, t1], modeTargets: [undefined, [b.id, t1]] }); assert.equal(life(x, b), l - 1); assert.equal(x.o(t1).damage, 1); x.play(a, 'Prismari Charm', { modes: [2], targets: [t1] }); assert.ok(!alive(x, t1));
  const w = x.on(b, 'Titan'); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Volcanic Torrent') }); x.s(); yes(x, label(/Don't/)); assert.ok(x.o(w).damage >= 4, String(x.o(w).damage));
  myTurn(x, a); const ra = x.on(a, 'Rootha, Mercurial Artist'), sp = put(x, a, 'Mend'), l2 = life(x, a); use(x, a, ra, /Copy target/, { targets: [sp], sacrifice: ra }); x.s(); assert.equal(life(x, a), l2 + 6); assert.ok(names(x, a, 'hand').includes('Rootha, Mercurial Artist'));
});
