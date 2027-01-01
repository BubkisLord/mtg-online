// The rules wiki: articles that sit beside the keyword glossary (glossary-data.js) and the tutorials
// (tutorial-data.js), plus the search that runs across all three. Opened with Ctrl+K (wiki.js).
//
//   ARTICLES: [{ id, title, kind, aliases, summary, body: [block], related: [id] }]
//   searchWiki(query, { limit })  ranked hits across articles, glossary terms and tutorials
//   resolveLink(id)               { type: 'article' | 'term' | 'tutorial', entry } or null
//   browse(kind)                  every entry of one kind, for the empty-search category lists
//   KINDS                         label and order of each kind
//
// Body blocks (shared with the tutorials, drawn by wiki.js):
//   'text'                              a paragraph
//   { h: 'Heading' }                    a small heading
//   { list: ['…'] } / { steps: ['…'] }  bullets / numbered steps
//   { tip: '…' }                        a highlighted aside
//   { cards: ['Card name'] }            a row of real cards (looked up by name)
//   { keys: [['Ctrl+K', 'what it does']] }
//   { table: { head: ['…'], rows: [['…']] } }
// Inline: **bold**, `key`, {R} mana symbols, [[id]] or [[id|shown]] for a wiki link (an article id,
// a glossary term or tutorial:<id>), [[card:Name]] or [[card:Name|shown]] for a card.
//
// All text is our own words, written for this table; rule numbers are left to the glossary.
// No DOM here: the node tests import this module.

import { GLOSSARY, findTerm, normTerm, TERM_PATTERN } from './glossary-data.js';
import { TUTORIALS } from './tutorial-data.js';

export const KINDS = {
  tutorial: { label: 'Guide', plural: 'Guides' },
  keyword: { label: 'Keyword ability', plural: 'Keyword abilities' },
  action: { label: 'Keyword action', plural: 'Keyword actions' },
  game: { label: 'Game term', plural: 'Game terms' },
  type: { label: 'Card type', plural: 'Card types' },
  turn: { label: 'Turn structure', plural: 'Turn structure' },
  zone: { label: 'Zone', plural: 'Zones' },
  effect: { label: 'Effect', plural: 'Common effects' },
  mode: { label: 'Game mode', plural: 'Game modes' },
  app: { label: 'Using the table', plural: 'Using the table' },
};

