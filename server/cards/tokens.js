// Predefined tokens (the ones card text names without spelling out): what they are and the script
// that runs their abilities. createToken({ kind: 'Treasure' }) makes one; a token's script lives on
// the object (o.token.script), so scriptOf, statics and triggers find it like a card's.
export const TOKENS = {
  Treasure: {
    types: 'Token Artifact — Treasure', text: '{T}, Sacrifice this token: Add one mana of any color.',
    script: { manaSac: { tap: true } },
  },
  Gold: {
    types: 'Token Artifact — Gold', text: 'Sacrifice this token: Add one mana of any color.',
    script: { manaSac: { tap: false } },
  },
  Food: {
    types: 'Token Artifact — Food', text: '{2}, {T}, Sacrifice this token: You gain 3 life.',
    script: { activated: [{ cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice: You gain 3 life.', do: [{ gainLife: 3 }] }] },
  },
  Map: {
    types: 'Token Artifact — Map', text: '{1}, {T}, Sacrifice this token: Target creature you control explores. Activate only as a sorcery.',
    script: { activated: [{ cost: '{1}, {T}, sacrifice', speed: 'sorcery', target: 'creature.you', text: '{1}, {T}, Sacrifice: Target creature you control explores.', do: [{ explore: true }] }] },
  },
  Lander: {
    types: 'Token Artifact — Lander', text: '{2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
    script: { activated: [{ cost: '{2}, {T}, sacrifice', text: '{2}, {T}, Sacrifice: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', do: [{ search: { type: 'Basic Land', to: 'battlefield', tapped: true } }] }] },
  },
  // Incubate: comes with N +1/+1 counters; the {2} turns it over (game/effects-more.js)
  Incubator: {
    types: 'Token Artifact — Incubator', text: '{2}: Transform this token. (It becomes a 0/0 Phyrexian artifact creature.)',
    script: { activated: [{ cost: '{2}', text: '{2}: Transform this token.', do: [{ hatch: true }] }] },
  },
  Blood: {
    types: 'Token Artifact — Blood', text: '{1}, {T}, Discard a card, Sacrifice this token: Draw a card.',
    script: { activated: [{ cost: '{1}, {T}, sacrifice', discardCost: 1, text: '{1}, {T}, Discard a card, Sacrifice: Draw a card.', do: [{ draw: 1 }] }] },
  },
  Junk: {
    types: 'Token Artifact — Junk', text: '{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.',
    script: { activated: [{ cost: '{T}, sacrifice', speed: 'sorcery', text: '{T}, Sacrifice: Exile the top card of your library; you may play it this turn.', do: [{ impulse: 1 }] }] },
  },
  Powerstone: {
    types: 'Token Artifact — Powerstone', text: "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.",
    script: { manaOnlyArtifact: true },
  },
  Vibranium: {
    types: 'Token Artifact — Vibranium', text: "Indestructible\n{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.", keywords: ['indestructible'],
    script: { manaOnlyArtifact: true },
  },
  Mutagen: {
    types: 'Token Artifact — Mutagen', text: '{1}, {T}, Sacrifice this token: Put a +1/+1 counter on target creature. Activate only as a sorcery.',
    script: { activated: [{ cost: '{1}, {T}, sacrifice', speed: 'sorcery', target: 'creature', text: '{1}, {T}, Sacrifice: Put a +1/+1 counter on target creature.', do: [{ addCounter: 1 }] }] },
  },
  Shard: {
    types: 'Token Enchantment — Shard', text: '{2}, Sacrifice this token: Scry 1, then draw a card.',
    script: { activated: [{ cost: '{2}, sacrifice', text: '{2}, Sacrifice: Scry 1, then draw a card.', do: [{ scry: 1 }, { draw: 1 }] }] },
  },
  Clue: {
    types: 'Token Artifact — Clue', text: '{2}, Sacrifice this token: Draw a card.',
    script: { activated: [{ cost: '{2}, sacrifice', text: '{2}, Sacrifice: Draw a card.', do: [{ draw: 1 }] }] },
  },
  // Roles (rule 111.10i): Aura tokens. A creature keeps only the newest Role each player controls on it (effects-lanec.js role)
  'Cursed Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature has base power and toughness 1/1.', script: { aura: 'creature', static: [{ basePt: [1, 1], filter: 'creature.enchanted' }] } },
  'Monster Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature gets +1/+1 and has trample.', script: { aura: 'creature', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }, { grant: ['trample'], filter: 'creature.enchanted' }] } },
  'Royal Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature gets +1/+1 and has ward {1}.', script: { aura: 'creature', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }, { grant: ['ward {1}'], filter: 'creature.enchanted' }] } },
  'Sorcerer Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature gets +1/+1 and has "Whenever this creature attacks, scry 1."', script: { aura: 'creature', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }, { grantTriggers: [{ on: 'attacks', do: [{ scry: 1 }], text: 'Whenever this creature attacks, scry 1.' }], filter: 'creature.enchanted' }] } },
  'Virtuous Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature gets +1/+1 for each enchantment you control.', script: { aura: 'creature', static: [{ anthem: [{ forEach: 'enchantment.you', times: 1 }, { forEach: 'enchantment.you', times: 1 }], filter: 'creature.enchanted' }] } },
  'Wicked Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature gets +1/+1.\nWhen this Aura is put into a graveyard from the battlefield, each opponent loses 1 life.', script: { aura: 'creature', static: [{ anthem: [1, 1], filter: 'creature.enchanted' }], triggers: [{ on: 'putIntoGraveyard', text: 'When this Aura is put into a graveyard from the battlefield, each opponent loses 1 life.', do: [{ loseLife: 1, to: 'eachOpponent' }] }] } },
  'Young Hero Role': { types: 'Token Enchantment — Aura Role', text: 'Enchant creature\nEnchanted creature has "Whenever this creature attacks, if its toughness is 3 or less, put a +1/+1 counter on it."', script: { aura: 'creature', static: [{ grantTriggers: [{ on: 'attacks', do: [{ youngHero: true }], text: 'Whenever this creature attacks, if its toughness is 3 or less, put a +1/+1 counter on it.' }], filter: 'creature.enchanted' }] } },
};

// The full spec for createToken: a predefined kind filled in, or the spec as given.
export function tokenSpec(spec) {
  const base = spec.kind ? TOKENS[spec.kind] : null;
  if (spec.kind && !base) throw new Error(`Unknown token ${spec.kind}`);
  return base ? { name: spec.kind, colors: [], pt: null, keywords: [], ...base, ...spec } : spec;
}
