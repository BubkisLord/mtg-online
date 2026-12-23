// One-off cards in the decks whose words the drafter doesn't read (lane C, round 42 on). Their effects are in
// game/effects-lanec.js.
export const LANEC_SCRIPTS = {
  // the modes by X: 1, 2, 3, or 4 and more (all of them); xIn: abilities.js
  'Multiple Choice': { status: 'full', spell: [{ do: [
    { scry: 1, onlyIf: { ability: { xIn: [1, 1] } } }, { draw: 1, onlyIf: { ability: { xIn: [1, 1] } } },
    { chooseBounce: true, onlyIf: { ability: { xIn: [2, 2] } } },
    { createToken: { name: 'Elemental', pt: [4, 4], colors: ['U', 'R'], types: 'Token Creature — Elemental', keywords: [], text: '' }, onlyIf: { ability: { xIn: [3, 3] } } },
    { scry: 1, onlyIf: { ability: { xIn: [4, 99] } } }, { draw: 1, onlyIf: { ability: { xIn: [4, 99] } } },
    { chooseBounce: true, onlyIf: { ability: { xIn: [4, 99] } } },
    { createToken: { name: 'Elemental', pt: [4, 4], colors: ['U', 'R'], types: 'Token Creature — Elemental', keywords: [], text: '' }, onlyIf: { ability: { xIn: [4, 99] } } }] }] },
  'Kaza, Roil Chaser': { status: 'full', activated: [{ cost: '{T}', text: '{T}: The next instant or sorcery spell you cast this turn costs {X} less to cast, where X is the number of Wizards you control as this ability resolves.', do: [{ nextSpellLess: { count: 'permanent.you.Wizard' } }] }] },
  'Maelstrom Muse': { status: 'full', triggers: [{ on: 'attacks', text: "Whenever this creature attacks, the next instant or sorcery spell you cast this turn costs {X} less to cast, where X is this creature's power as this ability resolves.", do: [{ nextSpellLess: { power: true } }] }] },
  "Mentor's Guidance": { status: 'full', triggers: [{ on: 'castSelf', text: 'When you cast this spell, copy it if you control a planeswalker, Cleric, Druid, Shaman, Warlock, or Wizard.', do: [{ copySelfIf: ['planeswalker.you', 'creature.you.Cleric', 'creature.you.Druid', 'creature.you.Shaman', 'creature.you.Warlock', 'creature.you.Wizard'] }] }],
    spell: [{ do: [{ scry: 1 }, { draw: 1 }] }] },
  'Ascendant Spirit': { status: 'full',
    activated: [
      { cost: '{S}{S}', text: '{S}{S}: This creature becomes a Spirit Warrior with base power and toughness 2/3.', do: [{ ascend: { types: ['Spirit', 'Warrior'], pt: [2, 3] } }] },
      { cost: '{S}{S}{S}', text: '{S}{S}{S}: If this creature is a Warrior, put a flying counter on it and it becomes a Spirit Warrior Angel with base power and toughness 4/4.', do: [{ ascend: { need: 'Warrior', counters: { flying: 1 }, types: ['Spirit', 'Warrior', 'Angel'], pt: [4, 4] } }] },
      { cost: '{S}{S}{S}{S}', text: '{S}{S}{S}{S}: If this creature is an Angel, put two +1/+1 counters on it and it gains "Whenever this creature deals combat damage to a player, draw a card."', do: [{ ascend: { need: 'Angel', counters: { '+1/+1': 2 }, flag: 'ascended' } }] }],
    triggers: [{ on: 'combatDamagePlayer', if: { ability: { selfFlag: 'ascended' } }, text: 'Whenever this creature deals combat damage to a player, draw a card. (gained from its last ability)', do: [{ draw: 1 }] }] },
  // affinity for snow lands: mana.js
  'Icebreaker Kraken': { status: 'full',
    triggers: [{ on: 'etb', target: 'opponent', text: "When this creature enters, artifacts and creatures target opponent controls don't untap during that player's next untap step.", do: [{ skipNextUntap: true, to: 'theirs:artifact|creature' }] }],
    activated: [{ cost: '', sacrificeCost: 'land.you.Snow', sacrificeN: 3, bounceCost: true, text: "Return three snow lands you control to their owner's hand: Return this creature to its owner's hand.", do: [{ toHand: true, to: 'self' }] }] },
  'Dancing Sword': { status: 'full', static: [{ anthem: [2, 1], filter: 'creature.equipped' }], triggers: [{ on: 'dies', who: 'equipped', may: true, text: "When equipped creature dies, you may have this Equipment become a 2/1 Construct artifact creature with flying and ward {1}. If you do, it isn't an Equipment.", do: [{ becomesConstruct: { pt: [2, 1], keywords: ['flying', 'ward {1}'] } }] }] },
  'Florian, Voldaren Scion': { status: 'full', triggers: [{ on: 'yourPostcombatMain', text: 'At the beginning of each of your postcombat main phases, look at the top X cards of your library, where X is the total amount of life your opponents lost this turn. Exile one of those cards and put the rest on the bottom of your library in a random order. You may play the exiled card this turn.', do: [{ florianLook: true }] }] },
};
