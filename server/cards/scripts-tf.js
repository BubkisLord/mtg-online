// Transforming cards, written in full: the most used in MTGJSON precons. Each face is scripted under
// its own name. "Transforms into ~" triggers are `on: 'transformsInto'` (any transform records a
// 'transformed' event, engine.js); day/night and the old werewolf upkeep flips live in turns.js.
// Mana abilities come from the face's text (mana.js).

const WOLF = { name: 'Wolf', pt: [2, 2], colors: ['G'], types: 'Token Creature — Wolf', keywords: [], text: '' };
const VAMPIRE = { name: 'Vampire', pt: [1, 1], colors: ['W'], types: 'Token Creature — Vampire', keywords: ['lifelink'], text: 'Lifelink' };
const FIRST_STRIKE_PUMP = { cost: '{1}{R}', text: '{1}{R}: This creature gets +1/+0 and gains first strike until end of turn.', do: [{ pump: [1, 0], to: 'self' }, { grantKeyword: 'first strike', to: 'self' }] };

const LM3 = { selfCounters: { kind: 'landmark', n: 3 } };

export const TF_SCRIPTS = {
  'Treasure Map': { status: 'full', activated: [{ cost: '{1}, {T}', text: '{1}, {T}: Scry 1. Put a landmark counter on this artifact. Then if there are three or more landmark counters on it, remove those counters, transform this artifact, and create three Treasure tokens.',
    do: [{ scry: 1 }, { addCounter: { n: 1, kind: 'landmark' }, to: 'self' }, { transformSelf: true, onlyIf: LM3 }, { createToken: { kind: 'Treasure', n: 3 }, onlyIf: LM3 }, { clearCounters: 'landmark', onlyIf: LM3 }] }] },
  'Treasure Cove': { status: 'full', activated: [{ cost: '{T}', sacrificeCost: 'artifact.you.Treasure', text: '{T}, Sacrifice a Treasure: Draw a card.', do: [{ draw: 1 }] }] },

  'Huntmaster of the Fells': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, create a 2/2 green Wolf creature token and you gain 2 life.', do: [{ createToken: WOLF }, { gainLife: 2 }] },
    { on: 'transformsInto', text: 'Whenever this creature transforms into Huntmaster of the Fells, create a 2/2 green Wolf creature token and you gain 2 life.', do: [{ createToken: WOLF }, { gainLife: 2 }] },
  ] },
  'Ravager of the Fells': { status: 'full', triggers: [
    { on: 'transformsInto', target: 'opponent|planeswalker.notYou', target2: 'creature.notYou', upTo2: true, text: 'Whenever this creature transforms into Ravager of the Fells, it deals 2 damage to target opponent or planeswalker and 2 damage to up to one target creature that player or that planeswalker’s controller controls.',
      do: [{ damage: 2, to: 'target1' }, { damage: 2, to: 'target2' }] },
  ] },

  'Search for Azcanta': { status: 'full', triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, surveil 1. Then if you have seven or more cards in your graveyard, you may transform Search for Azcanta.',
    do: [{ surveil: 1 }, { may: { prompt: 'transform Search for Azcanta?', do: [{ transformSelf: true }] }, onlyIf: { graveyardAtLeast: 7 } }] }] },
  'Azcanta, the Sunken Ruin': { status: 'full', activated: [{ cost: '{2}{U}, {T}', text: '{2}{U}, {T}: Look at the top four cards of your library. You may reveal a noncreature, nonland card from among them and put it into your hand. Put the rest on the bottom of your library in any order.',
    do: [{ dig: { n: 4, kinds: [['!Creature', '!Land']], to: 'hand', rest: 'bottom', order: 'any' } }] }] },

  "Tovolar's Huntmaster": { status: 'full', triggers: [{ on: 'etb', text: 'When this creature enters, create two 2/2 green Wolf creature tokens.', do: [{ createToken: { ...WOLF, n: 2 } }] }] },
  "Tovolar's Packleader": { status: 'full', triggers: [
    { on: 'etb', text: 'Whenever this creature enters, create two 2/2 green Wolf creature tokens.', do: [{ createToken: { ...WOLF, n: 2 } }] },
    { on: 'attacks', text: 'Whenever this creature attacks, create two 2/2 green Wolf creature tokens.', do: [{ createToken: { ...WOLF, n: 2 } }] },
  ], activated: [{ cost: '{2}{G}{G}', target: 'creature.you.other.Wolf/Werewolf', target2: 'creature.notYou', text: '{2}{G}{G}: Another target Wolf or Werewolf you control fights target creature you don’t control.', do: [{ fight: 'targets' }] }] },

  'Child of the Pack': { status: 'full', activated: [{ cost: '{2}{R}{G}', text: '{2}{R}{G}: Create a 2/2 green Wolf creature token.', do: [{ createToken: WOLF }] }] },
  'Savage Packmate': { status: 'full', static: [{ anthem: [1, 0], filter: 'creature.you.other' }] },

  'Fangblade Brigand': { status: 'full', activated: [FIRST_STRIKE_PUMP] },
  'Fangblade Eviscerator': { status: 'full', activated: [FIRST_STRIKE_PUMP, { cost: '{4}{R}', text: '{4}{R}: Creatures you control get +2/+0 until end of turn.', do: [{ pump: [2, 0], to: 'all:creature.you' }] }] },

  "Legion's Landing": { status: 'full', triggers: [
    { on: 'etb', text: 'When Legion’s Landing enters, create a 1/1 white Vampire creature token with lifelink.', do: [{ createToken: VAMPIRE }] },
    { on: 'youAttack', if: { attackedWith: 3 }, text: 'When you attack with three or more creatures, transform Legion’s Landing.', do: [{ transformSelf: true }] },
  ] },
  'Adanto, the First Fort': { status: 'full', activated: [{ cost: '{2}{W}, {T}', text: '{2}{W}, {T}: Create a 1/1 white Vampire creature token with lifelink.', do: [{ createToken: VAMPIRE }] }] },

  "Hadana's Climb": { status: 'full', triggers: [{ on: 'yourCombat', target: 'creature.you', text: 'At the beginning of combat on your turn, put a +1/+1 counter on target creature you control. Then if that creature has three or more +1/+1 counters on it, transform Hadana’s Climb.',
    do: [{ addCounter: 1, to: 'target' }, { transformSelf: true, onlyIf: { targetCounters: { kind: '+1/+1', n: 3 } } }] }] },
  'Winged Temple of Orazca': { status: 'full', activated: [{ cost: '{1}{G}{U}, {T}', target: 'creature.you', text: '{1}{G}{U}, {T}: Target creature you control gains flying and gets +X/+X until end of turn, where X is its power.', do: [{ grantKeyword: 'flying', to: 'target' }, { pumpByPower: true, to: 'target' }] }] },

  'Growing Rites of Itlimoc': { status: 'full', triggers: [
    { on: 'etb', text: 'When Growing Rites of Itlimoc enters, look at the top four cards of your library. You may reveal a creature card from among them and put it into your hand. Put the rest on the bottom of your library in any order.', do: [{ dig: { n: 4, kinds: [['Creature']], to: 'hand', rest: 'bottom', order: 'any' } }] },
    { on: 'yourEndStep', if: { control: 'creature.you', n: 4 }, text: 'At the beginning of your end step, if you control four or more creatures, transform Growing Rites of Itlimoc.', do: [{ transformSelf: true }] },
  ] },
  'Itlimoc, Cradle of the Sun': { status: 'full' },

  'Avabruck Caretaker': { status: 'full', triggers: [{ on: 'yourCombat', target: 'creature.you.other', text: 'At the beginning of combat on your turn, put two +1/+1 counters on another target creature you control.', do: [{ addCounter: 2, to: 'target' }] }] },
  'Hollowhenge Huntmaster': { status: 'full', static: [{ grant: 'hexproof', filter: 'permanent.you.other' }], triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, put two +1/+1 counters on each creature you control.', do: [{ addCounter: 2, to: 'all:creature.you' }] }] },
};
