# Table spec (Milestone 1: the sandbox table)

Working contract between the server engine and the client table, so they can be built in parallel.
DESIGN.md stays the source of truth for *what*; this file pins down *shapes*. If you need to change a
shape here, change this file in the same edit and say so in your report.

M1 is the **sandbox**: every game action is manual (players move cards themselves), but the server still
owns the state, hides hidden information, logs everything, and enforces only what's cheap and obvious
(you can only touch your own hand/library, turn order, one game per table).

## Server game state (server/game/engine.js)

```js
game = {
  code, phase: 'lobby' | 'mulligan' | 'playing' | 'ended',
  options, mode,                       // as now (MODES in engine.js)
  seed,                                // per game, for shuffles (util.js makeRng)
  players: [Player],                   // seat order (random at start); players[0] after start = first player
  objects: Map<uid, Obj>,              // every card/token in the game
  zones: {
    battlefield: [uid],                // shared, in play order
    stack: [uid],                      // shared, bottom -> top
    exile: [uid],                      // shared
    byPlayer: { [pid]: { library: [uid] /* top = index 0 */, hand: [uid], graveyard: [uid] /* top = last */, command: [uid] } },
  },
  turn: { number, active: pid, step },  // step: one of STEPS below
  firstPlayer: pid, winner: pid | null, results: {...} | null,
  eventSeq: number, events: [Event] (last 500),
  chat: [{ pid, text, at }],
}
STEPS = ['untap','upkeep','draw','main1','beginCombat','attackers','blockers','damage','endCombat','main2','end','cleanup']

Player = { id, name, account, bot, connected, token,
  deck /* deck id */, deckName, ready,
  life, poison, commanderDamage: { [commanderId]: n } /* stable id, see Obj */, counters: { [kind]: n } /* energy, experience… */,
  manaPool: { W, U, B, R, G, C }, landsPlayed, commanderCasts /* tax = 2 × casts */,
  mulligans, kept, toBottom /* cards still to put on the bottom after keeping */,
  lost, conceded, handSize /* derived for others */ }

Obj = { uid, card /* card ref: oracle id or set/card */, owner, controller, zone,
  tapped, faceDown, face /* 0|1 for double-faced */, counters: { [kind]: n },
  attachedTo: uid | null, damage, summoningSick, isCommander,
  commanderId /* 'cmd-<pid>-0': stable across zone changes, unlike uid; null if not a commander */,
  token: null | { name, pt: [p,t], colors: [...], types: 'Creature — Soldier', text },
  temp: { pt: [p,t] | null, keywords: [] } /* until end of turn, set by sandbox */,
  revealedTo: [pid] /* a persistent private "look at" */, revealUntil /* ms timestamp: `reveal` shows it to all until then */,
  attacking: pid | null /* manual combat marker */, note: string }
```

A card that changes zones gets a **new uid** (rules 400.7), except moves within the battlefield
(tap, attach, control change). Tokens that leave the battlefield cease to exist (sandbox: they go to
the zone briefly, then are removed when the state is next sent — simply delete them).

## What a client is sent: `stateFor(pid)`

```js
{
  code, phase, options, mode, host: pid /* may start / change settings */, you: pid | null, spectator,
  turn, firstPlayer, winner, results,
  players: [{ id, name, bot, account, connected, deck, deckName, ready, life, poison, commanderDamage, counters,
              manaPool, landsPlayed, commanderCasts, mulligans, kept, toBottom, lost, conceded,
              lossReason /* why they are out: 'concede' | 'left' | null */,
              lossHint /* a state-based loss they have hit but not acted on: see suggestLoss */,
              away /* disconnected for 60 s or more: others may `eliminate` them and move their turn on */,
              counts: { library, hand, graveyard, exile, command } }],
  objects: { [uid]: ClientObj },      // only objects the receiver may see
  zones: { battlefield, stack, exile, byPlayer: { [pid]: { hand: [uid] | null /* null: not yours */, graveyard, command, libraryTop: [uid] /* only cards revealed to you */ } } },
  cards: { [cardRef]: CompactCard },  // card data for every visible object (client caches; may omit refs sent before)
  log: [Event] (last 100 visible),
  chat: [...last 50],
  peek: { uids: [uid], from: 'library' | 'hand', of: pid, reason } | null,  // private: scry / look at top N / look at a hand
  suggestLoss: { pid, reason: 'life' | 'poison' | 'commanderDamage' | 'emptyLibrary', text } | null,
}
`suggestLoss`: a player still in the game who meets a state-based loss (0 or less life, 10+ poison, 21+
combat damage from one commander in Commander, or a draw from an empty library this turn). The sandbox
trusts the table, so nothing is forced: the server logs it prominently once (a `lossHint` event) and keeps
offering it in every state until it no longer holds or the player is out. It is the receiver's own loss
if they have one (the table can ask them "Concede?"), else the first other player's in seat order.

ClientObj = Obj minus `revealUntil`, plus `revealed: bool`; for a face-down object the receiver may not see
(neither owner nor controller), `card`, `token`, `commanderId` are null.
Opponents' hands and all libraries are never sent (counts only), except objects revealed to you.
```

