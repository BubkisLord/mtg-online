import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game, GameError, MODES } from './game/engine.js';
import { AWAY_MS, setStops, stopsOf } from './game/turns.js';
import { randomCode } from './game/util.js';
import { sendFile, sendJson } from './static.js';
import { makeSocial } from './social-store.js';
import { makeInvites } from './invites-store.js';
import { makePlayerReports } from './player-reports.js';
import { makeCardRequests } from './card-requests.js';
import { makeSocialApi } from './social-api.js';
import { makeSight } from './tables.js';
import { makeQueue, sizesOf } from './matchmaking.js';
import { deleteBelongings } from './delete-account.js';
import { loadConfig, ConfigError, DATA_DIR } from './config.js';
import { makeAuth, loadSecret, tokenOf, authCookie, rateLimiter, addressOf } from './auth.js';
import { makeAccounts, AccountError } from './accounts-store.js';
import { getDeck, listDeckObjects, DeckError } from './decks-store.js';
import { decide as botDecide, flavour as botFlavour, BOT_LEVELS, BOT_STYLES } from './game/bot.js';
import { checkDeck } from './decks/format.js';
import { byHandCards } from './cards/status.js';
import { CardDB } from './scryfall/cards.js';
import { importScryfall, needsImport, paths as scryPaths } from './scryfall/index.js';
import { cachedArt, cachedSetIcon } from './scryfall/art.js';
import { setFile } from './sets-store.js';
import { matFile, dropMatPictures } from './playmat-pictures.js';
import { matArt } from './sharp-art.js';
import { cachedPrintArt, cachedPrintStyle } from './scryfall/prints.js';
import { setPrintStyle } from './game/view.js';
import { recordStart, recordEnd } from './deck-plays-store.js';
import { syncClock, clockStale, clockDue, overdue } from './game/clock.js';
import { playOut } from './game/clock-play.js';
import { recordGame, readStops, saveStops, readSleeve, readPlaymat, savePlaymat, readArt, readLobby, saveLobby } from './profiles-store.js';
// Looks for the game: a deck with no sleeve of its own takes its player's default, with the player's playmat
// and own card art choices (over any the deck itself names).
// strangers: the table may have some, so nothing uploaded is shown (tables.js)
const withSleeve = (deck, p, strangers = false) => {
  if (!p.account || p.bot) return deck;
  const c = deck.cosmetics || {}, mat = readPlaymat(p.account), back = c.sleeve || readSleeve(p.account);
  return { ...deck, cosmetics: { ...c, sleeve: (strangers ? withoutUploads(back) : back) || undefined, playmat: (strangers && /^pic:/.test(mat || '') ? null : mat) || undefined, art: { ...(c.art || {}), ...readArt(p.account) } } };
};
import { makeApi } from './api.js';
import { backFile, dropBackPictures } from './back-pictures.js';
import { uploadsIn, withoutUploads } from '../public/sleeves.js';
import { warmUp } from './decks/generate.js';
import { makeFan } from './fan.js';
import { matchLive } from './game/match.js';
import { isApproved, customRefs } from './approvals.js';
import { saveGame, loadGame, loadAllGames, deleteGame, inProgress } from './games-store.js';
import { trace, saveReport } from './reports.js';
import { saveTurns, finishReplay } from './replays.js';
import { startBackups } from './backup.js';
import { syncLibrary } from './decks/library-sync.js';
import { practiceDecks, practiceDeck, setupLesson, lessonFirst, setupTutorial, setupTrial } from './practice.js';
import { TUTORIAL } from '../public/guide-data.js';
import { lessonById } from '../public/lesson-data.js';

let config;
try { config = loadConfig(); } catch (e) {
  if (e instanceof ConfigError) { console.error(e.message); process.exit(1); }
  throw e;
}
const PORT = Number(process.env.PORT || config.port);
const HOST = process.env.HOST || config.host;
const CLOSE_GRACE = Number(process.env.CLOSE_GRACE ?? 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '..', 'public');
const BUILD = Date.now().toString(36); // a page from an older server start reloads itself on reconnect
// A set with no icon at Scryfall (or none we can fetch right now) gets an empty icon instead of a 404.
const BLANK_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>');

const accounts = makeAccounts({ file: path.join(DATA_DIR, 'accounts.json'), hosts: config.hosts });
const auth = makeAuth({ secret: loadSecret(DATA_DIR), accounts });
setPrintStyle((oracleId, printId) => cachedPrintStyle(process.env.MTG_DATA || DATA_DIR, oracleId, printId)); // borderless art on the table
const loginLimit = rateLimiter(Number(process.env.LOGIN_LIMIT || 10), 60000);
const signupLimit = rateLimiter(Number(process.env.SIGNUP_LIMIT || 20), 864e5); // new accounts per address per day
const writeLimit = rateLimiter(Number(process.env.WRITE_LIMIT || 240), 60000); // changes over HTTP per account
const codeLimit = rateLimiter(20, 60000); // wrong table codes per person: private tables can't be found by guessing
const social = makeSocial({ file: path.join(DATA_DIR, 'social.json'), accounts });
const invites = makeInvites({ file: path.join(DATA_DIR, 'invites.json'), each: config.invitesEach });
const playerReports = makePlayerReports({ file: path.join(DATA_DIR, 'player-reports.json') });
const cardRequests = makeCardRequests({ file: path.join(DATA_DIR, 'card-requests.json') });
const sight = makeSight({ social });
let db = CardDB.load(DATA_DIR);
for (const s of db.sets) console.log(`Custom set ${s.name}: ${s.cards.length} card${s.cards.length === 1 ? '' : 's'}`);
for (const x of db.setProblems) console.warn(`Custom set ${x.set}: ${x.text}`);
let importing = null;
const reportLimit = rateLimiter(5, 60000);
// The commit this server runs, for reports: which code to look at.
const VERSION = (() => { try { const git = path.join(__dirname, '..', '.git'), head = fs.readFileSync(path.join(git, 'HEAD'), 'utf8').trim(); return (head.startsWith('ref: ') ? fs.readFileSync(path.join(git, head.slice(5)), 'utf8').trim() : head).slice(0, 12); } catch { return null; } })();
// A fault in the engine, or a stuck bot, reports itself: once per game for each message.
function autoReport(entry, e) {
  if ((entry.reported ||= new Set()).has(e.message) || entry.reported.size >= 5) return;
  entry.reported.add(e.message);
  try { console.error(`Reported by itself: data/reports/${saveReport(entry, { auto: true, note: e.message, version: VERSION })}`); } catch (x) { console.error(`could not save a report: ${x.message}`); }
}
const games = new Map(); // code -> { game, sockets: Map<playerId, Set<ws>>, sentSeq, waiting }
// kicked: seat tokens and accounts the host removed from the lobby (they may still watch).
// emptySince: when the last person left (null while anyone is connected). A game nobody has been in
// for emptyLimit() is removed, save and all.
// A new seat for an account starts with the phase stops it last set (profiles-store.js).
function seat(p) {
  const s = p?.account && !p.bot ? readStops(p.account) : null;
  if (s) { try { setStops(null, p, s); } catch { /* a saved list from an older version: keep the defaults */ } }
  return p;
}
const newEntry = (game) => ({ game, sockets: new Map(), kicked: new Set(), lastActivity: Date.now(), sentSeq: game.eventSeq, waiting: false, emptySince: Date.now() });
const EMPTY_MS = Number(process.env.EMPTY_GAME_MS ?? 10 * 60 * 1000);
const EMPTY_PLAYING_MS = Number(process.env.EMPTY_PLAYING_MS ?? 24 * 3600 * 1000); // a game (or match) under way waits a day (decided 22 Dec 2026)
const emptyLimit = (game) => (inProgress(game) && !game.practice ? EMPTY_PLAYING_MS : EMPTY_MS);

