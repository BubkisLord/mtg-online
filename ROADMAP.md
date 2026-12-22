# Roadmap

What to work on next, in order. `DESIGN.md` says how things should work and keeps the history of finished work; this file only looks forward. Remove an item when it lands, and record it in `DESIGN.md`.

*Written 22 December 2026 from a review of `master` at `f9356f7`. Evidence: the code, the full test run (1,906 pass, 3 skipped), 90 bot games on the test-fixture cards, and a look at the main screens in Chromium.*

**Size:** S = one sitting, M = a few sittings, L = a milestone of its own.

## Where things stand

| Milestone | State |
| --- | --- |
| M0 Foundation | Done, except checking the baseline decks against cards you own |
| M1 Sandbox table | Done; game-night fixes continue |
| M2 Core rules | Done |
| M3 Scripting | Gate passed; card coverage keeps growing |
| M4 Custom cards | **Not started.** Card editor and Reviews are "Soon" tiles |
| M5 Bots and extras | Bots and saved games done; best of three and sim reports not started |

## Already under way

Listed so nobody starts them twice.

- Card automation, planeswalkers included.
- Keyword, effect and emblem display (haste and the rest).

## Now: make game night safe

### 1. Fix the bot's forced and forbidden attacks (S)

14 of the 90 bot games stopped on a move the engine refused, all from two cards:

- **Territorial Hellkite:** the bot doesn't attack the player it must, so it can't leave declare attackers. At a real table it is stuck until a person presses Next step.
- **Champions of Minas Tirith:** the bot attacks a player it didn't pay to attack.

`bot.js` reads neither `o.mustAttack` nor `turn.cantAttackThisCombat`.

*Done when:* both cards have a bot test, and the games in item 4 finish without a refused move.

### 2. Back up `data/` (S)

`DESIGN.md` promises a nightly zip with 14 copies kept. There is no backup code, so one bad disk loses every account, deck and record.

*Done when:* backups run nightly and at server start, old ones are pruned, and a restore has been tested. Leave out card data and art, which can be downloaded again.

### 3. Undo (M)

`DESIGN.md` describes `Z` to take back a misclick and **Request undo** for sandbox actions. Neither exists. The engine already snapshots the game before every action to roll back refused moves, which is a good base.

- `Z`: your own last action, until someone else acts or passes, and never after hidden information was revealed.
- Request undo: anyone asks, the player who acted accepts.

*Done when:* both work in 1v1 and Commander, and tests show an undo can't leak a drawn or revealed card.

### 4. Automatic checks on every push (M)

Several lanes merge into `master` many times a day, with no CI to catch a bad merge.

- Run `npm test` in GitHub Actions on every push and pull request.
- Add a small card fixture for the baseline decks. Two baseline tests skip when there is no card index, so CI would miss them.
- Add seeded 2- and 4-player bot games, Commander included. `scripts/precon-games.mjs` only seats two. This is what found item 1.
- Add a browser smoke test: log in, open each screen, start a game against a bot, fail on page errors.

*Done when:* a broken merge shows red without anyone running tests by hand.

### 5. Quick fixes (S each)

- [ ] Every bot is tagged **Away** at the table: `table.js` shows it for any player not connected, and bots never are.
- [ ] The right rail overflows at 1440×810, clipping Exile and End turn.
- [ ] `scripts/shot.mjs` and `scripts/dev-game.mjs` still read `cfg.players` and `cfg.password`, which went when accounts arrived, so both crash.
- [ ] Behind Caddy, the login limit counts all players as one address (`clientIp` reads the socket). Trust `X-Forwarded-For` from a local proxy only.
- [ ] The results screen can draw a life graph, but the server never records life by turn.
- [ ] "Approved decks only" is a lobby switch that does nothing. Hide it until M4.

## Next: finish the promised modes

### 6. Partner commanders (M)

Decks accept a partner and both cards reach the command zone, but the deck checker calls them sandbox-only. Commander tax is one count per player (`commanderCasts`), so partners share it when each should have its own.

*Done when:* tax is counted per commander, pairings are checked (Partner, Partner with, Friends forever, Background), and a partner deck plays a full game.

### 7. Best of three and sideboarding (M)

Planned for 1v1, not started. Decks already store sideboards.

*Done when:* a match keeps score, players can sideboard between games, and the loser chooses who goes first.

### 8. Replays and bug reports (M)

Saves are snapshots, not the action list `DESIGN.md` describes, so a bug seen on game night can't be replayed. Start with a **Report a problem** button that saves the current state, the last 50 actions and a note. Full replays can follow.

*Done when:* a report from a real game can be loaded locally and turned into a test.

## Then: M4, custom cards (L)

The biggest missing feature, and the reason for the Star Wars deck. Build it in slices that can each be played:

1. **Custom set files:** load `data/sets/`, so custom cards show up in search, decks and games, played by hand.
2. **Card editor:** a form with a live card preview and art upload.
3. **Automatic rules:** run the existing drafter on the card's text and show which lines run by themselves.
4. **Approval:** per deck version, with Reviews and the lobby switch working.
5. **Balance help:** power hints, version history and a 200-game sim report against the baselines.

*Gate:* a custom set, approved by all three of you, played on a game night.

## Later

- **Deck coverage report:** rank the cards still played by hand by how often your decks are really played (`deck-plays.json`), so automation follows game night.
- **Smarter bots:** combat tricks, flash and pumping blockers.
- **Split up the largest files:** `effects.js` (2,895 lines), `effects-pw-duet.js` (2,601) and `drafter.js` (2,044) are where parallel lanes are most likely to collide. Do it while no lane is running.
- **Smaller updates:** the server sends the full state after every action, up to about 130 KB per player in the bot games. Only worth changing if a remote friend sees lag.
- **Phone layout:** panels overlap at phone size. Mobile-first is out of scope for v1.
- **Foil or animated sleeves, and playmats.**

## Needs Mitchell

- [ ] Check the three baseline decks against the cards you own.
- [ ] Play the Tutorial and short tutorials through. The Tutorial's first screen, the wiki and the Most played view open without page errors, but nobody has played the lessons on screen.
- [ ] Decide how long an empty game is kept. It is deleted, save included, after 10 minutes with nobody connected, so a long dinner break or an outage ends the game. Suggested: 24 hours for a game in progress.
