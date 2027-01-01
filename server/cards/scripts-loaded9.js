// The newest precons, ninth part (see scripts-loaded.js): Witherbloom Pestilence, the Orzhov lifegain deck, Jeskai Striker and Sultai Arisen. One-off effects (fx) and conditions: game/effects-loaded9.js.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ status: 'full', plus: true, ...s });
const token = (name, pt, colors, types, keywords = [], text = '') => ({ name, pt, colors, types: `Token ${types}`, keywords, text });
const PEST = { ...token('Pest', [1, 1], ['B', 'G'], 'Creature — Pest', [], 'When this token dies, you gain 1 life.'), script: { status: 'full', triggers: [{ on: 'dies', text: 'When this token dies, you gain 1 life.', do: [{ gainLife: 1 }] }] } };
const MONK = token('Monk', [1, 1], ['W'], 'Creature — Monk', ['prowess'], 'Prowess'), DRUID = token('Zombie Druid', [2, 2], ['B'], 'Creature — Zombie Druid');
const RAGAVAN = token('First Mate Ragavan', [2, 1], ['R'], 'Legendary Creature — Monkey Pirate');
const second = (text, does) => ({ on: 'youCastSpell', spell: 'spell', if: { eventNthSpell: 2 }, text: `Flurry — Whenever you cast your second spell each turn, ${text}`, do: does });
const SPELLS = ['spell.Instant', 'spell.Sorcery'];

