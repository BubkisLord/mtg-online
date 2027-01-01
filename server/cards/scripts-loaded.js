// The newest precons, and the last cards of the library decks, that the drafter can't read (31 Dec 2026). A `plus` script holds only the
// lines the drafter leaves (cards/registry.js withDraft); its effects are in game/effects-loaded*.js.
import { LOADED2_SCRIPTS } from './scripts-loaded2.js';
import { LOADED3_SCRIPTS } from './scripts-loaded3.js';
import { LOADED4_SCRIPTS } from './scripts-loaded4.js';
import { LOADED5_SCRIPTS } from './scripts-loaded5.js';
import { LOADED6_SCRIPTS } from './scripts-loaded6.js';
import { LOADED7_SCRIPTS } from './scripts-loaded7.js';
import { LOADED8_SCRIPTS } from './scripts-loaded8.js';
import { LOADED9_SCRIPTS } from './scripts-loaded9.js';
import { LOADED10_SCRIPTS } from './scripts-loaded10.js';
import { LOADED11_SCRIPTS } from './scripts-loaded11.js';

const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ status: 'full', plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });
const THIRD = (name) => [{ on: 'diesOrExiled', text: `When ${name} dies or is put into exile from the battlefield, you may put it into its owner’s library third from the top.`, do: [{ mayDo: `Put ${name} into its owner’s library third from the top`, mark: 'yes' }, { thirdFromTop: true, ifMarked: 'yes' }] }];
const ZOMBIE1 = token('Zombie', [1, 1], ['W'], 'Creature — Zombie');