// A game in progress is saved at every turn, at game over, and whenever everyone has left it,
// so a restart or a dropped connection never loses more than the current turn.
function persist(entry) {
  try {
    if (inProgress(entry.game) || entry.game.phase === 'ended') saveGame(entry.game);
  } catch (e) { console.error(`could not save game ${entry.game.code}: ${e.message}`); }
  try { saveTurns(entry); } catch (e) { console.error(`could not save the replay of ${entry.game.code}: ${e.message}`); }
}
function keepReplay(entry) {
  try { const id = finishReplay(entry); if (id && entry.game.results) entry.game.results.replay = id; } catch (e) { console.error(`could not keep the replay of ${entry.game.code}: ${e.message}`); }
}
for (const game of loadAllGames({ db })) {
  games.set(game.code, { ...newEntry(game), waiting: true });
  console.log(`Resumed saved game ${game.code} (${game.players.map((p) => p.name).join(', ')}): waiting for players to rejoin.`);
}

// ---------------- HTTP helpers ----------------
const json = sendJson;
export class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); } catch { reject(new HttpError(400, 'Body is not valid JSON')); } });
    req.on('error', reject);
  });
}
const clientIp = (req) => addressOf(req.socket.remoteAddress, req.headers['x-forwarded-for']);
const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
const whoIs = (req) => auth.verify(tokenOf(req));

const serveFile = (res, full, cache, headers) => sendFile(res, full, { cache, headers });
// A picture from a custom set. An SVG opened by its address could run scripts as this site: the policy stops them.
const serveSetFile = (res, file, cache) => serveFile(res, file, cache, { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
function serveStatic(res, pathname) {
  const file = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(PUBLIC, file);
  if (!full.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  return sendFile(res, full, { root: PUBLIC });
}

// ---------------- API ----------------
// POST { username, password } logs in; { username, name, password, create: true } makes an account;
// { spectate: true } watches without one. The answer carries the token for this tab, and the cookie
// lets a new tab start as the same player.
async function login(req, res) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!loginLimit.allow(clientIp(req))) throw new HttpError(429, 'Too many tries: wait a minute');
  const body = (await readBody(req, 2048)) || {};
  let token;
  if (body.spectate) token = auth.spectate();
  else if (body.create) {
    if (config.signup === 'invite' && !invites.open(body.invite)) throw new HttpError(403, body.invite ? 'That invite code isn’t valid, or somebody has used it' : 'You need an invite code to make an account here');
    if (!signupLimit.allow(clientIp(req))) throw new HttpError(429, 'Too many new accounts from here today');
    try {
      token = auth.register({ username: body.username, name: body.name, password: body.password });
      if (config.signup === 'invite') invites.use(body.invite, auth.verify(token).player.id);
    } catch (e) {
      if (e instanceof AccountError) throw new HttpError(400, e.message);
      throw e;
    }
  } else {
    token = auth.login(String(body.username ?? ''), String(body.password ?? ''));
    if (!token) throw new HttpError(401, 'Wrong username or password');
  }
  const who = auth.verify(token);
  const ban = body.spectate ? null : accounts.banOf(body.username);
  if (ban) throw new HttpError(403, `This account is banned${ban.until ? ` until ${ban.until.slice(0, 10)}` : ''}${ban.reason ? `: ${ban.reason}` : ''}`);
  return json(res, 200, { ok: true, token, player: who.player }, { 'set-cookie': authCookie(token, { secure: isHttps(req) }) });
}

// A new password signs that account out everywhere: its sockets close here, and their tokens no longer verify.
function signOut(id, why = 'The password changed') { for (const ws of wss.clients) if (ws.viewer === id) ws.close(4001, why); }
// POST { username, code, next }: a new password by recovery code (accounts-store.js), without being logged in.
async function recover(req, res) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!loginLimit.allow(clientIp(req))) throw new HttpError(429, 'Too many tries: wait a minute');
  const body = (await readBody(req, 2048)) || {};
  let id;
  try { id = accounts.recover(String(body.username ?? ''), String(body.code ?? ''), String(body.next ?? '')); } catch (e) { throw e instanceof AccountError ? new HttpError(400, e.message) : e; }
  signOut(id);
  return json(res, 200, { ok: true });
}
// POST { current, next }: my own. Answers with a new login for this tab.
async function changePassword(req, res, who) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!who.player) throw new HttpError(403, 'Spectators have no password');
  if (!loginLimit.allow(clientIp(req))) throw new HttpError(429, 'Too many tries: wait a minute');
  const body = (await readBody(req, 2048)) || {};
  let token;
  try { token = auth.changePassword(who.player.id, String(body.current ?? ''), String(body.next ?? '')); } catch (e) {
    throw e instanceof AccountError ? new HttpError(400, e.message) : e;
  }
  json(res, 200, { ok: true, token }, { 'set-cookie': authCookie(token, { secure: isHttps(req) }) });
  signOut(who.player.id);
}
// POST { player }: the host resets someone's. Answers with a temporary password to pass on.
async function resetPassword(req, res, who) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!who.host) throw new HttpError(403, 'Only the host can reset a password');
  const id = String(((await readBody(req, 2048)) || {}).player ?? '');
  if (id === who.player.id) throw new HttpError(400, 'Change your own password instead');
  let password;
  try { password = auth.resetPassword(id); } catch (e) { throw e instanceof AccountError ? new HttpError(400, e.message) : e; }
  json(res, 200, { ok: true, password }, { 'cache-control': 'no-store' });
  signOut(id);
}

async function refreshCards({ force = false } = {}) {
  if (importing) return importing;
  importing = importScryfall({ dataDir: DATA_DIR, force, log: (m) => console.log(m) })
    .then(() => { db = CardDB.load(DATA_DIR); warmUp(db); fan.warm().catch((e) => console.error('Cards for Play:', e)); })
    .finally(() => { importing = null; });
  return importing;
}

