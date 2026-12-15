// Hand-written scripts for the Middle-earth decks (Tales of Middle-earth and its Commander decks), for
// cards whose text the drafter (drafter.js) doesn't read. Same format as scripts.js; merged into SCRIPTS.
// Tested in test/middle-earth*.test.js.

const HALFLING = { name: 'Halfling', pt: [1, 1], colors: ['W'], types: 'Token Creature — Halfling', keywords: [], text: '' };
const FOOD = { kind: 'Food' };
const eventN = { forEach: 'eventN', times: 1 };
const gainedToday = { forEach: 'lifeGainedThisTurn', times: 1 };

export const ME_SCRIPTS = {
  // ---- Food and Fellowship
  'Field-Tested Frying Pan': { status: 'full', triggers: [
    { on: 'etb', text: 'When this Equipment enters, create a Food token, then create a 1/1 white Halfling creature token and attach this Equipment to it.', do: [{ createToken: FOOD }, { createToken: HALFLING }, { attachSelf: 'created' }] },
    // the equipped creature's "Whenever you gain life, this creature gets +X/+X": the same trigger, on the Equipment
    { on: 'youGainLife', text: 'Whenever you gain life, equipped creature gets +X/+X until end of turn, where X is the amount of life you gained.', do: [{ pump: [eventN, eventN], to: 'attached' }] },
  ] },
  'Gollum, Obsessed Stalker': { status: 'full', triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, each opponent dealt combat damage this game by a creature named Gollum, Obsessed Stalker loses life equal to the amount of life you gained this turn.', do: [{ loseLife: gainedToday, to: 'hitByName:Gollum, Obsessed Stalker' }] },
  ] },
  'Assemble the Entmoot': { status: 'full', static: [{ grant: 'reach', filter: 'creature.you' }], activated: [
    { cost: 'sacrifice', text: 'Sacrifice this enchantment: Create three tapped X/X green Treefolk creature tokens, where X is the amount of life you gained this turn. Put a reach counter on each of them.', do: [{ createToken: { name: 'Treefolk', pt: [gainedToday, gainedToday], colors: ['G'], types: 'Token Creature — Treefolk', keywords: ['reach'], text: '', n: 3, tapped: true } }] },
  ] },
  'Feasting Hobbit': { status: 'full', triggers: [
    { on: 'etb', text: 'Devour Food 3: sacrifice any number of Foods; three +1/+1 counters for each.', do: [{ devour: { filter: 'artifact.Food', n: 3, label: 'Foods' } }] },
  ] }, // "Creatures with power less than this creature's power can't block it": combat.js reads the text
  'Motivated Pony': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever this creature attacks, attacking creatures get +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'all:creature.attacking.you' }] },
    { on: 'attacks', if: { foodEntered: true }, text: 'If a Food entered the battlefield under your control this turn, untap those creatures and they get an additional +2/+2 until end of turn.', do: [{ untapAll: 'creature.attacking.you' }, { pump: [2, 2], to: 'all:creature.attacking.you' }] },
  ] },
  'Prize Pig': { status: 'full', triggers: [
    { on: 'youGainLife', text: 'Whenever you gain life, put that many ribbon counters on this creature. Then if there are three or more, remove them and untap it.', do: [{ addCounter: { n: eventN, kind: 'ribbon' }, to: 'self' }, { counterThreshold: { kind: 'ribbon', n: 3, untap: true } }] },
  ] },
  'Banquet Guests': { status: 'full', entersWith: { '+1/+1': 'X2' }, activated: [
    { cost: '{2}', sacrificeCost: 'artifact.you.Food', text: '{2}, Sacrifice a Food: This creature gains indestructible until end of turn.', do: [{ grantKeyword: 'indestructible', to: 'self' }] },
  ] }, // affinity for Foods: mana.js
  'Bilbo, Birthday Celebrant': { status: 'partial', static: [{ lifeGainPlus: 1 }] }, // the 111-life search: by hand
  'Farmer Cotton': { status: 'full', triggers: [
    { on: 'etb', text: 'When this creature enters, create X 1/1 white Halfling creature tokens and X Food tokens.', do: [{ createToken: { ...HALFLING, n: { forEach: 'X', times: 1 } } }, { createToken: { ...FOOD, n: { forEach: 'X', times: 1 } } }] },
  ] },
  'Hithlain Rope': { status: 'full', activated: [ // "can't be sacrificed": nothing here sacrifices it
    { cost: '{1}, {T}', text: '{1}, {T}: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. The player to your right gains control of this artifact.', do: [{ search: { filter: 'land.basic', to: 'battlefield', tapped: true } }, { passControl: 'rightPlayer' }] },
    { cost: '{2}, {T}', text: '{2}, {T}: Draw a card. The player to your right gains control of this artifact.', do: [{ draw: 1 }, { passControl: 'rightPlayer' }] },
  ] },
  'Fell the Mighty': { status: 'full', spell: [{ target: 'creature', text: "Destroy all creatures with power greater than target creature's power.", do: [{ destroyAll: { filter: 'creature', powerAbove: 'target' } }] }] },
  Fumigate: { status: 'full', spell: [{ text: 'Destroy all creatures. You gain 1 life for each creature destroyed this way.', do: [{ destroyAll: { filter: 'creature', gainEach: 1 } }] }] },
  'Tireless Provisioner': { status: 'full', triggers: [
    { on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, create a Food token or a Treasure token.', modes: [{ text: 'Create a Food token', do: [{ createToken: FOOD }] }, { text: 'Create a Treasure token', do: [{ createToken: { kind: 'Treasure' } }] }] },
  ] },
  'Butterbur, Bree Innkeeper': { status: 'full', triggers: [
    { on: 'yourEndStep', if: { controlNone: 'artifact.Food' }, text: "At the beginning of your end step, if you don't control a Food, create a Food token.", do: [{ createToken: FOOD }] },
  ] },
  'Crypt Incursion': { status: 'full', spell: [{ target: 'player', text: "Exile all creature cards from target player's graveyard. You gain 3 life for each card exiled this way.", do: [{ exileGraveyard: { filter: 'card.creature', gainEach: 3 }, to: 'target' }] }] },
  'Great Oak Guardian': { status: 'full', triggers: [
    { on: 'etb', target: 'player', text: 'When this creature enters, creatures target player controls get +2/+2 until end of turn. Untap them.', do: [{ pump: [2, 2], to: 'theirs:creature' }, { untapAll: true, to: 'theirs:creature' }] },
  ] },
  'Landroval, Horizon Witness': { status: 'full', triggers: [
    { on: 'youAttack', if: { attackedWith: 2 }, target: 'creature.attacking.you.nonflying', text: 'Whenever two or more creatures you control attack a player, target attacking creature without flying gains flying until end of turn.', do: [{ grantKeyword: 'flying' }] },
  ] },
  'Shire Shirriff': { status: 'full', triggers: [
    { on: 'etb', may: true, target: 'creature.notYou', text: 'When this creature enters, you may sacrifice a token. When you do, exile target creature an opponent controls until this creature leaves the battlefield.', do: [{ sacrificeEach: { filter: 'permanent.token', n: 1, label: 'token' }, to: 'you', mark: 'paid' }, { exile: 'untilSourceLeaves', to: 'target', ifMarked: 'paid' }] },
  ] },
  'Pristine Talisman': { status: 'full' }, // "{T}: Add {C}. You gain 1 life.": mana.js reads the gain
};
