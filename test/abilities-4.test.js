// Activated abilities and static effects, fourth round (drafter-abilities.js): "doesn't untap during your untap
// step"; "+X/+X where X is its power"; "draw, then you may put a land"; an Aura's "Sacrifice this Aura" with
// "only during your turn"; life alone as a cost; "if that creature is a Snake"; named tokens; a list of
// creature types as a target; X damage to each flier; exiling the card from the graveyard as a cost; a named
// ability word before a cost; mana equal to the life gained this turn.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith, endTurn } from './helpers.js';
import { scriptStatus } from '../server/cards/status.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { manaAbilitiesOf } from '../server/game/mana.js';

const EXTRA = [
  ['Roper Test', '{2}{W}', 'Creature — Horror', "This creature doesn't untap during your untap step.", '3/4'],
  ['Colossus Test', '{2}{G}{G}', 'Creature — Shapeshifter', '{2}{G}{G}: This creature gets +X/+X until end of turn, where X is its power.', '4/4'],
  ['Gretchen Test', '{1}{G}{U}', 'Legendary Creature — Halfling Druid', '{1}: Draw a card. You may put a land card from your hand onto the battlefield.', '1/3'],
  ['Haven Test', '{G}', 'Enchantment — Aura', 'Enchant land\n{4}{G}, Sacrifice this Aura: Create a 2/2 green Wolf creature token. Activate only during your turn.'],
  ['Beledros Test', '{3}{B}{G}', 'Legendary Creature — Elder Dragon', 'Pay 10 life: Untap all lands you control. Activate only once each turn.', '4/4'],
  ['Kaseto Test', '{1}{G}{U}', 'Legendary Creature — Snake Shaman', "{1}{U}: Target creature can't be blocked this turn. If that creature is a Snake, it gets +2/+2 until end of turn.", '2/2'],
  ['Keep Test', '', 'Legendary Land', '{T}: Add {C}.\n{1}{R}, {T}: Create a 0/1 red Kobold creature token named Kobolds of Keep Test.'],
  ['Swarm Test', '', 'Land', '{T}: Add {C}.\n{T}: Regenerate target Insect, Rat, Spider, or Squirrel.'],
  ['Rat Test', '{B}', 'Creature — Rat', '', '1/1'],
  ['Silklash Test', '{3}{G}{G}', 'Creature — Spider', 'Reach\n{X}{G}{G}: This creature deals X damage to each creature with flying.', '2/7', ['Reach']],
  ['Bird Test', '{U}', 'Creature — Bird', 'Flying', '1/1', ['Flying']],
  ['Ingredient Test', '{B}', 'Creature — Rat', '{2}{B}, Exile this card from your graveyard: You draw a card and you lose 1 life.', '1/1'],
  ['Robe Test', '{1}', 'Artifact — Equipment', 'Equipped creature gets +1/+1.\nAstral Projection — {1}{W}: Equipped creature phases out.\nEquip {1}', null, ['Equip']],
  ['Alchemist Test', '{3}{G}', 'Creature — Elf Warlock', '{T}: Add one mana of any color.\n{T}: Add X mana of any one color, where X is the amount of life you gained this turn.', '2/5'],
];
const db = dbWith(EXTRA);
const T = table(Object.fromEntries([...EXTRA.map((c) => [c[0], 2]), ['Grizzly Bears', 4], ['Forest', 12], ['Island', 8], ['Plains', 8], ['Swamp', 8], ['Mountain', 8]]), db);
const { playing, obj, lands, put, toHand, zone, abilities, life, tokens } = T;
function resolve(g) { for (let i = 0; i < 20 && g.zones.stack.length; i++) for (const p of g.players) if (g.zones.stack.length) { try { g.act(p.id, { type: 'pass' }); } catch { /* not theirs */ } } }
const pt = (g, u) => { const c = characteristics(g, obj(g, u)); return [c.power, c.toughness]; };
const ab = (g, pid, uid, re) => abilities(g, pid, uid)?.find((x) => re.test(x.text));
const activate = (g, pid, uid, re, extra = {}) => g.act(pid, { type: 'activate', uid, index: ab(g, pid, uid, re).index, ...extra });

test('every card here plays fully', () => {
  for (const [name] of EXTRA) assert.equal(scriptStatus(db.named(name)), 'full', name);
});

test('Lurking Roper stays tapped; Chameleon Colossus doubles its power', () => {
  const { g, a, b } = playing(2);
  const r = put(g, a.id, 'Roper Test');
  obj(g, r).tapped = true;
  endTurn(g, a.id); endTurn(g, b.id);
  assert.equal(obj(g, r).tapped, true);
  const c = put(g, a.id, 'Colossus Test');
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest');
  activate(g, a.id, c, /\+X\/\+X/);
  resolve(g);
  assert.deepEqual(pt(g, c), [8, 8]);
});

