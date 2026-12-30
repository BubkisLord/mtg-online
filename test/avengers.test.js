// The Avengers Assemble deck's cards and a few beside them (cards/scripts-avengers.js, game/effects-avengers.js), with their real text.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaAbilitiesOf } from '../server/game/mana.js';

const REAL = [
  ["Captain Marvel, Apex Avenger","{5}{R}{W}","Legendary Creature — Human Kree Hero","Flying, double strike, indestructible\nWhenever you put one or more counters on another creature, if it's not a Kree, you may put the same number and kind of counters on Captain Marvel.","4/4",["Flying","Indestructible","Double strike"]],
  ["Black Widow, Agile Avenger","{1}{R}{W}","Legendary Creature — Human Spy Hero","Menace\nWhenever an opponent draws their second card each turn, put a +1/+1 counter on Black Widow and you draw a card.","2/2",["Menace"]],
  ["Captain America, Team Leader","{R}{W}{U}","Legendary Creature — Human Soldier Hero","Whenever another Hero you control enters, it gains vigilance and haste until end of turn. Put a +1/+1 counter on that Hero and a +1/+1 counter on Captain America.","3/3",[]],
  ["Falcon and Redwing","{2}{W}","Legendary Creature — Human Bird Hero","Flying\nWhenever Falcon and Redwing deal combat damage to a player, create that many 1/1 white Bird creature tokens with flying, then put a +1/+1 counter on Falcon and Redwing.","1/2",["Flying"]],
  ["Hercules, Olympian Hero","{3}{W}{W}","Legendary Creature — Demigod Warrior Hero","Whenever Hercules attacks, put a +1/+1 counter on him. He gains indestructible until end of turn.\nWhenever Hercules is dealt damage for the first time each turn, put that many +1/+1 counters on him. (He must survive the damage to get the counters.)","3/3",[]],
  ["Shang-Chi and the Ten Rings","{1}{W}{U}","Legendary Creature — Human Warrior Hero","First strike\nWhenever you draw a card, put a +1/+1 counter on Shang-Chi.\nWhen the tenth +1/+1 counter is put on Shang-Chi, you draw five cards and gain 5 life.","2/2",["First strike"]],
  ["Kraven the Hunter","{1}{B}{G}","Legendary Creature — Human Warrior Villain","Trample\nWhenever a creature an opponent controls with the greatest power among creatures that player controls dies, draw a card and put a +1/+1 counter on Kraven the Hunter.","4/3",["Trample"]],
  ["Ant-Man, Elusive Avenger","{1}{U}{R}","Legendary Creature — Human Rogue Hero","Ant-Man can't be blocked by creatures with greater power.\nWhenever Ant-Man deals combat damage to a player, create that many Treasure tokens.","1/2",["Treasure"]],
  ["Araña, Heart of the Spider","{1}{R}{W}","Legendary Creature — Spider Human Hero","Whenever you attack, put a +1/+1 counter on target attacking creature.\nWhenever a modified creature you control deals combat damage to a player, exile the top card of your library. You may play that card this turn. (Equipment, Auras you control, and counters are modifications.)","3/3",[]],
  ["Iron Man, Armored Avenger","{3}{U}","Legendary Artifact Creature — Human Hero","Flying\nWhenever you draw a card, put a +1/+1 counter on target creature.\nWhenever Iron Man attacks, other attacking modified creatures gain flying until end of turn. (Equipment, Auras you control, and counters are modifications.)","2/2",["Flying"]],
  ["War Machine, Avenging Arsenal","{4}{R}","Legendary Artifact Creature — Human Hero","Flying\nWhenever War Machine attacks, attacking modified creatures you control gain double strike until end of turn. (Equipment, Auras you control, and counters are modifications.)","3/5",["Flying"]],
  ["She-Hulk, Wallbreaker","{5}{R}","Legendary Creature — Gamma Hero","Trample\nOther Heroes you control have trample.\nWhenever a Hero you control becomes blocked, put a +1/+1 counter on that Hero for each creature blocking it.","5/5",["Trample"]],
  ["Love on the Battlefield","{1}{U}{R}","Enchantment","Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to a player this combat, put a +1/+1 counter on it.","",[]],
  ["Hawkeye, Avenging Archer","{2}{U}{R}","Legendary Creature — Human Archer Hero","Reach\nWhenever a creature an opponent controls dies, if Hawkeye dealt damage to it this turn, draw a card.\n{T}: Hawkeye deals 1 damage to any target.","3/4",["Reach"]],
  ["Jocasta, Automaton Avenger","{3}","Legendary Artifact Creature — Robot Hero","Flying\nWhenever your commander deals combat damage to a player, put a +1/+1 counter on Jocasta.\nWhenever you attack with your commander, if this card is in your graveyard, you may return it to the battlefield tapped and attacking.","2/2",["Flying"]],
  ["Spider-Man Noir","{4}{B}","Legendary Creature — Spider Human Hero","Menace\nWhenever a creature you control attacks alone, put a +1/+1 counter on it. Then surveil X, where X is the number of counters on it. (Look at the top X cards of your library, then put any number of them into your graveyard and the rest on top of your library in any order.)","4/4",["Surveil","Menace"]],
  ["Captain America, Living Legend","{1}{W}{U}","Legendary Creature — Human Soldier Hero","Vigilance\nWhenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn, untap it.","3/4",["Vigilance"]],
  ["Thor, Asgard's Avenger","{2}{R}{R}","Legendary Creature — God Warrior Hero","Flying\nIf another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.","4/4",["Flying"]],
  ["Photon, Mighty Marvel","{3}{R}","Legendary Creature — Human Hero","Flying\nWhenever Photon deals combat damage to a player, add that much mana of any one color. Until end of turn, you don't lose this mana as steps and phases end.","2/4",["Flying"]],
  ["Winter Soldier, Reborn Avenger","{4}{W}","Legendary Creature — Human Soldier Hero","Whenever Winter Soldier attacks, return target creature card with mana value less than or equal to Winter Soldier's power from your graveyard to the battlefield. If a Hero enters this way, it enters with an additional +1/+1 counter on it.","3/5",[]],
  ["Heroic Return","{5}{W}","Instant","This spell costs {2} less to cast if a creature is attacking you.\nReturn target creature card from your graveyard to the battlefield. If a Hero enters this way, it enters with two additional +1/+1 counters on it.","",[]],
  ["Avengers Quinjet","{5}","Artifact — Vehicle","Flying\nWhenever this Vehicle enters or attacks, choose one —\n• You may put a Hero creature card from your hand onto the battlefield.\n• Return target Hero creature card from your graveyard to your hand.\nCrew 3","4/4",["Flying","Crew"]],
  ["Rescue, Pepper Potts","{1}{U}","Legendary Artifact Creature — Human Hero","Flash\nFlying\nWhen Rescue enters, return up to one other target artifact or creature you control to its owner's hand. If it was an artifact, put a +1/+1 counter on Rescue.","2/1",["Flying","Flash"]],
  ["Avenge","{4}{W}{W}","Sorcery","This spell costs {2} less to cast if a player attacked you during their last turn.\nDestroy all creatures. You gain 1 life for each creature destroyed this way.","",[]],
  ["Dismantling Wave","{2}{W}","Sorcery","For each opponent, destroy up to one target artifact or enchantment that player controls.\nCycling {6}{W}{W} ({6}{W}{W}, Discard this card: Draw a card.)\nWhen you cycle this card, destroy all artifacts and enchantments.","",["Cycling"]],
  ["West Coast Expansion","{X}{U}{U}","Sorcery","Draw X cards. If X is 5 or more, you may cast a Hero spell from your hand without paying its mana cost.","",[]],
  ["Captain Mar-Vell, Space-Born","{4}{W}","Legendary Creature — Kree Soldier Hero","Flying, vigilance\nCosmic Awareness — As long as an opponent has cast a spell this turn, you may cast spells as though they had flash.","4/4",["Flying","Vigilance","Cosmic Awareness"]],
  ["Quicksilver, Speedster","{3}{U}{R}","Legendary Creature — Mutant Hero","Flash\nDouble strike, haste\nAs long as Quicksilver is tapped, you may cast spells as though they had flash.","3/4",["Haste","Double strike","Flash"]],
  ["Folk Hero","{1}{W}","Legendary Enchantment — Background","Commander creatures you own have \"Whenever you cast a spell that shares a creature type with this creature, draw a card. This ability triggers only once each turn.\"","",[]],
  ["Speed, Young Avenger","{1}{R}","Legendary Creature — Mutant Hero","Haste\nWhenever you cast a noncreature spell, you may pay {1}. When you do, target creature with haste can't be blocked this turn except by creatures with haste.","2/2",["Haste"]],
  ["Vision, Synthezoid Avenger","{4}","Legendary Artifact Creature — Robot Hero","Flying\nWhenever a player casts a spell, if it isn't that player's turn, choose one —\n• Put a +1/+1 counter on Vision.\n• Vision phases out. (Treat him and anything attached to him as though they don't exist until your next turn.)","3/3",["Flying"]],
  ["Relic of Legends","{3}","Artifact","{T}: Add one mana of any color.\nTap an untapped legendary creature you control: Add one mana of any color.","",[]],
  ["Spider-Woman, Stunning Savior","{1}{W/U}","Legendary Creature — Spider Human Hero","Flying\nVenom Blast — Artifacts and creatures your opponents control enter tapped.","2/2",["Flying","Venom Blast"]],
  ["Sarkhan's Whelp","{2}{R}","Creature — Dragon","Flying (This creature can't be blocked except by creatures with flying or reach.)\nWhenever you activate an ability of a Sarkhan planeswalker, this creature deals 1 damage to any target.","2/2",["Flying"]],
  ["Plaza of Heroes","","Land","{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a legendary spell.\n{T}: Add one mana of any color among legendary permanents you control.\n{3}, {T}, Exile this land: Target legendary creature gains hexproof and indestructible until end of turn.","",[]],
];
const db = dbWith([...REAL,
  ['Rainbow', '', 'Land', '{T}: Add one mana of any color.'], ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Ox', '{R}', 'Creature — Ox', '', '1/8'], ['Giant', '{4}{R}', 'Creature — Giant', '', '5/5'],
  ['Hero', '{1}{R}', 'Creature — Human Hero', '', '2/2'], ['Queen', '{G}', 'Legendary Creature — Elf', '', '1/1'], ['Kree', '{R}', 'Creature — Kree', '', '2/2'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'],
  ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'], ['Bulk', '{R}', 'Sorcery', 'Put two +1/+1 counters on target creature.'], ['Study', '{R}', 'Sorcery', 'Draw two cards.'],
  ['Wilt', '{R}', 'Instant', 'Put a -1/-1 counter on target creature.'], ['Runner', '{R}', 'Creature — Human', 'Haste', '2/2', ['Haste']], ['Glory', '{R}', 'Enchantment', ''],
  ['Sarkhan Test', '{R}', 'Legendary Planeswalker — Sarkhan', '+1: You gain 1 life.\n−3: You gain 3 life.', '3'], ['Jace Test', '{R}', 'Legendary Planeswalker — Jace', '+1: You gain 1 life.', '3'],
]);
const plus = (o) => o.counters?.['+1/+1'] || 0;
function start(names, { lands = 8, n = 2 } = {}) {
  const t = table({ ...Object.fromEntries(names.map((x) => [x, 4])), Bear: 4, Bolt: 4, Rainbow: 60 }, db), x = t.playing(n), { g } = x;
  for (const p of g.players) for (let i = 0; i < lands; i++) t.put(g, p.id, 'Rainbow');
  const s = () => { for (let i = 0; i < 8; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
  s();
  const o = (u) => g.objects.get(u);
  const me = { ...t, ...x, s, o, mine: (p, z) => g.zones.byPlayer[p.id][z], ch: (u) => characteristics(g, o(u)), plus: (u) => plus(o(u)),
    on(p, name) { const u = t.put(g, p.id, name); s(); return u; },
    dead(p, name) { g.act(p.id, { type: 'move', uid: t.toHand(g, p.id, name), to: 'graveyard', free: true }); s(); return g.zones.byPlayer[p.id].graveyard.at(-1); },
    play(p, name, extra) { t.cast(g, p.id, name, extra); s(); },
    say(...values) { const c = g.choices[0]; assert.ok(c, `a question for ${values}`); g.act(c.pid, { type: 'choose', id: c.id, values: values.map((v) => c.options.find((q) => q.value === v || q.label === v)?.value ?? v) }); s(); return c; },
    attack(p, uids, at, blocks = []) {
      for (let i = 0; i < 6 && g.turn.step !== 'attackers'; i++) { g.act(p.id, { type: 'nextStep', to: 'attackers' }); s(); }
      for (const uid of uids) g.act(p.id, { type: 'attack', uid, target: at.id });
      g.act(p.id, { type: 'declareAttackers' }); s();
      me.blocks = [at, blocks];
    },
    // the declared blocks, then on to the end of combat
    hit() {
      const [at, blocks] = me.blocks;
      for (let i = 0; i < 30 && !['endCombat', 'main2'].includes(g.turn.step) && !g.choices.length; i++) {
        if (g.turn.step === 'blockers' && !g.combat?.blocksDone?.includes(at.id)) { for (const [uid, attacker] of blocks) g.act(at.id, { type: 'block', uid, attacker }); g.act(at.id, { type: 'declareBlockers' }); } else if (!g.priority) g.act(g.turn.active, { type: 'nextStep' });
        s();
      }
    },
    fight(p, uids, at, blocks) { me.attack(p, uids, at, blocks); me.hit(); } };
  return me;
}

test('every one of them runs fully', () => { for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n); });

test('Captain Marvel copies the counters you put on another creature, not on a Kree', () => {
  const x = start(['Captain Marvel, Apex Avenger', 'Bulk', 'Kree', 'Wilt']), { a } = x;
  const cap = x.on(a, 'Captain Marvel, Apex Avenger'), bear = x.on(a, 'Bear'), kree = x.on(a, 'Kree');
  x.play(a, 'Bulk', { targets: [bear] });
  assert.deepEqual([x.plus(bear), x.plus(cap)], [2, 2]);
  x.play(a, 'Bulk', { targets: [kree] });
  assert.equal(x.g.choices.length, 0); assert.equal(x.plus(cap), 2);
  x.play(a, 'Bulk', { targets: [cap] });
  assert.equal(x.plus(cap), 4, 'her own counters don’t set it off');
  for (const say of ['no', 'yes']) { x.play(a, 'Wilt', { targets: [bear] }); x.say(say); }
  assert.equal(x.o(cap).counters['-1/-1'], 1, 'a harmful kind is asked about');
});

test('Black Widow: an opponent’s second card each turn', () => {
  const x = start(['Black Widow, Agile Avenger', 'Study']), { a, b } = x;
  const w = x.on(b, 'Black Widow, Agile Avenger'), n = x.mine(b, 'hand').length;
  const drawn = x.g.turn.active === a.id; assert.ok(drawn);
  x.play(a, 'Study');
  assert.equal(x.plus(w), 1); assert.equal(x.mine(b, 'hand').length, n + 1);
  x.play(a, 'Study');
  assert.equal(x.plus(w), 1, 'only the second');
});

test('Captain America, Team Leader greets another Hero', () => {
  const x = start(['Captain America, Team Leader', 'Hero']), { a, b } = x;
  const cap = x.on(a, 'Captain America, Team Leader');
  assert.equal(x.plus(cap), 0);
  const h = x.on(a, 'Hero');
  assert.deepEqual([x.plus(cap), x.plus(h)], [1, 1]);
  assert.ok(x.ch(h).keywords.has('haste') && x.ch(h).keywords.has('vigilance'));
  x.on(a, 'Bear'); x.on(b, 'Hero');
  assert.equal(x.plus(cap), 1);
});

test('Falcon and Redwing make a Bird for each damage; Photon that much mana, kept', () => {
  const x = start(['Falcon and Redwing', 'Photon, Mighty Marvel']), { g, a, b } = x;
  const f = x.on(a, 'Falcon and Redwing');
  x.o(f).counters['+1/+1'] = 1;
  x.fight(a, [f], b);
  assert.equal(x.tokens(g, 'Bird').length, 2); assert.equal(x.plus(f), 2);
  const y = start(['Photon, Mighty Marvel']);
  const p = y.on(y.a, 'Photon, Mighty Marvel');
  y.fight(y.a, [p], y.b); y.say('U');
  assert.equal(y.a.manaPool.U, 2);
  for (let i = 0; i < 10 && y.g.turn.step !== 'main2'; i++) { if (!y.g.priority) y.g.act(y.a.id, { type: 'nextStep' }); y.s(); }
  assert.equal(y.g.turn.step, 'main2'); assert.equal(y.a.manaPool.U, 2, 'still there after combat');
});

test('Hercules grows by attacking, and by the first damage each turn', () => {
  const x = start(['Hercules, Olympian Hero']), { a, b } = x;
  const h = x.on(a, 'Hercules, Olympian Hero');
  x.attack(a, [h], b);
  assert.equal(x.plus(h), 1); assert.ok(x.ch(h).keywords.has('indestructible'));
  x.play(b, 'Bolt', { targets: [h] }); assert.equal(x.plus(h), 4);
  x.play(b, 'Bolt', { targets: [h] }); assert.equal(x.plus(h), 4, 'only the first time each turn');
});

test('Shang-Chi: the tenth counter, once', () => {
  const x = start(['Shang-Chi and the Ten Rings', 'Study', 'Bulk']), { a } = x;
  const c = x.on(a, 'Shang-Chi and the Ten Rings');
  x.o(c).counters['+1/+1'] = 8;
  const n = x.mine(a, 'hand').length, l = a.life;
  x.play(a, 'Study');
  assert.equal(x.mine(a, 'hand').length, n + 7); assert.equal(a.life, l + 5);
  assert.equal(x.plus(c), 15, 'ten, and the five cards drawn');
  x.play(a, 'Bulk', { targets: [c] });
  assert.equal(a.life, l + 5);
});

test('Kraven: only the greatest power among that player’s creatures', () => {
  const x = start(['Kraven the Hunter', 'Giant', 'Avenge']), { a, b } = x;
  const k = x.on(a, 'Kraven the Hunter'), bear = x.on(b, 'Bear'); const giant = x.on(b, 'Giant');
  x.play(a, 'Bolt', { targets: [bear] }); assert.equal(x.plus(k), 0);
  x.o(giant).damage = 3;
  x.play(a, 'Bolt', { targets: [giant] }); assert.equal(x.plus(k), 1);
  // two dying together: only the bigger one counts
  (x.o(k).temp ||= {}).keywords = ['indestructible'];
  x.on(b, 'Bear'); x.on(b, 'Giant');
  const n = x.mine(a, 'hand').length;
  x.play(a, 'Avenge');
  assert.equal(x.mine(a, 'hand').length, n + 1);
});

test('Ant-Man slips past greater power and makes Treasures', () => {
  const x = start(['Ant-Man, Elusive Avenger', 'Giant', 'Queen']), { g, a, b } = x;
  const m = x.on(a, 'Ant-Man, Elusive Avenger'), giant = x.on(b, 'Giant'), q = x.on(b, 'Queen');
  x.attack(a, [m], b);
  for (let i = 0; i < 5 && g.turn.step !== 'blockers'; i++) { g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.throws(() => g.act(b.id, { type: 'block', uid: giant, attacker: m }), /power is greater/);
  g.act(b.id, { type: 'block', uid: q, attacker: m });
  g.act(b.id, { type: 'block', uid: q, attacker: null });
  x.hit();
  assert.equal(x.tokens(g, 'Treasure').length, 1);
});

test('Araña: the counter makes it modified, and its hit exiles a card to play', () => {
  const x = start(['Araña, Heart of the Spider']), { g, a, b } = x;
  x.on(a, 'Araña, Heart of the Spider'); const bear = x.on(a, 'Bear');
  x.attack(a, [bear], b); x.hit();
  assert.equal(x.plus(bear), 1);
  assert.equal(g.zones.exile.filter((u) => x.o(u).playableBy?.pid === a.id).length, 1);
});

test('Iron Man and War Machine lift modified attackers', () => {
  const x = start(['Iron Man, Armored Avenger', 'War Machine, Avenging Arsenal']), { a, b } = x;
  const im = x.on(a, 'Iron Man, Armored Avenger'), wm = x.on(a, 'War Machine, Avenging Arsenal'), mod = x.on(a, 'Bear'), plain = x.on(a, 'Bear');
  x.o(mod).counters['+1/+1'] = 1;
  x.attack(a, [im, wm, mod, plain], b);
  assert.ok(x.ch(mod).keywords.has('flying') && x.ch(mod).keywords.has('double strike'));
  assert.ok(!x.ch(plain).keywords.has('flying') && !x.ch(plain).keywords.has('double strike'));
});

test('She-Hulk: a counter for each creature blocking the Hero', () => {
  const x = start(['She-Hulk, Wallbreaker', 'Hero', 'Ox']), { a, b } = x;
  const s = x.on(a, 'She-Hulk, Wallbreaker'), h = x.on(a, 'Hero'), o1 = x.on(b, 'Ox'), o2 = x.on(b, 'Ox'), o3 = x.on(b, 'Ox');
  assert.ok(x.ch(h).keywords.has('trample'));
  x.fight(a, [s, h], b, [[o1, s], [o2, h], [o3, h]]);
  assert.deepEqual([x.plus(s), x.plus(h)], [1, 2]);
});

test('Love on the Battlefield: exactly two attackers', () => {
  const x = start(['Love on the Battlefield']), { a, b } = x;
  x.on(a, 'Love on the Battlefield'); const p = x.on(a, 'Bear'), q = x.on(a, 'Bear'), wall = x.on(b, 'Bear'), n = x.mine(a, 'hand').length;
  x.fight(a, [p, q], b, [[wall, q]]);
  assert.equal(x.mine(a, 'hand').length, n + 1);
  assert.deepEqual([x.plus(p), x.plus(q)], [1, 0], 'the blocked one hit no player');
  assert.equal(x.o(q)?.zone, 'battlefield', 'first strike');
  const y = start(['Love on the Battlefield']);
  y.on(y.a, 'Love on the Battlefield'); const one = y.on(y.a, 'Bear'), m = y.mine(y.a, 'hand').length;
  y.fight(y.a, [one], y.b);
  assert.deepEqual([y.mine(y.a, 'hand').length, y.plus(one)], [m, 0]);
});

test('Hawkeye draws when an opponent’s creature he hurt dies', () => {
  const x = start(['Hawkeye, Avenging Archer', 'Queen']), { g, a, b } = x;
  const h = x.on(a, 'Hawkeye, Avenging Archer'), q = x.on(b, 'Queen'), n = x.mine(a, 'hand').length;
  g.act(a.id, { type: 'activate', uid: h, index: 0, targets: [q] }); x.s();
  assert.equal(x.mine(a, 'hand').length, n + 1);
  const bear = x.on(b, 'Bear');
  x.play(a, 'Bolt', { targets: [bear] });
  assert.equal(x.mine(a, 'hand').length, n + 1, 'he didn’t touch that one');
  x.o(h).tapped = false; const mine = x.on(a, 'Queen');
  g.act(a.id, { type: 'activate', uid: h, index: 0, targets: [mine] }); x.s();
  assert.equal(x.mine(a, 'hand').length, n + 1, 'your own creature doesn’t count');
});

test('Jocasta joins your commander’s attack from the graveyard', () => {
  const x = start(['Jocasta, Automaton Avenger']), { g, a, b } = x;
  x.dead(a, 'Jocasta, Automaton Avenger'); const bear = x.on(a, 'Bear');
  x.attack(a, [bear], b);
  assert.equal(g.choices.length, 0, 'not with just any creature');
  const y = start(['Jocasta, Automaton Avenger']);
  y.dead(y.a, 'Jocasta, Automaton Avenger'); const boss = y.on(y.a, 'Bear'); y.o(boss).isCommander = true;
  const l = y.b.life;
  y.attack(y.a, [boss], y.b); y.say('yes');
  const j = y.onField(y.g, 'Jocasta, Automaton Avenger')[0];
  assert.ok(y.o(j).tapped && y.o(j).attacking === y.b.id);
  y.hit();
  assert.equal(y.b.life, l - 4); assert.equal(y.plus(j), 1, 'the commander hit too');
});

test('Spider-Man Noir surveils for each counter on the lone attacker', () => {
  const x = start(['Spider-Man Noir']), { g, a, b } = x;
  x.on(a, 'Spider-Man Noir'); const bear = x.on(a, 'Bear'); x.o(bear).counters['+1/+1'] = 2;
  x.attack(a, [bear], b);
  assert.equal(x.plus(bear), 3);
  assert.equal(a.peek.reason, 'surveil'); assert.equal(a.peek.uids.length, 3);
});

test('Captain America, Living Legend untaps the first tap on your turn', () => {
  const x = start(['Captain America, Living Legend']), { g, a, b } = x;
  x.on(a, 'Captain America, Living Legend'); const bear = x.on(a, 'Bear'), his = x.on(b, 'Bear');
  x.attack(a, [bear], b);
  assert.equal(x.o(bear).tapped, false);
  g.act(a.id, { type: 'tap', uid: bear }); x.s();
  assert.equal(x.o(bear).tapped, true, 'the second time it stays tapped');
  g.act(b.id, { type: 'tap', uid: his }); x.s();
  assert.equal(x.o(his).tapped, true);
});

test('Thor: your other sources deal 1 more to opponents and what they control', () => {
  const x = start(["Thor, Asgard's Avenger", 'Ox']), { a, b } = x;
  const thor = x.on(a, "Thor, Asgard's Avenger"), bear = x.on(a, 'Bear'), ox = x.on(b, 'Ox'), mine = x.on(a, 'Ox');
  let l = b.life; x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(b.life, l - 4);
  x.play(a, 'Bolt', { targets: [ox] }); assert.equal(x.o(ox).damage, 4);
  x.play(a, 'Bolt', { targets: [mine] }); assert.equal(x.o(mine).damage, 3, 'not to your own');
  l = a.life; x.play(b, 'Bolt', { targets: [a.id] }); assert.equal(a.life, l - 3, 'not theirs');
  l = b.life; x.fight(a, [thor, bear], b);
  assert.equal(b.life, l - 7, 'Thor 4, the Bear 2 + 1');
});

test('Winter Soldier and Heroic Return bring back creatures, Heroes with counters', () => {
  const x = start(['Winter Soldier, Reborn Avenger', 'Hero', 'Giant']), { g, a, b } = x;
  const w = x.on(a, 'Winter Soldier, Reborn Avenger'); x.dead(a, 'Giant'); x.dead(a, 'Hero');
  x.attack(a, [w], b);
  assert.equal(x.onField(g, 'Giant').length, 0, 'mana value 5 is more than his power');
  assert.equal(x.plus(x.onField(g, 'Hero')[0]), 1);
  const y = start(['Heroic Return', 'Hero'], { lands: 6 });
  const h = y.dead(y.a, 'Hero');
  y.play(y.a, 'Heroic Return', { targets: [h] });
  assert.equal(y.plus(y.onField(y.g, 'Hero')[0]), 2);
});

test('Heroic Return costs 2 less under attack; Avenge after a turn that attacked you', () => {
  const x = start(['Heroic Return'], { lands: 4 }), { g, a, b } = x;
  x.dead(b, 'Bear'); const u = x.toHand(g, b.id, 'Heroic Return'), bear = x.on(a, 'Bear');
  const can = (y, p, uid) => castableFor(y.g, p.id)[uid]?.[0]?.ok;
  assert.ok(!can(x, b, u));
  x.attack(a, [bear], b);
  g.act(b.id, { type: 'cast', uid: u, targets: [x.mine(b, 'graveyard')[0]] }); x.s();
  assert.equal(x.onField(g, 'Bear').length, 2);
  const y = start(['Avenge'], { lands: 4 });
  const av = y.toHand(y.g, y.a.id, 'Avenge');
  assert.ok(!can(y, y.a, av));
  y.g.turn.attackedLast = { [y.b.id]: [y.a.id] };
  y.on(y.b, 'Bear'); y.on(y.a, 'Bear'); const l = y.a.life;
  y.play(y.a, 'Avenge', { uid: av });
  assert.equal(y.onField(y.g, 'Bear').length, 0); assert.equal(y.a.life, l + 2);
});

test('Avengers Quinjet: a Hero from hand, or one back from the graveyard', () => {
  const x = start(['Avengers Quinjet', 'Hero']), { g, a } = x;
  x.dead(a, 'Hero'); const h = x.toHand(g, a.id, 'Hero');
  x.on(a, 'Avengers Quinjet'); x.say('0'); x.say(h);
  assert.equal(x.onField(g, 'Hero').length, 1);
  x.on(a, 'Avengers Quinjet'); x.say('1');
  assert.ok(!x.mine(a, 'graveyard').some((u) => g.cardName(x.o(u)) === 'Hero'));
});

test('Rescue bounces one of yours, and grows if it was an artifact', () => {
  for (const [name, n] of [['Rock', 1], ['Bear', 0]]) {
    const x = start(['Rescue, Pepper Potts', 'Rock']), { g, a } = x;
    const it = x.on(a, name); x.on(a, 'Rescue, Pepper Potts'); x.say(it);
    assert.equal(x.onField(g, name).length, 0);
    assert.equal(x.plus(x.onField(g, 'Rescue, Pepper Potts')[0]), n, name);
  }
});

test('Dismantling Wave: one for each opponent; cycled, all of them', () => {
  const x = start(['Dismantling Wave', 'Rock', 'Glory'], { n: 3 }), { g, a, b, c } = x;
  const r = x.on(b, 'Rock'), r2 = x.on(b, 'Rock'), e = x.on(c, 'Glory'), u = x.toHand(g, a.id, 'Dismantling Wave');
  assert.throws(() => g.act(a.id, { type: 'cast', uid: u, targets: [r, r2] }), /one for each/);
  x.play(a, 'Dismantling Wave', { uid: u, targets: [r, e] });
  assert.deepEqual([x.onField(g, 'Rock').length, x.onField(g, 'Glory').length], [1, 0]);
  x.on(a, 'Glory');
  const v = x.toHand(g, a.id, 'Dismantling Wave');
  for (const l of g.zones.battlefield) x.o(l).tapped = false;
  g.act(a.id, { type: 'activate', uid: v, index: 0 }); x.s();
  assert.deepEqual([x.onField(g, 'Rock').length, x.onField(g, 'Glory').length], [0, 0]);
});

test('West Coast Expansion: X of 5 casts a Hero free', () => {
  const x = start(['West Coast Expansion', 'Hero']), { g, a } = x;
  x.toHand(g, a.id, 'Hero');
  x.play(a, 'West Coast Expansion', { x: 5 });
  assert.equal(g.choices[0]?.kind, 'castFree'); x.say(g.choices[0].options[0].value);
  assert.equal(x.onField(g, 'Hero').length, 1);
  const y = start(['West Coast Expansion', 'Hero']);
  y.toHand(y.g, y.a.id, 'Hero'); y.play(y.a, 'West Coast Expansion', { x: 4 });
  assert.equal(y.g.choices.length, 0);
});

test('Captain Mar-Vell and Quicksilver give your spells flash', () => {
  const ok = (x, p, u) => castableFor(x.g, p.id)[u]?.[0]?.now;
  const x = start(['Captain Mar-Vell, Space-Born', 'Hero']), { g, a, b } = x;
  x.on(b, 'Captain Mar-Vell, Space-Born'); const u = x.toHand(g, b.id, 'Hero');
  x.on(a, 'Bear'); assert.ok(!ok(x, b, u));
  x.play(a, 'Bear'); assert.ok(ok(x, b, u));
  const y = start(['Quicksilver, Speedster', 'Hero']);
  const q = y.on(y.b, 'Quicksilver, Speedster'), v = y.toHand(y.g, y.b.id, 'Hero');
  assert.ok(!ok(y, y.b, v)); y.o(q).tapped = true; assert.ok(ok(y, y.b, v));
});

test('Folk Hero: a card for the first spell that shares a type with your commander', () => {
  const x = start(['Folk Hero']), { a } = x;
  x.on(a, 'Folk Hero'); const boss = x.on(a, 'Bear');
  const cast = (name, extra) => { const uid = x.toHand(x.g, a.id, name), n = x.mine(a, 'hand').length; x.play(a, name, { uid, ...extra }); return x.mine(a, 'hand').length - n; };
  assert.equal(cast('Bear'), -1, 'not a commander yet');
  x.o(boss).isCommander = true;
  assert.equal(cast('Bolt', { targets: [x.b.id] }), -1);
  assert.equal(cast('Bear'), 0); assert.equal(cast('Bear'), -1, 'once each turn');
});

test('Speed: pay {1}, and only haste can block it', () => {
  const x = start(['Speed, Young Avenger', 'Runner']), { g, a, b } = x;
  const sp = x.on(a, 'Speed, Young Avenger'), bear = x.on(b, 'Bear'), run = x.on(b, 'Runner');
  x.play(a, 'Bolt', { targets: [b.id] }); x.say('pay'); if (g.choices.length) x.say(sp);
  x.attack(a, [sp], b);
  for (let i = 0; i < 5 && g.turn.step !== 'blockers'; i++) { g.act(a.id, { type: 'nextStep' }); x.s(); }
  assert.throws(() => g.act(b.id, { type: 'block', uid: bear, attacker: sp }), /haste/);
  g.act(b.id, { type: 'block', uid: run, attacker: sp });
});

test('Vision: a spell on someone else’s turn grows it or phases it out', () => {
  const x = start(['Vision, Synthezoid Avenger']), { g, a, b } = x;
  const v = x.on(a, 'Vision, Synthezoid Avenger');
  x.play(a, 'Bolt', { targets: [b.id] }); assert.equal(g.choices.length, 0, 'your own turn');
  x.play(b, 'Bolt', { targets: [a.id] }); x.say('0'); assert.equal(x.plus(v), 1);
  x.play(b, 'Bolt', { targets: [v] }); x.say('1');
  assert.ok(!g.zones.battlefield.includes(v)); assert.ok(!x.mine(a, 'graveyard').some((u) => g.cardName(x.o(u)).startsWith('Vision')));
});

test('Relic of Legends taps a legendary creature for mana; Plaza of Heroes reads your legends’ colors', () => {
  const x = start(['Relic of Legends', 'Queen', 'Plaza of Heroes'], { lands: 0 }), { g, a } = x;
  const r = x.on(a, 'Relic of Legends'), bear = x.on(a, 'Bear'), q = x.on(a, 'Queen');
  const ab = x.abilities(g, a.id, r).find((z) => /legendary creature/.test(z.text));
  assert.throws(() => g.act(a.id, { type: 'activate', uid: r, index: ab.index, tapWith: [bear] }));
  g.act(a.id, { type: 'activate', uid: r, index: ab.index, tapWith: [q] }); x.s();
  if (g.choices.length) x.say(g.choices[0].options[0].value);
  assert.ok(x.o(q).tapped && !x.o(r).tapped);
  assert.equal(Object.values(a.manaPool).reduce((m, k) => m + k, 0), 1);
  const plaza = x.on(a, 'Plaza of Heroes');
  assert.ok(x.sources(g, a.id)[plaza]);
  assert.deepEqual(manaAbilitiesOf(g, x.o(plaza)).flatMap((z) => z.choices).filter((z) => z.length === 1 && z[0] !== 'C').length % 5, 1, JSON.stringify(manaAbilitiesOf(g, x.o(plaza))));
});

test('Spider-Woman: opponents’ artifacts and creatures enter tapped', () => {
  const x = start(['Spider-Woman, Stunning Savior', 'Rock']), { a, b } = x;
  x.on(a, 'Spider-Woman, Stunning Savior');
  assert.deepEqual([x.on(b, 'Rock'), x.on(b, 'Bear'), x.on(b, 'Rainbow'), x.on(a, 'Bear')].map((u) => x.o(u).tapped), [true, true, false, false]);
});

test('Sarkhan’s Whelp: abilities of a Sarkhan only, his last one too', () => {
  const x = start(["Sarkhan's Whelp", 'Sarkhan Test', 'Jace Test']), { g, a, b } = x;
  x.on(a, "Sarkhan's Whelp"); const j = x.on(a, 'Jace Test'), s = x.on(a, 'Sarkhan Test'), l = b.life;
  g.act(a.id, { type: 'activate', uid: j, index: 0 }); x.s(); assert.equal(g.choices.length, 0);
  g.act(a.id, { type: 'activate', uid: s, index: 1 }); x.s(); x.say(b.id);
  assert.equal(b.life, l - 1); assert.equal(x.onField(g, 'Sarkhan Test').length, 0);
});
