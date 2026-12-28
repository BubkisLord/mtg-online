// The most-played Commander cards (cards/scripts-staples.js, game/effects-staples.js) and the wordings the drafter learned with them.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table } from './table.js';
import { dbWith } from './helpers.js';
import { characteristics, hasKeyword } from '../server/game/layers.js';
import { scriptStatus } from '../server/cards/status.js';
import { castableFor, manaSources, manaAbilitiesOf } from '../server/game/mana.js';

const REAL = [
  ["Rhystic Study","{2}{U}","Enchantment","Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.","",[]],
  ["Mystic Remora","{U}","Enchantment","Cumulative upkeep {1} (At the beginning of your upkeep, put an age counter on this permanent, then sacrifice it unless you pay its upkeep cost for each age counter on it.)\nWhenever an opponent casts a noncreature spell, you may draw a card unless that player pays {4}.","",["Cumulative upkeep"]],
  ["Smothering Tithe","{3}{W}","Enchantment","Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")","",["Treasure"]],
  ["Boseiju, Who Endures","","Legendary Land","{T}: Add {G}.\nChannel — {1}{G}, Discard this card: Destroy target artifact, enchantment, or nonbasic land an opponent controls. That player may search their library for a land card with a basic land type, put it onto the battlefield, then shuffle. This ability costs {1} less to activate for each legendary creature you control.","",["Channel"]],
  ["Otawara, Soaring City","","Legendary Land","{T}: Add {U}.\nChannel — {3}{U}, Discard this card: Return target artifact, creature, enchantment, or planeswalker to its owner's hand. This ability costs {1} less to activate for each legendary creature you control.","",["Channel"]],
  ["Takenuma, Abandoned Mire","","Legendary Land","{T}: Add {B}.\nChannel — {3}{B}, Discard this card: Mill three cards, then return a creature or planeswalker card from your graveyard to your hand. This ability costs {1} less to activate for each legendary creature you control.","",["Mill","Channel"]],
  ["Eiganjo, Seat of the Empire","","Legendary Land","{T}: Add {W}.\nChannel — {2}{W}, Discard this card: It deals 4 damage to target attacking or blocking creature. This ability costs {1} less to activate for each legendary creature you control.","",["Channel"]],
  ["Sokenzan, Crucible of Defiance","","Legendary Land","{T}: Add {R}.\nChannel — {3}{R}, Discard this card: Create two 1/1 colorless Spirit creature tokens. They gain haste until end of turn. This ability costs {1} less to activate for each legendary creature you control.","",["Channel"]],
  ["City of Brass","","Land","Whenever this land becomes tapped, it deals 1 damage to you.\n{T}: Add one mana of any color.","",[]],
  ["Cabal Coffers","","Land","{2}, {T}: Add {B} for each Swamp you control.","",[]],
  ["Nykthos, Shrine to Nyx","","Legendary Land","{T}: Add {C}.\n{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color. (Your devotion to a color is the number of mana symbols of that color in the mana costs of permanents you control.)","",[]],
  ["Mana Drain","{U}{U}","Instant","Counter target spell. At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value.","",[]],
  ["Force of Negation","{1}{U}{U}","Instant","If it's not your turn, you may exile a blue card from your hand rather than pay this spell's mana cost.\nCounter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard.","",[]],
  ["Force of Will","{3}{U}{U}","Instant","You may pay 1 life and exile a blue card from your hand rather than pay this spell's mana cost.\nCounter target spell.","",[]],
  ["Deflecting Swat","{2}{R}","Instant","If you control a commander, you may cast this spell without paying its mana cost.\nYou may choose new targets for target spell or ability.","",[]],
  ["Redirect","{U}{U}","Instant","You may choose new targets for target spell.","",[]],
  ["Jeska's Will","{2}{R}","Sorcery","Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Add {R} for each card in target opponent's hand.\n• Exile the top three cards of your library. You may play them this turn.","",[]],
  ["Exsanguinate","{X}{B}{B}","Sorcery","Each opponent loses X life. You gain life equal to the life lost this way.","",[]],
  ["Gamble","{R}","Sorcery","Search your library for a card, put that card into your hand, discard a card at random, then shuffle.","",[]],
  ["Inspiring Call","{2}{G}","Instant","Draw a card for each creature you control with a +1/+1 counter on it. Those creatures gain indestructible until end of turn. (Damage and effects that say \"destroy\" don't destroy them.)","",[]],
  ["Craterhoof Behemoth","{5}{G}{G}{G}","Creature — Beast","Haste\nWhen this creature enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.","5/5",["Haste"]],
  ["Orcish Bowmasters","{1}{B}","Creature — Orc Archer","Flash\nWhen this creature enters and whenever an opponent draws a card except the first one they draw in each of their draw steps, this creature deals 1 damage to any target. Then amass Orcs 1.","1/1",["Amass","Flash"]],
  ["Black Market Connections","{2}{B}","Enchantment","At the beginning of your first main phase, choose one or more —\n• Sell Contraband — Create a Treasure token. You lose 1 life.\n• Buy Information — Draw a card. You lose 2 life.\n• Hire a Mercenary — Create a 3/2 colorless Shapeshifter creature token with changeling. You lose 3 life. (It is every creature type.)","",["Hire a Mercenary","Treasure","Sell Contraband","Buy Information"]],
  ["Grand Abolisher","{W}{W}","Creature — Human Cleric","During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments.","2/2",[]],
  ["Panharmonicon","{4}","Artifact","If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.","",[]],
  ["The One Ring","{4}","Legendary Artifact","Indestructible\nWhen The One Ring enters, if you cast it, you gain protection from everything until your next turn.\nAt the beginning of your upkeep, you lose 1 life for each burden counter on The One Ring.\n{T}: Put a burden counter on The One Ring, then draw a card for each burden counter on The One Ring.","",["Indestructible"]],
  ["Mystical Tutor","{U}","Instant","Search your library for an instant or sorcery card, reveal it, then shuffle and put that card on top.","",[]],
  ["Worldly Tutor","{G}","Instant","Search your library for a creature card, reveal it, then shuffle and put the card on top.","",[]],
  ["Enlightened Tutor","{W}","Instant","Search your library for an artifact or enchantment card, reveal it, then shuffle and put that card on top.","",[]],
  ["Demonic Tutor","{1}{B}","Sorcery","Search your library for a card, put that card into your hand, then shuffle.","",[]],
  ["Entomb","{B}","Instant","Search your library for a card, put that card into your graveyard, then shuffle.","",[]],
  ["Buried Alive","{2}{B}","Sorcery","Search your library for up to three creature cards, put them into your graveyard, then shuffle.","",[]],
  ["Doubling Season","{4}{G}","Enchantment","If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.\nIf an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead.","",[]],
  ["Anointed Procession","{3}{W}","Enchantment","If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead.","",[]],
  ["Mox Opal","{0}","Legendary Artifact","Metalcraft — {T}: Add one mana of any color. Activate only if you control three or more artifacts.","",["Metalcraft"]],
  ["Mox Amber","{0}","Legendary Artifact","{T}: Add one mana of any color among legendary creatures and planeswalkers you control.","",[]],
  ["Bloom Tender","{1}{G}","Creature — Elf Druid","Vivid — {T}: For each color among permanents you control, add one mana of that color.","1/1",["Vivid"]],
  ["Reflecting Pool","","Land","{T}: Add one mana of any type that a land you control could produce.","",[]],
  ["Cavern of Souls","","Land","As this land enters, choose a creature type.\n{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a creature spell of the chosen type, and that spell can't be countered.","",[]],
  ["Delighted Halfling","{G}","Creature — Halfling Citizen","{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a legendary spell, and that spell can't be countered.","1/2",[]],
  ["Demolition Field","","Land","{T}: Add {C}.\n{2}, {T}, Sacrifice this land: Destroy target nonbasic land an opponent controls. That land's controller may search their library for a basic land card, put it onto the battlefield, then shuffle. You may search your library for a basic land card, put it onto the battlefield, then shuffle.","",[]],
  ["Rise of the Dark Realms","{7}{B}{B}","Sorcery","Put all creature cards from all graveyards onto the battlefield under your control.","",[]],
  ["Hullbreaker Horror","{5}{U}{U}","Creature — Kraken Horror","Flash\nThis spell can't be countered.\nWhenever you cast a spell, choose up to one —\n• Return target spell you don't control to its owner's hand.\n• Return target nonland permanent to its owner's hand.","7/8",["Flash"]],
  ["Untimely Malfunction","{1}{R}","Instant","Choose one —\n• Destroy target artifact.\n• Change the target of target spell or ability with a single target.\n• One or two target creatures can't block this turn.","",[]],
  ["Bolt Bend","{3}{R}","Instant","This spell costs {3} less to cast if you control a creature with power 4 or greater.\nChange the target of target spell or ability with a single target.","",[]],
  ["Sheoldred, the Apocalypse","{2}{B}{B}","Legendary Creature — Phyrexian Praetor","Deathtouch\nWhenever you draw a card, you gain 2 life.\nWhenever an opponent draws a card, they lose 2 life.","4/5",["Deathtouch"]],
];
const db = dbWith([...REAL,
  ['Bear', '{R}', 'Creature — Bear', '', '2/2'], ['Queen', '{R}', 'Legendary Creature — Elf', '', '1/1'], ['Bolt', '{R}', 'Instant', 'Bolt deals 3 damage to any target.'],
  ['Shell', '{3}', 'Creature — Eldrazi', '', '3/3'], ['Rock', '{1}', 'Artifact', '{T}: Add {C}.'], ['Tapper', '{1}', 'Artifact', '{T}: You gain 1 life.'], ['Blue Card', '{U}', 'Sorcery', 'You gain 1 life.'],
  ['No', '{R}', 'Instant', 'Counter target spell.'], ['Greeter', '{R}', 'Creature — Human', 'When this creature enters, you gain 1 life.', '1/1'], ['Study Hour', '{R}', 'Sorcery', 'Draw two cards.'],
  ['Troop', '{R}', 'Sorcery', 'Create a 1/1 white Soldier creature token.'], ['Bulk', '{R}', 'Sorcery', 'Put two +1/+1 counters on target creature.'], ['Annex', '', 'Land', '{T}: Add {C}.'],
]);
function start(names, { lands = 8, n = 2 } = {}) {
  const t = table({ ...Object.fromEntries(names.map((x) => [x, 4])), Bear: 4, Bolt: 4, Mountain: 30, Island: 10, Swamp: 10, Forest: 10, Plains: 6 }, db), x = t.playing(n), { g } = x;
  for (const p of g.players) for (let i = 0; i < lands; i++) t.put(g, p.id, 'Mountain');
  const s = () => { for (let i = 0; i < 6; i++) { t.resolveAll(g); if (g.choices.length || !g.zones.stack.length) return; } };
  s();
  return { ...t, ...x, s, mine: (p, z) => g.zones.byPlayer[p.id][z], names: (us) => us.map((u) => g.cardName(g.objects.get(u))),
    pt: (u) => { const c = characteristics(g, g.objects.get(u)); return [c.power, c.toughness]; },
    play(p, name, extra) { t.cast(g, p.id, name, extra); s(); },
    say(...values) { const c = g.choices[0]; assert.ok(c, `a question for ${values}`); g.act(c.pid, { type: 'choose', id: c.id, values: values.map((v) => c.options.find((o) => o.value === v || o.label === v)?.value ?? v) }); s(); return c; },
    use(p, uid, index = 0, extra = {}) { g.act(p.id, { type: 'activate', uid, index, ...extra }); s(); },
    until(pid, step, stop = null) { const from = `${g.turn.number}${g.turn.step}`; for (let i = 0; i < 120 && !(stop && g.choices[0]?.kind === stop) && !(from !== `${g.turn.number}${g.turn.step}` && g.turn.active === pid && g.turn.step === step); i++) { for (const p of g.players) { const h = g.zones.byPlayer[p.id].hand; for (const u of h.splice(4)) g.zones.byPlayer[p.id].library.push(u), g.objects.get(u).zone = 'library'; } if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.min ? c.options.slice(0, c.min).map((o) => o.value) : [] }); } else if (g.priority) s(); else g.act(g.turn.active, { type: 'nextStep' }); } s(); } };
}