export const ARTICLES = [
  // ── Card types ───────────────────────────────────────────────────────────────────────────
  { id: 'card types', title: 'Card types', kind: 'type', aliases: ['types', 'type line', 'card type'],
    summary: 'Every card has one or more types, printed on its type line. The type says what the card is and when you can play it.',
    body: [
      'The line across the middle of a card is the type line. Left of the dash are the card\'s **types** (and supertypes such as Legendary); right of the dash are its **subtypes** (Goblin, Aura, Equipment, Forest…).',
      { table: { head: ['Type', 'Stays on the battlefield?', 'When you can play it'], rows: [
        ['[[land]]', 'Yes', 'Your main phase, empty stack, one per turn'],
        ['[[creature]]', 'Yes', 'Your main phase, empty stack'],
        ['[[artifact]]', 'Yes', 'Your main phase, empty stack'],
        ['[[enchantment]]', 'Yes', 'Your main phase, empty stack'],
        ['[[planeswalker]]', 'Yes', 'Your main phase, empty stack'],
        ['[[battle]]', 'Yes', 'Your main phase, empty stack'],
        ['[[instant]]', 'No, it resolves and goes to the graveyard', 'Any time you could respond'],
        ['[[sorcery]]', 'No, it resolves and goes to the graveyard', 'Your main phase, empty stack'],
      ] } },
      'Cards that stay on the battlefield are called [[permanent|permanents]]. Instants and sorceries are one-shot spells. [[flash]] lets a permanent be cast at instant speed.',
      'A card can have more than one type: an artifact creature is both, so anything that affects artifacts or creatures affects it.',
    ],
    related: ['creature', 'land', 'artifact', 'enchantment', 'planeswalker', 'battle', 'kindred', 'legendary', 'tutorial:deep-types'] },
  { id: 'creature', title: 'Creature', kind: 'type', aliases: ['creatures', 'creature card', 'power', 'toughness', 'p/t'],
    summary: 'Creatures attack and block. The two numbers in the corner are power (damage it deals) and toughness (damage it can take).',
    body: [
      'A creature with power 3 and toughness 2 is written 3/2. In combat it deals 3 damage and is destroyed once it has taken 2 or more damage in the same turn. Damage wears off at the end of each turn.',
      'A creature can\'t attack, or use abilities with {T} in the cost, unless you\'ve controlled it since the start of your turn. That\'s [[summoning sickness]]; [[haste]] ignores it.',
      'Creatures have subtypes after the dash (Elf Warrior, Dragon). Those matter for cards like "Elves you control get +1/+1".',
      { cards: ['Grizzly Bears', 'Serra Angel'] },
    ],
    related: ['attack', 'block', 'combat phase', 'summoning sickness', '+1/+1 counter', 'creature types'] },
  { id: 'land', title: 'Land', kind: 'type', aliases: ['lands', 'land drop', 'basic lands'],
    summary: 'Lands make the mana you spend on everything else. You may play one land a turn, in your main phase.',
    body: [
      'Playing a land is not casting a spell: it never uses the stack and nobody can respond to it. You get one land drop per turn, on your own turn, in a main phase, while the stack is empty.',
      'Most lands tap for mana: the five [[basic land|basic lands]] make one mana each of their colour. Other lands make two colours, enter tapped, or have abilities of their own.',
      'Some effects put lands onto the battlefield (a ramp spell searching your library, for example). That doesn\'t use your land drop.',
      { cards: ['Forest', 'Command Tower'] },
    ],
    related: ['mana', 'basic land', 'landfall', 'ramp'] },
  { id: 'basic land', title: 'Basic land', kind: 'type', aliases: ['basic', 'basics', 'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'],
    summary: 'Plains, Island, Swamp, Mountain and Forest. Each taps for one mana of its colour, and a deck may hold any number of them.',
    body: [
      { table: { head: ['Land', 'Makes'], rows: [['Plains', '{W} white'], ['Island', '{U} blue'], ['Swamp', '{B} black'], ['Mountain', '{R} red'], ['Forest', '{G} green'], ['Wastes', '{C} colourless']] } },
      'The four-copy limit (and Commander\'s one-copy limit) never applies to basic lands.',
      'Some nonbasic lands have basic land types too (a "Forest Island" taps for either). Cards that look for "a Forest card" can find those.',
    ],
    related: ['land', 'colours', 'mana'] },
  { id: 'artifact', title: 'Artifact', kind: 'type', aliases: ['artifacts', 'artefact'],
    summary: 'Artifacts are colourless-feeling magical objects: mana rocks, equipment, vehicles, and tokens like Treasure.',
    body: [
      'An artifact is a permanent that stays on the battlefield. Many are colourless and fit in any deck; some have coloured costs.',
      'Common kinds: mana rocks that tap for mana ([[card:Sol Ring]], [[card:Arcane Signet]]), [[equipment]] that you attach to creatures, [[vehicle|vehicles]] that become creatures when crewed, and artifact tokens such as [[treasure|Treasure]], [[food|Food]] and [[clue|Clues]].',
      'An artifact creature is both an artifact and a creature, so artifact removal can hit it.',
    ],
    related: ['equipment', 'vehicle', 'treasure', 'improvise', 'affinity'] },
  { id: 'enchantment', title: 'Enchantment', kind: 'type', aliases: ['enchantments'],
    summary: 'Enchantments are lasting magical effects. Some sit on the battlefield by themselves; Auras attach to something.',
    body: [
      'An enchantment stays on the battlefield and usually has a static or triggered ability that keeps working while it\'s there.',
      'An [[aura]] enchants a permanent or player and affects what it\'s attached to. A [[saga]] tells a story over a few turns. Some enchantments are also creatures.',
      { cards: ['Pacifism'] },
    ],
    related: ['aura', 'saga', 'static ability'] },
  { id: 'planeswalker', title: 'Planeswalker', kind: 'type', aliases: ['planeswalkers', 'walker', 'loyalty ability', 'loyalty abilities'],
    summary: 'Planeswalkers are powerful allies with loyalty. Once per turn you may use one of their loyalty abilities.',
    body: [
      'A planeswalker enters with the [[loyalty]] printed in its corner. Each loyalty ability has a cost like [+1] or [−3]: add or remove that many loyalty counters to use it.',
      'You may use one loyalty ability per planeswalker per turn, in your main phase with an empty stack (sorcery speed).',
      'Opponents can attack your planeswalkers with creatures, or burn them with spells that hit "any target". Damage to a planeswalker removes that many loyalty counters; at 0 loyalty it goes to the graveyard.',
    ],
    related: ['loyalty', 'attack', 'counters'] },
  { id: 'battle', title: 'Battle', kind: 'type', aliases: ['battles', 'siege', 'defense'],
    summary: 'Battles are permanents you attack to win. A Siege is protected by an opponent; defeat it and you usually get its back face.',
    body: [
      'A battle enters with defense counters equal to the number in its corner. For a Siege, you pick an opponent to protect it.',
      'Anyone other than its protector can attack it. Each point of damage removes a defense counter, and at 0 it is defeated: you usually cast its other face for free.',
      'The protector can block creatures attacking the battle, just like defending a planeswalker.',
    ],
    related: ['attack', 'double-faced card'] },
  { id: 'kindred', title: 'Kindred (tribal)', kind: 'type', aliases: ['tribal'],
    summary: 'A Kindred card is a non-creature card with creature types, so "Elf" cards and effects count it.',
    body: [
      'A Kindred instant with the subtype Goblin is still an instant, but anything that cares about Goblins (a search, a cost reduction) sees it as a Goblin card. Older cards say "Tribal" instead; it means the same.',
    ],
    related: ['card types', 'creature types'] },
  { id: 'legendary', title: 'Legendary', kind: 'type', aliases: ['legend', 'legends', 'supertype', 'supertypes'],
    summary: 'A supertype for unique things. You can\'t control two legendary permanents with the same name.',
    body: [
      'If you end up with two legendary permanents with the same name, you keep one and put the other into your graveyard. That is the [[legend rule]]. Your opponent\'s copy doesn\'t count against yours.',
      'In Commander, your commander must be a legendary creature (or a card that says it can be your commander).',
      'Other supertypes are [[basic land|Basic]], [[snow|Snow]] and World. They don\'t change how the card is played.',
    ],
    related: ['legend rule', 'commander mode'] },
  { id: 'snow', title: 'Snow', kind: 'type', aliases: ['snow land', 'snow mana', '{s}'],
    summary: 'A supertype. Mana from a snow permanent is snow mana, which some cards ask for with the {S} symbol.',
    body: ['Snow-Covered Forest is a basic land that is also snow. It plays exactly like a Forest unless another card cares about snow.'],
    related: ['legendary', 'basic land'] },
  { id: 'creature types', title: 'Subtypes and creature types', kind: 'type', aliases: ['subtype', 'subtypes', 'creature type', 'tribe'],
    summary: 'The words after the dash on the type line. For creatures they\'re races and classes (Elf, Wizard); for other cards they\'re kinds (Aura, Equipment, Forest).',
    body: [
      'Creature types matter for "lord" effects ("Other Zombies you control get +1/+1") and for searches. A creature with [[changeling]] has every creature type.',
      'Artifact subtypes include Equipment, Vehicle, Treasure, Food and Clue. Enchantment subtypes include Aura, Saga, Class, Case and Room. Land subtypes include the basic land types (Plains, Island…) and Gates.',
    ],
    related: ['card types', 'kindred', 'changeling'] },
  { id: 'aura', title: 'Aura', kind: 'type', aliases: ['auras', 'enchant creature'],
    summary: 'An enchantment that attaches to something as it resolves. It says what it can enchant.',
    body: [
      'You cast an Aura targeting what it will enchant ("Enchant creature"). If the target is gone when it resolves, the Aura goes to the graveyard.',
      'If the enchanted permanent leaves the battlefield, the Aura is put into its owner\'s graveyard. Removing your creature with an Aura on it costs you both cards, which is the risk of Auras.',
      { cards: ['Pacifism', 'Rancor'] },
    ],
    related: ['enchantment', 'enchant', 'attach'] },
  { id: 'equipment', title: 'Equipment', kind: 'type', aliases: ['equipped', 'equip cost'],
    summary: 'An artifact you attach to your creatures with its equip ability. It stays behind when the creature dies.',
    body: [
      'Equipment enters unattached. Pay its [[equip]] cost (sorcery speed) to attach it to a creature you control. You can move it later by paying again.',
      'When the equipped creature leaves, the Equipment stays on the battlefield, unattached, ready for the next one.',
      { cards: ['Bonesplitter'] },
      { tip: 'On this table you can drag Equipment onto a creature to equip it; the table pays the cost.' },
    ],
    related: ['artifact', 'equip', 'living weapon'] },
  { id: 'vehicle', title: 'Vehicle', kind: 'type', aliases: ['vehicles', 'crewed'],
    summary: 'An artifact that becomes an artifact creature until end of turn when you crew it by tapping creatures.',
    body: [
      'A Vehicle isn\'t a creature on its own. [[crew]] N: tap any number of untapped creatures you control with total power N or more, and it becomes a creature this turn, able to attack and block.',
      'Crewing doesn\'t care about summoning sickness, so a creature cast this turn can crew.',
      { cards: ['Smuggler\'s Copter'] },
    ],
    related: ['artifact', 'crew'] },
  { id: 'saga', title: 'Saga', kind: 'type', aliases: ['sagas', 'chapter', 'lore counter'],
    summary: 'An enchantment that tells a story in chapters, one chapter per turn, then is sacrificed.',
    body: [
      'A Saga enters with a lore counter and does chapter I. After your draw step each turn it gets another lore counter and does the next chapter. After the last chapter it is sacrificed.',
      { cards: ['History of Benalia'] },
    ],
    related: ['enchantment', 'counters'] },
  { id: 'adventure', title: 'Adventures', kind: 'type', aliases: ['adventurer', 'on an adventure'],
    summary: 'A creature with a small spell attached. Cast the spell first, then cast the creature later from exile.',
    body: [
      'Cast the Adventure half (an instant or sorcery) and it goes to exile instead of the graveyard. Later you can cast the creature from exile. Two cards\' worth from one.',
      'You can also just cast the creature half from your hand and skip the Adventure.',
    ],
    related: ['split card', 'exile zone'] },
  { id: 'split card', title: 'Split cards and other two-part cards', kind: 'type', aliases: ['split cards', 'fuse', 'aftermath', 'modal double-faced', 'mdfc'],
    summary: 'Some cards have two halves or two faces. You usually pick one to cast.',
    body: [
      '**Split cards** print two small spells side by side; you cast one of them. **Double-faced cards** have a back face; some transform, others ([[double-faced card|modal double-faced cards]]) let you choose which face to play.',
      'While a split card is in your hand or library, its mana value is the total of both halves.',
    ],
    related: ['double-faced card', 'adventure', 'transform'] },

  // ── Colours and mana ─────────────────────────────────────────────────────────────────────
  { id: 'colours', title: 'The five colours', kind: 'type', aliases: ['colors', 'colour', 'color', 'white', 'blue', 'black', 'red', 'green', 'colorless', 'colourless', 'multicolour', 'multicolor', 'gold card'],
    summary: 'White, blue, black, red and green each have their own style. A card\'s colour comes from the mana symbols in its cost.',
    body: [
      { table: { head: ['Colour', 'Symbol', 'Good at'], rows: [
        ['White', '{W}', 'Small creatures in numbers, life gain, removing threats, protection'],
        ['Blue', '{U}', 'Drawing cards, counterspells, flying, bouncing and tapping'],
        ['Black', '{B}', 'Destroying creatures, discard, bringing back the dead, paying life for power'],
        ['Red', '{R}', 'Burn spells, haste, fast attacks, chaos'],
        ['Green', '{G}', 'Big creatures, extra lands (ramp), fighting'],
      ] } },
      'A card with symbols of two or more colours is multicoloured (gold). A card with no coloured symbols is colourless; lands are colourless too.',
      'In Commander the colours on your commander set your deck\'s [[colour identity]].',
    ],
    related: ['mana', 'mana cost', 'colour identity'] },
  { id: 'mana symbols', title: 'Mana symbols and costs', kind: 'type', aliases: ['mana symbol', 'generic mana', 'hybrid', 'phyrexian', 'x cost', 'x spell', 'x spells', '{x}'],
    summary: 'How to read a mana cost: numbers are generic mana (any colour), coloured symbols need that colour.',
    body: [
      '{2}{R} means two mana of any kind plus one red. The total, 3, is the card\'s [[mana value]].',
      { list: [
        '**{C}**: specifically colourless mana (from Wastes or Sol Ring, for example), not just any mana.',
        '**{X}**: you choose a number as you cast it and pay that much. X counts as 0 anywhere except on the stack.',
        '**Hybrid** {R/G}: pay either colour. {2/W} can also be paid with two generic.',
        '**Phyrexian** {R/P}: pay the colour or 2 life.',
        '**{T}** in an ability cost means tap this permanent; **{Q}** means untap it.',
      ] },
    ],
    related: ['mana', 'mana cost', 'mana value', 'colours'] },

  // ── Turn structure ───────────────────────────────────────────────────────────────────────
  { id: 'turn', title: 'Parts of a turn', kind: 'turn', aliases: ['turn structure', 'phases', 'steps', 'phase', 'step', 'turn order'],
    summary: 'Each turn runs through five phases in order: beginning, first main, combat, second main and ending.',
    body: [
      { steps: [
        '**Beginning phase**: [[untap step|untap]] your permanents, then [[upkeep]] (triggers), then the [[draw step]].',
        '**First [[main phase]]**: play a land, cast creatures and sorceries, use abilities.',
        '**[[combat phase|Combat]]**: declare attackers, declare blockers, deal damage.',
        '**Second main phase**: the same as the first. Many players hold spells until here, after seeing how combat went.',
        '**Ending phase**: the [[end step]] (end-of-turn triggers), then [[cleanup]]: discard down to seven cards, damage wears off.',
      ] },
      'Players can cast instants and use abilities in every step except untap and (usually) cleanup. Then play passes to the next player.',
    ],
    related: ['main phase', 'combat phase', 'draw step', 'priority', 'phase stops'] },
  { id: 'draw step', title: 'Draw step', kind: 'turn', aliases: ['draw phase', 'first turn draw', 'play or draw', 'on the play', 'on the draw'],
    summary: 'You draw a card at the start of each of your turns, after untap and upkeep.',
    body: [
      'In a two-player game the player who goes first skips their very first draw, to balance going first; the coin flip\'s winner chooses which they want. In free-for-all and Commander everyone draws on their first turn.',
      'If you have to draw from an empty library, you lose the next time the game checks [[state-based actions]].',
    ],
    related: ['turn', 'library', 'draw'] },
  { id: 'main phase', title: 'Main phase', kind: 'turn', aliases: ['main phases', 'main 1', 'main 2', 'precombat main', 'postcombat main', 'sorcery speed'],
    summary: 'Your two main phases are when you play lands and cast creatures, sorceries and other non-instant spells.',
    body: [
      '"Sorcery speed" means: your own main phase, with nothing on the stack. Lands, creatures, artifacts, enchantments, planeswalkers, battles and sorceries all need it. Instants and [[flash]] cards don\'t.',
      'There are two main phases, before and after combat. Casting creatures after combat keeps your opponent guessing about combat tricks.',
    ],
    related: ['turn', 'instant', 'sorcery'] },
  { id: 'combat phase', title: 'Combat phase', kind: 'turn', aliases: ['combat', 'declare attackers', 'declare blockers', 'combat damage step', 'attacking', 'blocking', 'end of combat'],
    summary: 'Attack with your creatures, your opponent blocks, then damage is dealt all at once.',
    body: [
      { steps: [
        '**Beginning of combat**: last chance to act before attacks (tapping a would-be attacker, for example).',
        '**Declare attackers**: tap the creatures that attack and choose who each attacks: a player, a planeswalker or a battle.',
        '**Declare blockers**: the defender assigns each untapped creature to block at most one attacker. Several creatures may block the same attacker.',
        '**Combat damage**: every creature deals damage equal to its power at once: blocked attackers to their blockers, unblocked ones to whoever they attack. ([[first strike]] adds an extra damage step first.)',
        '**End of combat**: "until end of combat" effects end.',
      ] },
      'Damage from creatures doesn\'t stay: a 3/3 that took 2 damage is a healthy 3/3 again at the end of the turn.',
    ],
    related: ['attack', 'block', 'combat damage', 'trample', 'tutorial:deep-combat'] },

  // ── Zones ────────────────────────────────────────────────────────────────────────────────
  { id: 'zones', title: 'Zones', kind: 'zone', aliases: ['zone', 'game zones'],
    summary: 'The places a card can be: library, hand, battlefield, graveyard, the stack, exile and the command zone.',
    body: [
      { list: [
        '[[library]]: your deck, face down and in random order.',
        '[[hand]]: hidden from opponents. Most cards are cast from here.',
        '[[battlefield]]: where permanents live.',
        '[[graveyard]]: your discard pile, face up, in order.',
        '[[the stack]]: spells and abilities waiting to resolve.',
        '[[exile zone|exile]]: removed from the game, usually for good.',
        '[[command zone]]: commanders and emblems.',
      ] },
      'A card that changes zones becomes a new object: it forgets counters, damage and anything else that applied to it. A creature that dies and comes back is a brand new creature.',
    ],
    related: ['library', 'hand', 'battlefield', 'graveyard', 'exile zone', 'command zone'] },
  { id: 'exile zone', title: 'Exile', kind: 'zone', aliases: ['exiled zone', 'exile pile', 'removed from the game'],
    summary: 'A zone for cards taken out of the game. Exiled cards are face up unless the card says otherwise.',
    body: [
      'Exile is the strongest removal, since the card doesn\'t go to the graveyard where it could come back. Some effects exile only for a while ("until this leaves the battlefield") or let you play the exiled card later (Adventures, [[foretell]], impulse draw).',
    ],
    related: ['exile', 'zones', 'removal'] },

  // ── Common effects ───────────────────────────────────────────────────────────────────────
  { id: 'removal', title: 'Removal', kind: 'effect', aliases: ['kill spell', 'kill spells', 'spot removal', 'interaction'],
    summary: 'Anything that gets rid of an opponent\'s permanent: destroy, exile, damage, -X/-X, bounce or sacrifice.',
    body: [
      'Removal comes in many shapes, and each has an answer:',
      { list: [
        '**Destroy** ([[destroy]]): stopped by [[indestructible]] and regeneration.',
        '**Exile** ([[exile]]): the cleanest; nearly nothing stops it besides hexproof or protection.',
        '**Damage** ([[burn]]): only kills if it\'s enough for the creature\'s toughness.',
        '**-X/-X**: shrinks toughness to 0; beats indestructible.',
        '**Edicts** ("each opponent sacrifices a creature"): they choose which, but it ignores hexproof.',
        '**[[bounce]]**: returns it to hand; tempo rather than a real answer.',
      ] },
      { cards: ['Lightning Bolt', 'Swords to Plowshares'] },
    ],
    related: ['board wipe', 'hexproof', 'target'] },
  { id: 'board wipe', title: 'Board wipes', kind: 'effect', aliases: ['wrath', 'sweeper', 'mass removal', 'boardwipe', 'wipe'],
    summary: 'A spell that destroys or removes every creature (or every permanent of some kind) at once.',
    body: [
      'Board wipes reset the game when you\'re behind. They don\'t target, so hexproof doesn\'t save anything. Indestructible creatures survive a "destroy all" wipe.',
      'Against an opponent who might wipe, hold some creatures back in your hand instead of playing everything.',
      { cards: ['Wrath of God'] },
    ],
    related: ['removal', 'destroy'] },
  { id: 'burn', title: 'Burn (direct damage)', kind: 'effect', aliases: ['direct damage', 'any target', 'damage'],
    summary: 'Spells that deal damage straight to a creature, player, planeswalker or battle. Red\'s speciality.',
    body: [
      '"Any target" means a creature, player, planeswalker or battle. Damage to a player lowers their life; damage to a creature kills it if the total damage this turn reaches its toughness.',
      'Damage is different from life loss: lifelink and prevention care about damage; "lose life" can\'t be prevented.',
      { cards: ['Lightning Bolt'] },
    ],
    related: ['removal', 'life', 'target'] },
  { id: 'counterspell', title: 'Counterspells', kind: 'effect', aliases: ['counterspells', 'counter magic', 'counter a spell', 'countering'],
    summary: 'Instants that stop a spell while it\'s on the stack. The countered spell goes to the graveyard and does nothing.',
    body: [
      'A counterspell targets a spell on the [[the stack|stack]], so you cast it in response, before the spell resolves. Lands and abilities aren\'t spells (but some cards counter abilities too).',
      'Some counters are conditional: "unless its controller pays {3}", or "counter target creature spell".',
      { cards: ['Counterspell', 'Negate'] },
      { tip: 'On this table, when you can counter something, a glowing Counter button appears in the response window. One click targets the top spell and pays for it.' },
    ],
    related: ['counter', 'the stack', 'priority', 'response window'] },
  { id: 'ramp', title: 'Ramp', kind: 'effect', aliases: ['mana ramp', 'mana rock', 'mana rocks', 'mana dork', 'mana dorks', 'acceleration'],
    summary: 'Cards that give you more mana than one land a turn: mana creatures, mana rocks and spells that fetch lands.',
    body: [
      'Ramp lets you cast big spells early. Green fetches lands ([[card:Cultivate]]) and has mana creatures ([[card:Llanowar Elves]]); every colour can play mana rocks ([[card:Arcane Signet]]).',
      'Ramp is especially important in Commander, where games are long and the best cards cost a lot.',
    ],
    related: ['mana', 'land', 'treasure'] },
  { id: 'card draw', title: 'Card draw and card advantage', kind: 'effect', aliases: ['card advantage', 'draw spells', 'cantrip', 'cantrips', '2-for-1', 'two-for-one'],
    summary: 'Having more cards than your opponent is a big edge. Draw spells refill your hand; a "cantrip" replaces itself.',
    body: [
      'If one of your cards deals with two of theirs (a board wipe killing three creatures), you\'re ahead on cards. That is card advantage.',
      'A cantrip is a cheap spell that also draws a card, so it doesn\'t cost you a card to cast. Blue draws the most, black pays life to draw, and green draws off creatures.',
      { cards: ['Divination'] },
    ],
    related: ['draw', 'scry', 'investigate'] },
  { id: 'tutor', title: 'Tutors (searching your library)', kind: 'effect', aliases: ['tutors', 'tutoring', 'search your library'],
    summary: 'A tutor finds a specific card in your library and puts it in your hand (or somewhere else), then you shuffle.',
    body: ['Searching for a land is ramp; searching for any card is a tutor. If you search for a card with a quality ("a creature card"), you may fail to find even if one is there, since the library is hidden.'],
    related: ['search', 'shuffle', 'library'] },
  { id: 'reanimation', title: 'Reanimation', kind: 'effect', aliases: ['reanimate', 'reanimator', 'return from graveyard', 'recursion'],
    summary: 'Bringing creatures back from a graveyard onto the battlefield. Black and white do it most.',
    body: ['Reanimation can cheat a huge creature into play for little mana, if you can get it into the graveyard first (by discarding or milling). Graveyard exile (like [[card:Bojuka Bog]]) is the answer.'],
    related: ['graveyard', 'mill', 'dies'] },
  { id: 'bounce', title: 'Bounce', kind: 'effect', aliases: ['return to hand', 'bounced'],
    summary: 'Returning a permanent to its owner\'s hand. It isn\'t destroyed, but they lose tempo recasting it.',
    body: ['Bouncing a token removes it for good, since tokens cease to exist when they leave the battlefield. Bouncing your own creature can save it from removal or reuse its enters-the-battlefield ability.'],
    related: ['removal', 'token'] },
  { id: 'pump', title: 'Pump spells and combat tricks', kind: 'effect', aliases: ['pump spell', 'combat trick', 'combat tricks', 'anthem', 'lord', 'gets +1/+1'],
    summary: 'Effects that make creatures bigger. A trick cast mid-combat can win a fight your opponent thought was safe.',
    body: [
      '"Target creature gets +3/+3 until end of turn" is a pump spell. Cast after blockers are declared, it\'s a combat trick.',
      'An **anthem** is a lasting effect that pumps a whole team ("Creatures you control get +1/+1"). A **lord** does the same for one creature type.',
      { cards: ['Giant Growth'] },
    ],
    related: ['+1/+1 counter', 'combat phase', 'static ability'] },
  { id: 'evasion', title: 'Evasion', kind: 'effect', aliases: ['unblockable', "can't be blocked", 'evasive'],
    summary: 'Abilities that make a creature hard to block: flying, menace, trample, fear, "can\'t be blocked" and so on.',
    body: [{ list: ['[[flying]]: only flyers and [[reach]] can block it.', '[[menace]]: needs two or more blockers.', '[[trample]]: extra damage gets through anyway.', '[[fear]] and [[intimidate]]: only certain colours or artifacts can block.', '"Can\'t be blocked": exactly that.'] }],
    related: ['flying', 'menace', 'trample', 'block'] },
  { id: 'lifegain', title: 'Life gain and life loss', kind: 'effect', aliases: ['life gain', 'gain life', 'lose life', 'life loss', 'drain'],
    summary: 'Gaining life buys time; "lose life" isn\'t damage, so it gets around prevention.',
    body: ['A "drain" makes opponents lose life and you gain it. [[lifelink]] gains life equal to the damage dealt. There is no maximum life total.'],
    related: ['life', 'lifelink', 'burn'] },
  { id: 'protection effects', title: 'Protecting your stuff', kind: 'effect', aliases: ['protect', 'save a creature', 'counter protection'],
    summary: 'Ways to save a creature from removal: hexproof, indestructible, ward, protection, or a counterspell.',
    body: ['Granting [[hexproof]] in response to a removal spell makes the spell fail, because its target is now illegal. [[indestructible]] stops destroy and damage but not exile or -X/-X. [[ward]] taxes the opponent\'s spell.'],
    related: ['hexproof', 'indestructible', 'ward', 'protection', 'shroud'] },
  { id: 'extra combat', title: 'Extra turns and extra combats', kind: 'effect', aliases: ['extra turn', 'extra turns', 'extra combat', 'additional combat'],
    summary: 'Some cards give you another combat phase this turn, or a whole extra turn after this one.',
    body: ['An extra combat usually untaps your attackers too, if the card says so. Creatures that attacked once can attack again only if they\'re untapped.'],
    related: ['combat phase', 'turn'] },
  { id: 'winning', title: 'Winning and losing', kind: 'effect', aliases: ['win', 'lose', 'losing', 'game over', 'how to win', 'concede'],
    summary: 'You lose at 0 life, at 10 poison counters, or when you must draw from an empty library. In Commander, also at 21 combat damage from one commander.',
    body: [
      { list: ['Your life total reaches 0 or less.', 'You have 10 or more [[poison]] counters.', 'You must draw a card but your library is empty.', 'Commander: 21 or more combat damage from a single commander ([[commander damage]]).', 'A card says you lose (or that someone wins).', 'You concede: allowed any time.'] },
      'These are checked as [[state-based actions]], so a player at 0 life loses even if they\'d gain life later in the turn.',
      'At a table with the sandbox off you lose as soon as one of these is true, and players who lose together draw. With the sandbox on, the table asks whether you concede, except that lethal combat damage always counts at once.',
    ],
    related: ['life', 'poison', 'commander damage', 'state-based actions'] },
  { id: 'duration', title: 'Durations: until end of turn and more', kind: 'effect', aliases: ['until end of turn', 'this turn', 'for as long as', 'until your next turn', 'eot'],
    summary: 'How long an effect lasts. "Until end of turn" effects wear off in the cleanup step.',
    body: ['"Until end of turn" lasts through the end step and stops in cleanup, at the same time as damage wears off. "For as long as you control…" stops as soon as that is no longer true. "Until your next turn" lasts through opponents\' turns.'],
    related: ['cleanup', 'pump'] },
  { id: 'replacement', title: 'Replacement and prevention effects', kind: 'effect', aliases: ['replacement effect', 'instead', 'prevent', 'prevention', 'prevent damage'],
    summary: 'Effects that say "instead" change an event as it happens. They don\'t use the stack.',
    body: ['"If a creature would die, exile it instead" means the creature never goes to the graveyard, so "dies" triggers don\'t fire. Prevention is a kind of replacement: "prevent the next 3 damage" makes 3 of the damage simply not happen.'],
    related: ['triggered ability', 'dies'] },

  // ── Game modes ───────────────────────────────────────────────────────────────────────────
  { id: '1v1', title: '1v1', kind: 'mode', aliases: ['one versus one', 'duel', 'head to head', 'two player'],
    summary: 'Two players, 20 life each, decks of 60 or more with up to four copies of a card.',
    body: [
      'The classic way to play. The winner of a coin flip chooses to play first or to draw, before anyone sees their hand. Whoever plays first skips their first draw.',
      'In a best of three, the loser of each game chooses for the next one.',
      'Each player draws seven cards and may [[mulligan]] (shuffle, draw seven, put one card on the bottom per mulligan).',
    ],
    related: ['free-for-all mode', 'commander mode', 'mulligan'] },
  { id: 'free-for-all mode', title: 'Free-for-all', kind: 'mode', aliases: ['ffa', 'free for all', 'multiplayer', 'free-for-all'],
    summary: 'Three or four players, each for themselves. 20 life, 60-card decks; attack whoever you like.',
    body: [
      'Everyone draws on their first turn. Each attacking creature picks its own target: any opponent, or their planeswalkers and battles.',
      'When a player loses, everything they own leaves the game, and the others play on. The last player standing wins.',
    ],
    related: ['tutorial:ffa', '1v1', 'commander mode'] },
  { id: 'commander mode', title: 'Commander', kind: 'mode', aliases: ['edh', 'elder dragon highlander', 'cmdr', 'commander format'],
    summary: 'A 100-card singleton format led by a legendary creature. 40 life, usually played with three or four players.',
    body: [
      { list: ['Exactly 100 cards, including your [[commander]]; only one copy of each card except basic lands.', 'Every card must fit your commander\'s [[colour identity]].', 'Your commander starts in the [[command zone]] and can be cast from there; each extra cast costs {2} more ([[commander tax]]).', '40 starting life. 21 combat damage from a single commander also kills ([[commander damage]]).', 'Your first mulligan is free.'] },
    ],
    related: ['tutorial:commander', 'commander', 'colour identity', 'singleton'] },
  { id: 'colour identity', title: 'Colour identity', kind: 'mode', aliases: ['color identity', 'identity', 'ci'],
    summary: 'In Commander, every mana symbol on your commander (cost and rules text) sets which colours your deck may use.',
    body: ['A card\'s colour identity includes mana symbols in its rules text, not just its cost. A colourless card with {G} in an ability is green for this purpose. Basic lands of your colours are always allowed; this table checks identity when you pick a deck.'],
    related: ['commander mode', 'colours'] },
  { id: 'singleton', title: 'Singleton', kind: 'mode', aliases: ['highlander', 'one copy'],
    summary: 'Only one copy of each card in the deck (basic lands excepted). Commander is a singleton format.',
    body: ['Because every card appears once, Commander decks play redundant effects (several ramp spells, several removal spells) rather than four copies of the best one.'],
    related: ['commander mode'] },
  { id: 'mulligan rule', title: 'Mulligans and opening hands', kind: 'mode', aliases: ['opening hand', 'london mulligan', 'keep', 'free mulligan'],
    summary: 'Draw seven; keep, or shuffle and draw seven again, then bottom one card per mulligan taken.',
    body: ['A good opening hand has two to four lands and something to do early. In Commander the first mulligan is free. On this table everyone decides at the same time, and you drag the cards to put on the bottom.'],
    related: ['mulligan'] },

  // ── Using the table ──────────────────────────────────────────────────────────────────────
  { id: 'table layout', title: 'The table screen', kind: 'app', aliases: ['layout', 'screen', 'ui', 'interface', 'where is'],
    summary: 'You at the bottom, opponents at the top, what is happening on the right, the phases on the left.',
    body: [
      { list: ['**Bottom**: your hand, fanned. Hover to lift a card, drag it to play it.', '**Middle**: the battlefield. Yours below the line, theirs above.', '**Left**: whose turn it is and the phases. Click a phase to open its steps, and a step to set a stop.', '**Right**: what just happened, or the stack while something is on it; your library, graveyard and exile; and the buttons for your turn. The speech-bubble button at its top opens the log and chat.', '**Your panel**: your life, poison and mana. Right-click it for everything you can do to yourself.'] },
      'In free-for-all each opponent gets a strip at the top. Click an empty part of a strip (or its corner button) to zoom in.',
    ],
    related: ['tutorial:app', 'playing cards', 'previews'] },
  { id: 'playing cards', title: 'Playing a card', kind: 'app', aliases: ['cast a card', 'casting', 'double-click', 'drag to play', 'play a land'],
    summary: 'Double-click a card in your hand, or drag it onto the battlefield or the stack. The table pays with your lands.',
    body: [
      'Cards you can play right now glow. Double-click one to play it: a land goes onto the battlefield, a spell goes on the stack and the table taps lands to pay.',
      '**Shift + double-click** (or "Cast, choosing the mana…" in its menu) lets you pick which lands pay. Right-click a card for every option, including "Cast anyway" for cards that bend the timing rules.',
      'If a spell needs a target, the table asks you to click one, with an arrow from the card.',
    ],
    related: ['paying mana', 'by hand', 'main phase'] },
  { id: 'paying mana', title: 'Mana and paying costs', kind: 'app', aliases: ['auto-pay', 'autopay', 'mana pool', 'tap for mana', 'pay mana'],
    summary: 'Auto-pay taps the lands that leave you the most options. You can also tap lands yourself to fill your mana pool.',
    body: [
      'Click a land to tap it: its mana goes into your pool (the coloured pips on your plate). Spells pay from the pool first.',
      'The pips are also buttons: click to add one, right-click to remove one. Use them for cards the table can\'t make mana from by itself.',
      'Turn auto-pay off in Settings if you always want to choose.',
    ],
    related: ['playing cards', 'mana', 'settings'] },
  { id: 'turn flow', title: 'Moving through the turn', kind: 'app', aliases: ['next step', 'end turn', 'pass turn', 'auto-pass', 'action button', 'space'],
    summary: 'The big button on the right moves the game on. Space presses it. End turn (E) skips to the next player.',
    body: [
      'The gold button changes with the moment: To combat, Attack with 2, Block with 1, Deal damage, End turn, Discard 2. Press `Space` to click it. In your main phase **End turn** is a button of its own above it.',
      'The table skips steps where nobody has anything to do, so most turns go straight from your main phase to the next player\'s. It stops where you\'ve set a [[phase stops|stop]], when someone can respond, or when you\'re in combat.',
    ],
    related: ['phase stops', 'response window', 'keyboard shortcuts'] },
  { id: 'phase stops', title: 'Phase stops and full control', kind: 'app', aliases: ['stops', 'stop', 'full control', 'phase ladder', 'ladder'],
    summary: 'Click a phase on the left, then a step in it, to stop there. Full control (F) stops at every step.',
    body: [
      'A dot on a step means the table will pause there so you can act. There are separate lists for your turn and opponents\' turns. Your main phases are always stops.',
      'Full control is for tricky turns: the table stops everywhere and always gives you a chance to respond. Press `F` again to turn it off.',
    ],
    related: ['turn flow', 'turn', 'response window'] },
  { id: 'response window', title: 'Response windows: Pass, Hold and Counter', kind: 'app', aliases: ['responding', 'respond', 'timer', 'pass', 'hold', 'counter button', 'window'],
    summary: 'When a spell is cast, everyone else gets a few seconds to respond. Pass skips your wait; Hold (R) stops the clock.',
    body: [
      'A bar over your hand counts down (4 seconds by default; the host sets 2 to 8). It is only there while the game waits for your answer. It closes early when everyone has clicked **Pass**.',
      'Everyone gets the same window whether or not they can respond, so the timer doesn\'t give away what\'s in your hand.',
      '**Hold** (`R`) pauses the timer for up to 30 seconds while you read. If you hold a counterspell you can pay for, a **Counter it** button appears (`C`): one click targets the top spell and pays.',
      'Cast an instant during the window to respond: your spell goes on top of the stack and resolves first.',
    ],
    related: ['the stack', 'priority', 'counterspell', 'house rules'] },
  { id: 'attacking in the app', title: 'Attacking and blocking on the table', kind: 'app', aliases: ['declare attack', 'all attack', 'choose blockers', 'adjust damage', 'block arrows'],
    summary: 'Click creatures to attack, then confirm. To block, click your creature, then the attacker.',
    body: [
      { steps: ['Press To combat. Creatures that can attack glow.', 'Click each attacker (in multiplayer, pick which opponent it attacks). "All attack" sends everything at one opponent.', 'Confirm with Attack (`Space`).', 'The defender clicks a blocker, then the attacker it blocks. Blue lines show the blocks, red ones the attacks.', 'Damage is worked out for you: first strike, trample, deathtouch and lifelink included. Use **Adjust damage** if something needs changing.'] },
      'Every check has a "by hand" escape in the right-click menu, for cards that change the combat rules.',
    ],
    related: ['combat phase', 'tutorial:deep-combat', 'by hand'] },
  { id: 'by hand', title: 'Doing things by hand (the sandbox)', kind: 'app', aliases: ['sandbox', 'manual', 'unscripted', 'anyway', 'resolve by hand', 'fix'],
    summary: 'Cards the table doesn\'t understand still work: you carry out their text yourself with the right-click menus.',
    body: [
      'Under every card\'s preview the table says whether it **runs by itself**, **partly**, or **by hand**, and which lines you need to do yourself.',
      'Right-click a card or a player for tools: move to any zone, tap, counters, P/T changes, tokens, life, poison, draw, mill, scry, search, reveal, notes, gain control, attach. Options marked "anyway" or "by hand" skip the rules checks.',
      'A table whose host turned **Cards by hand** off has none of this: only fully automated decks play there, and a card that does the wrong thing is one for **Report a problem** in the table menu.',
      'A spell with an effect the table can\'t do still resolves; the log reminds you to carry out its text.',
      { tip: 'Nothing here is hidden: the log records every by-hand action, so everyone can see what changed.' },
    ],
    related: ['give keywords', 'automation status', 'tokens in the app'] },
  { id: 'always yes', title: 'Always yes to a card\'s "you may"', kind: 'app', aliases: ['you may', 'may', 'stop asking', 'ask me again', 'optional trigger'],
    summary: 'Tick "Always yes" on a card\'s question and it stops asking for the rest of the game.',
    body: [
      'When a card asks whether you want to do something, tick **Always yes to this** before you say yes. The same question from that card is then answered for you. Its other choices are still yours.',
      'To be asked again, right-click your own name plate and pick **Ask me again**. Only you can see which cards you said it for.',
      'A "you may" with nothing to choose, such as drawing a card, just happens for you. To be asked about those too, turn on **Ask about “you may”** in Settings.',
    ],
    related: ['triggered ability', 'response window'] },
  { id: 'after the game', title: 'Results, rematches and Swap decks', kind: 'app', aliases: ['results', 'rematch', 'swap decks', 'swap', 'best cards', 'mvp'],
    summary: 'The results screen shows who won and how the life totals went; Details has the best cards and each player\'s numbers. Rematch keeps the decks; Swap decks trades them.',
    body: [
      'Under **Details**, the best cards are the ones that dealt the most damage, drew the most cards, removed the most permanents and countered the most spells.',
      '**Swap decks** is a rematch with the decks passed round: two players trade, three or more pass theirs to the left. It isn\'t offered in a practice game or in the middle of a best of three.',
    ],
    related: ['player stats', 'winning'] },
  { id: 'player stats', title: 'Your stats and achievements', kind: 'app', aliases: ['stats', 'statistics', 'record', 'achievements', 'win rate', 'streak', 'most played cards', 'rivals'],
    summary: '**Stats** at the top: your decks, cards, counterspells, rivals, streaks and achievements.',
    body: [
      'Every finished game counts, except practice games. Pick another player at the top to see theirs.',
      'Achievements come in three kinds: ones that add up over time, ones you earn in a single game by doing something unusual, and secrets that show only a hint. The single-game ones and the secrets count from 22 December 2026.',
      'Winning ones need the others beaten: a concession doesn’t count. A game that earns you an achievement says so under Details on the results screen.',
    ],
    related: ['after the game'] },
  { id: 'undo', title: 'Undo', kind: 'app', aliases: ['take back', 'takeback', 'misclick', 'request undo', 'mistake'],
    summary: 'Press `Z` to take back your last action, until another player acts or passes.',
    body: [
      'Cast the wrong card or tapped the wrong land? **Take back last action** in the table menu (or `Z`) puts the game back as it was.',
      'If someone else did the last thing by hand (moved a card, changed a life total), it says **Ask to take back**, and they decide.',
      'Anything that showed a hidden card, shuffled a library or rolled a die can\'t be taken back.',
    ],
    related: ['by hand'] },
  { id: 'report a problem', title: 'Reporting a problem', kind: 'app', aliases: ['bug', 'report', 'broken', 'glitch', 'wrong'],
    summary: 'Table menu, then "Report a problem": say what went wrong, and the last few turns are saved with it.',
    body: [
      'Report it as soon as you see it: the last turns are kept, not the whole game. The game carries on.',
      'The report stays on the host\'s PC and holds everyone\'s hidden cards, so the game can be played again and fixed.',
    ],
    related: ['undo', 'by hand'] },
  { id: 'give keywords', title: 'Giving a card keywords', kind: 'app', aliases: ['custom keywords', 'grant keyword', 'add keyword', 'keywords this turn', 'give flying'],
    summary: 'Right-click a permanent, More, then "Give keywords this turn…" to switch keywords on for the rest of the turn.',
    body: [
      'Use it for text the table doesn\'t run, like "has flying as long as you control an artifact" or a spell that grants menace. Tick the keywords: flying, menace, trample, haste, first strike, "can\'t be blocked" and more.',
      'The rules engine uses them straight away (blocking checks, combat damage), the card shows them, and they wear off at the end of the turn. Open the same menu to change them.',
      'Keywords that last longer than a turn usually come from counters (a flying counter) or from the card\'s own text.',
    ],
    related: ['by hand', 'counters in the app'] },
  { id: 'counters in the app', title: 'Counters, P/T and notes', kind: 'app', aliases: ['add counter', '+1/+1 counter button', 'power toughness change', 'note', 'notes'],
    summary: 'Right-click a permanent for +1/+1 counters, any other counter, a temporary P/T change, or a note everyone can see.',
    body: ['"P/T until end of turn…" changes power and toughness for this turn only. "Counter…" adds or removes any kind of counter (type a negative number to remove). A note shows on the card for everyone, handy for "chosen colour: red".'],
    related: ['by hand', '+1/+1 counter', 'counters'] },
  { id: 'tokens in the app', title: 'Making tokens', kind: 'app', aliases: ['create token', 'token button', 'make a token'],
    summary: 'Right-click your own name plate, then Create a token: pick a common one or describe your own.',
    body: ['Scripted cards make their own tokens. For others, right-click your name plate, Create a token, then choose a creature size and type or an artifact like Treasure, and how many. Tokens get real token art where the table can find it.'],
    related: ['token', 'by hand'] },
  { id: 'see the board', title: 'See the board', kind: 'app', aliases: ['choice dialog', 'dialog', 'hide dialog', 'back to choice'],
    summary: 'Every choice dialog has a See the board button: fold it away, look around, then Back to choice.',
    body: ['While folded, you can right-click cards to read them. `Esc` brings the choice back.'],
    related: ['previews'] },
  { id: 'previews', title: 'Reading cards: previews and the glossary', kind: 'app', aliases: ['preview', 'right-click', 'zoom card', 'glossary', 'read a card'],
    summary: 'Right-click any card to read it large. Click a keyword inside it to open that keyword beside it.',
    body: [
      'Hovering a battlefield card shows a quick preview; right-click pins it. Keywords in the preview are underlined: click one to open its explanation beside the card, then another, and they stack up. Each has a cross; `Esc` closes the newest.',
      'Press `Ctrl+K` (`Cmd+K` on a Mac) any time to search this wiki for keywords, cards, card types and rules.',
    ],
    related: ['rules wiki', 'automation status'] },
  { id: 'rules wiki', title: 'This rules wiki', kind: 'app', aliases: ['wiki', 'ctrl+k', 'cmd+k', 'search', 'help', 'tutorials', 'practice game', 'practice', 'coach', 'lessons', 'lesson', 'puzzle'],
    summary: 'Ctrl+K (Cmd+K on a Mac) opens a search over keywords, game terms, card types, effects, modes, cards and tutorials.',
    body: [
      'Type a few letters and use the arrow keys and Enter, or click. Links inside an article open the next article; Back returns. Cards open in a full preview.',
      'In a game, the book button at the top right opens it too, in a panel beside the table. It doesn\'t pause the game: the response window keeps running beside it.',
      'The guides are things to read: the basics of Magic, using this table, free-for-all, Commander and deeper dives.',
      'To learn by playing, use **Learn** at the top. The **Tutorial** is a whole game against a bot that shows you each step and makes the thing to click glow. The **short tutorials** each set up a board for one idea (attacking, flying, blocking, the stack, combat tricks and more), with a hint if you want one.',
      'At the table, **More** under a card has **Its rules in the wiki**: that card\'s pages, its types, the kind of effect it is, and its keywords. A glossary panel has an **Open in the rules wiki** link.',
    ],
    related: ['tutorial:basics', 'tutorial:app', 'previews'] },
  { id: 'automation status', title: 'What runs by itself', kind: 'app', aliases: ['scripted', 'automated', 'automation', 'runs by itself', 'partly', 'coverage'],
    summary: 'Many cards play themselves; others are partly automated or played by hand. Previews and the deck list tell you which.',
    body: ['A deck\'s page shows how much of it is automated and lists the cards to play by hand, with the lines left over. Bots play automated cards well and the rest poorly, so the table warns you when a bot gets a deck that isn\'t fully automated.'],
    related: ['by hand', 'decks in the app', 'bots'] },
  { id: 'keyboard shortcuts', title: 'Keyboard shortcuts', kind: 'app', aliases: ['shortcuts', 'hotkeys', 'keys', 'keybinds'],
    summary: 'Space moves on, E ends the turn, R holds the timer, C counters, F is full control, ? lists them all, Ctrl+K opens the wiki.',
    body: [
      { keys: [['Space', 'Next step, or confirm'], ['E', 'End turn'], ['D', 'Draw a card'], ['T', 'Tap or untap the card under the mouse'], ['U', 'Untap all'], ['C', 'Counter it'], ['R', 'Hold the response timer'], ['F', 'Full control'], ['Esc', 'Close overlays'], ['?', 'Show every shortcut'], ['Ctrl+K', 'Open this wiki (Cmd+K on a Mac)']] },
      'Every letter key can be changed under Settings, Keybinds.',
    ],
    related: ['settings', 'turn flow'] },
  { id: 'settings', title: 'Settings', kind: 'app', aliases: ['options', 'card size', 'text size', 'sound', 'animation speed', 'colour-blind', 'reduce motion'],
    summary: 'In the menu under your name, or the gear at a table: card size, animation speed, sound, auto-pay, colour-blind mode, reduce motion and keybinds.',
    body: ['Settings are saved in your browser and only change your own screen. If cards or text look too small, raise the card size.'],
    related: ['keyboard shortcuts'] },
  { id: 'decks in the app', title: 'Decks, the deckbuilder and precons', kind: 'app', aliases: ['deck library', 'deckbuilder', 'deck builder', 'precon', 'precons', 'official decks', 'import deck', 'collection', 'owned cards', 'generate a deck', 'deck generator'],
    summary: '**Decks** at the top has your decks, ones ready to play, every official precon, your friends\' decks and your collection.',
    body: [
      { list: ['**Yours**, **Ready to play** and **Friends\'**: press a deck to see its cards, its curve and how it has done.', '**Deckbuilder**: search every card, build, and paste or export lists like "4 Lightning Bolt".', '**Official**: browse preconstructed decks by set and colour and import one in a click.', '**Generate**: pick a format, colours, a play style and a theme and get a legal deck to edit. A theme makes fitting cards score higher; it never forces every card to fit. Lock the cards you like and press Reroll for new ones around them.', '**Collection**: import the cards you own (a CSV from your collection app, or a list). The library then says how much of each deck you own, and the deckbuilder shows owned counts, lists what a deck is missing and can search only cards you own.'] },
      'In the waiting room the deck list only shows decks legal for the chosen mode.',
    ],
    related: ['automation status', 'house rules'] },
  { id: 'house rules', title: 'Waiting room and house rules', kind: 'app', aliases: ['lobby', 'waiting room', 'create game', 'join', 'invite', 'ready', 'response window length', 'turn clock', 'turn timer'],
    summary: 'The host picks the mode and house rules; everyone picks a deck and presses I\'m ready.',
    body: [
      'Share the four-character table code or the invite link. The host sets the **house rules**: the time to respond (2 to 8 seconds), whether abilities that trigger get a pause, whether cards can be played by hand, and more. Your next table starts from the settings you chose last.',
      'The **turn clock** (off unless the host sets it; always on in Find a game) gives you one to five minutes for your own turn, half that in anyone else\'s, and as much again in reserve for the whole game. Only time the game spends waiting for you counts. Out of time, the table plays on for you: it ends your turn, or doesn\'t block. Twice in a row, or three times in a game, and you lose.',
      'Empty seats can take a [[bots|bot]].',
    ],
    related: ['response window', 'bots', 'decks in the app'] },
  { id: 'bots', title: 'Bots', kind: 'app', aliases: ['bot', 'ai', 'computer player', 'add a bot'],
    summary: 'The host can fill an empty seat with a simple bot. It plays lands and creatures, attacks, blocks, aims removal and counters.',
    body: ['Bots play automated cards and do little with the rest, so they\'re best with the baseline decks. Remove a bot with the ✕ on its seat.'],
    related: ['house rules', 'automation status'] },
];

