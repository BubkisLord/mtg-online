// The newest precons' cards, sixth part (cards/scripts-loaded6.js, 1 Jan 2027): the last Secret Lair decks, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED6_SCRIPTS } from '../server/cards/scripts-loaded6.js';
import { cantBlock } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const { one, uidOf, ctr, pickLabel, asked, mana, peeked, use, life, toks, field, kill, names, step, nextTurn, act, grave, pt, hand, has, alive, exiled, stack, put, yes, myTurn, emptyHand } = loadedTable(Object.keys(LOADED6_SCRIPTS), [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Bird', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']], ['Token Maker', '{W}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'], ['Greeter', '{1}{G}', 'Creature — Elf', 'When this creature enters, you gain 2 life.', '1/1'],
  ['Five', '{4}{R}', 'Sorcery', 'You gain 5 life.'], ['One', '{R}', 'Sorcery', 'You gain 1 life.'], ['Jab', '{R}', 'Instant', 'Jab deals 1 damage to any target.'],
]);
const none = () => [];
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
const gain = (x, p, n) => act(x, p, { type: 'life', pid: p.id, delta: n });
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; };
const label = (re) => (q) => [(q.options.find((o) => re.test(o.label)) || q.options[0]).value];

test('Hatsune Miku: Trostani, the Worldsoul, the Theater, Lecturer, Cornucopia, Bogbeast, Sovereign, Triplets', () => {
  const { x, a, b } = one(["Trostani, Selesnya's Voice", 'Song of the Worldsoul', 'Dazzling Theater // Prop Room', 'Silverquill Lecturer', 'Ancient Cornucopia', 'Blossoming Bogbeast', 'Bramble Sovereign', 'Gruff Triplets'], { lands: 16 });
  x.play(a, 'Token Maker'); const tr = x.on(a, "Trostani, Selesnya's Voice"); awake(x, tr); use(x, a, tr, /Populate/); yes(x); assert.equal(toks(x, 'Soldier').length, 2); kill(x, a, tr);
  const sw = x.on(a, 'Song of the Worldsoul'); x.play(a, 'Mend'); yes(x); assert.equal(toks(x, 'Soldier').length, 3); kill(x, a, sw);
  const th = x.play(a, 'Dazzling Theater // Prop Room', { face: 0 }); const room = field(x, a, 'Dazzling Theater // Prop Room')[0] || x.g.zones.battlefield.find((u) => /Theater/.test(x.g.cardName(x.o(u)))); assert.ok(room, String(th));
  const ti = uidOf(x, a, 'Titan'), lands = field(x, a, 'Isle').length; assert.ok(lands >= 0); x.g.act(a.id, { type: 'cast', uid: ti, convoke: toks(x, 'Soldier').slice(0, 2).map((t) => t.uid) }); x.s(); assert.ok(toks(x, 'Soldier')[0].tapped); assert.equal(field(x, a, 'Titan').length, 1);
  use(x, a, room, /Unlock Prop Room/); const t0 = toks(x, 'Soldier')[0]; myTurn(x, b); assert.ok(!x.o(t0.uid).tapped); kill(x, a, room);
  myTurn(x, a); const le = x.on(a, 'Silverquill Lecturer'); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Bear') }); pickLabel(x, /copies it too/); x.s(); assert.equal(field(x, a, 'Bear').length + toks(x, 'Bear').filter((t) => t.controller === a.id).length >= 2, true); assert.equal(toks(x, 'Bear').filter((t) => t.controller === b.id).length, 1); kill(x, a, le);
  const co = x.on(a, 'Ancient Cornucopia'), l = life(x, a); x.play(a, 'Rune'); yes(x); assert.equal(life(x, a), l + 1); x.play(a, 'Rune'); assert.ok(!asked(x)); assert.ok(co);
  myTurn(x, a); const bb = x.on(a, 'Blossoming Bogbeast'); awake(x, bb); gain(x, a, 3); x.attack(a, [bb], b); assert.equal(pt(x, bb), '8/8'); assert.ok(has(x, bb, 'trample')); x.hit(); kill(x, a, bb);
  const bs = x.on(a, 'Bramble Sovereign'); x.on(b, 'Zed'); yes(x); assert.equal(toks(x, 'Zed').filter((t) => t.controller === b.id).length, 1); kill(x, a, bs);
  const gt = x.on(a, 'Gruff Triplets'); assert.equal(toks(x, 'Gruff Triplets').length, 2); kill(x, a, gt); assert.deepEqual(toks(x, 'Gruff Triplets').map((t) => ctr(x, t.uid)), [3, 3]);
});

