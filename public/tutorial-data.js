// The reading guides shown in the wiki's Guides tab (wiki.js). Pages use the same blocks and inline marks as
// the wiki articles (see wiki-data.js). All text is our own words, written for this table.
//
//   { id, title, group: 'start' | 'modes' | 'deep', minutes, blurb, aliases, pages: [{ title, body }] }
//
// No DOM here: the node tests import this module.

export const GROUPS = [
  { id: 'start', title: 'Start here' },
  { id: 'modes', title: 'Game modes' },
  { id: 'deep', title: 'Deeper dives (optional)' },
];

export const TUTORIALS = [
  // ── The basics ───────────────────────────────────────────────────────────────────────────
  { id: 'basics', title: 'How to play Magic', group: 'start', minutes: 12, aliases: ['basics', 'learn to play', 'new player', 'rules', 'how to play'],
    blurb: 'The whole game in ten short pages: mana, spells, creatures, turns, combat and the stack.',
    pages: [
      { title: 'The goal', body: [
        'Magic is a duel between wizards. Each player starts with **20 life** (40 in Commander). Bring your opponents to 0 and you win.',
        'You do it with your deck: lands that make mana, and spells that you pay for with that mana. Creatures fight for you, other spells burn, destroy, draw cards or bend the rules.',
        'There are other ways to win or lose (running out of cards, poison), but most games end with creatures attacking until someone\'s life runs out.',
        { tip: 'This tutorial covers the rules. "Using the table" covers the buttons. You can open any underlined word to read more about it.' },
      ] },
      { title: 'Your deck and your hand', body: [
        'Your deck is your [[library]]: shuffled, face down, and secret. At the start you draw a hand of **seven cards**.',
        'With two players, a coin flip comes before that. Its winner chooses to **play** first or to **draw**: whoever goes first skips their first draw.',
        'Don\'t like your hand? Take a [[mulligan]]: shuffle it away, draw seven again, then put one card on the bottom for each mulligan you\'ve taken. A good hand usually has two to four lands.',
        'Each turn you draw one more card. If you ever need to draw and your library is empty, you lose, but that rarely happens.',
      ] },
      { title: 'Lands and mana', body: [
        'Lands are the fuel. You may play **one land per turn**, on your own turn. Playing a land is free.',
        'Tap a land (turn it sideways) to make mana. Each basic land makes one mana of its colour: Plains {W}, Island {U}, Swamp {B}, Mountain {R}, Forest {G}.',
        { cards: ['Mountain', 'Forest'] },
        'Mana doesn\'t last: unspent mana drains away at the end of each step. Your lands untap at the start of your next turn, ready to be used again.',
      ] },
      { title: 'Casting spells', body: [
        'Every spell has a [[mana cost]] in its top corner. {1}{R} means one mana of any colour plus one red. Tap lands to pay it, and the spell is cast.',
        'Spells come in kinds ([[card types]]). Some stay on the battlefield as [[permanent|permanents]]: creatures, artifacts, enchantments, planeswalkers. Others happen once and go to your [[graveyard]]: instants and sorceries.',
        'Most spells you can only cast on your own turn, in a [[main phase]], when nothing else is happening. **Instants** are the exception: cast them any time, even in the middle of your opponent\'s turn.',
        { cards: ['Lightning Bolt', 'Divination'] },
      ] },
      { title: 'Creatures', body: [
        'Creatures are your army. The numbers in the bottom corner are **power / toughness**: a 2/2 deals 2 damage and dies to 2 damage.',
        'A creature can\'t attack on the turn it arrives ([[summoning sickness]]). It can still block right away.',
        'Many creatures have keywords, short words that stand for rules: [[flying]], [[trample]], [[haste]], [[lifelink]]. Hover or right-click any keyword to read what it does.',
        { cards: ['Grizzly Bears', 'Serra Angel'] },
      ] },
      { title: 'A turn, step by step', body: [
        { steps: [
          '**Untap** all your tapped cards.',
          '**Upkeep**: "at the beginning of your upkeep" abilities happen.',
          '**Draw** a card.',
          '**Main phase**: play a land, cast spells.',
          '**Combat**: attack with your creatures.',
          '**Second main phase**: play a land if you haven\'t, cast more spells.',
          '**End step**, then **cleanup**: discard down to seven cards; damage on creatures wears off.',
        ] },
        'Then it\'s the next player\'s turn. On this table most of these steps fly by on their own.',
      ] },
      { title: 'Combat', body: [
        'In your combat phase, choose which untapped creatures attack. They tap as they attack.',
        'Your opponent then chooses blockers: each of their untapped creatures may block one attacker. Several can gang up on one attacker.',
        { list: [
          '**Unblocked** attackers deal their power as damage to the player.',
          '**Blocked** attackers and their blockers deal damage to each other at the same time.',
          'A creature that has taken damage equal to its toughness dies and goes to the graveyard.',
        ] },
        'Example: your 3/3 attacks, they block with a 2/2. The 2/2 takes 3 and dies; your 3/3 takes 2 and survives.',
        { tip: 'Attacking isn\'t free: a tapped creature can\'t block on your opponent\'s turn. That trade-off is most of the strategy in Magic.' },
      ] },
      { title: 'Responding: the stack', body: [
        'When someone casts a spell, it doesn\'t happen straight away. It goes on [[the stack]], and every other player gets a chance to respond with an instant.',
        'A response goes on top of the stack. When everyone is done, the stack resolves **top first**, so the last spell cast happens first.',
        'Example: you attack and your opponent casts [[card:Lightning Bolt]] at your creature. In response, you cast [[card:Giant Growth]] on it (+3/+3). Giant Growth resolves first, so your creature is big enough to survive the Bolt.',
        'A [[counterspell|counterspell]] is a response that stops a spell completely.',
      ] },
      { title: 'Other permanents', body: [
        { list: [
          '**[[artifact|Artifacts]]**: objects. Mana rocks, Equipment you attach to creatures, Vehicles.',
          '**[[enchantment|Enchantments]]**: lasting effects. [[aura|Auras]] stick to a creature, for better or worse.',
          '**[[planeswalker|Planeswalkers]]**: allies with loyalty and an ability each turn. Opponents can attack them.',
          '**[[battle|Battles]]**: something to attack and defeat for a reward.',
        ] },
        { cards: ['Bonesplitter', 'Pacifism'] },
      ] },
      { title: 'Ready to play', body: [
        'That\'s the game. Everything else is cards adding to or changing these rules, and every card tells you exactly what it does.',
        { list: [
          'Stuck on a word? Press `Ctrl+K` (`Cmd+K` on a Mac) and search for it.',
          'Next, read [[tutorial:app|Using the table]] for the buttons and shortcuts.',
          'Playing with three or four? See [[tutorial:ffa|Free-for-all]] or [[tutorial:commander|Commander]].',
          'Want to try it? Start the **Tutorial** under Learn: a whole game against a bot, one step at a time.',
        ] },
      ] },
    ] },

  // ── Using the table ──────────────────────────────────────────────────────────────────────
  { id: 'app', title: 'Using the table', group: 'start', minutes: 8, aliases: ['how to use', 'interface', 'controls', 'app tutorial', 'ui tour'],
    blurb: 'The screen, playing cards, combat, responding, and fixing anything the table can\'t do by itself.',
    pages: [
      { title: 'Around the table', body: [
        { list: [
          '**Bottom**: your hand. Hover to lift a card; your life and the mana you have sit on your panel beside it.',
          '**Middle**: the battlefield. Yours is below, opponents\' above.',
          '**Left**: whose turn it is, the phases, and your stops.',
          '**Right**: what just happened, or the spell waiting to resolve, then your library, graveyard and exile, and the buttons for your turn. The speech bubble at the top opens the whole log and the chat.',
        ] },
        'Free-for-all games give each opponent a strip at the top. Click an empty part of a strip to zoom in, `Esc` to zoom back out.',
      ] },
      { title: 'Playing cards', body: [
        'Cards you can play now **glow**. Double-click one to play it. Lands go straight onto the battlefield; spells go on the stack, and the table taps your lands to pay.',
        { list: [
          '**Drag** a card anywhere: onto the battlefield, the stack, the graveyard, back to your library.',
          '**Shift + double-click** to choose which lands pay.',
          '**Right-click** a card for every option it has.',
          'When a spell needs a target, click it. An arrow follows your mouse from the card.',
        ] },
        'Click a land to tap it for mana by yourself; the mana waits in your pool until you spend it.',
      ] },
      { title: 'Reading cards', body: [
        'Hover a card on the battlefield for a quick look. **Right-click** it to pin a large preview.',
        'Underlined words in a preview are keywords: click one and its explanation opens beside the card. Click more, there or in an explanation, and they stack up; each has a cross, and `Esc` closes the newest.',
        'Under each preview the table says whether the card **runs by itself**, **partly**, or **by hand**.',
        'And press `Ctrl+K` (`Cmd+K` on a Mac) or the book button at the top right of the table to search the whole rules wiki.',
      ] },
      { title: 'Moving the turn along', body: [
        'The gold button at the bottom right does the next thing: To combat, Attack, Block, Deal damage, End turn. `Space` presses it. **End turn** has its own button above it.',
        'The table skips any step where nobody has anything to do. It stops in your main phases, in combat, when someone can respond, and at your **stops**.',
        'Click a phase on the left to open its steps, and a step to add or remove a stop. `F` turns on **full control**, which stops at every step. Handy when you\'re holding a trick.',
        { keys: [['Space', 'Next step'], ['E', 'End turn'], ['F', 'Full control']] },
      ] },
      { title: 'Attacking and blocking', body: [
        { steps: [
          'Press **To combat**.',
          'Click each creature you want to attack with. With several opponents, pick who each one attacks. "All attack" sends everyone at once.',
          'Press **Attack**. The button says how much damage is on its way.',
          'Defending? Click one of your creatures, then the attacker it blocks. Then press **Block**.',
          'Damage is worked out and shown for you. If a card changes it, **Adjust damage** lets anyone fix the numbers before combat ends.',
        ] },
      ] },
      { title: 'Responding in time', body: [
        'When an opponent casts a spell, a bar appears over your hand, with a ring counting down a few seconds (the host chooses how many). Everyone gets it, so it doesn\'t give away who has a response.',
        { list: [
          '**Pass** (`Space`): you\'re done. When everyone passes, the spell resolves at once.',
          '**Hold** (`R`): stop the clock for up to 30 seconds to read and think.',
          '**Counter it** (`C`): shows up when you have a counterspell you can pay for. One click targets the spell and pays.',
          'Or just cast an instant: it goes on top of the stack and resolves first.',
        ] },
      ] },
      { title: 'When the table can\'t do it: by hand', body: [
        'Some cards aren\'t automated. They still work: you do what they say with the menus, and the log records it for everyone.',
        { list: [
          '**Right-click a permanent**: counters, P/T until end of turn, tap, move zones, attach, gain control, notes.',
          '**More, then "Give keywords this turn…"**: switch on flying, trample, haste, menace and more. The rules use them at once and they wear off at end of turn.',
          '**Right-click a player** (or yourself): life, poison, energy, make any token, untap all, draw, mill, scry, search, reveal, dice.',
          'Options that say "anyway" or "by hand" skip the rules checks, for cards that break the rules.',
        ] },
        { tip: 'Choice dialogs have a "See the board" button: fold it away, look at the board, then come back.' },
      ] },
      { title: 'Decks and games', body: [
        { list: [
          '**Decks**: yours, ones ready to play, your friends\', and every official deck to import in one click. A deck\'s page says how much of it runs by itself.',
          '**Deckbuilder**: search every card, paste a list, check legality.',
          '**Create a table**: share the code, pick a mode and a deck, press **I\'m ready**. The host can add bots to empty seats.',
        ] },
        'Settings (in the menu under your name, or the gear at a table) has card size, animation speed, sound, auto-pay and keybinds. Press `?` in a game for every shortcut.',
      ] },
    ] },

  // ── Modes ────────────────────────────────────────────────────────────────────────────────
  { id: 'ffa', title: 'Free-for-all', group: 'modes', minutes: 4, aliases: ['ffa', 'multiplayer', 'free for all'],
    blurb: 'Three or four players, everyone for themselves. What changes from a duel, and how to survive the crowd.',
    pages: [
      { title: 'What changes', body: [
        { table: { head: ['', '1v1', 'Free-for-all'], rows: [
          ['Players', '2', '3 or 4'],
          ['Life', '20', '20'],
          ['First player draws?', 'No', 'Yes, everyone draws'],
          ['Who you attack', 'Your opponent', 'Any opponent, chosen per creature'],
          ['When someone loses', 'Game over', 'They leave; the rest play on'],
        ] } },
        'Turn order goes around the table. Everything else plays exactly like a duel.',
      ] },
      { title: 'Attacking several opponents', body: [
        'Each attacking creature chooses its own target: a player, or one of their planeswalkers or battles. You can split your attack.',
        'Only the player being attacked can block that creature. On this table you pick the target as you click each attacker; "All attack" asks for one opponent.',
        '"Each opponent" effects hit everyone, so they\'re much stronger in multiplayer.',
      ] },
      { title: 'Playing the table', body: [
        { list: [
          'Don\'t be the biggest threat too early: two players can gang up on you.',
          'Leave blockers back. With more opponents, more creatures can come at you.',
          'Board wipes and "each opponent" cards get better; single-target removal gets worse. Save removal for whatever threatens everyone.',
          'Deals are part of the game: "I won\'t attack you if you leave my creature alone." Nothing makes them binding.',
        ] },
      ] },
      { title: 'When a player loses', body: [
        'A player at 0 life (or who concedes) leaves the game. Everything they own leaves with them, including their creatures you had stolen. Their spells on the stack vanish.',
        'The others keep playing. The losing player can stay and watch. The last player left wins.',
        'Responding takes longer with more players: a spell waits until everyone else passes or the timer runs out.',
      ] },
    ] },

  { id: 'commander', title: 'Commander', group: 'modes', minutes: 6, aliases: ['edh', 'commander guide', 'commander mode'],
    blurb: '100-card decks led by a legendary commander. Command zone, tax, colour identity and 21 commander damage.',
    pages: [
      { title: 'The deck', body: [
        { list: [
          '**Exactly 100 cards**, one of which is your [[commander]]: a legendary creature that leads the deck.',
          '**Singleton**: only one copy of each card, except basic lands.',
          '**[[colour identity|Colour identity]]**: every card must use only your commander\'s colours (counting mana symbols in its text too).',
        ] },
        { cards: ['Krenko, Mob Boss'] },
        'Krenko is red, so a Krenko deck may play red cards, colourless cards and Mountains, and nothing with other colours.',
      ] },
      { title: 'The command zone', body: [
        'Your commander starts the game face up in the [[command zone]], not in your library. You can cast it from there whenever you could cast that creature.',
        'Each time you cast it from the command zone after the first, it costs **{2} more** ([[commander tax]]). Second cast +{2}, third +{4}, and so on.',
        'If your commander would go to the graveyard or exile (or your hand or library), you may move it back to the command zone instead, ready to recast.',
        { tip: 'On this table the command zone sits with your piles on the right. Its cost already includes the tax.' },
      ] },
      { title: 'Life and commander damage', body: [
        'Everyone starts at **40 life**, so games last longer and big spells have time to matter.',
        'A player who has taken **21 combat damage from one commander** loses, whatever their life total. Damage from different commanders doesn\'t add up.',
        'Your plate tracks commander damage from each opponent\'s commander, filled in automatically from combat.',
      ] },
      { title: 'How it differs from free-for-all', body: [
        { table: { head: ['', 'Free-for-all', 'Commander'], rows: [
          ['Deck', '60+ cards, 4 copies', 'Exactly 100, singleton'],
          ['Life', '20', '40'],
          ['Extra loss', 'None', '21 commander damage'],
          ['Mulligan', 'Normal', 'First one free'],
          ['Players', '3–8', '2–8'],
        ] } },
        'Commander can be played one against one, but it\'s built for three or four.',
      ] },
      { title: 'Building a Commander deck', body: [
        'A rough recipe that works for most decks (a starting point, not a rule):',
        { list: [
          '**36–38 lands**, more if your deck is expensive.',
          '**About 10 [[ramp]]** cards: mana rocks and land fetchers.',
          '**About 10 [[card draw]]** cards, since 100 cards and long games run hands dry.',
          '**8–10 [[removal]]** spells, plus two or three [[board wipe|board wipes]].',
          'The rest: cards that do what your commander wants.',
        ] },
        { cards: ['Sol Ring', 'Command Tower', 'Arcane Signet'] },
        'The deck library shows legality and colour identity, and the official deck browser has many ready-made Commander decks.',
      ] },
    ] },

  // ── Deeper dives ─────────────────────────────────────────────────────────────────────────
  { id: 'deep-combat', title: 'Combat in depth', group: 'deep', minutes: 5, aliases: ['combat deep dive', 'damage assignment', 'combat keywords'],
    blurb: 'First strike, double strike, trample, deathtouch, several blockers and combat tricks.',
    pages: [
      { title: 'Damage order and first strike', body: [
        'Normally all combat damage is dealt at once. If any creature has [[first strike]] or [[double strike]], there\'s an extra damage step first: those creatures deal damage, creatures that died are removed, then everyone else deals damage.',
        'A 2/2 first striker blocking a 2/2 kills it before it can hit back. A double striker deals damage in both steps.',
      ] },
      { title: 'Several blockers', body: [
        'Several creatures can block one attacker. The attacker splits its damage between them as its controller chooses, but must give each blocker lethal damage before moving to the next.',
        '[[menace]] requires at least two blockers. [[deathtouch]] makes 1 damage lethal, so a deathtouch attacker can kill several blockers with a little damage each.',
      ] },
      { title: 'Trample', body: [
        'A blocked [[trample|trampler]] only has to assign lethal damage to its blockers; the rest goes to the player. A 6/6 trampler blocked by a 2/2 deals 2 to the blocker and 4 to the player.',
        'Deathtouch plus trample: 1 damage counts as lethal, so almost everything tramples over.',
      ] },
      { title: 'Combat tricks and timing', body: [
        'The best time for a pump spell or removal is usually **after blockers are declared**: the blocks can\'t change any more.',
        'As the defender, killing an attacker before blocks (in declare attackers) stops its damage. As the attacker, tapping a would-be blocker at the beginning of combat clears the way.',
        { cards: ['Giant Growth'] },
      ] },
    ] },

  { id: 'deep-stack', title: 'The stack and priority', group: 'deep', minutes: 5, aliases: ['stack deep dive', 'priority', 'responding', 'lifo'],
    blurb: 'Who can act when, what can be responded to, and what happens all at once.',
    pages: [
      { title: 'Priority', body: [
        'Only the player with [[priority]] can cast a spell or use an ability. The active player gets it first in each step; after they act or pass, it goes around the table.',
        'When everyone passes in a row with something on the stack, the top item resolves. When everyone passes with the stack empty, the game moves to the next step.',
        'On this table the response window is this priority round, run on a timer.',
      ] },
      { title: 'What uses the stack', body: [
        { list: [
          '**Spells**: every spell you cast.',
          '**Activated abilities** ("{2}, {T}: draw a card"), except mana abilities.',
          '**Triggered abilities** ("When this enters…", "At the beginning of your upkeep…").',
        ] },
        'Playing a land, mana abilities, [[state-based actions]] and turn-based actions (untapping, drawing for the turn) don\'t use the stack, so nobody can respond to them.',
      ] },
      { title: 'Last in, first out', body: [
        'The stack resolves from the top. If you cast A, they respond with B, you respond with C: C resolves first, then B, then A.',
        'A spell checks its targets when it resolves. If they\'re all gone or illegal, the spell does nothing. That\'s why giving your creature [[hexproof]] in response to removal saves it.',
        '[[split second]] spells can\'t be responded to with spells at all.',
      ] },
      { title: 'State-based actions', body: [
        'Between every spell and ability the game checks a few things and fixes them at once: creatures with lethal damage or 0 toughness die, players at 0 life lose, a planeswalker at 0 loyalty goes away, extra copies of a legend go away.',
        'Triggers caused by those changes then go on the stack, the active player\'s first.',
      ] },
    ] },

  { id: 'deep-abilities', title: 'Abilities: static, triggered and activated', group: 'deep', minutes: 4, aliases: ['abilities', 'triggers', 'activated', 'static'],
    blurb: 'How to read the three kinds of abilities printed on cards.',
    pages: [
      { title: 'Three kinds', body: [
        { table: { head: ['Kind', 'Looks like', 'Uses the stack?'], rows: [
          ['[[static ability|Static]]', '"Creatures you control get +1/+1."', 'No, it\'s always on'],
          ['[[triggered ability|Triggered]]', '"When / Whenever / At…"', 'Yes'],
          ['[[activated ability|Activated]]', '"Cost: effect", like "{T}: Add {G}."', 'Yes (mana abilities don\'t)'],
        ] } },
      ] },
      { title: 'Costs', body: [
        'Everything before the colon is the cost, paid in full before the ability goes on the stack: mana, {T} (tap this), sacrificing something, discarding, paying life.',
        'A creature can\'t use a {T} ability while it has [[summoning sickness]]. Abilities without {T} can be used straight away.',
        'Unless the ability says otherwise, you can activate it any time you have priority, as often as you can pay.',
      ] },
      { title: 'Triggers', body: [
        '"When this enters" (an enters trigger) and "when this dies" are the most common. "Whenever" can happen many times; "at the beginning of" happens at a set step.',
        'A trigger that says "you may" lets you choose as it resolves. For one that keeps asking, tick **Always yes to this**. If several of your triggers happen at once, you choose their order.',
        { cards: ['Llanowar Elves'] },
      ] },
    ] },

  { id: 'deep-types', title: 'Card types and subtypes', group: 'deep', minutes: 5, aliases: ['types deep dive', 'card types guide', 'supertypes'],
    blurb: 'Every card type, the supertypes, and the special kinds: Auras, Equipment, Vehicles, Sagas and two-part cards.',
    pages: [
      { title: 'Permanents and one-shots', body: [
        'Lands, creatures, artifacts, enchantments, planeswalkers and battles are **permanents**: they stay on the battlefield. Instants and sorceries are **one-shot** spells.',
        'All permanents except lands are cast as spells first, so they can be countered. Lands are simply played.',
        'See [[card types]] for the timing of each.',
      ] },
      { title: 'Supertypes', body: [
        '**Legendary**: one of each name per player ([[legend rule]]). **Basic**: the five basic lands (and Wastes), unlimited in any deck. **Snow**: matters only for snow cards.',
        '**Kindred** (once called Tribal) gives a non-creature card creature types.',
      ] },
      { title: 'Things that attach', body: [
        '[[aura|Auras]] are cast targeting what they enchant and fall off (to the graveyard) when it leaves.',
        '[[equipment|Equipment]] attaches for its [[equip]] cost and stays behind when the creature dies.',
        '[[vehicle|Vehicles]] aren\'t attached; [[crew]] them with creatures to make them creatures for a turn.',
        { cards: ['Rancor', 'Bonesplitter', 'Smuggler\'s Copter'] },
      ] },
      { title: 'Two-part and story cards', body: [
        { list: [
          '[[saga|Sagas]]: one chapter a turn, then gone.',
          '[[adventure|Adventures]]: cast the little spell, then the creature from exile.',
          '[[double-faced card|Double-faced cards]]: transform to the back face, or pick a face to play.',
          '[[split card|Split cards]]: two spells on one card; cast either.',
        ] },
      ] },
    ] },

  { id: 'deep-keywords', title: 'The everyday keywords', group: 'deep', minutes: 5, aliases: ['keywords guide', 'evergreen keywords', 'keyword deep dive'],
    blurb: 'The keywords you\'ll meet in almost every game, grouped by what they do.',
    pages: [
      { title: 'Getting through', body: [
        { list: ['[[flying]]: blocked only by flyers and [[reach]].', '[[menace]]: needs two or more blockers.', '[[trample]]: extra damage spills over to the player.'] },
        { cards: ['Serra Angel'] },
      ] },
      { title: 'Winning fights', body: [
        { list: ['[[first strike]] and [[double strike]]: hit first (and again).', '[[deathtouch]]: any damage kills.', '[[lifelink]]: damage dealt also gains you life.', '[[vigilance]]: attacks without tapping, so it can still block.'] },
      ] },
      { title: 'Speed', body: [
        { list: ['[[haste]]: attack the turn it arrives.', '[[flash]]: cast any time you could cast an instant.', '[[defender]]: the opposite of speed; it can\'t attack.'] },
      ] },
      { title: 'Staying alive', body: [
        { list: ['[[hexproof]]: opponents can\'t target it.', '[[ward]]: opponents\' spells targeting it are countered unless they pay extra.', '[[indestructible]]: "destroy" and lethal damage don\'t kill it.', '[[protection]]: from a colour or quality: can\'t be blocked, targeted, damaged or enchanted by it.'] },
        'Want more? Search the wiki for any keyword, or right-click it on a card.',
      ] },
    ] },

  { id: 'deep-mana', title: 'Mana, colours and costs', group: 'deep', minutes: 4, aliases: ['mana guide', 'colours guide', 'colors', 'costs'],
    blurb: 'The five colours, reading costs, mana value, and costs that change: kicker, flashback, reductions.',
    pages: [
      { title: 'The colours', body: [
        'Each colour has a personality and its own tools. See [[colours]] for the full list.',
        'Two-colour decks combine strengths: white-blue control (removal and counters), black-green midrange (removal and big creatures), red-something aggro (fast damage).',
      ] },
      { title: 'Reading a cost', body: [
        'Numbers are generic mana, payable with any colour. Coloured symbols need that colour. Add them up for the [[mana value]] (it used to be called converted mana cost).',
        'See [[mana symbols]] for {X}, hybrid, Phyrexian and colourless {C}.',
      ] },
      { title: 'Costs that change', body: [
        { list: ['**Additional costs**: [[kicker]] (pay more for a bigger effect), sacrificing a creature as you cast.', '**Alternative costs**: [[flashback]] from the graveyard, [[evoke]], [[spectacle]], [[dash]].', '**Reductions**: [[affinity]], [[convoke]], [[improvise]], [[delve]], or "spells you cast cost {1} less".'] },
        'Mana value never changes because of these: a kicked spell still has the mana value printed on it.',
      ] },
    ] },

  { id: 'deep-counters', title: 'Counters, tokens and copies', group: 'deep', minutes: 4, aliases: ['counters guide', 'tokens guide', 'copies'],
    blurb: '+1/+1 and other counters, token creatures and artifacts, and how copies work.',
    pages: [
      { title: 'Counters', body: [
        '[[+1/+1 counter|+1/+1 counters]] make a creature permanently bigger; -1/-1 counters smaller. A +1/+1 and a -1/-1 counter on the same creature cancel out and are both removed.',
        'Other counters mark things: [[loyalty]] on planeswalkers, lore on Sagas, [[poison]] on players (10 and you lose), and keyword counters like a flying counter.',
        '[[proliferate]] adds one more of each kind of counter already there, on anything you choose.',
      ] },
      { title: 'Tokens', body: [
        '[[token|Tokens]] are permanents created by effects; they aren\'t cards. If a token leaves the battlefield it stops existing, so bouncing or exiling it is permanent.',
        'Common artifact tokens: [[treasure|Treasure]] (sacrifice for one mana of any colour), [[food|Food]] (gain 3 life), [[clue|Clue]] (draw a card).',
      ] },
      { title: 'Copies', body: [
        'A [[copy]] of a spell or permanent copies what\'s printed on it, plus other copy effects, but not counters, damage, Auras or pump effects on it.',
        'A copy of a spell isn\'t cast, so "whenever you cast" triggers don\'t see it.',
      ] },
    ] },
  { id: 'deep-ring', title: 'The Ring tempts you', group: 'deep', minutes: 3, aliases: ['ring', 'the ring', 'ring-bearer', 'ring bearer', 'tempts', 'lord of the rings'],
    blurb: 'The One Ring from the Middle-earth cards: choosing a Ring-bearer, the four abilities, and where to see them on the table.',
    pages: [
      { title: 'What it means', body: [
        'Some Middle-earth cards say "[[the ring tempts you|the Ring tempts you]]". Each time, two things happen: you **choose a Ring-bearer**, and **the Ring gains its next ability**.',
        'Your Ring-bearer is one creature you control. You choose it every time the Ring tempts you: keep the same one or move the Ring to another creature. With no creature, you choose nothing, but the Ring still gains its ability.',
        'The Ring itself is yours for the rest of the game and can\'t be removed. On this table it shows like an [[emblem]].',
        { cards: ['Fiery Inscription', 'In the Darkness Bind Them'] },
      ] },
      { title: 'The four abilities', body: [
        'The first temptation gives the Ring ability 1, the second adds ability 2, and so on, up to four. After that, temptations still let you choose a Ring-bearer and still count for cards that care.',
        '**1.** Your Ring-bearer is legendary and can\'t be blocked by creatures with greater power.',
        '**2.** Whenever your Ring-bearer attacks, draw a card, then discard a card.',
        '**3.** Whenever your Ring-bearer becomes blocked by a creature, that creature\'s controller sacrifices it at end of combat.',
        '**4.** Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.',
        { tip: 'A legendary Ring-bearer follows the [[legend rule]]: choosing a creature that shares its name with another legend you control means keeping only one.' },
      ] },
      { title: 'On the table', body: [
        'When a scripted card makes the Ring tempt you, a dialog asks **"Choose your Ring-bearer"**. Pick one of your creatures. With only one creature, it\'s chosen for you.',
        'On a card that isn\'t scripted, right-click it and use its **The Ring tempts you** button, then click your Ring-bearer on the table.',
        'Your player plate gets a **The Ring 1/4** chip (the number is how many abilities it has). Hover it to read the abilities the Ring has so far. The Ring-bearer\'s type line reads "Legendary", and the game does the rest: the blocking limit, the loot, the end-of-combat sacrifice and the 3 life.',
        'The Ring-bearer stops being one if it leaves the battlefield or changes control. The Ring\'s abilities stay; the next temptation gives it a new bearer.',
        { tip: 'Cards that ask "if the Ring has tempted you two or more times this game" (Frodo) count every temptation, even past the fourth.' },
      ] },
    ] },
];
