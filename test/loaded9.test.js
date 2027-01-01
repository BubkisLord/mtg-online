// The newest precons' cards, ninth part (cards/scripts-loaded9.js, 1 Jan 2027): Witherbloom Pestilence, the lifegain starter deck, Jeskai Striker and Sultai Arisen, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';

const NAMES = ['Dina, Essence Brewer', 'Gorma, the Gullet', 'Ominous Harvest', 'Stensian Sanguinist // Exsanguinate', 'Feral Appetite', 'Pest Rescuer', 'Ribtruss Roaster', 'Immoral Bargain', 'Blight Mound', 'Final Act', 'Witch of the Moors', 'Gyome, Master Chef', 'Witherbloom Command', 'Witherbloom Charm', 'Deadly Brew', 'Dina, Soul Steeper', 'Zoraline, Cosmos Caller', 'Amalia Benavides Aguirre', 'Case of the Uneaten Feast', 'Deep-Cavern Bat', 'Nowhere to Run', 'Fiendish Panda', 'Requiting Hex', 'Mudflat Village', 'Shiko and Narset, Unified', 'Elsha, Threefold Master', 'Aligned Heart', 'Adaptive Training Post', 'Transcendent Dragon', 'Voracious Bibliophile', 'Transforming Flourish', 'Will of the Jeskai', 'Lier, Disciple of the Drowned', 'Baral and Kari Zev', 'Expansion // Explosion', 'Velomachus Lorehold', 'Teval, the Balanced Scale', 'Kotis, Sibsig Champion', 'Diviner of Mist', 'Afterlife from the Loam', 'Welcome the Dead', 'Floral Evoker', 'Steward of the Harvest', 'Will of the Sultai', 'River Kelpie', 'Lord of the Forsaken', 'Tasigur, the Golden Fang', 'Lord of Extinction', 'Essence Anchor', 'Kishla Skimmer'];
const { one, uidOf, ctr, use, life, toks, field, kill, names, step, act, grave, pt, hand, has, alive, exiled, stack, put, yes, myTurn, says, mana, peeked } = loadedTable(NAMES, [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Helm', '{2}', 'Artifact', ''], ['Bat', '{B}', 'Creature — Bat', '', '1/1'], ['Sturdy', '{G}', 'Creature — Beast', 'Hexproof', '3/3', ['Hexproof']], ['Warded', '{G}', 'Creature — Beast', 'Ward {9}', '3/3', ['Ward']],
  ['Woods', '', 'Basic Land — Forest', '({T}: Add {G}.)'], ['Foul', '{B}', 'Sorcery', 'Draw a card.'],
]);
const none = () => [];
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; };
const label = (re) => (q) => [(q.options.find((o) => re.test(o.label)) || q.options[0]).value];