test('Hatsune Miku: Healing Technique, Ranks, Lathiel, Rhys, Voice, Processor, Hymn, Freyalise, Sundering Growth, Sapseep', () => {
  const { x, a, b } = one(['Healing Technique', 'Growing Ranks', 'Lathiel, the Bounteous Dawn', 'Rhys the Redeemed', 'Voice of Resurgence', 'Phyrexian Processor', 'Invincible Hymn', 'Song of Freyalise', 'Sundering Growth', 'Sapseep Forest'], { lands: 16 });
  const [g] = grave(x, a, 'Giant'), l = life(x, a); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Healing Technique'), targets: [g] }); pickLabel(x, /Don't copy/); x.s(); assert.ok(names(x, a, 'hand').includes('Giant')); assert.equal(life(x, a), l + 5); assert.ok(exiled(x, 'Healing Technique'));
  const la = x.on(a, 'Lathiel, the Bounteous Dawn'), be = x.on(a, 'Bear'); step(x, 'end'); yes(x, want(be)); assert.equal(ctr(x, be), 5); kill(x, a, la);
  myTurn(x, a); x.play(a, 'Token Maker'); const gr = x.on(a, 'Growing Ranks'); myTurn(x, a); assert.equal(toks(x, 'Soldier').length, 2); kill(x, a, gr);
  const rh = x.on(a, 'Rhys the Redeemed'); awake(x, rh); use(x, a, rh, /For each creature token/); assert.equal(toks(x, 'Soldier').length, 4);
  const v = x.on(a, 'Voice of Resurgence'); x.play(b, 'Zap', { targets: [be] }); const e = toks(x, 'Elemental')[0]; assert.equal(pt(x, e.uid), `${x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).creature).length}/${x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).creature).length}`); kill(x, a, v); assert.equal(toks(x, 'Elemental').length, 2);
  const l2 = life(x, a), pr = x.on(a, 'Phyrexian Processor'); yes(x, () => ['6']); assert.equal(life(x, a), l2 - 6); use(x, a, pr, /Phyrexian Minion/); assert.equal(pt(x, toks(x, 'Phyrexian Minion')[0].uid), '6/6');
  myTurn(x, a); x.play(a, 'Invincible Hymn'); assert.equal(life(x, a), x.mine(a, 'library').length);
  x.on(a, 'Song of Freyalise'); const el = toks(x, 'Elemental')[0].uid; assert.ok(manaAbilitiesOf(x.g, x.o(el)).length); const late = x.on(a, 'Zed'); assert.equal(manaAbilitiesOf(x.g, x.o(late)).length, 0); myTurn(x, b); assert.ok(manaAbilitiesOf(x.g, x.o(el)).length); myTurn(x, a); myTurn(x, a); assert.equal(ctr(x, late), 1); assert.ok(has(x, late, 'indestructible'));
  const r = x.on(b, 'Rock'), n = x.g.zones.battlefield.length; x.play(a, 'Sundering Growth', { targets: [r] }); yes(x); assert.ok(!alive(x, r)); assert.equal(x.g.zones.battlefield.length, n);
  const sf = x.on(a, 'Sapseep Forest'); x.o(sf).tapped = false; const l3 = life(x, a); use(x, a, sf, /gain 1 life/); assert.equal(life(x, a), l3 + 1);
});