// After an edit in the card editor. A table still in its lobby takes the new cards; a game under way keeps the ones it began with.
function reloadSets() {
  db = db.reloadSets(DATA_DIR);
  for (const e of games.values()) if (e.game.phase === 'lobby') e.game.db = db;
  onReview(); // an edited card sends its decks back to review
}
// The open-games list also shows saved games waiting for their players to come back.
const isOnline = (id) => [...wss.clients].some((ws) => ws.viewer === id && ws.readyState === ws.OPEN);
// Where a friend is playing, if `me` may see that table
const tableOf = (id, me) => { for (const e of games.values()) if (e.game.phase !== 'ended' && e.game.players.some((p) => p.account === id && p.connected) && sight.listed(e, me)) return e.game.code; return null; };
// Someone's friends list changed: their open pages fetch it again. A block also ends a wait for a game together.
function onSocial(ids) { for (const ws of wss.clients) if (ids.includes(ws.viewer)) send(ws, { type: 'friends' }); }
function dropPictures(id) {
  const at = { dataDir: process.env.MTG_DATA || DATA_DIR };
  dropMatPictures(id, at); dropBackPictures(id, at);
  for (const e of games.values()) for (const p of e.game.players) if (p.account === id && uploadsIn(p.sleeve).length) { p.sleeve = withoutUploads(p.sleeve); broadcast(e); }
  if (/^pic:/.test(readPlaymat(id) || '')) savePlaymat(id, null); onPlaymat(id, readPlaymat(id));
}
function onBan(id) { queue.remove(id); signOut(id, 'This account is banned'); }
function onDelete(id) {
  queue.remove(id);
  const friends = social.friendsOf(id);
  signOut(id, 'The account is gone');
  deleteBelongings(id, { dataDir: DATA_DIR, sets: db.sets });
  for (const s of [social, invites, playerReports, cardRequests]) s.forget(id);
  reloadSets();
  onSocial(friends);
}
const socialApi = makeSocialApi({ accounts, social, invites, reports: playerReports, games, signup: config.signup, json, readBody, HttpError, isOnline, tableOf, onSocial, onBan, onDelete, dropPictures });
// The cards fanned on Play, their art (and set icons) fetched before anyone asks
const soon = (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
const fan = makeFan({ getDb: () => db, fetchArt: async (c) => {
  const [art] = await Promise.all([cachedArt(DATA_DIR, db, `${c.id}${c.faces?.[0]?.art ? '-0' : ''}.jpg`, soon), cachedSetIcon(DATA_DIR, `${c.set}.svg`, soon).catch(() => null)]);
  return !!art;
} });
const api = makeApi({ fan, cardRequests, sight, social, accounts, socialApi, getDb: () => db, auth, games, anyoneHere: (e) => anyoneHere(e) || (e.waiting && inProgress(e.game)), refreshCards, reloadSets, onReview, onPlaymat, isImporting: () => !!importing, ai: config.ai, BUILD, json, readBody, serveFile, HttpError });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/login') return await login(req, res);
    if (url.pathname === '/api/recover') return await recover(req, res);
    if (url.pathname === '/api/signup') return json(res, 200, { signup: config.signup }); // what the login page asks for
    // Pages, art and symbols are open (the page sends you to log in); the API needs a login.
    if (url.pathname.startsWith('/api/')) {
      const who = whoIs(req);
      if (!who) throw new HttpError(401, 'Log in first');
      if (req.method !== 'GET' && who.player && !writeLimit.allow(who.player.id)) throw new HttpError(429, 'Slow down: too many changes at once');
      if (url.pathname === '/api/me/password') return await changePassword(req, res, who);
      if (url.pathname === '/api/players/reset-password') return await resetPassword(req, res, who);
      return await api(req, res, url, who, tokenOf(req));
    }
    if (url.pathname.startsWith('/art/p/')) { // an art variation (scryfall/prints.js)
      const file = await cachedPrintArt(process.env.MTG_DATA || DATA_DIR, url.pathname.slice(7)).catch((e) => { console.warn(e.message); return null; });
      if (!file) { res.writeHead(404); return res.end(); }
      return serveFile(res, file, 'public, max-age=604800');
    }
    if (url.pathname.startsWith('/art/m/')) { // the same, redrawn big enough for a playmat
      const art = await matArt(process.env.MTG_DATA || DATA_DIR, url.pathname.slice(7)).catch((e) => { console.warn(e.message); return null; });
      if (!art) { res.writeHead(404); return res.end(); }
      return serveFile(res, art.file, art.sharp ? 'public, max-age=604800' : 'public, max-age=60');
    }
    if (url.pathname.startsWith('/mats/')) { // a player's own playmat; its name changes with the picture
      const file = matFile(url.pathname.slice(6), process.env.MTG_DATA || DATA_DIR);
      if (!file) { res.writeHead(404); return res.end(); }
      return serveSetFile(res, file, 'public, max-age=604800');
    }
    if (url.pathname.startsWith('/backs/')) { // a logo or picture on a player's card back, the same way
      const file = backFile(url.pathname.slice(7), process.env.MTG_DATA || DATA_DIR);
      if (!file) { res.writeHead(404); return res.end(); }
      return serveSetFile(res, file, 'public, max-age=604800');
    }
    if (url.pathname.startsWith('/sets/')) { // a custom set's art, by a name that changes with the card
      const file = setFile(url.pathname.slice(6), DATA_DIR);
      if (!file) { res.writeHead(404); return res.end(); }
      return serveSetFile(res, file, 'public, max-age=604800');
    }
    if (url.pathname.startsWith('/art/')) {
      const own = /^([a-z0-9-]+)%2F([a-z0-9-]+)\.jpg$/.exec(url.pathname.slice(5)); // a custom card's, asked for like any other (thumbnails)
      if (own) {
        const file = setFile((db.get(`${own[1]}/${own[2]}`)?.customArt || '').replace(/^\/sets\/|\?.*$/g, ''), DATA_DIR);
        if (!file) { res.writeHead(404); return res.end(); }
        return serveSetFile(res, file, 'no-cache');
      }
      const file = await cachedArt(DATA_DIR, db, url.pathname.slice(5)).catch((e) => { console.warn(e.message); return null; });
      if (!file) { res.writeHead(404); return res.end(); }
      return serveFile(res, file, 'public, max-age=604800');
    }
    if (url.pathname.startsWith('/seticons/')) {
      const name = url.pathname.slice(10);
      const icon = (n) => cachedSetIcon(DATA_DIR, n).catch((e) => { console.warn(e.message); return null; });
      let file = await icon(name);
      // Child sets (y-, p-, t-prefixed: Alchemy, promos, tokens) often have no icon of their own: use the parent's.
      const parent = /^[ypt]([a-z0-9]{3,5})\.svg$/.exec(name);
      if (!file && parent) file = await icon(`${parent[1]}.svg`);
      if (file) return serveFile(res, file, 'public, max-age=604800');
      if (!/^[a-z0-9]{2,6}\.svg$/.test(name)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' });
      return res.end(BLANK_SVG);
    }
    if (url.pathname.startsWith('/symbols/')) {
      const name = url.pathname.slice(9);
      if (!/^[A-Za-z0-9½∞_-]+\.svg$/.test(decodeURIComponent(name))) { res.writeHead(404); return res.end(); }
      return serveFile(res, path.join(scryPaths(DATA_DIR).symbolDir, decodeURIComponent(name)), 'public, max-age=604800');
    }
    return serveStatic(res, url.pathname);
  } catch (e) {
    if (e instanceof HttpError) return json(res, e.code, { error: e.message });
    if (e instanceof DeckError) return json(res, 400, { error: e.message });
    console.error(e);
    return json(res, 500, { error: 'Server error' });
  }
});

// ---------------- WebSocket: lobbies ----------------
const wss = new WebSocketServer({
  server,
  maxPayload: 64 * 1024,
  // A Commander state is ~100+ KB of JSON (card text for every visible card); compressed it is a
  // fraction of that, which matters on a home connection's upload. Browsers negotiate it themselves.
  perMessageDeflate: { threshold: 2048, zlibDeflateOptions: { level: 3 }, concurrencyLimit: 4 },
  // A tab sends its login as a subprotocol ('mtg', 'auth.<token>'); the server answers with 'mtg'.
  handleProtocols: (protocols) => (protocols.has('mtg') ? 'mtg' : false),
  verifyClient: ({ req }, done) => {
    // A page from another origin (another port on this host counts: cookies are shared across ports)
    // must not open a socket with the player's cookie. Browsers always send Origin on a WebSocket.
    const origin = req.headers.origin;
    if (origin) { let host = null; try { host = new URL(origin).host; } catch { /* malformed */ } if (host !== req.headers.host) return done(false, 403, 'Wrong origin'); }
    const who = whoIs(req); if (!who) return done(false, 401, 'Log in first'); req.who = who; done(true);
  },
});
function send(ws, msg) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); }
const isSpectator = (id) => String(id).startsWith('spec_');
const anyoneHere = (entry) => entry.game.players.some((p) => !p.bot && p.connected);

// Each receiver gets its own filtered state plus the events since the last broadcast it may see.
// A new playmat shows at once at every table its player sits at.
function onPlaymat(account, playmat) {
  const wanted = playmat;
  for (const entry of games.values()) {
    const playmat = sight.strangers(entry.game) && /^pic:/.test(wanted || '') ? null : wanted;
    const mine = entry.game.players.filter((p) => p.account === account && !p.bot && (p.playmat || null) !== playmat);
    if (entry.game.phase === 'lobby' || !mine.length) continue;
    for (const p of mine) p.playmat = playmat;
    broadcast(entry);
  }
}