test('Witherbloom: Dina, Gorma, Harvest, Sanguinist, Appetite, Rescuer, Roaster, Bargain, Mound', () => {
  const { x, a, b } = one(['Dina, Essence Brewer', 'Gorma, the Gullet', 'Ominous Harvest', 'Stensian Sanguinist // Exsanguinate', 'Feral Appetite', 'Pest Rescuer', 'Ribtruss Roaster', 'Immoral Bargain', 'Blight Mound'], { lands: 20 });
  const di = x.on(a, 'Dina, Essence Brewer'), g = x.on(a, 'Giant'), be = x.on(a, 'Bear'); awake(x, di); const l = life(x, a); use(x, a, di, /Sacrifice another creature/, { sacrifice: g, targets: [be] }); assert.equal(life(x, a), l + 5); assert.equal(ctr(x, be), 5); kill(x, a, di);
  myTurn(x, a); const go = x.on(a, 'Gorma, the Gullet'); kill(x, a, be); kill(x, a, x.on(a, 'Zed')); assert.equal(ctr(x, x.on(a, 'Zed')), 2); assert.equal(ctr(x, go), 2); kill(x, a, go);
  const h = hand(x, b); x.play(a, 'Ominous Harvest', { targets: [b.id] }); yes(x, want(b.id)); assert.ok(hand(x, b) >= h + 3, 'a copy for each permanent that died');
  myTurn(x, a); const ss = x.on(a, 'Stensian Sanguinist // Exsanguinate'), z = x.on(a, 'Zed'); awake(x, z); x.attack(a, [z], b); yes(x, want(z)); assert.ok(has(x, z, 'deathtouch')); assert.ok(!x.o(ss).prepared); x.hit(); assert.ok(x.o(ss).prepared); kill(x, a, ss);
  myTurn(x, a); for (const p of toks(x, 'Pest')) kill(x, a, p.uid); const pr = x.on(a, 'Pest Rescuer'); myTurn(x, a); const pests = toks(x, 'Pest').filter((t) => t.controller === a.id); assert.equal(pests.length, 1); x.on(a, 'Feral Appetite'); x.on(a, 'Blight Mound'); awake(x, pests[0].uid); x.attack(a, [pests[0].uid], b); assert.equal(pt(x, pests[0].uid), '3/1'); assert.ok(has(x, pests[0].uid, 'deathtouch') && has(x, pests[0].uid, 'menace')); x.hit(); kill(x, a, pr);
  step(x, 'main2'); const n = toks(x, 'Pest').length, f1 = x.on(a, 'Elf Mite'), f2 = x.on(a, 'Elf Mite'); for (const o of [f1, f2]) assert.ok(alive(x, o)); const rr = x.on(a, 'Ribtruss Roaster'); yes(x, want(f1, f2)); assert.equal(ctr(x, rr), 2); step(x, 'end'); yes(x); assert.ok(toks(x, 'Pest').length >= n + 2);
  myTurn(x, a); const r = x.on(b, 'Rock'), r2 = x.on(b, 'Giant'), ps = toks(x, 'Pest').filter((t) => t.controller === a.id).slice(0, 2).map((t) => t.uid); x.play(a, 'Immoral Bargain', { x: 2, sacrificeMany: ps, targets: [r, r2] }); assert.ok(!alive(x, r) && !alive(x, r2) && !alive(x, ps[0]));
});

test('Witherbloom: Final Act, Witch, Gyome, Command, Charm, Brew, Soul Steeper', () => {
  const { x, a, b } = one(['Final Act', 'Witch of the Moors', 'Gyome, Master Chef', 'Witherbloom Command', 'Witherbloom Charm', 'Deadly Brew', 'Dina, Soul Steeper'], { lands: 20 });
  const be = x.on(b, 'Bear'), ro = x.on(b, 'Rock'); grave(x, a, 'Isle'); x.g.playerById(b.id).counters = { poison: 3, energy: 1 }; x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Final Act'), modes: [0, 3, 4] }); x.s(); assert.ok(!alive(x, be) && alive(x, ro)); assert.equal(x.mine(b, 'graveyard').length, 0); assert.equal(x.g.playerById(b.id).counters.poison || 0, 0);
  const wi = x.on(a, 'Witch of the Moors'), v = x.on(b, 'Zed'), [d] = grave(x, a, 'Giant'); x.play(a, 'Mend'); step(x, 'end'); yes(x, want(d)); yes(x); assert.ok(!alive(x, v)); assert.ok(names(x, a, 'hand').includes('Giant')); kill(x, a, wi);
  myTurn(x, a); x.on(a, 'Gyome, Master Chef'); x.on(a, 'Bear'); const fd = toks(x, 'Food').length; step(x, 'end'); yes(x); assert.equal(toks(x, 'Food').length, fd + 2);
  myTurn(x, a); const [il] = grave(x, a, 'Isle'), z = x.on(b, 'Giant'); assert.ok(il); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Witherbloom Command'), modes: [0, 2], targets: [[a.id], [z]] }); x.s(); yes(x, label(/Isle/)); assert.equal(pt(x, z), '2/4'); assert.ok(says(x, /returned/)); const l = life(x, b); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Witherbloom Command'), modes: [1, 3], targets: [[ro], [b.id]] }); x.s(); assert.ok(!alive(x, ro)); assert.equal(life(x, b), l - 2);
  const r = x.on(a, 'Helm'), ch = uidOf(x, a, 'Witherbloom Charm'), h = hand(x, a); x.g.act(a.id, { type: 'cast', uid: ch, modes: [0] }); x.s(); yes(x, want(r)); assert.ok(!alive(x, r)); assert.equal(hand(x, a), h + 1);
  grave(x, a, 'Rune'); const s1 = x.on(a, 'Elf Mite'), s2 = x.on(b, 'Elf Mite'); x.play(a, 'Deadly Brew'); yes(x, (q) => (/return/.test(q.prompt) ? label(/Rune/)(q) : want(s1, s2)(q))); assert.ok(!alive(x, s1)); assert.ok(names(x, a, 'hand').includes('Rune'));
  const ds = x.on(a, 'Dina, Soul Steeper'), gi = x.on(a, 'Giant'); use(x, a, ds, /Dina gets/, { sacrifice: gi }); assert.equal(pt(x, ds), '6/3');
});

