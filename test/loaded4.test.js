// The newest precons' cards, fourth part (cards/scripts-loaded4.js, 31 Dec 2026): Multiverse Reforged and the Marvel decks, each with its real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadedTable } from './loaded-table.js';
import { LOADED4_SCRIPTS } from '../server/cards/scripts-loaded4.js';
import { cantAttack, cantBlock, attackablePermanents } from '../server/game/combat.js';

const { one, uidOf, ctr, pickLabel, asked, swing, mana, peeked, use, life, toks, field, kill, names, step, nextTurn, inCommand, stops, act, grave, pt, hand, has, alive, face, exiled, stack, put, yes, myTurn, emptyHand, says } = loadedTable(Object.keys(LOADED4_SCRIPTS), [
  ['Titan', '{6}', 'Creature — Giant', '', '8/8'], ['Sphinx', '{4}', 'Creature — Sphinx', '', '3/3'], ['Goat', '{G}', 'Creature — Goat', '', '0/2'], ['Bird', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']], ['Relic', '{2}', 'Legendary Artifact', ''], ['Curse', '{B}', 'Enchantment', ''],
  ['Quick', '{W}', 'Creature — Human', 'First strike', '2/2', ['First strike']], ['Rhinoceros', '{3}', 'Creature — Rhino', '', '4/4'], ['Goon', '{B}', 'Creature — Human Villain', '', '1/1'], ['Wither', '{B}', 'Instant', 'Put a -1/-1 counter on target creature.'], ['Horn', '{4}', 'Artifact', ''],
]);
const all = (c) => c.options.map((o) => o.value), none = () => [];
const act_life = (x, p, n) => act(x, p, { type: 'life', pid: p.id, delta: n });
const want = (...vs) => (q) => { const l = vs.filter((v) => q.options.some((o) => o.value === v)); return l.length ? l : [q.options[0].value]; }; // these where they're offered, else the first answer
const awake = (x, ...us) => { for (const u of us) { x.o(u).summoningSick = false; x.o(u).tapped = false; } };

test('Multiverse Reforged: Jace, Nissa, Omnath, Dack', () => {
  const { x, a, b, c } = one(['Jace, Multiverse Architect', 'Nissa, Leyline Tamer', 'Omnath, Locus of the Void', 'Dack Fayden, Helping Hand'], { lands: 30, n: 3 });
  const j = x.on(a, 'Jace, Multiverse Architect'); uidOf(x, a, 'Rock'); const h = hand(x, a); use(x, a, j, /^\+1/); yes(x, (q) => [q.options.find((o) => o.label === 'Rock').value]); assert.equal(hand(x, a), h + 1); assert.equal(x.g.cardName(x.o(x.mine(a, 'library').at(-1))), 'Rock');
  myTurn(x, b); step(x, 'beginCombat'); assert.equal(x.g.choices[0].pid, b.id); x.say('no'); assert.ok(!attackablePermanents(x.g, b.id).some((p) => p.uid === j)); myTurn(x, c); step(x, 'beginCombat'); x.say('yes'); assert.ok(attackablePermanents(x.g, c.id).some((p) => p.uid === j));
  myTurn(x, a); const be = x.on(a, 'Bear'); stack(x, a, 'Rock', 'Isle', 'Titan'); use(x, a, j, /^−3/, { targets: [be] }); assert.ok(exiled(x, 'Bear')); assert.equal(field(x, a, 'Titan').length, 1);
  x.on(a, 'Nissa, Leyline Tamer'); myTurn(x, a); stack(x, a, 'Rock', 'Isle', 'Giant', 'Bear'); const h2 = hand(x, a); x.on(a, 'Isle'); assert.equal(hand(x, a), h2 + 1); assert.equal(field(x, a, 'Giant').length, 1); x.on(a, 'Isle'); assert.equal(field(x, a, 'Bear').length, 0); for (const u of field(x, a, 'Nissa, Leyline Tamer')) kill(x, a, u);
  const o = x.on(a, 'Omnath, Locus of the Void'); x.on(a, 'Isle'); assert.equal(mana(x, a).C, 2); assert.equal(pt(x, o), '8/8'); x.g.playerById(a.id).manaPool.R = 1; x.g.act(a.id, { type: 'nextStep' }); x.s(); assert.equal(mana(x, a).C, 3); assert.equal(pt(x, o), '9/9');
  myTurn(x, a); kill(x, a, o); stack(x, a, 'Titan', 'Rock', 'Bear', 'Giant'); x.on(a, 'Dack Fayden, Helping Hand'); assert.equal(asked(x), 1); x.say(c.id); assert.equal(field(x, c, 'Titan').length, 1); assert.equal(field(x, b, 'Bear').length, 1); assert.ok(x.o(field(x, c, 'Titan')[0]).goadedForever.includes(a.id));
});

test("Multiverse Reforged: Teferi's Reproach, Avacyn, Jhoira, Venser, Niv-Mizzet, Tamiyo", () => {
  const { x, a, b } = one(["Teferi's Reproach", 'Avacyn, Angel of Horror', 'Jhoira, Weatherlight Corsair', 'Venser, Fervent Forger', 'Niv-Mizzet, Ghost Counsel', 'Tamiyo, Upriser Crowned'], { lands: 30 });
  const r = x.on(b, 'Rock'); x.play(a, "Teferi's Reproach", { targets: [b.id] }); assert.ok(!alive(x, r)); assert.ok(field(x, b, 'Rainbow').length); assert.ok(exiled(x, "Teferi's Reproach")); stops(x, () => put(x, a, 'Leech', { targets: [b.id] }), /target/i); myTurn(x, b); assert.ok(alive(x, r));
  myTurn(x, a); const av = x.on(a, 'Avacyn, Angel of Horror'), be = x.on(a, 'Bear'); kill(x, a, be); step(x, 'end'); yes(x); assert.equal(field(x, a, 'Bear').length, 1); kill(x, a, av); myTurn(x, a);
  stack(x, b, 'Bear', 'Study', 'Relic'); const l = life(x, a); x.on(a, 'Jhoira, Weatherlight Corsair'); yes(x, () => [b.id]); assert.equal(field(x, a, 'Relic').length, 1); assert.equal(life(x, a), l - 2); for (const u of field(x, a, 'Jhoira, Weatherlight Corsair')) kill(x, a, u);
  const g = x.on(b, 'Giant'), v = x.on(a, 'Venser, Fervent Forger'); yes(x, (q) => [q.options.find((o) => o.value === g || /two tokens/.test(o.label))?.value ?? q.options.at(-1).value]); assert.equal(toks(x, 'Giant').length, 2); assert.ok(has(x, toks(x, 'Giant')[0].uid, 'haste')); step(x, 'end'); yes(x); myTurn(x, a); assert.equal(toks(x, 'Giant').length, 0); kill(x, a, v);
  const bolt = put(x, b, 'Bolt', { targets: [a.id] }), l2 = life(x, b); x.play(a, 'Venser, Fervent Forger'); yes(x, (q) => [q.options.find((o) => o.value === bolt || o.value === b.id || /Copy target/.test(o.label))?.value ?? q.options[0].value]); assert.equal(life(x, b), l2 - 6);
  x.on(a, 'Niv-Mizzet, Ghost Counsel'); const l3 = life(x, a), h = hand(x, a); x.play(a, 'Mend'); x.say('yes'); assert.equal(life(x, a), l3); assert.equal(hand(x, a), h + 3);
  x.on(a, 'Tamiyo, Upriser Crowned'); assert.equal(x.g.monarch, a.id); myTurn(x, b); awake(x, g); const z = x.on(b, 'Zed'); awake(x, z); x.attack(b, [g, z], a); x.hit(); yes(x, none); assert.equal(ctr(x, g, 'stun'), 1); assert.equal(ctr(x, z, 'stun'), 1); assert.ok(x.o(g).tapped);
});

test('Multiverse Reforged: Ur-Sphinx, Darksteel Angel, Ginger, Overlord, Emissary, Staff', () => {
  const { x, a, b } = one(['The Ur-Sphinx', 'Darksteel Angel', 'Ginger, Queen of Sweets', 'Overlord of the Mistmoors', "Serra's Emissary", 'Staff of the Storyteller'], { lands: 30 });
  inCommand(x, a, 'The Ur-Sphinx'); const s = uidOf(x, a, 'Sphinx'); assert.equal(face(x, a, s).cost.replace(/\D/g, ''), '3'); const u = x.on(a, 'The Ur-Sphinx'), s2 = x.on(a, 'Sphinx'); myTurn(x, a); stack(x, b, 'Squad', 'Isle'); stack(x, a, 'Isle', 'Isle', 'Isle'); x.attack(a, [u, s2], b); x.say(x.g.choices[0].options[0].value); assert.equal(toks(x, 'Soldier').length, 2); assert.equal(names(x, b, 'graveyard').filter((n) => n === 'Isle').length, 1); x.hit(); kill(x, a, u);
  x.on(a, 'Darksteel Angel'); myTurn(x, a); x.play(b, 'Wither', { targets: [s2] }); assert.equal(x.o(s2).counters['-1/-1'] || 0, 0);
  x.on(a, 'Ginger, Queen of Sweets'); myTurn(x, b); assert.equal(toks(x, 'Gingerbrute').length, 1); const gb = toks(x, 'Gingerbrute')[0].uid; use(x, a, gb, /can’t be blocked/); assert.ok(cantBlock(x.g, x.o(x.on(b, 'Bear')), x.o(gb))); awake(x, gb); const l = life(x, a); use(x, a, gb, /gain 3 life/); assert.equal(life(x, a), l + 3);
  myTurn(x, a); const st = x.on(a, 'Staff of the Storyteller'); assert.equal(ctr(x, st, 'story'), 1); x.on(a, 'Overlord of the Mistmoors'); assert.equal(toks(x, 'Insect').length, 2); assert.equal(ctr(x, st, 'story'), 2);
  const e = x.on(a, "Serra's Emissary"); pickLabel(x, /Instant/); const z = put(x, b, 'Peek'); assert.ok(z); x.s(); stops(x, () => put(x, b, 'Bolt', { targets: [e] }), /target/i); stops(x, () => put(x, b, 'Bolt', { targets: [a.id] }), /target/i); 
  kill(x, a, e); x.on(a, "Serra's Emissary"); pickLabel(x, /Creature/); assert.ok(cantBlock(x.g, x.o(field(x, b, 'Bear')[0]), x.o(s2))); myTurn(x, b); const bb = field(x, b, 'Bear')[0]; awake(x, bb); const l2 = life(x, a); x.attack(b, [bb], a); x.hit(); assert.equal(life(x, a), l2);
});

test('Multiverse Reforged: Sunfall, Mass Polymorph, Occult Epiphany, Converter, Proteus Staff, Spire, Jace tokens', () => {
  const { x, a, b } = one(['Sunfall', 'Mass Polymorph', 'Occult Epiphany', 'Currency Converter', 'Proteus Staff', 'Restless Spire', 'Plan for All Outcomes', 'Fatehold Charm'], { lands: 30 });
  x.on(a, 'Bear'); x.on(b, 'Giant'); x.play(a, 'Sunfall'); assert.equal(field(x, b, 'Giant').length, 0); const inc = toks(x, 'Incubator')[0]; assert.equal(inc.counters['+1/+1'], 2);
  x.on(a, 'Bear'); x.on(a, 'Zed'); stack(x, a, 'Rock', 'Titan', 'Isle', 'Giant', 'Bear'); x.play(a, 'Mass Polymorph'); assert.equal(field(x, a, 'Titan').length + field(x, a, 'Giant').length, 2); assert.equal(field(x, a, 'Bear').length, 0);
  emptyHand(x, a); stack(x, a, 'Golem', 'Isle', 'Peek'); x.play(a, 'Occult Epiphany', { x: 2 }); yes(x, all); assert.equal(toks(x, 'Spirit').length, 3); // artifact, creature, land
  myTurn(x, a); const cc = x.on(a, 'Currency Converter'), bin = uidOf(x, a, 'Isle'); for (const u of x.mine(a, 'hand')) if (u !== bin) act(x, a, { type: 'move', uid: u, to: 'library' }); stack(x, a, 'Bear', 'Bear'); act(x, a, { type: 'move', uid: bin, to: 'graveyard' }); yes(x); assert.ok(exiled(x, 'Isle')); use(x, a, cc, /Put a card exiled/); yes(x); assert.equal(toks(x, 'Treasure').length, 1); assert.ok(names(x, a, 'graveyard').includes('Isle'));
  const p = x.on(a, 'Proteus Staff'), t = x.on(b, 'Bear'); stack(x, b, 'Rock', 'Giant'); use(x, a, p, /bottom of its owner/, { targets: [t] }); assert.ok(!alive(x, t)); assert.equal(field(x, b, 'Giant').length, 1);
  const sp = x.on(a, 'Restless Spire'); use(x, a, sp, /2\/1/); assert.equal(pt(x, sp), '2/1'); assert.ok(has(x, sp, 'first strike'));
  const r = x.on(b, 'Rock'); x.on(a, 'Plan for All Outcomes'); yes(x, want(r)); assert.ok(!alive(x, r)); myTurn(x, a); x.play(a, 'Mend'); const j = toks(x, 'Jace')[0]; assert.equal(j.counters.loyalty, 1); x.play(a, 'Mend'); assert.equal(j.counters.loyalty, 1);
  const h = hand(x, a); x.play(a, 'Fatehold Charm', { modes: [0] }); assert.equal(hand(x, a), h + 1); assert.equal(j.counters.loyalty, 3); use(x, a, j.uid, /Draw a card/); assert.equal(hand(x, a), h + 2); assert.equal(toks(x, 'Jace').length, 0);
  const gg = field(x, b, 'Giant')[0]; x.play(a, 'Fatehold Charm', { modes: [1], targets: [gg] }); assert.ok(!alive(x, gg)); const tt = x.on(a, 'Bear'); x.play(a, 'Fatehold Charm', { modes: [2] }); assert.equal(pt(x, tt), '3/4');
});

test('Doom Prevails: Doom, Molecule Man, Extract Power, Glorious Purpose, Zemo, Kang Dynasty, Ultron', () => {
  const { x, a, b, c } = one(['Doctor Doom, King of Latveria', 'Molecule Man', 'Extract Power', 'Glorious Purpose', 'Helmut Zemo, Mastermind', 'Kang Dynasty', 'Age of Ultron', 'Villainous Hideout'], { lands: 30, n: 3 });
  x.on(a, 'Doctor Doom, King of Latveria'); const isl = uidOf(x, a, 'Isle'), l = life(x, b); act(x, a, { type: 'move', uid: isl, to: 'graveyard' }); assert.equal(life(x, b), l - 2); act(x, a, { type: 'move', uid: uidOf(x, a, 'Rock'), to: 'graveyard' }); assert.equal(life(x, b), l - 2); for (const u of field(x, a, 'Doctor Doom, King of Latveria')) kill(x, a, u);
  const mm = x.on(a, 'Molecule Man'); nextTurn(x); stack(x, a, 'Peek', 'Titan'); x.play(a, 'Peek', {}); const got = x.mine(a, 'hand').at(-1); assert.ok(x.o(got).miracle != null || names(x, a, 'hand').includes('Peek')); const f = x.g.playerById(a.id) && face(x, a, got, 0); assert.ok(f); kill(x, a, mm); myTurn(x, a);
  stack(x, a, 'Rock'); stack(x, b, 'Bear'); stack(x, c, 'Isle'); x.play(a, 'Extract Power'); const ex = x.g.zones.exile.filter((u) => x.o(u).playableBy?.free); assert.equal(ex.length, 3); x.g.act(a.id, { type: 'cast', uid: ex.find((u) => x.g.card(x.o(u).card).name === 'Bear') }); x.s(); assert.equal(field(x, a, 'Bear').length, 1);
  const gp = x.on(a, 'Glorious Purpose'), hq = x.on(a, 'Villainous Hideout'), v = x.on(a, 'Goon'); emptyHand(x, a); uidOf(x, a, 'Bear'); use(x, a, hq, /connives/, { targets: [v] }); yes(x, (q) => [q.options.find((o) => o.label === 'Bear')?.value ?? q.options[0].value]); assert.equal(ctr(x, v), 2); assert.equal(ctr(x, gp, 'plan'), 1);
  x.o(gp).counters.plan = 5; x.o(hq).tapped = false; stack(x, a, 'Isle', 'Isle', 'Isle', 'Squad', 'Bear'); use(x, a, hq, /connives/, { targets: [v] }); yes(x, (q) => [q.options[0].value]); assert.ok(!alive(x, gp)); assert.equal(toks(x, 'Soldier').length, 2); assert.ok(names(x, a, 'hand').filter((n) => n === 'Isle').length >= 2);
  myTurn(x, a); const hz = x.on(a, 'Helmut Zemo, Mastermind'), [m] = grave(x, a, 'Mend'); awake(x, hz); x.attack(a, [hz], b); yes(x, () => [m]); x.hit(); step(x, 'main2'); const l2 = life(x, a); x.g.act(a.id, { type: 'cast', uid: m }); x.s(); assert.equal(life(x, a), l2 + 3); assert.equal(ctr(x, hz), 1); assert.ok(exiled(x, 'Mend'));
  myTurn(x, a); const bb = x.on(b, 'Giant'), cc = x.on(c, 'Titan'); x.on(a, 'Kang Dynasty'); yes(x, () => [bb, cc]); assert.ok(x.o(bb).tapped && x.o(cc).tapped && x.o(bb).goadedBy.includes(a.id)); myTurn(x, b); awake(x, bb); const h = hand(x, a); x.attack(b, [bb], c); x.hit(); assert.equal(hand(x, a), h + 1);
  for (const u of field(x, a, 'Kang Dynasty')) kill(x, a, u); myTurn(x, a); const au = x.on(a, 'Age of Ultron'); yes(x, () => [bb, cc]); assert.ok(!alive(x, bb) && !alive(x, cc)); myTurn(x, a); assert.equal(toks(x, 'Robot Villain').length, 2); myTurn(x, a); yes(x); assert.equal(ctr(x, toks(x, 'Robot Villain')[0].uid), 1); assert.ok(!alive(x, au));
});

test('Doom Prevails: Damocles, HYDRA, the Four, Iron Monger, Klaw, Batroc, Killmonger, Living Laser', () => {
  const { x, a, b } = one(['Damocles Base, Sword of Kang', 'Endless Ranks of HYDRA', 'The Frightful Four', 'Iron Monger, Sadistic Tycoon', 'Klaw, Master of Sound', 'Batroc the Leaper', 'Killmonger, Ruthless Usurper', 'Living Laser', 'Villainous Hideout'], { lands: 30 }); act_life(x, b, 60);
  const d = x.on(a, 'Damocles Base, Sword of Kang'), t = x.on(a, 'Titan'), be = x.on(b, 'Bear'); awake(x, d, t); use(x, a, d, /[Cc]rew/, { crew: [t] }); x.attack(a, [d], b); x.hit(); assert.equal(x.g.choices[0].pid, b.id); pickLabel(x, /Sacrifice/); yes(x); assert.ok(!alive(x, be));
  const [er] = grave(x, a, 'Endless Ranks of HYDRA'); inCommand(x, a, 'Titan'); const co = x.on(a, 'Titan'); x.o(co).isCommander = true; myTurn(x, a); awake(x, co); x.attack(a, [co], b); yes(x, (q) => ['pay', 'yes', q.options[0].value].filter((v) => q.options.some((o) => o.value === v)).slice(0, 1)); assert.ok(x.mine(a, 'hand').includes(er) || names(x, a, 'hand').includes('Endless Ranks of HYDRA')); x.hit(); step(x, 'main2'); x.play(a, 'Endless Ranks of HYDRA'); assert.equal(toks(x, 'Villain').length, 1);
  x.on(a, 'The Frightful Four'); myTurn(x, b); const l = life(x, b); x.play(b, 'Study'); assert.equal(life(x, b), l - 1); x.play(b, 'Study'); assert.equal(life(x, b), l - 1);
  myTurn(x, a); const im = x.on(a, 'Iron Monger, Sadistic Tycoon'), hq = x.on(a, 'Villainous Hideout'); uidOf(x, a, 'Isle'); use(x, a, hq, /connives/, { targets: [im] }); yes(x, (q) => [q.options.find((o) => o.label === 'Isle').value]); assert.equal(ctr(x, im), 1); assert.equal(ctr(x, toks(x, 'Villain')[0].uid), 1);
  const k = x.on(a, 'Klaw, Master of Sound'); awake(x, k); stack(x, b, 'Mend'); x.attack(a, [k], b); x.hit(); yes(x); step(x, 'main2'); const e = x.g.zones.exile.find((u) => x.o(u).playableBy?.anyMana); x.g.act(a.id, { type: 'cast', uid: e }); x.s(); assert.ok(has(x, k, 'indestructible'));
  myTurn(x, a); const g = x.on(b, 'Giant'); x.play(a, 'Batroc the Leaper', { kicked: 2 }); const l2 = life(x, b); yes(x, () => [g, b.id]); assert.equal(ctr(x, field(x, a, 'Batroc the Leaper')[0]), 2); assert.equal(life(x, b), l2 - 4); assert.equal(x.o(g).damage, 4);
  const r = x.on(b, 'Rock'), km = x.on(a, 'Killmonger, Ruthless Usurper'); awake(x, km); x.attack(a, [km], b); x.hit(); yes(x); assert.ok(!alive(x, r)); assert.equal(toks(x, 'Treasure').length, 1);
  myTurn(x, a); const ll = x.on(a, 'Living Laser'); for (const n of ['Isle', 'Isle']) { uidOf(x, a, n); } x.play(a, 'Oops'); yes(x); x.play(a, 'Oops'); yes(x); awake(x, ll); x.attack(a, [ll], b); assert.equal(toks(x, 'Living Laser').length, 2); assert.ok(x.o(toks(x, 'Living Laser')[0].uid).attacking); x.hit(); step(x, 'end'); yes(x); assert.equal(toks(x, 'Living Laser').length, 0);
});

test("Doom Prevails: the Scepter, Puppet Master, Stilt-Man, Archnemesis, Kang Prime, Typhoid Mary", () => {
  const { x, a, b, c } = one(["Loki's Scepter", 'Puppet Master, String Puller', 'Stilt-Man, Towering Terror', 'Archnemesis', 'Kang Prime', 'Typhoid Mary, Fractured'], { lands: 30, n: 3 });
  const g = x.on(b, 'Giant'); x.o(g).tapped = true; x.on(a, "Loki's Scepter"); yes(x, () => [g]); assert.equal(x.o(g).controller, a.id); assert.ok(!x.o(g).tapped); assert.match(x.ch(g).type, /Villain/); assert.ok(has(x, g, 'haste'));
  const pm = x.on(a, 'Puppet Master, String Puller'), st = x.on(a, 'Stilt-Man, Towering Terror'), r = x.on(b, 'Rock'); awake(x, st); x.attack(a, [st], b); yes(x, (q) => [q.options[0].value]); x.hit(); yes(x, () => [r]); assert.equal(x.o(r).controller, a.id); stops(x, () => { x.o(r).tapped = false; const cc = x.o(r); if (cc.noSacBy !== a.id) throw new Error('x'); throw new Error('ok'); }, /ok/); kill(x, a, st);
  myTurn(x, b); assert.equal(x.o(g).controller, b.id); x.o(g).goadedBy = [a.id]; awake(x, g); x.attack(b, [g], c); x.hit(); assert.equal(toks(x, 'Treasure').length, 1); kill(x, a, pm); myTurn(x, a); step(x, 'main1'); myTurn(x, a); assert.equal(x.o(r).controller, b.id);
  x.play(a, 'Archnemesis', { targets: [b.id] }); const ar = field(x, a, 'Archnemesis')[0], z = x.on(a, 'Zed'); awake(x, z); const l = life(x, b), h = hand(x, a), la = life(x, a); x.attack(a, [z], b); assert.equal(life(x, b), l - 2); assert.equal(hand(x, a), h + 1); assert.equal(life(x, a), la + 2); x.hit();
  myTurn(x, c); const zc = x.on(c, 'Zed'); awake(x, zc); x.attack(c, [zc], a); yes(x); assert.equal(x.o(ar).enchantedPlayer, c.id); x.hit();
  myTurn(x, a); stack(x, a, 'Isle', 'Bear', 'Isle'); const kp = x.on(a, 'Kang Prime'); const su = exiled(x, 'Bear'); assert.equal(x.o(su).counters.time, 2); assert.ok(x.o(su).suspended); kill(x, a, kp); myTurn(x, a); assert.equal(x.o(su).counters.time, 1); myTurn(x, a); assert.ok(says(x, /last time counter/));
  const tm = x.on(a, 'Typhoid Mary, Fractured'); awake(x, tm); const was = [toks(x, 'Treasure').length, hand(x, a), life(x, a)].join(); x.attack(a, [tm], b); assert.notEqual([toks(x, 'Treasure').length, hand(x, a), life(x, a)].join(), was); x.hit();
  myTurn(x, a); x.play(a, 'Oops'); yes(x); x.attack(a, [tm], b); const l2 = life(x, c); pickLabel(x, /Bloody Mary/); assert.equal(life(x, c), l2 - 2);
});

test('Doom Prevails: Ultron, the Time Platform, Tri-Sentinel, Strucker, Moonstone, Superior Foes', () => {
  const { x, a, b, c } = one(['Ultron, Unlimited', "Doom's Time Platform", 'Tri-Sentinel, Act of Vengeance', 'Baron Strucker, HYDRA Overlord', 'Moonstone, Harsh Mistress', 'Superior Foes of Spider-Man'], { lands: 30, n: 3 });
  const pick1 = (q) => [(q.options.find((o) => /^(Yes|Pay)/.test(o.label)) || q.options[0]).value];
  const u = x.on(a, 'Ultron, Unlimited'); awake(x, u); x.on(a, "Doom's Time Platform"); const [be] = grave(x, a, 'Bear'); x.attack(a, [u], b); yes(x, (q) => (q.options.some((o) => o.value === be) ? [be] : pick1(q))); assert.equal(toks(x, 'Robot Villain').length, 1); assert.equal(x.o(exiled(x, 'Bear')).counters.time, 2); x.hit();
  myTurn(x, a); const g = x.on(b, 'Giant'), r = x.on(c, 'Rhinoceros'); x.on(a, 'Tri-Sentinel, Act of Vengeance'); yes(x, () => [g, r]); assert.equal(x.o(g).damage, 3); assert.equal(x.o(r).damage, 3);
  const bs = x.on(a, 'Baron Strucker, HYDRA Overlord'); assert.ok(bs); const v = x.on(a, 'Goon'); assert.ok(asked(x)); yes(x, pick1); assert.ok(ctr(x, v) <= 1); const n = toks(x, 'Robot Villain').length; assert.ok(n >= 2); x.on(a, 'Goon'); assert.equal(asked(x), 0);
  x.on(a, 'Moonstone, Harsh Mistress'); const pk = uidOf(x, a, 'Peek'); act(x, a, { type: 'move', uid: pk, to: 'graveyard' }); yes(x, pick1); const e = exiled(x, 'Peek'); assert.ok(x.o(e).playableBy.untilNext);
  x.on(a, 'Superior Foes of Spider-Man'); stack(x, a, 'Rock', 'Mend'); x.play(a, 'Titan'); yes(x); assert.ok(x.o(exiled(x, 'Rock')).playableBy); x.play(a, 'Titan'); yes(x); assert.ok(x.o(exiled(x, 'Mend')).playableBy); assert.ok(!x.o(exiled(x, 'Rock')).playableBy);
});