function broadcast(entry) {
  const { game, sockets } = entry;
  if (game.phase === 'lobby') markApprovals(game);
  if (clockStale(game)) { const now = Date.now(); trace(entry, { clock: now }, () => syncClock(game, now)); } // the first one back, or the last one gone
  armClock(entry);
  runBots(entry);
  if (game.phase === 'ended') { if (!game.statsRecorded) { recordEnd(game); keepReplay(entry); } recordGame(game); }
  const since = entry.sentSeq ?? game.eventSeq;
  entry.sentSeq = game.eventSeq;
  let watched = null;
  for (const [pid, set] of sockets) {
    let msg;
    try { // one receiver's view failing must not keep the others from theirs
      msg = isSpectator(pid)
        ? (watched ||= JSON.stringify({ type: 'state', state: game.stateFor(null, { spectator: true }), events: game.eventsFor(null, since) }))
        : JSON.stringify({ type: 'state', state: game.stateFor(pid), events: game.eventsFor(pid, since) });
    } catch (e) { console.error(`game ${game.code}: could not build the view for ${pid}:`, e); continue; }
    for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(msg);
  }
}

// The server owns the response-window timers: when the window on the stack runs out, the top resolves.
function armClock(entry) {
  clearTimeout(entry.clock);
  const pr = entry.game.phase === 'playing' ? entry.game.priority : null;
  const due = Math.min(pr?.endsAt ?? Infinity, clockDue(entry.game) ?? Infinity); // a response window, or a player's time (clock.js)
  if (due === Infinity) return;
  entry.clock = setTimeout(() => {
    if (games.get(entry.game.code) !== entry) return;
    try {
      const now = Date.now();
      const late = overdue(entry.game, now);
      if (trace(entry, { tick: now }, () => entry.game.tick(now))) { if (late) playLate(entry, late); persist(entry); broadcast(entry); } else armClock(entry);
    } catch (e) { console.error(`game ${entry.game.code}: the stack clock failed:`, e); autoReport(entry, e); }
  }, Math.max(0, due - Date.now()) + 25);
  entry.clock.unref?.();
}

// Someone's time is up: what the game waits for from them is done for them (clock-play.js).
function playLate(entry, pid) {
  const { game } = entry;
  if (!playOut(game, pid, (who, action) => trace(entry, { pid: who, action, auto: true }, () => game.act(who, action, { auto: true })))) console.error(`game ${game.code}: could not play on for someone out of time`);
}

function attach(ws, entry, player) {
  // Joining the seat this socket already holds is a refresh, not a leave and a join (leaving a
  // lobby would give the seat up).
  const same = ws.gameCode === entry.game.code && ws.playerId === player.id && games.get(ws.gameCode) === entry;
  if (ws.gameCode && !same) detach(ws);
  ws.gameCode = entry.game.code; ws.playerId = player.id;
  if (!entry.sockets.has(player.id)) entry.sockets.set(player.id, new Set());
  entry.sockets.get(player.id).add(ws);
  player.connected = true;
  entry.waiting = false;
  entry.emptySince = null;
  entry.lastActivity = Date.now();
  clearTimeout(entry.closeTimer); entry.closeTimer = null;
  send(ws, { type: 'joined', code: entry.game.code, playerId: player.id, token: player.token });
  broadcast(entry);
}
// Watching costs the host a filtered state per socket per action: a few tabs per account is plenty.
const MAX_SPECTATOR_SOCKETS = 3;
function attachSpectator(ws, entry, notice = null) {
  const mine = [...wss.clients].filter((c) => c !== ws && c.viewer === ws.viewer && c.gameCode && isSpectator(c.playerId)).length;
  if (mine >= MAX_SPECTATOR_SOCKETS) throw new GameError(`You are already watching in ${MAX_SPECTATOR_SOCKETS} tabs: close one to watch here`);
  if (ws.gameCode) detach(ws);
  const id = `spec_${Math.random().toString(36).slice(2, 10)}`;
  ws.gameCode = entry.game.code; ws.playerId = id;
  entry.sockets.set(id, new Set([ws]));
  send(ws, { type: 'joined', code: entry.game.code, playerId: id, spectator: true, ...(notice && { notice }) });
  broadcast(entry);
}
function closeGame(entry) {
  clearTimeout(entry.closeTimer);
  clearTimeout(entry.botTimer);
  clearTimeout(entry.clock);
  if (games.get(entry.game.code) !== entry) return;
  games.delete(entry.game.code);
  if (inProgress(entry.game)) persist(entry); else deleteGame(entry.game.code); // a finished game's save goes with it
  for (const [, set] of entry.sockets) for (const sock of set) { send(sock, { type: 'closed', code: entry.game.code }); sock.gameCode = null; sock.playerId = null; }
  entry.sockets.clear();
}
// Gone for good, save and all, once nobody is seated: a practice game left for another, or a custom card's test game.
function discardIfEmpty(entry) {
  if (anyoneHere(entry)) return;
  closeGame(entry);
  deleteGame(entry.game.code);
}
function closeIfEmpty(entry) {
  if (!anyoneHere(entry)) entry.emptySince ||= Date.now();
  if (anyoneHere(entry) || entry.closeTimer) return;
  // A game in progress waits (saved) for its players to rejoin with their seat tokens.
  if (inProgress(entry.game)) { entry.waiting = true; persist(entry); return; }
  if (CLOSE_GRACE <= 0) return closeGame(entry);
  entry.closeTimer = setTimeout(() => { entry.closeTimer = null; if (!anyoneHere(entry)) closeGame(entry); }, CLOSE_GRACE);
}
function detach(ws) {
  const entry = games.get(ws.gameCode);
  if (!entry) return;
  if (isSpectator(ws.playerId)) { entry.sockets.delete(ws.playerId); return; }
  const set = entry.sockets.get(ws.playerId);
  if (set) {
    set.delete(ws);
    if (set.size === 0) {
      entry.sockets.delete(ws.playerId);
      const p = entry.game.playerById(ws.playerId);
      if (p) { p.connected = false; p.disconnectedAt = Date.now(); }
      // Once they have been away long enough the others may move on without them: tell the table.
      if (p && ['mulligan', 'playing'].includes(entry.game.phase)) setTimeout(() => { if (!p.connected && games.get(entry.game.code) === entry && entry.sockets.size) broadcast(entry); }, AWAY_MS + 500).unref();
    }
  }
  if (entry.game.phase === 'lobby' && !inProgress(entry.game) && !entry.sockets.has(ws.playerId)) entry.game.removePlayer(ws.playerId);
  entry.lastActivity = Date.now();
  broadcast(entry);
  closeIfEmpty(entry);
}

