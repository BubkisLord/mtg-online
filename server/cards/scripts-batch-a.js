// Batch A of the Commander cards ranked from 2,251 on (the 47 from 2,256 to 2,373, 2 Jan 2027). `plus`: the drafter reads the rest of
// the card. The one-off rules ({ fx }) are in game/effects-batch-a.js.
const full = (s) => ({ status: 'full', ...s });
const plus = (s) => ({ plus: true, ...s });
const X = { forEach: 'X' };
const SPELLS = ['spell.Instant', 'spell.Sorcery'];
const door = (i, name, cost) => ({ cost, unlock: i, speed: 'sorcery', activeIf: { ability: { doorShut: i } }, activeIfText: 'that door is already unlocked', text: `Unlock ${name} (${cost})`, do: [] });
const entersOrAttacks = (text, does) => ['etb', 'attacks'].map((on) => ({ on, text, do: does }));
const HASTY_RAT = { name: 'Rat', pt: [1, 1], colors: ['B'], types: 'Token Creature — Rat', keywords: [], text: 'This token can’t block.', script: { static: [{ grant: ['cantBlock'], filter: 'creature.self' }] } };
const SAC_HOST = 'Whenever this Equipment becomes unattached from a permanent, sacrifice that permanent.';

export const BATCH_A_SCRIPTS = {
  // ---- Equipment and Auras ----
  'Bloodthirsty Blade': plus({ activated: [{ cost: '{1}', speed: 'sorcery', target: 'creature.notYou', text: '{1}: Attach this Equipment to target creature an opponent controls. Activate only as a sorcery.', do: [{ attach: true }] }] }),
  'Combat Research': plus({ static: [{ anthem: [1, 1], filter: 'creature.enchanted.Legendary' }, { grant: ['ward {1}'], filter: 'creature.enchanted.Legendary' }] }),
  'The Key to the Vault': plus({ triggers: [{ on: 'combatDamagePlayer', who: 'creature.equipped', text: 'Whenever equipped creature deals combat damage to a player, look at that many cards from the top of your library. You may exile a nonland card from among them. Put the rest on the bottom of your library in a random order. You may cast the exiled card without paying its mana cost.', do: [{ fx: 'vaultLoot' }] }] }),
  'Umbral Mantle': plus({ static: [{ grantActivated: { cost: '{3}, {Q}', text: '{3}, {Q}: This creature gets +2/+2 until end of turn. ({Q} is the untap symbol.)', do: [{ pump: [2, 2], to: 'self' }] }, filter: 'creature.equipped' }] }),
  'Sword of Wealth and Power': plus({ static: [{ anthem: [2, 2], filter: 'creature.equipped' }, { grant: ['protection from instants', 'protection from sorceries'], filter: 'creature.equipped' }], triggers: [
    { on: 'combatDamagePlayer', who: 'creature.equipped', text: 'Whenever equipped creature deals combat damage to a player, create a Treasure token. When you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', do: [{ createToken: { kind: 'Treasure' } }, { nextSpellCopy: true }] }] }),
  'Grafted Exoskeleton': plus({ triggers: [{ on: 'ev:unattached', ok: 'selfFell', text: SAC_HOST, do: [{ fx: 'sacHost' }] }, { on: 'leaves', if: { fx: 'hostStays' }, text: SAC_HOST, do: [{ fx: 'sacHost' }] }] }),

  // ---- mana, casting and the turn ----
  'Primal Amulet': plus({ triggers: [{ on: 'youCastSpell', spell: SPELLS, text: 'Whenever you cast an instant or sorcery spell, put a charge counter on this artifact. Then if there are four or more charge counters on it, you may remove those counters and transform it.', do: [
    { addCounter: { n: 1, kind: 'charge' }, to: 'self' },
    { mayDo: 'Remove the charge counters and transform it into Primal Wellspring', mark: 'yes', onlyIf: { selfCounters: { kind: 'charge', n: 4 } } }, { clearCounters: 'charge', ifMarked: 'yes' }, { transformSelf: true, ifMarked: 'yes' }] }] }),
  'Primal Wellspring': full({ triggers: [{ on: 'ev:cast', ok: 'paidForSpell', text: 'When that mana is spent to cast an instant or sorcery spell, copy that spell and you may choose new targets for the copy.', do: [{ copyCastSpell: true }] }] }),
  'Glacial Chasm': plus({ static: [{ preventToYou: true }] }),
  'Sphinx of the Second Sun': plus({ triggers: [{ on: 'yourPostcombatMain', text: 'At the beginning of each of your postcombat main phases, there is an additional beginning phase after this phase. (The beginning phase includes the untap, upkeep, and draw steps.)', do: [{ fx: 'beginAgain' }] }] }),
  'It That Heralds the End': plus({ static: [{ costLess: 1, color: 'colorless', spellMvGe: 7 }] }),
  'Conduit of Ruin': full({ static: [{ costLess: 2, spells: 'Creature', firstCreature: true }], triggers: [{ on: 'castSelf', may: true, text: 'When you cast this spell, you may search your library for a colorless creature card with mana value 7 or greater, reveal it, then shuffle and put that card on top.', do: [{ search: { type: 'Creature', colorless: true, mvGe: 7, to: 'top' } }] }] }),
  'Squee, the Immortal': full({ castFromGraveyard: {}, castFromExile: true }),
  "Jaya's Immolating Inferno": full({ spell: [{ target: 'any', upTo: 3, text: 'Jaya’s Immolating Inferno deals X damage to each of up to three targets.', do: [{ damage: X, to: 'target' }] }] }),
  'Flare of Cultivation': full({ sacrificeAlt: { alt: 'sacrifice a nontoken green creature', filter: 'creature.you.nontoken.green', n: 1, label: 'nontoken green creature' }, spell: [{ do: [{ search: { type: 'Basic Land', n: 2, to: ['battlefield', 'hand'], tapped: true } }] }] }),
  'Constant Mists': full({ additional: { sacrificeMay: 'land.you', buyback: true }, spell: [{ text: 'Prevent all combat damage that would be dealt this turn. (Buyback—Sacrifice a land.)', do: [{ preventCombatDamage: true }] }] }),
  Manabarbs: full({ triggers: [{ on: 'ev:manaTap', ok: 'landForMana', batch: true, text: 'Whenever a player taps a land for mana, this enchantment deals 1 damage to that player.', do: [{ fx: 'barbs' }] }] }),
  'Rest in Peace': plus({ static: [{ allToExile: true }] }),

  // ---- creatures ----
  'Hermit Druid': full({ activated: [{ cost: '{G}, {T}', text: '{G}, {T}: Reveal cards from the top of your library until you reveal a basic land card. Put that card into your hand and all other cards revealed this way into your graveyard.', do: [{ fx: 'hermit' }] }] }),
  'Stuffy Doll': plus({ choosePlayer: true, triggers: [{ on: 'dealtDamage', text: 'Whenever this creature is dealt damage, it deals that much damage to the chosen player.', do: [{ fx: 'dollStrike' }] }], activated: [{ cost: '{T}', text: '{T}: This creature deals 1 damage to itself.', do: [{ damage: 1, to: 'self' }] }] }),
  'Deep Gnome Terramancer': full({ triggers: [{ on: 'ev:move', ok: 'foeLandUnplayed', batch: true, if: { fx: 'oncePerTurnLeft', arg: 'moldEarth' }, text: 'Mold Earth — Whenever one or more lands enter under an opponent’s control without being played, you may search your library for a Plains card, put it onto the battlefield tapped, then shuffle. Do this only once each turn.', do: [
    { mayDo: 'Search your library for a Plains card and put it onto the battlefield tapped', mark: 'yes' }, { fx: 'spend', arg: 'moldEarth', ifMarked: 'yes' }, { search: { type: 'Plains', to: 'battlefield', tapped: true }, ifMarked: 'yes' }] }] }),
  'Gonti, Night Minister': full({ triggers: [
    { on: 'anyoneCastSpell', spell: 'spell.fxNotCastersOwn', text: 'Whenever a player casts a spell they don’t own, that player creates a Treasure token.', do: [{ fx: 'casterTreasure' }] },
    { on: 'combatDamagePlayer', who: 'creature', if: { fx: 'foeWasHit' }, text: 'Whenever a creature deals combat damage to one of your opponents, its controller looks at the top card of that opponent’s library and exiles it face down. They may play that card for as long as it remains exiled. Mana of any type can be spent to cast a spell this way.', do: [{ fx: 'topFaceDown', arg: { hitter: true, anyMana: true } }] }] }),
  "Y'shtola Rhul": full({ triggers: [{ on: 'yourEndStep', target: 'creature.you', text: 'At the beginning of your end step, exile target creature you control, then return it to the battlefield under its owner’s control. Then if it’s the first end step of the turn, there is an additional end step after this step.', do: [{ fx: 'flickerNow' }, { fx: 'secondEnd' }] }] }),
  'Brainstealer Dragon': full({ triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, exile the top card of each opponent’s library. You may play those cards for as long as they remain exiled. If you cast a spell this way, you may spend mana as though it were mana of any color to cast it.', do: [{ fx: 'brainsteal' }] },
    { on: 'etb', who: 'permanent.you.nonland.fxFoeOwned', text: 'Whenever a nonland permanent an opponent owns enters the battlefield under your control, they lose life equal to its mana value.', do: [{ fx: 'ownerPays' }] }] }),
  'Jetmir, Nexus of Revels': plus({ static: [[6, 'trample'], [9, 'double strike']].flatMap(([n, k]) => [{ anthem: [1, 0], filter: 'creature.you', if: { control: 'creature.you', n } }, { grant: [k], filter: 'creature.you', if: { control: 'creature.you', n } }]) }),
  'Wrathful Red Dragon': full({ triggers: [{ on: 'dealtDamage', who: 'creature.you.Dragon', target: 'any.nonDragon', text: 'Whenever a Dragon you control is dealt damage, it deals that much damage to any target that isn’t a Dragon.', do: [{ raptorStrike: true }] }] }),
  'Nine-Lives Familiar': full({ entersWith: { revival: { ifCast: 8 } }, triggers: [{ on: 'dies', if: { fx: 'hadRevival' }, text: 'When this creature dies, if it had a revival counter on it, return it to the battlefield with one fewer revival counter on it at the beginning of the next end step.', do: [{ fx: 'livesAgain' }] }] }),
  'Rev, Tithe Extractor': plus({ triggers: [{ on: 'yoursHitPlayer', filter: 'creature.you', text: 'Whenever one or more creatures you control deal combat damage to a player, create a Treasure token, then look at the top card of that player’s library and exile it face down. You may cast that card for as long as it remains exiled.', do: [{ createToken: { kind: 'Treasure' } }, { fx: 'topFaceDown', arg: { castOnly: true } }] }] }),
  'Ioreth of the Healing House': plus({ activated: [{ cost: '{T}', target: 'creature.other.Legendary', count: 2, text: '{T}: Untap two other target legendary creatures.', do: [{ tap: false }] }] }),
  'Orthion, Hero of Lavabrink': full({ activated: [['{1}{R}, {T}', 1, 'Create a token that’s a copy of another target creature you control. It gains haste. Sacrifice it at the beginning of the next end step.'], ['{6}{R}{R}{R}, {T}', 5, 'Create five tokens that are copies of another target creature you control. They gain haste. Sacrifice them at the beginning of the next end step.']]
    .map(([cost, n, text]) => ({ cost, speed: 'sorcery', target: 'creature.you.other', text: `${cost}: ${text} Activate only as a sorcery.`, do: [{ copyToken: n, to: 'target', haste: true, sacAtEnd: true }] })) }),
  'Overlord of the Balemurk': full({ triggers: entersOrAttacks('Whenever this permanent enters or attacks, mill four cards, then you may return a non-Avatar creature card or a planeswalker card from your graveyard to your hand.', [{ mill: 4 }, { fx: 'balemurk' }]) }),

  // ---- artifacts and enchantments ----
  'The Regalia': plus({ triggers: [{ on: 'attacks', text: 'Whenever The Regalia attacks, reveal cards from the top of your library until you reveal a land card. Put that card onto the battlefield tapped and the rest on the bottom of your library in a random order.', do: [{ revealUntilPut: { type: 'Land', tapped: true } }] }] }),
  'Funeral Room // Awakening Hall': full({ activated: [door(0, 'Funeral Room', '{2}{B}'), door(1, 'Awakening Hall', '{6}{B}{B}')], triggers: [
    { on: 'dies', who: 'creature.you', if: { ability: { doorOpen: 0 } }, text: 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.', do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }] },
    { on: 'doorOpens', door: 1, text: 'When you unlock this door, return all creature cards from your graveyard to the battlefield.', do: [{ fx: 'allRise' }] }] }),
  'Survival of the Fittest': full({ activated: [{ cost: '{G}', discardCost: true, discardType: 'Creature', text: '{G}, Discard a creature card: Search your library for a creature card, reveal that card, put it into your hand, then shuffle.', do: [{ search: { type: 'Creature', to: 'hand' } }] }] }),
  'Season of Growth': plus({ triggers: [{ on: 'youCastSpell', spell: 'spell', if: { fx: 'aimsAtYours' }, text: 'Whenever you cast a spell that targets a creature you control, draw a card.', do: [{ draw: 1 }] }] }),
  'Fighter Class': plus({ static: [{ equipYouLess: 2, if: { level: 2 } }], triggers: [{ on: 'attacks', who: 'creature.you', if: { level: 3 }, target: 'creature', upTo: 1, text: 'Whenever a creature you control attacks, up to one target creature blocks it this combat if able.', do: [{ fx: 'blocksIt' }] }] }),
  'Chthonian Nightmare': plus({ activated: [{ cost: 'return', speed: 'sorcery', energyMv: true, sacrificeCost: 'creature.you', target: 'card.creature.yourGraveyard.fxMvInEnergy', text: 'Pay X {E}, Sacrifice a creature, Return this enchantment to its owner’s hand: Return target creature card with mana value X from your graveyard to the battlefield. Activate only as a sorcery.', do: [{ fx: 'raiseAimed' }] }] }),

  // ---- instants and sorceries ----
  'Planar Incision': full({ spell: [{ target: 'artifact|creature', text: 'Exile target artifact or creature, then return it to the battlefield under its owner’s control with a +1/+1 counter on it.', do: [{ fx: 'flickerNow', arg: { '+1/+1': 1 } }] }] }),
  Displace: full({ spell: [{ target: 'creature.you', upTo: 2, text: 'Exile up to two target creatures you control, then return those cards to the battlefield under their owner’s control.', do: [{ fx: 'flickerNow' }] }] }),
  'Final Showdown': full({ choose: 3, chooseMin: 1, modes: [
    { cost: '{1}', text: '+ {1} — All creatures lose all abilities until end of turn.', do: [{ fx: 'allPlain' }] },
    { cost: '{1}', text: '+ {1} — Choose a creature you control. It gains indestructible until end of turn.', do: [{ fx: 'lastStanding' }] },
    { cost: '{3}{W}{W}', text: '+ {3}{W}{W} — Destroy all creatures.', do: [{ destroyAll: { filter: 'creature' } }] }] }),
  "Blacksmith's Skill": full({ spell: [{ target: 'permanent', text: 'Target permanent gains hexproof and indestructible until end of turn. If it’s an artifact creature, it gets +2/+2 until end of turn.', do: [{ grantKeyword: 'hexproof' }, { grantKeyword: 'indestructible' }, { fx: 'forged' }] }] }),
  'Season of Weaving': full({ choose: 5, chooseMin: 1, repeatModes: true, pawprints: 5, modes: [
    { paw: 1, text: '{P} — Draw a card.', do: [{ draw: 1 }] },
    { paw: 2, text: '{P}{P} — Choose an artifact or creature you control. Create a token that’s a copy of it.', do: [{ fx: 'weave' }] },
    { paw: 3, text: '{P}{P}{P} — Return each nonland, nontoken permanent to its owner’s hand.', do: [{ bounceAll: 'permanent.nonland.nontoken' }] }] }),
  'Song of Totentanz': full({ spell: [{ text: 'Create X 1/1 black Rat creature tokens with “This token can’t block.” Creatures you control gain haste until end of turn.', do: [{ createToken: { ...HASTY_RAT, n: X } }, { grantKeyword: 'haste', to: 'all:creature.you' }] }] }),
  'Invert Polarity': full({ spell: [{ target: 'spell', text: 'Choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it. If you lose the flip, counter that spell.', do: [{ flipCoin: 'won' }, { takeSpell: true, ifMarked: 'won' }, { newTargets: true, ifMarked: 'won' }, { counter: 'target', ifNotMarked: 'won' }] }] }),
  'Pact of the Serpent': full({ spell: [{ target: 'player', text: 'Choose a creature type. Target player draws X cards and loses X life, where X is the number of creatures they control of the chosen type.', do: [{ fx: 'serpentPact' }] }] }),
  Delay: full({ spell: [{ target: 'spell', text: 'Counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner’s graveyard. If it doesn’t have suspend, it gains suspend.', do: [{ fx: 'delayIt', arg: 3 }] }] }),
  'Starfall Invocation': full({ gift: 'card', spell: [{ text: 'Destroy all creatures. If the gift was promised, return a creature card put into your graveyard this way to the battlefield under your control.', do: [{ giveGift: 'card' }, { fx: 'starfall' }] }] }),
  'End the Festivities': full({ spell: [{ text: 'End the Festivities deals 1 damage to each opponent and each creature and planeswalker they control.', do: [{ damage: 1, to: 'eachOpponent' }, { damageAll: 1, filter: 'creature|planeswalker.notYou' }] }] }),
};