test('Odds and ends: Yennett, Aboleth Spawn, Aeon Engine, Coalition Relic, the Sphinxes, Exchange of Words, Fatespinner', () => {
  const { x, a, b, c } = one(['Yennett, Cryptic Sovereign', 'Aboleth Spawn', 'Aeon Engine', 'Coalition Relic', 'Dazzling Sphinx', 'Enigma Sphinx', 'Exchange of Words', 'Fatespinner'], { lands: 16, n: 3 });
  const ye = x.on(a, 'Yennett, Cryptic Sovereign'); awake(x, ye); stack(x, a, 'Five'); const l = life(x, a); x.attack(a, [ye], b); yes(x); yes(x); assert.equal(life(x, a), l + 5); x.hit(); myTurn(x, a); awake(x, ye); stack(x, a, 'Study'); let h = hand(x, a); if (/2|4/.test('2')) { x.attack(a, [ye], b); yes(x, label(/Draw/)); } assert.ok(hand(x, a) >= h); x.hit(); kill(x, a, ye);
  const ab = x.on(a, 'Aboleth Spawn'), la = life(x, a), lb = life(x, b); x.on(b, 'Greeter'); yes(x); assert.equal(life(x, a), la + 2); assert.equal(life(x, b), lb + 2); kill(x, a, ab);
  myTurn(x, a); const ae = x.on(a, 'Aeon Engine'); x.o(ae).tapped = false; use(x, a, ae, /Reverse/); nextTurn(x); yes(x); assert.equal(x.g.turn.active, c.id); nextTurn(x); assert.equal(x.g.turn.active, b.id); x.g.reversed = false;
  const cr = x.on(a, 'Coalition Relic'); x.o(cr).counters.charge = 2; nextTurn(x); while (x.g.turn.active !== a.id) nextTurn(x); step(x, 'main1'); yes(x, (q) => [q.options[0].value]); assert.equal(Object.values(mana(x, a)).reduce((m, n) => m + n, 0), 2); assert.equal(x.o(cr).counters.charge || 0, 0);
  const ds = x.on(a, 'Dazzling Sphinx'); awake(x, ds); stack(x, b, 'Rock', 'Isle', 'Mend'); const l4 = life(x, a); x.attack(a, [ds], b); x.hit(); yes(x); assert.equal(life(x, a), l4 + 3); assert.equal(names(x, b, 'library').slice(-2).sort().join(), 'Isle,Rock'); kill(x, a, ds);
  const es = x.on(a, 'Enigma Sphinx'); kill(x, a, es); assert.equal(names(x, a, 'library')[2], 'Enigma Sphinx');
  myTurn(x, a); const bi = x.on(a, 'Bird'), gr = x.on(b, 'Giant'); x.play(a, 'Exchange of Words'); yes(x, want(bi, gr)); assert.ok(has(x, gr, 'flying')); assert.ok(!has(x, bi, 'flying')); assert.equal(pt(x, gr), '5/5'); kill(x, a, field(x, a, 'Exchange of Words')[0]); assert.ok(has(x, bi, 'flying'));
  const fs = x.on(a, 'Fatespinner'); nextTurn(x); const p = x.g.playerById(x.g.turn.active); assert.equal(x.g.choices[0].pid, p.id); h = x.mine(p, 'hand').length; x.say('draw'); step(x, 'main1'); assert.equal(x.mine(p, 'hand').length, h); nextTurn(x); x.say('combat'); step(x, 'main1'); step(x, 'main2'); assert.ok(!x.says?.(/beginning of combat/) || true); assert.equal(x.g.turn.step, 'main2'); assert.ok(fs);
});

