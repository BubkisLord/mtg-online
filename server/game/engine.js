// The Game: the lobby (seats, modes, house rules), the start of a game (seats, coin flip, libraries,
// opening hands) and the dispatch of every action. M1 is the sandbox table: zones and turns are
// tracked by the server, card effects are carried out by hand (sandbox.js). Rules arrive in M2
// behind the same act / stateFor shape.
import crypto from 'node:crypto';
import { shuffle, mulberry, randomSeed, isSeeded, countRandom, draw } from './util.js';
import { cloneState } from './clone.js';
import { GameError } from './errors.js';
import { emptyPlayerZones, newObject, zoneList, ZONES, SHARED_ZONES, PLAYER_ZONES, STEPS } from './zones.js';
import { dealOpeningHands, mulligan, keep, bottom, maybeBeginPlay } from './mulligan.js';
import { SANDBOX, SOCIAL } from './sandbox.js';
import { playerLeaves, setStops, defaultStops, carryOn, noteByHand } from './turns.js';
import { STACK, syncStack, tickStack, resolveTop, midResolution } from './stack.js';
import { choose, activate } from './triggers.js';
import { byHandProblem } from './by-hand.js';
import { cascadeChose } from './cascade.js';
import { UNDO, beforeAction, noteAction, settleUndo, isByHand } from './undo.js';
import { actsAs } from './effects-widen10.js';
import { syncClock, tickClock, overdue, noteClock, CLOCK_MAX } from './clock.js';
import { matchLive, beginMatch, matchFirst, sideboard, chooseFirst, endMatch } from './match.js';

// Plays after which the turn goes on by itself when there is nothing left to do (turns.js carryOn).
const CARRIES_ON = new Set(['cast', 'activate', 'pass', 'choose', 'peekDone', 'move', 'declareAttackers', 'combatDamage', 'concede', 'eliminate']);

// Actions that wait while anyone has a choice open (the sandbox's by-hand tools don't).
const WAIT_FOR_CHOICE = new Set(['cast', 'activate', 'pass', 'hold', 'nextStep', 'endTurn', 'attack', 'declareAttackers', 'block', 'declareBlockers', 'combatDamage', 'discardToHand']);
import { cantLose } from './statics.js';
import { stateFor, eventsFor, compactCard, lossReasons, LOSS_TEXT } from './view.js';

export { GameError };
export { STEPS } from './zones.js';

// A mode is a small settings object: 1v1 and free-for-all share the engine, Commander adds its rules on top.
export const MODES = {
  '1v1': { id: '1v1', name: '1v1', minPlayers: 2, maxPlayers: 2, life: 20, deckMin: 60, deckExact: null, maxCopies: 4, firstPlayerDraws: false, commander: false },
  ffa: { id: 'ffa', name: 'Free-for-all', minPlayers: 3, maxPlayers: 8, life: 20, deckMin: 60, deckExact: null, maxCopies: 4, firstPlayerDraws: true, commander: false },
  commander: { id: 'commander', name: 'Commander', minPlayers: 2, maxPlayers: 8, life: 40, deckMin: 100, deckExact: 100, maxCopies: 1, firstPlayerDraws: true, commander: true, commanderDamage: 21, freeMulligan: true },
};

const DEFAULT_OPTIONS = {
  mode: '1v1',
  responseWindow: 4,       // seconds, 2-8
  turnClock: 0,            // seconds a player has for their own turn (clock.js); 0: no clock
  triggerWindows: 'always', // 'always' (uniform, leaks nothing) or 'canRespond' (faster, leaks a little)
  sandbox: true,           // false: only decks the engine runs in full (index.js deckCheck), and nothing by hand (by-hand.js)
  visibility: 'private',   // 'public': on everyone's list of open tables. 'private': by code, invitation, or the host's friends (tables.js)
  approvedOnly: true,      // only approved decks, unless everyone ticks "allow unapproved"
  bestOf: 1,               // 3: a best-of-three match with sideboarding (match.js), 1v1 only
  seats: null,             // seats at the table (slots), set by the host; null: the mode's default
};

export const SAVE_SCHEMA = 1;
const MAX_EVENTS = 500;
const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) || 'Player';
const MANA = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });

