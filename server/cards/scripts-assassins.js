// The Assassin's Creed cards (and the Assassins beside them) of Ezio's Brotherhood, a deck played at the table (31 Dec 2026).
// Same format as scripts.js; what's particular to one card is in game/effects-assassins.js. Tested in test/assassins.test.js.
const full = (s) => ({ status: 'full', ...s });
const ASSASSIN = { name: 'Assassin', pt: [1, 1], colors: ['B'], types: 'Token Creature — Assassin', keywords: ['menace'], text: 'Menace' };
const per = (forEach) => ({ forEach, times: 1 });
const historicBack = (on, text) => ({ ...on, target: 'card.yourGraveyard.historic', text, do: [{ toHand: true }] });
const HIT_COUNTER = { on: 'combatDamagePlayer', text: 'Whenever this creature deals combat damage to a player, you may remove a hit counter from a card that player owns in exile. If you do, draw a card and create two Treasure tokens.', do: [{ spendHitCounter: true, mark: 'paid' }, { draw: 1, ifMarked: 'paid' }, { createToken: { kind: 'Treasure', n: 2 }, ifMarked: 'paid' }] };
const partner = (name, first) => ({ on: 'etb', target: 'player', text: `Partner with ${name} (When this creature enters, target player may put ${first} into their hand from their library, then shuffle.)`, do: [{ partnerFetch: name }] });

