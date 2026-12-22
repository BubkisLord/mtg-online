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
| M4 Custom cards | **Not started.** Card editor and Reviews are "Soon" tiles |
| M5 Bots and extras | Bots, saved games and best of three done; sim reports not started |

## Already under way

Listed so nobody starts them twice.

- Card automation, planeswalkers included.
- Keyword, effect and emblem display (haste and the rest).

## Next

### Fix first

1. **Switches that do nothing (S).** Three settings can be flipped but no code reads them: **Auto-pay mana** and **Auto-order triggers** (Settings), and **Sandbox for unscripted cards** (lobby house rules). Make each one work as `DESIGN.md` describes.
   *Done when* each has a test that fails with the switch ignored.
2. **Tables of 5 to 8 (M).** With 8 players at 1440 × 810, your commander-damage counters stack so tall that your plate covers the end of the phase ladder and the Full control and Auto-skip buttons. In the four-across row, opponents' names shrink to "B..." and their hand counts slide under the library pile. The engine is fine: an 8-player bot game finished, with 99% of moves under 50 ms.
   *Done when* the smoke test opens an 8-player table and checks that nothing overlaps.

### Before friends join over the internet

3. **Passwords (S).** Nobody can change one, and a forgotten one means editing `accounts.json`. Add "Change password", and a reset the host can do.
   *Done when* both work, and either one signs out that account's other tabs.
4. **HTTPS guide (S).** `DESIGN.md` recommends it, but the README has no steps, so passwords would cross the internet in plain text. Write the Caddy and dynamic-DNS setup.
   *Done when* someone can follow it from nothing to a padlock.

### Better game nights

5. **Choose to play or draw (S).** The coin flip's winner always goes first. In 1v1 they should choose, as the loser already does in a best of three.
6. **Lobby remembers your settings (S).** Mode and house rules start from the defaults every time. Start from the host's last choices.
7. **"Always yes" for a card's "you may" (S).** A tick box on the question, lasting for that game, so a repeated trigger stops asking.
8. **Results screen (M).** Add the most valuable cards (most damage, most cards drawn) and **Swap decks** beside Rematch.
9. **Richer player stats (S).** Most-played cards, and how often your counterspells resolved.

### Better deckbuilding

10. **Collection (M).** Import the cards you own from a CSV or text list, show owned counts, and filter search to them. This also settles the baseline-deck check under "Needs Mitchell".
11. **Generate a deck (L).** Pick colours, a play style and an optional theme; get a legal deck in the editor; lock cards and reroll. It can keep to your collection, so it comes after item 10.
    *Done when* 50 generated decks are all legal and each finishes a bot game.

### Watching and checking

12. **Replay viewer (M).** Problem reports already replay a game exactly from its last few turns. Keep the whole game and step through it on the table.
13. **Win-rate reports (M).** One command that plays two decks 200 times and prints the result. Useful for tuning decks now, and M4's balance help needs it.
14. **Play the tutorials automatically (S).** Tests win every short tutorial in the engine, but on screen they are only opened. Have the smoke test click through each one and the Tutorial.
15. **Bring `DESIGN.md` up to date (S).** It says saved games are a list of actions and that the server sends only changes; the game keeps snapshots and sends the full state. Mitchell decides wherever the design, not the code, should win.

## Then: M4, custom cards (L)

The biggest missing feature, and the reason for the Star Wars deck. Build it in slices that can each be played:

1. **Custom set files:** load `data/sets/`, so custom cards show up in search, decks and games, played by hand.
2. **Card editor:** a form with a live card preview and art upload. Uploads need the safety rules in `DESIGN.md` from the start (images only, 5 MB, re-encoded, SVG icons cleaned); none exist yet.
3. **Automatic rules:** run the existing drafter on the card's text and show which lines run by themselves.
4. **Approval:** per deck version, with Reviews working and the "Approved decks only" lobby switch back (hidden until then).
5. **Balance help:** power hints, version history and a 200-game sim report against the baselines (item 13).

*Gate:* a custom set, approved by all three of you, played on a game night.

## Later

- **Deck coverage report:** rank the cards still played by hand by how often your decks are really played (`deck-plays.json`), so automation follows game night.
- **Smarter bots:** combat tricks, flash and pumping blockers.
- **Split up the largest files:** `effects.js` (2,895 lines), `effects-pw-duet.js` (2,601) and `drafter.js` (2,044) are where parallel lanes are most likely to collide. Do it while no lane is running.
- **Smaller updates:** the server sends the full state after every action, up to about 130 KB per player in most bot games and 224 KB with 8 players. Only worth changing if a remote friend sees lag.
- **Phone layout:** panels overlap at phone size. Mobile-first is out of scope for v1.
- **Foil or animated sleeves, and playmats.**

## Needs Mitchell

- [ ] Check the three baseline decks against the cards you own.
- [ ] Play the Tutorial and short tutorials through, and say what confused you. They all open correctly; only a person can judge the teaching.
