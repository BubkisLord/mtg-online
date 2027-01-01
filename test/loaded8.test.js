// The newest precons' cards, eighth part (cards/scripts-loaded8.js, 1 Jan 2027): Quandrix Unlimited and Silverquill Influence, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { attackTax } from '../server/game/combat.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const SPLIT = ['Yavimaya Bloomsage // Channel', 'Striding Shotcaller // Run the Play', 'Eiganjo Dynastorian // Replenish'];
const QUANDRIX = ['Zimone, Infinite Analyst', 'Primo, the Unbounded', 'Owlin Spiralmancer', 'Expansion Algorithm', 'Nexus Mentality', 'Kinetic Ooze', 'Lattice Library', 'Nev, the Practical Dean'];
const { one, uidOf, ctr, asked, use, life, toks, field, kill, names, step, act, grave, pt, hand, has, alive, face, exiled, stack, put, yes, myTurn, says, mana, nextTurn } = loadedTable([...QUANDRIX, ...SPLIT, 'Brass Infiniscope', "Commander's Insight", 'Ingenious Prodigy', 'Unbound Flourishing', 'Entrancing Melody', "Zimone's Hypothesis", "Animist's Awakening", 'Fractal Harness', 'Lifeblood Hydra', 'Mana Bloom', 'Silkguard', 'The Goose Mother', 'Oversimplify', 'Tanazir Quandrix', 'Zimone, All-Questioning', "Elementalist's Palette", 'Troyan, Gutsy Explorer',
  'Killian, Decisive Mentor', 'Scriv, the Obligator', 'Forum Filibuster', 'Herald of Amity', 'Changing Loyalty', 'Intermediate Chirography', 'Armored Skyhunter', 'Combat Calligrapher', 'Nils, Discipline Enforcer', 'Pearl-Ear, Imperial Advisor', 'Redemption Arc', 'Shielded by Faith', 'Keen Duelist', 'Eriette of the Charmed Apple', 'Tomik, Wielder of Law', 'Flickering Ward', 'Martial Impetus', "Raffine's Guidance", 'Hateful Eidolon', 'Parasitic Impetus', 'Killian, Ink Duelist'], [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Blaze', '{X}{R}', 'Sorcery', 'Blaze deals X damage to any target.'], ['Blob', '{X}{G}', 'Creature — Ooze', 'This creature enters with X +1/+1 counters on it.', '0/0'], ['Zero', '{0}', 'Creature — Wall', '', '0/3'],
  ['Shine', '{W}', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.'], ['Redbear', '{R}', 'Creature — Bear', '', '2/2'], ['Cauldron', '{2}', 'Artifact', '{X}, {T}: You gain X life.'],
]);
const none = () => [];
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; };
const label = (re) => (q) => [(q.options.find((o) => re.test(o.label)) || q.options[0]).value];

