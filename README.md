# MTG Table

A browser-based Magic: The Gathering table, for friends or for anyone you let in, built from a copy of the Clank codebase.
An unofficial fan project: not made or endorsed by Wizards of the Coast, who own Magic and its cards.
The design is in [DESIGN.md](DESIGN.md); project conventions are in [CLAUDE.md](CLAUDE.md).

## Run it

```bash
npm install
cp config.example.json config.json   # optional: "hosts" lists the usernames that are host (else the first account made)
npm run scryfall                     # card data: ~25 MB download, builds data/scryfall/index.json
npm run baselines                    # built decks: decks/baseline/*.txt (the three baselines) and decks/library/*.txt
npm run precons                      # MTGJSON precons: ~260 MB download once, imports the newest 50 playable decks
npm run precons -- --picks decks/precon-picks.txt   # exactly the precons listed there
npm start                            # http://localhost:3000
```

The server refreshes Scryfall data weekly on its own (`"scryfall": { "autoRefresh": false }` turns that off),
and the host can force a refresh from the bottom of the Play screen.

To add one official precon without the bulk download, open **Decks** and its **Official** tab: it browses
every deck MTGJSON lists and imports the one you pick (fetching any cards the index lacks from Scryfall).

## Playing over the internet

Set up HTTPS before you share the address, or passwords travel as plain text: [docs/https.md](docs/https.md), about half an hour.
To run it on a rented server instead, for people you don't know: [docs/cloud.md](docs/cloud.md).

**Who sees what:** tables are private unless the host switches on **Public table**. A private one is reached by its code or link, or an
invitation to a friend; **Settings › Account › Friends see my private tables** lists yours for all your friends. Decks, custom sets, stats and
replays are shown to friends only. **Find a game** pairs you with whoever else is waiting,
with a turn clock on: out of time, the table plays on for you, and in the end you lose. At your own table it is a house rule, off unless the host sets it.

**Who may sign up:** anyone who reaches the server, or only people with an invite code: `"signup": "invite"` in `config.json`.

**Forgotten passwords:** a player with a recovery code (**Settings › Account**) sets a new one from the login page. Otherwise the host
resets it in **Settings › Moderation**, where reports and bans are too. If the host forgets theirs, run this on
the host's PC (the server can stay on). The last two give a temporary password.

```bash
npm run password -- <username>
```

## Backups

The server zips accounts, decks, profiles and saved games into `backups/` every night at 4 am (or when it next starts, if
the PC was off) and keeps the last 14. Card data and art are left out: they download again.

**`backups/` is on the same disk as the game, so it doesn't survive that disk failing.** Point it at another drive or a
synced folder in `config.json`: `"backupDir": "D:/mtg-backups"`.

```bash
npm run backup                       # one now
npm run backup -- list
npm run backup -- restore            # the newest; or name one. Stop the server first.
```

A restore keeps what was there before in a `before-restore-….zip` beside the backups.

## Player stats

**Stats** in the top bar shows a player's record: decks, cards, counterspells, rivals and achievements. It is kept in
`data/profiles/`, one file per player, and is part of the nightly backup. The cards and rivals count from 22 December 2026 on.

## Generating decks

**Generate** under **Decks** builds a legal deck from a format, colours, a play style and a theme. It scores cards by how often
people play them, which needs card data from 22 December 2026 on: the server fetches it by itself at the next start.
[docs/ai.md](docs/ai.md) adds an optional AI box, run by a small model on the host's PC.

## Collections

**My Collection** in the deck library imports the cards a player owns, from a CSV or a list. Each player has their own, in
`data/collections/`, and it is part of the nightly backup.

## Problem reports

**Report a problem** in the table menu saves the game, its last few turns and a note on the host, in `data/reports/`. Faults in
the engine and refused bot moves save one by themselves. They hold everyone's hidden cards, so they never leave the host by themselves.