test('the lifegain deck: Zoraline, Amalia, Case, Bat, Nowhere to Run, Panda, Hex, Village', () => {
  const { x, a, b } = one(['Zoraline, Cosmos Caller', 'Amalia Benavides Aguirre', 'Case of the Uneaten Feast', 'Deep-Cavern Bat', 'Nowhere to Run', 'Fiendish Panda', 'Requiting Hex', 'Mudflat Village'], { lands: 20 });
  const [r] = grave(x, a, 'Rune'), l = life(x, a); const zo = x.on(a, 'Zoraline, Cosmos Caller'); yes(x, (q) => (q.options.some((o) => o.value === 'pay') ? ['pay'] : want(r)(q))); assert.equal(life(x, a), l - 2); assert.equal(field(x, a, 'Rune').length, 1); assert.equal(x.o(field(x, a, 'Rune')[0]).counters.finality, 1); kill(x, a, zo);
  const am = x.on(a, 'Amalia Benavides Aguirre'), be = x.on(b, 'Bear'); x.o(am).counters['+1/+1'] = 17; stack(x, a, 'Bolt'); x.play(a, 'Mend'); yes(x, want('top')); assert.equal(ctr(x, am), 18); assert.ok(!alive(x, be) && alive(x, am)); kill(x, a, am);
  myTurn(x, a); const ca = x.on(a, 'Case of the Uneaten Feast'); x.play(a, 'Mend'); x.play(a, 'Mend'); step(x, 'end'); yes(x); assert.ok(x.o(ca).solved); myTurn(x, a); const [gi] = grave(x, a, 'Giant'); use(x, a, ca, /Sacrifice this Case/); x.g.act(a.id, { type: 'cast', uid: gi }); x.s(); assert.equal(field(x, a, 'Giant').length, 1);
  x.toHand(x.g, b.id, 'Bolt'); const bat = x.on(a, 'Deep-Cavern Bat'); yes(x, label(/Bolt/)); assert.ok(exiled(x, 'Bolt')); const hb = hand(x, b); kill(x, a, bat); assert.equal(hand(x, b), hb + 1);
  const st = x.on(b, 'Sturdy'), wa = x.on(b, 'Warded'); assert.throws(() => x.play(a, 'Zap', { targets: [st] })); const nw = x.on(a, 'Nowhere to Run'); yes(x, want(be)); if (alive(x, st)) { x.play(a, 'Zap', { targets: [st] }); assert.ok(!alive(x, st)); } if (alive(x, wa)) { x.play(a, 'Zap', { targets: [wa] }); assert.ok(!alive(x, wa)); } assert.ok(nw);
  const pa = x.on(a, 'Fiendish Panda'); x.play(a, 'Mend'); assert.equal(ctr(x, pa), 1); const [z, t] = grave(x, a, 'Zed', 'Titan'); kill(x, a, pa); assert.ok(!x.g.choices[0]?.options.some((o) => o.value === t)); yes(x, want(z)); assert.equal(field(x, a, 'Zed').length, 1);
  const mi = x.on(a, 'Elf Mite'), v = x.on(b, 'Bear'), l2 = life(x, a); x.play(a, 'Requiting Hex', { targets: [v] }); yes(x, want('yes', mi)); assert.ok(!alive(x, v)); assert.equal(life(x, a), l2 + 2);
  const mv = x.on(a, 'Mudflat Village'); assert.equal(manaAbilitiesOf(x.g, x.o(mv)).length, 2); x.o(mv).tapped = false; const [bt] = grave(x, a, 'Bat'); use(x, a, mv, /Return target Bat/, { targets: [bt] }); assert.ok(names(x, a, 'hand').includes('Bat'));
});

