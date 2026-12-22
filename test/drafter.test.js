// The oracle-text drafter: each template it reads, what it refuses, and drafted cards played for real.
import './seed.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftScript, sentence, targetPhrase } from '../server/cards/drafter.js';
import { scriptStatus } from '../server/cards/status.js';
import { table } from './table.js';
import { characteristics } from '../server/game/layers.js';

const card = (name, type, text, extra = {}) => ({ name, type, text, layout: 'normal', ...extra });
const spellOf = (text, type = 'Instant') => draftScript(card('Test Spell', type, text))?.spell?.[0];

test('target phrases', () => {
  const cases = {
    'any target': 'any',
    'target creature': 'creature',
    'target creature an opponent controls': 'creature.notYou',
    "target creature you don't control": 'creature.notYou',
    'target creature you control': 'creature.you',
    'target nonblack creature': 'creature.nonblack',
    'target tapped creature': 'creature.tapped',
    'target artifact or enchantment': 'artifact|enchantment',
    'target creature or planeswalker': 'creature|planeswalker',
    'target nonland permanent': 'permanent.nonland',
    'target player': 'player',
    'target opponent': 'opponent',
    'target spell': 'spell',
    'target creature spell': 'spell.creature',
    'target noncreature spell': 'spell.noncreature',
    'target creature card from your graveyard': 'card.creature.yourGraveyard',
    'another target creature': 'creature.other',
    'target attacking or blocking creature': 'creature.attackingOrBlocking',
  };
  for (const [s, f] of Object.entries(cases)) assert.equal(targetPhrase(s)?.filter, f, s);
  assert.equal(targetPhrase('up to two target creatures').upTo, 2);
  assert.deepEqual(targetPhrase('target instant or sorcery card from your graveyard'), { filter: 'card.instantOrSorcery.yourGraveyard', upTo: null });
  assert.deepEqual(targetPhrase('target creature with flying'), { filter: 'creature.flying', upTo: null });
  for (const s of ['each creature']) assert.equal(targetPhrase(s), null, s);
});

test('sentence templates', () => {
  const cases = [
    ['Draw two cards', [{ draw: 2 }]],
    ['Draw a card', [{ draw: 1 }]],
    ['You gain 4 life', [{ gainLife: 4 }]],
    ['You lose 2 life', [{ loseLife: 2, to: 'you' }]],
    ['Each opponent loses 1 life', [{ loseLife: 1, to: 'eachOpponent' }]],
    ['Each opponent loses 2 life and you gain 2 life', [{ loseLife: 2, to: 'eachOpponent' }, { gainLife: 2 }]],
    ['Scry 2', [{ scry: 2 }]],
    ['~ deals 3 damage to any target', [{ damage: 3 }], 'any'],
    ['~ deals 2 damage to each opponent', [{ damage: 2, to: 'eachOpponent' }]],
    ['~ deals 2 damage to each creature', [{ damageAll: 2 }]],
    ['~ deals 1 damage to each creature your opponents control', [{ damageAll: 1, filter: 'creature.notYou' }]],
    ['Destroy all creatures', [{ destroyAll: 'Creature' }]],
    ['Destroy target artifact or enchantment', [{ destroy: true }], 'artifact|enchantment'],
    ['Exile target creature', [{ exile: true }], 'creature'],
    ["Return target creature to its owner's hand", [{ toHand: true }], 'creature'],
    ['Return target creature card from your graveyard to your hand', [{ toHand: true }], 'card.creature.yourGraveyard'],
    ['Counter target spell', [{ counter: 'target' }], 'spell'],
    ['Tap target creature', [{ tap: true }], 'creature'],
    ['Untap target land', [{ tap: false }], 'land'],
    ['Target creature gets +3/+3 until end of turn', [{ pump: [3, 3] }], 'creature'],
    ['Target creature gets -2/-2 until end of turn', [{ pump: [-2, -2] }], 'creature'],
    ['~ gets +2/+0 until end of turn', [{ pump: [2, 0], to: 'self' }]],
    ['Target creature gains flying until end of turn', [{ grantKeyword: 'flying' }], 'creature'],
    ['Put two +1/+1 counters on target creature', [{ addCounter: 2 }], 'creature'],
    ['Put a +1/+1 counter on ~', [{ addCounter: 1, to: 'self' }]],
    ['Target opponent loses 3 life', [{ loseLife: 3 }], 'opponent'],
    ['Search your library for a basic land card, put it onto the battlefield tapped, then shuffle', [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }]],
    ['Search your library for a Forest card, put that card onto the battlefield, then shuffle', [{ search: { type: 'Forest', to: 'battlefield' } }]],
    ['Search your library for a basic land card, reveal it, put it into your hand, then shuffle', [{ search: { type: 'Basic Land', to: 'hand' } }]],
  ];
  for (const [s, effects, target] of cases) {
    const r = sentence(s);
    assert.ok(r, s);
    assert.deepEqual(r.effects, effects, s);
    assert.equal(r.target?.filter, target, s);
  }
  const tok = sentence('Create two 1/1 white Soldier creature tokens').effects[0].createToken;
  assert.deepEqual([tok.n, tok.name, tok.pt, tok.colors], [2, 'Soldier', [1, 1], ['W']]);
  const flier = sentence('Create a 1/1 white Spirit creature token with flying').effects[0].createToken;
  assert.deepEqual(flier.keywords, ['flying']);
  assert.deepEqual(sentence('Target player shuffles their graveyard into their library'), { effects: [{ shuffleGraveyardIn: true, to: 'target' }], target: { filter: 'player' } });
  for (const s of ['Target player shuffles their hand into their graveyard', 'Destroy target creature. Its controller gains 3 life', 'Counter target creature']) assert.equal(sentence(s), null, s);
  assert.deepEqual(sentence('Draw a card for each opponent you have'), { effects: [{ draw: { forEach: 'opponents', times: 1 } }] });
});

