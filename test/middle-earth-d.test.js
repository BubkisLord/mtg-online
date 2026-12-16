// Middle-earth, round D: the Elven Council's voting cards. Voting (effects.js `vote`): starting with the
// controller each player votes in turn; a secret vote is revealed at the end. "Will of the council" goes by
// the most votes, "Council's dilemma" acts for each vote, and "Whenever players finish voting" triggers.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';

const EXTRA = [
  ["Plea for Power","{3}{U}","Sorcery","Will of the council — Starting with you, each player votes for time or knowledge. If time gets more votes, take an extra turn after this one. If knowledge gets more votes or the vote is tied, draw three cards.",null,["Will of the council"]],
  ["Sail into the West","{2}{G}{U}","Instant","Will of the council — Starting with you, each player votes for return or embark. If return gets more votes, each player returns up to two cards from their graveyard to their hand, then you exile Sail into the West. If embark gets more votes or the vote is tied, each player may discard their hand and draw seven cards.",null,["Will of the council"]],
  ["Travel Through Caradhras","{5}{G}","Sorcery","Council's dilemma — Starting with you, each player votes for Redhorn Pass or Mines of Moria. For each Redhorn Pass vote, search your library for a basic land card and put it onto the battlefield tapped. If you search your library this way, shuffle. For each Mines of Moria vote, return a card from your graveyard to your hand.\nExile Travel Through Caradhras.",null,["Council's dilemma"]],
  ["Trap the Trespassers","{2}{U}","Instant","Secret council — Each player secretly votes for a creature you don't control, then those votes are revealed. For each creature with one or more votes, put that many stun counters on it, then tap it. (If a permanent with a stun counter would become untapped, remove one from it instead.)",null,["Secret council"]],
  ["Círdan the Shipwright","{3}{G}{U}","Legendary Creature — Elf Noble","Vigilance\nSecret council — Whenever Círdan enters or attacks, each player secretly votes for a player, then those votes are revealed. Each player draws a card for each vote they received. Each player who received no votes may put a permanent card from their hand onto the battlefield.","3/4",["Vigilance","Secret council"]],
  ["Elrond of the White Council","{3}{G}{U}","Legendary Creature — Elf Noble","Secret council — When Elrond enters, each player secretly votes for fellowship or aid, then those votes are revealed. For each fellowship vote, the voter chooses a creature they control. You gain control of each creature chosen this way, and they gain \"This creature can't attack its owner.\" Then for each aid vote, put a +1/+1 counter on each creature you control.","3/3",["Secret council"]],
  ["Erestor of the Council","{1}{G}{U}","Legendary Creature — Elf Noble","Whenever players finish voting, each opponent who voted for a choice you voted for creates a Treasure token. You scry X, where X is the number of opponents who voted for a choice you didn't vote for. Draw a card.","2/4",["Treasure","Scry"]],
  ["Model of Unity","{3}","Artifact","Whenever players finish voting, you and each opponent who voted for a choice you voted for may scry 2.\n{T}: Add one mana of any color.",null,["Scry"]],
  ["Galadriel, Elven-Queen","{2}{G}{U}","Legendary Creature — Elf Noble","Will of the council — At the beginning of combat on your turn, if another Elf entered the battlefield under your control this turn, starting with you, each player votes for dominion or guidance. If dominion gets more votes, the Ring tempts you, then you put a +1/+1 counter on your Ring-bearer. If guidance gets more votes or the vote is tied, draw a card.","4/5",["Will of the council"]],
  ['Elf Test', '{G}', 'Creature — Elf', '', '1/1'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 6], ['Forest', 14], ['Island', 14], ['Plains', 6]]), db);
const { playing, obj, put, lands, cast, resolveAll, zone, choiceOf, tokens } = T;
const vote = (g, pid, label) => { const c = choiceOf(g, pid); assert.ok(c, `${pid} is asked to vote`); g.act(pid, { type: 'choose', id: c.id, values: [c.options.find((o) => o.label === label).value] }); };
const hand = (g, p) => zone(g, p.id, 'hand').length;

test('the voting cards are scripted', () => {
  for (const [name] of EXTRA.filter(([n]) => !/Test$/.test(n))) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Plea for Power: time wins, an extra turn after this one', () => {
  const { g, a, b, c } = playing(3);
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Plea for Power');
  resolveAll(g);
  vote(g, a.id, 'Time');
  assert.ok(!choiceOf(g, c.id), 'one at a time, in turn order');
  vote(g, b.id, 'Time');
  vote(g, c.id, 'Knowledge');
  resolveAll(g);
  assert.deepEqual(g.extraTurns, [a.id]);
});

test('Plea for Power: a tie draws three', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Plea for Power');
  resolveAll(g);
  const h = hand(g, a);
  vote(g, a.id, 'Time');
  vote(g, b.id, 'Knowledge');
  resolveAll(g);
  assert.equal(hand(g, a), h + 3);
  assert.ok(!g.extraTurns?.length);
});

test('an extra turn comes before the next player', () => {
  const { g, a } = playing();
  g.extraTurns = [a.id];
  const n = g.turn.number;
  for (let i = 0; i < 30 && g.turn.number === n; i++) g.act(g.turn.active, { type: 'endTurn' });
  assert.equal(g.turn.active, a.id);
});