test('draw, then a land from your hand; an Aura\'s own sacrifice only on your turn; 10 life untaps the lands', () => {
  const { g, a, b } = playing(2);
  const gr = put(g, a.id, 'Gretchen Test');
  lands(g, a.id, 'Island');
  const hand = zone(g, a.id, 'hand').length;
  activate(g, a.id, gr, /Draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  const c = g.choices.find((x) => x.pid === a.id);
  if (c) g.act(a.id, { type: 'choose', id: c.id, values: [] }); // a land is optional
  const forest = put(g, a.id, 'Forest');
  const haven = put(g, a.id, 'Haven Test');
  obj(g, haven).attachedTo = forest;
  lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  activate(g, a.id, haven, /Wolf/);
  resolve(g);
  assert.equal(tokens(g, 'Wolf').length, 1);
  assert.ok(!g.zones.battlefield.includes(haven));
  const be = put(g, a.id, 'Beledros Test');
  for (const u of g.zones.battlefield) if (obj(g, u).controller === a.id && /Forest|Island/.test(g.cardName(obj(g, u)))) obj(g, u).tapped = true;
  const before = life(g, a);
  activate(g, a.id, be, /Untap all lands/);
  resolve(g);
  assert.equal(life(g, a), before - 10);
  assert.ok(g.zones.battlefield.every((u) => obj(g, u).controller !== a.id || !/Forest|Island/.test(g.cardName(obj(g, u))) || !obj(g, u).tapped));
  assert.equal(ab(g, a.id, be, /Untap all lands/).ok, false, 'once each turn');
  void b;
});

test('Kaseto: +2/+2 only for a Snake; Kher Keep\'s named Kobolds; Swarmyard regenerates a Rat', () => {
  const { g, a } = playing(2);
  const k = put(g, a.id, 'Kaseto Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  lands(g, a.id, 'Island', 'Island', 'Island', 'Island');
  activate(g, a.id, k, /Snake/, { targets: [bears] });
  resolve(g);
  assert.deepEqual(pt(g, bears), [2, 2]);
  assert.ok(hasKeyword(g, obj(g, bears), 'unblockable'));
  activate(g, a.id, k, /Snake/, { targets: [k] });
  resolve(g);
  assert.deepEqual(pt(g, k), [4, 4]);
  const keep = put(g, a.id, 'Keep Test');
  lands(g, a.id, 'Mountain', 'Mountain');
  activate(g, a.id, keep, /Kobold/);
  resolve(g);
  assert.equal(tokens(g, 'Kobolds of Keep Test').length, 1);
  const sw = put(g, a.id, 'Swarm Test');
  const rat = put(g, a.id, 'Rat Test');
  assert.ok(ab(g, a.id, sw, /Regenerate/).ok);
  activate(g, a.id, sw, /Regenerate/, { targets: [rat] });
  resolve(g);
  assert.equal(obj(g, rat).temp?.regen, 1);
});

test('Silklash Spider hits fliers only; exiling Unwilling Ingredient from the graveyard draws', () => {
  const { g, a, b } = playing(2);
  const sp = put(g, a.id, 'Silklash Test');
  const bird = put(g, b.id, 'Bird Test');
  const bears = put(g, b.id, 'Grizzly Bears');
  lands(g, a.id, 'Forest', 'Forest', 'Forest');
  activate(g, a.id, sp, /each creature with flying/, { x: 1 });
  resolve(g);
  assert.ok(!g.zones.battlefield.includes(bird));
  assert.ok(g.zones.battlefield.includes(bears));
  const ing = toHand(g, a.id, 'Ingredient Test');
  g.act(a.id, { type: 'move', uid: ing, to: 'graveyard' });
  const gy = zone(g, a.id, 'graveyard').find((u) => g.cardName(obj(g, u)) === 'Ingredient Test');
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp');
  const hand = zone(g, a.id, 'hand').length;
  const before = life(g, a);
  activate(g, a.id, gy, /draw a card/);
  resolve(g);
  assert.equal(zone(g, a.id, 'hand').length, hand + 1);
  assert.equal(life(g, a), before - 1);
  assert.ok(!zone(g, a.id, 'graveyard').includes(gy));
  assert.ok(g.zones.exile.some((u) => g.cardName(obj(g, u)) === 'Ingredient Test'));
});

test('Robe of Stars phases the creature out; Accomplished Alchemist taps for the life gained this turn', () => {
  const { g, a } = playing(2);
  const robe = put(g, a.id, 'Robe Test');
  const bears = put(g, a.id, 'Grizzly Bears');
  obj(g, robe).attachedTo = bears;
  lands(g, a.id, 'Plains', 'Plains');
  activate(g, a.id, robe, /phases out/);
  resolve(g);
  assert.equal(obj(g, bears).zone, 'phased');
  const al = put(g, a.id, 'Alchemist Test');
  const x = () => manaAbilitiesOf(g, obj(g, al)).find((m) => m.choices.length === 5 && m.choices[0].length !== 1);
  assert.equal(x(), undefined, 'no life gained yet');
  g.playerById(a.id).lifeGainedThisTurn = 3;
  assert.deepEqual(x().choices[0], ['W', 'W', 'W']);
});