// ---------------- bots ----------------
// A bot (game/bot.js) acts on a timer, one action at a time, and only while a person is at the
// table. It takes a moment over each action so people can follow it, and answers a response window
// 0.8–2.5 s in (always inside the window), like a person would.
const BOT_PACE = Number(process.env.BOT_PACE ?? 1); // tests run bots faster
const between = (lo, hi) => (lo + Math.random() * (hi - lo)) * BOT_PACE;
function botDelay(game) {
  if (game.phase === 'mulligan') return between(700, 1400);
  // Passing, countering and resolution choices go at once: only proactive plays (casting, attacking) get a pause.
  if (game.priority || game.choices?.length || game.players.some((p) => p.bot && p.peek)) return 60;
  return between(450, 900);
}
function botMove(entry, p) {
  if (entry.botStuck?.[p.id] === entry.game.eventSeq) return null; // nothing has changed since it got stuck
  try { return botDecide(entry.game, p.id); } catch (e) { console.error(`game ${entry.game.code}: bot ${p.name} could not decide:`, e); autoReport(entry, e); return null; }
}
function runBots(entry) {
  const { game } = entry;
  if (entry.botTimer || !(game.phase === 'mulligan' || game.phase === 'playing') || !anyoneHere(entry)) return;
  if (!game.players.some((p) => p.bot && !p.lost && botMove(entry, p))) return;
  entry.botTimer = setTimeout(() => botStep(entry), botDelay(game));
  entry.botTimer.unref?.();
}
function botStep(entry) {
  entry.botTimer = null;
  if (games.get(entry.game.code) !== entry) return;
  const { game } = entry;
  const before = `${game.phase}:${game.turn?.number}`;
  let acted = false;
  for (const p of game.players) {
    if (!p.bot || p.lost) continue;
    const a = botMove(entry, p);
    if (!a) continue;
    try {
      trace(entry, { pid: p.id, action: a }, () => game.act(p.id, a)); acted = true;
      const line = botFlavour(game, p.id, a);
      if (line) trace(entry, { log: line }, () => game.log(line));
    } catch (e) {
      if (!(e instanceof GameError)) console.error(`game ${game.code}: bot ${p.name} broke the game with ${JSON.stringify(a)}:`, e);
      autoReport(entry, e instanceof GameError ? new Error(`${p.name} (bot) was refused: ${e.message}`) : e); // a rules player should never be
      // A refused move: try the plain ways on (pass, next step) before giving up until something changes.
      for (const f of [{ type: 'pass' }, { type: 'nextStep' }]) {
        if (f.type === a.type) continue;
        try { trace(entry, { pid: p.id, action: f }, () => game.act(p.id, f)); acted = true; break; } catch { /* try the next */ }
      }
      if (!acted) {
        const line = `${p.name} (bot) is stuck: “${e.message}” when it tried ${a.type}. It tries again when something changes.`;
        trace(entry, { log: line }, () => game.log(line));
        (entry.botStuck ||= {})[p.id] = game.eventSeq;
        acted = true; // the log line is news
      }
    }
    break; // one action per step
  }
  if (!acted) return;
  if (`${game.phase}:${game.turn?.number}` !== before) persist(entry);
  broadcast(entry);
}

// The host seats a bot with a deck: the one named, else a baseline deck (fully scripted: what the bot
// plays best), else a gate deck, else any legal deck. A bot is always ready.
// A deck by id: the library's, or a practice game's (practice.js; a rematch keeps the same decks).
const findDeck = (id) => practiceDeck(db, id) || getDeck(id);
function legalDeckIds(game) {
  const host = sight.hostOf(game); // the library's, or the host's own and their friends'
  return listDeckObjects().filter((d) => sight.seesOwned(host, d.owner) && deckCheck(d, game).ok).map((d) => d.id);
}
// Custom cards need everyone's approval (approvals.js), except where one person plays alone or against bots.
const others = (game) => game.players.filter((p) => !p.bot && p.account).map((p) => p.account);
const needsApproval = (game) => !matchLive(game) && game.players.filter((p) => !p.bot).length > 1;
// Marks the seats whose deck isn't approved, for the waiting room.
function markApprovals(game) {
  const on = needsApproval(game);
  for (const p of game.players) { const deck = on && p.deck && findDeck(p.deck); p.unapproved = !!deck && !isApproved(deck, db, others(game)); }
}
// Someone sent a deck for review, or answered: every open page's count, and the tables where it is in play.
// progress: { deck }, a sim report under way: only for the page showing that deck.
function onReview(progress = null) {
  const msg = JSON.stringify({ type: 'reviews', ...progress });
  for (const ws of wss.clients) if (ws.readyState === ws.OPEN && !String(ws.viewer).startsWith('spectator@')) ws.send(msg);
  if (!progress) for (const e of games.values()) if (e.game.phase === 'lobby') broadcast(e);
}
// May this deck be played at this table: legal for the mode, and with the sandbox house rule off, nothing played by hand.
function deckCheck(deck, game) {
  const check = checkDeck(deck, game.mode, db);
  if (check.ok && game.options.approvedOnly !== false && needsApproval(game) && !isApproved(deck, db, others(game))) return { ...check, ok: false, errors: ['it has custom cards, and not everyone has approved it'] };
  if (!check.ok || game.options.sandbox !== false) return check;
  const hand = byHandCards(deck, db, { sideboard: game.options.bestOf > 1 });
  if (!hand.length) return check;
  return { ...check, ok: false, errors: [`this table is set to automated cards only, and ${hand.length === 1 ? `${hand[0]} is` : `${hand.length} of its cards are`} played by hand${hand.length > 1 ? ` (${hand.slice(0, 3).join(', ')}${hand.length > 3 ? '…' : ''})` : ''}`] };
}
function seatBot(game, p, deckId = null) {
  let deck = deckId ? findDeck(String(deckId)) : null;
  if (deckId && (!deck || !(deckId === p.deck || sight.seesOwned(sight.hostOf(game), deck.owner)))) throw new GameError('No such deck');
  if (deck) {
    const check = deckCheck(deck, game);
    if (!check.ok) throw new GameError(`That deck isn't legal for ${game.mode.name}: ${check.errors[0]}`);
  } else {
    const ids = legalDeckIds(game);
    const best = ids.filter((id) => id.startsWith('baseline-'));
    const gate = ids.filter((id) => id.startsWith('gate-'));
    const pick = (l) => l[Math.floor(Math.random() * l.length)];
    deck = getDeck((best.length ? pick(best) : gate.length ? pick(gate) : pick(ids)) || '');
    if (!deck) throw new GameError(`No deck is legal for ${game.mode.name} yet: add one to the library first`);
  }
  game.chooseDeck(p.id, deck);
  game.setReady(p.id, true);
}

// ---------------- finding a game (matchmaking.js) ----------------
const queue = makeQueue({ blocked: social.blockedBetween, ...(process.env.QUEUE_PATIENCE && { patience: Number(process.env.QUEUE_PATIENCE) }) });
const inviteLimit = rateLimiter(30, 60000);
const MAX_TABLES = 10; // seats one account may hold at once
function roomForTable(account, extra = 0) {
  if ([...games.values()].filter((e) => e.game.phase !== 'ended' && e.game.players.some((p) => p.account === account && !p.lost)).length >= MAX_TABLES + extra) throw new GameError(`You have seats at ${MAX_TABLES} tables: finish or concede one first`);
}
// Strangers can't agree on what a card does, so only decks the table runs by itself, with no custom cards.
function queueDeck(account, modeId, deckId) {
  if (typeof modeId !== 'string' || !Object.hasOwn(MODES, modeId)) throw new GameError('No such mode');
  const deck = getDeck(String(deckId || ''));
  if (!deck || !sight.seesOwned(account, deck.owner)) throw new GameError('Pick a deck first');
  const check = checkDeck(deck, MODES[modeId], db);
  if (!check.ok) throw new GameError(`That deck isn't legal for ${MODES[modeId].name}: ${check.errors[0]}`);
  if (customRefs(deck).length) throw new GameError('That deck has custom cards, which are for tables with friends');
  const hand = byHandCards(deck, db);
  if (hand.length) throw new GameError(`${hand.slice(0, 3).join(', ')}${hand.length > 3 ? ` and ${hand.length - 3} more` : ''} ${hand.length === 1 ? 'is' : 'are'} played by hand, so that deck is for tables with friends`);
  return { mode: modeId, deck: deck.id };
}
function tellQueue() {
  for (const e of queue.all()) send(e.ws, { type: 'queued', mode: e.mode, deck: e.deck, waiting: queue.count(e.mode), wants: sizesOf(e.mode).ideal, for: Date.now() - e.at });
}
function matchUp() {
  for (const group of queue.take()) {
    // A deck may have changed, or a page closed, while they waited: those leave, the others wait on in their places.
    const ok = group.filter((e) => {
      if (e.ws.readyState !== e.ws.OPEN) return false;
      try { queueDeck(e.account, e.mode, e.deck); return true; } catch (x) { send(e.ws, { type: 'unqueued' }); send(e.ws, { type: 'error', message: x.message }); return false; }
    });
    if (ok.length < group.length) { for (const e of ok) queue.add(e); continue; }
    try { seatMatch(group); } catch (e) {
      console.error('could not start a matched game:', e);
      for (const x of group) { send(x.ws, { type: 'unqueued' }); send(x.ws, { type: 'error', message: 'That game could not start: try again' }); }
    }
  }
  tellQueue();
}
const FIND_CLOCK = Number(process.env.FIND_CLOCK || 0); // seconds, for the tests
function seatMatch(group) {
  let code = randomCode();
  while (games.has(code)) code = randomCode();
  const game = new Game(code, { db });
  game.matched = true;
  game.setOption('mode', group[0].mode);
  game.setOption('sandbox', false);
  game.setOption('seats', group.length);
  game.options.turnClock = FIND_CLOCK || (group[0].mode === 'commander' ? 180 : 120);
  const decks = {}, seats = group.map((e) => {
    const p = seat(game.addPlayer(e.name, { account: e.account })), deck = getDeck(e.deck);
    game.chooseDeck(p.id, deck); game.setReady(p.id, true);
    decks[p.id] = withSleeve(deck, p, true);
    p.connected = true;
    return p;
  });
  game.start(decks, { db, choose: true });
  recordStart(game);
  const entry = newEntry(game);
  games.set(code, entry);
  persist(entry);
  group.forEach((e, i) => { send(e.ws, { type: 'matched', code }); attach(e.ws, entry, seats[i]); });
}
setInterval(() => { if (queue.all().length) matchUp(); }, Number(process.env.QUEUE_TICK || 3000)).unref();

