# MTG Online: Design Doc

Dec 9, 2026 · @Mitchell

## Overview

MTG Online is a private, browser-based Magic: The Gathering table for three friends. It's built on the Clank codebase and hosted on one person's machine. It runs the rules automatically wherever a card is scripted. Where a card isn't scripted, it falls back to a manual tabletop, so any card can be played from day one.

**Who it's for:** three players who already own and play paper Magic. It's personal use only and not distributed.

**Design pillars**

1. **Automate the boring, never block the fun.** Mana, steps, combat damage and the stack run on their own. A card the engine doesn't understand never stops the game.
2. **Instant speed feels instant.** Responding with a counter is one click in a short window, and the window looks the same whether or not you hold anything.
3. **Fair by agreement.** Custom cards and decks are allowed, but only once every player has approved them.
4. **Looks like Magic.** It uses an MTGA-style table with large cards framed like real ones. A right-click explains any card or keyword.
5. **Small, testable steps.** Each milestone is playable on its own, and the rules have tests in the same style as Clank's `node --test` suite.

**Out of scope for v1:** full Comprehensive Rules coverage, ranked matchmaking, mobile-first layout, and drafting.

## Architecture

The game starts as a copy of the Clank repo in a new repo, not a shared library; with three users, copying is simpler than keeping two games in step. Clank's server, lobbies, storage, profiles and controller support carry over almost unchanged. The rules engine, table UI and card rendering are new.

```text
Browser client                Node server (host PC)                Disk on the host
- Table UI (new)        <->   - WebSocket server (reused)    <->   - Decks, profiles (reused)
- Cards + previews (new)      - Rules engine (new)                 - Custom sets (new)
- Deckbuilder, editor         - Effects + keywords (extended)      - Card index + art (new)  <- Scryfall weekly bulk
- Gamepad + sound (reused)    - Response timers (new)              - Saved games (new)
                              - Bots + sims (extended)
```

The browser and server talk over one WebSocket: players send actions, and the server sends back filtered events. The server is the only place rules run, and it reads and writes plain JSON files on the host's disk.

**Module map (server)**

