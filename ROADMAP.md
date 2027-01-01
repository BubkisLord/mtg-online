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

## Next: an invite-only beta

Friends, public tables, Find a game and moderation are built. What's left is yours: rent a server and follow `docs/cloud.md`.

*Gate:* a week with ten or more people you didn't sit next to, and every report from it dealt with. Only then set `"signup": "open"`.

## Later

- **More of the most-played Commander cards (M):** every one of the 2,250 most-played runs by itself (1 Jan 2027; `DESIGN.md`, thirteenth batch). Of the 141 after those (ranks 2,256 to 2,655), batches A (ranks 2,256 to 2,373) and C (ranks 2,533 to 2,655) are done. Next, the cards players asked for (`CARD-REQUESTS.md` when there is one; `npm run card-requests -- save` on the host's PC writes it), then the cards ranked after those.
- **Every card of the built-in decks (done, 1 Jan 2027):** the 137 decks the repository builds play fully by themselves. Decks a player imports can still bring a card that is played by hand: `npm run coverage -- 500 all` on the host's PC lists them.

## Postponed

Not to be started until asked for.

- **Leaving Find a game early (S):** a short wait before the next search for someone who keeps leaving.
