// Cards the drafter can't read, written by hand for the Avatar, Lyra Angels and Xenagos decks (23 Dec 2026). Their effects are in
// game/effects-bend.js; everything else about these decks is read from the cards' own words (drafter-bend.js).
const n = (forEach, times = 1) => ({ forEach, times });

export const AVATAR_SCRIPTS = {
  // ---- Earth Kingdom ----
  'Elemental Teachings': { status: 'full', spell: [{ text: 'Search your library for up to four land cards with different names and reveal them. An opponent chooses two of those cards to go to your graveyard; the rest enter tapped.', do: [{ splitLands: true }] }] },
  'Bumi, King of Three Trials': { status: 'full', triggers: [{ on: 'etb', chooseUpTo: n('card.yourGraveyard.Lesson'), text: 'When Bumi enters, choose up to X, where X is the number of Lesson cards in your graveyard', modes: [
    { text: 'Put three +1/+1 counters on Bumi.', do: [{ addCounter: 3, to: 'self' }] },
    { target: 'player', text: 'Target player scries 3.', do: [{ scry: 3, to: 'target' }] },
    { target: 'land.you', text: 'Earthbend 3.', do: [{ earthbend: 3 }] }] }] },
  'Bumi Bash': { status: 'full', modes: [
    { target: 'creature', text: 'Bumi Bash deals damage equal to the number of lands you control to target creature', do: [{ damage: n('land.you') }] },
    { target: 'land.creature or land.nonbasic', text: 'Destroy target land creature or nonbasic land', do: [{ destroy: true }] }] },
  // ---- Fire Nation ----
  'Azula, Ruthless Firebender': { status: 'full', triggers: [{ on: 'attacks', text: 'Whenever Azula attacks, you may discard a card. Then you get an experience counter for each player who discarded a card this turn.', do: [{ discard: 1, mark: 'paid' }, { playerCounters: { kind: 'experience', n: n('ability:discardersThisTurn') } }] }],
    activated: [{ cost: '{2}{B}', text: '{2}{B}: Until end of turn, Azula gets +1/+1 for each experience counter you have and gains menace.', do: [{ pump: [n('ability:experience'), n('ability:experience')], to: 'self' }, { grantKeyword: 'menace', to: 'self' }] }] },
  'Boiling Rock Rioter': { status: 'full', activated: [{ cost: '', tapCost: { filter: 'permanent.you.Ally.untapped', n: 1 }, target: 'card', text: 'Tap an untapped Ally you control: Exile target card from a graveyard.', do: [{ exileWithSelf: true }] }],
    triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, you may cast an Ally spell from among cards you own exiled with this creature.', do: [{ castExiledWith: { type: 'Ally' } }] }] },
  'Fire Nation Salvagers': { status: 'full', triggers: [
    { on: 'etb', target: 'creature.you or permanent.you.Vehicle', text: 'When this creature enters, put a +1/+1 counter on target creature or Vehicle you control.', do: [{ addCounter: 1 }] },
    { on: 'yoursHitPlayer', filter: 'creature.you.withCounter', target: 'card.eventPlayerYard.Creature or card.eventPlayerYard.Vehicle', text: 'Whenever one or more creatures you control with counters on them deal combat damage to a player, put target creature or Vehicle card from that player’s graveyard onto the battlefield under your control.', do: [{ reanimate: true }] }] },
  'Lo and Li, Twin Tutors': { status: 'full', static: [{ grant: ['lifelink'], filter: 'creature.you.Noble' }, { spellLifelink: 'Lesson' }],
    triggers: [{ on: 'etb', text: 'When Lo and Li enter, search your library for a Lesson or Noble card, reveal it, put it into your hand, then shuffle.', do: [{ search: { type: '', anyOf: ['Lesson', 'Noble'], to: 'hand' } }] }] },
  'Zuko, Conflicted': { status: 'full', triggers: [{ on: 'yourPrecombatMain', modesOnce: true, text: 'At the beginning of your first main phase, choose one that hasn’t been chosen and you lose 2 life', modes: [
    { text: 'Draw a card.', do: [{ draw: 1 }, { loseLife: 2, to: 'you' }] },
    { text: 'Put a +1/+1 counter on Zuko.', do: [{ addCounter: 1, to: 'self' }, { loseLife: 2, to: 'you' }] },
    { text: 'Add {R}.', do: [{ addMana: '{R}' }, { loseLife: 2, to: 'you' }] },
    { text: 'Exile Zuko, then return him to the battlefield under an opponent’s control.', do: [{ loseLife: 2, to: 'you' }, { returnUnderOpponent: true }] }] }] },
  'Fire Lord Ozai': { status: 'full', triggers: [{ on: 'attacks', text: 'Whenever Fire Lord Ozai attacks, you may sacrifice another creature. If you do, add an amount of {R} equal to the sacrificed creature’s power. Until end of combat, you don’t lose this mana as steps end.', do: [{ sacrificeEach: { filter: 'creature.other', n: 1, label: 'creature' }, to: 'you', mark: 'paid' }, { combatManaSacrificed: true, ifMarked: 'paid' }] }],
    activated: [{ cost: '{6}', text: '{6}: Exile the top card of each opponent’s library. Until end of turn, you may play one of those cards without paying its mana cost.', do: [{ exileTopsPlayOne: true }] }] },
  'Combustion Man': { status: 'full', triggers: [{ on: 'attacks', target: 'permanent', text: 'Whenever Combustion Man attacks, destroy target permanent unless its controller has Combustion Man deal damage to them equal to his power.', do: [{ destroyUnlessHurt: true }] }] },
  "Zuko's Conviction": { status: 'full', spell: [{ target: 'card.yourGraveyard.Creature', text: 'Return target creature card from your graveyard to your hand, or onto the battlefield tapped if this spell was kicked.', do: [{ reanimate: { tapped: true }, onlyIf: { kicked: true } }, { toHand: true, onlyIf: { notKicked: true } }] }] },
  'The Rise of Sozin': { status: 'full', saga: { last: 3 }, entersWith: { lore: 1 }, triggers: [
    { on: 'chapter', chapter: 1, text: 'I — Destroy all creatures.', do: [{ destroyAll: 'Creature' }] },
    { on: 'chapter', chapter: 2, target: 'opponent', text: 'II — Choose a card name. Search target opponent’s graveyard, hand, and library for up to four cards with that name and exile them. Then that player shuffles.', do: [{ exileNamed: 4 }] },
    { on: 'chapter', chapter: 3, text: 'III — Exile this Saga, then return it to the battlefield transformed under your control.', do: [{ exileReturnTransformed: 'you' }] }] },
  'Fire Lord Sozin': { status: 'full', triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Fire Lord Sozin deals combat damage to a player, you may pay {X}. When you do, put any number of target creature cards with total mana value X or less from that player’s graveyard onto the battlefield under your control.', do: [{ mayPay: { xUpTo: 30 }, mark: 'paid' }, { raiseWithin: true, ifMarked: 'paid' }] }] },
  // ---- Water Tribe ----
  'Princess Yue': { status: 'full', triggers: [{ on: 'dies', if: { ability: { selfCreatureDied: true } }, text: 'When Princess Yue dies, if she was a nonland creature, return this card to the battlefield tapped under your control. She’s a land named Moon.', do: [{ returnAsMoon: true }] }],
    activated: [{ cost: '{T}', text: '{T}: Scry 2.', do: [{ scry: 2 }] }] },
  'Spirit Water Revival': { status: 'full', spell: [{ text: 'Draw two cards. If this spell’s additional cost was paid, instead shuffle your graveyard into your library, draw seven cards, and you have no maximum hand size for the rest of the game.', do: [
    { draw: 2, onlyIf: { notKicked: true } }, { shuffleGraveyardIn: true, to: 'you', onlyIf: { kicked: true } }, { draw: 7, onlyIf: { kicked: true } }, { handForever: true, onlyIf: { kicked: true } }, { exileSpell: true }] }] },
  "Aang's Iceberg": { status: 'full', triggers: [{ on: 'etb', target: 'permanent.nonland.other', upTo: 1, text: 'When this enchantment enters, exile up to one other target nonland permanent until this enchantment leaves the battlefield.', do: [{ exile: 'untilSourceLeaves' }] }],
    activated: [{ cost: '{3}', waterbend: true, text: 'Waterbend {3}: Sacrifice this enchantment. If you do, scry 2.', do: [{ sacrifice: true }, { scry: 2 }] }] },
  // ---- Lyra Angels ----
  'Esper Sentinel': { status: 'full', triggers: [{ on: 'opponentFirstNoncreature', text: 'Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is this creature’s power.', do: [{ drawUnlessPaid: n('selfPower') }] }] },
  "Akroma's Will": { status: 'full', commanderBoth: true, modes: [
    { text: 'Creatures you control gain flying, vigilance, and double strike until end of turn.', do: ['flying', 'vigilance', 'double strike'].map((k) => ({ grantKeyword: k, to: 'all:creature.you' })) },
    { text: 'Creatures you control gain lifelink, indestructible, and protection from each color until end of turn.', do: ['lifelink', 'indestructible', 'protection from all colors'].map((k) => ({ grantKeyword: k, to: 'all:creature.you' })) }] },
  "Teferi's Protection": { status: 'full', spell: [{ text: 'Until your next turn, your life total can’t change and you gain protection from everything. All permanents you control phase out.', do: [{ timeOut: true }, { exileSpell: true }] }] },
  // ---- Xenagos Stompy ----
  'Ilharg, the Raze-Boar': { status: 'full', triggers: [
    { on: 'attacks', text: 'Whenever Ilharg attacks, you may put a creature card from your hand onto the battlefield tapped and attacking. Return that creature to your hand at the beginning of the next end step.', do: [{ chargeFromHand: true }] },
    { on: 'leaves', may: true, text: 'When Ilharg dies or is put into exile from the battlefield, you may put it into its owner’s library third from the top.', do: [{ selfToLibrary: 3 }] }] },
  'Siege Behemoth': { status: 'full', static: [{ assignUnblocked: true, filter: 'creature.you', if: { ability: { selfIs: 'attacking' } } }] },
};