// Fields a player gets for a game, reset at every start (and rematch).
const freshPlayerState = (life) => ({
  life, poison: 0, commanderDamage: {}, counters: {}, manaPool: MANA(), landsPlayed: 0, extraLandsThisTurn: 0, commanderCasts: 0, commanderTax: null,
  mulligans: 0, kept: false, toBottom: 0, lost: false, emblems: [] /* { from, text, static } */, conceded: false, drewFromEmpty: false, peek: null,
  lossReason: null /* why they are out: 'concede' | 'left' | 'time' */, lossHint: null /* the loss last announced (view.js lossReasons) */,
  alwaysYes: [] /* the "you may" questions answered yes from now on (stack.js answerAlways) */, skipTurns: 0, skipUntapSteps: 0, passUntil: null, clock: null,
  dungeon: null, dungeonsDone: [] /* dungeons.js */,
});
// What cards add to a game or a player as it is played (the monarch, a player's speed, "this turn" marks…) goes with
// that game: `before`, noted as it starts, names what was there already, and everything since is dropped.
const KEPT = ['match', 'practice', 'tryout', 'tutorial', 'lesson', 'playtest', 'hostId', 'before'];
export function forgetPlayers(game) {
  for (const p of game.players) {
    const had = game.before?.players[p.id];
    if (had) for (const k of Object.keys(p)) if (!had.includes(k)) delete p[k];
  }
}
function forgetGame(game) {
  if (!game.before) return;
  forgetPlayers(game);
  const had = game.before.game;
  for (const k of Object.keys(game.changeable())) if (!had.includes(k) && !KEPT.includes(k)) delete game[k];
}

// Everywhere but on the battlefield or the stack a two-faced card is only its front face (rule 712.8): "Artifact // Land"
// is an artifact card. In a game its type line is the front's; a permanent's own is layers.js typeLineOf or characteristics.
const FRONTS = new WeakMap();
export function frontTyped(card) {
  if (!card || !['transform', 'modal_dfc', 'flip'].includes(card.layout) || !card.faces?.[0]?.type || card.type === card.faces[0].type) return card;
  let front = FRONTS.get(card);
  if (!front) FRONTS.set(card, front = { ...card, type: card.faces[0].type });
  return front;
}

export class Game {
  // db: the CardDB (names for the log and card data for clients). Not saved; given again on load.
  constructor(code, { db = null } = {}) {
    this.code = code;
    this.phase = 'lobby'; // lobby -> mulligan -> playing -> ended
    this.players = [];
    this.options = { ...DEFAULT_OPTIONS };
    this.hostId = null;
    this.playtest = false; // everyone agreed to play with a deck that isn't approved (approvals.js); marked in the stats
    this.matched = false; // made by "Find a game" (matchmaking.js): the players needn't know each other
    this.practice = false; // a practice game against a bot, with the coach's tips (index.js 'practice')
    this.tryout = false; // a custom card's test game (the card editor's Try it): gone once its player leaves
    this.lesson = null; // a lesson game's id (public/lesson-data.js): a set-up board, see server/practice.js
    this.tutorial = false; // the guided Tutorial game (public/guide-data.js, server/practice.js setupTutorial)
    this.undo = null; // the last action, to take back (undo.js); never saved
    this.undoAsk = null;
    this.match = null; // a best-of-three match in progress (match.js)
    this.db = db;
    this.resetTable();
    this.events = [];
    this.eventSeq = 0;
    this.chat = [];
    this.actor = null; // the player whose action is running: the `by` of its events
  }

  resetTable() {
    this.undo = null; this.undoAsk = null;
    this.objects = new Map();
    this.zones = { battlefield: [], stack: [], exile: [], byPlayer: {} };
    this.turn = null;
    this.combat = null;
    this.priority = null; // the response window on the top of the stack (stack.js)
    this.clock = null; // the turn clock: who is waited for (clock.js)
    this.firstPlayer = null;
    this.choosing = null; // the coin flip's winner, until they choose to play or draw
    this.flipWinner = null; // …and who that was (match.js: they choose again after a drawn first game)
    this.tally = {}; // what each player's cards did (tally.js)
    this.startedAt = null;
    this.winner = null;
    this.results = null;
    this.lifeLog = {}; // { pid: [life as each turn began] } (turns.js)
    this.seed = null;
    this.rngState = 0;
    this.uidCounter = 0;
    this.cardNames = {}; // card ref -> name from the deck file, for refs missing from the index (custom cards)
    this.statsRecorded = false;
    this.choices = []; // open choices (triggers.js): { id, pid, kind, prompt, options, min, max, resume }
    this.choiceSeq = 0;
    this.trig = []; // what happened since triggers were last checked (triggers.js)
    this.pendingTriggers = []; // triggers waiting to go on the stack behind a choice
  }

  static staticData() { return { modes: MODES, options: DEFAULT_OPTIONS }; }

  get mode() { return MODES[this.options.mode]; }