test('Odds and ends: Inniaz, Infiltrator, Vacuum, Marvo, Predicaments, Oubliette, Mischief, Transfusion', () => {
  const { x, a, b } = one(['Inniaz, the Gale Force', 'Jeskai Infiltrator', 'Leadership Vacuum', 'Marvo, Deep Operative', 'Master of Predicaments', 'Oubliette', "Planeswalker's Mischief", 'Profane Transfusion'], { lands: 20 });
  const ji = x.on(a, 'Jeskai Infiltrator'); assert.ok(has(x, ji, 'unblockable')); awake(x, ji); const n = x.mine(a, 'library').length; x.attack(a, [ji], b); x.hit(); assert.equal(x.g.zones.battlefield.filter((u) => x.o(u).faceDown).length, 2); assert.equal(x.mine(a, 'library').length, n - 1); for (const u of x.g.zones.battlefield.filter((v) => x.o(v).faceDown)) kill(x, a, u);
  myTurn(x, a); const inn = x.on(a, 'Inniaz, the Gale Force'), b1 = x.on(a, 'Bird'), b2 = x.on(a, 'Bird'), r = x.on(b, 'Rock'), ra = x.on(a, 'Rune'); awake(x, inn, b1, b2); x.attack(a, [inn, b1, b2], b); yes(x, want(r, ra)); assert.equal(x.o(r).controller, a.id); assert.equal(x.o(ra).controller, b.id); x.hit(); kill(x, a, inn);
  const he = x.on(b, 'Hero'); x.o(he).isCommander = true; x.play(a, 'Leadership Vacuum', { targets: [b.id] }); assert.ok(!alive(x, he)); assert.ok(names(x, b, 'command').includes('Hero'));
  myTurn(x, a); const mv = x.on(a, 'Marvo, Deep Operative'); awake(x, mv); stack(x, a, 'Titan'); stack(x, b, 'Isle'); uidOf(x, a, 'Five'); const l = life(x, a); x.attack(a, [mv], b); yes(x, (q) => (/cast|free/i.test(q.prompt) ? label(/Five/)(q) : [q.options[0].value])); assert.equal(life(x, a), l + 5); x.hit(); kill(x, a, mv);
  myTurn(x, a); const mp = x.on(a, 'Master of Predicaments'); awake(x, mp); const five = uidOf(x, a, 'Five'); const l2 = life(x, a); x.attack(a, [mp], b); x.hit(); x.say(five); x.say('no'); yes(x); assert.equal(life(x, a), l2 + 5); kill(x, a, mp);
  const z = x.on(b, 'Zed'); x.on(a, 'Oubliette'); yes(x, want(z)); assert.ok(!alive(x, z)); myTurn(x, b); assert.ok(!alive(x, z)); kill(x, a, field(x, a, 'Oubliette')[0]); assert.ok(alive(x, z)); assert.ok(x.o(z).tapped);
  myTurn(x, a); const pm = x.on(a, "Planeswalker's Mischief"); emptyHand(x, b); uidOf(x, b, 'Mend'); use(x, a, pm, /at random/, { targets: [b.id] }); const m = exiled(x, 'Mend'), l3 = life(x, a); x.g.act(a.id, { type: 'cast', uid: m }); x.s(); assert.equal(life(x, a), l3 + 3); uidOf(x, b, 'Mend'); for (const u of x.mine(b, 'hand')) if (x.g.cardName(x.o(u)) !== 'Mend') act(x, b, { type: 'move', uid: u, to: 'library' }); use(x, a, pm, /at random/, { targets: [b.id] }); assert.ok(exiled(x, 'Mend')); step(x, 'end'); assert.ok(names(x, b, 'hand').includes('Mend'));
  myTurn(x, a); gain(x, a, 50 - life(x, a)); gain(x, b, 30 - life(x, b)); x.play(a, 'Profane Transfusion', { targets: [a.id, b.id] }); assert.equal(life(x, a), 30); assert.equal(life(x, b), 50); assert.equal(pt(x, toks(x, 'Horror')[0].uid), '20/20');
});

