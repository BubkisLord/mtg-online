// The keyword registry (DESIGN.md "Card scripting"). One entry per keyword the engine knows: where
// its rules live and the glossary entry right-click shows (public/glossary-data.js; a test checks
// every entry here has one, so the registry and the glossary can't disagree).
//
//   rules: 'combat' (combat.js) · 'targeting' (targets.js) · 'casting' (mana.js / sandbox.js cast) ·
//          'sba' (triggers.js state-based actions) · 'damage' (effects.js and combat.js) ·
//          'trigger' / 'activated' (the triggers or activated abilities below) · 'condition' (an
//          ability word that scripts test with `if`)
//   triggers: [trigger defs]  added to every permanent with the keyword (DESIGN.md trigger format)
//   activated(text) -> def | [def]   abilities read from the card's text (equip's cost)
//   alt(text) -> { cost }   an alternative cost to cast the card, read from its text
export const KEYWORDS = {
  flying: { glossary: 'flying', rules: 'combat' },
  reach: { glossary: 'reach', rules: 'combat' },
  'first strike': { glossary: 'first strike', rules: 'combat' },
  'double strike': { glossary: 'double strike', rules: 'combat' },
  deathtouch: { glossary: 'deathtouch', rules: 'damage' },
  lifelink: { glossary: 'lifelink', rules: 'damage' },
  trample: { glossary: 'trample', rules: 'combat' },
  vigilance: { glossary: 'vigilance', rules: 'combat' },
  haste: { glossary: 'haste', rules: 'combat' },
  menace: { glossary: 'menace', rules: 'combat' },
  defender: { glossary: 'defender', rules: 'combat' },
  fear: { glossary: 'fear', rules: 'combat' },
  intimidate: { glossary: 'intimidate', rules: 'combat' },
  hexproof: { glossary: 'hexproof', rules: 'targeting' },
  shroud: { glossary: 'shroud', rules: 'targeting' },
  indestructible: { glossary: 'indestructible', rules: 'sba' },
  flash: { glossary: 'flash', rules: 'casting' },
  prowess: {
    glossary: 'prowess', rules: 'trigger',
    triggers: [{ on: 'youCastNoncreature', text: 'Prowess: +1/+1 until end of turn.', do: [{ pump: [1, 1], to: 'self' }] }],
  },
  ward: {
    glossary: 'ward', rules: 'trigger',
    triggers: [{ on: 'becomesTargetOfOpponent', text: 'Ward: counter it unless its controller pays.', do: [{ ward: true }] }],
  },
  undying: {
    glossary: 'undying', rules: 'trigger',
    dies: [{ on: 'dies', if: 'noPlusCounters', text: 'Undying: it returns with a +1/+1 counter.', do: [{ returnFromGraveyard: '+1/+1' }] }],
  },
  persist: {
    glossary: 'persist', rules: 'trigger',
    dies: [{ on: 'dies', if: 'noMinusCounters', text: 'Persist: it returns with a -1/-1 counter.', do: [{ returnFromGraveyard: '-1/-1' }] }],
  },
  equip: {
    glossary: 'equip', rules: 'activated',
    activated: (text) => {
      const m = /^Equip(?: [^{\n]*)?((?:\{[^}]+\})+)/m.exec(text || '');
      return m ? { cost: m[1], speed: 'sorcery', equip: true, target: 'creature.you', text: `Equip ${m[1]}`, do: [{ attach: true }] } : null;
    },
  },
  flashback: { glossary: 'flashback', rules: 'casting', alt: (text) => altCost(text, 'Flashback'), from: 'graveyard' },
  evoke: { glossary: 'evoke', rules: 'casting', alt: (text) => altCost(text, 'Evoke') },
  spectacle: { glossary: 'spectacle', rules: 'casting', alt: (text) => altCost(text, 'Spectacle'), if: 'opponentLostLife' },
  morbid: { glossary: 'morbid', rules: 'condition' },
  landfall: { glossary: 'landfall', rules: 'condition' },
  scry: { glossary: 'scry', rules: 'action' },
};

function altCost(text, word) {
  const m = new RegExp(`^${word}[ —]*((?:\\{[^}]+\\})+)`, 'm').exec(text || '');
  return m ? { cost: m[1] } : null;
}

export const keywordNames = () => Object.keys(KEYWORDS);