test('every one of them runs fully', () => { for (const [n] of REAL) assert.equal(scriptStatus(db.named(n)), 'full', n); });

test('Rhystic Study, Mystic Remora and Smothering Tithe ask the player who set them off to pay', () => {
  const x = start(['Rhystic Study', 'Mystic Remora', 'Smothering Tithe', 'Study Hour']), { g, a, b } = x;
  x.put(g, b.id, 'Rhystic Study');
  let n = x.mine(b, 'hand').length;
  x.play(a, 'Bear');
  assert.equal(g.choices[0].pid, a.id); x.say('pay');
  assert.equal(x.mine(b, 'hand').length, n, 'paid');
  x.play(a, 'Bear'); x.say('no');
  assert.equal(x.mine(b, 'hand').length, n + 1, 'not paid');
  x.put(g, b.id, 'Mystic Remora');
  n = x.mine(b, 'hand').length;
  x.play(a, 'Bear');
  assert.equal(g.choices.length, 1, 'a creature spell: only the Study'); x.say('no');
  assert.equal(x.mine(b, 'hand').length, n + 1);
  const y = start(['Smothering Tithe', 'Study Hour']);
  y.put(y.g, y.b.id, 'Smothering Tithe');
  y.play(y.a, 'Study Hour'); y.say('pay'); y.say('no');
  assert.equal(y.tokens(y.g, 'Treasure').length, 1, 'one of the two cards paid for');
  assert.equal(y.tokens(y.g, 'Treasure')[0].controller, y.b.id);
});