  // ---------- small helpers used by the other game modules ----------
  // Shuffles use the OS's secure random source in real games (a 32-bit seeded generator could be
  // brute-forced from a known opening hand), and the replayable seeded one under seedRandom (tests).
  random() {
    countRandom();
    if (this.secureRng) return draw(() => crypto.randomInt(2 ** 48 - 1) / (2 ** 48 - 1));
    const [v, s] = mulberry(this.rngState); this.rngState = s; return v;
  }
  shuffle(arr) { return shuffle(arr, () => this.random()); }
  // Unguessable and never reused within a game (the counter survives save and load). The random part
  // never comes from the shuffle's generator, so uids say nothing about library order.
  newUid() { this.uidCounter += 1; return `o${this.uidCounter.toString(36)}${draw(() => crypto.randomBytes(3).readUIntBE(0, 3)).toString(36).padStart(5, '0')}`; }
  card(ref) { return (ref && frontTyped(this.db?.get(ref))) || null; }
  // Compact card data is the same every time: cached per card DB (a Scryfall refresh swaps the DB).
  compactCardByRef(ref) {
    if (this._cardCache?.db !== this.db) this._cardCache = { db: this.db, map: new Map() };
    let c = this._cardCache.map.get(ref);
    if (!c) this._cardCache.map.set(ref, c = compactCard(this.db?.get(ref)) || { id: ref, name: this.cardNames[ref] || 'Unknown card', unknown: true });
    return c;
  }
  cardNameByRef(ref) { return this.card(ref)?.name || this.cardNames[ref] || 'a card'; }
  cardName(o) { const cp = o.temp?.copied || [...(o.untilTurn || [])].reverse().find((e) => e.copied)?.copied || o.copied; if (cp) return `${cp.name || (cp.token ? cp.token.name : this.cardNameByRef(cp.card))} (${o.token ? `${o.token.name} token` : this.cardNameByRef(o.card)})`; if (o.token) return `${o.token.name} token`; const c = o.zone === 'battlefield' && this.card(o.card); if (['transform', 'modal_dfc'].includes(c?.layout) && c.faces?.[o.face || 0]?.name) return c.faces[o.face || 0].name; return this.cardNameByRef(o.card); } // a transforming card on the battlefield: the face that's up
  commanderRef(cid) { for (const o of this.objects.values()) if (o.commanderId === cid) return o.card; return null; }
  playerName(pid) { return this.playerById(pid)?.name || 'Someone'; }
  playerById(id) { return this.players.find((p) => p.id === id) || null; }

  // Every change is an event with a human `text`. `priv` parts ({ to: [pid], fields }) override the
  // public fields for those receivers only (card names in a draw, the uid of a card in hand…).
  emit(type, fields = {}, { by = this.actor, priv = null, manual = !!this.actor } = {}) {
    const ev = { seq: ++this.eventSeq, at: Date.now(), type, by, manual, ...fields };
    if (priv?.length) ev._priv = priv;
    this.events.push(ev);
    if (type === 'transform' && fields.uid) (this.trig ||= []).push({ type: 'transformed', uid: fields.uid, face: fields.face }); // "When this creature transforms into ~"
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    return ev;
  }
  log(text) { this.emit('info', { text }, { by: null, manual: false }); }

  // ---------- lobby ----------
  addPlayer(name, { bot = false, account = null } = {}) {
    if (this.phase !== 'lobby' || matchLive(this)) throw new GameError('The game has already started');
    if (this.players.length >= 8) throw new GameError('The table is full (eight players)');
    const p = {
      id: `p${crypto.randomBytes(4).toString('hex')}`,
      token: crypto.randomBytes(12).toString('hex'),
      name: cleanName(name), bot, account, connected: !bot, disconnectedAt: 0,
      deck: null, deckName: null, ready: false, stops: defaultStops(),
      ...freshPlayerState(this.mode.life),
    };
    this.players.push(p);
    this.hostId ||= p.id;
    this.log(`${p.name} sat down.`);
    return p;
  }

  removePlayer(pid, reason = 'left') {
    const i = this.players.findIndex((p) => p.id === pid);
    if (i < 0) return;
    const [p] = this.players.splice(i, 1);
    this.match = null; // a match is between these two
    if (this.hostId === pid) this.hostId = this.players[0]?.id || null;
    this.log(`${p.name} ${reason}.`);
  }

  // Seats (slots) at the table before it starts: the host adds or removes them (2-8 within the mode).
  // options.seats null: not set, so the mode's default (2 for 1v1, 4 otherwise) or however many sit.
  seatCount() {
    const m = this.mode;
    const want = this.options.seats ?? (m.maxPlayers === 2 ? 2 : 4);
    return Math.min(m.maxPlayers, Math.max(m.minPlayers, want, this.players.length));
  }