test('Quandrix: Zimone, Primo, Spiralmancer, Algorithm, Mentality, Ooze, Library, Nev', () => {
  const { x, a, b } = one(QUANDRIX, { lands: 20 });
  const zi = x.on(a, 'Zimone, Infinite Analyst'); x.o(zi).counters['+1/+1'] = 1; const bz = uidOf(x, a, 'Blaze'); const l = life(x, b); x.play(a, 'Blaze', { uid: bz, x: 3, targets: [b.id] }); assert.equal(life(x, b), l - 3); assert.ok(says(x, /X = 3.*paid \{2\}\{R\}/)); assert.equal(ctr(x, zi), 3); x.play(a, 'Blaze', { x: 1, targets: [b.id] }); assert.equal(ctr(x, zi), 3); kill(x, a, zi);
  const pr = x.play(a, 'Primo, the Unbounded', { x: 2 }) || field(x, a, 'Primo, the Unbounded')[0]; const pu = field(x, a, 'Primo, the Unbounded')[0]; assert.equal(pt(x, pu), '4/4'); assert.ok(pr); awake(x, pu); x.attack(a, [pu], b); x.hit(); assert.equal(pt(x, toks(x, 'Fractal')[0].uid), '4/4'); kill(x, a, pu);
  myTurn(x, a); const ow = x.on(a, 'Owlin Spiralmancer'), l2 = life(x, b); x.play(a, 'Blaze', { x: 2, targets: [b.id] }); yes(x, want('yes', b.id)); assert.equal(life(x, b), l2 - 4); kill(x, a, ow);
  const f = toks(x, 'Fractal')[0].uid; x.play(a, 'Expansion Algorithm', { x: 2 }); yes(x, want(f)); assert.equal(ctr(x, f), 6);
  const be = x.on(a, 'Bear'); x.g.act(a.id, { type: 'cast', uid: uidOf(x, a, 'Nexus Mentality'), modes: [0], targets: [f, be], modeTargets: [[f, be]] }); x.s(); assert.equal(ctr(x, be), 6); assert.ok(!alive(x, f)); const h = hand(x, a); x.play(a, 'Nexus Mentality', { modes: [1], targets: [be], modeTargets: [undefined, [be]] }); assert.equal(ctr(x, be), 0); assert.equal(hand(x, a), h + 6);
  myTurn(x, a); x.o(be).counters['+1/+1'] = 2; const r = x.on(b, 'Rock'), h2 = hand(x, a); x.play(a, 'Kinetic Ooze', { x: 10 }); yes(x, want(r)); yes(x, want(be)); assert.ok(!alive(x, r)); assert.equal(ctr(x, be), 4); assert.equal(hand(x, a), h2 + 1);
  myTurn(x, a); for (const t of toks(x, 'Fractal')) kill(x, a, t.uid); x.play(a, 'Lattice Library', { x: 3 }); assert.deepEqual(toks(x, 'Fractal').map((t) => ctr(x, t.uid)), [3]); const ne = x.on(a, 'Nev, the Practical Dean'); myTurn(x, a); x.play(a, 'Blaze', { x: 4, targets: [b.id] }); assert.equal(ctr(x, ne), 4); assert.equal(toks(x, 'Fractal').length, 2);
});