export const ASSASSIN_SCRIPTS = {
  'Ezio, Brash Novice': full({
    triggers: [{ on: 'attacks', text: 'Whenever Ezio attacks, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'self' }] }],
    static: [{ grant: ['first strike'], filter: 'creature.self', if: { ability: { countersOnSelf: 2 } } }, { addSubtype: 'Assassin', filter: 'creature.self', if: { ability: { countersOnSelf: 2 } } }],
  }),
  "Altaïr Ibn-La'Ahad": full({ triggers: [
    { on: 'attacks', target: 'card.yourGraveyard.creature.Assassin', upTo: 1, text: "Whenever Altaïr attacks, exile up to one target Assassin creature card from your graveyard with a memory counter on it. Then for each creature card you own in exile with a memory counter on it, create a tapped and attacking token that's a copy of it. Exile those tokens at end of combat.", do: [{ exileRemembered: true }, { relive: true }] },
  ] }),
  'Adéwalé, Breaker of Chains': full({ triggers: [
    { on: 'etb', text: 'When Adéwalé enters, reveal the top six cards of your library. Put an Assassin, Pirate, or Vehicle card from among them into your hand and the rest on the bottom of your library in a random order.', do: [{ revealTake: { n: 6, types: ['Assassin', 'Pirate', 'Vehicle'] } }] },
    { on: 'combatDamagePlayer', who: 'permanent.you.Vehicle', fromGraveyard: true, text: 'Whenever a Vehicle you control deals combat damage to a player, you may return this card from your graveyard to your hand.', do: [{ mayDo: 'return this card from your graveyard to your hand', mark: 'may' }, { selfFromGraveyard: 'hand', ifMarked: 'may' }] },
  ] }),
  'Arbaaz Mir': full({ triggers: [
    { on: 'etb', who: 'permanent.you.nontoken.historic.other', orSelf: true, text: 'Whenever Arbaaz Mir or another nontoken historic permanent you control enters, Arbaaz Mir deals 1 damage to each opponent and you gain 1 life.', do: [{ damage: 1, to: 'eachOpponent' }, { gainLife: 1 }] },
  ] }),
  'Aya of Alexandria': full({ triggers: [
    { on: 'combatDamagePlayer', who: 'creature.you.historic', orSelf: 'fits', text: 'Whenever a historic creature you control deals combat damage to a player, create a 1/1 black Assassin creature token with menace.', do: [{ createToken: ASSASSIN }] },
  ] }),
  'Desmond Miles': full({
    static: [{ anthem: [per('permanent.you.other.Assassin'), 0], filter: 'creature.self' }, { anthem: [per('card.yourGraveyard.Assassin'), 0], filter: 'creature.self' }],
    triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Desmond Miles deals combat damage to a player, surveil X, where X is the amount of damage it dealt to that player.', do: [{ surveil: per('eventN') }] }],
  }),
  'Edward Kenway': full({ triggers: [
    { on: 'yourEndStep', text: 'At the beginning of your end step, create a Treasure token for each tapped Assassin, Pirate, and/or Vehicle you control.', do: [{ createToken: { kind: 'Treasure', n: per('permanent.you.tapped.Assassin/Pirate/Vehicle') } }] },
    { on: 'combatDamagePlayer', who: 'permanent.you.Vehicle', text: "Whenever a Vehicle you control deals combat damage to a player, look at the top card of that player's library, then exile it face down. You may play that card for as long as it remains exiled.", do: [{ plunderTop: true }] },
  ] }),
  'Eivor, Wolf-Kissed': full({ triggers: [
    { on: 'combatDamagePlayer', text: 'Whenever Eivor deals combat damage to a player, you mill that many cards. You may put a Saga card and/or a land card from among them onto the battlefield.', do: [{ millSagaLand: per('eventN') }] },
  ] }),
  'Evie Frye': full({ triggers: [partner('Jacob Frye', 'Jacob')], activated: [
    { cost: '{1}, {T}', text: "{1}, {T}: Draw a card, then discard a card. When you discard a creature card this way, target creature you control can't be blocked this turn.", do: [{ draw: 1 }, { discardForStealth: true }] },
  ] }),
  'Jacob Frye': full({ triggers: [partner('Evie Frye', 'Evie'),
    { on: 'yoursHitPlayer', filter: 'permanent.you.Assassin', target: 'card.yourGraveyard.Assassin or card.yourGraveyard.withFreerunning', upTo: 1, text: 'Whenever one or more Assassins you control deal combat damage to a player, exile up to one target Assassin card or card with freerunning from your graveyard. If you do, copy it. You may cast the copy.', do: [{ exileCastCopy: true }] },
  ] }),
  'Layla Hassan': full({ triggers: [
    historicBack({ on: 'etb' }, 'When Layla Hassan enters, return target historic card from your graveyard to your hand.'),
    historicBack({ on: 'yoursHitPlayer', filter: 'permanent.you.Assassin' }, 'Whenever one or more Assassins you control deal combat damage to a player, return target historic card from your graveyard to your hand.'),
  ] }),
  // offField: "The same is true for creature spells you control and creature cards you own that aren't on the battlefield." (targets-filter.js)
  'Roshan, Hidden Magister': full({
    static: [{ addSubtype: 'Assassin', filter: 'creature.you.other', offField: true }, { faceDownHas: 'menace' }],
    triggers: [{ on: 'yoursTurnedFaceUp', text: 'Whenever a permanent you control is turned face up, you draw a card and you lose 1 life.', do: [{ draw: 1 }, { loseLife: 1, to: 'you' }] }],
  }),
  'Shao Jun': full({
    static: [{ grant: ['flying', 'first strike'], filter: 'creature.self', if: { yourTurn: true } }],
    activated: [{ cost: '', tapCost: { filter: 'artifact.you.untapped', n: 2 }, text: 'Rope Dart — Tap two untapped artifacts you control: Shao Jun deals 1 damage to each opponent.', do: [{ damage: 1, to: 'eachOpponent' }] }],
  }),
  'Shaun & Rebecca, Agents': full({ triggers: [
    { on: 'etb', text: 'When Shaun & Rebecca enters, search your graveyard, hand, and library for a card named The Animus and put it onto the battlefield, then shuffle.', do: [{ searchZones: { name: 'The Animus', zones: ['graveyard', 'hand', 'library'], to: 'battlefield' } }] },
    { on: 'tappedForMana', text: 'When you do, mill two cards.', do: [{ mill: 2, to: 'you' }] },
  ] }),
  'Etrata, the Silencer': full({
    static: [{ grant: ['unblockable'], filter: 'creature.self' }],
    triggers: [{ on: 'combatDamagePlayer', target: 'creature.eventPlayers', text: "Whenever Etrata deals combat damage to a player, exile target creature that player controls and put a hit counter on that card. That player loses the game if they own three or more exiled cards with hit counters on them. Etrata's owner shuffles Etrata into their library.", do: [{ silence3: true }] }],
  }),
  // (a static's grant leaves out its own source, so she has her own copy of it)
  'Mari, the Killing Quill': full({
    static: [{ grant: ['deathtouch'], filter: 'creature.you.Assassin/Mercenary/Rogue' }, { grantTriggers: [HIT_COUNTER], filter: 'creature.you.Assassin/Mercenary/Rogue' }],
    triggers: [{ on: 'dies', who: 'creature.notYou', text: 'Whenever a creature an opponent controls dies, exile it with a hit counter on it.', do: [{ exileDiedHit: true }] }, HIT_COUNTER],
  }),
  'Olivia, Opulent Outlaw': full({
    triggers: [{ on: 'yoursHitPlayer', filter: 'permanent.you.Assassin/Mercenary/Pirate/Rogue/Warlock', text: 'Whenever one or more outlaws you control deal combat damage to a player, create a Treasure token.', do: [{ createToken: { kind: 'Treasure' } }] }],
    activated: [{ cost: '{3}', sacrificeCost: 'permanent.you.Treasure', sacrificeN: 2, speed: 'sorcery', text: '{3}, Sacrifice two Treasures: Put two +1/+1 counters on each creature you control. Activate only as a sorcery.', do: [{ addCounter: 2, to: 'all:creature.you' }] }],
  }),
  'Queen Marchesa': full({ triggers: [
    { on: 'etb', text: 'When Queen Marchesa enters, you become the monarch.', do: [{ monarch: true }] },
    { on: 'yourUpkeep', if: { ability: { opponentIsMonarch: true } }, text: 'At the beginning of your upkeep, if an opponent is the monarch, create a 1/1 black Assassin creature token with deathtouch and haste.', do: [{ createToken: { ...ASSASSIN, keywords: ['deathtouch', 'haste'], text: 'Deathtouch, haste' } }] },
  ] }),
  'Ramses, Assassin Lord': full({
    static: [{ anthem: [1, 1], filter: 'creature.you.other.Assassin' }],
    triggers: [{ on: 'opponentLoses', if: { ability: { assassinAttackedThem: true } }, text: 'Whenever a player loses the game, if they were attacked this turn by an Assassin you controlled, you win the game.', do: [{ winGame: true }] }],
  }),
  'The Animus': full({
    triggers: [{ on: 'yourEndStep', target: 'card.creature.legendary', upTo: 1, text: 'At the beginning of your end step, exile up to one target legendary creature card from a graveyard with a memory counter on it.', do: [{ exileRemembered: true }] }],
    activated: [{ cost: '{T}', speed: 'sorcery', target: 'creature.you.legendary', target2: 'exiled.creature.counter-memory', text: '{T}: Until your next turn, target legendary creature you control becomes a copy of target creature card in exile with a memory counter on it. Activate only as a sorcery.', do: [{ becomeCopy: { until: 'yourTurn' }, to: 'target1', of: 'target2' }] }],
  }),
  'The Revelations of Ezio': full({ entersWith: { lore: 1 }, saga: { last: 3 }, triggers: [
    { on: 'chapter', chapter: 1, target: 'creature.notYou.tapped', text: 'I — Destroy target tapped creature an opponent controls.', do: [{ destroy: true }] },
    { on: 'chapter', chapter: 2, text: 'II — Whenever an Assassin you control attacks this turn, put a +1/+1 counter on it.', do: [{ emblemThisTurn: { text: 'Whenever an Assassin you control attacks this turn, put a +1/+1 counter on it.', triggers: [{ on: 'attacks', who: 'permanent.you.Assassin', text: 'Whenever an Assassin you control attacks this turn, put a +1/+1 counter on it.', do: [{ addCounter: 1, to: 'eventObject' }] }] } }] },
    { on: 'chapter', chapter: 3, target: 'card.yourGraveyard.creature.Assassin', text: 'III — Return target Assassin creature card from your graveyard to the battlefield with an additional +1/+1 counter on it.', do: [{ reanimate: { counter: 1 } }] },
  ] }),
  'Viewpoint Synchronization': full({ spell: [{ text: 'Search your library for up to three basic land cards and reveal them. Put two of them onto the battlefield tapped and the other into your hand, then shuffle.', do: [{ search: { type: 'Basic Land', n: 3, to: ['battlefield', 'battlefield', 'hand'], tapped: true } }] }] }),
  'Overpowering Attack': full({ spell: [{ text: "Untap all creatures you control that attacked this turn. If it's your main phase, there is an additional combat phase after this phase, followed by an additional main phase.", do: [{ untapAll: 'creature.you.attackedThisTurn' }, { extraCombat: { n: 1, main: true }, onlyIf: { mainPhase: true } }] }] }),
  'Auditore Ambush': full({ choose: 2, chooseMin: 1, modes: [
    { target: 'creature', text: "Return target creature to its owner's hand", do: [{ toHand: true }] },
    { target: 'player', text: 'Target player searches their library and/or graveyard for a card named Ezio, Blade of Vengeance, reveals it, and puts it into their hand', do: [{ searchZones: { name: 'Ezio, Blade of Vengeance', zones: ['graveyard', 'library'], to: 'hand' }, to: 'target' }] },
  ] }),
  // looked at before the target dies: another creature
  'Chain Assassination': full({ spell: [{ target: 'creature', text: 'Destroy target creature. If another creature died this turn, draw a card.', do: [{ markIf: 'morbid' }, { destroy: true }, { draw: 1, ifMarked: 'instead' }] }] }),
  // its mana: read from the text (mana.js)
  'Brotherhood Headquarters': full({}),
  'Abstergo Entertainment': full({ activated: [
    { cost: '{1}, {T}', text: '{1}, {T}: Add one mana of any color.', do: [{ addManaCombo: { n: 1 } }] },
    { cost: '{3}, {T}, exile', target: 'card.yourGraveyard.historic', upTo: 1, text: '{3}, {T}, Exile Abstergo Entertainment: Return up to one target historic card from your graveyard to your hand, then exile all graveyards.', do: [{ toHand: true }, { exileAllGraveyards: true }] },
  ] }),
  'Ratonhnhaké꞉ton': full({
    static: [{ grant: ['hexproof', 'unblockable'], filter: 'creature.self', if: { ability: { dealtNoDamageYet: true } } }],
    triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Ratonhnhaké꞉ton deals combat damage to a player, create a 1/1 black Assassin creature token with menace. When you do, return target Equipment card from your graveyard to the battlefield, then attach it to that token.', do: [{ createToken: ASSASSIN }, { armCreated: true }] }],
  }),
  'Ezio Auditore da Firenze': full({
    static: [{ assassinFreerunning: '{B}{B}' }],
    triggers: [{ on: 'combatDamagePlayer', text: 'Whenever Ezio deals combat damage to a player, you may pay {W}{U}{B}{R}{G} if that player has 10 or less life. When you do, that player loses the game.', do: [
      { mayPay: '{W}{U}{B}{R}{G}', mark: 'paid', onlyIf: { ability: { hitLifeAtMost: 10 } } },
      { reflex: { text: 'When you do, that player loses the game.', do: [{ loseGame: true, to: 'eventPlayer' }] }, ifMarked: 'paid' },
    ] }],
  }),
};
