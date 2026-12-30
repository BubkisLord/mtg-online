# Roadmap

What to work on next, in order. `DESIGN.md` says how things should work and keeps the history of finished work; this file only looks forward. Remove an item when it lands, and record it in `DESIGN.md`.

*Reviewed 22 December 2026 at `187ec80`: about 25 of the main promises in `DESIGN.md` searched for in the code, bot games with 2, 4 and 8 players, all 13 short tutorials opened in Chromium, and an 8-player Commander table looked at on screen.*

**Size:** S = one sitting, M = a few sittings, L = a milestone of its own.

## Where things stand

| Milestone | State |
| --- | --- |
| M0 Foundation | Done, except checking the baseline decks against cards you own |
| M1 Sandbox table | Done; game-night fixes continue |
| M2 Core rules | Done |
| M3 Scripting | Gate passed; card coverage keeps growing |
| M4 Custom cards | **Started.** Built: card editor, rules from menus, keywords that play, reviews, power hints and sim reports. Waiting for its gate: your first approved set on a game night |
| M5 Bots and extras | Bots, saved games and best of three done; sim reports done (with M4) |

## Already under way

Listed so nobody starts them twice.

- Card automation, planeswalkers included.

## Next: M4's gate

Everything planned for custom cards is built. What's left is yours: make a set, have it approved, and play it.

*Gate:* a custom set, approved by all three of you, played on a game night.

## Later

- **End turn skips the end step (S):** the End turn button goes straight to the next player (`endTurn` in `server/game/turns.js`), so "at the beginning of your end step" and "sacrifice it at the next end step" don't happen; stepping through with Next does run them (found 30 Dec 2026).
- **More of the most-played Commander cards (M):** 6 of the top 500 (30 Dec 2026) still need a script by hand: Mox Diamond, Animate Dead, Gemstone Caverns, Dawn's Truce, Arena of Glory and Redirect Lightning. Then 46 more of the top 1,000.