test('the channel lands, cheaper for each legendary creature', () => {
  const x = start(['Boseiju, Who Endures', 'Otawara, Soaring City', 'Takenuma, Abandoned Mire', 'Eiganjo, Seat of the Empire', 'Sokenzan, Crucible of Defiance', 'Rock', 'Queen', 'Bloom Tender'], { lands: 4 }), { g, a, b } = x;
  for (const l of ['Forest', 'Island', 'Swamp']) x.put(g, a.id, l);
  const rock = x.put(g, b.id, 'Rock');
  x.use(a, x.toHand(g, a.id, 'Boseiju, Who Endures'), 0, { targets: [rock] });
  assert.equal(g.objects.get(rock)?.zone !== 'battlefield', true, 'destroyed');
  assert.equal(g.choices[0].pid, b.id, 'its controller searches');
  const land = g.choices[0].options.find((o) => o.label === 'Island'); x.say(land.value);
  assert.ok(x.names(g.zones.battlefield.filter((u) => g.objects.get(u).controller === b.id)).includes('Island'));
  assert.ok(x.names(x.mine(a, 'graveyard')).includes('Boseiju, Who Endures'));
  // Sokenzan costs {3}{R}: with five lands left untapped and a legend it costs {2}{R}
  x.put(g, a.id, 'Queen');
  const free = () => manaSources(g, a.id).length, before = free();
  x.use(a, x.toHand(g, a.id, 'Sokenzan, Crucible of Defiance'));
  assert.equal(before - free(), 3);
  const spirits = x.tokens(g, 'Spirit');
  assert.equal(spirits.length, 2); assert.ok(spirits.every((o) => hasKeyword(g, o, 'haste')));
});

