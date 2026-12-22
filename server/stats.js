// The fuller numbers on a player's profile (profiles-store.js), built up one finished game at a time. Pure.
//   stats = { since, games, wins, turns, ms, spells, lands, damage, drawn, gained, countersTried, countersWon, countersLost, mulligans,
//     colours: { W: n … }, cards: { [name]: { card, played, games, wins, damage, drawn, removed, countered } },
//     vs: { [account | 'bots']: { name, games, wins, losses } }, seat: { play: { games, wins }, draw: { games, wins } },
//     ends: { won: { reason: n }, lost: { reason: n } }, days: { 'YYYY-MM-DD': { games, wins } }, streak: { now, best, worst },
//     feats: { [id]: { at, deck, turn } } (the first time: game/feats.js, public/achievements.js),
//     best: { hit, damage, spells, drawn, life, quick, long, close, comeback… : { n, at, deck, … } } }
// `streak.now` is above 0 in wins, below in losses. Practice games are left out.
const MAX_CARDS = 600, MAX_DAYS = 400;
const SUMS = ['spells', 'lands', 'damage', 'drawn', 'gained', 'countersTried', 'countersWon', 'countersLost'];
const CARD = ['played', 'damage', 'drawn', 'removed', 'countered'];
const own = (o, k) => Object.hasOwn(o, k) && k !== '__proto__';
const add = (o, k, won) => { const x = own(o, k) ? o[k] : (o[k] = { games: 0, wins: 0 }); x.games++; if (won) x.wins++; return x; };
// a day by the host's clock: a game night past midnight belongs to the day it ended
const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const blankStats = (at) => ({ since: at, games: 0, wins: 0, turns: 0, ms: 0, ...Object.fromEntries(SUMS.map((k) => [k, 0])), mulligans: 0, colours: {}, cards: {}, vs: {}, seat: {}, ends: { won: {}, lost: {} }, days: {}, streak: { now: 0, best: 0, worst: 0 }, best: {}, feats: {} });

// Stats as they were saved, with anything missing or of the wrong kind put right (an older version, a file edited by hand).
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function cleanStats(s, at = null) {
  const b = blankStats(at), out = { ...b, ...(isObj(s) ? s : {}) };
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') { if (!Number.isFinite(out[k])) out[k] = 0; }
    else if (isObj(v)) out[k] = isObj(out[k]) ? { ...v, ...out[k] } : v;
  }
  for (const k of ['won', 'lost']) if (!isObj(out.ends[k])) out.ends[k] = {};
  for (const k of ['now', 'best', 'worst']) if (!Number.isFinite(out.streak[k])) out.streak[k] = 0;
  for (const k of ['cards', 'vs', 'seat', 'days', 'best', 'feats']) for (const [n, v] of Object.entries(out[k])) if (!isObj(v)) delete out[k][n];
  return out;
}

export function applyStats(prof, o, at) {
  const s = (prof.stats = cleanStats(prof.stats, at));
  s.games++; if (o.won) s.wins++;
  s.turns += o.turns || 0; s.ms += o.ms || 0; s.mulligans += o.mulligans || 0;
  const t = o.tally || { cards: {}, colours: {} };
  for (const k of SUMS) s[k] += t[k] || 0;
  for (const [c, n] of Object.entries(t.colours || {})) s.colours[c] = (s.colours[c] || 0) + n;
  for (const [name, c] of Object.entries(t.cards || {})) {
    if (name === '__proto__') continue;
    const x = own(s.cards, name) ? s.cards[name] : (s.cards[name] = { card: c.card, games: 0, wins: 0, ...Object.fromEntries(CARD.map((k) => [k, 0])) });
    if (c.card) x.card = c.card;
    x.games++; if (o.won) x.wins++;
    for (const k of CARD) x[k] += c[k] || 0;
  }
  const names = Object.keys(s.cards);
  if (names.length > MAX_CARDS) for (const n of names.sort((a, b) => s.cards[a].played - s.cards[b].played || s.cards[a].damage - s.cards[b].damage).slice(0, names.length - MAX_CARDS)) delete s.cards[n];
  // rivals: once each, however many bots there were
  const seen = new Set();
  for (const x of o.others) {
    if (x.id && x.id === o.account) continue; // the same player in two seats is no rival of theirs
    const id = x.bot || !x.id ? 'bots' : x.id;
    if (seen.has(id) || (id === 'bots' && !x.bot)) continue; // a guest without an account is nobody in particular
    seen.add(id);
    const v = own(s.vs, id) ? s.vs[id] : (s.vs[id] = { name: null, games: 0, wins: 0, losses: 0 });
    v.name = id === 'bots' ? 'Bots' : x.name; v.games++;
    if (o.won) v.wins++;
    if (o.others.some((y) => y.won && (id === 'bots' ? y.bot : y.id === id))) v.losses++;
  }
  if (o.first != null) add(s.seat, o.first ? 'play' : 'draw', o.won);
  if (o.won && o.beat) s.ends.won[o.beat] = (s.ends.won[o.beat] || 0) + 1;
  if (!o.won && o.lossReason) s.ends.lost[o.lossReason] = (s.ends.lost[o.lossReason] || 0) + 1;
  add(s.days, dayOf(at), o.won);
  const days = Object.keys(s.days).sort();
  for (const d of days.slice(0, Math.max(0, days.length - MAX_DAYS))) delete s.days[d];
  if (o.won && s.streak.now <= -5) s.streak.bounced = true; // the Bounce Back achievement
  if (!o.drawn) s.streak.now = o.won ? Math.max(0, s.streak.now) + 1 : Math.min(0, s.streak.now) - 1;
  s.streak.best = Math.max(s.streak.best, s.streak.now);
  s.streak.worst = Math.min(s.streak.worst, s.streak.now);
  for (const [id, turn] of Object.entries(t.feats || {})) if (!own(s.feats, id) && id !== '__proto__') s.feats[id] = { at, deck: o.deckName || null, turn };
  const hour = new Date(at).getHours(); // the host's clock
  if (hour >= 2 && hour < 5 && o.turns > 1) s.feats['night-shift'] ||= { at, deck: o.deckName || null, turn: o.turns };
  // personal bests
  const put = (k, n, less, extra) => { if (n == null || !Number.isFinite(n)) return; const b = s.best[k]; if (!b || (less ? n < b.n : n > b.n)) s.best[k] = { n, at, deck: o.deckName || null, ...extra }; };
  if (t.big) put('hit', t.big.n, false, { card: t.big.card, name: t.big.name });
  for (const k of ['damage', 'spells', 'drawn']) if (t[k]) put(k, t[k], false);
  if (t.topLife) put('life', t.topLife, false);
  if (o.turns > 1) put('long', o.turns, false);
  if (o.won && o.turns > 1) put('quick', o.turns, true);
  if (o.won && o.life > 0) put('close', o.life, true);
  return s;
}
