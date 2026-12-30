// Cards from decks that have been played at the table and still needed playing by hand (30 Dec 2026): The Servants of Sauron, Dune, and an
// imported Spider-Man/Avengers deck. Same format as scripts.js; what's particular to one card is in game/effects-played.js.
// Tested in test/played.test.js.
const full = (s) => ({ status: 'full', ...s });
const flip = (cost, name) => ({ cost, speed: 'sorcery', text: `${cost}: Transform ${name}. Activate only as a sorcery.`, do: [{ transformSelf: true }] });
const URO = 'you gain 3 life and draw a card, then you may put a land card from your hand onto the battlefield.';
const uroDo = [{ gainLife: 3 }, { draw: 1 }, { putFromHand: { cards: { types: ['land'] } } }];
const SYMBIOTE = { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, look at that many cards from the top of your library. Put one of them into your hand and the rest into your graveyard.', do: [{ dig: { n: { forEach: 'eventN', times: 1 }, kinds: [[]], to: 'hand', rest: 'graveyard', must: true } }] };
const ILLUSION = { name: 'Illusion Villain', pt: [3, 3], colors: ['U'], types: 'Token Creature — Illusion Villain', keywords: [], text: '' };

export const PLAYED_SCRIPTS = {
  // ---------- The Servants of Sauron ----------
  'March from the Black Gate': full({ triggers: [
    { on: 'etb', text: 'When this enchantment enters, amass Orcs 1.', do: [{ amass: { type: 'Orc', n: 1 } }] },
    { on: 'attacks', who: 'creature.you.Army', text: 'Whenever an Army you control attacks, amass Orcs 1.', do: [{ amass: { type: 'Orc', n: 1 } }] },
  ] }),
  'Palantír of Orthanc': full({ triggers: [
    { on: 'yourEndStep', target: 'opponent', text: "At the beginning of your end step, put an influence counter on Palantír of Orthanc and scry 2. Then target opponent may have you draw a card. If that player doesn't, you mill X cards, where X is the number of influence counters on Palantír of Orthanc, and that player loses life equal to the total mana value of those cards.",
      do: [{ addCounter: { n: 1, kind: 'influence' }, to: 'self' }, { scry: 2 }, { palantir: true }] },
  ] }),
  Ringsight: full({ spell: [{ text: 'The Ring tempts you. Search your library for a card that shares a color with a legendary creature you control, reveal it, put it into your hand, then shuffle.', do: [{ ringTempts: true }, { searchSharedColor: true }] }] }),
  'Sauron, the Necromancer': full({ triggers: [
    { on: 'attacks', target: 'card.creature.yourGraveyard', text: "Whenever Sauron attacks, exile target creature card from your graveyard. Create a tapped and attacking token that's a copy of that card, except it's a 3/3 black Wraith with menace. At the beginning of the next end step, exile that token unless Sauron is your Ring-bearer.", do: [{ necroWraith: true }] },
  ] }),
  "Sauron's Ransom": full({ spell: [{ text: 'Choose an opponent. They look at the top four cards of your library and separate them into a face-down pile and a face-up pile. Put one pile into your hand and the other into your graveyard. The Ring tempts you.', do: [{ ransomPiles: true }, { ringTempts: true }] }] }),
  'Soothing of Sméagol': full({ spell: [{ target: 'creature.nontoken', text: "Return target nontoken creature to its owner's hand. The Ring tempts you.", do: [{ toHand: true }, { ringTempts: true }] }] }),
  'Witch-king of Angmar': full({
    triggers: [{ on: 'creaturesHitYou', text: 'Whenever one or more creatures deal combat damage to you, each opponent sacrifices a creature of their choice that dealt combat damage to you this turn. The Ring tempts you.', do: [{ sacrificeHitters: true }, { ringTempts: true }] }],
    activated: [{ cost: '', discardCost: true, text: 'Discard a card: Witch-king of Angmar gains indestructible until end of turn. Tap him.', do: [{ grantKeyword: 'indestructible', to: 'self' }, { tap: true, to: 'self' }] }],
  }),
  'Call of the Ring': full({ triggers: [
    { on: 'yourUpkeep', text: 'At the beginning of your upkeep, the Ring tempts you.', do: [{ ringTempts: true }] },
    { on: 'ringTempts', if: { ability: { bearerChosen: true } }, text: 'Whenever you choose a creature as your Ring-bearer, you may pay 2 life. If you do, draw a card.', do: [{ mayPay: '{0}', life: 2, mark: 'paid' }, { draw: 1, ifMarked: 'paid' }] },
  ] }),
  'Gollum, Patient Plotter': full({
    triggers: [{ on: 'leaves', text: 'When Gollum leaves the battlefield, the Ring tempts you.', do: [{ ringTempts: true }] }],
    activated: [{ cost: '{B}', from: 'graveyard', sacrificeCost: 'creature.you', speed: 'sorcery', text: '{B}, Sacrifice a creature: Return this card from your graveyard to your hand. Activate only as a sorcery.', do: [{ returnSource: true }] }],
  }),
  'Minas Morgul, Dark Fortress': full({ entersTapped: true, activated: [
    { cost: '{3}{B}, {T}', target: 'creature', text: "{3}{B}, {T}: Put a shadow counter on target creature. For as long as that creature has a shadow counter on it, it's a Wraith in addition to its other types.", do: [{ addCounter: { n: 1, kind: 'shadow' } }] },
  ] }),
  'Mount Doom': full({ activated: [
    { cost: '{1}{B}{R}, {T}', text: '{1}{B}{R}, {T}: Mount Doom deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] },
    { cost: '{5}{B}{R}, {T}, sacrifice', sacrificeCost: 'artifact.you.Legendary', speed: 'sorcery', text: '{5}{B}{R}, {T}, Sacrifice Mount Doom and a legendary artifact: Choose up to two creatures, then destroy the rest. Activate only as a sorcery.', do: [{ destroyAllBut: 2 }] },
  ] }),
  'One Ring to Rule Them All': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, text: "I — The Ring tempts you, then each player mills cards equal to your Ring-bearer's power.", do: [{ ringTempts: true }, { mill: { forEach: 'played:bearerPower', times: 1 }, to: 'eachPlayer' }] },
    { on: 'chapter', chapter: 2, text: 'II — Destroy all nonlegendary creatures.', do: [{ destroyAll: { filter: 'creature.nonLegendary' } }] },
    { on: 'chapter', chapter: 3, text: "III — Each opponent loses 1 life for each creature card in that player's graveyard.", do: [{ loseForYard: 'Creature' }] },
  ] }),
  // ward: read from the text (effects-game.js)
  'Sauron, the Dark Lord': full({ triggers: [
    { on: 'opponentCasts', text: 'Whenever an opponent casts a spell, amass Orcs 1.', do: [{ amass: { type: 'Orc', n: 1 } }] },
    { on: 'combatDamagePlayer', who: 'permanent.you.Army', text: 'Whenever an Army you control deals combat damage to a player, the Ring tempts you.', do: [{ ringTempts: true }] },
    { on: 'ringTempts', text: 'Whenever the Ring tempts you, you may discard your hand. If you do, draw four cards.', do: [{ mayDo: 'discard your hand to draw four cards?', mark: 'discarded' }, { discard: 'hand', ifMarked: 'discarded' }, { draw: 4, ifMarked: 'discarded' }] },
  ] }),

  // ---------- Dune ----------
  "Mishra's Bauble": full({ activated: [{ cost: '{T}, sacrifice', target: 'player', text: "{T}, Sacrifice this artifact: Look at the top card of target player's library. Draw a card at the beginning of the next turn's upkeep.", do: [{ lookAtTop: true }, { delayed: { step: 'upkeep', nextTurn: true, do: [{ draw: 1 }] } }] }] }),
  'Nissa, Resurgent Animist': full({ triggers: [
    { on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, add one mana of any color. Then if this is the second time this ability has resolved this turn, reveal cards from the top of your library until you reveal an Elf or Elemental card. Put that card into your hand and the rest on the bottom of your library in a random order.',
      do: [{ addOneColor: 1 }, { countResolves: 2, mark: 'second' }, { revealUntilToHand: ['Elf', 'Elemental'], ifMarked: 'second' }] },
  ] }),
  // the first prowess is the keyword's
  'Reverend Mother Jessica': full({ triggers: [
    { on: 'youCastNoncreature', text: 'Prowess (the second one): +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'self' }] },
    { on: 'attacks', target: 'creature.notYou.lessPower', upTo: 9, onePerController: true, text: 'Whenever Reverend Mother Jessica attacks, for each opponent, tap up to one target creature that player controls with lesser power and goad it.', do: [{ tap: true }, { goad: true }] },
  ] }),
  Scapeshift: full({ spell: [{ text: 'Sacrifice any number of lands. Search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle.', do: [{ scapeshift: true }] }] }),
  'Shai-Hulud': full({ triggers: [
    { on: 'etb', text: 'When this creature enters, destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card. Put those cards onto the battlefield tapped, then shuffle.', do: [{ sandwormFeast: true }] },
  ] }),
  'Valakut Exploration': full({ triggers: [
    { on: 'landYouControlEnters', text: 'Landfall — Whenever a land you control enters, exile the top card of your library. You may play that card for as long as it remains exiled.', do: [{ exileTopToPlay: true }] },
    { on: 'yourEndStep', if: { ability: { exiledWithAtLeast: 1 } }, text: "At the beginning of your end step, if there are cards exiled with this enchantment, put them into their owner's graveyard, then this enchantment deals that much damage to each opponent.", do: [{ valakutErupts: true }] },
  ] }),
  'Arid Archway': full({ entersTapped: true, triggers: [
    { on: 'etb', text: "When this land enters, return a land you control to its owner's hand. If another Desert was returned this way, surveil 1.", do: [{ returnLand: true, mark: 'desert' }, { surveil: 1, ifMarked: 'desert' }] },
  ] }),
  'Chani, Blade of Sietch Tabr': full({ static: [{ extraLands: 1 }], triggers: [
    { on: 'landYouControlEnters', target: 'creature', text: 'Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature. If that land is a Desert, that creature gains vigilance, hexproof, and haste until end of turn.',
      do: [{ addCounter: 1 }, ...['vigilance', 'hexproof', 'haste'].map((k) => ({ grantKeyword: k, onlyIf: { ability: { landIs: 'Desert' } } }))] },
  ] }),
  'Colossal Rattlewurm': full({ flashIf: { control: 'land.you.Desert' }, activated: [
    { cost: '{1}{G}, exile', from: 'graveyard', text: '{1}{G}, Exile this card from your graveyard: Search your library for a Desert card, put it onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Desert', to: 'battlefield', tapped: true } }] },
  ] }),
  'Dune Chanter': full({ static: [{ addSubtype: 'Desert', filter: 'land.you' }, { landCardsAreDeserts: true }, { grantMana: 'any', filter: 'land.you' }], activated: [
    { cost: '{T}', text: '{T}: Mill two cards. You gain 1 life for each land card milled this way.', do: [{ millGainLands: 2 }] },
  ] }),
  'Hedge Shredder': full({ triggers: [
    { on: 'attacks', may: true, text: 'Whenever this Vehicle attacks, you may mill two cards.', do: [{ mill: 2 }] },
    { on: 'cardToYourGraveyard', filter: 'card.land', fromZone: 'library', batch: true, text: 'Whenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped.', do: [{ milledLandsBack: true }] },
  ] }),
  'Lumra, Bellow of the Woods': full({ cdaPt: { count: 'land.you' }, triggers: [
    { on: 'etb', text: 'When Lumra enters, mill four cards. Then return all land cards from your graveyard to the battlefield tapped.', do: [{ mill: 4 }, { yardLandsBack: true }] },
  ] }),
  "Muad'Dib, Prophet Foretold": full({ static: [{ seeTop: true }, { playLandsFrom: 'libraryTop', if: { delirium: 4 } }, { castFromTop: {}, if: { delirium: 4 } }], triggers: [
    { on: 'landYouControlEnters', may: true, text: 'Landfall — Whenever a land you control enters, you may mill a card.', do: [{ mill: 1 }] },
  ] }),
  'Sandwurm Convergence': full({ static: [{ flyersCantAttackYou: true }], triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, create a 5/5 green Wurm creature token.', do: [{ createToken: { name: 'Wurm', pt: [5, 5], colors: ['G'], types: 'Token Creature — Wurm', keywords: [], text: '' } }] },
  ] }),
  "Uro, Titan of Nature's Wrath": full({ triggers: [
    { on: 'etb', if: { ability: { not: 'escaped' } }, text: 'When Uro enters, sacrifice it unless it escaped.', do: [{ sacrifice: true, to: 'self' }] },
    { on: 'etb', text: `Whenever Uro enters, ${URO}`, do: uroDo },
    { on: 'attacks', text: `Whenever Uro attacks, ${URO}`, do: uroDo },
  ] }),

  // ---------- the imported deck, and Avengers Assemble ----------
  'Black Cat, Cunning Thief': full({ triggers: [
    { on: 'etb', target: 'opponent', text: "When Black Cat enters, look at the top nine cards of target opponent's library, exile two of them face down, then put the rest on the bottom of their library in a random order. You may play the exiled cards for as long as they remain exiled. Mana of any type can be spent to cast spells this way.", do: [{ catBurglary: true }] },
  ] }),
  'Gwenom, Remorseless': full({ triggers: [
    { on: 'attacks', text: 'Whenever Gwenom attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.', do: [{ playFromTopThisTurn: true }] },
  ] }),
  'Heroic Sacrifice': full({ spell: [{ target: 'creature.you', text: "Choose target creature you control. Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead (if it's still on the battlefield). When that creature dies this turn, put its counters on up to one target creature you control and draw a card.",
    do: [{ takeTheHits: true }, { watchDies: { text: 'When that creature dies this turn, put its counters on up to one target creature you control and draw a card.', target: 'creature.you', upTo: 1, do: [{ passCounters: true }, { draw: 1, to: 'you' }] } }] }] }),
  'Lady Loki, Agent of Chaos': full({ triggers: [
    { on: 'youCastSpell', spell: 'spell.Instant/Sorcery/Villain', if: { ability: { firstSuchSpell: 'Instant|Sorcery|Villain' } }, text: "Whenever you cast your first instant, sorcery, or Villain spell each turn, exile it, then exile cards from the top of your library until you exile a nonland card. Lady Loki deals damage to each opponent equal to the difference between that spell's mana value and that nonland card's mana value. You may cast that card without paying its mana cost.", do: [{ lokiSwap: true }] },
  ] }),
  'Multiversal Passage': full({ chooseLandType: true, entersTapped: { payLife: 2 } }),
  'Scarlet Witch, Chaotic Avenger': full({ triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever Scarlet Witch deals combat damage to a player, look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell from among cards exiled with Scarlet Witch without paying its mana cost.', do: [{ chaosMagic: true }] },
  ] }),
  'Spider-Man 2099': full({ notYourFirstTurns: 3, triggers: [
    { on: 'yourEndStep', if: { ability: { playedElsewhere: true } }, target: 'any', text: "At the beginning of your end step, if you've played a land or cast a spell this turn from anywhere other than your hand, Spider-Man 2099 deals damage equal to his power to any target.", do: [{ damage: { forEach: 'selfPower', times: 1 } }] },
  ] }),
  'Spider-Punk': full({ static: [{ grantRiot: 'creature.you.other.Spider' }, { uncounterableSpells: { anyone: true, all: true } }, { uncounterableAbilities: true }, { damageUnpreventable: true }] }),
  'Superior Spider-Man': full({ clone: { graveyards: true, name: 'Superior Spider-Man', pt: [4, 4], sub: ['Spider', 'Human', 'Hero'], exileCopied: true } }),
  'The Spot, Living Portal': full({ triggers: [
    { on: 'etb', target: 'permanent.nonland or card.permanentCard.nonland', upTo: 2, onePerZone: true, text: 'When The Spot enters, exile up to one target nonland permanent and up to one target nonland permanent card from a graveyard.', do: [{ exileWithSelf: true }] },
    { on: 'dies', text: "When The Spot dies, put him on the bottom of his owner's library. If you do, return the exiled cards to their owners' hands.", do: [{ selfToBottom: true, mark: 'done' }, { returnExiledWith: 'hand', ifMarked: 'done' }] },
  ] }),
  'Anti-Venom, Horrifying Healer': full({ damageAsCounters: true, triggers: [
    { on: 'etb', if: { ability: { wasCast: true } }, target: 'card.creature.yourGraveyard', text: 'When Anti-Venom enters, if he was cast, return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] }),
  'Behold the Sinister Six!': full({ spell: [
    { target: 'card.creature.yourGraveyard', upTo: 6, differentNames: true, text: 'Return up to six target creature cards with different names from your graveyard to the battlefield.', do: [{ reanimate: true }] },
  ] }),
  // mayhem: keywords.js
  'Carnage, Crimson Chaos': full({ triggers: [
    { on: 'etb', target: 'card.creature.yourGraveyard.mvLe3', text: 'When Carnage enters, return target creature card with mana value 3 or less from your graveyard to the battlefield. It gains "This creature attacks each combat if able" and "When this creature deals combat damage to a player, sacrifice it."', do: [{ carnageBrood: true }] },
  ] }),
  'Doctor Doom, Unrivaled': full({ activated: [
    { cost: '{T}', text: '{T}: You draw a card and lose 1 life. Then if your library has no cards in it, you win the game.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }, { winIfLibraryEmpty: true }] },
  ] }),
  'Doom Reigns Supreme': full({ triggers: [
    { on: 'etb', who: 'creature.you.Villain', text: 'Whenever a Villain you control enters, each opponent loses 1 life and you gain 1 life. Put a plan counter on this enchantment.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }, { addCounter: { n: 1, kind: 'plan' }, to: 'self' }] },
    { on: 'countersPut', kind: 'plan', reaches: 5, text: 'When the fifth plan counter is put on this enchantment, sacrifice it. When you do, target opponent exiles the top five cards of their library. You may cast up to two spells from among the exiled cards without paying their mana costs.',
      do: [{ sacrifice: true, to: 'self' }, { reflex: { target: 'opponent', text: 'Target opponent exiles the top five cards of their library. You may cast up to two spells from among the exiled cards without paying their mana costs.', do: [{ doomsPlan: true }] } }] },
  ] }),
  'Venom, Lethal Protector': full({ triggers: [
    { on: 'attacks', text: "Whenever Venom attacks, you may sacrifice another creature. If you do, draw X cards, then you may put a permanent card with mana value X or less from your hand onto the battlefield, where X is the sacrificed creature's mana value.", do: [{ venomFeeds: true }] },
  ] }),
  'Galactus, Devourer of Worlds': full({ triggers: [
    { on: 'etb', target: 'permanent', text: 'When Galactus enters, exile target permanent.', do: [{ exile: true }] },
    { on: 'yourCombat', if: { ability: { not: { ability: { controlsNamed: "Silver Surfer, Galactus's Herald" } } } }, text: "Insatiable Hunger — Galactus attacks an opponent with the most life among your opponents each combat if able unless you control a creature named Silver Surfer, Galactus's Herald.", do: [{ mustAttackRichest: true }] },
  ] }),
  'Gwen Stacy': full({ activated: [flip('{2}{U}{R}{W}', 'Gwen Stacy')], triggers: [
    { on: 'etb', text: 'When Gwen Stacy enters, exile the top card of your library. You may play that card for as long as you control this creature.', do: [{ exileTopToPlay: { whileYours: true } }] },
  ] }),
  'Ghost-Spider': full({ triggers: [
    { on: 'playedFromExile', text: 'Whenever you play a land from exile or cast a spell from exile, put a +1/+1 counter on Ghost-Spider.', do: [{ addCounter: 1, to: 'self' }] },
  ], activated: [{ cost: '', removeCounters: { kind: 'any', n: 2 }, text: 'Remove two counters from Ghost-Spider: Exile the top card of your library. You may play that card this turn.', do: [{ impulse: 1 }] }] }),
  'Loki, the Deceiver': full({ triggers: [
    { on: 'attacks', target: 'creature.you.other.Villain', text: "Whenever Loki attacks, create a tapped and attacking token that's a copy of another target Villain you control, except it isn't legendary and it's an Illusion in addition to its other types. Sacrifice that token at the beginning of the next end step.", do: [{ copyToken: 1, to: 'target', notLegendary: true, addSub: 'Illusion', tappedAttacking: true, sacAtEnd: true }] },
    { on: 'combatDamagePlayer', who: 'permanent.you.Villain', batch: true, orSelf: 'fits', text: 'Whenever one or more Villains you control deal combat damage to a player, draw a card.', do: [{ draw: 1 }] },
  ] }),
  'Madame Web, Clairvoyant': full({ static: [{ seeTop: true }, { castFromTop: { type: 'Spider' } }, { castFromTop: { noncreature: true } }], triggers: [
    { on: 'youAttack', may: true, text: 'Whenever you attack, you may mill a card.', do: [{ mill: 1 }] },
  ] }),
  'Ultimate Spider-Man': full({ activated: [
    { cost: '{2}', text: 'Camouflage — {2}: Put a +1/+1 counter on Ultimate Spider-Man. He gains hexproof and becomes colorless until end of turn.', do: [{ addCounter: 1, to: 'self' }, { grantKeyword: 'hexproof', to: 'self' }, { colorlessEot: true }] },
  ], triggers: [
    { on: 'youAttack', text: 'Whenever you attack, double the number of each kind of counter on each Spider and legendary creature you control.', do: [{ doubleCounters: 'creature.you.Spider/Legendary' }] },
  ] }),
  'Mysterio, Master of Illusion': full({ triggers: [
    { on: 'etb', text: 'When Mysterio enters, create a 3/3 blue Illusion Villain creature token for each nontoken Villain you control. Exile those tokens when Mysterio leaves the battlefield.', do: [{ createToken: { ...ILLUSION, n: { forEach: 'creature.you.Villain.nontoken' } } }, { rememberTokens: true }] },
    { on: 'leaves', text: 'Exile those tokens when Mysterio leaves the battlefield.', do: [{ exileMadeTokens: true }] },
  ] }),
  'Nick Fury, Agent of S.H.I.E.L.D.': full({ activated: [
    { cost: '{W}{U}{B}{R}{G}', powerUp: true, text: "Power-up — {W}{U}{B}{R}{G}: Put two +1/+1 counters on Nick Fury, then look at the top seven cards of your library. You may put a Hero, Equipment, or Vehicle card from among them onto the battlefield. If it's a double-faced card, you may transform it. Put the rest on the bottom of your library in a random order.", do: [{ addCounter: 2, to: 'self' }, { furyRecruits: true }] },
  ] }),
  'Norman Osborn': full({ static: [{ grant: 'unblockable', filter: 'creature.self' }], activated: [flip('{1}{U}{B}{R}', 'Norman Osborn')], triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever Norman Osborn deals combat damage to a player, he connives.', do: [{ draw: 1 }, { discard: 1, connive: 'self' }] },
  ] }),
  // mayhem for each of them: mana.js altCostsFor
  'Green Goblin': full({ static: [{ costLess: 2, fromYard: true }, { mayhemAll: true }] }),
  // mayhem: mana.js landPlayFrom
  'Oscorp Industries': full({ entersTapped: true, triggers: [
    { on: 'etb', if: { ability: { enteredFrom: 'graveyard' } }, text: 'When this land enters from a graveyard, you lose 2 life.', do: [{ loseLife: 2, to: 'you' }] },
  ] }),
  // web-slinging for each of them: mana.js altCostsFor
  'Amazing Spider-Man': full({ static: [{ webSlingLegends: '{G}{W}{U}' }] }),
  'Scarlet Spider, Kaine': full({ triggers: [
    { on: 'etb', text: 'When Scarlet Spider enters, you may discard a card. If you do, put a +1/+1 counter on him.', do: [{ may: { prompt: 'discard a card to put a +1/+1 counter on Scarlet Spider?', do: [{ discard: 1 }, { addCounter: 1, to: 'self' }] } }] },
  ] }),
  'Sensational Spider-Man': full({ triggers: [
    { on: 'attacks', target: 'creature.defending', text: 'Whenever Sensational Spider-Man attacks, tap target creature defending player controls and put a stun counter on it. Then you may remove up to three stun counters from among all permanents. Draw cards equal to the number of stun counters removed this way.', do: [{ tap: true }, { addCounter: { n: 1, kind: 'stun' } }, { unstunDraw: 3 }] },
  ] }),
  'Symbiote Spider-Man': full({ triggers: [SYMBIOTE], activated: [
    { cost: '{2}{U/B}, exile', from: 'graveyard', speed: 'sorcery', target: 'creature.you', text: "Find New Host — {2}{U/B}, Exile this card from your graveyard: Put a +1/+1 counter on target creature you control. It gains this card's other abilities. Activate only as a sorcery.", do: [{ addCounter: 1 }, { gainTriggers: [SYMBIOTE] }] },
  ] }),
  'Urban Retreat': full({ entersTapped: true, activated: [
    { cost: '{2}', from: 'hand', speed: 'sorcery', sacrificeCost: 'creature.you.tapped', bounceCost: true, text: "{2}, Return a tapped creature you control to its owner's hand: Put this card from your hand onto the battlefield. Activate only as a sorcery.", do: [{ putSelfFromHand: true }] },
  ] }),
};