test('City of Brass hurts, Reflecting Pool, Mox Amber, Mox Opal, Bloom Tender and Coffers count what you have', () => {
  const x = start(['City of Brass', 'Reflecting Pool', 'Mox Amber', 'Mox Opal', 'Bloom Tender', 'Cabal Coffers', 'Rock', 'Queen', 'Annex', 'Nykthos, Shrine to Nyx'], { lands: 1 }), { g, a } = x;
  const makes = (u) => [...new Set(manaAbilitiesOf(g, g.objects.get(u)).flatMap((m) => m.choices.flat()))].sort().join('');
  const pool = x.put(g, a.id, 'Reflecting Pool'), amber = x.put(g, a.id, 'Mox Amber'), opal = x.put(g, a.id, 'Mox Opal');
  assert.equal(makes(pool), 'R'); assert.equal(makes(amber), ''); assert.equal(makes(opal), '');
  x.put(g, a.id, 'Annex'); x.put(g, a.id, 'Queen'); x.put(g, a.id, 'Rock');
  assert.equal(makes(pool), 'CR'); assert.equal(makes(amber), 'R'); assert.equal(makes(opal), 'BGRUW', 'three artifacts');
  const tender = x.put(g, a.id, 'Bloom Tender'); assert.equal(makes(tender), 'GR');
  const city = x.put(g, a.id, 'City of Brass'); assert.equal(makes(pool), 'BCGRUW');
  const life = a.life; g.act(a.id, { type: 'tap', uid: city, tapped: true, mana: 'R' }); x.s();
  assert.equal(a.life, life - 1);
  const c = x.put(g, a.id, 'Cabal Coffers'); for (let i = 0; i < 3; i++) x.put(g, a.id, 'Swamp');
  g.act(a.id, { type: 'activate', uid: c, index: 0 }); x.s();
  assert.equal(a.manaPool.B, 3);
});

