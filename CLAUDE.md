# MTG Online

A browser-based Magic: The Gathering table. Built for three friends; since 31 Dec 2026 also for strangers (friends, public tables, matchmaking), invite-only first.
Built by copying the Clank codebase (github.com/BubkisLord/clank) and replacing its rules engine.

**The full design is in `DESIGN.md`. Read it before starting any milestone.** It is the source of truth;
if code and design disagree, ask before changing the design.

## Decisions already made (do not re-ask)

- Modes in v1: 1v1, free-for-all (3-4), and Commander (40 life, 100-card singleton, command zone, tax, 21 commander damage).
- Hybrid rules: scripted cards run automatically; unscripted cards fall back to a manual sandbox. Never block the game on an unknown card.
- Response windows: 4 s default (lobby setting 2-8 s). Same window for every non-caster whether or not they can respond;
  closes early only when everyone clicks Pass. Triggered abilities get a window by default.
- Counter button: auto-targets, auto-pays mana. Server owns all timers; `canRespond` is sent only to that player.
- UI follows MTGA's layout: hand fanned at the bottom, stack and turn buttons on the right, phases on the left. The look is the refined tavern in `DESIGN.md`, "Look and layout"; every new screen follows it.
  Right-click previews a card; click a keyword inside a preview and its explanation stacks up beside the card.
- Cards rendered by our own frame component (real-card style), larger than Clank's; Scryfall art_crop + symbol SVGs.
- Custom cards/sets allowed; a deck with custom cards needs approval from every friend of its owner, per deck version.
- Tables are private by default; a host can make one public, and an account setting shows private ones to all friends (off by default). Decks, sets, full stats and replays are for friends only.
- Hosting: one PC with port-forwarding, or a small cloud server (`docs/cloud.md`); never one player's browser. No server password: players make their own accounts (username + password),
  and each browser tab logs in separately, so one browser can sit several players.
- Baseline decks: mono-red aggro, white-blue control, black-green midrange (60 cards, fully scripted first).
  Then bulk-import precons from MTGJSON AllDeckFiles.
- Always merge finished work into `master` and push it (decided 15 Dec 2026), once its checks are green (decided 22 Dec 2026; see Merging).
- Bots are optional and come last (M5); they may play any deck, with a warning when it isn't fully scripted (decided 12 Dec 2026).

## Conventions (inherited from Clank)

- Node, ES modules, `ws` for WebSockets, no framework on the client.
- Server-authoritative: clients send intents (`act`), server validates; `stateFor(pid)` / `eventsFor(pid)` strip hidden info.
- Cards are plain data objects + effect lists run by `game/effects.js`; adding a card never touches the engine.
- Persistence is JSON files under `data/` with a `schema` version field.
- Tests: `node --test test/`, seeded shuffles (see Clank's `test/seed.js`). Every rule and every scripted card gets a test.
- Keep milestones playable: don't start the next milestone until the current gate passes. Exception (decided 11 Dec 2026): M2 runs alongside M1's game-night gate, which is iterative.

## Where to start

`ROADMAP.md` lists what to work on next, in order. Take the first item nobody has started, unless told otherwise.
When an item lands, remove it from `ROADMAP.md` and record it, ticked, in `DESIGN.md`.

## Merging

GitHub can't block a failing merge on this repo's plan, so this rule is what protects `master`. Never push work straight to it.

1. Work on a branch. While working, run only the tests for what you change: `npm test -- test/<file>.test.js`.
2. When it's finished, merge the latest `origin/master` into the branch and push the branch. GitHub runs every test, and the app in a real browser (`npm run smoke`; `.github/workflows/tests.yml`, about 4 minutes). To read the result:
   `gh api repos/BubkisLord/mtg-online/commits/$(git rev-parse HEAD)/check-runs --jq '.check_runs[]|[.name,.status,.conclusion]'`
3. Merge into `master` only when both **Tests** checks (`test` and `browser`) on your latest commit are green. If `master` moved on meanwhile, repeat step 2.
4. If you can't read the check's result from where you are, run the whole of `npm test` (and `npm run smoke` for anything on screen) on the branch after step 2 and merge only if it passes.
5. Red check: fix it on the branch. Never merge past it, and never skip or weaken a test to get it green.

Changes to only `.md` files or `docs/` don't run the checks and can be merged at once.

Every night `.github/workflows/nightly.yml` plays 60 bot games with random decks (`npm run bot-games`), and runs every test with
new shuffles (`SEED=random npm test`; by day each file's seed is fixed). If it fails, its log gives the command that replays
the game or the test; fixing that comes before new work.

## Bug reports

A report from the table (`data/reports/`, on the host's PC) replays exactly: `npm run report -- show|replay|test <file>` (README). Start from
one when there is one: make it a test, see it fail, then fix it.

## Ending Your Response

List the next few items in `ROADMAP.md`, asking whether you should work on that next. If there's something specific not included in the roadmap, ask that as well. Finally, if there is nothing in the roadmap then make suggestions for things that can be added to roadmap and worked on next.

If there are new changes and the requested feature has been complete, then automatically commit, push and merge changes to master (as in Merging). If it is incomplete, or may not have been to expected standard then do not merge until I fix or give go-ahead.