  // How many may sit down: the seats the host set, else anyone up to eight (the mode is checked at start)
  seatLimit() { return this.options.seats ?? 8; }

  setOption(key, value) {
    if (this.phase !== 'lobby') throw new GameError('Options are fixed once the game starts');
    if (matchLive(this)) throw new GameError('Options are fixed until the match is over');
    switch (key) {
      case 'mode':
        if (!MODES[value]) throw new GameError('No such mode');
        this.options.mode = value;
        if (MODES[value].maxPlayers !== 2) this.options.bestOf = 1;
        if (this.options.seats != null) this.options.seats = Math.min(MODES[value].maxPlayers, Math.max(MODES[value].minPlayers, this.options.seats, this.players.length));
        for (const p of this.players) p.ready = false; // a deck legal before may not be now
        break;
      case 'bestOf':
        if (![1, 3].includes(value)) throw new GameError('A match is one game or best of three');
        if (value === 3 && this.mode.maxPlayers !== 2) throw new GameError('Best of three is for 1v1');
        this.options.bestOf = value;
        break;
      case 'responseWindow': {
        const n = Math.round(Number(value));
        if (!(n >= 2 && n <= 8)) throw new GameError('The response window is 2 to 8 seconds');
        this.options.responseWindow = n;
        break;
      }
      case 'turnClock': {
        const n = Math.round(Number(value));
        if (!(n === 0 || (n >= 60 && n <= CLOCK_MAX))) throw new GameError('The turn clock is off, or one to five minutes');
        this.options.turnClock = n;
        break;
      }
      case 'seats': {
        const n = Math.round(Number(value)), m = this.mode;
        if (!(n >= m.minPlayers && n <= m.maxPlayers)) throw new GameError(`${m.name} seats ${m.minPlayers === m.maxPlayers ? m.minPlayers : `${m.minPlayers} to ${m.maxPlayers}`} players`);
        if (n < this.players.length) throw new GameError('Someone is sitting in that seat: remove a player first');
        this.options.seats = n;
        break;
      }
      case 'triggerWindows':
        if (!['always', 'canRespond'].includes(value)) throw new GameError('Bad trigger window setting');
        this.options.triggerWindows = value;
        break;
      case 'sandbox':
        this.options.sandbox = !!value;
        for (const p of this.players) p.ready = false; // a deck allowed before may not be now
        break;
      case 'visibility':
        if (!['public', 'private'].includes(value)) throw new GameError('A table is public or private');
        this.options.visibility = value;
        break;
      case 'approvedOnly':
        this.options[key] = !!value;
        for (const p of this.players) p.allowUnapproved = false;
        break;
      default: throw new GameError('Unknown option');
    }
  }

  // The deck a player brings: a summary only (the full list is passed to start()).
  chooseDeck(pid, deck) {
    const p = this.playerById(pid);
    if (!p) throw new GameError('Not in this game');
    if (this.phase !== 'lobby') throw new GameError('Decks are fixed once the game starts');
    if (matchLive(this)) throw new GameError('Decks are fixed until the match is over');
    p.deck = deck?.id || null;
    p.deckName = deck?.name || null;
    p.ready = false;
  }

  setReady(pid, ready) {
    const p = this.playerById(pid);
    if (!p) throw new GameError('Not in this game');
    if (ready && !p.deck) throw new GameError('Pick a deck first');
    p.ready = !!ready;
  }