// ── Lookup and search ───────────────────────────────────────────────────────────────────────
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ARTICLE_BY = new Map();
for (const a of ARTICLES) for (const k of [a.id, a.title, ...(a.aliases || [])]) if (!ARTICLE_BY.has(normTerm(k))) ARTICLE_BY.set(normTerm(k), a);
const TUTORIAL_BY = new Map(TUTORIALS.map((t) => [t.id, t]));

// The text of rich blocks, flattened for searching.
const inline = (s) => String(s ?? '').replace(/\[\[(?:card:)?([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[(?:card:|tutorial:)?([^\]]+)\]\]/g, '$1').replace(/\*\*|`/g, '');
export function blocksText(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (typeof b === 'string') out.push(inline(b));
    else if (b.h) out.push(inline(b.h));
    else if (b.tip) out.push(inline(b.tip));
    else if (b.list || b.steps) out.push(...(b.list || b.steps).map(inline));
    else if (b.keys) out.push(...b.keys.map(([k, v]) => `${k} ${inline(v)}`));
    else if (b.table) out.push(...[b.table.head, ...b.table.rows].map((r) => r.map(inline).join(' ')));
    else if (b.cards) out.push(b.cards.join(' '));
  }
  return out.join(' ');
}

// One searchable record per article, glossary term and tutorial.
export const ENTRIES = [
  ...ARTICLES.map((a) => ({ key: `article:${a.id}`, type: 'article', id: a.id, kind: a.kind, title: a.title, names: [a.title, a.id, ...(a.aliases || [])], summary: a.summary, text: blocksText(a.body), entry: a })),
  ...GLOSSARY.map((g) => ({ key: `term:${g.term}`, type: 'term', id: g.term, kind: g.kind, title: cap(g.term), names: [g.term, ...g.aliases], summary: g.text, text: g.example, entry: g })),
  ...TUTORIALS.map((t) => ({ key: `tutorial:${t.id}`, type: 'tutorial', id: t.id, kind: 'tutorial', title: t.title, names: [t.title, ...(t.aliases || [])], summary: t.blurb, text: t.pages.map((p) => `${p.title} ${blocksText(p.body)}`).join(' '), entry: t })),
];

// [[id]] -> the thing it names: an article (id, title or alias), a glossary term, or tutorial:<id>.
export function resolveLink(id) {
  const raw = String(id ?? '').trim();
  if (raw.startsWith('tutorial:')) { const t = TUTORIAL_BY.get(raw.slice(9)); return t ? { type: 'tutorial', entry: t, key: `tutorial:${t.id}` } : null; }
  const k = normTerm(raw);
  const a = ARTICLE_BY.get(k);
  if (a && (normTerm(a.id) === k || normTerm(a.title) === k)) return { type: 'article', entry: a, key: `article:${a.id}` };
  const g = findTerm(raw);
  if (g) return { type: 'term', entry: g, key: `term:${g.term}` };
  if (a) return { type: 'article', entry: a, key: `article:${a.id}` };
  return null;
}
export const entryByKey = (key) => ENTRIES.find((e) => e.key === key) || null;

const words = (s) => normTerm(s).split(/[^a-z0-9+/'-]+/).filter(Boolean);

// Score one entry against a query: names first (exact, prefix, word prefix), then summary, then body.
function score(e, q, qWords) {
  let best = 0;
  for (const n of e.names) {
    const nn = normTerm(n);
    if (nn === q) best = Math.max(best, n === e.names[0] || n === e.id ? 1000 : 900);
    else if (nn.startsWith(q)) best = Math.max(best, 700 - Math.min(nn.length - q.length, 60));
    else if (words(nn).some((w) => w.startsWith(q))) best = Math.max(best, 500 - Math.min(nn.length, 60));
    else if (nn.includes(q)) best = Math.max(best, 400 - Math.min(nn.length, 60));
  }
  if (best) return best + (e.type === 'article' || e.type === 'tutorial' ? 2 : 0);
  // every query word must turn up somewhere
  const hay = normTerm(`${e.names.join(' ')} ${e.summary} ${e.text}`);
  const hayWords = words(hay);
  let total = 0;
  for (const w of qWords) {
    if (normTerm(e.names.join(' ')).includes(w)) total += 60;
    else if (normTerm(e.summary).includes(w)) total += hayWords.includes(w) ? 30 : 20;
    else if (hay.includes(w)) total += hayWords.includes(w) ? 12 : 6;
    else return 0;
  }
  return total;
}

export function searchWiki(query, { limit = 40, kinds = null } = {}) {
  const q = normTerm(query);
  if (!q) return [];
  const qWords = words(q).filter((w) => w.length > 1 || q.length === 1);
  const hits = [];
  for (const e of ENTRIES) {
    if (kinds && !kinds.includes(e.kind)) continue;
    const s = score(e, q, qWords.length ? qWords : [q]);
    if (s > 0) hits.push({ ...e, score: s });
  }
  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits.slice(0, limit);
}

// Everything of one kind, alphabetical (tutorials keep their own order).
export function browse(kind) {
  const list = ENTRIES.filter((e) => e.kind === kind);
  return kind === 'tutorial' ? list : list.sort((a, b) => a.title.localeCompare(b.title));
}

// ── A card's way into the wiki ──────────────────────────────────────────────────────────────
// What the preview's Rules button lists in the wiki: the card's types, the glossary terms in its
// text, and the kind of effect it is (removal, card draw…). [{ key, title }], at most `limit`.
const TYPE_ARTICLES = { creature: 'creature', land: 'land', basic: 'basic land', artifact: 'artifact', enchantment: 'enchantment', planeswalker: 'planeswalker', battle: 'battle', kindred: 'kindred', tribal: 'kindred', legendary: 'legendary', snow: 'snow', aura: 'aura', equipment: 'equipment', vehicle: 'vehicle', saga: 'saga' };
// words nearly every card uses: no help as links
const EVERYDAY = new Set(['target', 'spell', 'battlefield', 'hand', 'library', 'card', 'tap', 'untap', 'player', 'opponent', 'creature', 'permanent', 'mana']);
const EFFECTS = [
  [/\bcounter target\b[^.]*\bspell\b/i, 'counterspell'],
  [/\b(destroy|exile) (target|another target|up to one target)\b/i, 'removal'],
  [/\b(destroy|exile) all\b|\beach creature\b[^.]*\b(dies|gets -)/i, 'board wipe'],
  [/\bdeals? \d+ damage to (any target|target (player|opponent|creature))/i, 'burn'],
  [/\bsearch your library for\b[^.]*\bland/i, 'ramp'],
  [/\bsearch your library for\b/i, 'tutor'],
  [/\bdraws? (a card|two cards|three cards|cards|x cards)\b/i, 'card draw'],
  [/\breturn\b[^.]*\bfrom (your|a) graveyard to the battlefield\b/i, 'reanimation'],
  [/\breturn target\b[^.]*\bto (its|their) owner's hand\b/i, 'bounce'],
  [/\bgets? \+\d+\/\+\d+ until end of turn\b/i, 'pump'],
  [/\b(you )?gain \d+ life\b/i, 'lifegain'],
  [/\badditional combat phase\b/i, 'extra combat'],
];
export function wikiLinksForCard(card, { limit = 8 } = {}) {
  if (!card) return [];
  const out = [];
  const seen = new Set();
  const add = (hit) => { if (hit && !seen.has(hit.key)) { seen.add(hit.key); out.push({ key: hit.key, title: hit.type === 'term' ? cap(hit.entry.term) : hit.entry.title }); } };
  const faces = card.faces?.length ? card.faces : [card];
  const typeLines = [card.type, ...faces.map((f) => f.type)].filter(Boolean).join(' ');
  for (const w of typeLines.split(/[\s—\-/]+/)) {
    const k = normTerm(w);
    if (TYPE_ARTICLES[k]) add(resolveLink(TYPE_ARTICLES[k]));
    else if (k === 'instant' || k === 'sorcery') add(resolveLink(k));
  }
  if (card.layout === 'adventure') add(resolveLink('adventure'));
  if (['split', 'modal_dfc', 'transform', 'flip'].includes(card.layout)) add(resolveLink('split card'));
  const text = [card.text, ...faces.map((f) => f.text)].filter(Boolean).join('\n').replace(/\([^)]*\)/g, ''); // reminder text aside
  for (const [re, id] of EFFECTS) if (re.test(text)) { add(resolveLink(id)); if (id === 'ramp') break; }
  // glossary terms: keywords first, then keyword actions, then game words (the everyday ones left out)
  const terms = new Map();
  for (const k of card.keywords || []) { const g = findTerm(k); if (g) terms.set(g.term, g); }
  for (const m of text.matchAll(TERM_PATTERN)) { const g = findTerm(m[1]); if (g && !g.set && !EVERYDAY.has(g.term)) terms.set(g.term, g); }
  const order = { keyword: 0, action: 1, game: 2 };
  for (const g of [...terms.values()].sort((a, b) => (order[a.kind] ?? 3) - (order[b.kind] ?? 3))) add({ type: 'term', entry: g, key: `term:${g.term}` });
  return out.slice(0, limit);
}