```bash
npm run report                       # the list
npm run report -- show last          # what happened, step by step ("last", or a name from the list)
npm run report -- replay last        # play it again with today's code
npm run report -- test last my-bug   # make a test of it (test/report-my-bug.test.js)
```

## Cards players want automated

**Request automation** in a deck's three-dot menu puts its cards that play by hand on a list, `data/card-requests.json` on the host.
A card leaves it by itself once it runs by itself.

```bash
npm run card-requests                # the list, the most wanted first
npm run card-requests -- save        # write it to CARD-REQUESTS.md (no names, no decks): commit it, and those cards are done next
```

## Replays

Every finished game is kept in `data/replays/` (the last 200) and can be watched again, turn by turn and from any seat: **Watch**
beside a game on the stats page, or **Watch replay** on the results. They aren't in the nightly backup.

## Win rates

Two decks play each other 200 times, bot against bot, taking turns to go first. It prints how often each wins, how sure that
is, and how the games ended. 1v1 takes under a minute on four cores, Commander several. A result says how the bots do with a deck, not how you would.

```bash
npm run win-rate                                         # the decks to choose from
npm run win-rate -- "mono-red aggro" wu-control          # a name or id, or part of one, or a list under decks/
npm run win-rate -- krenko edgar --games 50 --seed 2     # also --mode 1v1|commander, --level easy|medium|hard, --json
npm run win-rate -- red-aggro wu-control --game 12       # just game 12 of those, with its log
```

`npm run coverage -- played` lists the cards you still play by hand, those in your most played decks first.

The same seed gives the same games until the cards, bots or rules change.

## Custom sets

Design your own cards in the **Workshop**. Each set is a folder, `data/sets/<set-id>/`, with a `set.json` (the
format is in DESIGN.md, "Custom set") and its pictures; to share one, copy the folder. Files changed by hand are read when the server
starts, which prints any card it had to leave out, and why. In the deckbuilder, `is:custom` finds them all.

A deck with custom cards needs everyone's approval: send it from **Reviews** (or **Send for review** in the deckbuilder). To play one before that,
the host turns off **Approved decks only** and everyone at the table ticks **Allow unapproved decks**.

Uploading art needs the `sharp` package: run `npm install` once after updating.

Card art on playmats is redrawn sharp on the host's graphics card when `realesrgan-ncnn-vulkan` is installed (Arch: `realesrgan-ncnn-vulkan-bin` from the AUR). Without it, mats show Scryfall's 626-pixel art.

## Layout

| Path | What |
| --- | --- |
| `server/index.js` | HTTP, login gate, APIs, WebSocket lobbies |
| `server/auth.js`, `server/accounts-store.js`, `server/config.js` | player accounts, per-tab login tokens, rate limits |
| `server/game/engine.js` | the game object (lobby only in M0; rules arrive in M1/M2) |
| `server/scryfall/` | Oracle Cards import, the card index and search, art/symbol/set-icon caches |
| `server/decks/` | deck JSON format, legality per mode, text import/export |
| `server/mtgjson/precons.js` | MTGJSON AllDeckFiles import |
| `server/mtgjson/catalog.js`, `server/official-api.js`, `public/official.js` | the official deck browser: MTGJSON's deck list, one-click import |
| `public/card-frame.js` | the card frame component; `public/cards-test.html` shows 20 cards at every size |
| `decks/baseline/` | the baseline decklists, as text |
| `data/` | everything the host stores (gitignored): card index, art, decks, profiles, secret key |

## Tests

```bash
npm test
```

Each test file has a fixed shuffle seed, so a result depends on the code alone. `SEED=random npm test` shuffles anew, as the
nightly check does; `SEED=123 node --test test/…` replays a failure (a failing file prints the command). Fixtures in `test/fixtures/` stand in for Scryfall
and MTGJSON, so tests never touch the network.

`npm run smoke` drives the app in a real browser (Playwright) and plays every tutorial to its win. For the tutorials alone:
`npm run smoke -- --only tutorials`, or by id, such as `--only haste,the-stack` (`tutorial` is the whole guided game).