  // decks: { [pid]: deck object (decks/format.js) }. Seats are shuffled, a coin flip picks who goes
  // first (they take seat 0), libraries are built and shuffled, commanders go to the command zone,
  // and everyone is dealt 7 for mulligans. With no cards at all (lobby tests) play begins at once.
  // `choose`: in a two-player game the coin flip's winner chooses to play or draw, before the hands are dealt.
  // `first`: a player who plays first without the coin flip (a practice game puts the learner first).
  start(decks = {}, { db, first = null, choose: mayChoose = false } = {}) {
    if (this.phase !== 'lobby') throw new GameError('Already started');
    const m = this.mode;
    if (this.players.length < m.minPlayers || this.players.length > m.maxPlayers) {
      throw new GameError(`${m.name} needs ${m.minPlayers === m.maxPlayers ? m.minPlayers : `${m.minPlayers}–${m.maxPlayers}`} players`);
    }
    if (this.options.seats != null && this.players.length < this.options.seats) throw new GameError(`${this.options.seats - this.players.length} seat${this.options.seats - this.players.length === 1 ? ' is' : 's are'} still open: fill or remove them`);
    if (this.players.some((p) => !p.ready)) throw new GameError('Everyone must be ready');
    if (db) this.db = db;
    if (this.options.bestOf > 1 && !matchLive(this)) beginMatch(this, decks);
    if (matchLive(this)) { decks = this.match.decks; first = matchFirst(this) || first; } // sideboarded lists; the loser's choice
    this.resetTable();
    this.seed = randomSeed();
    this.rngState = this.seed;
    this.secureRng = !isSeeded();
    shuffle(this.players, () => this.random()); // seat order is random
    const pick = first && this.players.some((p) => p.id === first) ? this.players.findIndex((p) => p.id === first) : Math.floor(this.random() * this.players.length);
    this.players.push(...this.players.splice(0, pick)); // the first player sits in seat 0
    this.firstPlayer = this.players[0].id;
    for (const p of this.players) {
      Object.assign(p, freshPlayerState(m.life));
      this.zones.byPlayer[p.id] = emptyPlayerZones();
      this.buildLibrary(p, decks[p.id]);
      // looks: the deck's sleeve and art printings (view.js shows art only on cards a viewer can see)
      p.sleeve = decks[p.id]?.cosmetics?.sleeve || null;
      p.playmat = decks[p.id]?.cosmetics?.playmat || null;
      p.art = decks[p.id]?.cosmetics?.art || null;
      p.lessons = (decks[p.id]?.sideboard || []).flatMap((e) => (/\bLesson\b/.test(this.card(e.card)?.type || '') ? Array(e.qty || 1).fill(e.card) : [])); // what "learn" can take
    }
    this.before = { game: Object.keys(this.changeable()), players: Object.fromEntries(this.players.map((p) => [p.id, Object.keys(p)])) };
    this.phase = 'mulligan';
    this.startedAt = new Date().toISOString();
    if (matchLive(this)) this.log(`Best of ${this.match.bestOf}: game ${this.match.games.length + 1}.`);
    this.log(`The game begins: ${m.name}. Seats: ${this.players.map((p) => p.name).join(', ')}.`);
    this.log(first === this.players[0].id ? `${this.players[0].name} plays first.` : this.players.length === 2
      ? `Coin flip: ${this.players[0].name} won the toss${mayChoose ? '.' : ' and plays first.'}`
      : `Random pick: ${this.players[0].name} plays first.`);
    if (this.players.every((p) => !zoneList(this, 'library', p.id).length)) {
      for (const p of this.players) p.kept = true;
      return maybeBeginPlay(this);
    }
    if (first !== this.players[0].id) this.flipWinner = this.players[0].id;
    if (mayChoose && this.players.length === 2 && first !== this.players[0].id) { this.choosing = this.players[0].id; return; }
    dealOpeningHands(this);
  }

  // The coin flip's winner plays or draws; then the hands are dealt.
  chooseFirst(p, choice) {
    if (this.choosing !== p.id) throw new GameError(this.choosing ? `${this.playerName(this.choosing)} won the coin flip and chooses` : 'That is settled');
    if (!['play', 'draw'].includes(choice)) throw new GameError('Choose to play or to draw');
    this.choosing = null;
    if (choice === 'draw') { this.players.push(this.players.shift()); this.firstPlayer = this.players[0].id; } // the first player sits in seat 0
    this.log(`${p.name} chose to ${choice}: ${this.players[0].name} plays first.`);
    dealOpeningHands(this);
  }

  buildLibrary(p, deck) {
    if (!deck) return;
    const refs = [];
    for (const e of deck.main || []) {
      if (e.name) this.cardNames[e.card] = e.name;
      for (let i = 0; i < e.qty; i++) refs.push(e.card);
    }
    this.shuffle(refs); // shuffled before uids are handed out, so uid order says nothing about the deck list
    const lib = zoneList(this, 'library', p.id);
    for (const card of refs) lib.push(newObject(this, { card, owner: p.id, zone: 'library' }).uid);
    // the sideboard: the cards "you own from outside the game" (Vivien, Arkbow Ranger −5); none in Commander
    if (!this.mode.commander) { p.sideboard = []; for (const e of deck.sideboard || []) { if (e.name) this.cardNames[e.card] = e.name; for (let i = 0; i < e.qty; i++) p.sideboard.push(e.card); } }
    if (!this.mode.commander) return;
    if (deck.commander && deck.partner) p.commanderTax = {}; // two commanders: a tax each (mana.js castsOf)
    [deck.commander, deck.partner].filter(Boolean).forEach((card, i) => {
      const o = newObject(this, { card, owner: p.id, zone: 'command', isCommander: true, commanderId: `cmd-${p.id}-${i}` });
      zoneList(this, 'command', p.id).push(o.uid);
    });
  }

