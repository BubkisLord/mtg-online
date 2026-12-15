# MTG Online

A private, browser-based Magic: The Gathering table for three friends (personal use, they own the cards).
Built by copying the Clank codebase (github.com/BubkisLord/clank) and replacing its rules engine.

**The full design is in `DESIGN.md`. Read it before starting any milestone.** It is the source of truth;
if code and design disagree, ask before changing the design.

## Decisions already made (do not re-ask)

- Modes in v1: 1v1, free-for-all (3-4), and Commander (40 life, 100-card singleton, command zone, tax, 21 commander damage).
- Hybrid rules: scripted cards run automatically; unscripted cards fall back to a manual sandbox. Never block the game on an unknown card.
- Response windows: 4 s default (lobby setting 2-8 s). Same window for every non-caster whether or not they can respond;
  closes early only when everyone clicks Pass. Triggered abilities get a window by default.
- Counter button: auto-targets, auto-pays mana. Server owns all timers; `canRespond` is sent only to that player.
- UI follows MTGA's layout: hand fanned at the bottom, stack panel on the right, phase ladder on the left.
  Right-click previews a card; right-click a keyword inside a preview to chain glossary panels recursively.
- Cards rendered by our own frame component (real-card style), larger than Clank's; Scryfall art_crop + symbol SVGs.
- Custom cards/sets allowed; a deck with custom cards needs approval from every other player, per deck version.
- Hosting: one PC with port-forwarding. No server password: players make their own accounts (username + password),
  and each browser tab logs in separately, so one browser can sit several players.
- Baseline decks: mono-red aggro, white-blue control, black-green midrange (60 cards, fully scripted first).
  Then bulk-import precons from MTGJSON AllDeckFiles.
- Always merge finished work into `master` and push it (decided 15 Dec 2026).
- Bots are optional and come last (M5); they may play any deck, with a warning when it isn't fully scripted (decided 12 Dec 2026).

## Conventions (inherited from Clank)

- Node, ES modules, `ws` for WebSockets, no framework on the client.
- Server-authoritative: clients send intents (`act`), server validates; `stateFor(pid)` / `eventsFor(pid)` strip hidden info.
- Cards are plain data objects + effect lists run by `game/effects.js`; adding a card never touches the engine.
- Persistence is JSON files under `data/` with a `schema` version field.
- Tests: `node --test test/`, seeded shuffles (see Clank's `test/seed.js`). Every rule and every scripted card gets a test.
- Keep milestones playable: don't start the next milestone until the current gate passes. Exception (decided 11 Dec 2026): M2 runs alongside M1's game-night gate, which is iterative.

## Where to start

Milestone 0, using the "First tasks" checklist at the end of the Roadmap section in `DESIGN.md`.
Tick items off in `DESIGN.md` as they land.

## Ending Your Response

List the next few uncompleted options in the DESIGN.md roadmap asking whether you should work on that next. If there's something specific not included in the roadmap, ask that as well. Finally, if there is nothing in the roadmap then make suggestions for things that can be added to roadmap and worked on next.

If there are new changes and the requested feature has been complete, then automatically commit, push and merge changes to master. If it is incomplete, or may not have been to expected standard then do not merge until I fix or give go-ahead.