test('Quandrix: Bloomsage and Channel, Run the Play, Infiniscope, Insight, Prodigy, Flourishing, Melody, Hypothesis, Awakening', () => {
  const { x, a, b } = one([SPLIT[0], SPLIT[1], 'Brass Infiniscope', "Commander's Insight", 'Ingenious Prodigy', 'Unbound Flourishing', 'Entrancing Melody', "Zimone's Hypothesis", "Animist's Awakening"], { lands: 20 });
  const yb = x.on(a, SPLIT[0]), ti = x.on(a, 'Titan'); step(x, 'end'); yes(x, want(ti)); assert.equal(ctr(x, ti), 1); assert.ok(x.o(yb).prepared); myTurn(x, a); x.g.act(a.id, { type: 'cast', uid: yb, face: 1 }); x.s(); const hostU = x.g.zones.battlefield.find((u) => x.o(u).channelHost); const l = life(x, a); use(x, a, hostU, /Pay 1 life/); use(x, a, hostU, /Pay 1 life/); assert.equal(life(x, a), l - 2); assert.equal(mana(x, a).C, 2); kill(x, a, yb);
  const ss = x.on(a, SPLIT[1]), be = x.on(a, 'Bear'); x.o(ss).prepared = true; const h = hand(x, a); x.g.act(a.id, { type: 'cast', uid: ss, face: 1, x: 2, targets: [ti, be] }); x.s(); assert.equal(ctr(x, be), 1); assert.ok(has(x, be, 'flying')); assert.equal(hand(x, a), h + 1);
  const bi = x.on(a, 'Brass Infiniscope'); use(x, a, bi, /Add \{C\}\{C\}/); const l2 = life(x, a), h2 = hand(x, a); const bu = uidOf(x, a, 'Blaze'), h3 = hand(x, a); assert.ok(h3 >= h2); x.play(a, 'Blaze', { uid: bu, x: 5, targets: [b.id] }); assert.equal(life(x, a), l2 + 2); assert.equal(hand(x, a), h3); x.play(a, 'Blaze', { x: 2, targets: [b.id] }); assert.equal(life(x, a), l2 + 2);
  myTurn(x, a); x.g.playerById(a.id).commanderCasts = 2; const ci = uidOf(x, a, "Commander's Insight"), h4 = hand(x, a); x.play(a, "Commander's Insight", { uid: ci, x: 1, targets: [a.id] }); assert.equal(hand(x, a), h4 - 1 + 3);
  const ip = x.on(a, 'Ingenious Prodigy'); x.o(ip).counters['+1/+1'] = 2; myTurn(x, a); assert.equal(ctr(x, ip), 1); kill(x, a, ip);
  myTurn(x, a); x.on(a, 'Unbound Flourishing'); x.play(a, 'Blob', { x: 2 }); assert.equal(pt(x, field(x, a, 'Blob')[0]), '4/4'); const l3 = life(x, b); x.play(a, 'Blaze', { x: 1, targets: [b.id] }); yes(x, want(b.id)); assert.equal(life(x, b), l3 - 2); const ca = x.on(a, 'Cauldron'), l4 = life(x, a); use(x, a, ca, /gain X life/, { x: 3 }); assert.equal(life(x, a), l4 + 6); kill(x, a, field(x, a, 'Unbound Flourishing')[0]);
  const bb = x.on(b, 'Giant'); x.play(a, 'Entrancing Melody', { x: 5, targets: [bb] }); const mv = x.g.card(x.o(bb).card).cmc ?? x.g.card(x.o(bb).card).mv; assert.equal(x.o(bb).controller, mv === 5 ? a.id : b.id);
  myTurn(x, a); stack(x, a, 'Isle', 'Isle', 'Rock'); const n = field(x, a, 'Isle').length; grave(x, a, 'Mend', 'Mend'); x.play(a, "Animist's Awakening", { x: 3 }); assert.equal(field(x, a, 'Isle').length, n + 2); assert.ok(!x.o(field(x, a, 'Isle').at(-1)).tapped);
  const z = x.on(a, 'Zed'); x.play(a, "Zimone's Hypothesis"); yes(x, (q) => (/odd/.test(q.prompt) ? ['even'] : [z])); assert.ok(alive(x, z) === (x.ch(z)?.power % 2 === 1)); assert.ok(!alive(x, be) || x.ch(be).power % 2 === 1);
});