test('Nykthos counts devotion to the color you choose', () => {
  const x = start(['Nykthos, Shrine to Nyx', 'Queen', 'Bloom Tender']), { g, a } = x;
  x.put(g, a.id, 'Queen'); x.put(g, a.id, 'Bear'); x.put(g, a.id, 'Bloom Tender');
  x.use(a, x.put(g, a.id, 'Nykthos, Shrine to Nyx')); x.say('R');
  assert.equal(a.manaPool.R, 2);
});

test('Force of Will and Force of Negation: a blue card instead of mana', () => {
  const x = start(['Force of Will', 'Force of Negation', 'Blue Card'], { lands: 1 }), { g, a, b } = x;
  const alt = (p, u) => castableFor(g, p.id)[u][0].alts.find((z) => z.exileFromHand);
  const fow = x.toHand(g, b.id, 'Force of Will'); x.toHand(g, b.id, 'Blue Card');
  x.cast(g, a.id, 'Bear');
  const bear = g.zones.stack.at(-1), life = b.life;
  assert.equal(alt(b, fow).ok, true);
  const offer = g.stateFor(b.id).mana.responses.find((r) => r.name === 'Force of Will'); // the Counter button knows it
  assert.equal(offer.alt, alt(b, fow).alt); assert.equal(offer.counter, true); assert.match(offer.cost, /blue card/);
  g.act(b.id, { type: 'cast', uid: fow, targets: [bear], alt: alt(b, fow).alt }); x.s();
  assert.ok(x.names(x.mine(a, 'graveyard')).includes('Bear')); assert.equal(b.life, life - 1); assert.equal(x.names(g.zones.exile).length, 1);
  const y = start(['Force of Negation', 'Blue Card'], { lands: 1 }), fon = y.toHand(y.g, y.a.id, 'Force of Negation'); y.toHand(y.g, y.a.id, 'Blue Card');
  assert.equal(castableFor(y.g, y.a.id)[fon][0].alts.find((z) => z.exileFromHand).ok, false, 'not on your own turn');
  const his = y.toHand(y.g, y.b.id, 'Force of Negation'); y.toHand(y.g, y.b.id, 'Blue Card');
  y.cast(y.g, y.a.id, 'Bolt', { targets: [y.b.id] });
  y.g.act(y.b.id, { type: 'cast', uid: his, targets: [y.g.zones.stack.at(-1)], alt: castableFor(y.g, y.b.id)[his][0].alts.find((z) => z.exileFromHand).alt }); y.s();
  assert.deepEqual(y.names(y.g.zones.exile).filter((n) => n !== 'Blue Card'), ['Bolt'], 'exiled instead'); assert.equal(y.b.life, 20);
});