## Messages

Client -> server: `{ type: 'action', action: { type, ... } }` (as now). Server -> client after every action:
`{ type: 'state', state, events }` where `events` are the new events the receiver may see (for animation).

### Sandbox actions (`action.type`)

| type | fields | who | effect |
| --- | --- | --- | --- |
| `keep` / `mulligan` | | each player, phase mulligan | London mulligan; Commander's first mulligan free |
| `bottom` | `uids` | after keeping | put those hand cards on the bottom, in order |
| `move` | `uid, to, index?, faceDown?, controller?` (`owner?` accepted as an alias) | anyone for cards in view; only the owner for hand/library cards | `to`: `hand`/`library`/`graveyard`/`exile`/`battlefield`/`stack`/`command`; `index` for library: `0` = top, `-1` = bottom; `controller` = who controls it on the battlefield/stack (default: its controller if it came from there, else its owner). Cards always go to their owner's hand/library/graveyard |
| `tap` | `uid, tapped?` | controller | toggle or set |
| `untapAll` | | active player | untap your permanents |
| `flip` | `uid` | owner or controller | face-down toggle |
| `transform` | `uid` | controller | switch face 0/1 |
| `attach` | `uid, to` (`null` to detach) | controller | |
| `control` | `uid, to` | any (logged) | change controller |
| `counter` | `uid` or `pid`, `kind, delta` | any (logged) | object or player counters (`+1/+1`, `loyalty`, `poison`, …) |
| `life` | `pid, delta` | any (logged) | |
| `cmdDamage` | `pid, from, delta` | any | commander damage taken by `pid` from commander `from`; it is damage, so `pid` also loses that much life (a negative delta undoes both; the counter stops at 0 and only the life actually taken comes back). One `cmdDamage` event, no separate `life` event |
| `token` | `name, pt, colors, types, text, count, card?` | any | create on your battlefield; `card` = a token's card ref from the index if known |
| `draw` | `n`, `pid?` | any (logged) | `pid` (a living player, default you) draws; identities go only to the drawer; log "Bo drew 2 cards (Ann's doing)." |
| `mill` | `n`, `pid?` | any (logged) | `pid`'s top N to their graveyard; log "Ann made Bo mill Shock, Island." |
| `shuffle` | `pid?` | any (logged) | shuffles `pid`'s library (fresh uids); ends every open look at that library |
| `peek` | `n` (top N of a library, 1–999: 999 = the whole library), `zone?: 'library'` + `of: pid` (top N of their library), or `of: pid` alone (their hand); `reason?`: `'scry' \| 'surveil' \| 'look' \| 'search'` (or free text) | self | sets your private `peek = {uids, from, of, reason}`; identities only to you (not even the library's owner). Log: "Ann scries 2." / "Ann surveils 1." / "looks at the top 3 cards of Bo's library" |
| `peekDone` | `top: [uid], bottom: [uid], graveyard: [uid], hand?: [uid], exile?: [uid]` | self | finish scry/surveil/look: reorder within `peek.of`'s library (first in `top` = top); graveyard/hand/exile are the card owner's; unlisted cards stay put. Closing a look at a hand (or a look that already ended) sends empty lists: accepted, nothing moves |
| `reveal` | `uid` | owner | everyone sees it for 3 s (`revealedTo` all) and it's logged |
| `mana` | `color, delta` | self | mana pool |
| `pt` | `uid, pt: [p,t] \| null, keywords?` | controller | temporary until end of turn |
| `attack` | `uid, target: pid \| null` | controller | manual combat marker |
| `note` | `uid, text` | controller | |
| `nextStep` | | active player | advance the step; untap step untaps automatically, draw step draws (skipping turn 1 for first player in 1v1), cleanup clears damage/temp; empties mana pools; past `cleanup` = next turn |
| `endTurn` | | active player | to the next living player's turn. A new turn untaps the active player's permanents and lands in `upkeep` (the untap step has no priority, so it never rests there) |
| `concede` | | self | as now; free-for-all continues; last one standing wins |
| `eliminate` | `pid` | any other player | remove a player who has been `away` (disconnected 60 s+): they leave the game as if they had conceded (`lossReason: 'left'`) |
| `chat` | `text` (≤ 200) | any | |
| `emote` | `kind: 'nice'\|'thinking'\|'oops'\|'gg'` | any | |
| `rematch` | | any, phase ended | back to lobby with same decks (everyone still connected stays ready; the host can't start while a seated player is away) |

The "who" column is what the server enforces. The sandbox trusts the table: anything in view (battlefield,
stack, exile, graveyards, command zones) may be handled by any player, and every action is logged with `by`.
Hand and library cards are their owner's alone. In phase `mulligan` only `keep`/`mulligan`/`bottom`/`concede`
(and `chat`/`emote`) are accepted; a player who is out may only chat.

Every action is all or nothing: a refused action (or a bug inside one) leaves the game exactly as it was,
and the sender gets `{ type: 'error', message }`. Fields are checked for type and range (numbers may be
numbers or digit strings; text is trimmed, stripped of `<>` and control characters, and capped), and a
game holds at most 2000 objects. A message over 64 KB closes the socket; more than 50 messages a second are
dropped with one "Slow down" error. A seat token rejoins a seat only from the account that sat there.
A `join` to a full lobby (4 seated) watches instead (`joined` carries `spectator: true, notice`); an account may
have at most 3 spectator sockets open; a kicked account can only watch that table; a socket whose `Origin`
isn't the server's own host is refused.
`transform` works only on cards in view.

Commander moves: moving your commander to graveyard/exile/hand/library may go to `command` instead
(client asks; server accepts `to: 'command'` for objects with `isCommander`). Casting from `command`
(a move to `stack`) increments `commanderCasts` on the player (tax display = 2 × casts); moving it straight to
the battlefield is not a cast and doesn't.

### Events

`{ seq, type, ...fields, by: pid, manual: true, text }` — `text` is a human log line. Types:
`zoneChange {uid, newUid, card, from, to, owner}`, `tap {uid, tapped}`, `life {pid, delta, life}`,
`counter {uid|pid, kind, delta}`, `token {uid}`, `draw {pid, n}` (card identities only to the drawer),
`shuffle {pid}`, `reveal {uid, card}`, `step {step, active}`, `turn {number, active}`, `mulligan {pid, n, free}`,
`keep {pid}`, `concede {pid}`, `gameOver {winner}`, `chat {pid, message}`, `emote {pid, kind}`. Also:
`info` (system lines), `bottom {pid, n}`, `untapAll`, `flip {uid, faceDown, card?}`, `transform {uid, face}`,
`attach {uid, to}`, `control {uid, to}`, `cmdDamage {pid, from: commanderId, delta, total, lifeDelta, life}`,
`commanderCast {pid, uid, casts}`, `token {uid, uids, card}`, `mill {pid, n, uids, cards}`, `peek {pid, of, from, n?}`,
`peekDone`, `mana`, `pt`, `attack {uid, target}`, `note`, `rematch`, `lossHint {pid, reason}` (a state-based
loss was reached: shown prominently; not forced), `eliminated {pid, reason: 'left'}`. Every event has `at` (ms). A `zoneChange`'s
`card`, `uid` and `newUid` are present only for receivers who could see the card on that side (a public
`newUid: null` means a token ceased to exist).

## Persistence

`data/games/<code>.json` written at the start, after every turn, on game over, whenever everyone has left
a game in progress, and on server shutdown: `{ schema: 1, savedAt, game }`
with the full server state (Maps as arrays). On server start, saved games in progress are loaded and
wait for their players to reconnect (seat tokens are part of the save; `/api/games` lists them meanwhile).
A `join` for a code not in memory also looks for a save. A finished game's save is deleted when it closes
(or when it is next looked at), and a finished game nobody has touched for 30 minutes is closed. Saves are
atomic (tmp file, fsync, rename); a save that can't be read or doesn't hold together is skipped with a
warning and kept as `<code>.json.corrupt`. A game in progress with nobody connected for 6 hours is dropped
from memory (its save stays and reloads on `join`).

## Client modules (public/)

| File | Owner (wave 1) | Job |
| --- | --- | --- |
| `app.js` | lobby | shell: login state, socket, screen switching, tavern, waiting room |
| `decks.js` | lobby | deck library, import, deckbuilder |
| `card-frame.js/.css` | frame | the card component (unchanged API: `renderCard(card, opts)`) |
| `preview.js`, `preview.css`, `glossary-data.js` | previews | right-click preview chain + glossary |
| `table/*.js`, `table.css`, `table-dev.html` | table | the game table |

Table API (what app.js calls):

```js
import { mountTable } from './table/table.js';
const table = mountTable(rootEl, { me, send: (action) => void, preview /* from preview.js */, onLeave /* optional: 'Back to lobby' / 'Leave table'; default dispatches a bubbling 'table:leave' event on rootEl */ });
table.update(state, events);   // on every 'state' message
table.destroy();
// needs public/table.css (and preview.css). The table is position:fixed full-screen. 'Settings' in its menu dispatches window 'mtg:open-settings';
// it re-reads localStorage['mtg.settings'] on window 'storage' / 'mtg:settings' events and on every update.
```

Preview API (what the table and deck screens call):

```js
import { openPreview, attachHoverPreview, closePreviews } from './preview.js';
openPreview(card, { anchor: element | {x,y}, face, actions }); // right-click: pinned, chainable
// actions: [{ label, key?, icon?, run: () => void, danger? }] — the sandbox tools for that object, shown as
// an action strip under the pinned preview (the table supplies them; deck screens pass none)
attachHoverPreview(element, () => card);              // 300 ms hover: quick, unpinned
```

## Interaction model (resolves "right-click = preview" vs "right-click = sandbox tools")

- **Left click** = the obvious action: tap/untap a permanent; play a card from hand (land → battlefield,
  other → stack); click a pile to open it.
- **Drag** = move between zones (hand → battlefield/stack/graveyard/exile/library top/bottom, etc.).
- **Right click** = pinned preview (preview.js) **with an action strip** of every sandbox tool that applies.
- **Hover** (300 ms, battlefield) = quick unpinned preview.
- Keyboard: `Space` next step / confirm, `E` end turn, `D` draw, `M` mill 1, `Y` scry 1, `H` shuffle, `U` untap all, `Esc` close, `T` tap hovered.
- Library tools: your library pile (Draw, Draw N, Mill N, Scry N, Surveil N, Look at top N, Search, Shuffle);
  an opponent's library pile (Make them draw N, Mill N, Look at top N, Shuffle their library); the same in
  player menus. Card-text shortcuts (`public/table/cardtext.js`): a card's oracle text offers one-click
  "Scry 2 (from Opt)", "Draw 1", "Mill 2", "Target player mills 2", "Shuffle", "Search library" (group `card`).

## Visual language

Premium, tasteful, MTGA-inspired but our own: dark warm table (deep walnut / slate felt, not pure black),
brass/gold accents used sparingly, Cinzel for display, EB Garamond for text, Inter-like sans
(system-ui) only for small UI numbers/labels. Shadows soft and layered; motion 150–250 ms, ease-out,
respects `prefers-reduced-motion`. Cards are the hero; chrome recedes.
Shared tokens live in `public/style.css` `:root` (colours, radii, shadows, fonts) — the lobby agent owns
that block; others may add tokens in their own CSS files prefixed with their module (`--tb-*`, `--pv-*`).

## Dev tools

- `node scripts/shot.mjs <url> <out.png> [--size 1600x900] [--player mitchell] [--wait ms] [--eval js]`
  screenshots a page of a running server, logged in (headless Chromium). Use your own server port.
- Start a private server: `PORT=31xx node server/index.js` (run in background). Data and config are shared.
