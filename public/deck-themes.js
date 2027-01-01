// The play styles and ready-made themes of the deck generator (server/decks/generate.js); the form lists them too, by their plain names.
// A theme is one or more tests on a card's rules text or type. It only raises a card's score: it never rules one out.

// slots are for 60 cards (lands included); generate.js scales them for Commander. creatures: how many at each mana value.
export const STYLES = {
  aggro: { name: 'Aggro', plain: 'Fast', hint: 'Cheap creatures, attack from turn one', lands: 22, cmdLands: 35, creatures: { 1: 8, 2: 9, 3: 6, 4: 3 }, roles: { removal: 8 } },
  tempo: { name: 'Tempo', plain: 'Fast and tricky', hint: 'Cheap threats, then keep them off balance', lands: 22, cmdLands: 35, creatures: { 1: 6, 2: 8, 3: 5, 4: 1 }, roles: { counter: 5, bounce: 3, removal: 4, draw: 3 } },
  midrange: { name: 'Midrange', plain: 'Balanced', hint: 'Solid creatures and removal', lands: 24, cmdLands: 37, creatures: { 1: 2, 2: 7, 3: 6, 4: 4, 5: 3 }, roles: { removal: 7, draw: 3 } },
  control: { name: 'Control', plain: 'Slow and steady', hint: 'Answer everything, win late', lands: 26, cmdLands: 38, creatures: { 2: 2, 3: 2, 4: 2, 5: 3 }, roles: { counter: 6, removal: 7, wipe: 3, draw: 6 } },
  ramp: { name: 'Ramp', plain: 'Big finishers', hint: 'Extra mana, then huge things', lands: 24, cmdLands: 38, creatures: { 2: 3, 3: 3, 4: 4, 5: 4, 6: 4 }, roles: { ramp: 8, removal: 4, draw: 3 } },
};

// text: rules text (reminder text removed, lower case); type: the type line; few: wants fewer creatures
export const THEMES = {
  tokens: { name: 'Tokens', text: /create .{0,60}\btokens?\b|creatures you control get \+|for each creature you control|\bpopulate\b/ },
  counters: { name: '+1/+1 counters', text: /\+1\/\+1 counter|\bproliferate\b/ },
  lifegain: { name: 'Life gain', text: /you gain .{0,20}life|whenever you gain life|\blifelink\b/ },
  graveyard: { name: 'Graveyard', text: /(from|in|into) (your|a) graveyard|\b(flashback|unearth|escape|dredge|delve|surveil|self-mill)\b|mills? / },
  sacrifice: { name: 'Sacrifice', text: /\bsacrifice (a|an|another|two|x) (?!land)|whenever .{0,40}(creature|permanent)s?( you control)? dies|whenever you sacrifice/ },
  artifacts: { name: 'Artifacts', text: /\bartifacts?\b(?! or enchantment)/, type: /\bArtifact\b/, few: true },
  enchantments: { name: 'Enchantments', text: /(?<!artifact or )\benchantments?\b|\bconstellation\b/, type: /\bEnchantment\b/, few: true },
  equipment: { name: 'Equipment and Auras', text: /\b(equipment|equipped|equip|auras?|attached|enchanted creature)\b/, type: /\b(Equipment|Aura)\b/ },
  spells: { name: 'Instants and sorceries', text: /instant (or|and) sorcery|\b(prowess|magecraft|storm)\b|noncreature spell/, type: /\b(Instant|Sorcery)\b/, few: true },
  flying: { name: 'Flying', text: /\bflying\b/ },
  burn: { name: 'Burn', text: /deals? (\w+|x) damage to (any target|target (player|opponent)|each (opponent|player))/, few: true },
  discard: { name: 'Discard', text: /(player|opponent)s? discards?|whenever .{0,30}discards?|reveals? their hand/ },
  mill: { name: 'Mill', text: /(player|opponent)s? mills?|cards? of their library into their graveyard/ },
  steal: { name: 'Stealing', text: /gain control of|you may (cast|play) .{0,60}(opponent|owner|that player)|exchange control/ },
  landfall: { name: 'Landfall', text: /\blandfall\b|whenever a land .{0,20}enters|additional land|search your library for .{0,40}\bland\b/ },
  blink: { name: 'Blink', text: /exile .{0,50}then return|when .{1,40}enters(?!.{0,8}tapped)/ },
  big: { name: 'Big creatures', text: /power 4 or greater|power 5 or greater|\bferocious\b/, test: (c) => Number(c.pt?.[0]) >= 5 },
  planeswalkers: { name: 'Planeswalkers', text: /\bplaneswalkers?\b(?! or)|loyalty/, type: /\bPlaneswalker\b/, few: true },
  legends: { name: 'Legends', text: /\blegendary\b|\bhistoric\b/, type: /\bLegendary\b/ },
  vehicles: { name: 'Vehicles', text: /\bvehicles?\b|\bcrew\b/, type: /\bVehicle\b/ },
};