export const LOADED9_SCRIPTS = {
  // ---- Witherbloom Pestilence ----
  'Dina, Essence Brewer': plus({ activated: [{ cost: '{2}, {T}', sacrificeCost: 'creature.you.other', target: 'creature.you', text: '{2}, {T}, Sacrifice another creature: You gain X life and put X +1/+1 counters on target creature you control, where X is the sacrificed creature’s power.', do: [{ gainLife: { forEach: 'sacrificed:power' }, to: 'you' }, { addCounter: { n: { forEach: 'sacrificed:power' }, kind: '+1/+1' }, to: 'target' }] }] }),
  'Gorma, the Gullet': plus({ static: [{ entersWith: { '+1/+1': { forEach: 'loaded:yoursDied', times: 1 } }, filter: 'creature.you.nontoken.other' }] }),
  'Ominous Harvest': full({ spell: [{ target: 'player', do: [{ draw: 1, to: 'target' }, { loseLife: 1, to: 'target' }] }] }),
  'Stensian Sanguinist': full({ triggers: [
    { on: 'youAttack', target: 'creature', text: 'Whenever you attack, target creature gains deathtouch until end of turn. Whenever that creature deals combat damage to a player this combat, this creature becomes prepared.', do: [{ grantKeyword: 'deathtouch' }, { fx: 'sanguine' }] },
    { on: 'ev:combatDamagePlayer', ok: 'sanguined', text: 'Whenever that creature deals combat damage to a player this combat, this creature becomes prepared.', do: [{ prepare: true, to: 'self' }] }] }),
  'Feral Appetite': plus({ static: [{ anthem: [1, 0], filter: 'creature.you.Pest.attacking' }, { grant: ['deathtouch'], filter: 'creature.you.Pest.attacking' }] }),
  'Pest Rescuer': plus({ triggers: [{ on: 'eachUpkeep', if: { controlNone: 'creature.you.Pest.token' }, text: 'At the beginning of each upkeep, if you don’t control a Pest creature token, create a 1/1 black and green Pest creature token with “When this token dies, you gain 1 life.”', do: [{ createToken: PEST }] }] }),
  'Ribtruss Roaster': full({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a number of 1/1 black and green Pest creature tokens equal to the number of +1/+1 counters on this creature. They have “When this token dies, you gain 1 life.”', do: [{ createToken: { ...PEST, n: { forEach: 'selfCounters:+1/+1' } } }] }] }),
  'Immoral Bargain': full({ additional: { sacrificeX: 'creature.you' }, spell: [{ target: 'permanent.nonland', count: 'X', do: [{ destroy: true }] }] }),
  'Blight Mound': plus({ static: [{ anthem: [1, 0], filter: 'creature.you.Pest.attacking' }, { grant: ['menace'], filter: 'creature.you.Pest.attacking' }] }),
  'Final Act': full({ choose: 5, chooseMin: 1, modes: [
    ...[['creatures', 'creature'], ['planeswalkers', 'planeswalker'], ['battles', 'battle']].map(([w, f]) => ({ text: `Destroy all ${w}`, do: [{ destroyAll: f }] })),
    { text: 'Exile all graveyards', do: [{ exileAllGraveyards: true }] }, { text: 'Each opponent loses all counters', do: [{ fx: 'loseCounters' }] }] }),
  'Witch of the Moors': full({ triggers: [{ on: 'yourEndStep', if: { gainedLife: true }, target: 'card.creature.yourGraveyard', upTo: 1, text: 'At the beginning of your end step, if you gained life this turn, each opponent sacrifices a creature of their choice and you return up to one target creature card from your graveyard to your hand.', do: [{ sacrificeEach: { filter: 'creature', label: 'creature' }, to: 'eachOpponent' }, { toHand: true, to: 'target' }] }] }),
  'Gyome, Master Chef': plus({ triggers: [{ on: 'yourEndStep', text: 'At the beginning of your end step, create a number of Food tokens equal to the number of nontoken creatures you had enter the battlefield under your control this turn.', do: [{ createToken: { kind: 'Food', n: { forEach: 'loaded:nontokensIn' } } }] }] }),
  'Witherbloom Command': full({ choose: 2, modes: [
    { target: 'player', text: 'Target player mills three cards, then you return a land card from your graveyard to your hand', do: [{ mill: 3, to: 'target' }, { fx: 'landBack' }] },
    { target: 'permanent.nonland.nonCreature.mvLe2', text: 'Destroy target noncreature, nonland permanent with mana value 2 or less', do: [{ destroy: true }] },
    { target: 'creature', text: 'Target creature gets -3/-1 until end of turn', do: [{ pump: [-3, -1] }] },
    { target: 'opponent', text: 'Target opponent loses 2 life and you gain 2 life', do: [{ loseLife: 2, to: 'target' }, { gainLife: 2, to: 'you' }] }] }),
  'Witherbloom Charm': full({ modes: [
    { text: 'You may sacrifice a permanent. If you do, draw two cards', do: [{ fx: 'witherCharm' }] },
    { text: 'You gain 5 life', do: [{ gainLife: 5 }] },
    { target: 'permanent.nonland.mvLe2', text: 'Destroy target nonland permanent with mana value 2 or less', do: [{ destroy: true }] }] }),
  'Deadly Brew': full({ spell: [{ do: [{ fx: 'deadlyBrew' }] }] }),
  'Dina, Soul Steeper': plus({ activated: [{ cost: '{1}', sacrificeCost: 'creature.you.other', text: '{1}, Sacrifice another creature: Dina gets +X/+0 until end of turn, where X is the sacrificed creature’s power.', do: [{ pump: [{ forEach: 'sacrificed:power', times: 1 }, 0], to: 'self' }] }] }),

  // ---- the lifegain starter deck ----
  'Zoraline, Cosmos Caller': plus({ triggers: ['etb', 'attacks'].map((on) => ({ on, text: 'Whenever Zoraline enters or attacks, you may pay {W}{B} and 2 life. When you do, return target nonland permanent card with mana value 3 or less from your graveyard to the battlefield with a finality counter on it.', do: [{ mayPay: '{W}{B}', mark: 'paid', onlyIf: { lifeAtLeast: 2 } }, { loseLife: 2, to: 'you', ifMarked: 'paid' }, { reflex: { target: 'card.permanentCard.nonland.yourGraveyard.mvLe3', text: 'Return target nonland permanent card with mana value 3 or less from your graveyard to the battlefield with a finality counter on it.', do: [{ fx: 'backFinal' }] }, ifMarked: 'paid' }] })) }),
  'Amalia Benavides Aguirre': full({ triggers: [{ on: 'youGainLife', text: 'Whenever you gain life, Amalia Benavides Aguirre explores. Then destroy all other creatures if its power is exactly 20.', do: [{ explore: true, to: 'self' }, { destroyAll: { filter: 'creature.other' }, onlyIf: { ability: { fx: 'powerIs', arg: 20 } } }] }] }),
  'Case of the Uneaten Feast': full({ triggers: [
    { on: 'etb', who: 'creature.you', text: 'Whenever a creature you control enters, you gain 1 life.', do: [{ gainLife: 1 }] },
    { on: 'yourEndStep', if: { ability: { fx: 'feastSolved' } }, text: 'To solve — You’ve gained 5 or more life this turn. (If unsolved, solve at the beginning of your end step.)', do: [{ solve: true }] }],
  activated: [{ cost: 'sacrifice', if: { ability: { solved: true } }, text: 'Solved — Sacrifice this Case: Creature cards in your graveyard gain “You may cast this card from your graveyard” until end of turn.', do: [{ fx: 'feast' }] }] }),
  'Deep-Cavern Bat': full({ triggers: [{ on: 'etb', target: 'opponent', text: 'When this creature enters, look at target opponent’s hand. You may exile a nonland card from it until this creature leaves the battlefield.', do: [{ handPick: { cards: { non: ['land'] }, min: 0, max: 1, then: 'exileUntil', look: true }, to: 'target' }] }] }),
  'Nowhere to Run': plus({ static: [{ exposeFoes: true }] }),
  'Fiendish Panda': plus({ triggers: [{ on: 'dies', target: 'card.creature.yourGraveyard.other.nonBear.fxMvEventPower', text: 'When this creature dies, return another target non-Bear creature card with mana value less than or equal to this creature’s power from your graveyard to the battlefield.', do: [{ reanimate: true }] }] }),
  'Requiting Hex': full({ spell: [{ target: 'creature.mvLe2', text: 'Destroy target creature with mana value 2 or less. If this spell’s additional cost (blight 1) was paid, you gain 2 life.', do: [{ blight: { n: 1, may: true }, mark: 'paid' }, { destroy: true, to: 'target' }, { gainLife: 2, to: 'you', ifMarked: 'paid' }] }] }),
  'Mudflat Village': full({ manaTap: [{ choices: [['C']] }, { choices: [['B']], only: { alts: [['Creature']], chosen: false } }], activated: [{ cost: '{1}{B}, {T}, sacrifice', target: ['card.Bat.yourGraveyard', 'card.Lizard.yourGraveyard', 'card.Rat.yourGraveyard', 'card.Squirrel.yourGraveyard'].join(' or '), text: '{1}{B}, {T}, Sacrifice this land: Return target Bat, Lizard, Rat, or Squirrel card from your graveyard to your hand.', do: [{ toHand: true }] }] }),

  // ---- Jeskai Striker ----
  'Shiko and Narset, Unified': full({ triggers: [second('copy that spell if it targets a permanent or player, and you may choose new targets for the copy. If you don’t copy a spell this way, draw a card.', [{ fx: 'shiko' }])] }),
  'Elsha, Threefold Master': full({ triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Elsha deals combat damage to a player, create that many 1/1 white Monk creature tokens with prowess.', do: [{ createToken: { ...MONK, n: { forEach: 'eventN' } } }] }] }),
  'Aligned Heart': full({ triggers: [second('put a rally counter on this enchantment. Then create a 1/1 white Monk creature token with prowess for each rally counter on it.', [{ addCounter: { n: 1, kind: 'rally' }, to: 'self' }, { createToken: { ...MONK, n: { forEach: 'selfCounters:rally' } } }])] }),
  'Adaptive Training Post': full({ triggers: [{ on: 'youCastSpell', spell: SPELLS, if: { selfCounters: { kind: 'charge', atMost: 2 } }, text: 'Whenever you cast an instant or sorcery spell, if this artifact has fewer than three charge counters on it, put a charge counter on it.', do: [{ addCounter: { n: 1, kind: 'charge' }, to: 'self' }] }], activated: [{ cost: '', removeCounters: { kind: 'charge', n: 3 }, text: 'Remove three charge counters from this artifact: When you next cast an instant or sorcery spell this turn, copy it and you may choose new targets for the copy.', do: [{ nextSpellCopy: true }] }] }),
  'Transcendent Dragon': full({ triggers: [{ on: 'etb', if: { ability: { wasCast: true } }, target: 'spell', text: 'When this creature enters, if you cast it, counter target spell. If that spell is countered this way, exile it instead of putting it into its owner’s graveyard, then you may cast it without paying its mana cost.', do: [{ fx: 'transcend' }] }] }),
  'Voracious Bibliophile': full({ triggers: [{ on: 'youCastSpell', spell: 'spell', if: { fx: 'spellAims' }, text: 'Whenever you cast a spell with one or more targets, draw that many cards.', do: [{ draw: { forEach: 'loaded:spellTargets' } }] }] }),
  'Transforming Flourish': full({ spell: [{ target: 'artifact.notYou or creature.notYou', do: [{ fx: 'flourish' }] }] }),
  'Will of the Jeskai': full({ commanderBoth: true, modes: [
    { text: 'Each player may discard their hand and draw five cards', do: [{ fx: 'freshHands' }] },
    { text: 'Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost', do: [{ flashbackAll: true }] }] }),
  'Lier, Disciple of the Drowned': plus({ static: [{ yardFlashback: true }] }),
  'Baral and Kari Zev': full({ triggers: [{ on: 'youCastSpell', spell: SPELLS, if: { fx: 'firstInstSorc' }, text: 'Whenever you cast your first instant or sorcery spell each turn, you may cast a spell with lesser mana value that shares a card type with it from your hand without paying its mana cost. If you don’t, create First Mate Ragavan, a legendary 2/1 red Monkey Pirate creature token. It gains haste until end of turn.', do: [{ fx: 'baral', arg: RAGAVAN }] }] }),
  'Expansion': full({ spell: [{ target: ['spell.Instant.mvLe4', 'spell.Sorcery.mvLe4'].join(' or '), do: [{ copyTargetSpell: true }] }] }),
  'Velomachus Lorehold': full({ triggers: [{ on: 'attacks', text: 'Whenever Velomachus Lorehold attacks, look at the top seven cards of your library. You may cast an instant or sorcery spell with mana value less than or equal to Velomachus Lorehold’s power from among them without paying its mana cost. Put the rest on the bottom of your library in a random order.', do: [{ fx: 'velomachus' }] }] }),

  // ---- Sultai Arisen ----
  'Teval, the Balanced Scale': full({ triggers: [
    { on: 'attacks', text: 'Whenever Teval attacks, mill three cards. Then you may return a land card from your graveyard to the battlefield tapped.', do: [{ millThenReturn: { n: 3, types: ['Land'], to: 'battlefield', tapped: true } }] },
    { on: 'cardLeavesYourGraveyard', batch: true, text: 'Whenever one or more cards leave your graveyard, create a 2/2 black Zombie Druid creature token.', do: [{ createToken: DRUID }] }] }),
  'Kotis, Sibsig Champion': full({ static: [{ castFromYardOnce: { types: ['Creature'], exileOthers: 3 } }], triggers: [{ on: 'etb', who: 'creature.you.fxFromYard', orSelf: 'fits', batch: true, text: 'Whenever one or more creatures you control enter, if one or more of them entered from a graveyard or was cast from a graveyard, put two +1/+1 counters on Kotis.', do: [{ addCounter: 2, to: 'self' }] }] }),
  'Diviner of Mist': full({ triggers: [{ on: 'attacks', text: 'Whenever this creature attacks, mill four cards. You may cast an instant or sorcery spell from your graveyard with mana value 4 or less without paying its mana cost. If that spell would be put into your graveyard, exile it instead.', do: [{ mill: 4 }, { castFromHandFree: { zones: ['graveyard'], mvLe: 4, kinds: ['Instant', 'Sorcery'], exileAfter: true, prompt: 'cast an instant or sorcery spell from your graveyard without paying its mana cost?' } }] }] }),
  'Afterlife from the Loam': full({ spell: [{ target: 'card.creature', upTo: 99, onePerOwner: true, text: 'For each player, choose up to one target creature card in that player’s graveyard. Put those cards onto the battlefield under your control. They’re Zombies in addition to their other types.', do: [{ fx: 'afterlife' }] }] }),
  'Welcome the Dead': full({ spell: [{ do: [{ draw: 2 }, { discard: 1 }, { loseLife: 2, to: 'you' }, { createToken: { ...DRUID, tapped: true, n: { forEach: 'loaded:fromHandOrLibrary' } } }] }] }),
  'Floral Evoker': plus({ activated: [{ cost: '{G}', discardCost: true, discardType: 'Creature', target: 'card.land.yourGraveyard', text: '{G}, Discard a creature card: Return target land card from your graveyard to the battlefield tapped.', do: [{ fx: 'backTapped' }] }] }),
  'Steward of the Harvest': plus({ grantBorrowed: { filter: 'creature.you', from: 'exiled', only: 'exiled.land', mana: true } }),
  'Will of the Sultai': full({ commanderBoth: true, modes: [
    { target: 'player', text: 'Target player mills three cards. Return all land cards from your graveyard to the battlefield tapped', do: [{ mill: 3, to: 'target' }, { fx: 'landsBack' }] },
    { target: 'creature', text: 'Put X +1/+1 counters on target creature, where X is the number of lands you control. It gains trample until end of turn', do: [{ addCounter: { n: { forEach: 'land.you' }, kind: '+1/+1' }, to: 'target' }, { grantKeyword: 'trample' }] }] }),
  'River Kelpie': full({ triggers: [
    { on: 'etb', who: 'permanent.fxEnteredYard', orSelf: 'fits', text: 'Whenever this creature or another permanent enters from a graveyard, draw a card.', do: [{ draw: 1 }] },
    { on: 'anyoneCastsFromGraveyard', text: 'Whenever a player casts a spell from a graveyard, draw a card.', do: [{ draw: 1 }] }] }),
  'Lord of the Forsaken': plus({ activated: [{ cost: '', lifeCost: 1, mana: true, text: 'Pay 1 life: Add {C}. Spend this mana only to cast a spell from your graveyard.', do: [{ addMana: '{C}', only: ['%yard'] }] }] }),
  'Tasigur, the Golden Fang': full({ activated: [{ cost: '{2}{G/U}{G/U}', text: '{2}{G/U}{G/U}: Mill two cards, then return a nonland card of an opponent’s choice from your graveyard to your hand.', do: [{ mill: 2 }, { fx: 'tasigur' }] }] }),
  'Lord of Extinction': full({ cdaPt: { count: 'loaded:allYards' } }),
  'Essence Anchor': plus({ activated: [{ cost: '{T}', if: [{ yourTurn: true }, { fx: 'leftYard' }], text: '{T}: Create a 2/2 black Zombie Druid creature token. Activate only during your turn and only if a card left your graveyard this turn.', do: [{ createToken: DRUID }] }] }),
  'Kishla Skimmer': full({ triggers: [{ on: 'cardLeavesYourGraveyard', if: { yourTurn: true }, oncePerTurn: true, text: 'Whenever a card leaves your graveyard during your turn, draw a card. This ability triggers only once each turn.', do: [{ draw: 1 }] }] }),
};