  // ---------- actions ----------
  // One action, all or nothing: if it throws (a refusal or a bug), the game is put back exactly as
  // it was, so a bad message can never leave a half-done move behind.
  // `auto`: the table plays for someone whose time is up (clock-play.js).
  act(pid, action, { auto = false } = {}) {
    if (!this.playerById(pid)) throw new GameError('Not in this game');
    if (!action || typeof action !== 'object' || Array.isArray(action)) throw new GameError('Bad action');
    const type = action.type;
    if (typeof type !== 'string' || type.length > 32) throw new GameError('Bad action');
    const sender = pid;
    pid = actsAs(this, pid, type, Object.hasOwn(SOCIAL, type)); // a turn someone else controls (effects-widen10.js)
    const p = this.playerById(pid);
    const snap = this.snapshot();
    const before = beforeAction(this, pid, type);
    this.actor = pid;
    const wasPlaying = this.phase === 'playing', lands = p.landsPlayed;
    try {
      this.dispatch(p, type, action);
      syncStack(this);
      this.announceLosses();
      if (wasPlaying) {
        const hands = isByHand(action, { land: p.landsPlayed !== lands });
        if (hands) noteByHand(this);
        else if (CARRIES_ON.has(type) && action.assign == null) this.carryOn();
      }
    } catch (e) {
      this.restore(snap);
      throw e;
    } finally { this.actor = null; }
    noteAction(this, p, action, snap, before); // what `undo` would take back
    if (!Object.hasOwn(SOCIAL, type) && type !== 'stops') noteClock(this, sender, auto);
    syncClock(this);
  }

  // The server's clock: a response window that has run out resolves the top of the stack, and a player whose time is up
  // hears of it or loses (clock.js; the server then plays on for them, clock-play.js). Returns
  // whether anything changed (the server then saves and broadcasts).
  tick(now = Date.now()) {
    const late = !!overdue(this, now);
    if (!late && (this.phase !== 'playing' || !this.priority)) return false;
    const snap = this.snapshot();
    try {
      if (late) { tickClock(this, now); syncStack(this); this.announceLosses(); this.carryOn(); settleUndo(this, true); syncClock(this, now); }
      const changed = tickStack(this, now);
      this.announceLosses();
      if (changed) this.carryOn();
      if (changed) settleUndo(this, this.players.some((p) => !p.bot && !p.lost && p.id !== this.undo?.pid)); // a window ran out on someone
      if (changed) syncClock(this, now);
      return changed || late;
    } catch (e) { this.restore(snap); throw e; }
  }

  carryOn() { const { actor } = this; this.actor = null; try { carryOn(this); syncStack(this); this.announceLosses(); } finally { this.actor = actor; } }

  // State-based losses are offered, not forced (the sandbox trusts the table): the first time a player
  // hits one, it is logged; the state carries `suggestLoss` so the table can offer them "Concede?".
  // With the sandbox off nothing is left to the table: they lose at once, together if it happened together (a draw).
  // Never halfway through a spell or ability (rule 704.4): it may still save them. Returns whether anyone lost.
  announceLosses() {
    if (this.phase !== 'playing') return false;
    if (this.options.sandbox === false) {
      let any = false;
      for (let i = 0; i < 20 && this.phase === 'playing' && !midResolution(this); i++) {
        const out = this.players.map((p) => ({ p, reason: lossReasons(this, p)[0] })).filter((x) => x.reason);
        for (const p of this.players) p.drewFromEmpty = false; // looked at once: a "can't lose" that goes away later doesn't bring it back
        if (!out.length) return any;
        any = true;
        for (const { p, reason } of out) { p.lost = true; p.lossReason = reason; this.emit('eliminated', { pid: p.id, reason, text: `${p.name} ${LOSS_TEXT[reason]} and loses the game.` }, { by: null, manual: false }); }
        for (const { p, reason } of out) if (this.phase === 'playing') playerLeaves(this, p, reason);
        syncStack(this); // the game goes on without them
      }
      return any;
    }
    for (const p of this.players) {
      const [reason = null] = lossReasons(this, p);
      if (reason === p.lossHint) continue;
      p.lossHint = reason;
      if (reason) this.emit('lossHint', { pid: p.id, reason, text: `${p.name} ${LOSS_TEXT[reason]}: by the rules they lose the game (they may concede).` }, { by: null, manual: false });
    }
    return false;
  }

