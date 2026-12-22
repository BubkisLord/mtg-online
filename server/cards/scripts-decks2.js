// Cards that finish the ready-made decks (22 Dec 2026), written in full where their text is one of a kind.
// Effects: game/effects-decks2.js. Tests: test/deck-cards.test.js.

const ZOMBIE = { name: 'Zombie', pt: [2, 2], colors: ['B'], types: 'Token Creature — Zombie', keywords: [], text: '' };
const equipment = (name, text, { colors = [], legendary = false, script }) => ({ name, pt: null, colors, types: `Token ${legendary ? 'Legendary ' : ''}Artifact — Equipment`, keywords: ['Equip'], text, script });
const AXE = equipment('Axe', 'Equipped creature gets +1/+0.\nEquip {2}', { script: { static: [{ anthem: [1, 0], filter: 'creature.equipped' }] } });
const FROST_TONGUE = equipment('Icingdeath, Frost Tongue', 'Equipped creature gets +2/+0.\nWhenever equipped creature attacks, tap target creature defending player controls.\nEquip {2}', { colors: ['W'], legendary: true,
  script: { static: [{ anthem: [2, 0], filter: 'creature.equipped' }], triggers: [{ on: 'attacks', who: 'equipped', target: 'creature.notYou.defending', text: 'Whenever equipped creature attacks, tap target creature defending player controls.', do: [{ tap: true }] }] } });