function hostOnly(entry, ws, what) { if ((entry.game.hostId || entry.game.players[0]?.id) !== ws.playerId) throw new GameError(`Only the table's host can ${what}`); }
function gameOf(ws) { const e = games.get(ws.gameCode); if (!e) throw new GameError('Not in a game'); return e; }

wss.on('connection', (ws, req) => {
  const who = req.who;
  ws.viewer = who.player?.id || `spectator@${clientIp(req)}`; // whose sockets these are (the spectator cap)
  const msgLimit = rateLimiter(50, 1000);
  let warned = false;
  send(ws, { type: 'build', id: BUILD });
  // A protocol error (an oversized or malformed frame) closes this socket; unhandled, it would
  // take the whole server down.
  ws.on('error', (e) => { console.warn(`socket error (${who.player?.id || 'spectator'}): ${e.message}`); ws.terminate(); });
  ws.on('message', (raw) => {
    if (!msgLimit.allow('m')) { if (!warned) { warned = true; send(ws, { type: 'error', message: 'Slow down: too many messages' }); } return; }
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    try {
      const name = who.player?.name || 'Spectator';
      switch (msg.type) {
        case 'create': {
          if (who.spectator) throw new GameError('Spectators can only watch');
          roomForTable(who.player.id);
          queue.remove(who.player.id);
          let code = randomCode();
          while (games.has(code)) code = randomCode();
          const entry = newEntry(new Game(code, { db }));
          games.set(code, entry);
          const host = seat(entry.game.addPlayer(name, { account: who.player.id }));
          // the settings this host chose last time; one that no longer fits is left at its default
          for (const [k, v] of Object.entries({ ...readLobby(who.player.id), ...(msg.visibility && { visibility: msg.visibility }) })) { try { entry.game.setOption(k, v); } catch { /* the default stands */ } }
          attach(ws, entry, host);
          break;
        }
        case 'practice': { // a practice game: me against a bot, fixed decks, I play first, the coach's tips on
          if (who.spectator) throw new GameError('Spectators can only watch');
          roomForTable(who.player.id, 2); // the one being left may still be counted
          queue.remove(who.player.id);
          const decks = practiceDecks(db);
          // Out of a practice game into another (Try again, Next lesson): the old one has nobody else in
          // it, so it goes for good instead of waiting to be cleaned up.
          const old = games.get(ws.gameCode);
          if (old?.game.practice && old.game.playerById(ws.playerId) && !old.game.players.some((x) => !x.bot && x.id !== ws.playerId)) {
            detach(ws); ws.gameCode = null;
            discardIfEmpty(old);
          }
          let code = randomCode();
          while (games.has(code)) code = randomCode();
          const game = new Game(code, { db });
          game.practice = true;
          const p = seat(game.addPlayer(name, { account: who.player.id }));
          const bot = game.addPlayer('Practice bot', { bot: true });
          game.setOption('responseWindow', msg.tutorial ? 8 : 6); // a little longer to read what's on the stack
          game.chooseDeck(p.id, decks.you); game.setReady(p.id, true);
          game.chooseDeck(bot.id, decks.bot); game.setReady(bot.id, true);
          // A lesson (msg.lesson, public/lesson-data.js): a board set up for one idea instead of a whole game.
          const lesson = typeof msg.lesson === 'string' ? lessonById(msg.lesson) : null;
          if (msg.lesson && !lesson) throw new GameError('No such lesson');
          const trying = msg.card ? db.get(msg.card) : null;
          if (msg.card && !trying?.custom) throw new GameError('No such card');
          if (trying) {
            game.start({}, { db, first: p.id });
            game.tryout = true;
            setupTrial(game, db, trying, { you: p.id, bot: bot.id });
          } else if (lesson) {
            game.start({}, { db, first: lessonFirst(lesson, { you: p.id, bot: bot.id }) });
            setupLesson(game, db, lesson, { you: p.id, bot: bot.id });
          } else if (msg.tutorial) { // the guided Tutorial game (public/guide-data.js): a whole game from a set start
            game.start({}, { db, first: p.id });
            setupTutorial(game, db, TUTORIAL, { you: p.id, bot: bot.id });
          } else game.start({ [p.id]: decks.you, [bot.id]: decks.bot }, { db, first: p.id });
          const entry = newEntry(game);
          games.set(code, entry);
          persist(entry);
          attach(ws, entry, p);
          break;
        }
        case 'join': {
          const code = (typeof msg.code === 'string' ? msg.code : '').toUpperCase().trim().slice(0, 8);
          let entry = games.get(code);
          if (!entry) { // a game saved before a restart, or closed while everyone was away
            const saved = loadGame(code, { db });
            if (saved) games.set(code, entry = { ...newEntry(saved), waiting: true });
          }
          const host = entry && sight.hostOf(entry.game), mySeat = entry && who.player && entry.game.players.some((x) => x.account === who.player.id);
          if (!entry || (host && who.player && !mySeat && social.blockedBetween(who.player.id, host))) {
            if (!codeLimit.allow(ws.viewer)) throw new GameError('Too many wrong codes: wait a minute');
            throw Object.assign(new GameError(`No game with code ${code}`), { gone: code });
          }
          const token = typeof msg.token === 'string' ? msg.token : null;
          const kicked = (token && entry.kicked.has(token)) || (who.player && entry.kicked.has(`account:${who.player.id}`));
          if (kicked && entry.game.phase === 'lobby' && !msg.spectate) throw Object.assign(new GameError('You were removed from this game by the host'), { gone: code });
          let p = token ? entry.game.players.find((x) => x.token === token) : null;
          if (p && p.account && p.account !== who.player?.id) p = null; // a seat token works only for the account that sat there
          p ||= who.player ? entry.game.players.find((x) => x.account === who.player.id) : null; // your seat, from another tab
          // A full lobby (four seats) can still be watched.
          const full = !p && entry.game.phase === 'lobby' && (inProgress(entry.game) || entry.game.players.length >= entry.game.seatLimit()); // a match keeps its seats
          if (!p && (msg.spectate || who.spectator || kicked || full || entry.game.phase !== 'lobby')) {
            if (!anyoneHere(entry) && !entry.waiting) throw new GameError('Everyone has left that game');
            attachSpectator(ws, entry, full && !msg.spectate ? 'That table is full: you are watching it' : null);
            break;
          }
          if (!p) p = seat(entry.game.addPlayer(name, { account: who.player.id }));
          if (who.player) queue.remove(who.player.id);
          attach(ws, entry, p);
          break;
        }
        case 'queue': { // "Find a game": { mode, deck }. Answers 'queued', then the table itself ('joined') once there are enough
          if (who.spectator) throw new GameError('Spectators can only watch');
          const { mode, deck } = queueDeck(who.player.id, msg.mode, msg.deck);
          if ([...games.values()].some((e) => ['mulligan', 'playing'].includes(e.game.phase) && !e.game.practice && e.game.players.some((x) => x.account === who.player.id && x.connected && !x.lost))) throw new GameError('You are in a game: finish it first');
          queue.add({ account: who.player.id, name, mode, deck, ws, at: Date.now() });
          matchUp();
          break;
        }
        case 'unqueue': if (who.player && queue.get(who.player.id)?.ws === ws) { queue.remove(who.player.id); tellQueue(); } send(ws, { type: 'unqueued' }); break;
        case 'invite': { // a friend, to this table: it shows on their list
          const entry = gameOf(ws), me = entry.game.playerById(ws.playerId)?.account;
          if (!me) throw new GameError('Only players at the table can invite');
          const them = String(msg.player || '');
          if (!social.areFriends(me, them)) throw new GameError('You can only invite friends');
          const host = sight.hostOf(entry.game);
          if (host && social.blockedBetween(host, them)) throw new GameError('They can’t join this table');
          if (!inviteLimit.allow(me)) throw new GameError('That is a lot of invites: wait a minute');
          (entry.invited ||= new Set()).add(them);
          for (const c of wss.clients) if (c.viewer === them) send(c, { type: 'invited', code: entry.game.code, from: name, fromId: me, mode: entry.game.mode.name, seated: entry.game.players.length, seats: entry.game.seatCount() });
          send(ws, { type: 'inviteSent', player: them, online: isOnline(them) });
          break;
        }
        case 'option': {
          const entry = gameOf(ws);
          hostOnly(entry, ws, 'change the settings');
          entry.game.setOption(String(msg.key), msg.value);
          { const me = entry.game.playerById(ws.playerId); if (me?.account) saveLobby(me.account, entry.game.options); } // kept for their next table
          if ((msg.key === 'sandbox' && !msg.value) || (msg.key === 'approvedOnly' && msg.value)) for (const p of entry.game.players) { // a deck this rules out is put down
            const deck = !p.bot && p.deck && findDeck(p.deck);
            if (deck && !deckCheck(deck, entry.game).ok) entry.game.chooseDeck(p.id, null);
          }
          // A bot stays ready across a mode change: same deck if still legal, else another one.
          for (const p of entry.game.players) {
            if (!p.bot) continue;
            const deck = p.deck && findDeck(p.deck);
            try { seatBot(entry.game, p, deck && deckCheck(deck, entry.game).ok ? p.deck : null); } catch {
              // No deck is legal in this mode: the bot drops its old one and isn't ready until one is.
              entry.game.chooseDeck(p.id, null);
            }
          }
          broadcast(entry);
          break;
        }
        case 'addBot': {
          const entry = gameOf(ws);
          const { game } = entry;
          hostOnly(entry, ws, 'add bots');
          if (game.phase !== 'lobby') throw new GameError('Bots can only join before the game starts');
          if (game.players.length >= Math.min(game.mode.maxPlayers, game.seatLimit())) throw new GameError(game.options.seats != null ? 'No open seat: add one first' : `${game.mode.name} has no open seat`);
          let n = 1;
          while (game.players.some((x) => x.name === `Bot ${n}`)) n++;
          const p = game.addPlayer(`Bot ${n}`, { bot: true });
          p.botLevel = 'medium'; p.botStyle = 'balanced'; p.autoName = p.name;
          try { seatBot(game, p, msg.deck || null); } catch (e) { game.removePlayer(p.id, 'could not sit down'); throw e; }
          broadcast(entry);
          break;
        }
        case 'botSettings': { // the host sets a bot's difficulty and personality
          const entry = gameOf(ws);
          const { game } = entry;
          hostOnly(entry, ws, "change a bot's settings");
          const p = game.playerById(msg.playerId);
          if (!p?.bot) throw new GameError('No such bot');
          if (game.phase !== 'lobby') throw new GameError('Bots are set once the game starts');
          if (msg.level != null) { if (!BOT_LEVELS[msg.level]) throw new GameError('No such difficulty'); p.botLevel = msg.level; }
          if (msg.style != null) {
            if (!BOT_STYLES[msg.style]) throw new GameError('No such personality');
            p.botStyle = msg.style;
            if (p.name === p.autoName) { // still its own name: take the personality's, kept unique
              const base = BOT_STYLES[msg.style].name;
              let name = base, n = 2;
              while (game.players.some((x) => x !== p && x.name === name)) name = `${base} ${n++}`;
              p.name = p.autoName = name;
            }
          }
          broadcast(entry);
          break;
        }
        case 'botDeck': { // the host picks a bot's deck
          const entry = gameOf(ws);
          const { game } = entry;
          hostOnly(entry, ws, "pick a bot's deck");
          const p = game.playerById(msg.playerId);
          if (!p?.bot) throw new GameError('No such bot');
          if (game.phase !== 'lobby') throw new GameError('Decks are fixed once the game starts');
          seatBot(game, p, String(msg.id || ''));
          broadcast(entry);
          break;
        }
        case 'deck': { // pick the deck you'll bring
          const entry = gameOf(ws);
          if (isSpectator(ws.playerId)) throw new GameError('You are watching this game');
          const deck = getDeck(String(msg.id || ''));
          if (!deck || !sight.seesOwned(who.player?.id, deck.owner)) throw new GameError('No such deck');
          const check = deckCheck(deck, entry.game);
          if (!check.ok) throw new GameError(`That deck isn't legal for ${entry.game.mode.name}: ${check.errors[0]}`);
          entry.game.chooseDeck(ws.playerId, deck);
          broadcast(entry);
          break;
        }
        case 'start': {
          const entry = gameOf(ws);
          hostOnly(entry, ws, 'start');
          // After a rematch someone may have left: don't deal them in.
          const away = entry.game.players.filter((p) => !p.bot && !p.connected);
          if (away.length) throw new GameError(`${away.map((p) => p.name).join(' and ')} ${away.length === 1 ? 'is' : 'are'} not at the table: wait for them, or remove them`);
          const decks = {};
          // Between the games of a match the lists are the match's own (match.js): sideboarded, whatever the library says now.
          for (const p of inProgress(entry.game) ? [] : entry.game.players) {
            const deck = p.deck && findDeck(p.deck);
            if (!deck) throw new GameError(`${p.name}'s deck is gone: pick another`);
            // Checked again: the deck may have been edited, or the mode changed, since it was picked (a rematch keeps decks).
            const check = deckCheck(deck, entry.game);
            if (!check.ok) throw new GameError(`${p.name}'s deck isn't legal for ${entry.game.mode.name}: ${check.errors[0]}`);
            decks[p.id] = withSleeve(deck, p, sight.strangers(entry.game));
          }
          if (!inProgress(entry.game)) {
            markApprovals(entry.game);
            const playtest = entry.game.players.some((p) => p.unapproved), wait = playtest ? entry.game.players.filter((p) => !p.bot && !p.allowUnapproved) : [];
            if (wait.length) throw new GameError(`Waiting for ${wait.map((p) => p.name).join(' and ')} to allow unapproved decks`);
            entry.game.playtest = playtest;
          }
          entry.game.start(decks, { db, choose: true });
          recordStart(entry.game); // one play for each seat's deck (deck-plays-store.js)
          persist(entry);
          broadcast(entry);
          break;
        }
        case 'kick': {
          const entry = gameOf(ws);
          const { game } = entry;
          if (game.phase !== 'lobby') throw new GameError('Players can only be removed before the game starts');
          hostOnly(entry, ws, 'remove players');
          const target = game.playerById(msg.playerId);
          if (!target || target.id === ws.playerId) throw new GameError('No such player');
          entry.kicked.add(target.token);
          if (target.account) entry.kicked.add(`account:${target.account}`); // rejoining from a fresh tab doesn't undo it
          for (const sock of entry.sockets.get(target.id) || []) { send(sock, { type: 'kicked', code: game.code }); sock.gameCode = null; sock.playerId = null; }
          entry.sockets.delete(target.id);
          game.removePlayer(target.id, 'was removed by the host');
          broadcast(entry);
          break;
        }
        case 'action': {
          const entry = gameOf(ws);
          if (isSpectator(ws.playerId)) throw new GameError('You are watching this game');
          entry.lastActivity = Date.now();
          const { game } = entry;
          const before = `${game.phase}:${game.turn?.number}`;
          trace(entry, { pid: ws.playerId, action: msg.action || {} }, () => game.act(ws.playerId, msg.action || {}));
          if (msg.action?.type === 'stops') { // your stops come with you to the next game
            const me = game.playerById(ws.playerId);
            if (me?.account && !me.bot && ['mine', 'theirs', 'full', 'skip'].some((k) => k in msg.action)) saveStops(me.account, stopsOf(me));
          }
          if (`${game.phase}:${game.turn?.number}` !== before) { // a new turn, game over, or a rematch
            if (game.phase === 'lobby' && !inProgress(game)) deleteGame(game.code); else persist(entry);
          } else if (game.phase === 'lobby') { if (inProgress(game)) persist(entry); else deleteGame(game.code); } // sideboarding, or the match called off
          broadcast(entry);
          break;
        }
        case 'looks': { // my card art changed mid-game: my cards show it now (saved on my profile already)
          const entry = gameOf(ws);
          const me = entry.game.playerById(ws.playerId);
          if (!me?.account || me.bot) break;
          const UUID = /^[0-9a-f-]{36}$/;
          if (!UUID.test(msg.card || '')) break;
          me.art = { ...(me.art || {}) };
          if (UUID.test(msg.print || '')) me.art[msg.card] = msg.print; else delete me.art[msg.card];
          broadcast(entry);
          break;
        }
        case 'report': { // "Report a problem" (reports.js): the game and its last turns, kept on the host's disk
          const entry = gameOf(ws);
          if (isSpectator(ws.playerId)) throw new GameError('Only players at the table can report a problem');
          if (entry.game.phase === 'lobby') throw new GameError('There is no game to report yet');
          if (!reportLimit.allow(ws.playerId)) throw new GameError('That is a lot of reports: wait a minute');
          const name = saveReport(entry, { by: who.player?.name || null, note: msg.note, version: VERSION });
          console.log(`Problem reported by ${who.player?.name} in game ${entry.game.code}: data/reports/${name}`);
          send(ws, { type: 'reported' });
          break;
        }
        case 'leave': {
          const left = isSpectator(ws.playerId) ? null : games.get(ws.gameCode);
          detach(ws); ws.gameCode = null;
          if (left?.game.tryout) discardIfEmpty(left); // a refresh or a dropped connection isn't a leave: that one can be returned to
          break;
        }
        default: break;
      }
    } catch (e) {
      if (e instanceof GameError) send(ws, { type: 'error', message: e.message, ...(e.gone && { gone: e.gone }) });
      else { console.error(e); const g = games.get(ws.gameCode); if (g) autoReport(g, e); send(ws, { type: 'error', message: 'Server error: ' + e.message }); }
    }
  });
  ws.on('close', () => { if (who.player && queue.get(who.player.id)?.ws === ws) { queue.remove(who.player.id); tellQueue(); } detach(ws); });
});