export const LOADED_SCRIPTS = {
  // ---- the last cards of the older decks ----
  'Firebender Ascension': plus({ triggers: [{ on: 'attackTriggers', text: 'Whenever a creature you control attacking causes a triggered ability of that creature to trigger, put a quest counter on this enchantment. Then if it has four or more quest counters on it, you may copy that ability. You may choose new targets for the copy.', do: [
    { addCounter: { n: 1, kind: 'quest' }, to: 'self' }, { mayDo: 'Copy that ability', mark: 'yes', onlyIf: { selfCounters: { kind: 'quest', n: 4 } } }, { copyAttackTrigger: true, ifMarked: 'yes' }] }] }),
  "Berserker's Frenzy": full({ castDuring: ['upkeep', 'draw', 'main1', 'beginCombat', 'attackers'], spell: [{ do: [{ berserkersFrenzy: true }] }] }),
  'Aegar, the Freezing Flame': full({ triggers: [{ on: 'excessDamage', foes: true, if: { hurtByKinds: ['Giant', 'Wizard', 'spell'] }, text: 'Whenever a creature or planeswalker an opponent controls is dealt excess damage, if a Giant, Wizard, or spell you controlled dealt damage to it this turn, draw a card.', do: [{ draw: 1 }] }] }),
  "Zinnia, Valley's Voice": full({ static: [{ anthem: [{ forEach: 'creature.you.other.basePowerOne' }, 0], filter: 'creature.self' }, { grantOffspring: '{2}' }] }),
  'Hazel of the Rootbloom': full({ activated: [{ cost: '{T}', lifeCost: 2, text: '{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors.', do: [{ hazelMana: true }] }], triggers: [
    { on: 'yourEndStep', target: 'permanent.you.token', text: 'At the beginning of your end step, create a token that’s a copy of target token you control. If that token is a Squirrel, instead create two tokens that are copies of it.', do: [{ hazelCopies: true }] },
  ] }),
  'New Blood': full({ castCost: { tap: 'creature.you.Vampire', label: 'an untapped Vampire' }, spell: [{ target: 'creature', do: [{ gainControl: true }, { newBlood: true }] }] }),
  'Sliver Gravemother': full({ static: [{ noLegendRule: true, filter: 'permanent.you.Sliver' }, { zoneKeyword: { zone: 'graveyard', type: 'Sliver Creature', text: 'Encore {mv}' } }] }),

  // ---- Eternal Might ----
  "Hashaton, Scarab's Fist": full({ triggers: [{ on: 'youDiscardCard', if: { eventCardIs: 'Creature' }, text: 'Whenever you discard a creature card, you may pay {2}{U}. If you do, create a tapped token that’s a copy of that card, except it’s a 4/4 black Zombie.', do: [{ mayPay: '{2}{U}', mark: 'paid' }, { zombieOfCard: { tapped: true }, ifMarked: 'paid' }] }] }),
  'On Wings of Gold': full({ static: [{ anthem: [1, 1], filter: 'creature.you.Zombie or creature.you.token' }, { grant: ['flying'], filter: 'creature.you.Zombie or creature.you.token' }], triggers: [{ on: 'cardLeavesYourGraveyard', batch: true, text: 'Whenever one or more cards leave your graveyard, create a 1/1 white Zombie creature token.', do: [{ createToken: ZOMBIE1 }] }] }),
  'Priest of the Crossing': full({ triggers: [{ on: 'eachEndStep', text: 'At the beginning of each end step, put X +1/+1 counters on each creature you control, where X is the number of creatures that died under your control this turn.', do: [{ addCounter: { n: { forEach: 'loaded:yoursDied' }, kind: '+1/+1' }, to: 'all:creature.you' }] }] }),
  'Wizened Mentor': full({ triggers: [{ on: 'opponentActivatesAny', oncePerTurn: true, text: 'Whenever an opponent activates an ability of a permanent that isn’t a mana ability, you create a 1/1 white Zombie creature token. This ability triggers only once each turn.', do: [{ createToken: ZOMBIE1 }] }] }),
  'Prophet of the Scarab': full({ triggers: [{ on: 'etb', text: 'When this creature enters, draw cards equal to the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater.', do: [{ draw: { forEach: 'loaded:zombies' } }] }] }),
  'Rhet-Tomb Mystic': full({ static: [{ zoneKeyword: { zone: 'hand', type: 'Creature', text: 'Cycling {1}{U}' } }] }),
  'Lost Monarch of Ifnir': full({ static: [{ grant: ['afflict 3'], filter: 'creature.you.other.Zombie' }], triggers: [{ on: 'yourPostcombatMain', if: { playerHitBy: 'Zombie' }, text: 'At the beginning of your second main phase, if a player was dealt combat damage by a Zombie this turn, mill three cards, then you may return a creature card from your graveyard to your hand.', do: [{ mill: 3 }, { mayDo: 'Return a creature card from your graveyard to your hand', mark: 'yes' }, { fromGraveyard: { cards: { type: 'Creature' }, to: 'hand', n: 1 }, ifMarked: 'yes' }] }] }),
  'Commence the Endgame': full({ uncounterable: true, spell: [{ do: [{ draw: 2 }, { amass: { type: 'Zombie', n: { forEach: 'hand' } } }] }] }),
  'God-Eternal Oketra': plus({ triggers: THIRD('God-Eternal Oketra') }),
  'God-Eternal Bontu': full({ triggers: [{ on: 'etb', text: 'When God-Eternal Bontu enters, sacrifice any number of other permanents, then draw that many cards.', do: [{ sacrificeAnyDraw: 'permanent.you.other' }] }, ...THIRD('God-Eternal Bontu')] }),
  'God-Eternal Rhonas': plus({ triggers: THIRD('God-Eternal Rhonas') }),
  'Vizier of Many Faces': full({ clone: { filter: 'creature' } }),
  'Rot Hulk': full({ triggers: [{ on: 'etb', target: 'card.yourGraveyard.Zombie', upTo: { forEach: 'opponents' }, text: 'When this creature enters, return up to X target Zombie cards from your graveyard to the battlefield, where X is the number of opponents you have.', do: [{ reanimate: true }] }] }),
  "God-Pharaoh's Gift": full({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, you may exile a creature card from your graveyard. If you do, create a token that’s a copy of that card, except it’s a 4/4 black Zombie. It gains haste until end of turn.', do: [{ pharaohsGift: true }] }] }),
  'Unholy Grotto': full({ activated: [{ cost: '{B}, {T}', target: 'card.yourGraveyard.Zombie', text: '{B}, {T}: Put target Zombie card from your graveyard on top of your library.', do: [{ tuck: 'top', to: 'target' }] }] }),
  'Gate to the Afterlife': full({ triggers: [{ on: 'dies', who: 'creature.you.nontoken', text: 'Whenever a nontoken creature you control dies, you gain 1 life. Then you may draw a card. If you do, discard a card.', do: [{ gainLife: 1 }, { mayDo: 'Draw a card, then discard a card', mark: 'yes' }, { draw: 1, ifMarked: 'yes' }, { discard: 1, ifMarked: 'yes' }] }], activated: [
    { cost: '{2}, {T}, sacrifice', activeIf: { yardCreatures: 6 }, activeIfText: 'only with six or more creature cards in your graveyard', text: '{2}, {T}, Sacrifice this artifact: Search your graveyard, hand, and/or library for a card named God-Pharaoh’s Gift and put it onto the battlefield. If you search your library this way, shuffle. Activate only if there are six or more creature cards in your graveyard.', do: [{ fetchAnywhere: "God-Pharaoh's Gift" }] },
  ] }),

  // ---- Living Energy ----
  'Saheeli, Radiant Creator': plus({ triggers: [{ on: 'yourCombat', text: 'At the beginning of combat on your turn, you may pay {E}{E}{E}. When you do, create a token that’s a copy of target permanent you control, except it’s a 5/5 artifact creature in addition to its other types and has haste. Sacrifice it at the beginning of the next end step.', do: [
    { mayPay: '{E}{E}{E}', mark: 'paid' }, { reflex: { target: 'permanent.you', text: 'Create a token that’s a copy of target permanent you control, except it’s a 5/5 artifact creature in addition to its other types and has haste. Sacrifice it at the beginning of the next end step.', do: [{ artifactCreatureCopy: [5, 5] }] }, ifMarked: 'paid' }] }] }),
  'Pia Nalaar, Chief Mechanic': plus({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, you may pay one or more {E}. If you do, create an X/X colorless Vehicle artifact token named Nalaar Aetherjet with flying and crew 2, where X is the amount of {E} paid this way.', do: [
    { payAnyEnergy: true, mark: 'paid' }, { createToken: { ...token('Nalaar Aetherjet', [{ forEach: 'paidX' }, { forEach: 'paidX' }], [], 'Artifact — Vehicle', ['flying', 'crew'], 'Flying\nCrew 2') }, ifMarked: 'paid' }] }] }),
  'Territorial Aetherkite': full({ triggers: [{ on: 'etb', text: 'When this creature enters, you get {E}{E}. Then you may pay one or more {E}. When you do, this creature deals that much damage to each other creature.', do: [{ getEnergy: 2 }, { payAnyEnergy: true, mark: 'paid' }, { damageAll: { forEach: 'paidX' }, filter: 'creature.other', ifMarked: 'paid' }] }] }),
  'Nissa, Worldsoul Speaker': plus({ static: [{ energyInstead: 8 }] }),
  'Rampaging Aetherhood': full({ triggers: [{ on: 'yourUpkeep', text: 'At the beginning of your upkeep, you get an amount of {E} equal to this creature’s power. Then you may pay one or more {E}. If you do, put that many +1/+1 counters on this creature.', do: [{ getEnergy: { forEach: 'selfPower' } }, { payAnyEnergy: true, mark: 'paid' }, { addCounter: { n: { forEach: 'paidX' }, kind: '+1/+1' }, to: 'self', ifMarked: 'paid' }] }] }),
  'Aetherflux Conduit': full({ triggers: [{ on: 'youCastSpell', spell: 'spell', text: 'Whenever you cast a spell, you get an amount of {E} equal to the amount of mana spent to cast that spell.', do: [{ getEnergy: { forEach: 'eventManaSpent' } }] }], activated: [
    { cost: '{T}', energyCost: 50, text: '{T}, Pay fifty {E}: Draw seven cards. You may cast any number of spells from your hand without paying their mana costs.', do: [{ draw: 7 }, { castFromHandFree: { count: 99 } }] }] }),
  'Aetheric Amplifier': full({ activated: [
    { cost: '{4}, {T}', speed: 'sorcery', target: 'permanent', text: '{4}, {T}: Double the number of each kind of counter on target permanent. Activate only as a sorcery.', do: [{ doubleCounters: true }] },
    { cost: '{4}, {T}', speed: 'sorcery', text: '{4}, {T}: Double the number of each kind of counter you have. Activate only as a sorcery.', do: [{ doubleYourCounters: true }] },
  ] }),
  'Aethertide Whale': plus({ triggers: [{ on: 'etb', text: 'When this creature enters, you get six {E}.', do: [{ getEnergy: 6 }] }] }),
  'Confiscation Coup': full({ spell: [{ target: 'artifact|creature', do: [{ getEnergy: 4 }, { confiscate: true }] }] }),
  'One with the Machine': full({ spell: [{ do: [{ draw: { forEach: 'greatestMv:artifact.you' } }] }] }),
  'Lightning Runner': full({ triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, you get {E}{E}, then you may pay eight {E}. If you pay, untap all creatures you control, and after this phase, there is an additional combat phase.', do: [{ getEnergy: 2 }, { mayPay: '{E}{E}{E}{E}{E}{E}{E}{E}', mark: 'paid' }, { untapAll: 'creature.you', ifMarked: 'paid' }, { extraCombat: 1, ifMarked: 'paid' }] }] }),
  'Aetherwind Basker': plus({ triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Whenever this creature enters or attacks, you get {E} for each creature you control.', do: [{ getEnergy: { forEach: 'creature.you' } }] })) }),
  'Aetherworks Marvel': full({ triggers: [{ on: 'yourPermanentToGraveyard', text: 'Whenever a permanent you control is put into a graveyard, you get {E}.', do: [{ getEnergy: 1 }] }], activated: [
    { cost: '{T}', energyCost: 6, text: '{T}, Pay six {E}: Look at the top six cards of your library. You may cast a spell from among them without paying its mana cost. Put the rest on the bottom of your library in a random order.', do: [{ digCastFree: { n: 6 } }] }] }),
  'Bespoke Battlewagon': plus({ activated: [{ cost: '', energyCost: 4, text: 'Pay {E}{E}{E}{E}: This Vehicle becomes an artifact creature until end of turn.', do: [{ becomeArtifactCreature: true, to: 'self' }] }] }),
  'Era of Innovation': full({ triggers: [{ on: 'etb', who: 'artifact.you or permanent.you.Artificer', text: 'Whenever an artifact or Artificer you control enters, you may pay {1}. If you do, you get {E}{E}.', do: [{ mayPay: '{1}', mark: 'paid' }, { getEnergy: 2, ifMarked: 'paid' }] }], activated: [{ cost: 'sacrifice', energyCost: 6, text: 'Pay six {E}, Sacrifice this enchantment: Draw three cards.', do: [{ draw: 3 }] }] }),
  'Peema Aether-Seer': full({ triggers: [{ on: 'etb', text: 'When this creature enters, you get an amount of {E} equal to the greatest power among creatures you control.', do: [{ getEnergy: { forEach: 'greatestPower:creature.you' } }] }], activated: [{ cost: '', energyCost: 3, target: 'creature', text: 'Pay {E}{E}{E}: Target creature blocks this turn if able.', do: [{ blocksIfAble: true }] }] }),
  'Rogue Refiner': full({ triggers: [{ on: 'etb', text: 'When this creature enters, draw a card and you get {E}{E}.', do: [{ draw: 1 }, { getEnergy: 2 }] }] }),

  // ---- Death Toll ----
  'Polluted Cistern // Dim Oubliette': full({ activated: [door(0, 'Polluted Cistern', '{1}{B}'), door(1, 'Dim Oubliette', '{4}{B}')], triggers: [
    { on: 'cardToYourGraveyard', fromZone: 'library', batch: true, if: { ability: { doorOpen: 0 } }, text: 'Whenever one or more cards are put into your graveyard from your library, each opponent loses 1 life for each card type among those cards.', do: [{ cisternDrain: true }] },
    { on: 'doorOpens', door: 1, text: 'When you unlock this door, mill three cards, then return a creature card from your graveyard to the battlefield.', do: [{ mill: 3 }, { fromGraveyard: { cards: { type: 'Creature' }, to: 'battlefield', n: 1 } }] },
  ] }),
  ...LOADED2_SCRIPTS,
  ...LOADED3_SCRIPTS, ...LOADED4_SCRIPTS, ...LOADED5_SCRIPTS, ...LOADED6_SCRIPTS, ...LOADED7_SCRIPTS, ...LOADED8_SCRIPTS, ...LOADED9_SCRIPTS, ...LOADED10_SCRIPTS, ...LOADED11_SCRIPTS,
};