export const DECK2_SCRIPTS = {
  // ---- Anafenza's Abzan Vanguard ----
  'Anafenza, the Foremost': { status: 'full', static: [{ oppCreatureCardsExiled: true }],
    triggers: [{ on: 'attacks', target: 'creature.you.tapped.other', text: 'Whenever Anafenza attacks, put a +1/+1 counter on another target tapped creature you control.', do: [{ addCounter: 1 }] }] },
  // ---- Lathril's Elfball ----
  'Coat of Arms': { status: 'full', static: [{ anthem: [{ forEach: 'sharesTypeWithIt', times: 1 }, { forEach: 'sharesTypeWithIt', times: 1 }], filter: 'creature' }] },
  // ---- The Hobbit ----
  // the creature to sacrifice is chosen as it resolves, the one to hit as it triggers
  'Bolg of the North': { status: 'full', triggers: [{ on: 'etb', target: 'creature.other', upTo: 1, text: 'When Bolg enters, you may sacrifice another creature. When you do, Bolg deals damage equal to that creature’s power to another target creature. If excess damage was dealt this way, amass Goblins X, where X is that excess damage.',
    do: [{ sacrificeEach: { filter: 'creature.you.other', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { hitThenAmass: { type: 'Goblin' }, ifMarked: 'paid' }] }] },
  'Dáin Ironfoot': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.you', upTo: 1, text: 'When Dáin enters, create a colorless Equipment artifact token named Axe with “Equipped creature gets +1/+0” and equip {2}. When you do, attach it to target creature you control.', do: [{ createToken: AXE }, { attachCreated: true }] },
    { on: 'attacks', text: 'Whenever Dáin attacks, each equipped attacking creature gains double strike until end of turn.', do: [{ grantKeyword: 'double strike', to: 'all:creature.attacking.isEquipped' }] }] },
  // which Equipment is chosen as it resolves
  'Thorin, Mountain-king': { status: 'full', triggers: [{ on: 'etb', target: 'creature.you', target2: 'creature', upTo2: true, text: 'When Thorin enters, attach any number of target Equipment you control to target creature you control. When one or more Equipment become attached to that creature this way, that creature deals damage equal to its power to up to one target creature.',
    do: [{ armWithAny: true, to: 'target1', mark: 'armed' }, { bite: 'target1', to: 'target2', ifMarked: 'armed' }] }] },
  // ---- Armed and Dangerous ----
  'Halvar, God of Battle': { status: 'full', static: [{ grant: 'double strike', filter: 'creature.you.isEquipped or creature.you.isEnchanted' }],
    triggers: [{ on: 'eachCombat', may: true, target: 'Aura|Equipment.onYourCreature', target2: 'creature.you', text: 'At the beginning of each combat, you may attach target Aura or Equipment attached to a creature you control to target creature you control.', do: [{ attachTargets: true }] }] },
  'Sword of the Realms': { status: 'full', static: [{ anthem: [2, 0], filter: 'creature.equipped' }, { grant: 'vigilance', filter: 'creature.equipped' }],
    triggers: [{ on: 'dies', who: 'equipped', text: 'Whenever equipped creature dies, return it to its owner’s hand.', do: [{ returnDied: 'hand' }] }] },
  'Arni Brokenbrow': { status: 'full', activated: [{ cost: '{1}', if: { ability: { selfIs: 'attackedThisTurn' } }, oncePerTurn: true, text: 'Boast — {1}: Arni’s base power becomes 1 plus the greatest power among other creatures you control until end of turn.', do: [{ basePowerOverOthers: 1 }] }] },
  // ---- Control Center ----
  'Dragon Turtle': { status: 'full', triggers: [{ on: 'etb', target: 'creature.notYou', upTo: 1, text: 'Drag Below — When this creature enters, tap it and up to one target creature an opponent controls. They don’t untap during their controllers’ next untap steps.',
    do: [{ tap: true, to: 'self' }, { skipNextUntap: true, to: 'self' }, { tap: true, to: 'target' }, { skipNextUntap: true, to: 'target' }] }] },
  'Gelatinous Cube': { status: 'full', triggers: [{ on: 'etb', target: 'creature.notYou.nonOoze', text: 'Engulf — When this creature enters, exile target non-Ooze creature an opponent controls until this creature leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }],
    activated: [{ cost: '{X}{B}', text: 'Dissolve — {X}{B}: Put target creature card with mana value X exiled with this creature into its owner’s graveyard.', do: [{ dissolve: { forEach: 'X', times: 1 } }] }] },
  'Iymrith, Desert Doom': { status: 'full', static: [{ grant: 'ward {4}', filter: 'creature.self.untapped' }],
    triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Iymrith deals combat damage to a player, draw a card. Then if you have fewer than three cards in hand, draw cards equal to the difference.', do: [{ draw: 1 }, { draw: { forEach: 'handShortOf:3', times: 1 } }] }] },
  // the targets in the order picked: -3, then -2, then -1 (creatures of opponents only, which is all anyone wants)
  'Blue Dragon': { status: 'full', triggers: [{ on: 'etb', target: 'creature.notYou', upTo: 3, text: 'Lightning Breath — When this creature enters, until your next turn, target creature an opponent controls gets -3/-0, up to one other target creature gets -2/-0, and up to one other target creature gets -1/-0. (In the order you pick them.)', do: [{ shrinkInOrder: [3, 2, 1] }] }] },
  'Baleful Mastery': { status: 'full', payInstead: '{1}{B}', spell: [{ target: 'creature|planeswalker', text: 'If the {1}{B} cost was paid, an opponent draws a card. Exile target creature or planeswalker.', do: [{ anOpponentDraws: 1, onlyIf: { ability: { altPaid: true } } }, { exile: true, to: 'target' }] }] },
  // ---- Dungeon Delving ----
  'Acererak the Archlich': { status: 'full', triggers: [
    { on: 'etb', if: { notCompletedDungeon: 'Tomb of Annihilation' }, text: 'When Acererak enters, if you haven’t completed Tomb of Annihilation, return Acererak to its owner’s hand and venture into the dungeon.', do: [{ toHand: true, to: 'self' }, { venture: true }] },
    { on: 'attacks', text: 'Whenever Acererak attacks, for each opponent, you create a 2/2 black Zombie creature token unless that player sacrifices a creature of their choice.', do: [{ tokenUnlessSacrifice: { filter: 'creature', label: 'creature', token: ZOMBIE } }] }] },
  // ---- Growing Hunger ----
  'Ochre Jelly': { status: 'full', entersWith: { '+1/+1': 'X' }, triggers: [{ on: 'dies', if: { ability: { hadPlusAtLeast: 2 } }, text: 'Split — When this creature dies, if it had two or more +1/+1 counters on it, create a token that’s a copy of it at the beginning of the next end step. The token enters with half that many +1/+1 counters on it, rounded down.', do: [{ splitLater: true }] }] },
  'Drana, the Last Bloodchief': { status: 'full', triggers: [{ on: 'attacks', text: 'Whenever Drana attacks, defending player chooses a nonlegendary creature card in your graveyard. You return that card to the battlefield with an additional +1/+1 counter on it. The creature is a Vampire in addition to its other types.', do: [{ defenderPicksReturn: { counters: 1, addType: 'Vampire' } }] }] },
  'Exponential Growth': { status: 'full', spell: [{ target: 'creature', text: 'Until end of turn, double target creature’s power X times.', do: [{ doublePT: { times: { forEach: 'X', times: 1 } }, to: 'target' }] }] },
  // ---- Lifeline ----
  'Icingdeath, Frost Tyrant': { status: 'full', triggers: [{ on: 'dies', text: 'When Icingdeath, Frost Tyrant dies, create Icingdeath, Frost Tongue, a legendary white Equipment artifact token with “Equipped creature gets +2/+0,” “Whenever equipped creature attacks, tap target creature defending player controls,” and equip {2}.', do: [{ createToken: FROST_TONGUE }] }] },
  "Drizzt Do'Urden": { status: 'full', triggers: [
    { on: 'etb', text: 'When Drizzt enters, create Guenhwyvar, a legendary 4/1 green Cat creature token with trample.', do: [{ createToken: { name: 'Guenhwyvar', pt: [4, 1], colors: ['G'], types: 'Token Legendary Creature — Cat', keywords: ['trample'], text: 'Trample' } }] },
    { on: 'dies', who: 'creature', if: { ability: { eventPowerOver: true } }, text: 'Whenever a creature dies, if it had power greater than Drizzt’s power, put a number of +1/+1 counters on Drizzt equal to the difference.', do: [{ addCounter: { forEach: 'eventPowerDiff', times: 1 }, to: 'self' }] }] },
  // ---- Rough and Tumble ----
  'Asmodeus the Archfiend': { status: 'full', static: [{ drawsExiled: true }], activated: [
    { cost: '{B}{B}{B}', text: '{B}{B}{B}: Draw seven cards.', do: [{ draw: 7 }] },
    { cost: '{B}', text: '{B}: Return all cards exiled with Asmodeus to their owner’s hand and you lose that much life.', do: [{ takeBackExiled: true }] }] },
  'Cleaving Reaper': { status: 'full', activated: [{ cost: '', lifeCost: 3, from: 'graveyard', if: { ability: { typeEntered: ['Angel', 'Berserker'] } }, text: 'Pay 3 life: Return this card from your graveyard to your hand. Activate only if you had an Angel or Berserker enter the battlefield under your control this turn.', do: [{ selfFromGraveyard: 'hand' }] }] },
  // ---- Savage Lands ----
  // which cards is chosen as it resolves
  Froghemoth: { status: 'full', triggers: [{ on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, exile up to that many target cards from their graveyard. Put a +1/+1 counter on this creature for each creature card exiled this way. You gain 1 life for each noncreature card exiled this way.', do: [{ eatGraveyard: { forEach: 'eventN', times: 1 } }] }] },
  'Inferno of the Star Mounts': { status: 'full', uncounterable: true, activated: [{ cost: '{R}', text: '{R}: Inferno of the Star Mounts gets +1/+0 until end of turn. When its power becomes 20 this way, it deals 20 damage to any target.', do: [{ pump: [1, 0], to: 'self' }, { blastAt: 20 }] }] },
  // ---- Sky Patrol, Sneak Attack ----
  'Elite Spellbinder': { status: 'full', triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, look at target opponent’s hand. You may exile a nonland card from it. For as long as that card remains exiled, its owner may play it. A spell cast this way costs {2} more to cast.', do: [{ taxFromHand: 2 }] }] },
  'Calamity Bearer': { status: 'full', static: [{ doubleDamageFrom: 'permanent.Giant' }] },
  // ---- Treasure Hunt ----
  'Goldspan Dragon': { status: 'full', static: [{ treasureTwo: true }], triggers: ['attacks', 'becomesTargetOfSpell'].map((on) => ({ on, text: 'Whenever this creature attacks or becomes the target of a spell, create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] })) },
  // the cards to return are chosen as it resolves
  'Orcus, Prince of Undeath': { status: 'full', triggers: [{ on: 'etb', text: 'When Orcus enters, choose one', modes: [
    { text: 'Each other creature gets -X/-X until end of turn. You lose X life.', do: [{ pump: [{ forEach: 'X', times: -1 }, { forEach: 'X', times: -1 }], to: 'all:creature.other' }, { loseLife: { forEach: 'X', times: 1 }, to: 'you' }] },
    { text: 'Return up to X target creature cards with total mana value X or less from your graveyard to the battlefield. They gain haste until end of turn.', do: [{ returnWithinMv: { forEach: 'X', times: 1 } }] }] }] },
  // The Dragon is the one with the most power, from your hand (revealed) or the battlefield, read as it resolves
  "Dragon's Fire": { status: 'full', spell: [{ target: 'creature|planeswalker', text: 'Dragon’s Fire deals 3 damage to target creature or planeswalker, or damage equal to the power of a Dragon you control or reveal from your hand.', do: [{ dragonFire: 3 }] }] },
  // ---- Goblins, Mono-Green Stompy ----
  'Ib Halfheart, Goblin Tactician': { status: 'full', triggers: [{ on: 'becomesBlocked', who: 'creature.you.Goblin.other', text: 'Whenever another Goblin you control becomes blocked, sacrifice it. If you do, it deals 4 damage to each creature blocking it.', do: [{ blowUpBlocked: 4 }] }],
    activated: [{ cost: '', sacrificeCost: 'permanent.you.Mountain', sacrificeN: 2, text: 'Sacrifice two Mountains: Create two 1/1 red Goblin creature tokens.', do: [{ createToken: { name: 'Goblin', n: 2, pt: [1, 1], colors: ['R'], types: 'Token Creature — Goblin', keywords: [], text: '' } }] }] },
  'Yorvo, Lord of Garenbrig': { status: 'full', entersWith: { '+1/+1': 4 }, triggers: [{ on: 'etb', who: 'creature.you.green.other', text: 'Whenever another green creature you control enters, put a +1/+1 counter on Yorvo. Then if that creature’s power is greater than Yorvo’s power, put another +1/+1 counter on Yorvo.', do: [{ addCounter: 1, to: 'self' }, { addCounter: 1, to: 'self', onlyIf: { ability: { eventPowerOver: true } } }] }] },
  'Turntimber Symbiosis': { status: 'full', spell: [{ text: 'Look at the top seven cards of your library. You may put a creature card from among them onto the battlefield. If that card has mana value 3 or less, it enters with three additional +1/+1 counters on it. Put the rest on the bottom of your library in a random order.', do: [{ digCreature: { n: 7, small: 3, counters: 3 } }] }] },
  // ---- Rakdos Vampires ----
  'Henrika Domnathi': { status: 'full', triggers: [{ on: 'yourCombat', modesOnce: true, text: 'At the beginning of combat on your turn, choose one that hasn’t been chosen', modes: [
    { text: 'Each player sacrifices a creature of their choice.', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'eachPlayer' }] },
    { text: 'You draw a card and you lose 1 life.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] },
    { text: 'Transform Henrika.', do: [{ transformSelf: true }] }] }] },
  'Henrika, Infernal Seer': { status: 'full', activated: [{ cost: '{1}{B}{B}', text: '{1}{B}{B}: Each creature you control with flying, deathtouch, and/or lifelink gets +1/+0 until end of turn.', do: [{ pump: [1, 0], to: 'all:creature.you.flying or creature.you.deathtouch or creature.you.lifelink' }] }] },
  'Oni-Cult Anvil': { status: 'full', triggers: [{ on: 'leaves', who: 'artifact.you', orSelf: true, batch: true, oncePerTurn: true, if: { yourTurn: true }, text: 'Whenever one or more artifacts you control leave the battlefield during your turn, create a 1/1 colorless Construct artifact creature token. (Once each turn.)', do: [{ createToken: { name: 'Construct', pt: [1, 1], colors: [], types: 'Token Artifact Creature — Construct', keywords: [], text: '' } }] }],
    activated: [{ cost: '{T}', sacrificeCost: 'artifact.you', text: '{T}, Sacrifice an artifact: This artifact deals 1 damage to each opponent. You gain 1 life.', do: [{ damage: 1, to: 'eachOpponent' }, { gainLife: 1 }] }] },
  // ---- Dimir Control ----
  'Torrential Gearhulk': { status: 'full', triggers: [{ on: 'etb', target: 'card.yourGraveyard.Instant', may: true, text: 'When this creature enters, you may cast target instant card from your graveyard without paying its mana cost. If that spell would be put into your graveyard, exile it instead.', do: [{ castFromHandFree: { mvLe: 99, fromTarget: true, exileAfter: true } }] }] },
  'Drown in the Loch': { status: 'full', modes: [
    { target: 'spell.mvLeTheirYard', text: 'Counter target spell with mana value less than or equal to the number of cards in its controller’s graveyard', do: [{ counter: 'target' }] },
    { target: 'creature.mvLeTheirYard', text: 'Destroy target creature with mana value less than or equal to the number of cards in its controller’s graveyard', do: [{ destroy: true }] }] },
};