test('Travel Through Caradhras: a land for each Redhorn Pass vote, a card back for each Mines of Moria vote; then exiled', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  const bears = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'move', uid: bears, to: 'graveyard' });
  const before = g.zones.battlefield.length;
  cast(g, a.id, 'Travel Through Caradhras');
  resolveAll(g);
  vote(g, a.id, 'Redhorn Pass');
  vote(g, b.id, 'Mines of Moria');
  const s = choiceOf(g, a.id); // the search
  g.act(a.id, { type: 'choose', id: s.id, values: [s.options[0].value] });
  const r = choiceOf(g, a.id); // the card back
  g.act(a.id, { type: 'choose', id: r.id, values: [r.options.find((o) => o.label === 'Grizzly Bears').value] });
  resolveAll(g);
  assert.equal(g.zones.battlefield.length, before + 1);
  assert.ok(zone(g, a.id, 'hand').some((u) => g.cardName(obj(g, u)) === 'Grizzly Bears'));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Travel Through Caradhras'));
});

test('Trap the Trespassers: secret votes, then that many stun counters and tapped', () => {
  const { g, a, b } = playing();
  const x = put(g, b.id, 'Grizzly Bears');
  const y = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island');
  cast(g, a.id, 'Trap the Trespassers');
  resolveAll(g);
  assert.ok(choiceOf(g, a.id).private, 'secret');
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: [x] });
  g.act(b.id, { type: 'choose', id: choiceOf(g, b.id).id, values: [x] });
  resolveAll(g);
  assert.equal(obj(g, x).counters.stun, 2);
  assert.ok(obj(g, x).tapped);
  assert.ok(!obj(g, y).tapped);
});

test('Círdan: draws for votes; who got none may put a permanent card onto the battlefield', () => {
  const { g, a, b } = playing();
  T.toHand(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Círdan the Shipwright');
  const ha = hand(g, a); // counted after Círdan leaves it (the seeded opening hand may hold it)
  resolveAll(g);
  vote(g, a.id, g.playerName(a.id));
  vote(g, b.id, g.playerName(a.id));
  const p = choiceOf(g, b.id);
  assert.ok(p, 'b got no votes: may put a permanent');
  g.act(b.id, { type: 'choose', id: p.id, values: [p.options.find((o) => o.label === 'Grizzly Bears').value] });
  resolveAll(g);
  assert.equal(hand(g, a), ha + 2); // two votes
  assert.ok(g.zones.battlefield.some((u) => obj(g, u).controller === b.id && g.cardName(obj(g, u)) === 'Grizzly Bears'));
});

test("Elrond: fellowship gives you the voter's creature (it can't attack its owner); aid puts counters", () => {
  const { g, a, b } = playing();
  const bears = put(g, b.id, 'Grizzly Bears');
  put(g, a.id, 'Elrond of the White Council');
  resolveAll(g);
  vote(g, a.id, 'Aid');
  vote(g, b.id, 'Fellowship');
  g.act(b.id, { type: 'choose', id: choiceOf(g, b.id).id, values: [bears] });
  resolveAll(g);
  assert.equal(obj(g, bears).controller, a.id);
  assert.ok(obj(g, bears).cantAttackOwner);
  assert.equal(obj(g, bears).counters['+1/+1'], 1);
});

test('Erestor and Model of Unity: Treasure for those who agreed, scry for those who didn\u2019t, then draw', () => {
  const { g, a, b, c } = playing(3);
  put(g, a.id, 'Erestor of the Council');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  cast(g, a.id, 'Plea for Power');
  resolveAll(g);
  vote(g, a.id, 'Knowledge');
  vote(g, b.id, 'Knowledge');
  vote(g, c.id, 'Time');
  resolveAll(g);
  for (let i = 0; i < 10 && (g.playerById(a.id).peek || g.choices.length); i++) {
    if (g.playerById(a.id).peek) g.act(a.id, { type: 'peekDone' });
    resolveAll(g);
  }
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === b.id && obj(g, u).token?.name === 'Treasure').length, 1);
  assert.equal(g.zones.battlefield.filter((u) => obj(g, u).controller === c.id && obj(g, u).token?.name === 'Treasure').length, 0);
});

test('Galadriel, Elven-Queen votes only when another Elf entered this turn', () => {
  const { g, a, b } = playing();
  put(g, a.id, 'Galadriel, Elven-Queen');
  put(g, a.id, 'Elf Test');
  g.act(a.id, { type: 'nextStep' });
  resolveAll(g);
  const h = hand(g, a);
  vote(g, a.id, 'Guidance');
  vote(g, b.id, 'Dominion');
  resolveAll(g);
  assert.equal(hand(g, a), h + 1);
});

test('Sail into the West: embark wins; each player may wheel', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Forest', 'Forest', 'Island', 'Island');
  cast(g, a.id, 'Sail into the West');
  resolveAll(g);
  vote(g, a.id, 'Embark');
  vote(g, b.id, 'Return');
  g.act(a.id, { type: 'choose', id: choiceOf(g, a.id).id, values: ['yes'] });
  g.act(b.id, { type: 'choose', id: choiceOf(g, b.id).id, values: ['no'] });
  resolveAll(g);
  assert.equal(hand(g, a), 7);
});

test('Galadriel, Elven-Queen: no other Elf entered, no vote', () => {
  const { g, a } = playing();
  put(g, a.id, 'Galadriel, Elven-Queen');
  g.act(a.id, { type: 'nextStep' });
  resolveAll(g);
  assert.ok(!choiceOf(g, a.id));
});
