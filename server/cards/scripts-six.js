// The last six of the 1,000 most-played Commander cards (30 Dec 2026).
const full = (s) => ({ status: 'full', ...s });

export const SIX_SCRIPTS = {
  'Opposition Agent': full({ static: [{ controlsSearches: true }] }), // zones.js searchAgent, foundMove
  'Ashaya, Soul of the Wild': full({ cdaPt: { count: 'land.you' }, static: [{ addType: 'Land', addSubtype: 'Forest', filter: 'creature.you.nontoken' }] }),
  // its mana: mana.js (`mono`)
  'Throne of Eldraine': full({ chooseColor: true, activated: [{ cost: '{3}, {T}', chosenColorOnly: true, text: '{3}, {T}: Draw two cards. Spend only mana of the chosen color to activate this ability.', do: [{ draw: 2 }] }] }),
  'Desperate Ritual': full({ splice: '{1}{R}', spell: [{ do: [{ addMana: '{R}{R}{R}' }] }] }),
  'Conduit of Worlds': full({ static: [{ playLandsFrom: 'graveyard' }], activated: [{ cost: '{T}', speed: 'sorcery', target: 'card.permanentCard.nonland.yourGraveyard',
    text: "{T}: Choose target nonland permanent card in your graveyard. If you haven't cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn. Activate only as a sorcery.",
    do: [{ castFromYard: { first: true } }] }] }),
  "Innkeeper's Talent": full({
    triggers: [{ on: 'yourCombat', target: 'creature.you', text: 'Put a +1/+1 counter on target creature you control.', do: [{ addCounter: 1 }] }],
    activated: [
      { cost: '{G}', speed: 'sorcery', activeIf: { levelIs: 1 }, activeIfText: 'it is already level 2 or higher', text: '{G}: Level 2', do: [{ levelUp: 2 }] },
      { cost: '{3}{G}', speed: 'sorcery', activeIf: { levelIs: 2 }, activeIfText: 'it needs to be level 2', text: '{3}{G}: Level 3', do: [{ levelUp: 3 }] }],
    static: [
      { grant: ['ward {1}'], filter: 'permanent.you.withCounter', if: { level: 2 } },
      { counterMore: { double: true, byYou: true }, filter: 'permanent', if: { level: 3 } }] }),
};