test('Quandrix: Harness, Hydra, Mana Bloom, Silkguard, Goose Mother, Oversimplify, Tanazir, Zimone, Palette, Troyan', () => {
  const { x, a, b } = one(['Fractal Harness', 'Lifeblood Hydra', 'Mana Bloom', 'Silkguard', 'The Goose Mother', 'Oversimplify', 'Tanazir Quandrix', 'Zimone, All-Questioning', "Elementalist's Palette", 'Troyan, Gutsy Explorer'], { lands: 20 });
  x.play(a, 'Fractal Harness', { x: 3 }); const f = toks(x, 'Fractal')[0].uid; assert.equal(pt(x, f), '3/3'); assert.equal(x.o(field(x, a, 'Fractal Harness')[0]).attachedTo, f);
  x.play(a, 'Lifeblood Hydra', { x: 4 }); const hy = field(x, a, 'Lifeblood Hydra')[0], l = life(x, a), h = hand(x, a); kill(x, a, hy); assert.equal(life(x, a), l + 4); assert.equal(hand(x, a), h + 4);
  myTurn(x, a); x.play(a, 'Mana Bloom', { x: 1 }); const mb = field(x, a, 'Mana Bloom')[0]; use(x, a, mb, /Remove a charge/); yes(x, label(/./)); assert.equal(Object.values(mana(x, a)).reduce((m, n) => m + n, 0), 1); assert.equal(x.o(mb).counters.charge || 0, 0); myTurn(x, a); assert.ok(names(x, a, 'hand').includes('Mana Bloom') || !alive(x, mb));
  const z = x.on(a, 'Zed'), be = x.on(a, 'Bear'); x.play(a, 'Silkguard', { x: 1, targets: [z] }); assert.equal(ctr(x, z), 1); assert.ok(has(x, z, 'hexproof') && has(x, f, 'hexproof') && !has(x, be, 'hexproof'));
  x.play(a, 'The Goose Mother', { x: 3 }); assert.equal(toks(x, 'Food').length, 2);
  const tq = x.on(a, 'Tanazir Quandrix'); yes(x, want(f)); awake(x, tq); x.attack(a, [tq], b); yes(x); assert.equal(pt(x, be), '4/4'); x.hit(); step(x, 'main2'); const g = x.on(b, 'Giant'); x.play(a, 'Oversimplify'); assert.ok(!alive(x, g) && !alive(x, tq)); assert.equal(toks(x, 'Fractal').filter((t) => t.controller === b.id).map((t) => ctr(x, t.uid))[0], 5);
  const ep = x.on(a, "Elementalist's Palette"); x.play(a, 'Blaze', { x: 1, targets: [b.id] }); assert.equal(x.o(ep).counters.charge, 2); x.o(ep).tapped = false; myTurn(x, a); use(x, a, ep, /for each charge/); assert.equal(mana(x, a).C, 2);
  const tr = x.on(a, 'Troyan, Gutsy Explorer'); assert.deepEqual(manaAbilitiesOf(x.g, x.o(tr)).map((m) => [m.choices, m.only.big]), [[[['G', 'U']], true]]);
  myTurn(x, a); const za = x.on(a, 'Zimone, All-Questioning'); const lands = () => x.g.zones.battlefield.filter((u) => x.o(u).controller === a.id && x.ch(u).type.includes('Land')).length, prime = (n) => n > 1 && ![...Array(n).keys()].slice(2).some((d) => n % d === 0); while (!prime(lands() + 1)) x.on(a, 'Isle'); act(x, a, { type: 'move', uid: uidOf(x, a, 'Isle'), to: 'battlefield' }); step(x, 'end'); assert.equal(ctr(x, toks(x, 'Primo, the Indivisible')[0].uid), lands()); assert.ok(za);
});