// Purge idle games from memory: a game in progress stays saved on disk and reloads when someone
// rejoins; a finished game nobody has touched for half an hour is closed (its results were recorded).
const IDLE_MS = 6 * 3600 * 1000;
const ENDED_IDLE_MS = 30 * 60 * 1000;
function purgeIdle(now = Date.now()) {
  for (const [code, e] of games) {
    if (e.game.phase === 'ended' && e.lastActivity < now - ENDED_IDLE_MS) closeGame(e);
    else if (e.lastActivity < now - IDLE_MS && e.sockets.size === 0 && !inProgress(e.game)) { // one in progress waits for dropEmpty, so it stays on the open-games list
      persist(e); games.delete(code); }
  }
}
setInterval(purgeIdle, 600000).unref();

// A game nobody has been in for a while (bots don't count; emptyLimit: a day under way, else ten minutes) is removed, its save too: it leaves
// the open-games list and can't be rejoined.
function dropEmpty(now = Date.now()) {
  for (const e of [...games.values()]) {
    if (anyoneHere(e)) { e.emptySince = null; continue; }
    e.emptySince ||= now;
    const limit = emptyLimit(e.game);
    if (now - e.emptySince < limit) continue;
    console.log(`Removed game ${e.game.code}: nobody has been in it for ${limit >= 3600000 ? `${Math.round(limit / 3600000)} hours` : `${Math.round(limit / 60000)} minutes`}.`);
    closeGame(e);
    deleteGame(e.game.code);
  }
}
setInterval(dropEmpty, Math.max(250, Math.min(30000, EMPTY_MS / 4, EMPTY_PLAYING_MS / 4))).unref();