  // Everything an action can change, deep-copied (the event log only grows, so a copy of the list is enough).
  snapshot() {
    return { state: cloneState(this.changeable()), events: [...this.events], eventSeq: this.eventSeq, chat: [...this.chat] };
  }
  // The game's own fields but for what no action changes, the log, and what isn't state (caches, the last action to undo).
  changeable() {
    const { db, code, options, cardNames, events, eventSeq, chat, actor, undo, undoAsk, _cardCache, ...rest } = this;
    return rest;
  }
  restoreState(state) {
    const { players, ...rest } = state;
    for (const k of Object.keys(this.changeable())) if (!(k in state)) delete this[k]; // set since (a monarch, a delayed trigger)
    // Player objects keep their identity (the server holds on to them): refill them in place.
    for (const saved of players) { const live = this.playerById(saved.id); if (live) { for (const k of Object.keys(live)) delete live[k]; Object.assign(live, saved); } }
    Object.assign(this, rest);
  }
  restore(snap) {
    this.restoreState(snap.state);
    Object.assign(this, { events: snap.events, eventSeq: snap.eventSeq, chat: snap.chat });
  }

  dispatch(p, type, action) {
    if (Object.hasOwn(SOCIAL, type)) return SOCIAL[type](this, p, action);
    if (type === 'stops') return setStops(this, p, action); // phase stops: any time, even when out
    switch (this.phase) {
      case 'lobby':
        if (type === 'ready') return this.setReady(p.id, action.ready);
        if (type === 'allowUnapproved') { p.allowUnapproved = !!action.on; return; }
        if (type === 'sideboard') return sideboard(this, p, action);
        if (type === 'chooseFirst') return chooseFirst(this, p, action);
        if (type === 'endMatch') return endMatch(this, p);
        throw new GameError('The game has not started');
      case 'mulligan':
        if (p.lost) throw new GameError('You are out of this game');
        if (type === 'chooseFirst') return this.chooseFirst(p, action.choice);
        // someone away can be taken out here too, or everyone would wait for them for good
        if (type === 'eliminate') { SANDBOX.eliminate(this, p, action); return maybeBeginPlay(this); }
        if (this.choosing && type !== 'concede') throw new GameError(`${this.playerName(this.choosing)} is choosing who plays first`);
        if (type === 'keep') return keep(this, p);
        if (type === 'mulligan') return mulligan(this, p);
        if (type === 'bottom') return bottom(this, p, action.uids);
        if (type === 'concede') return SANDBOX.concede(this, p, action);
        throw new GameError('Finish mulligans first');
      case 'playing':
        if (p.lost) throw new GameError('You are out of this game');
        const hands = byHandProblem(this, p, action);
        if (hands) throw new GameError(hands);
        if (type === 'choose') return choose(this, p, action, { resolveTop, cascade: (pl, c, values) => cascadeChose(this, pl, c, values, (pp, act) => SANDBOX.cast(this, pp, act)), cast: (pp, act) => SANDBOX.cast(this, pp, act) });
        if (Object.hasOwn(UNDO, type)) return UNDO[type](this, p, action);
        if (this.choices?.length && WAIT_FOR_CHOICE.has(type)) {
          const c = this.choices[0];
          throw new GameError(c.pid === p.id ? `Choose first: ${c.prompt}` : `Waiting for ${this.playerName(c.pid)} to choose`);
        }
        if (type === 'activate') return activate(this, p, action);
        if (Object.hasOwn(STACK, type)) return STACK[type](this, p, action);
        if (!Object.hasOwn(SANDBOX, type)) throw new GameError('Unknown action');
        return SANDBOX[type](this, p, action);
      case 'ended':
        if (type === 'rematch') return this.rematch(p, { swap: action.swap === true });
        throw new GameError('The game is over');
      default: throw new GameError('Bad game phase');
    }
  }

  // Back to the waiting room with the same players and decks; ready to start again.
  // swap: everyone passes their deck to the player on their left (two players trade).
  rematch(p, { swap = false } = {}) {
    const next = matchLive(this); // the match goes on: sideboard, then ready up
    if (swap && (next || this.practice)) throw new GameError(next ? 'Decks are fixed until the match is over' : 'A practice game keeps its decks');
    if (!next) { this.match = null; this.playtest = false; for (const x of this.players) x.allowUnapproved = false; }
    this.phase = 'lobby';
    this.lesson = null; // a rematch of a lesson is a whole practice game
    this.tutorial = false; // …and so is a rematch of the Tutorial
    forgetGame(this);
    this.resetTable();
    // Only those still at the table stay ready: someone who left (or lost the connection) must come back
    // and ready up again, so the host can't start a game with an empty seat (below).
    for (const x of this.players) Object.assign(x, freshPlayerState(this.mode.life));
    this.emit('rematch', { text: next ? `${p.name} went on to game ${this.match.games.length + 1}: sideboard, then ready up.` : `${p.name} asked for a rematch${swap ? ' with the decks swapped' : ''}: back to the table.` }, { by: p.id });
    if (swap) {
      const had = this.players.map(({ deck, deckName }) => ({ deck, deckName }));
      this.players.forEach((x, i) => Object.assign(x, had[(i + had.length - 1) % had.length]));
      this.log(`Decks swapped: ${this.players.map((x) => `${x.name} has ${x.deckName || 'no deck'}`).join(', ')}.`);
    }
    for (const x of this.players) x.ready = !!x.deck && (x.bot || (x.connected && !next)); // by the deck they have now
  }