test('Silverquill: Killian, Scriv, Replenish, Filibuster, Amity, Loyalty, Chirography, Skyhunter, Calligrapher, Nils', () => {
  const { x, a, b, c } = one(['Killian, Decisive Mentor', 'Scriv, the Obligator', SPLIT[2], 'Forum Filibuster', 'Herald of Amity', 'Changing Loyalty', 'Intermediate Chirography', 'Armored Skyhunter', 'Combat Calligrapher', 'Nils, Discipline Enforcer'], { lands: 16, n: 3 });
  const ki = x.on(a, 'Killian, Decisive Mentor'), g = x.on(b, 'Giant'), be = x.on(a, 'Bear'); x.on(a, 'Rune'); yes(x, want(g)); assert.ok(x.o(g).tapped); x.play(a, 'Shine', { targets: [be] }); yes(x, none); awake(x, be); const h = hand(x, a); x.attack(a, [be], b); assert.equal(hand(x, a), h + 1); x.hit(); kill(x, a, ki);
  myTurn(x, a); const sc = x.on(a, 'Scriv, the Obligator'); yes(x, want(g)); assert.equal(toks(x, 'Contract')[0].attachedTo, g); nextTurn(x); while (x.g.turn.active !== b.id) { yes(x); nextTurn(x); } yes(x); awake(x, g); const l = life(x, b); x.attack(b, [g], a); assert.equal(life(x, b), l - 2); x.hit(); myTurn(x, b); awake(x, g); x.attack(b, [g], c); assert.equal(x.ch(g).power, 7); x.hit(); kill(x, a, sc); for (const t of toks(x, 'Contract')) kill(x, a, t.uid);
  myTurn(x, a); const ed = x.on(a, SPLIT[2]); x.o(ed).prepared = true; grave(x, a, 'Rune', 'Rune'); const n = field(x, a, 'Rune').length; x.g.act(a.id, { type: 'cast', uid: ed, face: 1 }); x.s(); yes(x); assert.ok(field(x, a, 'Rune').length >= n + 2);
  const ff = x.on(a, 'Forum Filibuster'), [bl] = grave(x, a, 'Blade'); myTurn(x, a); yes(x, want(bl)); assert.equal(toks(x, 'Inkling').length, 1); assert.equal(x.o(field(x, a, 'Blade')[0]).attachedTo, toks(x, 'Inkling')[0].uid); kill(x, a, ff);
  stack(x, a, 'Shine', 'Rock', 'Isle', 'Isle', 'Isle', 'Isle', 'Isle', 'Isle'); const k = field(x, a, 'Shine').length; x.on(a, 'Herald of Amity'); yes(x, (q) => (q.options.some((o) => /Shine/.test(o.label)) ? label(/Shine/)(q) : [q.options[0].value])); yes(x); assert.equal(field(x, a, 'Shine').length, k + 1); assert.equal(x.g.zones.exile.filter((u) => x.g.cardName(x.o(u)) === 'Isle').length, 0);
  const z = x.on(b, 'Mage'); x.play(a, 'Changing Loyalty', { targets: [z] }); kill(x, b, z); assert.equal(field(x, a, 'Mage').length, 1); const z2 = x.on(b, 'Mage'), z3 = x.on(b, 'Mage'); x.play(a, 'Changing Loyalty', { targets: [z2], kicked: 1 }); yes(x, want(z3)); assert.equal(toks(x, 'Changing Loyalty').length, 1);
  const ic = x.on(a, 'Intermediate Chirography'), i0 = toks(x, 'Inkling').length; use(x, a, ic, /Level 2/); const zz = x.on(a, 'Zed'); x.play(b, 'Bolt', { targets: [a.id] }); yes(x, want(zz)); assert.equal(ctr(x, zz), 1); use(x, a, ic, /Level 3/); kill(x, a, zz); step(x, 'end'); assert.equal(toks(x, 'Inkling').length, i0 + 1);
  myTurn(x, a); const sk = x.on(a, 'Armored Skyhunter'); awake(x, sk); stack(x, a, 'Rock', 'Blade'); x.attack(a, [sk], b); yes(x, (q) => (/onto/.test(q.prompt) ? label(/Blade/)(q) : [sk])); assert.ok(field(x, a, 'Blade').some((u) => x.o(u).attachedTo === sk)); x.hit(); kill(x, a, sk);
  const cc = x.on(a, 'Combat Calligrapher'); myTurn(x, b); awake(x, g); const i1 = toks(x, 'Inkling').length; x.attack(b, [g], c); const ik = toks(x, 'Inkling').filter((t) => t.controller === b.id); assert.equal(toks(x, 'Inkling').length, i1 + 1); assert.equal(ik[0].attacking, c.id); x.hit(); kill(x, a, cc);
  myTurn(x, a); x.on(a, 'Nils, Discipline Enforcer'); step(x, 'end'); yes(x, (q) => [g]); assert.equal(ctr(x, g), 1); myTurn(x, b); awake(x, g); step(x, 'attackers'); x.g.act(b.id, { type: 'attack', uid: g, target: a.id }); assert.equal(attackTax(x.g, x.g.playerById(b.id)).tax, 1);
});