// Save every game in progress on the way down, so a restart resumes mid-turn.
function shutdown() {
  for (const e of games.values()) if (inProgress(e.game)) persist(e);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Card data: refresh from Scryfall weekly (and on first start) unless the host turned it off.
function maybeRefresh() {
  if (!config.scryfall.autoRefresh || !needsImport(DATA_DIR, db.meta.schema)) return;
  console.log('Scryfall data is missing, incomplete, over a week old or in an older format: refreshing in the background…');
  refreshCards().catch((e) => console.error('Scryfall import failed:', e.message));
}
setTimeout(maybeRefresh, 2000).unref();
setTimeout(() => warmUp(db), 3000).unref();
setTimeout(() => fan.warm().catch((e) => console.error('Cards for Play:', e)), 500).unref();
setInterval(maybeRefresh, 12 * 3600 * 1000).unref();

server.listen(PORT, HOST, () => {
  if (config.signup === 'invite' && !accounts.size) console.log(`Nobody has an account yet. Make yours first, with this invite code: ${invites.first()}  (the first account is the host's)`);
  startBackups({ dataDir: DATA_DIR, dir: config.backupDir });
  const ifaces = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`MTG table listening on http://localhost:${PORT}  (${db.size} cards indexed, ${accounts.size} accounts)`);
  // Only this PC can reach it: a web server in front (Caddy, docs/https.md) lets friends in, at its own address.
  const behindProxy = /^(127\.|::1$|localhost$)/.test(HOST);
  if (behindProxy) console.log('  Private to this PC. Friends join on the https address (docs/https.md).');
  else {
    for (const ip of ifaces) console.log(`  LAN: http://${ip}:${PORT}`);
    console.log(`  To play over the internet, set up HTTPS first (docs/https.md): without it, passwords travel as plain text.`);
    // The public address (asks api.ipify.org once; PUBLIC_IP=0 turns it off)
    if (process.env.PUBLIC_IP !== '0') {
      fetch('https://api.ipify.org', { signal: AbortSignal.timeout(4000) }).then((r) => r.text()).then((ip) => {
        if (/^[\d.]+$|^[\da-f:]+$/i.test(ip.trim())) console.log(`  Public, unencrypted: http://${ip.trim()}:${PORT}   (needs TCP port ${PORT} forwarded on your router)`);
      }).catch(() => console.log('  Public IP: could not look it up (offline?)'));
    }
  }
  // New deck lists from a pull: import them without a manual step (skipped while the card index is empty).
  if (db.size && process.env.LIBRARY_SYNC !== '0') syncLibrary({ dataDir: DATA_DIR }).catch((e) => console.error('Library sync failed:', e.message));
});