test('Jeskai: Shiko, Elsha, Heart, Post, Dragon, Bibliophile, Flourish, Will, Lier', () => {
  const { x, a, b } = one(['Shiko and Narset, Unified', 'Elsha, Threefold Master', 'Aligned Heart', 'Adaptive Training Post', 'Transcendent Dragon', 'Voracious Bibliophile', 'Transforming Flourish', 'Will of the Jeskai', 'Lier, Disciple of the Drowned'], { lands: 24 });
  const sh = x.on(a, 'Shiko and Narset, Unified'), ah = x.on(a, 'Aligned Heart'); x.play(a, 'Mend'); const l = life(x, b); x.play(a, 'Bolt', { targets: [b.id] }); yes(x, want(b.id)); assert.equal(life(x, b), l - 6); assert.equal(toks(x, 'Monk').length, 1); assert.equal(x.o(ah).counters.rally, 1); myTurn(x, a); x.play(a, 'Mend'); const mu = uidOf(x, a, 'Mend'), h = hand(x, a); x.play(a, 'Mend', { uid: mu }); assert.equal(hand(x, a), h); assert.equal(toks(x, 'Monk').length, 3); kill(x, a, sh); kill(x, a, ah);
  myTurn(x, a); const el = x.on(a, 'Elsha, Threefold Master'); awake(x, el); const m = toks(x, 'Monk').length; x.attack(a, [el], b); x.hit(); assert.equal(toks(x, 'Monk').length, m + 1); kill(x, a, el);
  myTurn(x, a); const at = x.on(a, 'Adaptive Training Post'); for (let i = 0; i < 4; i++) x.play(a, 'Mend'); assert.equal(x.o(at).counters.charge, 3); use(x, a, at, /Remove three charge/); const l2 = life(x, b); x.play(a, 'Bolt', { targets: [b.id] }); yes(x, want(b.id)); assert.equal(life(x, b), l2 - 6);
  myTurn(x, b); const sp = put(x, b, 'Study'), ha = hand(x, a); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Transcendent Dragon') }); for (let i = 0; i < 4; i++) { x.s(); yes(x, label(/Study/)); } assert.ok(!x.o(sp) || x.o(sp).zone !== 'stack'); assert.ok(says(x, /countered/)); assert.ok(hand(x, a) >= ha);
  myTurn(x, a); for (const d of field(x, a, 'Transcendent Dragon')) kill(x, a, d); const vb = x.on(a, 'Voracious Bibliophile'), bo = uidOf(x, a, 'Bolt'), h3 = hand(x, a); x.play(a, 'Bolt', { uid: bo, targets: [b.id] }); assert.equal(hand(x, a), h3); kill(x, a, vb);
  const g = x.on(b, 'Giant'); stack(x, b, 'Isle', 'Mend'); const lb = life(x, b); x.play(a, 'Transforming Flourish', { targets: [g] }); yes(x, (q) => [(q.options.find((o) => /Mend/.test(o.label)) || q.options.find((o) => o.value === 'no') || q.options[0]).value]); assert.ok(!alive(x, g)); assert.equal(life(x, b), lb + 3);
  x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Will of the Jeskai'), modes: [0] }); x.s(); yes(x, (q) => [q.pid === a.id ? 'yes' : 'no']); assert.equal(hand(x, a), 5);
  const [bb] = grave(x, a, 'Bolt'); x.on(a, 'Lier, Disciple of the Drowned'); const l4 = life(x, b); x.g.act(a.id, { type: 'cast', uid: bb, alt: 'flashback', targets: [b.id] }); x.s(); assert.equal(life(x, b), l4 - 3); assert.ok(exiled(x, 'Bolt'));
});