test('Mana Drain adds the mana at the next main phase', () => {
  const x = start(['Mana Drain', 'Shell']), { g, a, b } = x;
  for (let i = 0; i < 2; i++) x.put(g, b.id, 'Island');
  x.cast(g, a.id, 'Shell'); x.cast(g, b.id, 'Mana Drain', { targets: [g.zones.stack.at(-1)] }); x.s();
  assert.ok(x.names(x.mine(a, 'graveyard')).includes('Shell'));
  x.until(b.id, 'main1');
  assert.equal(b.manaPool.C, 3);
});

test('Deflecting Swat points a spell or an ability somewhere else', () => {
  const x = start(['Deflecting Swat', 'Redirect']), { g, a, b } = x;
  x.cast(g, a.id, 'Bolt', { targets: [b.id] }); x.cast(g, b.id, 'Deflecting Swat', { targets: [g.zones.stack.at(-1)] }); x.s();
  assert.equal(g.choices[0].pid, b.id); x.say(a.id);
  assert.equal(a.life, 17); assert.equal(b.life, 20);
  x.cast(g, a.id, 'Bolt', { targets: [b.id] }); x.cast(g, b.id, 'Deflecting Swat', { targets: [g.zones.stack.at(-1)] }); x.s(); x.say();
  assert.equal(b.life, 17, 'none picked: as it was');
});

test("Jeska's Will, Exsanguinate, Gamble, Inspiring Call and Craterhoof Behemoth", () => {
  const x = start(["Jeska's Will", 'Exsanguinate', 'Gamble', 'Inspiring Call', 'Craterhoof Behemoth'], { lands: 9 }), { g, a, b } = x;
  const theirs = x.mine(b, 'hand').length;
  x.play(a, "Jeska's Will", { modes: [0], targets: [b.id] }); assert.equal(a.manaPool.R, theirs);
  for (let i = 0; i < 6; i++) x.put(g, a.id, 'Swamp');
  x.play(a, 'Exsanguinate', { x: 4 }); assert.deepEqual([a.life, b.life], [24, 16]);
  const y = start(['Gamble', 'Inspiring Call', 'Craterhoof Behemoth']); const A = y.a, h = y.mine(A, 'hand').length;
  y.play(A, 'Gamble'); y.say('Craterhoof Behemoth');
  assert.equal(y.mine(A, 'hand').length, h, 'one found, one discarded'); assert.equal(y.mine(A, 'graveyard').length, 2);
  const z = start(['Inspiring Call', 'Craterhoof Behemoth']); for (let i = 0; i < 6; i++) z.put(z.g, z.a.id, 'Forest');
  const [p, q] = [z.put(z.g, z.a.id, 'Bear'), z.put(z.g, z.a.id, 'Bear')]; z.g.objects.get(p).counters['+1/+1'] = 1;
  const n = z.mine(z.a, 'hand').length; z.play(z.a, 'Inspiring Call');
  assert.equal(z.mine(z.a, 'hand').length, n + 1); assert.ok(hasKeyword(z.g, z.g.objects.get(p), 'indestructible')); assert.ok(!hasKeyword(z.g, z.g.objects.get(q), 'indestructible'));
  z.put(z.g, z.a.id, 'Craterhoof Behemoth'); z.s();
  assert.deepEqual(z.pt(q), [5, 5]); assert.ok(hasKeyword(z.g, z.g.objects.get(q), 'trample'));
});

test('Orcish Bowmasters: every extra card costs a point and grows the Army', () => {
  const x = start(['Orcish Bowmasters', 'Study Hour']), { g, a, b } = x;
  x.put(g, b.id, 'Orcish Bowmasters'); x.s(); x.say(a.id);
  assert.equal(a.life, 19);
  x.play(a, 'Study Hour'); x.say(a.id); x.say(a.id);
  assert.equal(a.life, 17); assert.deepEqual(x.pt(x.tokens(g, 'Orc Army')[0].uid), [3, 3]);
  x.until(a.id, 'main1'); // through both draw steps: a's own first card is free
  assert.equal(a.life, 17);
});