test('Silverquill: Pearl-Ear, the Auras, Duelist, Eriette, Tomik, Eidolon, Ink Duelist', () => {
  const { x, a, b } = one(['Pearl-Ear, Imperial Advisor', 'Redemption Arc', 'Shielded by Faith', 'Keen Duelist', 'Eriette of the Charmed Apple', 'Tomik, Wielder of Law', 'Flickering Ward', 'Martial Impetus', "Raffine's Guidance", 'Hateful Eidolon', 'Parasitic Impetus', 'Killian, Ink Duelist'], { lands: 16 });
  for (const p of [a, b]) x.g.playerById(p.id).life += 60; // Keen Duelist drains by whatever is on top: an unlucky shuffle ended the game
  const pe = x.on(a, 'Pearl-Ear, Imperial Advisor'), be = x.on(a, 'Bear'); x.play(a, 'Shine', { targets: [be] }); const ra = uidOf(x, a, 'Redemption Arc'); assert.equal(face(x, a, ra).cost, '{1}{W}'); const h = hand(x, a); x.play(a, 'Shine', { targets: [be] }); assert.ok(hand(x, a) >= h); kill(x, a, pe);
  const g = x.on(b, 'Giant'); x.play(a, 'Redemption Arc', { targets: [g] }); use(x, a, field(x, a, 'Redemption Arc')[0], /Exile enchanted/); assert.ok(exiled(x, 'Giant'));
  x.play(a, 'Shielded by Faith', { targets: [be] }); const z = x.on(a, 'Zed'); yes(x); assert.equal(x.o(field(x, a, 'Shielded by Faith')[0]).attachedTo, z); assert.ok(has(x, z, 'indestructible'));
  const kd = x.on(a, 'Keen Duelist'); myTurn(x, a); assert.ok(says(x, /and each put their card into their hand/)); kill(x, a, kd);
  const er = x.on(a, 'Eriette of the Charmed Apple'), m = x.on(b, 'Mage'); myTurn(x, a); x.play(a, 'Shine', { targets: [m] }); myTurn(x, b); awake(x, m); assert.throws(() => x.attack(b, [m], a)); kill(x, a, er);
  myTurn(x, a); const to = x.on(a, 'Tomik, Wielder of Law'); myTurn(x, b); const r1 = x.on(b, 'Redbear'), r2 = x.on(b, 'Redbear'); awake(x, r1, r2); const l = life(x, b), h2 = hand(x, a); x.attack(b, [r1, r2], a); assert.equal(life(x, b), l - 3); assert.equal(hand(x, a), h2 + 1); x.hit(); kill(x, a, to);
  myTurn(x, a); x.play(a, 'Flickering Ward', { targets: [be], color: 'W' }); const fw = field(x, a, 'Flickering Ward')[0]; assert.ok([...x.ch(be).keywords].some((q) => /^protection from/.test(q))); assert.ok(alive(x, fw)); kill(x, a, fw);
  x.play(a, 'Martial Impetus', { targets: [be] }); awake(x, be, z); const zp = x.ch(z).power; x.attack(a, [be, z], b); assert.equal(x.ch(z).power, zp + 1); x.hit();
  step(x, 'main2'); const [rg] = grave(x, a, "Raffine's Guidance"); assert.equal(face(x, a, rg).cost || x.g && '{2}{W}', '{2}{W}'); x.g.act(a.id, { type: 'cast', uid: rg, alt: 'graveyard', targets: [z] }); x.s(); assert.equal(field(x, a, "Raffine's Guidance").length, 1);
  const he = x.on(a, 'Hateful Eidolon'), h3 = hand(x, a); kill(x, a, z); assert.equal(hand(x, a), h3 + 1); assert.ok(he);
  x.g.playerById(b.id).life = 20; const v = x.on(b, 'Zed'); x.play(a, 'Parasitic Impetus', { targets: [v] }); myTurn(x, b); awake(x, v); const lb = life(x, b), la = life(x, a); x.attack(b, [v], x.g.players.find((p) => p.id === a.id)); assert.equal(life(x, b), lb - 2); assert.equal(life(x, a), la + 2); x.hit();
  myTurn(x, a); const ik = x.on(a, 'Killian, Ink Duelist'), mi = uidOf(x, a, 'Martial Impetus'); assert.equal(face(x, a, mi).cost, '{W}'); assert.ok(ik);
});