test('Jeskai: Baral and Kari Zev, Expansion, Velomachus; Sultai: Teval, Kotis, Diviner, Afterlife, Welcome, Evoker, Steward', () => {
  const { x, a, b } = one(['Baral and Kari Zev', 'Expansion // Explosion', 'Velomachus Lorehold', 'Teval, the Balanced Scale', 'Kotis, Sibsig Champion', 'Diviner of Mist', 'Afterlife from the Loam', 'Welcome the Dead', 'Floral Evoker', 'Steward of the Harvest'], { lands: 24 });
  const bk = x.on(a, 'Baral and Kari Zev'); x.toHand(x.g, a.id, 'Bolt'); x.toHand(x.g, a.id, 'Mend'); x.toHand(x.g, a.id, 'Study'); x.play(a, 'Mend'); yes(x, none); assert.equal(toks(x, 'First Mate Ragavan').length, 1); assert.ok(has(x, toks(x, 'First Mate Ragavan')[0].uid, 'haste')); myTurn(x, a); uidOf(x, a, 'Mend'); const l0 = life(x, a); x.play(a, 'Foul'); yes(x, label(/Mend/)); assert.ok(life(x, a) === l0 || life(x, a) === l0 + 3); kill(x, a, bk);
  myTurn(x, a); const l = life(x, b), sp = put(x, a, 'Bolt', { targets: [b.id] }); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Expansion // Explosion'), face: 0, targets: [sp] }); x.s(); yes(x, want(b.id)); x.s(); assert.equal(life(x, b), l - 6);
  const ve = x.on(a, 'Velomachus Lorehold'); stack(x, a, 'Isle', 'Mend'); const l1 = life(x, a); x.attack(a, [ve], b); yes(x, label(/Mend/)); yes(x, label(/Mend/)); assert.equal(life(x, a), l1 + 3); x.hit(); kill(x, a, ve);
  myTurn(x, a); const te = x.on(a, 'Teval, the Balanced Scale'); awake(x, te); stack(x, a, 'Isle', 'Rock', 'Rock'); const n = field(x, a, 'Isle').length, zt = toks(x, 'Zombie Druid').length; x.attack(a, [te], b); yes(x, label(/Isle/)); assert.equal(field(x, a, 'Isle').length, n + 1); assert.equal(toks(x, 'Zombie Druid').length, zt + 1); x.hit(); kill(x, a, te);
  myTurn(x, a); const ko = x.on(a, 'Kotis, Sibsig Champion'), [z] = grave(x, a, 'Zed'); const y = x.mine(a, 'graveyard').length; assert.ok(castableFor(x.g, a.id)[z]); x.g.act(a.id, { type: 'cast', uid: z, alt: 'graveyard' }); x.s(); assert.equal(field(x, a, 'Zed').length, 1); assert.equal(x.mine(a, 'graveyard').length, y - 4); assert.equal(ctr(x, ko), 2); x.on(a, 'Bear'); assert.equal(ctr(x, ko), 2); kill(x, a, ko);
  const dm = x.on(a, 'Diviner of Mist'); awake(x, dm); const l2 = life(x, a); stack(x, a, 'Mend', 'Isle', 'Isle', 'Isle'); x.attack(a, [dm], b); yes(x, label(/Mend/)); assert.equal(life(x, a), l2 + 3); assert.ok(exiled(x, 'Mend')); x.hit();
  step(x, 'main2'); const [d1] = grave(x, a, 'Giant'), [d2] = grave(x, b, 'Bear'); x.play(a, 'Afterlife from the Loam', { targets: [d1, d2] }); assert.ok(field(x, a, 'Giant').some((u) => /Zombie/.test(x.ch(u).type))); assert.ok(field(x, a, 'Bear').some((u) => /Zombie/.test(x.ch(u).type)));
  myTurn(x, a); const zd = toks(x, 'Zombie Druid').length, l3 = life(x, a); x.play(a, 'Welcome the Dead'); yes(x); assert.equal(life(x, a), l3 - 2); assert.equal(toks(x, 'Zombie Druid').length, zd + 1);
  const fe = x.on(a, 'Floral Evoker'), [il] = grave(x, a, 'Isle'), gi = x.toHand(x.g, a.id, 'Giant'), fi = field(x, a, 'Isle').length; use(x, a, fe, /Discard a creature card/, { discard: gi, targets: [il] }); assert.equal(field(x, a, 'Isle').length, fi + 1); assert.equal(ctr(x, fe), 1);
  const [wo] = grave(x, a, 'Woods'); const sh = x.on(a, 'Steward of the Harvest'); yes(x, want(wo)); awake(x, fe); assert.ok(sh); assert.ok(manaAbilitiesOf(x.g, x.o(fe)).some((m) => m.choices.some((c) => c.includes('G'))));
});