test('whole cards: spells, triggers, enters tapped, and refusals', () => {
  assert.deepEqual(spellOf('Draw two cards.', 'Sorcery'), { do: [{ draw: 2 }] });
  assert.deepEqual(spellOf('Test Spell deals 3 damage to target creature. You gain 3 life.'), { target: 'creature', do: [{ damage: 3 }, { gainLife: 3 }] });
  // two targeted sentences of standard effects: the first on the first target, the second on the second (round 16)
  assert.deepEqual(spellOf('Destroy target creature. Destroy target artifact.'), { target: 'creature', target2: 'artifact', do: [{ destroy: true, to: 'target1' }, { destroy: true, to: 'target2' }] });
  assert.equal(spellOf('Choose one —\n• Draw a card.\n• Scry 2.'), undefined, 'modes are not templates');
  const temple = draftScript(card('Temple of Test', 'Land', 'This land enters tapped.\nWhen this land enters, scry 1. (Look at the top card of your library.)\n{T}: Add {W} or {B}.'));
  assert.deepEqual(temple, { status: 'full', drafted: true, entersTapped: true, triggers: [{ on: 'etb', do: [{ scry: 1 }], text: 'Scry 1.' }] });
  const elf = draftScript(card('Test Elf', 'Creature — Elf', 'Flying\nWhen this creature enters, you may draw a card.\nWhen Test Elf dies, each opponent loses 1 life.'));
  assert.deepEqual(elf.triggers.map((t) => [t.on, t.may ?? false, t.do]), [['etb', true, [{ draw: 1 }]], ['dies', false, [{ loseLife: 1, to: 'eachOpponent' }]]]);
  assert.equal(draftScript(card('Test', 'Creature — Elf', 'Flying\nWhenever a player rolls a 7, draw a card.')), null, 'an unknown line drafts nothing');
  assert.deepEqual(draftScript(card('Test', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.')).aura, 'creature', 'an Aura targets what it enchants');
  assert.equal(draftScript(card('Vanilla', 'Creature — Bear', '')), null, 'nothing to draft');
  assert.equal(draftScript({ ...card('A // B', 'Instant // Instant', ''), layout: 'split' }), null);
});

// Drafted cards played through the engine.
const DRAFTED = ['Murder', 'Disenchant', 'Unsummon', 'Raise the Alarm', 'Giant Growth', 'Cancel', 'Rampant Growth', 'Volcanic Hammer', 'Temple of Silence'];
const T = table(Object.fromEntries([...DRAFTED, 'Grizzly Bears', 'Serra Angel', 'Mind Stone', 'Divination'].map((n) => [n, 4]).concat([['Plains', 12], ['Island', 12], ['Swamp', 12], ['Mountain', 12], ['Forest', 12]])));
const { db, playing, zone, obj, put, lands, cast, resolveAll, choiceOf, pick, life, onField, tokens } = T;

test('the drafted fixture cards are full and marked drafted', () => {
  for (const n of DRAFTED) assert.equal(scriptStatus(db.named(n)), 'full', n);
  assert.equal(scriptStatus(db.named('Gray Merchant of Asphodel')), 'full', 'devotion drains: lane B round 5 (drafter-triggers.js)');
});

test('drafted removal, bounce, pump and tokens work in a game', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Swamp', 'Swamp', 'Swamp', 'Plains', 'Plains', 'Island', 'Forest', 'Mountain', 'Mountain');
  const angel = put(g, b.id, 'Serra Angel');
  cast(g, a.id, 'Murder', { targets: [angel] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Serra Angel'), []);
  const stone = put(g, b.id, 'Mind Stone');
  g.act(a.id, { type: 'untapAll' });
  cast(g, a.id, 'Disenchant', { targets: [stone] });
  resolveAll(g);
  assert.deepEqual(onField(g, 'Mind Stone'), []);
  const bears = put(g, b.id, 'Grizzly Bears');
  g.act(a.id, { type: 'untapAll' });
  cast(g, a.id, 'Unsummon', { targets: [bears] });
  resolveAll(g);
  assert.ok(zone(g, b.id, 'hand').some((u) => obj(g, u).card === T.ref('Grizzly Bears')));
  const mine = put(g, a.id, 'Grizzly Bears');
  g.act(a.id, { type: 'untapAll' });
  cast(g, a.id, 'Giant Growth', { targets: [mine] });
  resolveAll(g);
  assert.equal(characteristics(g, obj(g, mine)).power, 5);
  g.act(a.id, { type: 'untapAll' });
  cast(g, a.id, 'Volcanic Hammer', { targets: [b.id] });
  resolveAll(g);
  assert.equal(life(g, b), 17);
});

test('drafted tokens, ramp, a counterspell and a scry land', () => {
  const { g, a, b } = playing();
  lands(g, a.id, 'Plains', 'Plains', 'Forest', 'Forest', 'Forest');
  cast(g, a.id, 'Raise the Alarm');
  resolveAll(g);
  assert.equal(tokens(g, 'Soldier').length, 2);
  cast(g, a.id, 'Rampant Growth');
  resolveAll(g);
  pick(g, a.id, 'Island');
  resolveAll(g);
  assert.equal(obj(g, onField(g, 'Island').at(-1)).tapped, true);
  lands(g, b.id, 'Island', 'Island', 'Island', 'Island', 'Island');
  g.act(a.id, { type: 'untapAll' });
  const div = cast(g, a.id, 'Divination');
  g.act(b.id, { type: 'cast', uid: T.toHand(g, b.id, 'Cancel'), targets: [div] });
  resolveAll(g);
  assert.ok(zone(g, a.id, 'graveyard').some((u) => obj(g, u).card === T.ref('Divination')), 'countered');
  put(g, a.id, 'Temple of Silence');
  assert.equal(obj(g, onField(g, 'Temple of Silence')[0]).tapped, true);
  resolveAll(g);
  assert.equal(g.playerById(a.id).peek?.reason, 'scry', 'scry 1 looks at the top card');
});

test('lands: slow, check and snarl wording; cost reduction; triggers beyond enters and dies', () => {
  const land = (text) => draftScript(card('Test Land', 'Land', text));
  assert.deepEqual(land('({T}: Add {R} or {W}.)\nThis land enters tapped unless you control two or more basic lands.').entersTapped, { unlessBasics: 2 });
  assert.deepEqual(land('This land enters tapped unless you control an Island or a Mountain.\n{T}: Add {U} or {R}.').entersTapped, { unlessControl: ['Island', 'Mountain'] });
  assert.deepEqual(land("As this land enters, you may reveal a Plains or Swamp card from your hand. If you don't, this land enters tapped.\n{T}: Add {W} or {B}.").entersTapped, { unlessReveal: ['Plains', 'Swamp'] });
  assert.equal(draftScript(card('Sweep', 'Sorcery', 'This spell costs {1} less to cast for each creature on the battlefield.\nDestroy all creatures.')).costLess, 'perCreature');
  const on = (text) => draftScript(card('Test Thing', 'Creature — Elf', text))?.triggers?.map((t) => t.on);
  assert.deepEqual(on('At the beginning of your upkeep, you draw a card and lose 1 life.'), ['yourUpkeep']);
  assert.deepEqual(on('At the beginning of your end step, you gain 1 life.'), ['yourEndStep']);
  assert.deepEqual(on('Landfall — Whenever a land you control enters, you gain 1 life.'), ['landYouControlEnters']);
  assert.deepEqual(on('Whenever you cast a noncreature spell, draw a card.'), ['youCastNoncreature']);
  assert.deepEqual(on('Whenever this creature enters or attacks, create two 2/2 black Zombie creature tokens.'), ['etb', 'attacks']);
  assert.deepEqual(on('Evoke {R}\nWhen this creature enters, destroy target artifact.'), ['etb', 'etb'], 'evoke adds its sacrifice');
  assert.deepEqual(on('Whenever another creature enters, draw a card.'), ['etb'], 'watches other creatures');
  assert.equal(on('Whenever a player rolls a 7, draw a card.'), undefined);
});

test('statics: anthems, granted keywords, equipment; activated abilities', () => {
  const st = (text, type = 'Enchantment') => draftScript(card('Test Thing', type, text))?.static;
  assert.deepEqual(st('Creatures you control get +1/+1.'), [{ anthem: [1, 1], filter: 'creature.you' }]);
  assert.deepEqual(st('Other Goblin creatures you control get +1/+1 and have haste.'), [{ anthem: [1, 1], filter: 'creature.you.other.Goblin' }, { grant: ['haste'], filter: 'creature.you.other.Goblin' }]);
  assert.deepEqual(st('White creatures you control have flying and vigilance.'), [{ grant: ['flying', 'vigilance'], filter: 'creature.you.white' }]);
  assert.deepEqual(st('Equipped creature gets +2/+0.\nEquip {1}', 'Artifact — Equipment'), [{ anthem: [2, 0], filter: 'creature.equipped' }]);
  assert.deepEqual(st('Nontoken creatures you control get +1/+1.'), [{ anthem: [1, 1], filter: 'creature.you.nontoken' }]); // a qualifier, not a subtype
  assert.deepEqual(st('Commander creatures you control get +2/+2.'), [{ anthem: [2, 2], filter: 'creature.you.commander' }]);
  const act = draftScript(card('Test Rock', 'Artifact', '{T}: Add {C}{C}.\n{2}, {T}, Sacrifice this artifact: Draw two cards.')).activated;
  assert.deepEqual(act, [{ cost: '{2}, {T}, sacrifice', do: [{ draw: 2 }], text: '{2}, {T}, Sacrifice Test Rock: Draw two cards.' }]);
  const cover = draftScript(card('Cover', 'Artifact', '{2}, Sacrifice this artifact: Target player draws a card.')).activated[0];
  assert.deepEqual([cover.target, cover.do], ['player', [{ draw: 1, to: 'target' }]]);
  assert.deepEqual(draftScript(card('Test', 'Artifact', '{1}, Sacrifice a creature: Draw a card.')).activated[0], { cost: '{1}', sacrificeCost: 'creature.you', do: [{ draw: 1 }], text: '{1}, Sacrifice a creature: Draw a card.' });
  assert.equal(draftScript(card('Test', 'Creature — Ogre', 'Sacrifice another Goblin: This creature gets +2/+0 until end of turn.')).activated[0].sacrificeCost, 'permanent.you.other.Goblin');
  assert.deepEqual(draftScript(card('Test', 'Artifact', '{1}, Sacrifice two creatures: Draw a card.')).activated[0], { cost: '{1}', sacrificeCost: 'creature.you', sacrificeN: 2, do: [{ draw: 1 }], text: '{1}, Sacrifice two creatures: Draw a card.' });
  assert.equal(draftScript(card('Test', 'Creature — Myr', 'When this creature dies, return another target artifact card from your graveyard to your hand.')).triggers[0].target, 'card.artifact.yourGraveyard.other');
  const tok = sentence('Create a 1/1 colorless Thopter artifact creature token with flying').effects[0].createToken;
  assert.equal(tok.types, 'Token Artifact Creature — Thopter');
});

const U = table(Object.fromEntries(['Phyrexian Arena', 'Bonesplitter', 'Hedron Archive', 'Rampaging Baloths', 'Ingot Chewer', 'Vanquish the Horde', 'Radiant Summit', 'Goblin Chieftain', "Kodama's Reach", 'Grizzly Bears', 'Mind Stone'].map((n) => [n, 4]).concat([['Plains', 12], ['Island', 12], ['Swamp', 12], ['Mountain', 12], ['Forest', 12]])));

test('drafted permanents in a game: upkeep draw, equipment, a sacrifice rock, landfall, evoke, an anthem', () => {
  const { g, a, b } = U.playing();
  // Phyrexian Arena on the next upkeep
  U.put(g, a.id, 'Phyrexian Arena');
  // Bonesplitter: equip {1}, +2/+0
  U.lands(g, a.id, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain');
  const bears = U.put(g, a.id, 'Grizzly Bears');
  const bs = U.put(g, a.id, 'Bonesplitter');
  g.act(a.id, { type: 'activate', uid: bs, index: 0, targets: [bears] });
  U.resolveAll(g);
  assert.equal(characteristics(g, U.obj(g, bears)).power, 4);
  // Hedron Archive: {2}, {T}, sacrifice: draw two
  const ha = U.put(g, a.id, 'Hedron Archive');
  const n = U.zone(g, a.id, 'hand').length;
  g.act(a.id, { type: 'activate', uid: ha, index: 0 });
  U.resolveAll(g);
  assert.equal(U.zone(g, a.id, 'hand').length, n + 2);
  // Goblin Chieftain: other Goblins +1/+1 (not itself, not the Bears)
  const chief = U.put(g, a.id, 'Goblin Chieftain');
  assert.equal(characteristics(g, U.obj(g, chief)).power, 2);
  assert.equal(characteristics(g, U.obj(g, bears)).power, 4);
  // Rampaging Baloths: a land entering makes a 4/4 Beast
  U.put(g, a.id, 'Rampaging Baloths');
  U.put(g, a.id, 'Forest');
  U.resolveAll(g);
  assert.equal(U.tokens(g, 'Beast').length, 1);
  // Ingot Chewer evoked: destroys an artifact, then is sacrificed
  const stone = U.put(g, b.id, 'Mind Stone');
  g.act(a.id, { type: 'untapAll' });
  U.cast(g, a.id, 'Ingot Chewer', { alt: 'evoke', targets: [stone] });
  U.resolveAll(g);
  if (U.choiceOf(g, a.id)) { U.choose(g, a.id, [stone]); U.resolveAll(g); }
  assert.deepEqual(U.onField(g, 'Mind Stone'), []);
  assert.deepEqual(U.onField(g, 'Ingot Chewer'), [], 'evoked: sacrificed');
  // the Arena on a's next upkeep (steps without stops pass by themselves)
  for (const p of [a, b]) for (const u of U.zone(g, p.id, 'hand').slice(2)) g.act(p.id, { type: 'move', uid: u, to: 'graveyard' });
  const life = U.life(g, a);
  const hand = U.zone(g, a.id, 'hand').length;
  const start = g.turn.number;
  for (let i = 0; i < 30 && !(g.turn.active === a.id && g.turn.number > start && g.turn.step === 'main1'); i++) {
    if (g.choices.length) { const c = g.choices[0]; g.act(c.pid, { type: 'choose', id: c.id, values: c.options.slice(0, c.min).map((o) => o.value) }); continue; }
    if (g.priority) { g.tick(g.priority.endsAt); continue; }
    g.act(g.turn.active, { type: 'nextStep' });
  }
  assert.equal(U.life(g, a), life - 1, 'Arena: lose 1 life');
  assert.equal(U.zone(g, a.id, 'hand').length, hand + 2, 'Arena: a card, plus the draw step');
});

const V = table(Object.fromEntries(['Banishing Light', 'Oblivion Ring', 'Orzhov Basilica', 'Explosive Vegetation', 'Spectator Seating', 'Overgrown Farmland', 'Sinew Sliver', 'Serra Angel', 'Grizzly Bears'].map((n) => [n, 4]).concat([['Plains', 15], ['Swamp', 15], ['Forest', 15]])));

test('exile until this leaves the battlefield: Banishing Light and Oblivion Ring give it back', () => {
  for (const ring of ['Banishing Light', 'Oblivion Ring']) {
    const { g, a, b } = V.playing();
    V.lands(g, a.id, 'Plains', 'Plains', 'Plains');
    const angel = V.put(g, b.id, 'Serra Angel');
    V.cast(g, a.id, ring);
    V.resolveAll(g);
    if (V.choiceOf(g, a.id)) { V.choose(g, a.id, [angel]); V.resolveAll(g); }
    assert.deepEqual(V.onField(g, 'Serra Angel'), [], `${ring}: exiled`);
    g.act(a.id, { type: 'move', uid: V.onField(g, ring)[0], to: 'graveyard' });
    V.resolveAll(g);
    const back = V.onField(g, 'Serra Angel');
    assert.equal(back.length, 1, `${ring}: back when it leaves`);
    assert.equal(V.obj(g, back[0]).controller, b.id);
  }
});

test('bounce lands return a land; lands that check opponents or other lands; all-Sliver anthems; two-land ramp', () => {
  const { g, a, b } = V.playing();
  const plains = V.put(g, a.id, 'Plains');
  const basilica = V.put(g, a.id, 'Orzhov Basilica');
  assert.equal(V.obj(g, basilica).tapped, true);
  V.resolveAll(g);
  V.choose(g, a.id, [plains]);
  V.resolveAll(g);
  assert.ok(V.zone(g, a.id, 'hand').some((u) => V.obj(g, u).card === V.ref('Plains')), 'the Plains went back to hand');
  assert.equal(V.obj(g, V.put(g, a.id, 'Spectator Seating')).tapped, true, 'one opponent: tapped');
  assert.equal(V.obj(g, V.put(g, a.id, 'Overgrown Farmland')).tapped, false, 'two other lands (Basilica, Seating): untapped');
  const { g: g3, a: a3 } = V.playing(3);
  assert.equal(V.obj(g3, V.put(g3, a3.id, 'Spectator Seating')).tapped, false, 'two opponents: untapped');
  const theirs = V.put(g, b.id, 'Sinew Sliver');
  V.put(g, a.id, 'Sinew Sliver');
  assert.equal(characteristics(g, V.obj(g, theirs)).power, 3, 'each Sinew Sliver pumps every Sliver');
  V.lands(g, a.id, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
  V.cast(g, a.id, 'Explosive Vegetation');
  V.resolveAll(g);
  const c = V.choiceOf(g, a.id);
  assert.equal(c.max, 2);
  V.choose(g, a.id, c.options.filter((o) => o.label === 'Swamp').slice(0, 2).map((o) => o.value));
  V.resolveAll(g);
  assert.equal(V.onField(g, 'Swamp').length, 2);
});