test('Black Market Connections: one or more of its three deals', () => {
  const x = start(['Black Market Connections']), { g, a, b } = x;
  x.put(g, b.id, 'Black Market Connections'); x.until(b.id, 'main2', 'triggerMode');
  const c = g.choices[0]; assert.equal(c.kind, 'triggerMode'); assert.deepEqual([c.min, c.max], [1, 3]);
  x.say('0', '2');
  assert.equal(b.life, 16); assert.equal(x.tokens(g, 'Treasure').length, 1); assert.equal(x.tokens(g, 'Shapeshifter').length, 1);
});

test('Grand Abolisher, Panharmonicon and The One Ring', () => {
  const x = start(['Grand Abolisher', 'Tapper', 'Panharmonicon', 'Greeter', 'The One Ring'], { lands: 6 }), { g, a, b } = x;
  const t = x.put(g, b.id, 'Tapper');
  x.put(g, a.id, 'Grand Abolisher');
  x.throwsGame(() => g.act(b.id, { type: 'activate', uid: t, index: 0 }), /can't be activated/);
  x.throwsGame(() => x.cast(g, b.id, 'Bolt', { targets: [a.id] }));
  x.put(g, a.id, 'Panharmonicon'); x.put(g, a.id, 'Greeter'); x.s();
  assert.equal(a.life, 22, 'twice');
  x.play(a, 'The One Ring');
  const ring = x.onField(g, 'The One Ring')[0], n = x.mine(a, 'hand').length;
  x.use(a, ring); assert.equal(x.mine(a, 'hand').length, n + 1);
  g.zones.battlefield.splice(g.zones.battlefield.indexOf(x.onField(g, 'Grand Abolisher')[0]), 1);
  x.throwsGame(() => x.cast(g, b.id, 'Bolt', { targets: [a.id] }));
  a.life -= 2; x.s(); assert.equal(a.life, 20, 'your life can still change');
  x.until(a.id, 'main1');
  assert.equal(a.life, 19, 'one burden counter'); assert.ok(!a.timeOut);
});

test('tutors: to the top or the graveyard, and only what is revealed is named', () => {
  const x = start(['Mystical Tutor', 'Worldly Tutor', 'Entomb', 'Buried Alive', 'Demonic Tutor', 'Shell', 'Rock']), { g, a, b } = x;
  for (const l of ['Island', 'Forest', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp']) x.put(g, a.id, l);
  const log = (p) => g.eventsFor(p.id, 0).map((e) => e.text || '').join('\n');
  x.play(a, 'Mystical Tutor'); assert.ok(g.choices[0].options.every((o) => /Instant|Sorcery/.test(db.get(o.card).type))); x.say('Bolt');
  assert.equal(x.names(x.mine(a, 'library'))[0], 'Bolt');
  assert.match(log(b), /Bolt on top/, 'a revealed one is named');
  x.play(a, 'Worldly Tutor'); x.say('Bear'); assert.equal(x.names(x.mine(a, 'library'))[0], 'Bear');
  x.play(a, 'Entomb'); x.say('Rock'); assert.ok(x.names(x.mine(a, 'graveyard')).includes('Rock'));
  x.play(a, 'Buried Alive'); const o = g.choices[0].options; x.say(...o.slice(0, 3).map((v) => v.value));
  assert.equal(x.names(x.mine(a, 'graveyard')).filter((n) => ['Bear', 'Shell'].includes(n)).length, 3);
  x.play(a, 'Demonic Tutor'); x.say('Shell');
  assert.ok(x.names(x.mine(a, 'hand')).includes('Shell'));
  assert.doesNotMatch(log(b), /Demonic Tutor[^\n]*Shell/, 'an unrevealed card is not named to the others');
});

test('Doubling Season and Anointed Procession', () => {
  const x = start(['Doubling Season', 'Anointed Procession', 'Troop', 'Bulk']), { g, a } = x;
  x.put(g, a.id, 'Doubling Season'); const bear = x.put(g, a.id, 'Bear');
  x.play(a, 'Troop'); assert.equal(x.tokens(g, 'Soldier').length, 2);
  x.play(a, 'Bulk', { targets: [bear] }); assert.deepEqual(x.pt(bear), [6, 6]);
  x.put(g, a.id, 'Anointed Procession'); x.play(a, 'Troop'); assert.equal(x.tokens(g, 'Soldier').length, 6);
});

test('a spell Cavern of Souls or Delighted Halfling paid for can\'t be countered', () => {
  const x = start(['Delighted Halfling', 'Queen', 'No'], { lands: 0 }), { g, a, b } = x;
  x.put(g, b.id, 'Mountain'); x.put(g, b.id, 'Mountain'); x.put(g, a.id, 'Delighted Halfling');
  x.cast(g, a.id, 'Queen'); x.cast(g, b.id, 'No', { targets: [g.zones.stack.at(-1)] }); x.s();
  assert.equal(x.onField(g, 'Queen').length, 1);
  const y = start(['Queen', 'No'], { lands: 1 });
  y.cast(y.g, y.a.id, 'Queen'); y.cast(y.g, y.b.id, 'No', { targets: [y.g.zones.stack.at(-1)] }); y.s();
  assert.equal(y.onField(y.g, 'Queen').length, 0);
});

test('Bolt Bend, Untimely Malfunction, Hullbreaker Horror, Demolition Field, Rise of the Dark Realms and Sheoldred', () => {
  const x = start(['Bolt Bend', 'Untimely Malfunction', 'Hullbreaker Horror', 'Demolition Field', 'Rise of the Dark Realms', 'Sheoldred, the Apocalypse', 'Annex', 'Study Hour'], { lands: 4 }), { g, a, b } = x;
  x.cast(g, a.id, 'Bear');
  x.throwsGame(() => x.cast(g, b.id, 'Bolt Bend', { targets: [g.zones.stack.at(-1)] })); x.s(); // no target at all
  x.cast(g, a.id, 'Bolt', { targets: [b.id] }); x.cast(g, b.id, 'Bolt Bend', { targets: [g.zones.stack.at(-1)] }); x.s(); x.say(a.id);
  assert.equal(a.life, 17);
  const y = start(['Bolt Bend', 'Craterhoof Behemoth'], { lands: 1 }); y.put(y.g, y.b.id, 'Craterhoof Behemoth'); y.s();
  y.cast(y.g, y.a.id, 'Bolt', { targets: [y.b.id] }); y.cast(y.g, y.b.id, 'Bolt Bend', { targets: [y.g.zones.stack.at(-1)] }); y.s(); // one Mountain is enough
  y.say(y.a.id); assert.equal(y.a.life, 17);
  // Sheoldred: they lose 2 for each card
  const z = start(['Sheoldred, the Apocalypse', 'Study Hour', 'Hullbreaker Horror', 'Demolition Field', 'Annex', 'Rise of the Dark Realms']);
  z.put(z.g, z.b.id, 'Sheoldred, the Apocalypse'); z.play(z.a, 'Study Hour'); assert.equal(z.a.life, 16);
  const annex = z.put(z.g, z.b.id, 'Annex');
  z.use(z.a, z.put(z.g, z.a.id, 'Demolition Field'), 0, { targets: [annex] });
  assert.equal(z.g.choices[0].pid, z.b.id); z.say('Island'); assert.equal(z.g.choices[0].pid, z.a.id); z.say('Swamp');
  z.put(z.g, z.a.id, 'Hullbreaker Horror'); const sheo = z.onField(z.g, 'Sheoldred, the Apocalypse')[0];
  z.cast(z.g, z.a.id, 'Bear'); assert.equal(z.g.choices[0].kind, 'triggerMode'); assert.equal(z.g.choices[0].min, 0);
  z.say('1'); z.say(sheo); assert.equal(z.onField(z.g, 'Sheoldred, the Apocalypse').length, 0);
  const w = start(['Rise of the Dark Realms'], { lands: 7 }); w.put(w.g, w.a.id, 'Swamp'); w.put(w.g, w.a.id, 'Swamp');
  for (const p of [w.a, w.b]) w.g.act(p.id, { type: 'move', uid: w.toHand(w.g, p.id, 'Bear'), to: 'graveyard' });
  w.play(w.a, 'Rise of the Dark Realms'); assert.deepEqual(w.onField(w.g, 'Bear').map((u) => w.g.objects.get(u).controller), [w.a.id, w.a.id]);
});