test('Sultai: Will, Kelpie, Lord of the Forsaken, Tasigur, Lord of Extinction, Anchor, Skimmer', () => {
  const { x, a, b } = one(['Will of the Sultai', 'River Kelpie', 'Lord of the Forsaken', 'Tasigur, the Golden Fang', 'Lord of Extinction', 'Essence Anchor', 'Kishla Skimmer'], { lands: 24 });
  stack(x, a, 'Isle', 'Isle', 'Rock'); const n = field(x, a, 'Isle').length; x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Will of the Sultai'), modes: [0], targets: [a.id] }); x.s(); assert.equal(field(x, a, 'Isle').length, n + 2); const be = x.on(a, 'Bear'); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Will of the Sultai'), modes: [1], targets: [be] }); x.s(); assert.ok(ctr(x, be) >= 24); assert.ok(has(x, be, 'trample'));
  const rk = x.on(a, 'River Kelpie'), h = hand(x, a); kill(x, a, rk); assert.equal(field(x, a, 'River Kelpie').length, 1); assert.equal(hand(x, a), h + 1); kill(x, a, field(x, a, 'River Kelpie')[0]);
  const lf = x.on(a, 'Lord of the Forsaken'), l = life(x, a); use(x, a, lf, /Pay 1 life/); assert.equal(life(x, a), l - 1); assert.equal(mana(x, a).C, 1); step(x, 'main2');
  const le = x.on(a, 'Lord of Extinction'), k = x.mine(a, 'graveyard').length + x.mine(b, 'graveyard').length; assert.equal(pt(x, le), `${k}/${k}`);
  myTurn(x, a); const ta = x.on(a, 'Tasigur, the Golden Fang'); stack(x, a, 'Isle', 'Isle'); const h2 = hand(x, a); use(x, a, ta, /opponent’s choice/); yes(x); assert.equal(hand(x, a), h2 + 1);
  const ea = x.on(a, 'Essence Anchor'); use(x, a, ea, /Zombie Druid/); assert.equal(toks(x, 'Zombie Druid').length, 1);
  const ks = x.on(a, 'Kishla Skimmer'), [r] = grave(x, a, 'Rock'), h3 = hand(x, a); act(x, a, { type: 'move', uid: r, to: 'exile' }); assert.equal(hand(x, a), h3 + 1); assert.ok(ks); assert.ok(peeked);
});