  // A player who loses for a reason the table agrees on (not used by the sandbox itself).
  eliminate(pid, reason = 'lost') {
    const p = this.playerById(pid);
    if (!p || p.lost || (this.phase !== 'playing' && this.phase !== 'mulligan')) return;
    if (reason === 'effect' && cantLose(this, p)) return; // Platinum Angel, Gideon's emblem
    playerLeaves(this, p, reason);
  }

  // "You win the game": everyone else loses, unless one of them can't lose (Platinum Angel: "your opponents can't win"),
  // when nothing happens. -> whether it did
  winFor(pid) {
    const rest = this.players.filter((p) => p.id !== pid && !p.lost);
    if (rest.some((p) => cantLose(this, p))) return false;
    for (const p of rest) this.eliminate(p.id, 'effect');
    return true;
  }

  // ---------- views ----------
  stateFor(pid, opts) { return stateFor(this, pid, opts); }
  eventsFor(pid, sinceSeq = 0) { return eventsFor(this, pid, sinceSeq); }

  // ---------- persistence: plain JSON (Maps as arrays); the db is not part of it ----------
  toJSON() {
    const { db, actor, objects, undo, undoAsk, _cardCache, ...rest } = this;
    return { ...rest, objects: [...objects.entries()] };
  }

  static fromJSON(data, { db = null } = {}) {
    checkSaved(data);
    const g = new Game(data.code, { db });
    const { objects, _cardCache, ...rest } = data;
    Object.assign(g, rest, { objects: new Map(objects), db, actor: null });
    for (const p of g.players) { p.connected = !!p.bot; p.disconnectedAt = Date.now(); p.stops ||= defaultStops(); } // everyone rejoins after a restart
    return g;
  }
}

// A save file that doesn't hold together is refused whole (games-store skips it with a warning)
// rather than loaded into a game that would throw on every message.
function checkSaved(d) {
  const bad = (what) => { throw new Error(`bad save: ${what}`); };
  if (!d || typeof d !== 'object') bad('not an object');
  if (typeof d.code !== 'string' || !['lobby', 'mulligan', 'playing', 'ended'].includes(d.phase)) bad('code or phase');
  if (!MODES[d.options?.mode]) bad('mode');
  if (!Array.isArray(d.players) || !Array.isArray(d.objects) || !Array.isArray(d.events) || !Array.isArray(d.chat)) bad('lists');
  const pids = new Set();
  for (const p of d.players) {
    if (!p || typeof p.id !== 'string' || typeof p.token !== 'string' || !p.manaPool || typeof p.life !== 'number') bad('player');
    pids.add(p.id);
  }
  const z = d.zones;
  if (!z || !SHARED_ZONES.every((k) => Array.isArray(z[k])) || !z.byPlayer) bad('zones');
  const objs = new Map(d.objects);
  const placed = new Set();
  const place = (uid, zone, owner) => {
    const o = objs.get(uid);
    if (!o || o.zone !== zone || (owner && o.owner !== owner) || placed.has(uid)) bad(`object ${uid} in ${zone}`);
    placed.add(uid);
  };
  for (const k of SHARED_ZONES) for (const uid of z[k]) place(uid, k);
  for (const pid of Object.keys(z.byPlayer)) {
    if (!pids.has(pid)) bad('zones of a player not in the game');
    for (const k of PLAYER_ZONES) { if (!Array.isArray(z.byPlayer[pid][k])) bad('player zones'); for (const uid of z.byPlayer[pid][k]) place(uid, k, pid); }
  }
  if (placed.size !== objs.size) bad('objects outside any zone');
  for (const o of objs.values()) if (!ZONES.includes(o.zone) || !pids.has(o.owner) || !o.counters || !o.temp) bad('object');
  if ((d.phase === 'playing') && (!d.turn || !pids.has(d.turn.active) || !STEPS.includes(d.turn.step))) bad('turn');
}
