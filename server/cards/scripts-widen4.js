// More of the most-played Commander cards, fourth batch (30 Dec 2026). What they need beyond the usual effects is in game/effects-widen4.js.
const full = (s) => ({ status: 'full', ...s });
const pay3 = full({ entersTapped: { payLife: 3 } });
const SAFE = (to) => [{ grantKeyword: 'hexproof', to }, { grantKeyword: 'indestructible', to }];
const retargetOne = 'Change the target of target spell or ability with a single target.';
const raised = { on: 'leaves', text: 'That creature’s controller sacrifices it.', do: [{ sacRaised: true }] };
const phyrexian = 'Each player mills ten cards. For each player, choose a creature or planeswalker card in that player’s graveyard. Put those cards onto the battlefield under your control. Then each creature you control becomes a Phyrexian in addition to its other types.';

export const WIDEN4_SCRIPTS = {
  // ---- what is chosen or paid as they're cast
  "Dawn's Truce": full({ gift: 'card', spell: [{ text: 'You and permanents you control gain hexproof until end of turn. If the gift was promised, permanents you control also gain indestructible until end of turn.',
    do: [{ giveGift: 'card' }, { playerHexproof: true }, { grantKeyword: 'hexproof', to: 'all:permanent.you' }, { grantKeyword: 'indestructible', to: 'all:permanent.you', onlyIf: { kicked: true } }] }] }),
  'Into the Flood Maw': full({ gift: 'Fish', spell: [{ target: 'creature.notYou', kickedTarget: 'permanent.nonLand.notYou', text: 'Return target creature an opponent controls to its owner’s hand. If the gift was promised, instead return target nonland permanent an opponent controls to its owner’s hand.', do: [{ giveGift: 'Fish' }, { toHand: true }] }] }),
  'Redirect Lightning': full({ additional: { lifeOrMana: { life: 5, mana: '{2}' } }, spell: [{ target: 'spell.orAbility.oneTarget', text: retargetOne, do: [{ newTargets: true }] }] }),
  'Return the Favor': full({ choose: 2, chooseMin: 1, modes: [
    { cost: '{1}', target: 'spell.instantOrSorcery or spell.ability', text: 'Copy target instant spell, sorcery spell, activated ability, or triggered ability. You may choose new targets for the copy.', do: [{ copySpellOrAbility: true }] },
    { cost: '{1}', target: 'spell.orAbility.oneTarget', text: retargetOne, do: [{ newTargets: true }] }] }),
  'Restoration Magic': full({ choose: 1, modes: [
    { cost: '{0}', target: 'permanent', text: 'Cure — Target permanent gains hexproof and indestructible until end of turn.', do: SAFE('target') },
    { cost: '{1}', target: 'permanent', text: 'Cura — Target permanent gains hexproof and indestructible until end of turn. You gain 3 life.', do: [...SAFE('target'), { gainLife: 3, to: 'you' }] },
    { cost: '{3}{W}', text: 'Curaga — Permanents you control gain hexproof and indestructible until end of turn. You gain 6 life.', do: [...SAFE('all:permanent.you'), { gainLife: 6, to: 'you' }] }] }),
  'Dread Return': full({ sacrificeAlt: { alt: 'flashback', filter: 'creature.you', n: 3, label: 'creatures' }, spell: [{ target: 'card.creature.yourGraveyard', text: 'Return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] }] }),
  'Flare of Fortitude': full({ sacrificeAlt: { alt: 'sacrifice a nontoken white creature', filter: 'creature.you.nontoken.white', n: 1, label: 'nontoken white creature' }, spell: [{ text: 'Until end of turn, your life total can’t change, and permanents you control gain hexproof and indestructible.', do: [{ lifeLock: true }, ...SAFE('all:permanent.you')] }] }),
  'Beseech the Mirror': full({ additional: { sacrificeMay: 'artifact.you or enchantment.you or permanent.you.token' }, spell: [{ text: 'Search your library for a card, exile it face down, then shuffle. If this spell was bargained, you may cast the exiled card without paying its mana cost if that spell’s mana value is 4 or less. Put the exiled card into your hand if it wasn’t cast this way.', do: [{ beseech: 4 }] }] }),
  'Mox Diamond': full({ landOrGraveyard: true }),

  // ---- instants and sorceries
  'Inkshield': full({ spell: [{ text: 'Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying.', do: [{ inkshield: true }] }] }),
  'Ripples of Potential': full({ spell: [{ text: 'Proliferate, then choose any number of permanents you control that had a counter put on them this way. Those permanents phase out.', do: [{ ripples: true }] }] }),
  "Mizzix's Mastery": full({ spell: [{ target: 'card.instantOrSorcery.yourGraveyard', text: 'Exile target instant or sorcery card from your graveyard. Copy it. You may cast the copy without paying its mana cost.', do: [{ mastery: 'target' }, { exileSelfSpell: true }] }],
    overload: [{ text: 'Exile each instant and sorcery card from your graveyard. Copy them. You may cast the copies without paying their mana costs.', do: [{ mastery: 'each' }, { exileSelfSpell: true }] }] }),
  'Breach the Multiverse': full({ spell: [{ text: phyrexian, do: [{ breach: 10 }] }] }),
  'Tainted Pact': full({ spell: [{ text: 'Exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process until you put a card into your hand or you exile two cards with the same name.', do: [{ taintedPact: true }] }] }),
  'Demonic Consultation': full({ spell: [{ text: 'Choose a card name. Exile the top six cards of your library, then reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way.', do: [{ consult: 6 }] }] }),
  'Tempt with Discovery': full({ spell: [{ text: 'Search your library for a land card and put it onto the battlefield. Each opponent may search their library for a land card and put it onto the battlefield. For each opponent who searches this way, search for another. Then each player who searched shuffles.', do: [{ temptDiscovery: true }] }] }),
  "Tibalt's Trickery": full({ spell: [{ target: 'spell', text: 'Counter target spell. Choose 1, 2, or 3 at random. Its controller mills that many cards, then exiles cards from the top of their library until they exile a nonland card with a different name than that spell. They may cast that card without paying its mana cost. Then they put the exiled cards on the bottom of their library in a random order.', do: [{ trickery: true }] }] }),
  'Chain of Vapor': full({ spell: [{ target: 'permanent.nonLand', text: 'Return target nonland permanent to its owner’s hand. Then that permanent’s controller may sacrifice a land. If the player does, they may copy this spell and may choose a new target for that copy.', do: [{ toHand: true }, { chainOn: true }] }] }),
  'Last March of the Ents': full({ uncounterable: true, spell: [{ text: 'Draw cards equal to the greatest toughness among creatures you control, then put any number of creature cards from your hand onto the battlefield.', do: [{ draw: { forEach: 'widen4:greatestToughness' } }, { putFromHand: { cards: { types: ['Creature'] }, any: true } }] }] }),
  "Irenicus's Vile Duplication": full({ spell: [{ target: 'creature.you', text: 'Create a token that’s a copy of target creature you control, except the token has flying and it isn’t legendary.', do: [{ copyToken: 1, to: 'target', notLegendary: true, keeps: ['flying'] }] }] }),

  // ---- a spell or creature with a land on the back
  "Agadeem's Awakening": full({ spell: [{ target: 'card.creature.yourGraveyard', xMv: true, upTo: 99, differentMv: true, text: 'Return from your graveyard to the battlefield any number of target creature cards that each have a different mana value X or less.', do: [{ reanimate: true }] }] }),
  'Agadeem, the Undercrypt': pay3,
  'Hydroelectric Specimen': full({ triggers: [{ on: 'etb', target: 'spell.instantOrSorcery.oneTarget', may: true, text: 'You may change the target of target instant or sorcery spell with a single target to this creature.', do: [{ targetMe: true }] }] }),
  'Hydroelectric Laboratory': pay3,
  'Ojer Taq, Deepest Foundation': full({ static: [{ tripleCreatureTokens: true }], triggers: [{ on: 'dies', text: 'When Ojer Taq dies, return it to the battlefield tapped and transformed under its owner’s control.', do: [{ returnDiedTransformed: true, tapped: true }] }] }),
  'Temple of Civilization': full({ activated: [{ cost: '{2}{W}, {T}', speed: 'sorcery', activeIf: { attackedWith: 3 }, activeIfText: 'only if you attacked with three or more creatures this turn', text: '{2}{W}, {T}: Transform this land. Activate only if you attacked with three or more creatures this turn and only as a sorcery.', do: [{ transformSelf: true }] }] }),

  // ---- creatures
  'Tataru Taru': full({ triggers: [{ on: 'etb', target: 'opponent', text: 'You draw a card and target opponent may draw a card.', do: [{ draw: 1, to: 'you' }, { targetMayDraw: 1 }] },
    { on: 'opponentDraws', if: { ability: { eventPlayerNotActive: true } }, oncePerTurn: true, text: 'Whenever an opponent draws a card, if it isn’t that player’s turn, create a tapped Treasure token. This ability triggers only once each turn.', do: [{ createToken: { kind: 'Treasure', tapped: true } }] }] }),
  'Solphim, Mayhem Dominus': full({ static: [{ timesDamage: { n: 2, foes: true, noncombat: true } }], activated: [{ cost: '{1}{R/P}{R/P}', discardCost: true, discardN: 2, text: '{1}{R/P}{R/P}, Discard two cards: Put an indestructible counter on Solphim.', do: [{ addCounter: { n: 1, kind: 'indestructible' }, to: 'self' }] }] }),
  'Jaheira, Friend of the Forest': full({ static: [{ grantMana: 'G', filter: 'permanent.you.token' }] }),
  'Springheart Nantuko': full({ static: [{ anthem: [1, 1], filter: 'creature.equipped' }], triggers: [{ on: 'landYouControlEnters', text: 'You may pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that’s a copy of that creature. If you didn’t create a token this way, create a 1/1 green Insect creature token.',
    do: [{ mayPay: '{1}{G}', mark: 'paid', onlyIf: { ability: { attachedToYours: true } } }, { copyToken: 1, to: 'attached', ifMarked: 'paid' }, { createToken: { name: 'Insect', pt: [1, 1], colors: ['G'], types: 'Token Creature — Insect', keywords: [], text: '' }, ifNotMarked: 'paid' }] }] }),

  // ---- enchantments
  'Animate Dead': full({ aura: 'card.creature', raises: true, static: [{ anthem: [-1, 0], filter: 'creature.equipped' }], triggers: [{ on: 'etb', text: 'Return enchanted creature card to the battlefield under your control and attach this Aura to it.', do: [{ raise: true }] }, raised] }),
  'Necromancy': full({ flashThenSacrifice: true, triggers: [{ on: 'etb', target: 'card.creature', text: 'It becomes an Aura. Put target creature card from a graveyard onto the battlefield under your control and attach this enchantment to it.', do: [{ raise: true }] }, raised] }),
  "Kaya's Ghostform": full({ aura: 'creature|planeswalker.you', triggers: [{ on: 'leaves', who: 'enchanted', if: { ability: { eventMovedTo: ['graveyard', 'exile'] } }, text: 'When enchanted permanent dies or is put into exile, return that card to the battlefield under your control.', do: [{ kayaReturn: true }] }] }),
  'Teleportation Circle': full({ triggers: [{ on: 'yourEndStep', target: 'artifact|creature.you', upTo: 1, text: 'Exile up to one target artifact or creature you control, then return that card to the battlefield under its owner’s control.', do: [{ blinkOwner: true }] }] }),
  'Annie Joins Up': full({ triggersAgainFor: { legendaryCreature: true }, triggers: [{ on: 'etb', target: 'creature|planeswalker.notYou', text: 'It deals 5 damage to target creature or planeswalker an opponent controls.', do: [{ damage: 5 }] }] }),

  // ---- artifacts
  'The Soul Stone': full({ activated: [{ cost: '{6}{B}, {T}', sacrificeCost: 'creature.you', exileCost: true, activeIf: { ability: { not: { ability: { selfFlag: 'harnessed' } } } }, activeIfText: 'it is already harnessed', text: '{6}{B}, {T}, Exile a creature you control: Harness The Soul Stone.', do: [{ harness: true }] }],
    triggers: [{ on: 'yourUpkeep', if: { ability: { selfFlag: 'harnessed' } }, target: 'card.creature.yourGraveyard', text: '∞ — Return target creature card from your graveyard to the battlefield.', do: [{ reanimate: true }] }] }),
  'Isochron Scepter': full({ triggers: [{ on: 'etb', text: 'Imprint — You may exile an instant card with mana value 2 or less from your hand.', do: [{ scepterImprint: 2 }] }],
    activated: [{ cost: '{2}, {T}', text: '{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost.', do: [{ scepterCopy: true }] }] }),
  'Buster Sword': full({ static: [{ anthem: [3, 2], filter: 'creature.equipped' }], triggers: [{ on: 'combatDamagePlayer', who: 'equipped', text: 'Draw a card, then you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost.', do: [{ draw: 1 }, { castFromHandFree: { mvLe: { forEach: 'eventN' } } }] }] }),
  'Sword of Hearth and Home': full({ static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['protection from green', 'protection from white'], filter: 'creature.equipped' }],
    triggers: [{ on: 'combatDamagePlayer', who: 'equipped', target: 'creature.ownedByYou', upTo: 1, text: 'Exile up to one target creature you own, then search your library for a basic land card. Put both cards onto the battlefield under your control, then shuffle.', do: [{ hearthAndHome: true }] }] }),
  'Excalibur, Sword of Eden': full({ costLess: { forEach: 'widen4:historicMv' }, static: [{ anthem: [10, 0], filter: 'creature.equipped' }, { grant: ['vigilance'], filter: 'creature.equipped' }] }),
  'Mindcrank': full({ triggers: [{ on: 'opponentLosesLife', text: 'Whenever an opponent loses life, that player mills that many cards.', do: [{ mill: { forEach: 'eventN' }, to: 'eventPlayer' }] }] }),
  'Caged Sun': full({ chooseColor: true, static: [{ anthem: [1, 1], filter: 'creature.you.sourceColor' }, { landManaExtra: 'chosenOnly' }] }),
  'Cloud Key': full({ chooseCardType: true, static: [{ costLess: 1, anySpell: true, chosenCardType: true }] }),

  // ---- lands
  'Gemstone Caverns': full({ anyManaWith: 'luck' }), // on the battlefield from the opening hand: turns.js beginPlay
  'Arena of Glory': full({ entersTapped: { unlessControl: ['Mountain'] }, activated: [{ cost: '{R}, {T}', text: '{R}, {T}, Exert this land: Add {R}{R}. If any of that mana is spent on a creature spell, it gains haste until end of turn.', do: [{ exert: true }, { addManaHaste: ['R', 'R'] }] }] }),
  'The Mycosynth Gardens': full({ activated: [{ cost: '{X}, {T}', xIsTargetMv: true, target: 'artifact.you.nontoken', text: '{X}, {T}: This land becomes a copy of target nontoken artifact you control with mana value X.', do: [{ becomeCopy: {} }] }] }),
  'Archway of Innovation': full({ entersTapped: { unlessControl: ['Island'] }, activated: [{ cost: '{U}, {T}', text: '{U}, {T}: The next spell you cast this turn has improvise.', do: [{ nextImprovise: true }] }] }),
  'Cabal Stronghold': full({ activated: [{ cost: '{3}, {T}', text: '{3}, {T}: Add {B} for each basic Swamp you control.', do: [{ addManaEach: { color: 'B', n: { forEach: 'land.you.basic.Swamp' } } }] }] }),
};