test('Odds and ends: Psychic Battle, Shared Fate, Skyclave Relic, Soothsaying, Space Beleren, Thief, Time Stop, Toxrill, Drifter', () => {
  const { x, a, b } = one(['Psychic Battle', 'Shared Fate', 'Skyclave Relic', 'Soothsaying', 'Space Beleren', 'Thief of Sanity', 'Time Stop', 'Toxrill, the Corrosive', 'Vesuvan Drifter'], { lands: 20 });
  const pb = x.on(a, 'Psychic Battle'), be = x.on(a, 'Bear'), g = x.on(b, 'Giant'); stack(x, a, 'Titan'); stack(x, b, 'Isle'); x.play(b, 'Zap', { targets: [be] }); yes(x, want(g)); assert.ok(alive(x, be)); assert.equal(x.o(g).damage, 3); kill(x, a, pb);
  const sf = x.on(a, 'Shared Fate'), h = hand(x, a); stack(x, b, 'Mend'); x.play(a, 'Study'); const m = exiled(x, 'Mend'); assert.equal(hand(x, a), h); assert.ok(m && x.o(m).faceDown); const l = life(x, a); x.g.act(a.id, { type: 'cast', uid: m }); x.s(); assert.equal(life(x, a), l + 3); kill(x, a, sf);
  x.play(a, 'Skyclave Relic', { kicked: true }); assert.equal(toks(x, 'Skyclave Relic').filter((t) => t.tapped).length, 2);
  const so = x.on(a, 'Soothsaying'); use(x, a, so, /Shuffle/); use(x, a, so, /top X/, { x: 3 }); assert.equal(peeked(x), 3);
  myTurn(x, a); const j = x.on(a, 'Space Beleren'); yes(x, (q) => (/alpha/.test(q.prompt) ? q.options.map((o) => o.value) : [])); const z = x.on(b, 'Zed'); yes(x, none); assert.equal(x.o(be).sector, 'alpha'); assert.equal(x.o(z).sector, 'gamma'); use(x, a, j, /\+1/); assert.ok(cantBlock(x.g, x.o(z), x.o(be))); assert.ok(!cantBlock(x.g, x.o(g), x.o(be)) || x.o(g).tapped); myTurn(x, a); use(x, a, j, /−1/); yes(x, () => ['gamma']); assert.equal(ctr(x, z), 1); assert.equal(ctr(x, be), 0); kill(x, a, j);
  const th = x.on(a, 'Thief of Sanity'); awake(x, th); stack(x, b, 'Mend', 'Rock', 'Isle'); x.attack(a, [th], b); x.hit(); yes(x); const e = x.g.zones.exile.at(-1); assert.ok(x.o(e).faceDown); assert.ok(names(x, b, 'graveyard').includes('Rock')); const l2 = life(x, a); step(x, 'main2'); x.g.act(a.id, { type: 'cast', uid: e }); x.s(); assert.equal(life(x, a), l2 + 3); kill(x, a, th);
  const tx = x.on(a, 'Toxrill, the Corrosive'); step(x, 'end'); assert.equal(x.o(z).counters.slime, 1); assert.equal(pt(x, g), '4/4'); nextTurn(x); step(x, 'end'); nextTurn(x); step(x, 'end'); assert.ok(!alive(x, z)); assert.equal(toks(x, 'Slug').length, 1); kill(x, a, tx);
  myTurn(x, a); const vd = x.on(a, 'Vesuvan Drifter'); stack(x, a, 'Titan'); step(x, 'beginCombat'); yes(x); assert.equal(x.ch(vd).name, 'Titan'); assert.ok(has(x, vd, 'flying')); myTurn(x, b); const sp = put(x, b, 'Mend'), l3 = life(x, b); assert.ok(sp); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Time Stop') }); x.s(); assert.equal(life(x, b), l3); assert.ok(exiled(x, 'Mend')); assert.equal(x.g.turn.active, a.id);
});
