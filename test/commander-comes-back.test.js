// Ojer Axonil as a commander: the question about the command zone says what each answer does (sent there, his "return it
// transformed" finds nothing). And his damage floor when the red source is gone by the time it deals damage (Seal of Fire).
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { moveObject } from '../server/game/zones.js';
import { CardDB } from '../server/scryfall/cards.js';
import { buildIndex } from '../server/scryfall/index.js';
import { moveObj } from '../public/table/actions.js';
import { oracleFixture, scryCard, deckOf } from './helpers.js';

const god = { name: 'Ojer Axonil, Deepest Might', mana_cost: '{2}{R}{R}', type_line: 'Legendary Creature — God', colors: ['R'], power: '4', toughness: '4',
  oracle_text: "Trample\nIf a red source you control would deal an amount of noncombat damage less than Ojer Axonil's power to an opponent, that source deals damage equal to Ojer Axonil's power instead.\nWhen Ojer Axonil dies, return it to the battlefield tapped and transformed under its owner's control." };
const temple = { name: 'Temple of Power', mana_cost: '', type_line: 'Land', colors: [],
  oracle_text: '(Transforms from Ojer Axonil, Deepest Might.)\n{T}: Add {R}.\n{2}{R}, {T}: Transform this land. Activate only if red sources you controlled dealt 4 or more noncombat damage this turn and only as a sorcery.' };
const NAME = `${god.name} // ${temple.name}`;
const db = new CardDB(buildIndex([...oracleFixture(),
  { ...scryCard([NAME, '', `${god.type_line} // Land`, '', null, ['Trample', 'Transform']], 900), layout: 'transform', mana_cost: '', oracle_text: undefined, color_identity: ['R'], card_faces: [god, temple] },
  scryCard(['Seal Test', '{R}', 'Enchantment', 'Sacrifice this enchantment: It deals 2 damage to any target.'], 901),
  scryCard(['Fanatic Test', '{R}', 'Creature — Goblin', 'Sacrifice this creature: It deals 1 damage to any target.', '1/1'], 902),
  scryCard(['Colorless Test', '{1}', 'Artifact', 'Sacrifice this artifact: It deals 1 damage to any target.'], 903),
  scryCard(['Wrath Test', '{1}', 'Sorcery', 'Destroy all creatures.'], 904)]));
function playing() {
  const g = new Game('BACK', { db }), by = {};
  g.setOption('mode', 'commander');
  for (let i = 0; i < 2; i++) {
    const p = g.addPlayer(`P${i}`, { account: `p${i}` });
    by[p.id] = deckOf(db, `d${i}`, { 'Seal Test': 1, 'Fanatic Test': 1, 'Colorless Test': 1, 'Wrath Test': 1, Mountain: 95 }, { commander: NAME });
    g.chooseDeck(p.id, by[p.id]); g.setReady(p.id, true);
  }
  g.start(by);
  for (const p of g.players) g.act(p.id, { type: 'keep' });
  const a = g.playerById(g.turn.active);
  while (g.turn.step !== 'main1') g.act(a.id, { type: 'nextStep' });
  return { g, a, b: g.players.find((p) => p !== a) };
}
const settle = (g) => { for (let i = 0; i < 20 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt); };
const card = (g, p, n) => [...g.objects.values()].find((o) => o.owner === p.id && o.card === db.named(n).id && !o.ability);
const put = (g, p, n) => { const { obj } = moveObject(g, card(g, p, n), 'battlefield', { by: null }); obj.summoningSick = false; return obj.uid; };
const wrath = (g, a) => { const { obj } = moveObject(g, card(g, a, 'Wrath Test'), 'hand', { by: null }); a.manaPool.R = 5; g.act(a.id, { type: 'cast', uid: obj.uid }); settle(g); };
const answer = (g, p, v) => { g.act(p.id, { type: 'choose', id: g.stateFor(p.id).choice.id, values: [v] }); settle(g); };

test('he dies: the question says he comes back only from the graveyard, and he does', () => {
  const { g, a } = playing(); put(g, a, NAME); wrath(g, a);
  const c = g.stateFor(a.id).choice;
  assert.match(c.prompt, /brings it back, but only if it stays in the graveyard/);
  assert.deepEqual(c.options.map((o) => o.value), ['stay', 'command']);
  answer(g, a, 'stay');
  const o = card(g, a, NAME);
  assert.deepEqual([o.zone, o.face, o.tapped], ['battlefield', 1, true]);
});

test('sent to the command zone he stays there, and the log says why', () => {
  const { g, a } = playing(); put(g, a, NAME); wrath(g, a); answer(g, a, 'command');
  assert.equal(card(g, a, NAME).zone, 'command');
  assert.ok(g.events.some((e) => /no longer in the graveyard/.test(e.text || '')));
});

test('the land side has no such ability: the usual question', () => {
  const { g, a, b } = playing(), u = put(g, a, NAME);
  g.act(a.id, { type: 'transform', uid: u });
  g.act(b.id, { type: 'move', uid: u, to: 'graveyard' }); settle(g);
  assert.match(g.stateFor(a.id).choice.prompt, /^Send .* to the command zone\?$/);
});

test('put in the graveyard by hand, the table asks the same way', async () => {
  const { g, a } = playing(), u = put(g, a, NAME), sent = [];
  await moveObj({ state: g.stateFor(a.id), me: a.id, send: (x) => sent.push(x), ui: { choose: () => assert.fail('the server asks') }, settings: {} }, u, 'graveyard');
  g.act(a.id, sent[0]); settle(g);
  assert.match(g.stateFor(a.id).choice.prompt, /brings it back/);
  answer(g, a, 'stay');
  assert.equal(card(g, a, NAME).zone, 'battlefield');
});

test('a bot lets him come back', () => {
  const { g, a, b } = playing(); b.bot = true; put(g, b, NAME); wrath(g, a);
  g.act(b.id, decide(g, b.id)); settle(g);
  assert.equal(card(g, b, NAME).zone, 'battlefield');
});

test('a red source sacrificed for its own ability deals his power too; a colourless one doesn’t', () => {
  for (const [n, dealt] of [['Seal Test', 4], ['Fanatic Test', 4], ['Colorless Test', 1]]) {
    const { g, a, b } = playing(); put(g, a, NAME);
    const u = put(g, a, n), was = b.life;
    g.act(a.id, { type: 'activate', uid: u, index: 0, targets: [b.id] }); settle(g);
    assert.equal(was - b.life, dealt, n);
  }
});