| File | Job | Source |
| --- | --- | --- |
| `server/index.js` | HTTP, WebSocket, lobbies, bot scheduling | Clank, lightly changed |
| `game/engine.js` | turns, priority, stack, state-based actions | new (Clank's `act` / `stateFor` shape kept) |
| `game/effects.js` | runs effect objects | Clank's interpreter, extended |
| `game/layers.js` | computes power, toughness, types and abilities | new |
| `game/combat.js` | attackers, blockers, damage | new |
| `game/windows.js` | response windows and timers | new |
| `game/keywords.js` + `glossary.js` | keyword rules and glossary text | new |
| `cards/` | card definitions, one file per set | Clank's layout |
| `scryfall/` | bulk import, search index, art cache | new |
| `ai.js`, `scripts/simulate.mjs` | bots and sims | Clank's pattern, new heuristics |

## Game state model

The server holds one authoritative `Game` object. Every client gets a filtered copy of it after each change, using the same `stateFor(playerId)` pattern Clank uses. Nothing the client sends is trusted beyond "I want to do X."

**Objects.** Every card in a game is an *object* with a unique `uid`, an `oracleId` that points at its card definition, an `owner` and a `controller`. A card that changes zones becomes a new object with a new `uid`, as the real rules say. That makes "exile it, then return it" and "target becomes illegal" fall out naturally.

**Zones**

| Zone | Per player? | Ordered? | Who can see it |
| --- | --- | --- | --- |
| Library | yes | yes | nobody (count only) |
| Hand | yes | no | owner (others see count) |
| Battlefield | shared | no | everyone |
| Graveyard | yes | yes | everyone |
| Exile | shared | no | everyone (face-down cards: owner only) |
| Stack | shared | yes | everyone |
| Command | yes | no | everyone (Commander mode) |

**Permanent state** on the battlefield: tapped, summoning-sick, face-down, attached to (auras and equipment), damage marked this turn, and counters as a map (`{ "+1/+1": 2, "loyalty": 3 }`).

**Player state:** life, poison counters, mana pool (by colour plus colourless), lands played this turn, a `lost` flag, and per-turn flags such as "drew from an empty library."

**Computed characteristics.** Power, toughness, types, colours and abilities are never stored on the object. They are computed on read: printed values, then continuous effects applied in timestamp order. v1 uses a simplified layer order: copy, then control, then type, then abilities, then power/toughness setting, then modifications, then counters. That covers nearly every card three friends will play.

**Event log.** Every change emits an event (`zoneChange`, `damage`, `lifeChange`, `tap`, `counterAdded`, and so on). Triggers listen to events, the UI animates from them, and the game log is built from them. Clank already has a game log; this turns it into structured data.

## Turn structure, priority and the stack

The engine runs the real turn structure, but players only see a step when they can do something in it. Everything else passes automatically, the same way MTGA works.

**Turn steps**

1. **Untap:** untap your permanents. No priority.
2. **Upkeep:** "at the beginning of your upkeep" triggers.
3. **Draw:** draw a card. The first player skips this on turn 1 in 1v1.
4. **Main 1:** play a land (one per turn) and cast sorcery-speed spells.
5. **Combat:** beginning of combat, declare attackers, declare blockers, damage, end of combat (see Combat).
6. **Main 2:** as Main 1.
7. **End step:** "at the beginning of the end step" triggers.
8. **Cleanup:** discard down to 7, remove damage, and end "until end of turn" effects.

**Priority.** After any spell or ability is put on the stack, and at the start of each step, players get priority in turn order starting with the active player. The top of the stack resolves only when every player has passed in a row. Then the active player gets priority again.

**Auto-pass rules** (the part that saves time)

- A player with no legal action passes instantly. "Legal action" means a castable instant or flash card, an activatable ability, or a mana ability that would enable one.
- A player who can act gets a response window (see the next section) instead of a blocking prompt.
- **Phase stops:** each player can tick the steps where they always want to stop, such as an opponent's end step. These are saved per player, like MTGA's phase ladder, and carry over to every game they play.
- **Full control** (toggle, `F`): stop at every priority, for tricky turns.
- **Auto-skip** (toggle beside Full control, on by default): steps and prompts that offer no choice go by on their own. Your main phase is skipped when you have nothing to play (no land, castable card, ready ability or unscripted permanent with an ability); declare blockers is answered "no blocks" for a defender with no legal blocker and nothing to cast; and when the attacker also has nothing to do there, damage is dealt without a "Deal damage" click. Damage dealt that way opens one short window for every player, the attacker included, so anyone can still Adjust it (opening Adjust holds the window). A stop you set on a step still stops there. Turned off, play waits in every main phase and combat prompt as before.
- **Pass until…** (`Space` held): skip ahead to the next turn or the next time something goes on the stack. On your own turn it ends the turn first. Until your next turn begins, or a spell or ability goes on the stack where you'd get a window, you get no step windows (your stops and full control included) and no damage window; a prompt that needs you, such as declaring blockers, still waits. A pulsing **Passing · stop** button on the phase ladder, or a tap of Space, ends it. Only you can see that you're passing.

**The stack** is an ordered list of spell and ability objects. Each one holds its source, its controller, its chosen targets, X and modes, and the paid costs. When it resolves, the engine re-checks its targets. If every target is now illegal, it "fizzles," as the rules say.

**State-based actions** run before anyone gets priority: a player at 0 life or 10 poison loses, a creature with lethal damage or 0 toughness dies, the legend rule applies, and auras with no legal object fall off.

## Counterspells and response windows

When an opponent casts a spell, every other player gets the same short response window. A player holding a counter they can afford sees a glowing Counter button and wins the race with one click. Everyone else sees the same timer with only a Pass button, so the pause never reveals who is holding something.

**How a window works**

1. A spell goes on the stack. The server opens a window for every player except its caster, lasting 4 seconds by default (a lobby setting from 2 to 8).
2. Each player's client shows a timer bar over the stack. The Counter button shows only if that player has a legal response: the card in hand, enough mana from untapped sources, and a valid target.
3. The window closes when the timer runs out, or early once **every** player in it has clicked Pass. It never closes early just because someone has no response, so clicking is the only shortcut.
4. **Hold** (`R`, for "read"; `H` already shuffles) freezes the timer for that player, up to 30 seconds, for reading the card. Everyone sees "Mitchell is thinking."

**What Counter does in one click**

- **Target:** if one spell is on the stack, it's picked automatically. If there are several, the client asks you to click one; the top one is pre-selected.
- **Mana:** the engine pays for you. It taps the sources that leave the most of your other spells castable, the same choice MTGA's auto-pay makes. Shift-click opens manual payment.
- **Choice:** if you hold more than one response, the button opens a small fan of them.

**Counter wars.** Your counter is a spell too, so it opens a new window for everyone else, including the original caster. Windows nest until nobody responds, then the stack resolves from the top. Each layer shows as a card stacked in the stack panel, with arrows to its target.

**Conditional counters** ("counter target spell unless its controller pays 3," for example) prompt the affected player with "Pay 3?" and a cost preview. If they can't pay, the prompt is skipped.

**Multiplayer.** In free-for-all, every non-caster gets the window at the same time. If two players respond, both spells go on the stack in turn order (active player first), which is how the real rules order simultaneous actions.

**Other instant-speed actions** (combat tricks, removal, activated abilities) use the same window, which is why it's called a response window rather than a counter window. Triggered abilities get the same uniform window by default, so they never leak information either. A lobby setting switches them to open only when someone can respond, which is faster but leaks a little.

## Combat

Combat is fully automated: players choose attackers and blockers by clicking, and the engine works out the damage, including first strike, trample and deathtouch.

**Declaring attackers**

- Click your creatures to toggle them as attackers. An attacking creature slides forward and tilts, like MTGA.
- In free-for-all, dragging an attacker onto an opponent's portrait (or one of their planeswalkers) picks what it attacks. **Attack all** sends everything at the player you last chose.
- With more than one thing to attack, clicking an attacker always asks which one it attacks, on the table as a spell's target is chosen: the opponents' plates (and their planeswalkers and battles) light up, an arrow runs from the attacker, and you click one (**List** gives the same choice as a list). Hold **Shift** and click several creatures, then release Shift, to send that group at one opponent with a single question. Goaded creatures are offered only the opponents they may attack.
- Creatures that can't attack (summoning sick, tapped, "can't attack") are greyed out. Hovering one shows why. Their menu still offers **Attack anyway**, for cards the engine doesn't understand (the log says so).
- Confirm with **Attack** (`Space`): attackers tap (not with vigilance) and play moves to declare blockers. Confirming with no attackers skips straight to end of combat (rule 508.8). Attack costs and "whenever attacks" triggers then happen, with a response window.

**Declaring blockers**

- The defending player clicks one of their creatures, then the attacker it blocks. A line joins them.
- Several blockers on one attacker are fine. The attacker's controller then orders them for damage; the default puts lethal on each in turn.
- The engine checks evasion (flying, reach, menace, "can't be blocked") as you go and refuses illegal blocks with a reason.
- **Auto-block** is off by default. It would suggest blocks but never confirm them for you.
- Each defending player confirms with **Done blocking**. Once every defending player has, the attacking player chooses how damage is dealt.

**Damage**

- Once blocks are in, the attacking player presses **Deal damage** (or Next step) and the game always works the damage out itself (decided 13 Dec 2026: no choice between automatic and by hand).
- The damage is dealt at once. Until combat moves on, any player can open **Adjust damage** to change how much each creature and player took; life moves by the difference. Lifelink and commander damage come from the automatic numbers and are fixed by hand if an adjustment changes them.
- Creatures with lethal damage die when the damage step ends, so an adjustment can still save them.
- A player brought to 0 life (or 21 commander damage) by combat damage loses at once, and the damage is final: no adjusting after that.
- First strike and double strike get their own damage step only when a creature in combat has one of them.
- Damage goes out at once. Trample assigns lethal to blockers first (1 per blocker with deathtouch), then the rest to the player. Lifelink and deathtouch apply as damage lands.
- Tricks between blocks and damage use the normal response window.

**Skipping empty combat steps**

- If no creatures are declared as attackers, the declare blockers and combat damage steps are skipped (rule 508.8). End of combat still happens, so its triggers fire. Judge this when attackers are declared, never earlier: a creature can still be flashed in, made or untapped during beginning of combat.
- Every other combat step always happens, even with no possible blockers or no damage to deal: declare blockers is the main window for combat tricks, and power can change right up until damage. Those steps go by through auto-pass instead: when nobody has a stop there, the step passes in a blink, but a stop or a possible response still gets its window.

**On the creatures.** Every creature shows its health, toughness minus damage taken, in a small marker that turns red once it is hurt. A summoning-sick creature shows a sleeping marker until it can attack; a creature with haste never shows it.

**Multiplayer specifics.** You may attack different opponents with different creatures. Only the player being attacked can block those creatures. Every player not in a fight still gets response windows for tricks.

**Sandbox override.** Any player can right-click a creature and choose **Adjust combat** to fix damage by hand if an unscripted card changes the maths. The change is logged.

## Costs, choices and card types

Casting follows the real order: announce, choose modes and X, choose targets, pay costs, then put the spell on the stack. The client walks you through only the choices a card actually has, so a plain creature is one drag and done.

**Mana**

- Lands and mana creatures are tapped automatically when you cast, using the same "leave the most options open" rule as Counter. Clicking a land yourself first adds its mana to your pool, which empties at the end of each step.
- Supported cost symbols: generic, coloured, colourless (`{C}`), hybrid, Phyrexian (pay 2 life instead), snow, and `{X}`.
- For **X**, a slider appears, capped at the most you can pay.

**Other choices**

- **Modal spells** ("choose one—"): a small menu of the modes before targeting.
- **Additional and alternative costs** (kicker, flashback, discard or sacrifice as a cost): a toggle on the cast menu, which opens when the card has more than one way to cast it.
- **Order of simultaneous triggers:** you get a drag-to-order list only when you control two or more triggers that matter; otherwise the engine orders them.
- **"May" abilities:** a yes/no toast with an "always yes for this card" tick box.

**Card types and layouts**

| Type or layout | v1 handling |
| --- | --- |
| Creatures, instants, sorceries, artifacts, enchantments, lands | full |
| Planeswalkers | full: loyalty counters, one activation per turn at sorcery speed, attackable |
| Tokens and copies | full: tokens are objects with no card; copies use the copy layer |
| Auras and equipment | full: attach, equip cost, fall off when illegal |
| Double-faced (transform, modal) | full: right-click shows both faces; a flip button for modal cards when casting |
| Sagas, classes, battles | partial: lore counters automatic, chapters scripted per card |
| Split, adventure, flip and meld cards | sandbox at first |
| Emblems | full: a small badge by the player's portrait |

**Replacement and prevention effects** ("if this would die, exile it instead," "prevent the next 3 damage") are scripted as hooks on events, checked before the event happens. When two apply to the same event, the affected player picks the order. These are the hardest part of the rules, so each one is scripted per card, never generically.

**Hidden zones**

- **Search your library:** a private grid of the library, filtered to legal choices, then an automatic shuffle.
- **Scry and surveil:** the top cards in a strip; drag each to top or bottom (or graveyard), and reorder.
- **Reveal:** the card shows to everyone for 3 seconds and goes in the log.
- **Look at an opponent's hand:** a private overlay for the looking player.

**Misclick takeback.** Until anyone else has had priority, you can undo your own last action with `Z` (casting the wrong card, tapping the wrong land). Once someone else has seen and passed on it, it's locked in. That keeps takebacks fair and response windows honest.

## Card scripting

Cards are plain data, as in Clank: a definition object plus a list of effects that one interpreter (`effects.js`) knows how to run. Adding a card never means touching the engine. The MTG version adds four things Clank doesn't have: targets, triggers, static abilities and keywords.

**A card definition**

```js
{
  id: 'counterspell', name: 'Counterspell',
  cost: '{U}{U}', types: ['Instant'],
  text: 'Counter target spell.',
  spell: [{ target: 'spell', do: [{ counter: 'target' }] }],
}
{
  id: 'llanowar_elves', name: 'Llanowar Elves',
  cost: '{G}', types: ['Creature'], subtypes: ['Elf', 'Druid'], pt: [1, 1],
  abilities: [{ activated: { cost: '{T}', mana: true }, do: [{ addMana: '{G}' }] }],
}
{
  id: 'custom_lightsaber_duel', name: 'Lightsaber Duel', custom: true,
  cost: '{1}{R}', types: ['Instant'],
  text: 'Target creature you control fights target creature you don’t control. It gains first strike until end of turn.',
  spell: [{ targets: ['creature.you', 'creature.notYou'],
            do: [{ grant: 'first strike', to: 't0', until: 'eot' }, { fight: ['t0', 't1'] }] }],
}
```

**Building blocks**

| Block | What it covers | Examples |
| --- | --- | --- |
| Targets | Who or what an effect picks, checked on cast and again on resolve | `creature`, `player`, `spell`, `permanent.nonland`, `any` |
| Effects | One action each, run in order | `damage`, `draw`, `destroy`, `exile`, `counter`, `addMana`, `createToken`, `pump`, `fight`, `search`, `mill` |
| Triggers | Listen to the event log | `etb`, `dies`, `attacks`, `upkeep`, `castSpell`, `dealsCombatDamage` |
| Statics | Continuous effects, fed into the layer system | `anthem` (+1/+1), `costReduction`, `cantBlock`, `hexproof` |
| Conditions | Gates on any of the above | `ifYouControl`, `kicked`, `life <= 10` |
| Escape hatch | A JavaScript function for the odd card, as Clank's `fn` effects already allow | one-off mechanics |

**Keywords** live in one registry. Each entry has its rules (as statics or triggers) and the glossary text that right-click shows. v1 ships about 30 evergreen and common keywords: flying, reach, first strike, double strike, deathtouch, lifelink, trample, vigilance, haste, menace, defender, hexproof, indestructible, flash, ward, prowess and so on.

**Script status per card.** Each card is marked **full** (the engine runs everything), **partial** (some abilities are scripted and the rest are flagged manual) or **manual** (sandbox only). The deckbuilder shows this as a small badge, and the game can count how much of a deck runs on its own.

**Parsing help.** A script generator reads Scryfall oracle text and drafts definitions for simple templated cards ("Draw two cards," "deals 3 damage to any target"). Every draft is reviewed and tested before it's marked full. Everything else starts as manual.

## Sandbox fallback

A card the engine can't run still gets played: it goes on the stack and resolves like any other spell, but its text is carried out by hand with sandbox tools. Mana, timing and the response window still work for it, so only the card's effect is manual.

**When a manual effect resolves,** the caster gets a banner reading "Do what this card says," with the card enlarged beside it. They use the tools below, then click **Done**. Everyone sees each action in the log, tagged as manual.

**Sandbox tools** (right-click any object, or drag)

- Move a card to any zone: hand, battlefield, graveyard, exile, top or bottom of library.
- Tap or untap, flip face-down, attach to another permanent, change controller.
- Add or remove counters of any named kind.
- Create a token: from a list of common tokens, or a quick custom one (name, P/T, colours).
- Change life, poison or mana pool. Draw, mill, shuffle, scry X, reveal.
- Set a temporary P/T or keyword change until end of turn, which goes through the layer system like a scripted effect.

**Partial cards** run what they can. For example, a creature with a scripted flying ability and an unscripted triggered ability flies on its own, and when the trigger fires the banner appears just for that ability.

**Trust and undo.** Sandbox actions are trusted, because the three of you are friends. Any player can open **Request undo** on the last manual action. It rolls back if the acting player accepts, using the event log to restore the state. Scripted actions can't be undone this way, so the engine stays the source of truth.

## Game modes

The host picks a mode in the waiting room. A mode is a small settings object, so 1v1 and free-for-all share all the same engine code, and Commander, which is in the first version too, only adds its extra rules on top.

| Setting | 1v1 | Free-for-all | Commander |
| --- | --- | --- | --- |
| Players | 2 | 3–8 | 2–8 |
| Starting life | 20 | 20 | 40 |
| Deck size | 60+ | 60+ | exactly 100, singleton |
| Max copies | 4 | 4 | 1 |
| First-turn draw | skipped by first player | everyone draws | everyone draws |
| Who you attack | the opponent | any opponent, per creature | any opponent, per creature |
| Mulligan | London (draw 7, bottom 1 per mulligan) | London | London, first one free |
| Extra rules | none | turn order random; a player who loses leaves the game with their cards | command zone, commander tax, 21 commander damage |

**Commander in v1.** The engine handles Commander's extra rules automatically: the command zone; commander tax (2 more mana for each earlier cast from the command zone); the owner's choice to send the commander to the command zone instead of the graveyard, exile, hand or library; losing to 21 combat damage from one commander; and deck checks for exactly 100 cards, singleton and colour identity. Partner commanders are sandbox-only at first.

**Best of three** is a 1v1 option. Between games, the loser chooses who plays first, and the score shows in the corner.

**Leaving a free-for-all.** When a player loses, everything they own leaves the game, and spells and abilities they control on the stack go away. The other players keep going, and the loser can stay to spectate.

**House rules** are lobby toggles rather than separate modes: the response window length, triggered-ability windows on or off, the sandbox allowed or scripted-only (needed for bots), and whether only approved decks may be used.

## Lobby and game flow

A game goes tavern → waiting room → mulligans → play → results → rematch, all on screens Clank already has, restyled. The host's choices are saved as the defaults for next time.

**Tavern (main menu):** open games, Create game, Deckbuilder, Card editor, Deck library, Reviews (decks waiting for your approval, with a count badge), and Your record.

**Waiting room**

1. The host picks the mode and house rules. Everyone sees the settings live.
2. Each player picks a deck. The list is filtered to decks legal for the mode, and approved decks only unless playtest is ticked. A random-deck button picks from the library.
3. Each player clicks Ready, and the host clicks Start once everyone is ready. Bots can be added to empty seats (scripted decks only).

**Starting the game**

- Seat order is random. In 1v1 a virtual coin flip decides who chooses play or draw; in best of three, the loser of the last game chooses.
- **Mulligans** happen at the same time for everyone: you see your 7, then click Keep or Mulligan. After keeping, you put one card on the bottom per mulligan taken, by dragging. Commander's first mulligan is free.
- Opening-hand actions (such as leylines) are offered before the first turn as a yes/no.

**During the game:** **Concede** is in the menu with a confirm step. In free-for-all, a player who concedes leaves as if they'd lost. A disconnected player's turn plays out as passes after the timeout.

**Results screen:** the winner, life totals, a turn-by-turn life graph, MVP cards (most damage, most cards drawn), and buttons for **Rematch** (same decks and seats), **Swap decks** and **Back to lobby**.

**Spectators** can join from the share link with "Watch." They see the board and the stack but no hands, as in Clank.

**Communication.** Voice chat is left to Discord. In game there are quick emotes (Nice, Thinking, Oops, Good game) and a short text chat in the log panel, both mutable.

## Table UI

The table copies MTGA's layout because it already solves "lots of cards, one screen": you at the bottom, opponents at the top, the stack on the right, and your hand fanned below everything. The wireframe is on the [MTG Game Plan whiteboard](https://claude.ai/artifact/8zDrtD4ik7mxUn4Jjw9Buc).

**Regions (1v1, 16:9 screen)**

| Region | Position | Contents |
| --- | --- | --- |
| Opponent bar | top edge | portrait, life, hand count (card backs), library and graveyard piles |
| Opponent battlefield | upper middle | lands in a back row, creatures and other permanents in front |
| Your battlefield | lower middle | creatures and other permanents in front, lands in a back row |
| Hand | bottom edge, overlapping the board | fanned cards, about 30% of each card hidden below the screen |
| Stack panel | right edge, middle | spells and abilities top-down, the response timer, Counter and Pass |
| Phase ladder | left edge | the steps; the current one lit; click a step to set a stop |
| Action button | bottom right | context-sensitive: Pass, Attack, Block, Next, End turn |
| Log | collapsible, right edge | the event log with card names you can hover |

**Free-for-all layout.** You stay at the bottom. Up to three opponents share the top half as side-by-side strips, each with its own mini bar and battlefield. Clicking a strip zooms it to full width; pressing `Esc` zooms back out.

**The hand fan**

- Cards sit on an arc, rotated up to ±12° at the ends, overlapping more as the hand grows. Up to 7 cards fit without overlap on a 1080p screen.
- Hovering a card lifts it straight up to full size with no rotation, and its neighbours spread apart.
- Playable cards glow blue. Cards you can't play are slightly dimmed, never hidden.
- Drag a card onto the battlefield to cast it, or double-click it. Targets are chosen afterwards by clicking, with an arrow following the cursor.
- The hand can be re-ordered by dragging, and the order is remembered.

**Battlefield rules**

- Identical permanents stack into one pile with a ×N badge (lands, tokens), as MTGA does. Hovering the pile fans it out.
- Tapped cards rotate 90°. Attacking creatures slide forward. Counters show as badges on the card's bottom edge.
- Auras and equipment tuck under the card they're attached to, with a corner showing.

**Controls:** mouse first, with keyboard shortcuts (`Space` pass or confirm, `F` full control, `H` hold, `Z` undo your last action), and Clank's gamepad layer reused for controllers.

**Feel:** short animations (150–250 ms) for draws, casts and damage, played from the event log. They can be skipped, and they never delay a response window. Sound effects reuse Clank's `sound.js`.

## Card rendering

Every card, real or custom, is drawn by one frame component in HTML and CSS, so custom cards look exactly as polished as real ones. Real cards fill the frame with Scryfall's text and art crop; custom cards use art the creator uploads.

**Anatomy** (top to bottom, at the real card's 63:88 ratio)

1. **Title bar:** card name on the left, mana cost as symbol icons on the right.
2. **Art box:** Scryfall's `art_crop` image, or the uploaded art, cropped to fit.
3. **Type line:** for example, "Creature — Elf Druid," with the set icon on the right. Custom cards get the custom set's own icon (see Custom cards).
4. **Text box:** rules text with inline mana and tap symbols, keywords underlined faintly so they read as right-clickable, and flavour text in italics.
5. **Footer:** power/toughness box (creatures), loyalty (planeswalkers), and a small script-status badge (full, partial or manual).

**Frame colour** follows the card's colours: white, blue, black, red, green, gold for multicolour, silver-grey for artifacts, and a split gradient for hybrid. Land frames take the colour of the mana they make. Legendary cards get a crown trim.

**Sizes (1080p; everything scales with the window)**

| Where | Size (px) | Versus Clank | Shows |
| --- | --- | --- | --- |
| Hand, at rest | 180 × 251 | about 1.5× larger | full card, lower third under the edge of the screen |
| Hand, hovered | 244 × 340 | — | full card, lifted |
| Battlefield | 120 × 168 | about 1.3× larger | full frame; text replaced by P/T and counters when it's too small to read |
| Stack panel | 100 × 140 | — | name, art, target arrows |
| Right-click preview | 488 × 680 | — | full card, readable text |

**Icons.** Mana and tap symbols are SVGs from Scryfall's symbology endpoint, cached locally on first use. Set icons come from the same place. For custom sets, the editor offers a small built-in icon set (a star, a sword, a skull, and so on) plus SVG upload.

**Fonts:** an open serif display face for names and type lines (such as Cinzel) and EB Garamond for rules text. Both are bundled, so the game needs no internet once cards are cached.

**Performance:** cards render as cached DOM templates. Art loads lazily and is stored on the host under `data/art/`, so every player's client fetches it from the host instead of from Scryfall.

## Previews and the keyword glossary

Right-click opens a pinned preview of anything, and right-clicking a term inside a preview opens that term beside it. Previews chain as deep as you like, left to right, like browser tabs for rules.

**What you can right-click**

- Any card anywhere: hand, battlefield, stack, graveyard, exile, the log, and the deckbuilder.
- Any glossary term inside a preview: keywords (flying, ward), keyword actions (scry, mill, fight), and game words (counter, exile, token, sacrifice, mana value, summoning sickness).
- Card names inside rules text, such as tokens ("create a 1/1 Soldier token") and named cards. Related parts from Scryfall (transform back faces, tokens a card makes) appear as links under the preview.

**How the chain behaves**

1. Right-click a card: a 488 × 680 preview opens next to it, and the board dims slightly.
2. Right-click "ward" in that preview: a glossary panel opens to its right. It has a plain-English explanation, a one-line example, and the rule number it comes from.
3. Right-click "counter" inside the ward panel: another panel opens to the right. When the chain is wider than the screen, earlier panels fold into thin tabs on the left.
4. Clicking a folded tab jumps back to it. `Esc` closes the newest panel, and clicking the dimmed board closes them all.
5. A term already open in the chain doesn't open twice; its panel flashes instead, so loops (counter → spell → counter) can't happen.

**Hover versus right-click.** Hovering a battlefield card for 300 ms shows a quick, unpinned preview that vanishes when the mouse moves off. Right-click pins it so you can read and chain. In the hand, the hover lift is already the quick preview.

**Response windows still win.** If a response window opens while previews are up, the stack panel and its buttons stay on top and clickable, and the timer isn't paused. Use Hold for that.

**Glossary source.** Every keyword in the scripting registry carries its glossary text, so scripted keywords and the glossary can never disagree. Game words that aren't keywords live in a separate `glossary.js` file. Custom keywords from custom sets get their entries from the card editor.

## Rules wiki and tutorials

A rules wiki opens anywhere with `Ctrl+K` (`⌘K` on a Mac), the **Rules** button in the lobby's top bar, or the book button on the table's rail. One search box covers keywords, keyword actions, game terms, card types, common effects (removal, ramp, tutors…), the game modes, how this table works, the tutorials and every card in the index (cards come from `/api/cards` a moment after the wiki's own results). With an empty box it browses by topic. Articles link to each other, to glossary terms and to cards; clicking a card opens the usual preview chain, which sits above the wiki.

**In a game** the wiki is a panel, not a modal: no dimming, it keeps clear of the right rail (stack, timer, Pass), and the game keeps running. Keys typed in it never reach the table's shortcuts. `Esc` clears the search, then closes; arrows and `Enter` move through results.

**Tutorials** live on the wiki's Learn tab, and in the lobby's **Learn to play** tile. All text is our own words.

| Group | Tutorials |
| --- | --- |
| Start here | How to play Magic (10 pages), Using the table (8 pages: layout, casting and paying, the response window, combat, by-hand buttons, giving keywords, counters and tokens) |
| Game modes | Free-for-all, Commander (what differs from 1v1, and why) |
| Deeper dives (optional) | Combat, the stack, abilities, card types, keywords, mana, counters |

Tutorials are pages with Back and Next (`←` `→`); where you got to and which ones you finished are kept in the browser. A new player sees a small "New to Magic?" nudge in the lobby until they finish one or dismiss it, and the waiting room links the guide for the chosen mode.

**Learn to play (main screen).** Mitchell's feedback on 15 Dec 2026: tutorials are games started from the main screen, and the wiki stays out of sight until opened. The main screen has a **Learn to play** panel: the **Tutorial** (a whole guided game) beside the **short tutorials** (the lessons below), ticked when won. The first-visit nudge offers the Tutorial. The wiki's old Learn tab is now **Guides**, reading only.

**Tutorial game.** `practice` with `tutorial: true` starts a practice game from a set start (`server/practice.js setupTutorial`, data in `public/guide-data.js TUTORIAL`): mulligans skipped, each side's opening hand and next draws fixed, the rest of its practice deck shuffled below, the learner first, an 8 s window. `state.tutorial` is set. The coach (`guideTip`) walks through the first five turns in order (`SPINE`: welcome, a land, End turn, the bot's turn, the draw, a land, cast Grizzly Bears, summoning sickness, the stack, a land, To combat, choose attackers, blocks and damage, cast after combat, End turn, then you're on your own), with Step n of 16 and a Got it button on the steps that only explain. A step is done when it has happened, or skipped once its turn has gone by. **Moments** come first whenever they arise, once each: being attacked, the bot's spell on the stack, Lightning Bolt (from turn 6), Giant Growth in a fight. After that the practice coach's tips carry on. Progress is kept in the browser per game code. Every tip can name a **target** (cards by uid, or a button by selector) and the table makes it glow (`.tb-guide-glow`); the practice coach and the short tutorials use the same glow. A rematch is a plain practice game; the results screen offers Play the tutorial again.

**Practice game.** A plain practice game: one message (`practice`) makes a 1v1 table with the learner and a bot, fixed decks from `decks/practice/` (a red-green deck of plain creatures, Lightning Bolt, Giant Growth and Bonesplitter against white-blue creatures and Divination, no counterspells; every card runs on the engine), a 6 s response window, and the learner going first with no coin flip. The decks are built from the card index (`server/practice.js`) and never enter the library; a rematch keeps them. While `state.practice` is set the table shows a **coach** panel (`public/table/coach.js`, tips from `coach-data.js`, which reads only the learner's own state): one tip for the moment (count your lands at the mulligan, play a land, what you can cast, To combat, choose attackers, how to block, the bot's spell on the stack and the instants that could answer it, discard to seven, won or lost), each with a Read more link into the wiki. It folds to a Tips pill, remembered in the browser. Not offered during a game in play.

**Lessons (short tutorials).** The main screen also lists **lessons** (`public/lesson-data.js`): one-turn puzzles against the bot, each on a board set up for one idea (your first attack, summoning sickness and haste, flying, menace, trample, blocking, first strike, deathtouch, the stack and a counterspell, burn to the player, equipment, an Aura, a combat trick after blocks). `practice` with `lesson: <id>` starts the same learner-and-bot table, but with no decks: the mulligans are skipped, `setupLesson` (`server/practice.js`) puts each side's permanents (untapped, not summoning sick) and hand in place, sets the life totals and gives both libraries ten basic lands, and the learner's turn 1 begins in the first main phase. A **defending** lesson (`defend`) starts on the bot's turn 1 instead, with its attackers already declared at the learner, or its spell already on the stack aimed at them (that first window waits ten minutes, time to read). Its goal can also ask for some of the bot's creatures destroyed (`destroy`) and some of the learner's kept (`keep`); at 0 life the lesson is lost even before the learner concedes. `state.lesson` is the lesson's id. It is won when the bot is out this turn (a defending lesson: when the learner reaches their own turn) and failed when the turn passes or the learner loses (`lessonResult`); the game itself goes on. The coach shows the brief, the goal, a hint on request and the usual tip for the moment under them, then **Next**, **Try again** (the same board) or **Main screen**; the results screen offers the same in place of Rematch. A won lesson is ticked on the main screen (in the browser). Starting a lesson or practice game from a practice game ends the old one for good instead of leaving it to be cleaned up. A rematch of a lesson is a whole practice game.

**From a preview.** A card's preview has one small **Rules** button (no list of chips, by Mitchell's request): it opens the wiki listing that card's pages (`wikiLinksForCard`): its types, what kind of effect it is (burn, removal, ramp, card draw…), then its keywords and keyword actions, everyday words (target, spell) left out, eight at most. A glossary panel ends with **Open in the rules wiki**. Following either closes the previews.

Data: `public/wiki-data.js` (articles, search, links), `public/tutorial-data.js`, glossary terms from `public/glossary-data.js`; UI in `public/wiki.js` and `public/wiki.css`; tests in `test/wiki.test.js` (every link resolves, search puts the obvious answer first).

## Settings and accessibility

Settings are per player and saved in the browser, like Clank's profile key. Nothing here changes the rules, so each player can tune their own screen without asking the others.

| Setting | Options | Default |
| --- | --- | --- |
| Keybinds | rebind every shortcut; gamepad map as in Clank | `Space`, `F`, `H`, `Z`, `Esc` |
| Animation speed | off, fast, normal | normal |
| Sound | master, effects and alerts volumes; a separate "response window opened" chime | on |
| Card size | 80% to 130% of the default sizes | 100% |
| Auto-pay mana | on, or always pick manually | on |
| Auto-order triggers | on, or always ask | on |
| Phase stops | per step, for your turn and opponents' turns | your Main 1, Main 2 and declare blockers |
| Colour-blind mode | frame colours get a letter badge (W, U, B, R, G), and tapped cards get a pattern as well as the rotation | off |
| Reduce motion | no tilts, slides or screen shake | follows the system setting |

**Readability.** Rules text never goes below 13 px at the default card size. The preview always shows text at full size, so small battlefield cards are never the only way to read a card.

**The response chime** matters most: when a window opens and you have a legal response, a short distinct sound plays, so you notice it even when looking at something else.

## Deckbuilding

Decks are built in a workshop grown from Clank's deck editor. There are three ways to start one: paste a list, auto-generate, or build from your collection. The card data comes from Scryfall and is cached on the host, so search stays fast and works offline after first use.

**Card data**

- The host downloads Scryfall's *Oracle Cards* bulk file (one entry per card) once, then refreshes it weekly. The server reduces it to a compact index: name, cost, mana value, colours, types, oracle text, P/T, legalities, and image URLs.
- Art and symbols are fetched on demand and cached in `data/art/`.
- Search uses a small subset of Scryfall syntax: `c:ug`, `t:creature`, `mv<=3`, `o:"draw a card"`, plus a free-text name search.

**The editor**

- A searchable card grid on the left, and the deck as a list grouped by type on the right.
- A live stats panel shows the mana curve, colour pips against land sources, the creature count, and how much of the deck is scripted ("52 of 60 cards fully automated").
- Warnings, not errors, for things like "17 lands is light for this curve" or "no green sources for 6 green cards."
- Import and export in the standard text format (`4 Lightning Bolt`), so lists from Moxfield or MTGA paste straight in.

**Auto-generate**

1. Pick colours (or "surprise me"), an archetype (aggro, midrange, control, tempo, ramp) and optionally a theme word ("elves," "artifacts," "Star Wars set").
2. The generator fills a template curve for that archetype. For aggro in 60 cards: 23 lands; 1-, 2- and 3-drop creatures at about 8, 10 and 6; then removal and tricks.
3. It scores candidates by archetype fit, theme synergy (shared types and keywords), and whether they're scripted. Bot decks require fully scripted cards.
4. It adds basic lands split by colour pips, plus any dual lands that match.
5. The result opens in the editor for tweaking, and **Reroll** keeps locked cards.

**Collection mode.** Import what you own, either a CSV from a collection app or a text list. Search can then be limited to cards you own, the generator can be limited to them, and owned counts show on every card.

**Commander decks** get a commander slot in the editor, and the stats panel checks the 100-card count, singleton and colour identity as you build.

**Baseline decks.** Three 60-card decks are built and fully scripted first, chosen so that together they exercise most of the rules engine. They're also the sim baselines for custom-deck review and the bots' first decks. The exact lists are drafted from cards you own in M0.

| Deck | Game plan | What it tests |
| --- | --- | --- |
| Mono-red aggro | fast creatures and burn | haste, first strike, targeting players, combat maths |
| White-blue control | counters, flyers, card draw | response windows, flash, the stack, board wipes |
| Black-green midrange | trades and recursion | deathtouch, +1/+1 counters, enters and dies triggers, the graveyard, sacrifice |

**Bulk deck library.** Once the baselines work, the host imports preconstructed decks in bulk from MTGJSON's [AllDeckFiles](https://mtgjson.com/downloads/all-files) download, including Commander precons with their commanders marked. Every deck lands in a shared library, tagged by format and colours, with its scripted share shown. Scripting then works through the cards that appear most across the library, so each newly scripted card upgrades many decks at once. Which precons are imported is listed in `decks/precon-picks.txt` (`npm run precons -- --picks decks/precon-picks.txt`); sets with no full-size precons (The Hobbit) get built lists in `decks/library/`, imported with `npm run baselines`, as do built Commander decks for colours and themes the precons leave out (a list with a `Commander` section is saved as a Commander deck). The decks made from these lists live under `data/` and aren't in git, so the server re-imports them on start whenever the lists or the pick list changed since the last import (recorded in `data/library-sync.json`); `npm run library` does the same by hand. The library is split into shelves (yours, friends', baselines, Middle-earth, built Commander decks, built 60-card decks, Commander precons, 60-card precons, Universes Beyond); shelves fold away, and big ones show their first few decks until you ask for all.

**Official deck browser.** The library's **Official decks** button opens a browser of every preconstructed deck MTGJSON lists (its `DeckList.json`, about 3,000 decks, refreshed daily on the host): search by deck, commander or set, filter by set, format (Commander or 60-card) and colours, and sort by newest, popular (the commander's EDHREC rank) or least salty (EDHREC's saltiness of the deck's ten saltiest cards, shown as Mild, Spicy or Salty). Secret Lair drops, Jumpstart packs and other things sold as decks are hidden unless asked for. Opening a deck fetches its file and shows the commander, the full list, which cards the index lacks, and legality per mode; **Import to library** fetches the missing cards from Scryfall (`/cards/collection`, added to the card index), then saves the deck exactly as `npm run precons` would (same id, so neither duplicates the other). Colours, popularity and salt come from each deck's own file, so they fill in as decks are looked at; the host can rate every deck once. A deck is filed under the set its cards come from, not always the release MTGJSON gives it: the Arena starter decks given away with The Lord of the Rings are March of the Machine and Brothers' War cards. It stays with its release when at least 30% of its cards (basic lands aside) are from it, or when that release is a product of its own (Scryfall's `set_type` box, starter, ...: Challenger Decks 2022, Game Night); otherwise it goes to the set that has at least half its cards, or to **Mixed sets**. The deck view says what it was released with. Until a deck's file is read, Arena-only products released with a card set count as mixed. Community deck sites (Moxfield, Archidekt, EDHREC lists) are left out: none offers a public API that permits this. Code: `server/mtgjson/catalog.js`, `server/official-api.js`, `public/official.js`.

**Storage.** Decks are saved as JSON files under `data/decks/`, as Clank does now. Each deck has an owner, a version number and an approval record (see Custom cards and approval).

### Cosmetics: sleeves and art variations

Decided 15 Dec 2026. In the deckbuilder, **Customise** (your own saved decks) opens two tabs. Looks never change play, so they save at once, without a new deck version, and other players' approval of a custom deck stands.

- **Sleeve:** the back everyone sees on your library, hand and face-down cards. Ten of our own designs (`public/sleeves.js`; colours in `card-frame.css .sleeve-<id>`), recolouring the house oxblood-and-brass back. A deck can use its own sleeve or the player's default, which is kept on their profile (`PUT /api/me/sleeve`).
- **Card art:** the player's own, per card, used in every deck they play (kept on their profile, `GET/PUT /api/me/art`). Any printing with its own art (Scryfall `unique=art`, borderless, showcase, retro frames and Secret Lair included), labelled with set, frame style, artist and year. The list is cached a month in `data/scryfall/prints/`, each art the first time it's asked for (`/art/p/<oracleId>/<printId>.jpg`); only printings in the card's own list are served. Custom cards and tokens keep their own art. (Decided 15 Dec 2026: art is a personal setting, not a deck's.)
- **In game:** the looks go on the player (`p.sleeve`; `p.art` from their profile, over any the deck names). The sleeve is public; a chosen printing is attached only to cards the viewer can already see, so art choices never reveal a deck list.
- **From any card preview:** a **Customise** button (paint palette, left of Rules) opens that card's printings, wherever the preview is (tavern, library, deckbuilder, table). Previews show your chosen art. In a game in progress your copies change at once (the `looks` message). `preview.js setCustomiser`, `setArtChoices`; `customise.js openCardArt`.
- A deck stores its sleeve as `cosmetics: { sleeve }`. Editing the list keeps it. The deckbuilder's Customise dialog has the sleeve and, for convenience, the deck's cards' art (still your personal choice).
- Borderless and full-art printings draw with the art across the whole card and the rules on frosted glass; extended-art printings widen the art box to the frame's sides (`card.artStyle`, from the cached printings list: `prints.js cachedPrintStyle`, sent as `artStyle` beside `art`). Showcase and retro printings keep our normal frame.
- Not yet: animated or foil sleeves, playmats.

## Custom cards and approval

Anyone can design cards, such as a whole Star Wars set. A deck containing custom cards becomes playable in normal games only after every other player approves that exact version of it. Changing any card in it sends it back for review.

**Custom sets.** Custom cards belong to a named set ("Star Wars") with its own icon, colour accent and optional custom keywords. A custom keyword, such as "Force 2 (this gets +2/+2 while you control another Jedi)," is defined once in the set with its rules and glossary text. It then works in previews like any real keyword.

**The card editor**

- A form on the left (name, cost, types, P/T, rules text, flavour, art upload and crop) and the live card frame on the right, at preview size.
- A scripting panel under the form. Pick effects from menus to build the definition (target → effect → amount); the JSON view is there for power users. The script status badge updates as you go.
- **Test bench:** drop the card into a solo sandbox game against a dummy board to check it does what the text says.
- **Power hints:** the editor compares the card with real cards that have the same mana value and type. For example: "3 mana 4/4 flying is above every real common or uncommon. Closest real card: Serra Angel, 5 mana." These are hints for the reviewers, not limits.

**Approval flow**

1. **Draft:** the owner builds the deck. Only they can see it.
2. **Submit:** the deck is locked at version N, and the other players get a notification in the tavern.
3. **Review:** each reviewer sees the decklist with custom cards highlighted, each one's power hints, and a **Sim report**: win rate over 200 bot-vs-bot games against three baseline decks. The report appears only if the deck is fully scripted.
4. **Verdict:** each reviewer clicks **Approve** or **Request changes** with a comment, which can be attached to a specific card.
5. **Approved:** once every reviewer has approved version N, it's playable in any game.
6. **Changes requested:** the deck goes back to Draft, and the comments stay attached to the cards.

**Rules that keep it fair**

- Approval is per deck version. Editing a custom card bumps the version of every deck using it, and all of them go back to review.
- Real cards in a deck need no approval; only custom cards trigger review. The lobby can still require approval for every deck.
- **Playtest games:** an unapproved deck can still be played if every player at the table ticks "Allow unapproved decks" for that game. Those games are marked in the stats.
- Version history is kept, so a reviewer can see exactly what changed since they last approved.

## Bots (optional)

Bots come last and are optional. They play only decks made entirely of fully scripted cards, because a bot can't follow "do what this card says." Their main jobs are filling a seat when a friend is away and running the sims that rate custom decks.

**How a bot decides.** It reuses the shape of Clank's `ai.js`: list the legal actions, score each one, add a little noise for difficulty, and pick the best. The MTG scoring adds these heuristics:

- **Board value:** the sum of creature stats and abilities, with evasion weighted up and the bot's life total weighted up when it's low.
- **Mana use:** play a land every turn, then spend the most mana possible on the best-scoring spells.
- **Attacks:** attack when the expected trade is favourable, judged by simulating the opponent's best blocks one level deep.
- **Blocks:** chump-block only when the damage would be lethal or near-lethal.
- **Counters:** counter a spell when its score is above a threshold that depends on the bot's style; control bots counter more.
- **Targets:** pick the highest-value legal target.

**Levels and styles** reuse Clank's settings: easy, medium and hard change the noise and lookahead, and styles (aggressive, careful, balanced) change the weights.

**Bots and response windows.** Bots answer at once: they pass, counter and make resolution choices immediately (decided 16 Dec 2026, since waiting through every effect was too slow). They still pause about half a second before proactive plays like casting or attacking.

**Conceding.** A bot concedes at the start of its own main phase when the game is all but lost: an opponent has at least twice its life in creature power, its own board has under a third of that power (and under a third of their life), and it has at most half their creature count. Never in practice, tutorial or lesson games.

**Simulation mode** runs bot-vs-bot games headless at full speed, using Clank's `simulate.mjs` and `fastForward` pattern. It produces the win-rate reports used in deck review.

## Networking, hidden information and persistence

Networking stays exactly as Clank does it: one Node server on the host's machine, WebSockets with `ws`, game codes and share links, LAN or port-forwarding. Two changes are needed for Magic: the server sends changes instead of the whole state, and the response timer is kept by the server.

**Messages**

| Direction | Message | Purpose |
| --- | --- | --- |
| Client → server | `act { type, … }` | every player intent: cast, activate, attack, block, pass, counter, sandbox action |
| Client → server | `hold` / `pass` | response-window controls |
| Server → client | `state` | full filtered state, on join and reconnect |
| Server → client | `events […]` | filtered event batch after each action; the client applies it and animates |
| Server → client | `window { id, endsAt, canRespond }` | opens a response window; `canRespond` is sent only to that player |
| Server → client | `error { msg }` | an illegal action, with the reason shown as a toast |

**Why events instead of full state.** Clank sends the whole state after every change, which is fine for Clank's size. A Magic board with 40 permanents and a long log is much bigger, and events also drive the animations. The server still sends a full `state` every 50 events, so a client that drifts heals itself.

**Hidden information.** The server never sends what a player can't see: opponents' hands, library order, or face-down cards. `stateFor` and an `eventsFor` filter strip them, as Clank already does for the dragon's knowledge. Your own `canRespond` flag is sent only to you, so a modified client can't tell who holds a counter.

**Timing.** The server owns every timer. The client shows a countdown to `endsAt` and corrects for clock skew measured when it connects. A counter that arrives after the window closed is refused, and the refusal says so.

**Reconnects** keep the seat for the browser tab, as in Clank. While a player is disconnected, their response windows still run and time out as passes, so the game never freezes. After 2 minutes away, the others can vote to pause.

**Persistence**

- `data/decks/`, `data/sets/` (custom sets) and `data/profiles/` are JSON files, as in Clank.
- Games in progress are written to `data/games/` after every turn, so a server restart resumes them.
- A lobby or game with no connected players for 10 minutes (`EMPTY_GAME_MS`) is removed, save and all. Each save carries a generation number (`GAMES_GEN` in `server/games-store.js`); raising it removes every older save at the next start, which is how games from before a breaking change are cleared out.
- Game records feed Clank's profile pages: win rate by deck, most-played cards, and how often counters resolved.
- Deck play counts are kept in `data/deck-plays.json` (`server/deck-plays-store.js`), apart from the deck files so a count never bumps a deck's version: each seat that starts a game with a library deck is one play (a rematch is a new play), people's and bots' seats counted apart, with wins, plays per mode and the last play. Practice, lesson and Tutorial games aren't counted. The library list carries each deck's `plays`, a deck's own page carries `played`, and `GET /api/decks/most-played?limit=&bots=1&mode=` ranks them.

## Hosting and security

The game runs on one PC with port-forwarding, which puts it on the open internet. There is no server password: each player makes an account, the API and the socket need a login, and anything a stranger could abuse is rate-limited.

**Access**

- **Accounts:** anyone who reaches the server can create one (username, display name, password, scrypt-hashed in `data/accounts.json`). The username is the profile id, so profiles and approvals belong to known people rather than random browser keys. Spectators can watch without an account.
- **Per-tab logins:** a login gives a signed token kept in the tab's `sessionStorage` and sent as an `Authorization` header (and a WebSocket subprotocol), so each tab can be a different player. A cookie only lets a new tab start as whoever last logged in; "Switch player" changes one tab without touching the others.
- **Hosts:** `config.json` may list `"hosts"` (usernames); with none, the first account made is the host.
- **Host-only actions:** updating card data, deleting decks and changing server settings need the host's token.

**Hardening**

- Rate-limit logins and sign-ups (10 a minute per IP), WebSocket messages (50 a second per connection) and uploads.
- Uploads accept images only (PNG, JPEG, WebP, at most 5 MB). They're re-encoded with `sharp` before saving, and SVG set icons are sanitised.
- Every message is checked against a schema, as Clank's `cleanName` already does for names, and card text is shown as text, never HTML.
- Use a non-default port, and forward only that port.

**HTTPS (recommended).** A free dynamic-DNS name plus a Let's Encrypt certificate (Caddy in front of Node does both automatically) means passwords never cross the internet in plain text. Without it, the game still works over plain HTTP, but set it up before sharing the address.

**Backups.** The `data/` folder is zipped nightly into `backups/`, and the last 14 copies are kept. Custom sets and decks are the only things that can't be re-downloaded, and they're small.

**Updates.** The host runs `git pull && npm install && npm start`. Games in progress are saved per turn, so a restart costs at most one turn of play.

## Data formats

Everything saved is a readable JSON file under `data/`, so decks and custom sets can be backed up, diffed in git and shared by copying a file. Each file has a `schema` version number, so old files can be upgraded when a format changes.

**Deck** (`data/decks/<id>.json`)

```json
{
  "schema": 1, "id": "red-aggro", "name": "Red Aggro", "owner": "mitchell",
  "format": "constructed", "version": 3,
  "commander": null,
  "main": [{ "card": "lightning-bolt", "qty": 4 }],
  "sideboard": [],
  "tags": ["baseline"], "source": "built", "updatedAt": "2026-12-09T14:00:00Z"
}
```

`card` is either a Scryfall oracle ID for a real card or `set/card-id` for a custom one. `source` is `built`, `generated` or `imported`.

**Custom set** (`data/sets/<set-id>/set.json`, art beside it)

```json
{
  "schema": 1, "id": "star-wars", "name": "Star Wars", "owner": "mitchell",
  "icon": "icon.svg", "accent": "#d4a017",
  "keywords": [{ "name": "Force", "param": "N", "glossary": "…", "rules": [ … ] }],
  "cards": [{ "id": "lightsaber-duel", "version": 2, "art": "lightsaber-duel.webp", … }]
}
```

Card entries use the same definition shape as in Card scripting, plus a version number per card.

**Approval record** (`data/approvals/<deck-id>.json`)

```json
{
  "deck": "star-wars-jedi", "version": 4, "status": "in-review",
  "cardVersions": { "star-wars/lightsaber-duel": 2 },
  "verdicts": [{ "by": "friend1", "verdict": "approve", "at": "…" }],
  "comments": [{ "by": "friend2", "card": "star-wars/lightsaber-duel", "text": "…" }],
  "sim": { "games": 200, "winRate": { "red-aggro": 0.52, "wu-control": 0.47 } }
}
```

Approval is valid only while every `cardVersions` entry still matches the set's current versions, which is how editing a card reopens review.

**Saved game** (`data/games/<code>.json`): the seed, the mode and settings, the decks as they were at the start, and the list of player actions. Loading replays the actions from the seed, which also gives free replays and makes bug reports reproducible. A snapshot every 10 turns keeps loading fast.

## Roadmap

Build the manual sandbox table first, so the three of you can play real games by milestone 1. Then automate from there, so every later milestone makes game night faster rather than unlocking it.

| Milestone | Scope | Gate |
| --- | --- | --- |
| M0 Foundation | Copy Clank into a new repo, strip the Clank engine. Scryfall index, card frame, deck import. | Any card renders; a deck imports |
| M1 Sandbox table | MTGA layout, hand fan, previews; 1v1, free-for-all and Commander. Every action manual. | First game night, all by hand |
| M2 Core rules | Turn steps, mana, casting, stack, priority, auto-pass, response windows, combat. | Vanilla creatures and Counterspell run alone |
| M3 Scripting | Targets, triggers, statics, layers, about 30 keywords, glossary. Script 3 baseline decks, then bulk-import precons. | Baselines fully scripted; precon library imported |
| M4 Custom cards | Card editor, custom sets and keywords, approval flow, power hints, version history. | First custom set approved by all |
| M5 Bots and extras | Bots, sim reports, best of three, saved games. Deck library keeps growing. | A bot finishes a game with no errors |

Each milestone ends at its gate (the diamond): a test you can actually play. Nothing starts until the gate before it passes.

**Why this order**

- **Sandbox first:** it's the cheapest way to get a working game, and it stays as the fallback forever, so none of it is throwaway.
- **Rules before scripting:** the stack, priority and response windows touch everything. Building them on a few simple cards (vanilla creatures, Lightning Bolt, Counterspell) proves the core before the card count grows.
- **Baselines, then breadth:** script the three baseline decks completely, then import a large precon library and script its most common cards first.
- **Custom cards after scripting:** the editor builds on the same effect blocks, so it needs them to exist.
- **Bots last:** they are optional. They may play any legal deck (decided 12 Dec 2026); a deck that isn't fully automated shows a warning on the bot's seat, since the bot plays unscripted cards badly or not at all.

**Tests.** Every rule gets a `node --test` case in Clank's style, with seeded shuffles from `test/seed.js`. Each card script gets a test that casts it and checks the result. Before each merge, the sim script plays thousands of bot games to catch crashes.

**First tasks.** Milestones 0 and 1 broken into tasks of about an evening each, in order. Tick them off as they land.

*M0 · Foundation*

- [x] Create the new repo from a copy of Clank; delete Clank's rules engine, cards and tutorial, and keep the server, lobbies, profiles, gamepad and sound.
- [x] Add the server password, named players and the login page. (Later replaced: player-made accounts, per-tab logins, no server password.)
- [x] Write the Scryfall importer: download Oracle Cards, build the compact index, and cache the symbol SVGs.
- [x] Build the card frame component, and render 20 varied real cards at every size in a test page.
- [x] Write the deck text importer (`4 Lightning Bolt`) and the deck JSON format, with the Commander slot.
- [x] Write the MTGJSON precon importer, and import the first 50 decks to test it.
- [ ] Draft the three baseline decklists from cards you own. *(Drafted in `decks/baseline/`; still to be checked against the cards you actually own.)*

*M1 · Sandbox table*

- [x] Build the game state model: objects, zones, players, the event log and `stateFor` / `eventsFor`.
- [x] Build the table layout for 1v1, with the hand fan, battlefield rows and piles.
- [x] Add drag-and-drop between zones, tap/untap, counters, life and tokens.
- [x] Add right-click previews and the first 30 glossary entries.
- [x] Add the free-for-all layout with opponent strips and zoom.
- [x] Add the Commander command zone, 40 life and the commander damage tracker (manual for now).
- [x] Add mulligans, the coin flip, concede and the results screen.
- [x] Add per-turn saves and reconnects.
- [x] Game-night fixes, 14 December 2026: Auto-skip of steps and prompts with no choice (see the auto-pass rules), a per-creature attack target with Shift for groups, and removal of games nobody has been in for 10 minutes (all older saves cleared once).
- [x] Planeswalkers and battles as attack targets (`attackablePermanents`, `defenderOf` in `server/game/combat.js`): an attack can name an opponent's planeswalker, or a battle its attacker doesn't protect (`at` beside `target`), and the attack question, the right-click menu, Shift groups and Attack all offer them. The defending player is the planeswalker's controller or the battle's protector, who alone blocks those attackers. Unblocked and trample damage comes off loyalty or defence counters (adjustable like the rest), an attacker whose target has left deals none, Propaganda-style taxes and goad count only attacks on players, and the attacked permanent glows red with a count. A battle enters with its defence, protected by the opponent its caster picks (asked only with two or more opponents; otherwise, or with no pick, the next opponent in turn order); at 0 defence, or with no protector left, it goes to the graveyard (`test/battle-protector.test.js`). Attack triggers that hit "the player or planeswalker it's attacking" (Hellrider, drafted as `to: 'eventDefender'`) hit the attacked planeswalker or battle, or nothing if it has gone, and other damage to a battle comes off its defence (`test/attack-triggers.test.js`). A defeated Siege's trigger exiles it, then its controller is asked whether to cast its back face free (`castTransformed`); a battle's defence and a planeswalker's loyalty are read from the face that enters, and a spell cast as a back face enters as that face (`test/siege-defeat.test.js`).
- [ ] Play game nights by hand and fix annoyances as they come up. *(Iterative: runs alongside M2, see the decision of 11 December 2026.)*

*Pulled forward from M2*

- [x] Mana payment (`server/game/mana.js`): a spell is cast only if it can be paid for, everywhere a card can be cast (hand, command zone with tax, graveyard, exile, library). Auto-pay taps the sources that leave the most options open; shift-click (or "Cast, choosing the mana…") picks them by hand. Tapping a land adds its mana to the pool. Mana abilities are read from plain `{T}: Add …` lines; anything with another cost stays manual (the pool buttons). Effects that skip the cost use "To stack / battlefield without paying", which the log calls out. Not yet: alternative and additional costs (spectacle, kicker, flashback) and cost reductions.
- [x] Combat (`server/game/combat.js`): click to declare attackers (summoning sickness, haste, defender, tapped and vigilance checked; no attackers skips to end of combat), click a blocker then an attacker to block (flying, reach and menace checked), drawn as curved block arrows in the blocker's seat colour. Then the attacking player picks auto-calculated damage (first and double strike, trample, deathtouch, lifelink, commander damage) or assigns it by hand; anyone can adjust it until the damage step ends, when creatures with lethal damage die. Combat damage to 0 life ends the game for that player at once. Creatures show their health and a summoning-sickness marker. Every check has an "anyway" / "by hand" escape for cards the engine doesn't understand. (Damage assignment order no longer exists in the rules since Foundations: the attacker splits damage among blockers freely, which Adjust damage already allows.) Not yet: "can't block" and other card-specific restrictions, and response windows.
- [x] The stack and response windows (`server/game/stack.js`): the top object waits through one window for every living player except its controller (the lobby's 2-8 s, server-timed), closing early once all of them pass; Hold (`R`) stops the clock for up to 30 s. Then it resolves by itself: a permanent spell onto the battlefield, anything else to the graveyard with a "carry out its effect by hand" note (scripted effects come in M3). A response gets its own window, the stack resolves top down, the next step and end turn wait for an empty stack, and an away opponent holds nothing up. The by-hand "Resolve" menu item stays as the escape. Auto-pass and phase stops: see below.
- [x] The Counter button and the first scripted card (`server/game/effects.js`, `server/cards/scripts.js`): Counterspell runs with no by-hand step. Casting a scripted spell with a target picks the top legal one (or the one named; the client asks when there are several) and refuses the cast when there is none; on resolve it checks the target again, counters it (to its owner's graveyard; a copy ceases to exist) or does nothing if the target is gone. Each player's state carries `mana.responses`, the counters they could cast right now, sent to them alone; in a response window that shows a glowing Counter button (one click: top spell, auto-pay; several counters or targets: a short list; Shift: pick the mana). Stack items show what they target. A Counterspell put on the stack for free has no target and stays manual. Also scripted: Essence Scatter (creature spells only; a face-down spell counts as a creature), Negate (noncreature spells), Absorb (you gain 3 life) and Dissolve (you scry 1, using the table's own top-or-bottom look). A spell whose target is gone does nothing at all, riders included. The response list holds each card name once. Counters with "unless its controller pays" (Mana Leak) and ward ask that player whether to pay when they can (since 14 December 2026). Not yet: arrows to the target.
- [x] Sorcery-speed timing (`timingProblem` in `server/game/mana.js`): creatures, sorceries and other non-instants are cast only on your own turn, in a main phase, with an empty stack, from any zone; instants, cards with flash and instant halves (adventures, split cards) any time. The castable list tells the client which cards can be cast now (`now`, and `late` says why not), so only those glow in hand; the cast menu greys out with the reason and offers "Cast anyway (ignore timing)" for cards that change the rules, and the log calls that out. Cards the engine has no data for are left alone. Not yet: "as though it had flash" effects (use Cast anyway).
- [x] Auto-pass and phase stops (`advance` in `server/game/turns.js`): Next step, End turn and a closed window carry play on through every step where nobody stops, across the turn boundary to the next player's first main phase. Play waits for the active player in their main phases (always), at their own stops, in declare attackers when something can attack (otherwise combat goes by, logged), in blockers and damage once attackers are declared, and whenever the stack holds something. Another player's stop on that step opens the usual timed response window, but only if they could cast something right then (an instant or flash card they can pay for), so nobody waits on an empty hand; passing or the timer moves play on, a spell cast in it gets its own window, and play then waits at that step for the active player. Stops are per player, kept on their seat and in the save: "your turn" and "their turns" lists (default: their end step), plus full control (`F`), which stops everywhere and always opens the window. The phase ladder edits the list for whoever's turn it is now; the main phases show as fixed stops. "To combat" with nothing able to attack carries on to main 2. "Pass until…" (Space held, `passing` in the stops action) landed on 14 December 2026. Stops (not "Pass until…") are kept on the player's profile (`readStops`/`saveStops` in `server/profiles-store.js`) and every new seat that account takes starts with them (since 14 December 2026).
- [x] One land a turn (`landProblem` in `server/game/mana.js`): moving a land from your hand onto the battlefield is playing it, allowed on your own turn, in a main phase, with an empty stack, once a turn. "Play anyway (extra land drop)" is the escape for Explore and the like; it counts, and the log says so. A land put there by an effect ("To battlefield, not played", or Shift-drag) is not a play: any time, never counted, logged as such; so is a land from any other zone. The castable list says whether each land in hand can be played now, so only playable lands glow and the menu says why not. Extra land drops and other zones are rules too: the first **static abilities** (`server/game/statics.js`, read from a card's `static` script while it is on the battlefield) give extra land drops (Exploration, Azusa, Oracle of Mul Daya, Dryad of the Ilysian Grove), let you play lands from your graveyard (Crucible of Worlds, Ramunap Excavator) or the top of your library (Oracle, Courser of Kruphix), and reveal your library's top card to everyone (Oracle, Courser). Explore gives one more land this turn and draws a card. A land played from another zone uses a land drop and is logged; the menu offers "Play land (Crucible of Worlds)" when a card allows it, and "Play land anyway (a card lets me)" for unscripted ones (impulse-draw exile and the like). Each player's state carries how many lands they may play this turn. Not yet: Courser's landfall and Dryad's land types (by hand, so those two are partial).
- [x] Cleanup discard (`discardToHandSize` in `server/game/turns.js`): with more than seven cards in hand the turn stops in cleanup, even after End turn or auto-pass; the state's `discard` says how many, the action button says "Discard N" and the client opens a pick-the-cards prompt; once the right number is chosen the turn passes. "You have no maximum hand size" (Reliquary Tower, Thought Vessel) lifts the limit (`handLimit`).
- [x] **M2 gate, automated** (`test/gate.test.js`, decks in `decks/gate/`): two 60-card decks of vanilla creatures, basic lands and Counterspell play whole games between two rules-only players (`test/driver.js`), which decide from their own `stateFor` view and send only what the table UI sends (keep, play a land, cast, attack, block, Counter, pass, Next step, discard). 30 games per run: every intent is accepted, nothing is done by hand, and every game ends, with spells countered (counter wars included), creatures dying in combat and windows timing out along the way. Holding a counter with nothing to counter no longer opens a window at a stop. `npm run baselines` imports the decks as `gate-green-blue` and `gate-red-blue` for real tables.
- [x] A rudimentary bot to play against and test with (`server/game/bot.js`; pulled forward from M5, decided 12 Dec 2026). In the waiting room the host clicks **Add a bot** on an open seat: it sits as "Bot N", takes a baseline deck (else a gate deck, else any legal deck; the host can change it from the seat) and is always ready; the seat's ✕ removes it. It plays the gate driver's plan from its own `stateFor` view: keep, play a land, cast its biggest creature, counter the opponent's spell when it can, attack where no blocker eats the attacker, block to survive or trade (chump when the attack is lethal), discard lands first at cleanup, concede a state-based loss. The server runs it on a timer while a person is at the table: about half a second per action, instantly in a response window or a resolution choice. A refused move falls back to pass or Next step; if that fails too, the log says it is stuck and it tries again when anything changes. `test/bot-server.test.js` seats one and plays a whole game against it over WebSocket. Not yet: the M5 scoring bot (non-creature spells, combat maths, styles), bot-vs-bot sims, and the "scripted decks only" rule for bot decks (this one takes any deck and leaves cards it doesn't understand in hand).
- [x] Bot uses its tokens and activated abilities (15 Dec 2026; `server/game/bot.js tokenPlay`, `combatPump`; tests `test/bot-tokens.test.js`, `test/bot-costs.test.js`). Always with spare untapped land mana, never a Treasure: Food (when hurt), Clue, Blood (rummaging a spare land), Map, Junk, Mutagen; "Sacrifice a …" costs paid with spare tokens only (utility tokens, then mana tokens, then the smallest creature token; never a card), for abilities and spells' additional costs; life costs while staying at 8+; counters removed from its permanent; embalm, eternalize and encore from its graveyard; cycling a spare land at six lands; plain mana abilities that draw, gain life, ping, destroy or exile, add +1/+1 counters or explore; pumps on unblocked attackers after blocks. Timing: sorcery-speed help in main 1, card draw, life and pings in main 2 or at an opponent's end step. An opponent's end-step stop now opens for any player with an activatable ability, not only an instant (`turns.js`). Treasure and Gold were already spent by auto-pay. Not yet: combat tricks (instants, flash), pumping blockers, Gilded Goose's Food-for-mana (manual).
- [x] Cosmetics (15 Dec 2026, see "Cosmetics: sleeves and art variations" under Deckbuilding): ten sleeves, a default sleeve per player, and an art printing per card from Scryfall, chosen in the deckbuilder's Customise dialog (`public/customise.js`); looks save without a new deck version. Tests: `test/cosmetics.test.js`.

*M3 · Scripting*

- [x] Targets (`server/game/targets.js`, filters in `targets-filter.js`): any, player, opponent, creature, permanent, spell, graveyard card, with qualifiers (you, notYou, other, attacking, nonblack, withCounter, equipped, a subtype…). Chosen on cast (the client asks only when there is a choice), checked again on resolve (a spell with no legal target left does nothing), hexproof and shroud respected.
- [x] Triggers (`server/game/triggers.js`): enters, dies, attacks, casts, upkeep, end step, landfall, becomes the target. State-based actions run first (lethal damage, deathtouch, 0 toughness, indestructible, auras and equipment, the legend rule), then triggers go on the stack APNAP as ability objects with their own response window. A trigger with a choice (a target, "you may", "up to two") asks its controller; others see only who is choosing.
- [x] Statics and layers (`server/game/layers.js`): one `characteristics()` for power, toughness and keywords, applying set P/T, counters, pumps until end of turn, anthems and granted keywords, in that order. Simplified layers, as decided. Granted mana abilities (Rishkar).
- [x] Keywords (`server/cards/keywords.js`): 28 keywords, each with a glossary entry: combat (flying, reach, first and double strike, trample, vigilance, haste, menace, defender, fear, intimidate), damage (deathtouch, lifelink), hexproof, shroud, indestructible, flash, prowess, ward (auto-paid when it can be), undying, persist, equip, flashback, evoke, spectacle, morbid, landfall and scry. A card whose text is only keywords and plain mana abilities counts as fully scripted (`server/cards/status.js`).
- [x] Activated abilities (equip at sorcery speed; sacrifice and tap costs), alternative costs (flashback from the graveyard, evoke, spectacle) and additional costs (sacrifice a creature): in the card's menu, with targets picked there.
- [x] Legendary crown traced from a blank modern legendary frame image (the outline where the crown meets the black border), mapped onto our thinner borders; the frame is hidden above the title bar on legendary cards so the horns and wings stand against black.
- [x] Flashback reminder (`public/table/table.js` `layoutFlashback`): cards you can cast from your graveyard sit at hand size just right of the hand, a card and a half apart, in drifting smoke, with their alternative cost on a badge. Click casts them (the alt cost); right-click previews.
- [x] Borderless / full-art / extended-art frames for chosen printings (`artStyle`). Borderless and full-art printings show Scryfall's whole printed card (`-full.png`, Scryfall's 745×1040 PNG) in hand, previews and pickers; on the battlefield and stack they keep our compact frame over the art, so names, counters and changed power/toughness stay readable (decided 16 Dec 2026).
- [x] Planeswalkers (game-night feedback): they stand in their own column at the right of each field (`field.js` `walkers`), never tap on click. Clicking one opens it; each loyalty row on the card (and a button per ability) activates that ability. Printed loyalty abilities with no script are still offered (`triggers.js activatedOf`, `manual`): the loyalty cost is paid, once a turn at sorcery speed, and the player carries out the effect. The frame's shield shows live loyalty (green above printed, red below) in place of a separate counter badge. Previews on short screens put the tools beside the card instead of shrinking it unreadably (`preview.js sizeCardPanel`, `pv-side`).
- [x] Middle-earth round G (`test/middle-earth-g.test.js`): 27 more cards from the Tales of Middle-earth Commander decks and the Hobbit decks run in full: Tidings of War, Stone by Sunlight, Dwarven Mauler, Dwalin (hone counters: +1/+0 each to the equipped creature), Iron Hills Stalwart, Vow to Erebor, Galadhrim Ambush (combat damage from non-Elves prevented), Windswift Slice (excess damage), Colossal Whale and Lothlórien Blade ("target creature defending player controls"), Fact or Fiction, Mirror of Galadriel and The Lonely Mountain (activated abilities that cost {1} less per legend / Equipment), Paradise Druid, Elvish Archdruid ({G} for each Elf), Relic of Sauron (two mana in any combination of {U}, {B} and/or {R}), Song of Eärendil, Haldir, Realm Seekers, Smaug the Magnificent, The Great Goblin, Azog, Frodo Determined Hero (damage prevented on its controller's turn), Bilbo's Ring (attacks alone), Arwen Weaver of Hope, Seeds of Renewal (undaunted) and Cavern-Hoard Dragon. Thorin's Company 78% → 97% run in full, Elven Council 78% → 90%, Goblin Town 85% → 92%.
- [x] Middle-earth round G, second batch (`test/middle-earth-g2.test.js`): Crown of Gondor (equip {3} less while you're the monarch), Marshal's Anthem (up to one card per kick), Door of Destinies, Verge Rangers, Heirloom Blade (reveal until a creature card sharing a type), Peregrin Took (an extra Food whenever tokens are made), Celeborn the Wise ("whenever you scry"), Trading Post and Bilbo, Birthday Celebrant (the 111-life search). Riders of Rohan 86% → 91% run in full, Food and Fellowship 95% → 97%, Gondor 97% → 98%.
- [x] Smarter bot targeting (`server/game/bot.js` worth/threat/attackPlan, `test/bot-targeting.test.js`): every permanent is valued (stats, keywords, loyalty, commanders) and every opponent gets a threat score (board, recent attacks on the bot as a fading grudge, low life, commander damage dealt to it). The bot finishes any opponent it can kill this turn, otherwise focuses the biggest threat and swings around opponents whose blockers would eat the attacker; it attacks planeswalkers it can finish or that near their ultimate, and keeps enough blockers home to survive the crack-back. Removal and burn go to a lethal face first, then the most valuable creature or planeswalker (weighted towards the biggest threat's), and wait rather than spend removal on a token-sized body. Blocks take the most dangerous attacker first with the cheapest creature that eats it, trade only down in value, and respect deathtouch. Planeswalkers use their ultimate when they can and a removal minus on a worthwhile target. Forced choices take the opponents' best things, wipes weigh value, equipment goes on its best creature.
- [x] Common planeswalkers fully scripted (`server/cards/scripts-pw.js`, `test/planeswalkers.test.js`): every loyalty ability and static of Liliana Death's Majesty, Chandra Torch of Defiance, Liliana Vess, Narset Parter of Veils, Jace Beleren, Liliana of the Dark Realms, Nicol Bolas Planeswalker, Chandra Nalaar, Jace Unraveler of Secrets, Jace Memory Adept, Tezzeret the Seeker, Elspeth Knight-Errant, Vraska Golgari Queen, Garruk Apex Predator, Ajani Caller of the Pride, Freyalise, Garruk Cursed Huntsman, Garruk Unleashed, Kaya Geist Hunter, Ajani Goldmane, Domri Anarch of Bolas, Ugin the Ineffable, Professor Onyx, Wrenn and Seven, Grist the Hunger Tide, Daretti Scrap Savant, Tezzeret Betrayer of Flesh and Jace Architect of Thought, Sarkhan Dragonsoul and Sarkhan Fireblood (its Dragon-only mana goes in the pool with the restriction shown in the log; the pool does not enforce it yet). Two loyalty rows with the same cost each open their own ability. Emblems can carry triggers and expire at your next turn.
- [x] Bot difficulty and personalities (15 Dec 2026; `server/game/bot.js` BOT_LEVELS / BOT_STYLES, `test/bot-levels.test.js`). The host sets each bot's **difficulty** and **personality** from its seat (others see tags); a bot still on its own name takes the personality's (Brakka, Vesna, Grudd, Sly, Pip). Easy keeps any hand, misreads threats, forgets attacks, fires removal at anything, never trades and only sometimes chump-blocks; medium is the earlier bot; hard also mulligans land-light or land-flooded hands, double-blocks, saves counters for spells of mana value 3+ or ones aimed at it, and burns the face when the burn in hand is lethal. Personalities weight aggression (careful bots won't attack into any blocker that kills them, aggressive ones send cheap bodies in), how much life they guard against the crack-back, trading, grudges, picking on low life, board value, the least a target must be worth to spend removal on, and randomness (Chaotic). Each says a line in the log now and then (at most once a turn). Rolls are seeded from the game, so tests stay deterministic.
- [x] The three baseline decks fully scripted (`server/cards/scripts.js`), each card with a test (`test/scripts.test.js`). **Gate:** `test/baselines.test.js` plays whole bot-vs-bot games for every pairing with nothing left to the table. The bot aims burn and removal, pumps its own creatures, draws, equips, scries and answers choices.
- [x] Precon library: 68 decks imported (`npm run precons`). 17% of their card slots run on the engine alone (mostly basic lands); the rest use the sandbox.
- [x] Official deck browser (`public/official.js`, `test/official-catalog.test.js`, `test/official-api.test.js`): browse every MTGJSON precon by set, format, colours, popularity and salt, preview it, and import it into the library in one click, fetching any cards the index lacks from Scryfall (see Deckbuilding).
- [x] Precon staples, first batch (37 cards, `test/precon-cards.test.js`): mana in the commander's colours (Arcane Signet, Command Tower, Commander's Sphere, Path of Ancestry) or an opponent's lands' (Exotic Orchard, Fellwar Stone), Temple of the False God, Mind Stone, Reliquary Tower, Rogue's Passage; fetches (Evolving Wilds, Terramorphic Expanse, Fabled Passage), Cultivate and Farseek; check lands, battle lands and tapped lands; Lightning Greaves and Swiftfoot Boots; Path to Exile, Beast Within, Harmonize and Night's Whisper. Precon card slots that run on the engine alone: 22% → 30%. Bot-vs-bot Commander games with real precons run to the end.
- [x] Precon staples, second batch (`test/precon-cards-2.test.js`): pain lands and talismans (the damage is dealt when a painful colour is used; auto-pay prefers painless mana; untapping refunds it), cycling and landcycling from the hand (Ash Barrens, Irrigated Farmland and every typecycling keyword), cost reduction per creature (Blasphemous Act), snarls (revealed by themselves when the hand has the type), signets and filter lands (one mana in, two out: auto-pay tries them, a source can't pay its own activation; by hand they pay from the pool), Chain Reaction, Chaos Warp, Chromatic Lantern, Nature's Lore, Wayfarer's Bauble, Solemn Simulacrum, Bojuka Bog, Thought Vessel, Kodama's Reach.
- [x] The oracle-text drafter (`server/cards/drafter.js`, `test/drafter.test.js`): a card with no hand-written script whose every line matches a template is drafted into a script when first looked up (`server/cards/registry.js` is the one lookup; a hand-written script always wins). Templates: draw, gain or lose life, drain, scry, damage (one target, each opponent, each creature), destroy, exile (also "until this leaves the battlefield"), bounce, counter, tap and untap, pumps and keyword grants until end of turn, +1/+1 counters, creature tokens, land searches; enters, dies, attacks, upkeep, end step, landfall and cast triggers, "you may"; anthems and granted keywords (yours, a type's, all Slivers, the equipped creature); activated abilities paid with mana, {T} and sacrificing itself; enters-tapped lands of every common kind (check, slow, snarl, bounce, "two or more opponents"); cost reduction per creature; evoke's sacrifice. Each template has a test, and the drafts across the precon library were reviewed by reading them (`node scripts/script-coverage.mjs` lists what is left). Precon card slots that run alone: 30% → 43%. `node scripts/precon-games.mjs [games] [seed]` plays bot-vs-bot Commander games with real precons: 64 in a row end with no refused move. The bot now casts an adventure's creature half and doesn't block menace with one creature (`test/bot-decide.test.js`).
- [x] Tokens run by themselves (`server/cards/tokens.js`, `test/tokens.test.js`): Treasure and Gold (sacrificed for mana of any colour: auto-pay uses them after lands, tapping one by hand sacrifices it), Food and Clue (their abilities in the token's menu); creature tokens with keywords; tokens with their own abilities read from the quoted text (Iron Hills Blacksmith's Axe is a real Equipment token, Beledros Witherbloom's Pests gain you life when they die). The drafter reads "create …", "investigate" and "… and create …". A permanent's lines the drafter understands now run even when other lines don't (status partial; those lines stay manual): Siege-Gang Commander makes its Goblins, Gilded Goose its Food. Still manual: Map, Blood, Junk, Powerstone and Vibranium tokens, token copies, "create X tokens". Precon slots fully run: 43% → 44%, plus 5% partly (210 cards).
- [x] Drag equipment onto a creature to equip it (the same as its Equip ability: only onto a creature it can equip, and only when the cost can be paid; otherwise a message says why).
- [x] "All attack" beside "No attacks" while declaring attackers: every creature that can attack (untapped, no summoning sickness, no defender) attacks one opponent (asked in multiplayer), and attackers are declared.
- [x] Combat animations (`public/table/anim.js`): a declared attacker rears up as it slides forward and the attack surges together; a blocker steps toward the attacker it blocks; at combat damage each attacker lunges into its blocker or the player, blockers strike back, damaged creatures flash red and shake, a hit player's plate shakes with a floating −N, and creatures that die wait for the blow before flying to the graveyard. Off with the reduce-motion setting; adjusted damage doesn't replay.
- [x] Next templates (`test/templates.test.js`): surveil; Path of Ancestry's scry (its mana casting a creature that shares a type with your commander); modal spells ("Choose one —", "Choose two —" with at most one targeting mode: the mode is chosen on cast, in a dialog); "Sacrifice a creature / a Goblin / another creature" and "Discard a card" ability costs; cost reductions by type ("Dragon spells you cast cost {2} less", X included); "Goblins you control have haste"-style plural-subtype statics; Fog; enters with N (or X) counters; Propaganda-style attack taxes (paid when attackers are declared). Precon slots fully run: 44% → 45.4%, plus 6% partly.
- [x] The remaining tokens: Map (explore), Blood, Junk (exile the top card, play it this turn: castable from exile), Powerstone and Vibranium (their mana casts only artifact spells), and token copies ("create a token that's a copy of target creature you control").
- [x] Keywords by hand for a turn: right-click a permanent, More, "Give keywords this turn…" toggles flying, menace, trample, haste, first strike, can't be blocked and the rest; the engine's rules use them, the card shows them, and they wear off at end of turn (for a card's "has flying as long as…").
- [x] Every choice dialog has "See the board": it folds to a pill at the bottom so you can look at (and right-click) the board, then "Back to choice" (or Esc) brings it back.
- [x] How much of a card runs is shown under its preview (runs by itself / partly / by hand, "read from its text" for drafted cards, and the lines left by hand), not on the cards on the board.
- [x] Lands that enter tapped unless something (`test/enters-tapped.test.js`): fast lands ("two or fewer other lands"), Den of the Bugbear, Castles and The Lonely Mountain ("unless you control a Mountain / an Equipment"), Dwarven Mine, Witch's Cottage and Mystic Sanctuary ("three or more other Swamps", plus "When this land enters untapped" triggers), Turbulent lands (opponents' eight lands), any reveal land (Elf, Elemental, Treefolk…; Temple of the Dragon Queen also counts a Dragon you control), shock lands and The Black Gate (a "Pay 2 life or enter tapped?" prompt as you play it; bots pay above 10 life), Thriving lands, Valgavoth's Lair and Big Apple (a colour prompt, shown as a flag on the land, and its mana), Vivid lands (charge counters spent for other colours), and "enters tapped with N counters" (Baloth Prime's stun counters). 34 of the 45 unscripted enters-tapped cards in the decks now run; the rest are creatures whose other lines don't. Precon slots fully run: 45.4% → 46.2%.
- [x] Card automation, third round (`test/automation.test.js`, `test/automation2.test.js`): "Choose one or more" / "one or both" modal spells; discard (yours, a target's, each opponent's, as a cost, several chosen at once); mass removal by filter ("destroy all creatures with mana value 3 or less"); mill; the monarch; Affinity and Changeling; additional combat phases, with or without an additional main phase (Relentless Assault, Aurelia's first attack each turn); triggers that watch other permanents and "one or more" batches; keywords granted by triggers (haste, first strike, trample) and by "as long as" statics ("as long as it's your turn", "as long as you control an artifact"); "can't block", "can't be blocked"; anthems for your creatures with a keyword; edicts ("each opponent sacrifices a creature", each player picks their own); "its controller creates / loses / gains" after removal (Beast Within); reanimation; "when ~ dies, return it to its owner's hand"; "defending player" and "that player" in triggers; "at the beginning of the end step, sacrifice ~"; multi-line spells drafted as one part; Auras (cast at what they enchant, attached as they resolve: Pacifism, Claustrophobia, pump Auras). Precon slots fully run on 50 precons: 45.7% → 51.0%, plus 9% partly.
- [x] Card automation, fourth round (`test/automation3.test.js`, `test/automation4.test.js`): creature-type choices ("As ~ enters, choose a creature type", Herald's Horn, Kindred Dominance, anthems and cast triggers "of the chosen type"); mana that can only be spent on some spells (Ancient Ziggurat, Cavern-style lands, Powerstone); counted amounts ("for each creature you control", "where X is the number of …", "deals damage / gain life / draw cards equal to the number of …"); spells with two targets: fights and bites ("deals damage equal to its power to"), "Then it fights" after a targeted sentence, creatures that fight as they enter or bite as they die; "choose one —" triggers (the mode picked as it triggers); Kicker and multikicker ("if it was kicked", "… instead", counters for each time kicked); Vehicles with Crew; Storm (copies with the same targets); Convoke and Delve; proliferate; flashback costs with life; colour cost reducers ("Black creature spells you cast cost {1} less"); "if you control a creature with power 4 or greater". Precon slots fully run: 51.0% → 53.2%, plus 10% partly.
- [x] Card automation, fifth round (`test/automation5.test.js`, `test/automation6.test.js`, `test/bot-abilities.test.js`): Clones ("enter as a copy of …", with their exceptions: an artifact too, X or extra counters, not legendary, extra types and keywords; a pick as it's cast, else the biggest); ward paid in mana or life; "This spell can't be countered"; triggers that add mana; arranging the top of the library ("put them back in any order. You may shuffle"); connive; amass; "Target player draws N cards, then discards"; Overload (cast for its overload cost, "target" reads "each"); conditional last lines ("Metalcraft — If you control three or more artifacts, exile that creature"); "sacrifice a land / an artifact or creature / a nonland permanent" as an additional cost; mana "for each charge counter on this artifact". Bots: two-target spells, Kicker, and only legal blocks (fear, intimidate, protection, skulk, shadow, landwalk, "can't be blocked by/except by"). The deck builder lists the cards that still play by hand. Precon slots fully run: 53.2% → 54.1%, plus 10% partly.
- [x] Card automation, sixth round (`test/automation7.test.js`, `test/bot-abilities.test.js`): "Look at / reveal the top N cards, you may put a creature or land card from among them into your hand (or onto the battlefield), put the rest into your graveyard or on the bottom"; Equipment that makes a creature and attaches to it ("create a 1/1 Soldier, then attach this Equipment to it", living weapon's 0/0 Germ, "amass, then attach to the amassed Army"); Encore (activated from the graveyard: a hasty token copy per opponent, marked to attack that player, sacrificed at the next end step; the forced attack is not enforced). Equipment riders ("whenever equipped creature attacks") already ran. Bots pay "discard a card" additional costs with their cheapest card. Precon slots fully run: 54.1% → 54.6%, plus 9.8% partly.
- [x] Card automation, seventh round, ordered by what our decks miss most (`test/automation8.test.js`, `test/automation9.test.js`): impulse draw "until the end of your next turn" (lands too) and "you may play an additional land this turn"; Station (Spacecraft: tap another creature for charge counters equal to its power, sorcery speed; "N+ |" abilities hold from N counters; an artifact creature at its threshold); Job select (a 1/1 Hero arrives wearing the Equipment; named equip lines like "Magic Staff — Equip {3}"); "You may play an additional land on each of your turns"; Sagas (enters with a lore counter, one more as each of its controller's precombat main phases begins, each chapter a trigger, sacrificed once its last chapter has resolved; Saga creatures keep their keywords; Read ahead stays manual); Rebound (exiled as it resolves when cast from a hand; castable free from exile during its controller's next upkeep, which waits for it); "up to four/five targets"; "target instant or sorcery card from your graveyard"; "a copy … except it isn't legendary"; modal triggers named by a short name ("When Atsushi dies, choose one —"). The lobby's "% automated" for a deck read 0 for every deck; fixed. Galvanic Blast, Gravecrawler and Shalai dropped (one deck card or none). Precon slots fully run: 54.6% → 55.0%, plus 10.3% partly.
- [x] By-hand buttons for what an unscripted card says (`server/cards/hand-actions.js`, `test/hand-actions.test.js`): a card's lines the engine doesn't run are read for amass (Azog's "amass Goblins X, where X is that creature's power" asks how many and whose Army), creating tokens (made as the engine makes them, so a Treasure or Clue works), counters (on the card, on a clicked permanent or on each match), life gained or lost, damage from the card (any target, a player, a creature, each opponent) and becoming the monarch. They sit in the preview's first row as "Amass Goblins… (by hand)"; the server reads the card's text again, runs the effect and logs it as manual. 485 of the 1,720 cards in the library that don't run in full get at least one button.
- [x] Tokens from a card's preview (`test/token-preview.test.js`): the "Token: Orc Army" link under a card opens the token's preview with "Create" (the count the card says first, e.g. "Create 2" for Whirler Rogue's Thopters; more counts under "More"), made with the token printing's art; an Army token also offers "Amass Orcs 2" (the card's own amount) and other amounts, through a sandbox `amass` action that grows your Army or makes a 0/0 one first.
- [x] Other players' graveyards and exile (`test/their-zones.test.js`): their exile pile stays on their plate even when empty, and its tooltip says whose it is. Right-clicking one of their cards there (from the pile viewer) offers what a card might let you do: cast it (the table's own offer when a scripted card grants it, else "Cast (a card lets me)"), play a land as yours, put it onto the battlefield under your control, or exile it from their graveyard.
- [x] By-hand buttons, second round: destroy, exile, return to hand, tap and untap (the card itself, each permanent a phrase names such as "creatures your opponents control", or one clicked permanent the card's words allow, checked on the server: Azog's "destroy up to one other target creature" can't pick Azog), +N/+N and keywords until end of turn (an X pump such as Kessig Wolf Run or Craterhoof asks the amount), proliferate (pick from what has counters, players with poison included) and goad (a visible "Goaded by …" note until the goad rules exist). 644 of the 1,707 library cards that don't run in full now get at least one button.
- [x] By-hand buttons, third round: draw, mill, scry and surveil an amount the text can't give ("draw X cards", "cards equal to"; fixed amounts already have the library shortcuts), discard (you pick from your hand; a random discard is made for anyone; another player's choice is logged for them to make), sacrifice (the card itself, or your own permanents clicked, checked against the words; an edict on other players is logged for them), returning a card from a graveyard to hand or battlefield (picked from a list; "return this card from your graveyard" sits on the card in the graveyard, as for Reassembling Skeleton) and damage divided as you choose (pick the targets, then the amounts, which must add up). 803 of the 1,705 library cards that don't run in full now get at least one button.
- [x] By-hand discard and sacrifice for other players: "target opponent discards two cards" or "each opponent sacrifices a creature" asks each of them with the table's usual choice prompt (only they see their hand's cards); someone with no more than the number asked loses them without a prompt, and the pick is logged as theirs.
- [x] Goad rules (`goadProblem` in `server/game/combat.js`): a goaded creature carries who goaded it until that player's next turn begins. Its controller can't finish declaring attackers while it could attack and doesn't, or while it attacks a goading player when someone else could be attacked (players behind an attack tax count as unattackable); attacking a goader is allowed when nobody else can be. Bots follow the same rule, the goad button and scripted goad effects use it, and the card shows "Goaded" with the goaders' names.
- [x] Cards that reveal or look at another player's hand and let you choose from it (`handPick` in `server/game/effects.js`, `test/hand-reveal.test.js`): Thoughtseize, Duress, Inquisition of Kozilek, Despise, Divest and the rest of the "target opponent reveals their hand. You choose a … card from it. That player discards that card" family run by themselves (39 cards in the card pool), and so do the exile versions, Kitesail Freebooter and Tidehollow Sculler included (the card comes back to its owner's hand when the creature leaves). The caster's choice shows the whole hand with the cards that don't fit greyed out; a revealed hand also opens for every other player in the look-at-a-hand panel and is named in the log, while "look at target opponent's hand" shows it to the caster alone. Bots pick a card that fits. Cards the engine can't run in full get a by-hand button ("Reveal a player's hand and choose a nonland card to exile…") that does the same.
- [x] Dice and coins (`SOCIAL.roll` in `server/game/sandbox.js`, `test/dice.test.js`): a card that says "roll a d20" or "roll two d4" gets a by-hand button that rolls for it and writes the result to the log, with the row of the card's result table that it hits ("rolled a d20 for Delina: 14 (10—19: …)"); "and add …" asks for the bonus first. Every player also has "Roll a die…" (d4 to d20) and "Flip a coin" in their own menu, and the roll shows as a bubble on the table. The view now works out the battlefield's static abilities once per state it sends instead of once per permanent, about five times faster on a big Commander table.
- [x] Permanents that become creatures (`animate` and `earthbend` in `server/game/effects.js`, `test/animate.test.js`): manlands and Keyrunes ("Until end of turn, this land becomes a 3/3 green and blue Elemental creature with hexproof. It's still a land.", Mishra's Factory's artifact creature) run by themselves: the permanent keeps its other types, gains the creature types, colours and keywords, and is a land again at end of turn. Earthbend N is a lasting 0/0 creature with haste and N +1/+1 counters, and the land comes back tapped when it dies or is exiled. Cards the engine can't run in full (a granted ability in quotes, X/X, "you may have ~ become …") get a by-hand button ("Make ~ a 3/3 Elemental creature until end of turn", "Earthbend X…") that does the same.
- [x] Attack and block requirements (`combat.js` goadProblem, `test/attack-rules.test.js`): "~ attacks each combat if able" and "Juggernauts you control attack each combat if able" stop the attackers being declared without it (unless it's tapped, summoning sick or attacking would cost something), and bots attack with it first. "Target creature can't block this turn" and "can't attack or block this turn" run by themselves, or by hand where the rest of the card doesn't, and a can't-block set in the keywords dialog counts. Goad is read from the card text too ("Goad all creatures you don't control", "goad target creature").
- [x] Library search by hand (`searchOptions`/`searchPut` in `server/game/zones.js`, `test/search-by-hand.test.js`): cards whose search line the engine can't run in full (a Goblin card, an Elf card put on top after the shuffle, a basic Plains onto the battlefield tapped, "a Plains, Island, Swamp, Mountain, or Forest card") get a "Search your library for …" button. Only the library cards that fit are offered, the one picked goes where the card says, and the library is shuffled.
- [x] Gaining control (`gainControl` in `server/game/effects.js`, `setController`/`releaseControl` in `server/game/zones.js`, `test/gain-control.test.js`): Threaten and friends ("Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn.") run by themselves and give the creature back at end of turn; "gain control of target creature" (Keiga) is for good; "for as long as you control ~" ends when ~ leaves the battlefield or changes hands. Cards the engine can't run in full get a by-hand button ("Gain control of a creature an opponent controls until end of turn (untap it, it gains haste)…"), including "all creatures target opponent controls" (pick the player). "Untap that creature" after a target now drafts correctly (it used to name an effect that didn't exist).
- [x] Token copies by hand (the `copy` button in `server/game/sandbox.js`, `test/token-copy.test.js`): "create a token that's a copy of this creature", "… of equipped creature, except the token isn't legendary. That token gains haste." (Helm of the Host), "… of another target attacking creature and that's tapped and attacking" (Flamerush Rider) get a "Create a token that's a copy of …" button when the engine can't run the line itself: the copy of ~, of what it's attached to, or of a clicked creature, tapped and attacking the same player, not legendary, with haste as the card says.
- [x] Graveyard cards by hand (`graveyardOptions`/`graveyardPut` in `server/game/zones.js`, `test/graveyard-by-hand.test.js`): lines the click-a-card button couldn't read get a button that lists the graveyard cards that fit in the table's choice prompt: "target permanent card with mana value 3 or less" (Sun Titan), "target Vampire or Wizard creature card", "up to two target cards … to your hand", "put target creature card from your graveyard on top of your library", and "return all Zombie creature cards from your graveyard to the battlefield tapped" (all at once, no choice).
- [x] More digging (`dig` in `server/game/effects.js`, `test/dig.test.js`): "Look at the top two cards of your library. Put one of them into your hand and the other on the bottom" (Sea Gate Oracle, Forbidden Alchemy, Sleight of Hand), "Put all land cards revealed this way into your hand" (Mulch, Sylvan Messenger), "any number of creature cards" (You Meet in a Tavern) and "a noncreature, nonland card" (Narset) run by themselves. Where the engine can't ("the top X cards, where X is …", Pieces of the Puzzle's "up to two instant and/or sorcery cards"), a by-hand button shows you the top cards privately, with the ones that don't fit greyed out.
- [x] Counters and lands by hand (`counterSpell` and `landFromHand` in `server/cards/hand-actions.js`, `test/counter-by-hand.test.js`): a counterspell the engine can't run gets a button to click the spell on the stack; only the kind it names fits ("sorcery spell", "creature or planeswalker spell", "noncreature spell"). "Unless its controller pays {3}" asks that player whether to pay, and Reject's "exile it instead" is followed. "You may put a land card from your hand onto the battlefield (tapped)" (Eureka Moment, Arboreal Grazer, Chulane) asks which land, and it isn't the land for the turn.
- [x] Regeneration (`regenerate` and `regenStops` in `server/game/effects.js`, `test/regenerate.test.js`): "Regenerate this creature / target creature / each creature you control" gives a shield until end of turn. The next time the creature would be destroyed (a destroy effect, a wrath, lethal damage or combat damage) it is tapped, its damage is removed and it leaves combat instead. "They can't be regenerated" skips the shield. Hunted Troll and the like run in full; cards the engine can't run get a by-hand button. Also: statics are read once per trigger batch and state-based check, so a board of 2,000 permanents stays quick.
- [x] Monstrosity and fights by hand (`monstrosity` in `server/game/effects.js`, `fight` in `server/cards/hand-actions.js`, `test/fight-monstrous.test.js`): "Monstrosity N" puts N +1/+1 counters on the creature once and "When ~ becomes monstrous" triggers (Stormbreath Dragon, Fleecemane Lion run in full). Cards the engine can't run get a Monstrosity button (asking for X) and a fight button: "target creature you control fights target creature you don't control", "it fights up to one target creature" (with ~), "enchanted creature fights …", "Choose … Then those creatures fight each other", and bites ("deals damage equal to its power to …").
- [x] Dungeons (`server/game/dungeons.js`, `test/dungeons.test.js`): "Venture into the dungeon" asks which dungeon (Lost Mine of Phandelver, Dungeon of the Mad Mage, Tomb of Annihilation), then which room where a room leads to two; each room's ability triggers and goes on the stack, and the last room completes the dungeon once its ability resolves. "Whenever you complete a dungeon" triggers, and "as long as / if you've completed a dungeon" conditions hold (Cloister Gargoyle, Gloom Stalker). Every room runs in full, including "until your next turn" effects (Fungi Cavern, Twisted Caverns), Runestone Caverns (play them while exiled) and Mad Wizard's Lair (cast one of the three drawn free). The table shows the room a player is in as a chip with the room text and the ways on. Cards the engine can't run get a Venture button. Not yet: Hama Pashar's extra room triggers.
- [x] The initiative (`takeInitiative` in `server/game/dungeons.js`, `test/dungeons.test.js`): "you take the initiative" ventures into Undercity (every time, even when you have it); its holder ventures as their upkeep begins, combat damage to them passes it to the attacking player, and when they leave the game the active player takes it. All nine Undercity rooms run, up to Throne of the Dead Three (a creature from the top ten with three +1/+1 counters and hexproof until your next turn). "If you have the initiative" conditions hold, the table shows an Initiative chip, and cards the engine can't run get a Take the initiative button.
- [x] Becoming a copy (`becomeCopy` in `server/game/zones.js`, `test/become-copy.test.js`): a permanent shows what it copies (name, type, P/T, abilities) until end of turn, until its controller's next turn, or for good, with exceptions (a set P/T, added keywords, not legendary). The drafter runs "this artifact becomes a copy of target … until end of turn" (Mirage Mirror) and "it becomes a copy of another target attacking creature" (Tilonalli's Skinshifter). Other cards get a "Become a copy of…" button: ~, the permanent it's attached to, a clicked permanent or every match ("each other creature you control", Sakashima's Will) becomes a copy of a clicked permanent or of a card in a graveyard or exile (Mimeoplasm, Dimir Doppelganger); 72 of the 79 such cards. Not yet: "except it has this ability".
- [x] Doubling (`doublePT` and `doubleCounters` in `server/game/effects.js`, `test/double.test.js`): "double target creature's power and toughness until end of turn" gives it +X/+X (rule 701.10; a negative power gets −X), "double the power of each other creature you control", and "double the number of +1/+1 (or each kind of) counters on" ~, a target, the enchanted creature or every match. The drafter runs the plain sentences (Unleash Fury, Unnatural Growth, Primordial Hydra, Dragonsguard Elite, Bristly Bill and 32 more); 78 of 84 such cards run or have a Double button. Not yet: "X times" (Exponential Growth).
- [x] Card automation, eighth round (`test/automation9.test.js`, `test/automation10.test.js`): spell modes aimed at a player ("target player draws a card and loses 1 life", "put a +1/+1 counter on each creature target player controls", "destroy all creatures target player controls"), "if that creature would die this turn, exile it instead", "target artifact token"; planeswalkers (enter with their printed loyalty, every planeswalker scripted or not; "+N/−N/0:" lines are sorcery-speed abilities, one per planeswalker each turn, a minus cost needs that much loyalty; emblems with static abilities, shown as a chip by the player's name). Bots use a planeswalker's plus ability each turn and no longer try convoke/delve casts they can't pay. "Whenever you discard one or more cards" (once per discard, "that many" counters); impulse draw "until your next end step"; the top of your library: look at it any time (only you), play lands from it, cast creature spells from it (any, of the chosen type, power 4 or greater; Coven); Hideaway (one of the top N exiled face down, seen only by its owner; the land's ability lets it be played free this turn when total power is 10+, an opponent was dealt 7+ damage this turn, or you attacked with three or more creatures). A dig test that failed on some seeds fixed. Precon slots fully run: 55.0% → 55.5%, plus 10.5% partly.
- [x] Card automation, ninth round (`test/automation11.test.js`): "This ability triggers only once each turn" / "Do this only once each turn" and "Activate only once each turn"; counters go through one place (`server/game/counters.js`), so "If one or more +1/+1 counters would be put on a creature you control, that many plus one (twice that many) … instead" applies everywhere counters are put (spells, abilities, entering with counters, explore, amass, proliferate) and "Whenever you put one or more +1/+1 counters on ~ / a creature you control", "Whenever one or more -1/-1 counters are put on a creature" trigger; "with power/toughness/mana value N or less" in trigger subjects. X: in a spell, a permanent's enters ability or an ability whose cost has {X}, X is the value chosen ("Draw X cards", "deals X damage", "Put X +1/+1 counters", "create X tokens", "-X/-X", "enters with X charge counters"); {X} abilities ask for X and are paid with it; bots cast X spells with the biggest X they can pay; "As an additional cost to cast this spell, pay X life" (Toxic Deluge: X asked for and paid in life). Precon slots fully run: 55.5% → 56.3%.
- [x] Card automation, tenth round (`test/automation12.test.js`): each half of an adventure, prepare or split card is scripted on its own. Adventures: the Adventure half goes to exile on resolving and the owner can cast the creature from there later (countered or creature cast first: as normal); Omens shuffle into the library. Prepare: "enters prepared", "~ becomes prepared", a Prepare/Unprepare button on the card, and casting the prepared spell from the battlefield makes a copy and unprepares the creature. Split halves (Fire // Ice) now run their own scripts. Precon slots fully run: 56.3% → 56.4%.
- [x] Card automation, eleventh round (`test/automation13.test.js`): Cascade (and "Cascade, cascade"): cards are exiled until a cheaper nonland card, and the caster picks whether to cast it free (at which target, when it has one) while the stack waits; the rest go to the bottom in a random order (`server/game/cascade.js`). Study Hall scries X when its mana casts your commander. "If X is 5 or more, destroy all other creatures" (Martial Coup: the new tokens stay). Escalate not yet (it needs several modes with targets). Precon slots fully run: 56.4% → 56.6%.
- [x] Card automation, twelfth round (`test/automation14.test.js`): a number of targets: "two target creatures", "X target creatures" (X picks how many; the table asks for that many), "up to X target …", "each of up to two target creatures", "artifacts and/or enchantments", Support N, "Create twice X … tokens"; an enters trigger's X targets come from the X it was cast with. Bots cast X-target spells at as many of the opponent's things as they can pay for. Precon slots fully run: 56.6% → 56.8%.
- [x] Card automation, thirteenth round (`test/automation15.test.js`): modal spells can now pick several modes that target, each with its own targets (Cryptic Command, Sublime Epiphany, "Choose one or more" commands); modes run in printed order, a mode whose targets are gone does nothing while the rest still happen. Escalate ({G}, tapping a creature, discarding a card or paying life, once per extra mode; the table asks which creatures or cards). "Tap all creatures your opponents control"; "Counter target activated or triggered ability". A "choose one or more" spell can be cast when any one mode has a target. Precon slots fully run: 56.8% → 57.0%.
- [x] Card automation, fourteenth round (`test/automation15.test.js`): Converge (the colors of mana spent: "draw X cards and lose X life", "enters with a +1/+1 counter for each color spent"); Storied (an enduring story once you control three artifacts, legendaries and/or Sagas, kept for the game) and any "As long as …, creatures you control …" static with a condition. Precon slots fully run: 57.0% → 57.1%.
- [x] Card automation, fifteenth round (`test/automation16.test.js`): "Instant and sorcery spells you cast cost {1} less"; mana abilities that make several mana of any one color or any combination of colors (Gilded Lotus, Lotus Field); "Sacrifice two lands" on entering; Brainstorm-style "draw, then put N cards from your hand on top in any order"; "You and target opponent each draw". Precon slots fully run: 57.1% → 57.5%.
- [x] Card automation, sixteenth round (`test/automation17.test.js`): shield counters (stop one damage or one destroy, combat included) and keyword counters (a flying counter gives flying); "Target player gains 5 life", "Exile target player's graveyard", "Discard your hand, then draw four cards", "twice X", "Return all creature tokens", "Destroy all battles", "for each attacking creature". Mostly the one missing mode on modal cards. Precon slots fully run: 57.5% → 57.8%.
- [x] Card automation, seventeenth round (`test/automation17.test.js`): Aura and Equipment lines with several parts ("gets +2/+2, has flying and first strike, and is an Angel in addition to its other types", "gets +1/+1 for each enchantment you control and has first strike", "gets +2/+2 and is goaded": a goad that lasts while the Aura does); "When enchanted creature dies, return this card to its owner's hand" (looks back at an Aura that left with it); "you create a Treasure token". Fix: an Aura now goes to the graveyard when the creature it enchants leaves (rule 704.5m); before, it stayed on the battlefield attached to nothing. Precon slots fully run: 57.8% → 58.1%.
- [x] Card automation, eighteenth round (`test/automation17.test.js`): Improvise (tap untapped artifacts to pay {1} each, like convoke); embalm and eternalize from the graveyard (a white, or black 4/4, Zombie token copy with its triggers); "Whenever this creature or another artifact you control enters"; "it" after an effect on this creature now means this creature, and "Tap up to one target creature and put a stun counter on it" means the target. Precon slots fully run: 58.1% → 58.4%.
- [x] Card automation, nineteenth round (`test/automation18.test.js`): wither (damage to creatures as -1/-1 counters, in combat, re-deals included, and out of it); "{T}, Pay 1 life: Add one mana of any color. Activate only if you control an artifact."; "{1}, {T}: Add one mana of any color." as a filter; "Activate only if you control a creature with power 4 or greater" on activated abilities; delayed draws at the next turn's upkeep (Arcane Denial, a general `delayed` effect); "each nonblack creature" as a recipient. Precon slots fully run: 58.5% → 58.9%.
- [x] Card automation, twentieth round (`test/automation18.test.js`): creature-type targets ("target Dwarf you control", "target Goblin or Orc you control"); P/T set by a count ("~'s power and toughness are each equal to the number of artifacts you control", "~'s power is equal to the number of instant and sorcery cards in your graveyard", your life total); "Other artifact creatures you control get +1/+1"; changeling tokens (Crib Swap). Precon slots fully run: 58.9% → 59.3%.
- [x] Card automation, twenty-first round (`test/automation19.test.js`): "counter target spell unless its controller pays {N}" (paid for them when they can, like ward; Quandrix Charm, Decisive Denial); base power and toughness until end of turn from a spell, and from an Equipment while attached (Hulkbuster Armor); restricted equip ("Equip Hero {3}", "Equip legendary creature {3}") beside the plain equip. Precon slots fully run: 59.3% (781 unique cards full, up from 778).
- [x] Card automation, twenty-second round (`test/automation19.test.js`): "for each +1/+1 counter on ~" read as it last existed (Hangarback Walker); named counters on itself and removing one as an ability cost (Tome of Legends); "discard two cards unless you discard an artifact card" (Thirst for Knowledge); graveyard targets by mana value and "permanent card" (Sun Titan); a granted "ward {2}" (Sheltered by Ghosts); "Whenever a token you control enters"; Partner, Partner—Character select and other deckbuilding-only lines; "your commander" triggers no longer fire for a non-commander's own entering. Precon slots fully run: 59.4% → 60.2%.
- [x] Card automation, twenty-third round (`test/automation20.test.js`): life as an activated ability's cost ("Pay 2 life"; War Room's life equal to the colors in your commanders' color identity); "Whenever an opponent casts / a player casts an instant or sorcery spell"; ritual spells and "Add {R} for each tapped land your opponents control" (Mana Geyser); "Its controller may search their library for a basic land card" (Path to Exile, Assassin's Trophy); "You may sacrifice a land / discard a card. If you do, …" (choosing none pays nothing and skips the rest). Precon slots fully run: 60.2% → 60.8%.
- [x] Card automation, twenty-fourth round (`test/automation21.test.js`): ward granted by a static ("Other creatures you control have ward {3}", Thorin's "artifacts and creatures you control have ward {1}" with an enduring story, "Beasts and Birds", "Commanders you control"; each ward trigger pays its own cost); "you may pay {0} rather than pay the equip cost of the first equip ability you activate each turn" (Bruenor, Kíli); "Whenever another Dwarf or Equipment you control enters"; Demonstrate (the caster and a chosen opponent each copy the spell and pick their copy's target); emblems with a triggered ability, for a target opponent too, and "Whenever a player / you / an opponent draws a card" (Ob Nixilis Reignited); "−X" loyalty abilities (X chosen as it's activated, at most its loyalty); Read ahead (a chapter chosen as the Saga is cast or put onto the battlefield; lower chapters don't trigger); bots cast a rebound spell from exile in their upkeep, and convoke, improvise or delve with the fewest helpers when their mana falls short (`help.least` in the castable view). Precon slots fully run: 59.7% → 59.9% (measured on this session's Scryfall and MTGJSON download; all 67 library decks 63.5% → 63.8%).
- [x] Card automation, twenty-fifth round (`test/automation22.test.js`): "choose one or both —" on a trigger (Storvald: each mode chosen goes on as its own ability, the first printed resolving first); "Whenever you cast a spell with mana value 5 or greater" (Radagast; any "… spell with mana value N or greater / or less"); "{T}: Attach target Aura or Equipment you control to target creature you control" and mana spent only on "Aura and/or Equipment spells" (Codsworth); "Each creature you control gets +2/+0 for each Equipment attached to it" (Bruenor: counted per creature); "You gain life equal to that creature's toughness" after an edict (Consuming Vapors: the sacrificed creature as it last was); "When this Equipment enters, attach it to target Dwarf you control" (Dwarven Mattock). Precon slots fully run: 59.9% → 60.2% (all 67 library decks 63.8% → 64.1%).
- [x] Card automation, twenty-sixth round (`test/automation23.test.js`): "You lose life equal to that permanent's mana value" (Feed the Swarm: the target as it last was); "Draw cards equal to the greatest power among creatures you control" and "You may cast a spell with mana value 5 or less from your hand without paying its mana cost" (Rishkar's Expertise); "non-Human creatures" (Return of the Wildspeaker); "Permanents you control gain hexproof and indestructible until end of turn" (Heroic Intervention); "Each player who can't discards a card" (Plaguecrafter); "Sacrifice a creature: Draw cards equal to the sacrificed creature's power" (Greater Good); Magecraft, on a cast and on a copy (Archmage Emeritus; storm and demonstrate copies count). Precon slots fully run: 60.2% → 60.8% (all 67 library decks 64.1% → 64.8%).
- [x] Card automation, twenty-seventh round (`test/automation24.test.js`): "{1}{B}: Return this card from your graveyard to the battlefield tapped" (Reassembling Skeleton) as an ability of the card in the graveyard; "return this enchantment to its owner's hand" (the Dragonstorms); "a basic Plains, Island, or Swamp card" (the Landscapes) and "a basic Forest card"; "Whenever a player casts a spell"; evolve, melee and myriad (token copies attack each other opponent and are exiled at end of combat), and creatures granted them; "create a token that's a copy of this creature". Precon slots fully run (master with the other threads' work): 62.9%.
- [x] Card automation, twenty-eighth round (`test/automation25.test.js`): "{T}, Mill a card: Add …" (Millikin) with the mill paid by the auto-payer; "Whenever you cast your first/second/third spell each turn"; "If you would gain life, you gain twice that much life instead"; "creature or artifact" filters; equipped and enchanted creature targets; "Whenever an artifact you control is put into a graveyard" for noncreatures; Command Beacon's "put your commander into your hand"; "if you created a token this turn"; Myriad Landscape's two basics that share a land type. Bots now pass their discard with every discard-cost ability (Trading Post's life ability was refused). Precon slots fully run: 63.5%.
- [x] Card automation, twenty-ninth round (`test/automation26.test.js`): "This spell costs {3} less to cast if it targets a tapped creature" (Grounded for Life, Fate of the Sun-Cryst, Ride's End), with bots aiming such spells only at tapped creatures; "target creature or Vehicle"; Reality Shift's manifest (a face-down 2/2, turned face up by hand); mana auras and doublers the auto-payer counts: Fertile Ground, Wild Growth, Mirari's Wake. Precon slots fully run: 63.9%.
- [x] Card automation, thirtieth round (`test/automation27.test.js`): Eerie (an enchantment entering; unlocking a Room stays by hand); "You may play lands from your graveyard"; "untap up to one other target creature"; "As long as you've lost life this turn"; "When ~ dies, put its counters on target creature you control"; player hexproof ("You have hexproof", Shalai); Giada's "+1/+1 counter for each Angel you already control". Precon slots fully run: 64.4%.
- [x] Card automation, thirty-first round (`test/automation28.test.js`): "target attacking or blocking creature"; "~ deals 1 damage to you and you draw a card" (Midnight Reaper); "During your turn, ~ has first strike"; "costs {1} less to cast if you control a creature with a +1/+1 counter on it"; skulk (with bots blocking by it); "discard all the cards in your hand, then draw that many". Precon slots fully run: 64.7%.
- [x] Drafter round 32b (15 Dec 2026; `test/round32.test.js`): "gain N life" without "you"; "if you would gain life, you gain that much life plus N" (life gain doubling and plus stack); Spell Snare's "spell with mana value N" (exactly N); three-kind targets ("target artifact, creature, or planeswalker"); "all Zombies gain …" (a type, everyone's); "Untap ~"; "put target … card from a graveyard on top / the bottom of its library" (Academy Ruins); costs "Discard a card" and "Tap N untapped <Type>s you control" (Cryptbreaker; the client asks which to tap, the bot leaves those abilities alone); The Scarab God's "return it to its owner's hand at the beginning of the next end step".
- [x] Card automation, thirty-second round (`test/automation29.test.js`): ability words read past ("Ferocious — …") and "N life / cards / damage for each …" with N above 1 (Shamanic Revelation); "Tap two untapped artifacts you control" as an activation cost, noncreatures and tokens tapped first unless named (Whirler Rogue); a second target only when cast in your main phase (Return to Dust); "3 damage divided as you choose among one, two, or three targets", split by the order the targets are chosen (Inferno Titan); creatures remember which players they dealt combat damage to this turn, and Steel Hellkite's {X} destroys by mana value on their side. (Myriad Landscape, Door of Destinies and Field of Ruin were already full.) Precon slots fully run: 64.7% → 65.9%.
- [x] Card automation, thirty-third round (`test/automation29.test.js`): Expressive Iteration (look at three: one to hand, then one of the other two exiled and playable this turn, the last on the bottom); Cut a Deal (each opponent draws, you draw one per opponent); Mirage Mirror ("becomes a copy of target … until end of turn"); Haven of the Spirit Dragon's "return target Dragon creature card or Ugin planeswalker card". Precon slots fully run: 65.9% → 66.1%.
- [x] Activated abilities and static effects, round 1 (19 Dec 2026, `test/abilities-1.test.js`; templates in `server/cards/drafter-abilities.js`, engine in `server/game/abilities.js`): lords of everyone's creatures ("Other Elf creatures get +1/+1", "All Slivers have shroud"), "Equipped Warriors you control", creatures with +1/+1 counters, commander creatures, "<Type> tokens you control", two types at once (Death Baron); statics with a condition ("as long as ~ is equipped / monstrous", "25 or more life", "7 life more than your starting life", delirium's card types, "can't attack unless you've cast a creature spell this turn", "unless you control seven or more lands"); "Elves on the battlefield" and other everyone's counts, Auras on the battlefield, creature cards in opponents' graveyards; sacrifice costs of either kind ("another creature or a Treasure"), exiling the source as a cost, "Activate only during your upkeep / turn", "costs {1} less for each Vampire"; fetch lands for one of two types (Flood Plain, Krosan Verge); "Each player draws a card, then discards a card"; untapping in other players' untap steps (Seedborn Muse, Endbringer); opponents' creatures entering tapped (Kinjalli's Sunwing); "Activated abilities of creatures your opponents control can't be activated"; no casting during the lord's turn (Dromoka); Aura/Equipment and two-type cost reducers and flash; Kor Haven's prevention; snow, hyphenated-type and "with flying" targets. Precon slots fully run (this session's download): 74.6% → 76.6%; all 92 library decks 83.0% → 84.3%.
- [x] Activated abilities and static effects, round 2 (19 Dec 2026, `test/abilities-2.test.js`): mana counted from everyone's Elves (Priest of Titania), creatures you control (Circle of Dreams Druid), a creature's power (Marwyn), X of any one color (Wirewood Channeler) and "{G}{G} instead with a power-4 creature" (Raucous Audience); exhaust (each once per game); Scavenging Ooze; "Creatures your opponents control attack this turn if able" (Bident of Thassa); a discard as the whole cost (Prognostic Sphinx); "a card named ~" (Elvish Clancaller); "an Aura card and/or an Equipment card" (Axgard Armory); equip {0} with metalcraft (Puresteel Paladin); Crackling Drake's power; anthems per counter on the source (Joraga Warcaller) and per card drawn this turn (Knowledge Is Power); "X as long as …" after any static (Indomitable Archangel); Precipitous Drop's "instead as long as"; Masterwork of Ingenuity's copy of an Equipment; Platinum Angel; token replacements (Primal Vigor for everyone, Adrix and Nev from two tokens, Xorn's extra Treasure, Academy Manufactor's one of each). Precon slots fully run: 77.0% → 77.5%; all library decks 84.5% → 84.9%.
- [x] Planeswalkers, batch 1 — every Sarkhan (`test/planeswalkers-sarkhan.test.js`): the Masterless (planeswalkers become Dragons; Dragons ping attackers), the Dragonspeaker (he becomes a legendary Dragon creature that is no longer a planeswalker; the draw-step and discard emblem), Unbroken, the Mad (top card to hand for loyalty; "its controller sacrifices it, then gets a Dragon"; each Dragon hits for its power), plus Dragonsoul and Fireblood. Wanderer to Shiv is digital-only and left alone.
- [x] Planeswalkers, batch 2 — the most used in precons (`test/planeswalkers-batch2.test.js`): Gideon Jura ("attack Gideon if able" next turn, a 6/6 that takes no damage), Gideon of the Trials (a permanent deals no damage until your next turn; the can't-lose emblem), Garruk Caller of Beasts, Nissa Steward of Elements (enters with X; top card onto the battlefield; two lands become 5/5 fliers), Arlinn Voice of the Pack, Saheeli Sublime Artificer (a copy until end of turn that stays an artifact), Tamiyo the Moon Sage (frozen permanents; the emblem returns any card put into your graveyard). Cards put into a graveyard from anywhere now reach triggers.
- [ ] Planeswalker audit (15 Dec 2026): 298 of the 356 planeswalkers in the card database still have abilities left by hand (all 17 in the stored decks are full). Next by precon use: Liliana Heretical Healer, Chandra Pyromaster, Jiang Yanggu, Sorin Markov, Ajani Steadfast, the double-faced Origins walkers, Jaya Ballard (needs mana that can only be spent on some spells).
- [x] Planeswalkers batch 3 (16 Dec 2026): the 30 most used after batch 2, split with Duet (HANDOFF-planeswalkers.md): Chandra Pyromaster, the five Origins double-faced walkers (Liliana, Chandra, Jace, Kytheon/Gideon, Nissa) and Garruk Relentless, Jiang Yanggu, Ajani Steadfast, Jaya Ballard, Ajani Mentor of Heroes, Ashiok Dream Render, Chandra Flamecaller, Elspeth Tirel, Karn Scion of Urza, Kasmina, Koth, Liliana the Last Hope, Liliana Untouched by Death, Nahiri the Harbinger, both Nicol Bolas walkers, Nissa Who Shakes the World, Nissa Worldwaker, Teferi Hero of Dominaria, Tezzeret Agent of Bolas, Ugin the Spirit Dragon, Venser, Vraska the Unseen; Sorin Markov except −7 (controlling another player's turn stays by hand). New engine pieces in effects-pw.js (exile-and-return transformed, free copies from exile, paid graveyard casting, damage cap, search block, retaliation, Forest extra mana, borrowed loyalty abilities, Kasmina's tax). Transforming cards now report each face's script status, so 388 transforming cards that read as full now honestly read partial or manual; Delver of Secrets (izzet-tempo baseline) scripted.
- [x] Transforming cards batch 1 (16 Dec 2026): day and night (Daybound/Nightbound; becomes night after a turn whose player cast no spells, day after one with two or more; daybound cards enter at night on their back face), the old werewolf upkeep flips, and "transforms into ~" triggers. Scripted (scripts-tf.js): Treasure Map, Huntmaster of the Fells, Search for Azcanta, Tovolar's Huntmaster, Child of the Pack, Fangblade Brigand, Legion's Landing, Hadana's Climb, Growing Rites of Itlimoc, Avabruck Caretaker. Next: the rest of the ~290 precon transforming cards, most used first (Voldaren Pariah, Archangel Avacyn, Bloodline Keeper, Elbrus, Howlpack Piper, the Saga flips, Disturb).
- [x] Spend-only mana (16 Dec 2026): mana with a rider (Jaya Ballard's {R}{R}{R} for instants and sorceries, Sarkhan, Fireblood's two for Dragon spells) sits in the pool but only pays for spells of those types (mana.js poolFor); it empties with the pool.
- [x] Planeswalkers, Duet's list (16 Dec 2026): Duet's batch 1 merged (Gideon Ally of Zendikar, Vivien Reid, Liliana of the Veil, Sorin Lord of Innistrad, Ajani Unyielding); Claude took over the list after Duet stopped. Batch 2: Ajani Strength of the Pride, Tibalt Rakish Instigator (opponents can't gain life), Chandra Heart of Fire, Ral Zarek (coin-flip extra turns), Jace the Mind Sculptor, The Royal Scions, Angrath the Flame-Chained, Sorin Grim Nemesis, Jace the Living Guildpact. About 190 precon walkers still have abilities by hand.
- [x] Planeswalkers, Duet batch 3 (16 Dec 2026, `test/planeswalkers-duet-3.test.js`): Gideon Champion of Justice (loyalty per opposing creature; a creature as big as his loyalty), Kaya Bane of the Dead (your spells and abilities ignore opponents' hexproof), Jace Wielder of Mysteries (drawing from an empty library wins), Nissa Vital Force (a land is a 5/5 until your next turn; lands-draw emblem), Huatli Radiant Champion, Gideon Blackblade (a 4/4 creature that takes no damage on your turn only), Dack Fayden (emblem: your targeting spells steal what they target), Chandra the Firebrand (copies your next instant or sorcery this turn; 6 damage to up to six targets), Aminatou the Fateshifter (blink one you own; permanents pass left or right). Tamiyo and Jace, Cunning Castaway went in with batch 4.
- [x] Planeswalkers, Duet batch 4 (16 Dec 2026, `test/planeswalkers-duet-4.test.js`): Tamiyo Field Researcher (watched creatures draw on combat damage; emblem casts spells from hand free), Jace Cunning Castaway (a once-per-damage-step loot this turn; an Illusion sacrificed when a spell targets it; two non-legendary token copies), The Eternal Wanderer (one attacker at a time; exile until its owner's next end step; each player keeps one creature), Ajani Vengeant, Dovin Hand of Control (opponents' artifact, instant and sorcery spells cost {1} more; damage to and from a permanent prevented).
- [x] Planeswalkers, Duet batch 5 (16 Dec 2026, `test/planeswalkers-duet-5.test.js`): Elspeth Resplendent (a +1/+1 counter and a keyword counter; a small permanent from the top seven with a shield counter), Tibalt the Fiend-Blooded (random discard; damage by hand size; take every creature), Basri Ket (a Soldier for each nontoken attacker; combat emblem), Kiora the Crashing Wave, Chandra Acolyte of Flame (loyalty on red walkers; Elementals sacrificed at the end step; a cheap spell from the graveyard), Chandra Flame's Catalyst (a new hand cast free this turn), Tezzeret Artifice Master.
- [x] Planeswalkers, Duet batch 6 (16 Dec 2026, `test/planeswalkers-duet-6.test.js`): Chandra Awakened Inferno (upkeep emblems on each opponent; −X exiles what it kills), Mu Yanling Sky Dancer (−2/−0 and loses flying until your turn; Islands draw), Sorin Imperious Bloodlord (sacrifice a Vampire for 3; a Vampire from hand), Liliana Waker of the Dead (discard or lose 3; combat reanimation emblem), Ob Nixilis the Hate-Twisted, Vraska Relic Seeker, Ajani the Greathearted, Tyvar Kell (Elves tap for black; Elf spells gain haste and draw two).
- [x] Planeswalkers, Duet batch 7 (16 Dec 2026, `test/planeswalkers-duet-7.test.js`): Calix Destiny's Hand (exile until your enchantment leaves; enchantments back), Xenagos the Reveler (red and green mana per creature; creatures and lands from the top seven), Domri Rade, Ral Izzet Viceroy (damage by instants and sorceries owned; spell emblem), Daretti Ingenious Iconoclast (three copies of an artifact card in a graveyard), Sorin Vengeful Bloodlord (lifelink on your turn; −X returns a Vampire), The Wandering Emperor (instant-speed loyalty the turn she enters).
- [x] Planeswalkers, Duet batch 8 (17 Dec 2026, `test/planeswalkers-duet-8.test.js`): Jace Mirror Mage (kicked: a loyalty-1 copy; draw and lose loyalty by mana value), The Wanderer (noncombat damage to you and your other permanents prevented), Dovin Grand Arbiter (loyalty when your creatures hit a player this turn; three of ten), Kaya Orzhov Usurper (two cards from one graveyard; drain by cards owned in exile), Vivien on the Hunt (sacrifice for a creature with mana value 1 higher; mill five and keep creatures), Teferi Time Raveler (opponents at sorcery speed; sorceries with flash), Domri Chaos Bringer (mana that gives a creature spell riot; Beast at each end step).
- [x] Planeswalkers, Duet batch 9 (17 Dec 2026, `test/planeswalkers-duet-9.test.js`): Liliana Death Wielder (−1/−1 counters; destroy a creature with one), Chandra Flame's Fury (4 to a creature and 2 to its controller; 10 to a player and their creatures), Serra the Benevolent (fliers +1/+1; life can't drop below 1 while you control a creature), Samut the Tested (double strike; 2 divided; two creature/planeswalker cards), Tezzeret the Schemer (Etherium Cell; +X/−X; an artifact becomes 5/5 each combat), Ellywick Tumblestrum (venture; +3 life for a legendary find; +2/+2 per completed dungeon), Saheeli Rai (hasty artifact copy exiled at end step; three artifacts with different names), Dovin Baan (−3/−0 and no abilities until your next turn; opponents untap only two).
- [x] Planeswalkers, Duet batch 10 (18 Dec 2026, `test/planeswalkers-duet-10.test.js`): Zariel Archduke of Avernus (+1/+0 and haste; Devil token; emblem untaps a creature after the first combat and adds a combat), Sorin Solemn Visitor (+1/+0 and lifelink until your next turn; 2/2 flier; opponents sacrifice a creature each upkeep), Archangel Elspeth (lifelink Soldier; two counters and it becomes an Angel with flying; returns nonland permanents with mana value 3 or less), Huatli Warrior Poet (life equal to the greatest power; 3/3 trampler; X damage divided and those can't block), Lord Windgrace (discard, draw one more for a land; two lands back; destroy six and six Cat Warriors), Sorin the Mirthless (take the top card for its mana value in life; 2/3 flier with lifelink; 13 damage and 13 life), Narset of the Ancient Way (mana only for noncreature spells; discard into damage; emblem pings on noncreature spells), Kiora Master of the Depths (untap a creature and a land; a creature and/or a land from the top four; fight emblem and three Octopuses).
- [x] Planeswalkers, Duet batch 11 (18 Dec 2026, `test/planeswalkers-duet-11.test.js`): compleated (two fewer loyalty when life paid the Phyrexian symbol), Vraska Betrayal's Sting (draw, lose 1, proliferate; a creature becomes a Treasure; poison up to nine), Vivien Champion of the Wilds (creatures have flash; vigilance and reach until your next turn; exile one of the top three, castable if a creature), Narset Transcendent (take a noncreature, nonland top card; next instant or sorcery gains rebound; emblem stops opponents' noncreature spells), Tamiyo Collector of Tales (opponents can't make you discard or sacrifice; name a card and take it from the top four; a card back from the graveyard), Mordenkainen (draw two, bottom one; Dog Illusion twice your hand size; swap hand and library), Jaya Fiery Negotiator (Monk with prowess; exile two, play one; damage per attacker; emblem copies red spells twice), Kaya Ghost Assassin (exile a creature or Kaya until your next upkeep; drain 2; opponents discard while you draw), Ajani Sleeper Agent (creature or planeswalker from the top, else may bottom it; three counters with vigilance; emblem gives poison for creature and planeswalker spells).
- [x] Planeswalkers, Duet batch 12 (18 Dec 2026, `test/planeswalkers-duet-12.test.js`): Estrid the Masked (untap enchanted permanents; a Mask token Aura with umbra armor; mill seven and return enchantments, then Auras), Grand Master of Flowers (a 7/7 flying Dragon God at seven loyalty; a creature without first strike, double strike or vigilance can't attack or block; finds Monk of the Open Hand), Lukka Coppercoat Outcast (exiled creatures castable while you control a Lukka; trade a creature up; creatures hit each opponent), Vivien Monsters' Advocate (creatures from the top; Beast with a keyword counter; next creature spell fetches a cheaper one), Chandra Dressed to Kill (add {R} and ping; red top card castable; emblem burns for mana spent), Tamiyo Compleated Sage (tap and freeze; token copy of a graveyard permanent with mana value X; Tamiyo's Notebook), Chandra Hope's Beacon (copies the first instant or sorcery each turn; two mana; one spell from five; X to two targets), Teferi Who Slows the Sunset (untap yours and tap theirs, one of each kind; pick one of three; emblem untaps and draws on opponents' turns).
- [x] Planeswalkers, Duet batch 13 (18 Dec 2026, `test/planeswalkers-duet-13.test.js`): Lolth Spider Queen (loyalty when your creatures die; Spiders with menace and reach; emblem tops combat-hit opponents up to 8 life lost), Vivien Arkbow Ranger (two counters and trample; your creature bites a creature or planeswalker; a creature card from your sideboard), Karn Living Legacy (Powerstones; dig X for a card; emblem lets artifacts ping by tapping), Kaya the Inexorable (ghostform counters return a creature with a Spirit; exile a nonland permanent; emblem casts a legendary spell free each upkeep from hand, graveyard or exile), Niko Aris (X Shard tokens; unblockable creatures return to hand after damage; burns a tapped creature per card drawn), Tevesh Szat Doom of Fools (Thrulls; sacrifice to draw, three for a commander; take every commander), Jeska Thrice Reborn (loyalty per commander cast; triple damage to opponents; X damage split up to three ways), Wrenn and Realmbreaker (lands tap for any color; a 3/3 land until your turn; mill three and take a permanent card; emblem plays lands and casts permanents from your graveyard).
- [x] Planeswalkers, Duet batch 14 (18 Dec 2026, `test/planeswalkers-duet-14.test.js`): Kaito Shizuki (phases out at the end step he entered; loots unless you attacked; unblockable Ninjas; emblem fetches a blue or black creature when a creature connects), Karn Liberated (target player exiles from hand; exile a permanent; restart the game with the cards exiled with Karn), Karn the Great Creator (opponents' artifacts can't activate; animate a noncreature artifact; an artifact from the sideboard or exile), Teferi Master of Time (instant speed; loot; phase out a creature; two extra turns), Ashiok Nightmare Muse (Nightmares that exile on attack or block; bounce then exile from hand; cast up to three of opponents' exiled cards free), Ashiok Nightmare Weaver (exile three; a creature of mana value X as a Nightmare; exile opponents' hands and graveyards), Chandra Ablaze (discard a red card for 4; wheel to three; cast red instants and sorceries from your graveyard free), Chandra Fire Artisan (burns for loyalty lost, even when it kills her; impulse one or seven).
- [x] Planeswalkers, Duet batch 15 (18 Dec 2026, `test/planeswalkers-duet-15.test.js`): Nicol Bolas the Ravager // the Arisen (opponents discard; flips for {4}{U}{B}{R}; draw two, 10 damage, take a creature or planeswalker from any graveyard, exile all but the bottom of a library), Mila Crafty Companion // Lukka Wayward Bonder (loyalty when your planeswalkers are attacked, a card when an opponent targets your permanent; loot that draws two for a creature, a creature back with haste until your next upkeep, emblem: entering creatures deal their power), Valki God of Lies // Tibalt Cosmic Impostor (exile a creature from each opponent's hand until Valki leaves, {X} copies one; Tibalt's exiled cards stay playable with any mana), Davriel Rogue Shadowmage (2 damage to an opponent at upkeep with one card or fewer; target player discards), Elspeth Sun's Nemesis (pump two, two Soldiers, five life, escape), Huatli the Sun's Heart (combat damage by toughness; life equal to the greatest toughness), Jace the Perfected Mind (−3/−0 until your next turn; mill three and draw one or three; mill 3X), Jaya Venerated Firemage (your other red sources deal 1 more; 2 damage).
- [x] Planeswalkers, Duet batch 16 (18 Dec 2026, `test/planeswalkers-duet-16.test.js`): Liliana Dreadhorde General (a card when your creature dies; Zombie; each player sacrifices two creatures; opponents keep one permanent of each type), Lukka Bound to Ruin ({R}{G} for creatures; a 3/3 Beast with toxic 1; the greatest power divided as damage), Nahiri Heir of the Ancients (Kor Warrior that can wear an Equipment; dig six for a Warrior or Equipment; twice your Equipment as damage), Nahiri Storm of Stone (first strike and equip {1} cheaper on your turn; X to a tapped creature), Nahiri the Unforgiving (a creature must attack until your next turn; loot; a hasty token copy of a cheap creature or Equipment card from your graveyard), Oko Thief of Crowns (Food; a 3/3 green Elk with no abilities; swap an artifact or creature for a creature with power 3 or less), Kaya Spirits' Justice (exiling your creatures makes a token a flying copy of one; surveil and exile from a graveyard; Spirits; exile one of yours and one of each opponent's), Kaya Intangible Slayer (drain three; draw two while opponents scry 1; exile and leave a 1/1 Spirit copy).
- [x] Planeswalkers, Duet batch 17 (18 Dec 2026, `test/planeswalkers-duet-17.test.js`): Ashiok Wicked Manipulator (life paid becomes cards exiled from your library; keeps one of the top two; Nightmares that grow if a card was exiled this turn; exiles by the mana value you own in exile), Kaito Dancing Shadow (a combat hit returns a creature and allows two loyalty abilities that turn; can't attack or block; draw; a draining Drone), Nissa of Shadowed Boughs (landfall loyalty; untaps a land that may become a 3/3; a creature from hand or graveyard with two counters), Nissa Revane (fetches Nissa's Chosen; life per Elf; every Elf), Nissa Ascended Animist (two fewer loyalty per {G/P} paid with life; an X/X Horror; destroys an artifact or enchantment; pump per Forest), Ob Nixilis the Adversary (casualty copy with loyalty X; drain unless discard; Devil; seven cards and 7 life), Oko the Ringleader (a hexproof copy of your creature at combat; crimes; Elk; copies of your other permanents), Quintorius Kand (casting from exile drains; Spirit; Discover 4; graveyard for {R} each).
- [x] Planeswalkers, Duet batch 18 (18 Dec 2026, `test/planeswalkers-duet-18.test.js`): Ral Storm Conduit (pings on casting or copying instants and sorceries; scry; copies the next one), Rowan Scholar of Sparks // Will Scholar of Frost (instants and sorceries cost {1} less; 1 or 3 damage by cards drawn; pay-{2} copy emblem; base 0/2; draw two; exile five for 4/4 Elementals), Saheeli Filigree Master (scry and tap an artifact to draw; hasty Thopters; artifact emblem with a cost cut), Teferi Temporal Pilgrim (draws add loyalty; a Spirit that grows on draws; −12 reset), Tezzeret Master of the Bridge (affinity for artifacts for creature and planeswalker spells; drain per artifact; artifact back; top ten for artifacts), Tyvar Jubilant Brawler (tap abilities as though with haste; untap; mill three and return a cheap creature), Vraska Swarm's Eminence (deathtouch hits grow; an Assassin that destroys walkers it damages), Ajani Resolute (life gain adds loyalty; Ajani's Pridemate; +2/+2 emblem).
- [x] Planeswalkers, Duet batch 19 (18 Dec 2026, `test/planeswalkers-duet-19.test.js`): Ajani Unrelenting (a Cadet whenever you activate a loyalty ability; +1/+0 and haste; discard and draw per creature; 4 to each creature but your tokens), Ajani Outland Chaperone (Kithkin; 4 to a tapped creature; cheap permanents from the top X by life), Ajani Valiant Protector (two counters; reveal to a creature; counters by life with trample), Ajani Wise Counselor (gain per creature; +2/+2; counters by life), Angrath Minotaur Pirate (1 to a player or walker and their creatures; a Pirate back; wipe and burn by power), Ashiok Sculptor of Fears (draw and everyone mills two; any graveyard's creature; steal all), Basri Devoted Paladin (counter and vigilance; attackers this turn get counters; +2/+2 and flying), Chandra Bold Pyromancer ({R}{R} and 2 to a player; 3 to a creature or walker; 10 to a player and all theirs).
- [x] Planeswalkers, Duet batch 20 (18 Dec 2026, `test/planeswalkers-duet-20.test.js`): Chandra Chill of Compliance (surveil 1 that keeps a noncreature spell; {U} for noncreature spells; −X taps and stuns; draw-on-cast emblem), Chandra Legacy of Fire (end-step burn and {R} per planeswalker; trade loyalty counters for cards to play this turn), Chandra Pyrogenius, Chandra Spark Hunter (combat animates a Vehicle; sacrifice-or-discard to draw; crew 1 Vehicle token; artifact-enters emblem), Commodore Guff (planeswalker-only mana Wizards; draw and burn per planeswalker; end-step loyalty), Dihada Binder of Wills, Domri City Smasher, Dovin Architect of Law (skips the opponent's next untap step: `skipUntapSteps` in turns.js).
- [x] Planeswalkers, Duet batch 21 (18 Dec 2026, `test/planeswalkers-duet-21.test.js`): Elspeth Storm Slayer (tokens you create are doubled: static `doubleTokens`), Elspeth Undaunted Hero (fetches Sunlit Hoplite from library or graveyard; −8 by devotion to white), Garruk Curse Breaker (draws when a power-4 creature enters; −4 pumps creatures attacking your opponents until your next turn), Garruk Veiled Butcher (opponents' creatures are exiled instead of dying; edict with a Beast; discard two or you draw), Gideon Martial Paragon, Gideon the Oathsworn (counters when you attack with two or more non-Gideon creatures), Jace Ingenious Mind-Mage, Liliana Death Mage.
- [x] Planeswalkers, Duet batch 22 (18 Dec 2026, `test/planeswalkers-duet-22.test.js`): Jared Carthalion (all-colour Kavu; counters by number of colours; returns a multicoloured card, all colours draws and makes two Treasures), Liliana the Necromancer (−7 puts up to two creature cards from any graveyards onto the battlefield), Mu Yanling, Mu Yanling Celestial Wind, Nicol Bolas the Deceiver (each opponent sacrifices a nonland permanent, discards, or loses 3), Nissa Genesis Mage, Nissa Nature's Artisan, Oko the Trickster.
- [x] Planeswalkers, Duet batch 23 (18 Dec 2026, `test/planeswalkers-duet-23.test.js`): Professor Dellian Fel (emblem drains when you gain life), Ral Caller of Storms, Ral Crackling Wit (loyalty on noncreature spells; emblem gives instants and sorceries storm), Rowan Fearless Sparkmage, Saheeli the Gifted (next spell has affinity for artifacts; hasty copies of each artifact), Sorin Vampire Lord (Vampires steal creatures this turn), Teferi Temporal Archmage (emblem: loyalty abilities on any turn at instant speed), Teferi Timebender.
- [x] Planeswalkers, Duet batch 24 (18 Dec 2026, `test/planeswalkers-duet-24.test.js`): Teferi Timeless Voyager (opponent's creatures phase out until after your next turn), Tezzeret Cruel Captain (loyalty from artifacts; emblem makes Robots), Tezzeret Master of Metal (steals artifacts and creatures), The Theorist Jace Beleren (draws on opponents' draw steps), Vivien Nature's Avenger, Vraska Regal Gorgon, Vronos Masked Inquisitor (walkers phase out at the end step; 9/9 Construct), Will Kenrith (partner with Rowan; 0/3 with no abilities until your next turn; discount and spell-copy emblems for a target player).
- [x] Planeswalkers, Duet batch 25 (19 Dec 2026, `test/planeswalkers-duet-25.test.js`): Wrenn and Six (emblem gives instants and sorceries in your graveyard retrace), Garruk the Slayer, Chandra Pride of Avishkar (emblem: one free spell each of your turns), Nissa Pride of Zendikar, Ugin Eye of the Storms (exiles colored permanents on cast; free colorless cards), Tezzeret Cruel Machinist (cards from hand face down as 5/5 artifact creatures), Minsc & Boo Timeless Heroes, Dakkon Shadow Slayer (enters with loyalty per land).
- [x] Planeswalkers, Duet batch 26 (19 Dec 2026, `test/planeswalkers-duet-26.test.js`): Arzakon (Black Lotus token; everyone reshuffles and draws seven), Deb Thomas, Greensleeves (Giant Badger; mills and keeps permanents), Worzel the Protector, Thomil the Destroyer (Lord of the Pit token), Sifa Grent (drains when a creature dies; plays opponents' top cards free), Dyfed the Guiding Hand (untaps X artifacts), Feroz Ulgrotha's Warden (Feroz's Ban taxes creature spells).
- [x] Planeswalkers, Duet batch 27 (19 Dec 2026, `test/planeswalkers-duet-27.test.js`): Saheeli Poet's Muse and Huatli Inventor's Inspiration (Note tokens feed each other), Inzerva Master of Insights (emblem reveals opponents' hands and pings their draws), Jace (the token), Elminster (scrying discounts the next instant or sorcery), Mr. Monopoly On the Go, Tasha Unholy Archmage (attackers get -1/-1 counters; steals creatures with ward {2}).
- [x] Planeswalkers, Duet batch 28 (19 Dec 2026, `test/planeswalkers-duet-28.test.js`): Chandra Flameshaper (hasty copies sacrificed at the end step; eight damage split), and three creatures that flip into planeswalkers, both faces: Ajani Nacatl Pariah / Nacatl Avenger (−4 keeps one of each type), Tamiyo Inquisitive Student / Seasoned Scholar (flips on the third draw in a turn), Ral Monsoon Mage / Leyline Prodigy (coin flip on each instant or sorcery; enters with loyalty per spell cast).
- [x] Planeswalkers, Duet batch 29 (19 Dec 2026, `test/planeswalkers-duet-29.test.js`): Nahiri the Lithomancer (Stoneforged Blade token), Ral Zarek Guest Lecturer (coin flips skip the opponent's turns), Ob Nixilis of the Black Oath (sacrifice emblem), Vraska Scheming Gorgon (a hit from a deathtouch creature makes the opponent lose).
- [x] The two Arlinns (16 Dec 2026): Arlinn Kord // Embraced by the Moon (emblem: haste and tap for damage equal to power), Arlinn the Pack's Hope // the Moon's Fury (daybound; creatures as though they had flash via an emblem's `flashFor`, extra +1/+1 counters until your next turn).
- [x] Up to eight players (16 Dec 2026): free-for-all and Commander seat 2–8 (lobby shows four seats and grows as they fill); five to seven opponents sit in two rows; eight seat colours. Settings › Display › Maximise the active player (off by default): an opponent's turn maximises their board, your turn goes back to the board you chose.
- [x] Seat slots (16 Dec 2026): the host adds seats ("Add a seat", up to the mode's maximum) or removes open ones (× on the seat) before the game starts; once set, the table seats only that many (the rest watch) and starts only when every seat is filled. Unset, the lobby shows the mode's default and anyone may sit, as before.
- [x] Deck templates A and B (16 Dec 2026; `test/templates-deck-a.test.js`, `test/templates-deck-b.test.js`): firebending, "enters tapped unless you control a basic land", umbra armor, Rancor's return to hand; then the cards keeping near-complete decks off 100%: a mass -N/-N on opponents' creatures (Massacre Wurm; "that player" after a death is its controller), lose life equal to cards in hand (Castle Locthwain), a counter removed as the whole cost (Walking Ballista), smaller creatures can't block (Champion of Lambholt), double only +1/+1 counters (Kalonian Hydra), mana auras adding two (Overgrowth). Anafenza, Atraxa, Sythis and Vito decks now 100%.
- [x] Middle-earth precons all at 100% (16 Dec 2026; `test/middle-earth-final.test.js`, scripts in `server/cards/scripts-me2.js`, effects in `server/game/effects-me2.js`): the last 31 cards. New rules: miracle (the first card drawn this turn stays castable for its miracle cost, at any time, that turn), dash (haste, back to hand at the next end step), aftermath (a split card's second half from the graveyard, then exiled), "choose the same mode more than once" (Mystic Confluence), kicked → any number of modes, prevent all damage to you (Selfless Squire), loses all abilities (Lignify), the monarch controls a creature (Fealty), Notion Thief, opponent-activation triggers (Harsh Mentor), "a player attacks you" triggers (Mirkwood Trapper), "can't attack you this combat unless they pay" (Champions of Minas Tirith), a guessing game asked of an opponent (Gollum), copy a spell (Gandalf). Simplifications: Genesis Wave puts in every card that fits; the Gilded Goose mana ability uses the stack; Mirkwood Trapper's +2/+0 goes on the attacker's biggest creature; Gríma's and Summons of Saruman's free spell is castable for the rest of the turn.
- [x] Commander decks to 100% (16 Dec 2026; `test/decks-commander.test.js`, scripts in `server/cards/scripts-decks.js`, effects in `server/game/effects-decks.js`): Saruman, Samut, the Wanderer, Edgar, Prossh, Krenko and Tatyova. New rules: morph (cast face down for {3} as a hidden 2/2, turn it face up for its morph cost without the stack), escape (cast from the graveyard exiling N other cards; "escapes with" counters), echo (pay in your next upkeep or sacrifice), devotion (a god isn't a creature below its devotion), mana spent to cast and half X on cast, lands with seven different names, and Shadowspear's loss of hexproof and indestructible. A two-faced card's faces now each have only their own keywords. Coverage 67.5% of 8432 slots, 1159 tests.
- [x] Keen Engineering to 100% (16 Dec 2026; `test/decks-keen.test.js`): Master Transmuter (return an artifact to hand as a cost), Duplicant (imprint copies the exiled creature's P/T and types), Myr Battlesphere, Misleading Signpost (redirect an attack), Graaz (attacks each combat, can't be blocked by Walls), Forsaken Monument (extra {C}), Padeem (doesn't untap unless monarch), Nevinyrral's Disk, All Is Dust and more. Drafter: a bare "Sacrifice this creature:" cost, tokens "tapped and attacking", battle cry, "creature or artifact spell" targets, "another target … card from your graveyard", "enters or is put into a graveyard", "your second card each turn" and affinity for any type.
- [x] Mardu Surge to 100% (16 Dec 2026; `test/decks-mardu.test.js`): mobilize, fabricate and mentor keywords; lieutenant; tempting offer (Tempt with Vengeance); tokens tapped and attacking each opponent (Adeline, Ainok Strike Leader); Divine Visitation's Angels; Redoubled Stormsinger copying tokens that entered this turn; Grenzo's modes on combat damage; Neriv's commander-attack exile; cast costs "discard a card or pay 3 life" (Bitter Triumph) and "sacrifice X creatures" (Eliminate the Competition); counts for creatures that died and tokens made this turn; token leave triggers (Zurgo, Twilight Drover). Tokens now record the turn they entered.
- [x] Temur Roar to 100% (17 Dec 2026; `test/decks-temur.test.js`): "whenever one or more Dragons you control deal combat damage to a player" (with the damage dealt), "choose one that hasn't been chosen this turn", harmonize (cast from the graveyard, tapping a creature to pay its power), Thundermane Dragon's cast-from-top with haste, Leyline Tyrant keeping red mana and paying any amount of {R}, damage divided among targets (Dragonlord Atarka, Skarrgan Hellkite), riot, exert, graveyard triggers (Spit Flame), Sieges, council's dilemma (Selvala's Stampede), Opportunistic Dragon's take-and-lock, Territorial Hellkite's random opponent, Hellkite Courser's commander, Reflections of Littjara copying spells, Gadrak's can't-attack-unless.
- [x] Lorehold Legacies to 100% (17 Dec 2026; `test/decks-lorehold.test.js`): copy tokens of graveyard cards as hasty artifacts sacrificed at end step (Feldon, Osgir), Gearhulks, reshape/smelt artifact recursion, "lesser mana value" graveyard targets (Scrap Trawler), cards exiled from your graveyard or library (Laelia), becomes-untapped and ability-activated triggers (Key to the City, Battlemage's Bracers), Hellkite Tyrant's steal and 20-artifact win, extra flash cost (Rout), Darksteel Mutation's type change, damage prevention to your attackers, activating as though it had haste, Reconstruct History, Wake the Past.
- [x] Animated Army to 100% (17 Dec 2026; `test/decks-army.test.js`): expend 4/6/8 triggers, offspring as a kicker-style cost, Class levels (Alchemist's Talent), Treasure mana that matters (two mana per Treasure, cascade and damage for Treasure-paid spells), cascade granted to enchantment spells from hand (Wildsear), creature damage doubling (Gratuitous Violence), hideaway twice and playing one free (Evercoat Ursine), one target of each type (Decimate), the city's blessing (Tendershoot Dryad), triggered abilities granted to other creatures (Grothama), noncreature permanents that become creatures on your turn (Bello), Ghalta/Goreclaw cost reductions, Sunbird's Invocation, Kodama of the East Tree, Outpost Siege's Khans-or-Dragons choice.
- [x] Templates round A (17 Dec 2026): Opal Palace (a colour of your commander's identity; spent on the commander, it enters with a +1/+1 counter per command-zone cast). Foretell: during your turn pay {2} and exile the card face down (a hand ability), cast it on a later turn for its foretell cost; "if this spell was foretold" / "cast from exile" parts; Cosmos Charger ({1} less, any turn); Sage of the Beyond (spells from anywhere but your hand cost {2} less). Ten more foretell cards need no script (Doomskar, Saw It Coming, Demon Bolt…). Tests: test/templates-a.test.js.
- [x] Granted abilities in quotes (17 Dec 2026): "Enchanted land has \"{T}: Add one mana of any color.\"", "All Slivers have \"…\"", "Sliver creatures you control have \"When this creature enters, …\"", "Equipped creature has \"{T}: …\"", with an optional "gets +N/+N and" and "As long as …". A mana ability (grantMana), an activated ability (grantActivated) or a trigger (grantTriggers), drafted from the quoted text (drafter.js grantedLine). About 20 deck cards (Slivers, Squirrel Nest, Abundant Growth, Verdant Embrace, Viridian Longbow…). Tests: test/templates-a.test.js.
- [x] Raid and Retrace (17 Dec 2026): "if you attacked this turn" (and "with N or more creatures") is a condition the drafter reads, so Raid triggers and spells run (21 cards in the card pool, none before). Retrace: cast it from your graveyard for its mana cost by discarding a land card (keywords.js, the table asks which land); 15 of the 18 retrace cards. Tests: test/templates-a.test.js.
- [x] Combat keywords (19 Dec 2026): Exalted, Bushido N, Flanking, Afflict N, Afterlife N and Toxic N run as keyword triggers (keywords.js; the N read from the card, triggers.js withKeywordN). New "becomes blocked" event (once per attacker, at its first blocker) and the drafter reads "Whenever ~ becomes blocked", "blocks or becomes blocked" and "a creature you control attacks alone". About 90 cards in the pool. Tests: test/templates-b.test.js.
- [x] Kicker lines (19 Dec 2026): "If this creature was kicked, it enters with N +1/+1 counters on it (and with first strike)" (entersWith ifKicked, kickedKeywords), "If this spell was kicked, …" as a condition, and "If this spell was kicked, instead …" / "… instead" (the unkicked part gets notKicked). Kicker cards in the pool: 48 to 90 fully automatic. Tests: test/templates-b.test.js.
- [x] Unearth (19 Dec 2026): a graveyard ability at sorcery speed; it returns with haste, is exiled at the next end step, and is exiled instead if it would leave the battlefield (zones.js). 32 of the 59 unearth cards. Tests: test/templates-b.test.js.
- [x] Madness (19 Dec 2026): a madness card moved from hand to graveyard is discarded into exile instead (zones.js); its owner may cast it from there for its madness cost at any time that turn, and it goes to the graveyard as the turn passes (turns.js). Slightly looser than "when you do" (the whole turn, not only as the trigger resolves). 33 of 62 madness cards. Tests: test/templates-b.test.js.
- [x] Suspend (19 Dec 2026): from your hand, at the card's own timing, pay its suspend cost and exile it with N time counters (a special action, triggers.js); a counter comes off in each of your upkeeps, and with the last gone it can be cast free that upkeep (as rebound), a creature with haste. 26 of 68 suspend cards. Tests: test/templates-b.test.js.
- [x] Ability-word conditions (19 Dec 2026): the drafter strips the ability word ("Threshold — ", "Delirium — ", "Hellbent — ", "Morbid — ", "Metalcraft — "…) and reads "there are seven or more cards in your graveyard", "four or more card types among cards in your graveyard", "you have no cards in hand" / "one or fewer", "a creature died this turn" and "N or more instant and/or sorcery cards in your graveyard" as conditions (statics, triggers, spells). About 90 more cards in the pool (Threshold 0 to 41, Delirium 0 to 28). Tests: test/templates-c.test.js.
- [x] Buyback (19 Dec 2026): paid like kicker (mana.js kickerOf, the table asks "Pay buyback?"); a spell cast with it returns to its owner's hand as it resolves (afterSpell). 19 of 41 buyback cards. Tests: test/templates-c.test.js.
- [x] Vanishing and Fading (19 Dec 2026): it enters with N time (fade) counters (zones.js); one comes off in each of your upkeeps, and it is sacrificed with the last (vanishing) or when none can come off (fading). 17 of 38 cards. Tests: test/templates-c.test.js.
- [ ] Next templates, by deck slots still missing: "Each player puts a vow counter on a creature they control and sacrifices the rest" (Promise of Loyalty); "As this enters, you may have it become a copy of any creature until end of turn, except it has haste" (Cursed Mirror).
- [x] Middle-earth, round A: Food and Fellowship (`test/middle-earth-a.test.js`; hand scripts in `server/cards/scripts-me.js`). "Whenever you create a token", "Whenever you sacrifice a Food", "When ~ leaves the battlefield" (its last power), revolt and "if a Food entered this turn"; "Sacrifice two Foods" costs; devour Food; affinity for Foods; "enters with twice X counters"; "you may pay {X} … draw X" (Well of Lost Dreams); "If you would gain life, you gain that much plus 1" (Bilbo); "gain 1 life for each destroyed / exiled this way" (Fumigate, Crypt Incursion); "power greater than target creature's power" (Fell the Mighty); "the player to your right gains control" (Hithlain Rope); mana that also gains life (Pristine Talisman); Gollum's "each opponent dealt combat damage by a creature named …"; evasion read from text ("power less than ~'s can't block it", "except by three or more", "can't block unless you control …"). Food and Fellowship fully run: 64.6% → 92.9%; the six Middle-earth decks 62.8% → 70.1%. Left by hand there: Lobelia, Gilded Goose's Food mana, Trading Post, Dusk // Dawn, Bilbo's 111-life search, Frodo (the Ring).
- [x] Middle-earth, round B: the Ring and Mordor (`test/middle-earth-b.test.js`). The Ring tempts you: choose a Ring-bearer (a resolve choice, or "The Ring tempts you" by hand); the Ring is shown as an emblem listing its abilities so far; level 1 legendary and "can't be blocked by greater power", 2 loot on attack, 3 blockers sacrificed at end of combat, 4 each opponent loses 3; "Whenever the Ring tempts you", "if ~ is your Ring-bearer and the Ring has tempted you two or more times". Also "When you cast this spell", "When you cycle this card", amass "When you do" (the Army's power), Living Death, reanimation with life loss or damage to each other creature, "a creature card from a graveyard" by choice, defending player's least-powerful sacrifice, "If the sacrificed creature was legendary", "If the discarded card was a creature card", +1 counter replacement (Mauhúr), "Whenever a creature attacks you". Hosts of Mordor 57% → 77%, LTR Mordor 75% → 93.3%; the six decks 62.8% → 76.5%. Left by hand: Fact or Fiction, Summons of Saruman, Lidless Gaze, Shelob, Hostage Taker, Notion Thief, Treasure Nabber, Knollspine Dragon, Gollum Scheming Guide, Scourge of the Throne, Goblin Dark-Dwellers, Gríma, Mordor Trebuchet, Basalt Monolith, Field of Ruin, Anger, Relic of Sauron, The Black Gate, Inferno Titan, Goblin Cratermaker, Rampaging War Mammoth, and parts of Lord of the Nazgûl, Bitter Downfall, The Balrog of Moria, Cavern-Hoard Dragon, Fires of Mount Doom.
- [x] Middle-earth, Hosts of Mordor second pass (`test/middle-earth-b2.test.js`): Goblin Cratermaker (a mode per ability), Rampaging War Mammoth ("destroy up to X target artifacts" on cycling), Field of Ruin ("Each player searches for a basic land"), Basalt Monolith, Scourge of the Throne (dethrone keyword, "attacking the player with the most life"), Knollspine Dragon (damage dealt to a player this turn), Anger (a graveyard card's static while you control a Mountain), Treasure Nabber ("Whenever an opponent taps an artifact for mana", control "until the end of your next turn"). Hosts of Mordor 77% → 85%.
- [x] Middle-earth, round C: Riders of Rohan and the Gondor deck (`test/middle-earth-c.test.js`). The monarch is sent to clients and shown as a chip on the plate; "target player becomes the monarch"; "if there is no monarch"; "the monarch's end step"; Forth Eorlingas!'s "this turn, combat damage makes you the monarch". "If another Human entered this turn", "enters with a +1/+1 counter for each other Human", a graveyard card that changes how Humans enter (Dearly Departed), "Until your next turn, those creatures can't block", "If an opponent has more life / creatures / cards", Addendum, historic, "a spell with {X} in its mana cost", "fourth from the top", "Activate only during your turn", shared creature types among attackers. Fixed: an "up to one target" trigger with no target chosen still does its other parts. Riders of Rohan 61% → 82%, LTR Gondor 83.3% → 90%; the six decks 83%. Left by hand there: exert, dash copies, Bilbo's Ring, Gilraen, Harsh Mentor, Selfless Squire, Prince Imrahil, You Cannot Pass!, East-Mark Cavalier, Weathered Wayfarer, Visions of Glory, Verge Rangers, Heirloom Blade, Palace Jailer, Peregrin Took, Marshal's Anthem, Door of Destinies, Gandalf White Rider, Fealty to the Realm, Champions of Minas Tirith, Denethor's ability, Crown of Gondor's equip discount.
- [x] Middle-earth, round D: Elven Council (`test/middle-earth-d.test.js`, `test/middle-earth-d2.test.js`). Voting (`effects.js` `vote`): starting with the caster each player votes in turn order, through the usual choice prompt; a secret vote is private and revealed in the log once all are in. Outcomes: the most votes with a tie rule (will of the council), an effect for each vote with the voter known (council's dilemma), for each player or permanent voted for with how many votes (stun counters, draws), and for each player with no votes. "Whenever players finish voting" (Erestor, Model of Unity) sees who agreed with you. Also: extra turns (`game.extraTurns`, taken before the next player), "you may …" mid-resolution, a spell that exiles itself as it resolves, "you may put a <kind> card from your hand onto the battlefield", "if another Elf entered this turn", the Ring-bearer as an effect target, "can't attack its owner", a graveyard shuffled into its library, "that card's power". Elven Council 60% → 78%. Left by hand there: Gandalf Westward Voyager, Arwen, Haldir's pump, Galadhrim Ambush's prevention, Windswift Slice, Mirkwood Trapper, Song of Eärendil III, Lothlórien Blade, Colossal Whale, Devastation Tide's miracle, Mystic Confluence, Asceticism, Elvish Archdruid, Genesis Wave, Inscription of Abundance, Realm Seekers, Seeds of Renewal's undaunted, Sylvan Offering, Celeborn, Mirror of Galadriel, Lignify, Paradise Druid.
- [x] Middle-earth, Rohan and Gondor second pass (`test/middle-earth-e.test.js`): activation conditions (`activeIf`: "Activate only if an opponent controls more lands than you"), "Whenever you draw your second card each turn", "a creature that blocked or was blocked by a legendary creature this turn", exile until an opponent becomes the monarch (Palace Jailer), a dies trigger that may tuck the card fifth from the top, Denethor's two-target sacrifice ability. Riders of Rohan 82% → 86%, LTR Gondor 90% → 93.3%. Fixed: "if another Human entered this turn" counted the card itself and never reset between turns (Éowyn); the turn now clears its "this turn" trackers.
- [x] Middle-earth, Mordor second pass (`test/middle-earth-f.test.js`): cards played from exile with "mana of any type can be spent" (`playableBy.anyMana`), "for as long as it remains exiled" (Hostage Taker), the top card of each player's library (Lidless Gaze), a token created tapped and attacking and sacrificed at end of combat (Mordor Trebuchet), a spell cast free from a graveyard and exiled after (Goblin Dark-Dwellers). Hosts of Mordor 85% → 88%, LTR Mordor 93.3% → 96.7%. Left by hand there: Shelob, Cavern-Hoard Dragon's discount, The Balrog's dies exile, Gríma, Lord of the Nazgûl, Summons of Saruman, Relic of Sauron, The Black Gate, Inferno Titan, Notion Thief, Bitter Downfall's discount, Fact or Fiction, Gollum Scheming Guide, Fires of Mount Doom.

Simplifications, for now: attack triggers resolve before blockers are declared (blocks wait for an empty stack); ward is paid by itself when the caster can pay it; Lava Spike targets players only.

*Table feel (UI polish, alongside M3)*

- [x] Feedback read from state changes (`public/table/feedback.js`, `test/table-feedback.test.js`), so it shows whatever caused the change (a scripted spell, a trigger, lifelink, a by-hand button): life gained or lost flashes the player's plate green or red with a floating +N or −N; damage marked on a creature outside combat shakes it with a floating −N; counters put on or taken off float off the card ("+1/+1 ×2", "−1 loyalty") and pulse its badges. Combat damage keeps its own animation, and my own life buttons keep their running total.
- [x] An opponent's spell is shown large beside the stack for a moment as it lands there, with who cast it (never takes clicks; the next one replaces it; off with animations off).
- [x] Target arrows from the stack: the top spell or ability (or the one hovered in the stack panel) draws a dashed arrow with a crosshair to each permanent, spell or player it targets, in its controller's colour.
- [x] Aiming arrow while choosing: when I pick targets (casting, activating, a trigger's targets, the Counter button) a solid arrow runs from the card doing the choosing to the pointer and snaps onto each glowing option under it; the source card glows gold. Trigger target choices now carry their `source` so the table knows where to draw from.
- [x] Dialogs: a choice about one card (kicker, X, modes, which half, which mana, enters-tapped, colour, creature type, command zone) shows that card large beside it; answers carry 1-9 key hints and the keys pick them (or toggle them in a several-pick list or card sheet); the first answer has focus, so Enter takes it, never "See the board".
- [x] Readable text on laptops (game-night report: tiny text on a MacBook): table text has its own unit, `--ut`, which shrinks to at most 92% of its 1080p size where the layout goes down to 72-80%, every font size has a px floor (`max(Npx, calc(var(--ut) * N))`, 11px for body text), and Settings > Display has a Text size slider (90-150%).
- [x] Zone moves with character (`public/table/anim.js`): cards travel in an arc that rises and tips toward where they're going; a permanent arriving on the battlefield lands with a small bounce and a ring of light; a token materialises out of a flash; a drawn card turns face up on its way to the hand; a card going to the graveyard greys and tips over, to exile flares white and burns away, to the library turns face down; the pile it lands on bumps. All plain fades with reduced motion.
- [x] Leaving the stack: a resolving spell sends out a ring in its controller's colour and then flies to where it goes (a permanent lands on the battlefield, not just pops in); a resolved ability swells and fades; a fizzled one gets a grey ring and "Fizzled"; a countered spell jolts, drains of colour and cracks under "Countered" before it falls into the graveyard. Read from the `resolve` and `countered` events, since the server moves those cards quietly.
- [x] Turn sweep: each new turn a band in the active player's colour sweeps across the middle of the table with "Your turn" (bold) or "Sam's turn" (quieter) and the turn number, in place of the small toast; never takes clicks; a toast again with animations off.
- [x] Combat damage numbers: each creature that takes combat damage has a red −N pop off it as the blow lands (from where it stood, if it died), as players already did.
- [x] A player going out while the game goes on (free-for-all, Commander): their plate shakes, a crack runs across it and it greys; a red band says "Cora is out", why (out of life, conceded …) and how many are left, and the next turn's band waits for it. Plate shakes move with `translate` now, so a duel plate keeps its centring (`test/table-feedback.test.js`).
- [x] The results screen arrives in beats: the table dims (and greys on a defeat), the crest drops in (light turns behind it on a win), the title lands, then each player's row slides in with their life counting up and their life line drawing itself; the winner's row glows.
- [x] Mana added to a pool flies there as its symbol, from the land (or other permanent) just tapped for it, and the pool's pip pops; mana from a ritual or the + button just pops the pip (`test/table-feedback.test.js`).
- [x] The response window's timer bar warms to red over its last second, and in the untap step a player's permanents straighten one after another instead of all at once.
- [x] Hovering an ability on the stack lights the permanent it came from, as well as drawing its target arrows.
- [x] On small battlefield cards (crowded Commander and free-for-all boards) the power/toughness box is drawn larger so it stays readable.

*Learning (game-night feedback, 14 Dec 2026)*

- [x] A rules wiki on `Ctrl+K` / `⌘K` (and a button in the lobby and on the table): search keywords, terms, card types, effects, modes, the app's own features and every card, in an overlay that doesn't stop the game (see Rules wiki and tutorials).
- [x] Tutorials in our own words: how to play Magic, using the table (by-hand buttons, giving keywords, counters and tokens), free-for-all and Commander and how they differ, and optional deep dives on combat, the stack, abilities, card types, keywords, mana and counters.
- [x] A guided practice game on the real table: the learner against a bot with fixed, fully scripted decks, going first, with a coach panel that gives one tip for each moment of the game (`test/practice.test.js` plays whole games and checks a tip is there at every step).
- [x] Links from a card's preview (and from a glossary panel) to the wiki pages for its types, effect and keywords.
- [x] Lessons: one-turn puzzles on a set-up board, one idea each (attack, haste, flying, burn, equipment, a trick after blocks), with a hint, Try again and Next lesson. The attacking player's spells wait until blockers are declared (rule 509.1), which the trick lesson depends on.
- [x] More lessons: menace, trample, an Aura (Pacifism), and blocking on the bot's turn (a defending lesson).
- [x] Lessons for first strike, deathtouch and the stack (countering the bot's Lightning Bolt).
- [x] The coach explains the keywords in a fight (flying, reach, vigilance, first and double strike, trample, deathtouch, lifelink, menace, defender, prowess) on its attack, block and cast tips, two at most. The lobby's Learn tile opens the Learn tab, which lists the lessons.
- [x] Rework after Mitchell tried it (15 Dec 2026): a guided Tutorial game and the short tutorials on the main screen, a glow on what to click, one small Rules button in previews instead of the wiki chips, no Learn tile or lesson lists in the wiki (`test/tutorial.test.js`).
- [ ] Try the Tutorial, the short tutorials and the wiki on screen: none of the rework has been seen in a browser yet (the tests drive the engine and the server only).

*Stats (16 Dec 2026)*

- [x] A play counter for each deck (`server/deck-plays-store.js`, `test/deck-plays.test.js`): one play per seat each time a game starts, bots apart, plus wins, plays per mode and the last play, so the most-played decks can be ranked (`GET /api/decks/most-played`).
- [x] Show the ranking: a Shelves / Most played switch in the deck library (one list, most played first, "Played N times" on each tile; the choice is remembered), and on the main screen's record "Your most played" (your finished games) beside "The table’s most played" (every game started). *(Not yet seen in a browser: no headless browser here.)*
- [x] Each deck's own page in the deck builder has an "At the table" stats section: games played, wins, win rate (of finished games; the counts also keep `finished`), the last game, plays by mode, and bots' games apart. *(Not yet seen in a browser.)*

## Risks and decisions

The biggest risk is the rules engine growing without end. Two rules contain it: anything hard goes to the sandbox, and cards are only scripted once someone has a deck that wants them.

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Rules creep | Layers, replacement effects and copy effects can eat months | Simplified layers; replacement effects are scripted only per card; unknowns go to the sandbox |
| Scripting backlog | A real decklist has 30+ unique cards to script | Script your three actual decks first; the oracle-text drafter handles simple cards |
| Response windows feel slow | A 4 s pause on every spell adds up | Pass ends a window early once everyone has clicked; the length is a lobby setting |
| Desync or cheating | Clients could be modified | Server-authoritative state, hidden info never sent, server-side timers |
| Scryfall changes | The bulk data format or image URLs could change | Everything is cached locally; the index builder is the only code that reads Scryfall's format |
| Custom cards break balance | One busted card ruins game night | Approval per version, power hints, sim reports, playtest games |

**Decisions (9 December 2026)**

- Commander is in the first version, alongside 1v1 and free-for-all.
- Response windows default to 4 seconds.
- Triggered abilities get a response window by default.
- The game is hosted on one PC with port-forwarding.
- Three baseline decks come first (red aggro, white-blue control, black-green midrange), then a bulk precon library.

**Decisions (11 December 2026)**

- M2 work starts before M1's game-night gate has passed. Annoyances from real games are found and fixed as they come up, alongside M2, rather than listed all at once first.
