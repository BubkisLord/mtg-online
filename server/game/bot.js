// A rudimentary bot: a rules-only player that decides from its own view, stateFor(pid), exactly
// what a client would see, and sends only the intents the table UI sends: keep, play a land, cast
// (auto-paid, auto-targeted), attack, block, Counter, pass, Next step, discard to seven. It never
// uses a sandbox tool. The server seats it (index.js runs it on a timer); the whole-game tests drive
// it directly (test/driver.js).
//
// What these rules leave in hand it tries out on a copy of the game first, and casts if that helps (bot-try.js).
//
// Its plan is simple: keep any hand, play a land, cast its biggest creature, aim removal and burn at
// the opponent's biggest creature (or their face), pump its own, draw cards, equip, counter the
// opponent's spells when it can, attack where no blocker eats the attacker, block to survive or trade
// (or chump when the attack would kill it), pump whoever a trick or its own ability wins a fight for, keep
// creatures with flash for an opponent's turn, and discard lands first at cleanup. Choices: an optional
// one ("you may", "up to") takes its own things, a forced one the opponent's.
//
//   decide(game, pid, rng) -> an action, or null (nothing to do: waiting on someone else)
//
// Difficulty (p.botLevel) and personality (p.botStyle) shape every choice (BOT_LEVELS, BOT_STYLES):
//   easy    keeps any hand, misreads threats, aims at random now and then, forgets attacks, never trades,
//           throws its tricks away before combat and flashes nothing in
//   medium  the full threat maths: focus, lethal checks, crack-back safety, value-based removal and blocks
//   hard    as medium, plus mulligans bad hands, double-blocks, counters only what matters, and sends
//           burn at the face when its hand has the reach to finish someone
// A personality weights the maths: how hard it attacks, how much it holds back, grudges, picking off the
// weakest, how readily it trades, how picky it is with removal; a chaotic one throws in surprises.
// It also talks a little (flavour()): a line in the log now and then, in its own voice.
import { counterPT } from '../../public/counters.js';
import { characteristics } from './layers.js';
import { scriptFor, targetedParts } from './effects.js';
import { slotTargets } from './targets.js';
import { paymentFor } from './mana.js';
import { tryOut } from './bot-try.js';
import { driverOf, seatOf } from './effects-widen10.js';

const typeOf = (st, o) => {
  if (o?.live?.type) return o.live.type; // what it is now (an Aura can make a creature a Treasure: Minimus Containment)
  const c = o && st.cards[o.card];
  return c ? (c.faces?.[o.face || 0]?.type || c.type || '') : (o?.token?.types || ''); // a token has no card: its own type line
};
const isCreature = (st, o) => /\bCreature\b/.test(typeOf(st, o));
const isLand = (st, o) => /\bLand\b/.test(typeOf(st, o)) && !isCreature(st, o);
const num = (v) => (/^-?\d+$/.test(String(v)) ? Number(v) : 0);
function pt(st, o) {
  if (o.live?.power != null) return [num(o.live.power), num(o.live.toughness)];
  const c = st.cards[o.card];
  const base = o.temp?.pt || c?.faces?.[o.face || 0]?.pt || c?.pt || [0, 0];
  const [dp, dt] = counterPT(o.counters);
  return [num(base[0]) + dp, num(base[1]) + dt];
}
const keywords = (st, o) => (o.live?.keywords || [...(st.cards[o.card]?.keywords || []), ...(o.temp?.keywords || [])]).map((k) => k.toLowerCase());
const textOf = (st, o) => { const c = o && st.cards[o.card]; return c ? (c.faces?.[o.face || 0]?.text || c.text || '') : ''; };
// A spell that helps what it targets (a pump, counters): aimed at its own creature.
const helps = (text) => /\+1\/\+1 counter|gets \+\d|gains? (flying|hexproof|indestructible)/i.test(text) && !/deals? \d+ damage|destroy|exile/i.test(text);
const has = (st, o, k) => keywords(st, o).includes(k);
const mv = (st, o) => st.cards[o.card]?.mv ?? 0;

const battlefield = (st, pid) => st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o && o.controller === pid);

function canAttack(st, o) {
  return isCreature(st, o) && !o.tapped && !o.attacking && !o.live?.attackBlocked && !has(st, o, 'defender') && !has(st, o, 'cantattack') && (!o.summoningSick || has(st, o, 'haste'));
}
// May it attack this player? ("unless defending player controls an Island")
const mayHit = (o, q) => !o.live?.attackOnly || o.live.attackOnly.includes(q);
// How many creatures it takes to block it.
const crowd = (st, o) => (/can't be blocked except by three or more creatures/.test(st.cards[o.card]?.text || o.token?.text || '') ? 3 : has(st, o, 'menace') ? 2 : 1);
// Could this creature block that attacker? (flying needs flying or reach)
// (fear: artifact or black; intimidate: artifact or a shared colour; can't be blocked at all)
const colors = (st, o) => st.cards[o.card]?.colors || o.token?.colors || [];
const isArtifact = (st, o) => /\bArtifact\b/.test(o.live?.type || typeOf(st, o));
const canBlock = (st, b, atk) => isCreature(st, b) && !b.tapped && !has(st, b, 'cantblock') && !has(st, atk, 'unblockable')
  && (!has(st, atk, 'flying') || has(st, b, 'flying') || has(st, b, 'reach'))
  && (!has(st, atk, 'fear') || isArtifact(st, b) || colors(st, b).includes('B'))
  && (!has(st, atk, 'intimidate') || isArtifact(st, b) || colors(st, b).some((x) => colors(st, atk).includes(x)))
  && (!has(st, atk, 'skulk') || pt(st, b)[0] <= pt(st, atk)[0]);



// ---- Difficulty and personality ---------------------------------------------------------------
export const BOT_LEVELS = {
  easy: { label: 'Easy', blurb: 'Plays its cards, but misjudges threats, wastes removal, forgets attacks and never trades.' },
  medium: { label: 'Medium', blurb: 'Goes for whoever is ahead, finishes off anyone it can, keeps blockers back and aims removal well.' },
  hard: { label: 'Hard', blurb: 'All of that, plus mulligans, double blocks, saves counters for what matters and burns you out.' },
};
// aggression: 0 attacks only where nothing can kill the attacker … 1 swings into trades and with cheap bodies
// keepHome: how much life it guards against the crack-back · trade: how readily it trades in a block
// grudge, low, board: threat weights (attacks on it; an opponent close to dying, for a style that picks on the weak; an opponent's board)
// removalMin: the least an opposing permanent must be worth to spend removal on it · chaos: random picks
export const BOT_STYLES = {
  balanced: { label: 'Balanced', name: 'Bot', blurb: 'Plays the board as it finds it.', aggression: 0.5, keepHome: 1, trade: 0.5, grudge: 2, low: 0, board: 1, removalMin: 5, chaos: 0 },
  aggro: { label: 'Aggressive', name: 'Brakka', blurb: 'Attacks every turn, trades happily, goes for the throat.', aggression: 1, keepHome: 0.5, trade: 0.9, grudge: 1.5, low: 4, board: 0.8, removalMin: 3, chaos: 0 },
  control: { label: 'Controlling', name: 'Vesna', blurb: 'Holds back, blocks well, saves removal for real threats.', aggression: 0.15, keepHome: 1.6, trade: 0.3, grudge: 1.5, low: 0, board: 1.3, removalMin: 7, chaos: 0 },
  vengeful: { label: 'Vengeful', name: 'Grudd', blurb: 'Never forgets who hit it, and hits them back.', aggression: 0.6, keepHome: 0.9, trade: 0.6, grudge: 6, low: 0, board: 0.7, removalMin: 4, chaos: 0 },
  opportunist: { label: 'Opportunist', name: 'Sly', blurb: 'Picks on whoever is weakest and finishes them off.', aggression: 0.6, keepHome: 1, trade: 0.4, grudge: 1, low: 30, board: 0.5, removalMin: 5, chaos: 0 },
  chaotic: { label: 'Chaotic', name: 'Pip', blurb: 'Unpredictable: random targets, wild attacks, odd choices.', aggression: 0.8, keepHome: 0.6, trade: 0.7, grudge: 2, low: 0, board: 1, removalMin: 3, chaos: 0.35 },
};
let P = { level: 'medium', styleKey: 'balanced', ...BOT_STYLES.balanced }; // this decision's profile (set in decide)
let ROLL = () => 0.5; // this decision's dice: the same answer for the same question all step
export function profileOf(game, pid) {
  const p = game.playerById?.(pid);
  const level = BOT_LEVELS[p?.botLevel] ? p.botLevel : 'medium';
  const style = BOT_STYLES[p?.botStyle] ? p.botStyle : 'balanced';
  return { level, styleKey: style, ...BOT_STYLES[style] };
}
// A stable pseudo-random number per question and step: the server's check and its act agree, and so do replays.
function dice(game, pid) {
  const base = `${pid}:${game.turn?.number ?? 0}:${game.turn?.step ?? ''}`;
  return (key) => {
    let h = 2166136261;
    for (const ch of `${base}:${key}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return ((h >>> 0) % 10000) / 10000;
  };
}
const easy = () => P.level === 'easy';
const hard = () => P.level === 'hard';

// ---- Who and what to aim at ----------------------------------------------------------------
// worth: how much a permanent matters (a creature's stats and keywords, a planeswalker's loyalty,
// a commander). threat: how dangerous an opponent is to this bot (how far ahead they are, the damage
// they've sent its way lately, commander damage they've dealt it). The bot
// focuses the biggest threat, finishes anyone it can kill, and keeps blockers home when it must.
const isWalker = (st, o) => /\bPlaneswalker\b/.test(o.live?.type || typeOf(st, o));
const KW = { flying: 2, deathtouch: 2, lifelink: 2, 'double strike': 3, 'first strike': 1, trample: 1, hexproof: 1, indestructible: 2, vigilance: 1, menace: 1, haste: 0.5, ward: 1 };
export function worth(st, o) {
  if (!o) return 0;
  if (isWalker(st, o)) return 6 + 1.5 * (o.counters?.loyalty || 0);
  let v = mv(st, o) * 0.5 + (o.isCommander ? 4 : 0);
  if (isCreature(st, o)) { const [p, t] = pt(st, o); v += p * 2 + t; for (const k of keywords(st, o)) v += KW[k] || 0; }
  else if (!isLand(st, o)) v += o.token ? 1 : 2;
  return v;
}
const MEMORY = new WeakMap(); // game → pid → { grudge: {oppId: n}, turn, seen }
function memoryOf(game, st, pid) {
  if (!MEMORY.has(game)) MEMORY.set(game, {});
  const all = MEMORY.get(game);
  const m = all[pid] ??= { grudge: {}, turn: st.turn?.number, seen: new Set() };
  if (m.turn !== st.turn?.number) { for (const k in m.grudge) m.grudge[k] *= 0.75; m.turn = st.turn?.number; }
  return m;
}
// Attacks on the bot (or its planeswalkers) are remembered against the attacking player.
function remember(st, pid, mem) {
  for (const u of st.zones.battlefield) {
    const o = st.objects[u];
    if (!o || o.attacking !== pid) continue;
    const key = `${st.turn?.number}:${u}`;
    if (mem.seen.has(key)) continue;
    mem.seen.add(key);
    mem.grudge[o.controller] = (mem.grudge[o.controller] || 0) + pt(st, o)[0] + 1;
  }
}
const startLife = (st) => st.mode?.life || 20;
// How far ahead a player is: their board, then their life, lands and hand. The strongest player is the one to stop.
export function strength(st, p) {
  const field = battlefield(st, p.id);
  const board = field.filter((o) => !isLand(st, o)).reduce((n, o) => n + worth(st, o), 0);
  const life = Math.min(2, Math.max(0, p.life) / startLife(st)) * 10;
  return { board, life, rest: field.filter((o) => isLand(st, o)).length + (p.counts?.hand ?? 0) * 0.5 };
}
// How much this bot wants to go for an opponent. Being hurt doesn't make anyone a target (or every bot picks on whoever
// was hit first), except for a style that likes to finish people off (`low`).
export function threat(st, pid, p, mem) {
  const s = strength(st, p);
  const hurt = Math.max(0, (startLife(st) - p.life) / startLife(st));
  const dealt = Object.entries(st.players.find((x) => x.id === pid)?.commanderDamage || {})
    .reduce((n, [cid, d]) => n + (st.objects[cid]?.controller === p.id ? d : 0), 0);
  // attacks on it count, but only a vengeful bot lets them outweigh who is ahead
  const sore = P.grudge * (mem?.grudge[p.id] || 0);
  const t = s.board * P.board + s.life + s.rest + hurt * P.low + (P.grudge >= 5 ? sore : Math.min(sore, 10)) + dealt * 0.8;
  // chaotic: a surprise pick now and then; easy: a rough guess
  const jitter = (P.chaos ? P.chaos * 40 : 0) + (easy() ? 15 : 0);
  // level opponents: each bot picks its own, not all of them the first seat
  return t + ROLL(`threat:${p.id}`) * (jitter || 1);
}
// Far behind whoever is ahead: not worth an attack that could go at someone else, or a creature that could stay home.
function farBehind(st, pid, p) {
  const total = (x) => { const s = strength(st, x); return s.board + s.life + s.rest; };
  const top = Math.max(...opponents(st, pid).map(total));
  return p.life * 2 <= startLife(st) && total(p) * 2 < top;
}
const opponents = (st, pid) => st.players.filter((p) => p.id !== pid && !p.lost);
// who it may attack this combat (not a player whose "pay or you can't attack me" it turned down: Champions of Minas Tirith)
const attackable = (st, pid) => opponents(st, pid).filter((p) => !st.turn?.cantAttackThisCombat?.includes(p.id));
// How much an opponent's thing is worth removing: its worth, more when its controller is the big threat.
function aimer(st, pid, mem) {
  const opps = opponents(st, pid);
  const th = Object.fromEntries(opps.map((p) => [p.id, threat(st, pid, p, mem)]));
  const top = Math.max(1, ...Object.values(th));
  const noise = (easy() ? 0.8 : 0) + P.chaos;
  return (o) => worth(st, o) * (0.5 + 0.8 * ((th[o.controller] ?? 0) / top)) * (noise ? 1 - noise / 2 + noise * ROLL(`aim:${o.uid}`) : 1);
}
const best = (list, score) => list.reduce((b, x) => (b == null || score(x) > score(b) ? x : b), null);
const deathtouch = (st, o) => has(st, o, 'deathtouch');
// Would blocker b kill the attacker and live?
const eats = (st, b, atk) => { const [bp, bt] = pt(st, b), [ap, at] = pt(st, atk); return (bp >= at || deathtouch(st, b)) && bt > ap && !deathtouch(st, atk); };

// A bot concedes a game it is almost certain to lose: checked once it has drawn on its own turn (first
// main phase, nothing on the stack). An opponent's board hits for at least twice its life, it can't race
// (its board is under a third of theirs and well short of their life) and it is outnumbered. Never in a
// practice game, lesson or the tutorial, where the learner should finish the game.
export function hopeless(game, st, pid) {
  if (game.practice || game.tutorial || game.lesson) return false;
  if (st.turn?.active !== pid || st.turn?.step !== 'main1' || st.zones.stack?.length) return false;
  const me = st.players.find((p) => p.id === pid);
  if (!me || me.life <= 0) return false;
  const power = (who) => battlefield(st, who).filter((o) => isCreature(st, o)).reduce((n, o) => n + Math.max(0, pt(st, o)[0]), 0);
  const count = (who) => battlefield(st, who).filter((o) => isCreature(st, o)).length;
  const mine = power(pid), mineN = count(pid), life = me.life + larder(st, pid, me); // Food it can eat this turn counts
  return st.players.some((p) => p.id !== pid && !p.lost && (() => {
    const theirs = power(p.id);
    return theirs >= life * 2 && mine * 3 < theirs && mine * 3 < p.life && mineN * 2 <= count(p.id);
  })());
}

// The options in one graveyard ("… from a single graveyard"): an opponent's before the bot's own, and the one with most of them.
function oneYardOf(st, pid, options) {
  const by = {};
  for (const o of options) (by[st.objects[o.value]?.owner] ||= []).push(o);
  return Object.entries(by).sort(([p, x], [q, y]) => (p === pid) - (q === pid) || y.length - x.length)[0]?.[1] || [];
}

// "Destroy target creature. Return up to one target creature card from your graveyard to your hand." (Lethal Protection): when the two
// it picked don't fill the two slots, only the one that fits the first (the second is optional)
function oneOfTwo(game, pid, a) {
  if (a?.type !== 'cast' || !Array.isArray(a.targets) || a.targets.length !== 2) return a;
  const o = game.objects.get(a.uid), parts = o ? targetedParts(scriptFor(game, o, a.face ?? 0)) : [], src = { ...o, controller: pid };
  if (parts.length !== 1 || !parts[0].target2 || !parts[0].upTo2 || slotTargets(game, src, parts[0], a.targets, pid)) return a;
  const fit = a.targets.filter((t) => slotTargets(game, src, parts[0], [t], pid));
  const hurts = /destroy|exile|damage|gets? -/i.test(characteristics(game, o).text || ''); // never its own, when that would hurt it
  const first = hurts ? fit.find((t) => t !== pid && game.objects.get(t)?.controller !== pid) : fit[0];
  return first ? { ...a, targets: [first] } : a;
}
// The most X counts a discount some targets give (Torch Breath: {2} less for a blue permanent): with any other target, as much as can be paid
function payableX(game, pid, a) {
  const o = a?.type === 'cast' && a.x > 0 && a.targets?.length && !a.alt && !a.kicked && !a.convoke && game.objects.get(a.uid);
  if (!o || !scriptFor(game, o, a.face ?? 0)?.costLessTarget) return a;
  const p = game.playerById(pid);
  let { x } = a;
  while (x > 0 && !paymentFor(game, p, o, { face: a.face ?? 0, x, targets: a.targets }).payment) x--;
  return { ...a, x };
}
// "up to one target artifact, up to one target creature, and up to one target enchantment" (Convert to Slime, typeSlots): the bot's
// targets, best first, kept only while each still has a slot of its own
export function decide(game, pid, rng = Math.random) {
  // a turn someone else controls (Emrakul): the player waits; a bot that controls one answers what it must, and passes the rest by
  const seat = seatOf(game, pid), d = driverOf(game);
  if (d?.pid === pid) return null;
  if (seat !== pid) { const st = game.stateFor(pid), a = st.choice?.mine || st.peek || st.priority?.mine || st.discard > 0 ? decide0(game, seat, rng) : null; return a && a.type !== 'concede' ? a : st.choice || st.priority || st.zones.stack.length ? null : { type: 'endTurn' }; }
  const a = payableX(game, pid, oneOfTwo(game, pid, decide0(game, pid, rng)));
  if (a?.type !== 'cast' || !Array.isArray(a.targets) || a.targets.some((t) => typeof t !== 'string')) return a;
  const slots = game.stateFor(pid).mana?.castable?.[a.uid]?.find((f) => (f.face ?? 0) === (a.face ?? 0))?.targets?.typeSlots;
  if (!slots) return a;
  const free = [...slots], keep = [];
  for (const t of a.targets) { const ty = game.objects.get(t) ? characteristics(game, game.objects.get(t)).type : ''; const k = free.findIndex((s) => new RegExp(`\\b${s}\\b`).test(ty)); if (k >= 0) { free.splice(k, 1); keep.push(t); } }
  return { ...a, targets: keep };
}
function decide0(game, pid, rng = Math.random) {
  const st = game.stateFor(pid);
  for (const f of Object.values(st.mana?.castable || {}).flat()) if (f.dear) for (const t of [f.targets, ...(f.modes || []).map((m) => m.targets)]) if (t?.legal) t.legal = t.legal.filter((u) => !f.dear.includes(u));
  for (const f of Object.values(st.mana?.castable || {}).flat()) for (const t of [f.targets, ...(f.modes || []).map((m) => m.targets)]) if (t?.differentNames) t.legal = t.legal.filter((u, i, all) => all.findIndex((v) => st.objects[v]?.card === st.objects[u]?.card) === i); else if (t?.sameOwner) t.legal = oneYardOf(st, pid, t.legal.map((value) => ({ value }))).map((o) => o.value);
  for (const ab of Object.values(st.mana?.abilities || {}).flat()) if (ab.aim?.min > 1 || ab.aim?.x) ab.ok = false; // it aims an ability at one thing at most
  P = profileOf(game, pid);
  ROLL = dice(game, pid);
  fodderFrom = fodderPicker(st, pid);
  pickFrom = (uids) => [...uids].sort((x, y) => (isLand(st, st.objects[y]) - isLand(st, st.objects[x])) || (mv(st, st.objects[x]) - mv(st, st.objects[y])))[0];
  const me = st.players.find((p) => p.id === pid);
  if (!me || me.lost) return null;

  if (st.phase === 'mulligan') {
    if (st.choosing) return st.choosing === pid ? { type: 'chooseFirst', choice: 'play' } : null;
    if (!me.kept) {
      // medium and hard look at the lands: hard sends back 0-1 or 6-7 landers, medium only 0 or 7 (twice at most)
      const hand = st.zones.byPlayer[pid].hand.map((u) => st.objects[u]).filter(Boolean);
      const lands = hand.filter((o) => isLand(st, o)).length;
      const n = hand.length;
      const bad = hard() ? lands <= 1 || lands >= n - 1 : P.level === 'medium' ? lands === 0 || lands === n : false;
      return bad && (me.mulligans || 0) < 2 ? { type: 'mulligan' } : { type: 'keep' };
    }
    if (me.toBottom > 0) return { type: 'bottom', uids: st.zones.byPlayer[pid].hand.slice(0, me.toBottom) };
    return null;
  }
  if (st.phase !== 'playing') return null;
  if (st.suggestLoss?.pid === pid) return { type: 'concede' }; // a state-based loss the table only suggests

  if (hopeless(game, st, pid)) return { type: 'concede' };

  const mem = memoryOf(game, st, pid);
  remember(st, pid, mem);
  aim = aimer(st, pid, mem);
  // the focus: the opponent most worth stopping
  const opp = best(opponents(st, pid), (p) => threat(st, pid, p, mem));
  if (!opp) return st.priority?.mine ? { type: 'pass' } : null;
  // A choice the engine waits on (a trigger's target, a search, the legend rule).
  const ch = st.choice;
  if (ch?.mine) {
    if (ch.kind === 'commander') return { type: 'choose', id: ch.id, values: [ch.options?.[0]?.value === 'stay' ? 'stay' : 'command'] };
    if (ch.sameOwner) { const from = oneYardOf(st, pid, ch.options); return { type: 'choose', id: ch.id, values: ((ch.min ?? 1) === 0 && st.objects[from[0]?.value]?.owner === pid ? [] : from.slice(0, ch.max ?? 1)).map((o) => o.value) }; }
    if (ch.sumMv) { let left = ch.sumMv.max; const values = []; for (const o of [...ch.options].sort((a, b) => ch.sumMv.of[b.value] - ch.sumMv.of[a.value])) if (ch.sumMv.of[o.value] <= left) { left -= ch.sumMv.of[o.value]; values.push(o.value); } return { type: 'choose', id: ch.id, values }; } // Ancient Brass Dragon: the dearest that fit
    if (ch.onePerZone) { // The Spot: an opponent's best permanent, and the best card in an opponent's graveyard
      const theirs = ch.options.filter((o) => { const x = st.objects[o.value]; return x && (x.zone === 'battlefield' ? x.controller : x.owner) !== pid; });
      const values = ['battlefield', 'graveyard'].map((z) => best(theirs.filter((o) => st.objects[o.value].zone === z), (o) => worth(st, st.objects[o.value]))?.value).filter(Boolean);
      return { type: 'choose', id: ch.id, values };
    }
    if (ch.kind === 'widen4') { // a gift: to the weakest opponent; a card to exile or discard: the least useful
      const cost = (v) => (ch.gift ? threat(st, pid, st.players.find((p) => p.id === v), mem) : st.objects[v] ? worth(st, st.objects[v]) : 0);
      return { type: 'choose', id: ch.id, values: [best(ch.options, (o) => -cost(o.value)).value] };
    }
    const ownerOf = (v) => st.objects[v]?.controller ?? (st.players.some((p) => p.id === v) ? v : null);
    const mineFirst = (ch.min ?? 1) === 0 || ch.kind === 'legend';
    const rank = (v) => (st.objects[v] ? (st.objects[v].controller === pid ? worth(st, st.objects[v]) : aim(st.objects[v])) : st.players.some((p) => p.id === v && v !== pid) ? threat(st, pid, st.players.find((p) => p.id === v), mem) : 0);
    const group = (v) => ((ownerOf(v) === pid) === mineFirst ? 0 : 1);
    const sorted = ch.options.filter((o) => !o.disabled).map((o, i) => ({ o, i }))
      .sort((x, y) => group(x.o.value) - group(y.o.value) || (ch.kind === 'legend' ? x.i - y.i : rank(y.o.value) - rank(x.o.value) || x.i - y.i)).map((x) => x.o);
    const ctrlSeen = new Set(); // "controlled by different players" (Protector of the Wastes): one for each controller
    const take = sorted.filter((o) => ch.kind !== 'trigger' || (ch.min ?? 1) > 0 || ownerOf(o.value) === pid || ownerOf(o.value) == null).filter((o) => !ch.onePerController || !ctrlSeen.has(ownerOf(o.value)) && ctrlSeen.add(ownerOf(o.value))).slice(0, ch.max ?? 1);
    return { type: 'choose', id: ch.id, values: take.slice(0, Math.max(ch.min ?? 1, take.length)).map((o) => o.value) };
  }
  if (ch) return null; // someone else is choosing
  // Scry (a spell waits on it): keep a land on top while short of lands, other cards on top always.
  if (st.peek?.resume) {
    const lands = battlefield(st, pid).filter((o) => isLand(st, o)).length;
    const bottom = st.peek.uids.filter((u) => isLand(st, st.objects[u]) && lands >= 5);
    if (st.peek.reason === 'arrange') { // spells first, then lands; shuffle away a top of only lands when it has plenty
      const order = [...st.peek.uids].sort((x, y) => isLand(st, st.objects[x]) - isLand(st, st.objects[y]));
      return { type: 'peekDone', top: order, ...(st.peek.mayShuffle && lands >= 5 && order.every((u) => isLand(st, st.objects[u])) && { shuffle: true }) };
    }
    return st.peek.reason === 'surveil' ? { type: 'peekDone', graveyard: bottom } : { type: 'peekDone', bottom };
  }
  const pr = st.priority;
  if (pr?.mine) {
    // Counter the opponent's spell on top when holding a counter for it; otherwise pass.
    const top = st.zones.stack.at(-1);
    const theirs = top && st.objects[top]?.controller !== pid;
    const faceOf = (r) => (r.alt ? null : st.mana?.castable?.[r.uid]?.find((f) => (f.face ?? 0) === (r.face ?? 0)));
    const counter = theirs && (st.mana?.responses || []).find((r) => r.counter && r.targets.includes(top) && (!faceOf(r) || payable(faceOf(r))));
    // "Return target permanent to its owner's hand", "Put a +1/+1 counter on up to one target creature you control" (Lost in the Mist, Essence Capture)
    const text2 = counter?.second ? textOf(st, st.objects[counter.uid]) : '';
    const also = counter?.second && best(counter.second.legal.map((u) => st.objects[u]).filter((x) => x && (x.controller === pid) === (helps(text2) || /\+1\/\+1 counters? on|untap target/i.test(text2))), helps(text2) ? (x) => worth(st, x) : aim);
    if (counter && (!counter.second || counter.second.upTo || also) && worthCountering(st, pid, st.objects[top])) return { type: 'cast', uid: counter.uid, face: counter.face, targets: also ? [top, also.uid] : [top], ...(counter.alt && { alt: counter.alt }), ...gives(faceOf(counter)) };
    // a burn spell that would kill it: eat Food in response while that keeps it alive
    if (theirs && !easy() && (st.objects[top].targets || []).includes(pid)) {
      const meal = eatToLive(st, pid, me, Number(/deals? (\d+) damage/i.exec(textOf(st, st.objects[top]))?.[1] || 0));
      if (meal) return meal;
    }
    // An opponent's end step with nothing on the stack: crack a Clue, eat a Food with the mana it held up.
    if (!top && st.turn.step === 'end' && st.turn.active !== pid) {
      const hand = st.zones.byPlayer[pid].hand.map((u) => st.objects[u]).filter(Boolean);
      const used = tokenPlay(st, pid, me, opp, hand, 'end', mem) || (!easy() && endStepPlay(st, hand));
      if (used) return used;
    }
    return { type: 'pass' };
  }
  if (pr || st.zones.stack.length) return null;

  const c = st.combat;
  const step = st.turn.step;
  const active = st.turn.active === pid;

  // Defending, before the blocks are confirmed: a creature with flash that eats an attacker, or a trick that wins a fight.
  if (step === 'blockers' && c?.declared && c.defenders.includes(pid) && !c.blocksDone.includes(pid) && !easy()) {
    const a = ambush(st, pid) || pumpFight(st, pid) || trick(st, pid);
    if (a) return a;
  }
  // Defending: block an attacker with a creature that survives it or trades with it (or chump when
  // the attack would be lethal), one block at a time, then confirm.
  if (step === 'blockers' && c?.declared && c.defenders.includes(pid) && !c.blocksDone.includes(pid)) {
    const attackers = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o?.attacking === pid);
    const mine = battlefield(st, pid).filter((o) => isCreature(st, o));
    const used = new Set(mine.filter((o) => o.blocking).map((o) => o.uid));
    if (used.size >= (st.mana?.blockCost?.most ?? Infinity)) return { type: 'declareBlockers' }; // no mana for another (Archangel of Tithes)
    const incoming = attackers.filter((a) => !mine.some((b) => b.blocking === a.uid)).reduce((n, a) => n + pt(st, a)[0] * (has(st, a, 'double strike') ? 2 : 1), 0);
    // the most dangerous attackers first; each takes the cheapest blocker that eats it, else a fair trade,
    // else (when the attack would be lethal) the cheapest chump
    for (const atk of [...attackers].sort((x, y) => worth(st, y) - worth(st, x))) {
      if (mine.some((b) => b.blocking === atk.uid)) {
        const db = mem.doubleBlock;
        if (db?.atk === atk.uid && db.turn === st.turn.number && mine.some((x) => x.uid === db.second && !x.blocking && !used.has(x.uid))) { mem.doubleBlock = null; return { type: 'block', uid: db.second, attacker: atk.uid }; }
        continue;
      }
      if (crowd(st, atk) > 1) continue; // one blocker can't; the bot doesn't double-block
      const [ap, at] = pt(st, atk);
      const legal = st.mana?.blocks; // the server's word on what may block what (fear, intimidate…)
      const aloneOk = (x) => !(st.mana?.combatRules?.alone || []).includes(x.uid) || mine.some((b) => b.blocking && b.uid !== x.uid); // "can't block alone"
      const free = mine.filter((x) => !used.has(x.uid) && !x.blocking && aloneOk(x) && (legal ? !!legal[x.uid]?.includes(atk.uid) : canBlock(st, x, atk)))
        .sort((x, y) => worth(st, x) - worth(st, y));
      const survives = (x) => pt(st, x)[1] > ap && !deathtouch(st, atk);
      const kills = (x) => pt(st, x)[0] >= at || deathtouch(st, x);
      const lethal = incoming >= me.life;
      const tradeOk = (x) => !easy() && worth(st, atk) * (0.6 + P.trade) >= worth(st, x);
      const b = free.find((x) => survives(x) && kills(x))
        || free.find((x) => survives(x) && ap > 0)
        || free.find((x) => kills(x) && tradeOk(x))
        || (lethal && (!easy() || ROLL(`chump:${atk.uid}`) < 0.5) ? free[0] : null);
      if (b) return { type: 'block', uid: b.uid, attacker: atk.uid };
      // hard: two blockers that kill it together, losing at most the cheaper one
      if (hard() && !has(st, atk, 'trample') && free.length >= 2 && ap > 0) {
        const pair = free.flatMap((x, i) => free.slice(i + 1).map((y) => [x, y]))
          .filter(([x, y]) => pt(st, x)[0] + pt(st, y)[0] >= at && (survives(x) || survives(y)) && worth(st, atk) >= Math.min(worth(st, x), worth(st, y)))
          .sort((p, q) => (worth(st, p[0]) + worth(st, p[1])) - (worth(st, q[0]) + worth(st, q[1])))[0];
        if (pair) { mem.doubleBlock = { atk: atk.uid, second: pair[1].uid, turn: st.turn.number }; return { type: 'block', uid: pair[0].uid, attacker: atk.uid }; }
      }
    }
    // the creatures' own requirements (combat.js combatRules): lures take every blocker that can block them, a
    // "must be blocked" attacker takes one, and a creature that can't block alone doesn't
    const rules = st.mana?.combatRules;
    if (rules) {
      const legal = st.mana?.blocks || {};
      const can = (b, a) => (st.mana?.blocks ? !!legal[b.uid]?.includes(a) : canBlock(st, b, st.objects[a])); // not listed: it can block nothing (shadow)
      for (const b of mine) { const l = rules.lure.find((a) => can(b, a) && mine.filter((x) => can(x, a)).length >= crowd(st, st.objects[a])); if (l && !rules.lure.includes(b.blocking)) return { type: 'block', uid: b.uid, attacker: l }; }
      for (const a of rules.must) { if (crowd(st, st.objects[a]) > 1 || mine.some((b) => b.blocking === a)) continue; const b = mine.filter((x) => !x.blocking && can(x, a)).sort((x, y) => worth(st, x) - worth(st, y))[0]; if (b) return { type: 'block', uid: b.uid, attacker: a }; }
      for (const [u, l] of Object.entries(rules.forcedOn || {})) { const b = mine.find((x) => x.uid === u && !l.includes(x.blocking)), a = b && l.find((x) => crowd(st, st.objects[x]) < 2 && can(b, x)); if (a) return { type: 'block', uid: u, attacker: a }; }
      for (const u of rules.forced || []) { const b = mine.find((x) => x.uid === u && !x.blocking), a = b && Object.values(st.objects).find((x) => x?.attacking === pid && crowd(st, x) < 2 && can(b, x.uid)); if (a) return { type: 'block', uid: b.uid, attacker: a.uid }; }
      const blocking = mine.filter((b) => b.blocking);
      if (blocking.length === 1 && rules.alone.includes(blocking[0].uid)) return { type: 'block', uid: blocking[0].uid, attacker: null };
    }
    const meal = easy() ? null : eatToLive(st, pid, me, incoming);
    if (meal) return meal;
    return { type: 'declareBlockers' };
  }
  if (!active) return null;

  const hand = st.zones.byPlayer[pid].hand.map((u) => st.objects[u]).filter(Boolean);
  // Cleanup with more than seven cards: discard the extra lands first, then the cheapest spells.
  if (st.discard > 0) {
    const order = [...hand].sort((x, y) => (isLand(st, y) - isLand(st, x)) || (mv(st, x) - mv(st, y)));
    return { type: 'discardToHand', uids: order.slice(0, st.discard).map((o) => o.uid) };
  }
  const castable = st.mana?.castable || {};
  // Rebound: in its upkeep, cast the spell from exile for free (at a good target, as in a main phase)
  if (step === 'upkeep') {
    const exiled = Object.keys(castable).map((u) => st.objects[u]).filter((o) => o && castable[o.uid]?.some((f) => f.via === 'rebound'));
    if (exiled.length) {
      const play = (o) => (isCreature(st, o) ? null : spellPlay(st, pid, opp, [o], castable, 'main1') || spellPlay(st, pid, opp, [o], castable, 'main2'));
      for (const o of exiled) { const a = play(o); if (a) return a; }
    }
  }
  if (step === 'main1' || step === 'main2') {
    const land = hand.find((o) => isLand(st, o) && castable[o.uid]?.some((f) => f.land && f.now));
    if (land) return { type: 'move', uid: land.uid, to: 'battlefield', ...(st.cards[land.card]?.scripting?.enters?.payLife && { payLife: (st.players.find((p) => p.id === pid)?.life ?? 0) > 10 }) };
    // a spell with a land on its back is its land when it has no other and is short of them
    const backLand = battlefield(st, pid).filter((o) => isLand(st, o)).length < 5 && hand.map((o) => ({ o, f: castable[o.uid]?.find((f) => f.land && f.now) })).find((x) => x.f);
    if (backLand) return { type: 'move', uid: backLand.o.uid, to: 'battlefield', play: true, face: backLand.f.face, ...(st.cards[backLand.o.card]?.scripting?.entersBack?.payLife && { payLife: (st.players.find((p) => p.id === pid)?.life ?? 0) > 10 }) };
    // Cast the biggest creature it can; hold counters for the opponent's turn.
    // (the creature face itself: an adventure's cheaper spell half doesn't count)
    const creatureFace = (o) => castable[o.uid]?.find((f) => f.ok && f.now && f.normal !== false && payable(f) && /\bCreature\b/.test(st.cards[o.card]?.faces?.[f.face || 0]?.type || st.cards[o.card]?.type || ''));
    // its commanders too, from the command zone (castable already counts each one's tax)
    const command = (st.zones.byPlayer[pid].command || []).map((u) => st.objects[u]).filter((o) => o?.isCommander);
    const spells = [...hand, ...command].filter((o) => isCreature(st, o) && creatureFace(o) && !(waits(st, o) && !easy()))
      .sort((x, y) => mv(st, y) - mv(st, x));
    // with a trick in hand and an attack to make, creatures wait for the second main phase: the mana may be needed
    const holdsTrick = !easy() && step === 'main1' && spells.length > 0 && tricksIn(st, pid).length > 0 && attackPlan(st, pid, me, mem).length > 0;
    const ramp = tried(game, st, pid, mem, 'ramp', spells.length ? mv(st, spells[0]) : 0);
    if (ramp) return ramp;
    if (spells.length && !holdsTrick) { const f = creatureFace(spells[0]); return { type: 'cast', uid: spells[0].uid, face: f.face, ...kick(f) }; }
    const other = spellPlay(st, pid, opp, [...hand, ...command.filter((o) => !isCreature(st, o))], castable, step);
    if (other) return other;
    const more = tried(game, st, pid, mem, 'any');
    if (more) return more;
    // A planeswalker: its ultimate when it can; a minus that removes something worth it while the
    // walker lives; otherwise its plus (or zero), aimed at the best thing of an opponent's.
    for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
      const w = st.objects[uid];
      const loyal = w?.counters?.loyalty || 0;
      const ok = list.filter((ab) => ab.ok && ab.loyalty != null);
      const aimAt = (ab) => {
        if (!ab.targets) return [];
        const theirs = ab.targets.filter((u) => (st.objects[u] ? st.objects[u].controller !== pid : u !== pid));
        if (!theirs.length) return ab.upTo ? [] : null;
        const objs = theirs.filter((u) => st.objects[u]);
        if (objs.length) return [best(objs, (u) => aim(st.objects[u]))];
        return [best(theirs, (u) => threat(st, pid, st.players.find((p) => p.id === u) || { id: u, life: 99 }, mem))];
      };
      const go = (ab) => { const t = aimAt(ab); if (t === null) return null; return { type: 'activate', uid, index: ab.index, ...(ab.targets && { targets: t }) }; };
      const ult = ok.filter((ab) => ab.loyalty <= -6 && !ab.loyaltyX).sort((x, y) => x.loyalty - y.loyalty)[0];
      if (ult) { const a = go(ult); if (a) return a; }
      const removal = ok.filter((ab) => ab.loyalty < 0 && !ab.loyaltyX && loyal + ab.loyalty >= 1 && /destroy|exile|damage/i.test(ab.text || '') && ab.targets)
        .map((ab) => ({ ab, t: aimAt(ab) })).filter((x) => x.t?.length && st.objects[x.t[0]] && aim(st.objects[x.t[0]]) >= 8)[0];
      if (removal) return { type: 'activate', uid, index: removal.ab.index, targets: removal.t };
      for (const ab of ok.filter((ab) => ab.loyalty >= 0).sort((x, y) => y.loyalty - x.loyalty)) { const a = go(ab); if (a) return a; }
    }
    // Equip: the biggest creature that has nothing on it yet.
    for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
      for (const ab of list) {
        if (!ab.ok || !/^Equip/.test(ab.text) || !ab.targets?.length || st.objects[uid]?.attachedTo) continue;
        const pick = ab.targets.map((u) => st.objects[u]).filter((x) => x && x.controller === pid).sort((x, y) => worth(st, y) - worth(st, x))[0];
        if (pick) return { type: 'activate', uid, index: ab.index, targets: [pick.uid] };
      }
    }
    const used = tokenPlay(st, pid, me, opp, hand, step, mem);
    if (used) return used;
    return step === 'main1' ? { type: 'nextStep', to: 'attackers' } : { type: 'nextStep' };
  }
  if (step === 'attackers' && c && !c.declared) {
    // Propaganda: more attackers than it can pay for -> take them back, weakest first, and attack with the rest
    if (st.mana?.attackCost && !st.mana.attackCost.ok) {
      const { to } = st.mana.attackCost, least = battlefield(st, pid).filter((o) => to.includes(o.attacking) && !o.attackPerm).sort((x, y) => pt(st, x)[0] - pt(st, y)[0])[0];
      if (least) { mem.tolls = [...new Set([...(mem.taxed === st.turn.number ? mem.tolls : []), ...to])]; mem.taxed = st.turn.number; return { type: 'attack', uid: least.uid, target: null }; }
    }
    const broke = mem.taxed != null && mem.taxed === st.turn.number, tolls = broke ? mem.tolls : []; // then only what must attack still goes, at those who ask nothing for it
    // "This creature attacks that player this combat if able" (Territorial Hellkite), as the engine enforces it
    // (combat.js goadProblem: goad comes before it).
    for (const o of battlefield(st, pid)) {
      const must = !o.goadedBy?.length && o.mustAttack?.turn === st.turn?.number ? o.mustAttack.player : null;
      if (must && !tolls.includes(must) && canAttack(st, o) && mayHit(o, must) && attackable(st, pid).some((x) => x.id === must)) return { type: 'attack', uid: o.uid, target: must };
    }
    // Goaded creatures (and ones that attack each combat if able) attack first, at a player who didn't goad them where there is one.
    for (const o of battlefield(st, pid)) {
      if (!(o.goadedBy?.length || has(st, o, 'attackseachcombat')) || !canAttack(st, o)) continue;
      const opps = attackable(st, pid).filter((x) => mayHit(o, x.id));
      const others = opps.filter((x) => !(o.goadedBy || []).includes(x.id));
      const t = best((others.length ? others : opps).filter((x) => !tolls.includes(x.id)), (x) => threat(st, pid, x, mem));
      if (t) return { type: 'attack', uid: o.uid, target: t.id };
    }
    if (broke) return { type: 'nextStep' };
    // easy forgets to attack about a third of the time
    if (easy() && ROLL('forget') < 0.33 && !battlefield(st, pid).some((o) => o.attacking)) return { type: 'nextStep' };
    let plan = attackPlan(st, pid, me, mem);
    // "This creature can't attack alone.": not as the only attacker
    const alone = st.mana?.combatRules?.alone || [];
    if (plan.length === 1 && alone.includes(plan[0].uid)) plan = [];
    const next = plan.find((x) => !st.objects[x.uid].attacking);
    if (next) return { type: 'attack', uid: next.uid, target: next.target, ...(next.at && { at: next.at }) };
    return { type: 'nextStep' }; // confirm (no attackers: combat goes by)
  }
  if (step === 'blockers' && c?.declared && c.waiting?.length) return null; // the defender is choosing
  if (step === 'blockers' && c?.declared) { const pump = (!easy() && (pumpFight(st, pid) || trick(st, pid))) || combatPump(st, pid); if (pump) return pump; }
  return { type: 'nextStep' };
}


// The attack, planned whole each time (the bot declares one creature per call):
// 1. anyone it can kill this turn dies (the biggest threat among them);
// 2. otherwise it keeps home enough blockers to survive the crack-back from the most dangerous opponent;
// 3. each other creature attacks where no blocker eats it: a planeswalker it can finish (or one near its
//    ultimate), else the focus opponent (the strongest; also into its blockers with twice their number),
//    else the next one it can safely hit. A player far behind the rest is left alone, unless it can be killed.
function attackPlan(st, pid, me, mem) {
  const opps = attackable(st, pid);
  if (!opps.length) return [];
  const mine = battlefield(st, pid).filter((o) => isCreature(st, o));
  const ready = mine.filter((o) => canAttack(st, o) || o.attacking);
  const power = (o) => pt(st, o)[0] * (has(st, o, 'double strike') ? 2 : 1);
  const blockersOf = (p) => battlefield(st, p.id).filter((o) => isCreature(st, o) && !o.tapped);
  const canBeBlockedBy = (o, p) => blockersOf(p).filter((b) => canBlock(st, b, o));
  // "creatures that player controls attack Gideon Jura if able": everything goes at it
  const lu = me.lure, luObj = lu && st.objects[lu.uid];
  if (luObj && (st.turn?.number ?? 0) > lu.after && (lu.on == null || lu.on === st.turn?.number)) return ready.filter((o) => mayHit(o, luObj.controller)).map((o) => ({ uid: o.uid, target: luObj.controller, at: luObj.uid }));
  // lethal: their untapped blockers stop the biggest attackers one each (menace needs two)
  const lethalOn = (p) => {
    const atk = ready.filter((o) => power(o) > 0 && mayHit(o, p.id) && (!o.attacking || o.attacking === p.id)).sort((x, y) => power(y) - power(x));
    let blockers = blockersOf(p).length, dmg = 0;
    for (const o of atk) {
      const need = crowd(st, o);
      if (canBeBlockedBy(o, p).length && blockers >= need) { blockers -= need; if (has(st, o, 'trample')) dmg += Math.max(0, power(o) - 3); continue; }
      dmg += power(o);
    }
    return dmg >= p.life;
  };
  const killable = easy() ? [] : opps.filter(lethalOn);
  if (killable.length) {
    const victim = best(killable, (p) => threat(st, pid, p, mem));
    return ready.filter((o) => power(o) > 0 && canAttack(st, o) && mayHit(o, victim.id)).map((o) => ({ uid: o.uid, target: victim.id }));
  }
  // crack-back: the most any one opponent could swing at it next turn
  const swing = Math.max(0, ...opponents(st, pid).map((p) => battlefield(st, p.id).filter((o) => isCreature(st, o) && !has(st, o, 'defender')).reduce((n, o) => n + power(o), 0)));
  const theirBiggest = opponents(st, pid).flatMap((p) => battlefield(st, p.id).filter((o) => isCreature(st, o))).map(power).sort((x, y) => y - x);
  const home = new Set();
  let left = swing;
  const guard = me.life / Math.max(0.3, P.keepHome); // a cautious bot guards as if it had less life
  for (const o of [...mine].filter((o) => !has(st, o, 'vigilance') && !o.attacking).sort((x, y) => pt(st, y)[1] - pt(st, x)[1])) {
    if (easy() || left < guard) break;
    home.add(o.uid); left -= theirBiggest[home.size - 1] || 0;
  }
  const focus = best(opps, (p) => threat(st, pid, p, mem));
  const walkers = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o && o.controller !== pid && isWalker(st, o) && opps.some((p) => p.id === o.controller));
  // enough attackers to get past the strongest player's blockers, who can stop only one each
  const wall = blockersOf(focus).length;
  const swarm = P.aggression >= 0.35 && wall > 0 && ready.filter((o) => !home.has(o.uid) && power(o) > 0 && mayHit(o, focus.id) && (!o.attacking || o.attacking === focus.id)).length >= wall * 2;
  const fair = P.low >= 30 ? opps : opps.filter((p) => !farBehind(st, pid, p)); // an opportunist does pick on the weak
  const plan = [];
  const hitWalker = {};
  for (const o of ready) {
    if (o.attacking || home.has(o.uid)) continue;
    const p = power(o);
    if (p <= 0) continue;
    // careful bots won't even trade an attacker; aggressive ones send cheap bodies in anyway
    const kills = (b, x) => (pt(st, b)[0] >= pt(st, x)[1] || deathtouch(st, b));
    const reckless = P.aggression >= 0.8 && worth(st, o) <= 5 && ROLL(`reckless:${o.uid}`) < P.aggression - 0.3;
    const safe = (q) => mayHit(o, q.id) && (reckless || !blockersOf(q).some((b) => canBlock(st, b, o) && (P.aggression < 0.35 ? kills(b, o) : eats(st, b, o))));
    if ((easy() || P.chaos) && ROLL(`wild:${o.uid}`) < (easy() ? 0.4 : P.chaos)) { // any opponent at all
      const some = opps.filter((x) => mayHit(o, x.id)), q = some[Math.floor(ROLL(`who:${o.uid}`) * some.length)];
      if (q) { plan.push({ uid: o.uid, target: q.id }); continue; }
    }
    const w = walkers.filter((x) => safe(opps.find((q) => q.id === x.controller)) && (x.counters?.loyalty || 0) - (hitWalker[x.uid] || 0) > 0)
      .sort((x, y) => aim(y) - aim(x))
      .find((x) => p >= (x.counters?.loyalty || 0) - (hitWalker[x.uid] || 0) || (x.counters?.loyalty || 0) >= 5);
    if (w) { hitWalker[w.uid] = (hitWalker[w.uid] || 0) + p; plan.push({ uid: o.uid, target: w.controller, at: w.uid }); continue; }
    const q = safe(focus) || (swarm && mayHit(o, focus.id)) ? focus : best(fair.filter(safe), (x) => threat(st, pid, x, mem));
    if (q) plan.push({ uid: o.uid, target: q.id });
  }
  return plan;
}

// Is the opponent's spell on top worth a counter? Easy: half the time. Medium: anything. Hard (and a
// controlling bot): a spell of mana value 3 or more, or one aimed at the bot or its things; a cheap
// spell is let through so the counter is there for the big one.
function worthCountering(st, pid, spell) {
  if (!spell) return false;
  if (easy()) return ROLL(`counter:${spell.uid}`) < 0.5;
  if (!hard() && P.styleKey !== 'control') return true;
  const mv0 = st.cards[spell.card]?.mv ?? 0;
  const atMe = (spell.targets || []).some((t) => t === pid || st.objects[t]?.controller === pid);
  return mv0 >= 3 || atMe || isCreature(st, spell) && mv0 >= 2 && P.styleKey === 'control';
}

// What the bot says, now and then, in its own voice (index.js logs it after a move). At most one line a turn.
const LINES = {
  balanced: { attack: ['Attacking.', 'Let’s see what you’ve got.'], removal: ['That one has to go.'], counter: ['Not this time.'], lose: ['Good game.'] },
  aggro: { attack: ['CHARGE!', 'Everything goes in!', 'No holding back!'], removal: ['Out of my way!'], counter: ['Nope!'], lose: ['Rematch. Now.'] },
  control: { attack: ['A measured advance.'], removal: ['As planned.', 'That will not do.'], counter: ['Denied.', 'I think not.'], lose: ['A miscalculation.'] },
  vengeful: { attack: ['You hit me. Remember?', 'This is for last turn.'], removal: ['Payback.'], counter: ['You don’t get that.'], lose: ['I’ll remember this.'] },
  opportunist: { attack: ['You look tired.', 'Easy pickings.'], removal: ['Mine now… well, gone now.'], counter: ['Heh. No.'], lose: ['Should’ve gone for the other one.'] },
  chaotic: { attack: ['Wheee!', 'Eeny, meeny, miny… you!', 'Why not?'], removal: ['Boom!', 'Oops. Was that yours?'], counter: ['Ha! Nah.'], lose: ['That was fun!'] },
};
const spoken = new WeakMap();
export function flavour(game, pid, action) {
  const p = game.playerById?.(pid);
  if (!p?.bot || !action) return null;
  const prof = profileOf(game, pid);
  const kind = action.type === 'attack' ? 'attack' : action.type === 'concede' ? 'lose'
    : action.type === 'cast' && action.targets?.length && game.objects?.get(action.targets[0])?.zone === 'stack' ? 'counter'
    : action.type === 'cast' && action.targets?.some((t) => { const o = game.objects?.get(t); return o && o.zone === 'battlefield' && o.controller !== pid; }) ? 'removal' : null;
  if (!kind) return null;
  const said = spoken.get(game) || {};
  const key = `${pid}:${game.turn?.number}`;
  if (said[key] && kind !== 'lose') return null;
  const lines = LINES[prof.styleKey][kind];
  const r = dice(game, pid)(`say:${kind}`);
  if (kind !== 'lose' && r > (prof.styleKey === 'balanced' ? 0.25 : 0.6)) return null; // not every time
  said[key] = true; spoken.set(game, said);
  return `${p.name}: “${lines[Math.floor(r * 1000) % lines.length]}”`;
}

// Damage the burn spells in hand could send at a player's face.
function burnInHand(st, pid) {
  return (st.zones.byPlayer[pid]?.hand || []).map((u) => st.objects[u]).filter(Boolean)
    .map((o) => textOf(st, o)).filter((t) => /any target|target (?:player|opponent)/i.test(t))
    .reduce((n, t) => n + (+(t.match(/deals? (\d+) damage/i) || [])[1] || 0), 0);
}

// ---- Combat tricks and flash (medium and hard) -------------------------------------------------
// An instant that pumps a creature until end of turn: what it gives, or null. "Target creature gets +3/+3 and gains
// first strike until end of turn."
export function trickOf(st, o) {
  const t = textOf(st, o);
  if (!/\bInstant\b/.test(typeOf(st, o)) || !/until end of turn/i.test(t)) return null;
  const m = /target creature(?: you control)? gets \+(\d+)\/\+(\d+)/i.exec(t);
  const kw = (k) => new RegExp(`gains?\\b[^.]*\\b${k}\\b`, 'i').test(t);
  return m && { p: +m[1], t: +m[2], first: kw('first strike'), indestructible: kw('indestructible'), deathtouch: kw('deathtouch') };
}
// The tricks it could cast (cheapest first), whatever they may target. now: only those castable at this moment.
const tricksIn = (st, pid, now = false) => (st.zones.byPlayer[pid]?.hand || []).map((u) => st.objects[u]).filter(Boolean)
  .map((o) => ({ o, give: trickOf(st, o), f: st.mana?.castable?.[o.uid]?.find((f) => f.ok && (!now || f.now) && f.normal !== false && !f.modes && !(f.targets?.min > 1) && payable(f)) })) // (Clear Shot also needs one of theirs: spellPlay)
  .filter((x) => x.give && x.f).sort((x, y) => mv(st, x.o) - mv(st, y.o));

// What a fight is worth to the owner of `me` against `foes`: the creatures it kills less itself if it dies.
function fight(st, me, foes, give = {}) {
  const [p0, t0] = pt(st, me), p = p0 + (give.p || 0), left = t0 + (give.t || 0) - (me.damage || 0);
  const first = (o) => has(st, o, 'first strike') || has(st, o, 'double strike');
  const mineFirst = give.first || first(me), touch = give.deathtouch || deathtouch(st, me);
  const need = (f) => (has(st, f, 'indestructible') ? Infinity : touch ? 1 : pt(st, f)[1] - (f.damage || 0));
  let dmg = p, won = 0;
  const dead = new Set();
  for (const f of [...foes].sort((x, y) => need(x) - need(y))) { if (dmg < 1 || need(f) > dmg) break; dmg -= need(f); won += worth(st, f); dead.add(f.uid); }
  const hitBy = foes.filter((f) => pt(st, f)[0] > 0 && !(mineFirst && !first(f) && dead.has(f.uid)));
  const dies = !give.indestructible && !has(st, me, 'indestructible') && (hitBy.some((f) => deathtouch(st, f)) || hitBy.reduce((n, f) => n + pt(st, f)[0], 0) >= left);
  return won - (dies ? worth(st, me) : 0);
}

// Blocks are in: a trick that turns a fight (it saves its creature, or kills one it wouldn't have), or that finishes
// a player off through an unblocked attacker. Worth a card only when it wins about a card's worth.
function trick(st, pid) {
  const tricks = tricksIn(st, pid, true);
  if (!tricks.length) return null;
  const all = st.zones.battlefield.map((u) => st.objects[u]).filter(Boolean);
  const mine = all.filter((o) => o.controller === pid && isCreature(st, o));
  const cast = ({ o, f }, uid) => ({ type: 'cast', uid: o.uid, face: f.face, targets: [uid], ...kick(f) });
  const blockersOf = (o) => all.filter((b) => b.blocking === o.uid);
  const strikes = (o) => (has(st, o, 'double strike') ? 2 : 1);
  // the last points of life: every trick it can pay for may be needed, so they are counted together
  for (const p of opponents(st, pid)) {
    const free = mine.filter((o) => o.attacking === p.id && !blockersOf(o).length);
    const coming = free.reduce((n, o) => n + pt(st, o)[0] * strikes(o), 0);
    const runner = best(free, (o) => strikes(o) * 100 + pt(st, o)[0]);
    if (!runner || coming >= p.life) continue;
    const t = tricks.find((x) => x.f.targets?.legal.includes(runner.uid) && coming + x.give.p * strikes(runner) >= p.life);
    if (t) return cast(t, runner.uid);
  }
  let pick = null;
  for (const { o, foes } of fights(st, pid)) {
    const as = fight(st, o, foes);
    for (const t of tricks) {
      if (!t.f.targets?.legal.includes(o.uid)) continue;
      const gain = fight(st, o, foes, t.give) - as;
      if (gain >= 4 && (!pick || gain > pick.gain)) pick = { gain, t, uid: o.uid };
    }
  }
  return pick && cast(pick.t, pick.uid);
}

// A creature with flash waits for an opponent's turn: to eat an attacker, or for their end step.
const waits = (st, o) => isCreature(st, o) && has(st, o, 'flash');
// (the creature face itself: an omen's or adventure's cheaper spell half isn't what it waits to cast)
const flashFace = (st, o) => st.mana?.castable?.[o.uid]?.find((f) => f.ok && f.now && f.normal !== false && payable(f) && !f.modes
  && /\bCreature\b/.test(st.cards[o.card]?.faces?.[f.face || 0]?.type || st.cards[o.card]?.type || ''));
function ambush(st, pid) {
  const attackers = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o?.attacking === pid);
  if (!attackers.length) return null;
  const hand = (st.zones.byPlayer[pid]?.hand || []).map((u) => st.objects[u]).filter((o) => o && waits(st, o));
  const o = hand.find((x) => flashFace(st, x) && attackers.some((a) => canBlock(st, x, a) && !has(st, a, 'menace') && worth(st, a) >= 4 && fight(st, x, [a]) > 0));
  const f = o && flashFace(st, o);
  return f ? { type: 'cast', uid: o.uid, face: f.face, ...kick(f) } : null;
}
function endStepPlay(st, hand) {
  const o = hand.filter((x) => waits(st, x) && flashFace(st, x)).sort((x, y) => mv(st, y) - mv(st, x))[0];
  const f = o && flashFace(st, o);
  return f ? { type: 'cast', uid: o.uid, face: f.face, ...kick(f) } : null;
}

// ---- Trying a spell out (bot-try.js) ------------------------------------------------------------
// What the rules above leave: each spell it could cast now is tried on a copy of the game, and the one that leaves it best
// off is cast. `ramp`: only mana for later turns, early on, ahead of a creature that costs little more.
let trying = false; // inside a try: the copy's bots go by the rules alone
const RAMP = /\{T\}[^:.]*: Add |search your library for [^.]*\bland\b[^.]*battlefield/i;
const SAVES = /(?:gains?|have|has)\b[^.]*\b(?:hexproof|indestructible|shroud|protection from)|prevent all|phases? out|regenerate/i;
const TRIED = new WeakMap(); // game -> pid -> { key, action }: asked again before anything has changed, the same answer
function tried(game, st, pid, mem, what, beside = 0) {
  if (trying) return null;
  const lands = battlefield(st, pid).filter((o) => isLand(st, o)).length;
  if (what === 'ramp' && (easy() || lands > 5)) return null;
  const spells = [];
  for (const [uid, faces] of Object.entries(st.mana?.castable || {})) {
    const o = st.objects[uid];
    if (!o || (o.owner !== pid && o.zone !== 'exile' && o.zone !== 'graveyard')) continue;
    const f = faces.find((x) => !x.land && x.ok && x.now && x.normal !== false && payable(x) && !x.targets?.spell);
    if (!f) continue;
    const face = st.cards[o.card]?.faces?.[f.face || 0], text = face?.text || st.cards[o.card]?.text || '';
    if (o.zone === 'hand' && /\bCreature\b/.test(face?.type || st.cards[o.card]?.type || '')) continue; // the rules cast those
    if (trickOf(st, o)) continue; // in combat
    if (/\bInstant\b/.test(face?.type || st.cards[o.card]?.type || '') && SAVES.test(text)) continue; // it answers something: nothing to answer now
    if (what === 'ramp' && (!RAMP.test(text) || mv(st, o) + 1 < beside)) continue;
    if (easy() && ROLL(`think:${uid}`) < 0.4) continue; // easy overlooks some
    spells.push({ o, f, text, extra: { ...kick(f), ...(f.alt && { alt: f.alt }) } });
  }
  if (!spells.length) return null;
  const all = TRIED.get(game) || TRIED.set(game, {}).get(game);
  const key = `${what}:${game.eventSeq}:${st.turn.number}:${st.turn.step}:${spells.map((x) => x.o.uid).join()}:${st.zones.battlefield.map((u) => u + (st.objects[u].tapped ? 't' : '')).join()}:${st.players.map((p) => p.life).join()}`;
  if (all[pid]?.[what]?.key === key) return all[pid][what].action;
  const threats = Object.fromEntries(opponents(st, pid).map((p) => [p.id, Math.max(1, threat(st, pid, p, mem))]));
  const kept = { P, ROLL, aim, fodderFrom, pickFrom };
  trying = true;
  let found;
  try {
    found = tryOut(game, pid, st, { spells, worth, threats, step: decide, view: (g, id) => g.stateFor(id), least: what === 'ramp' ? 0.5 : P.styleKey === 'control' ? 1.5 : 1 });
  } finally { trying = false; ({ P, ROLL, aim, fodderFrom, pickFrom } = kept); }
  const action = found?.action || null;
  (all[pid] ||= {})[what] = { key, action };
  return action;
}

// A noncreature spell worth casting now: removal or burn at the opponent's biggest creature it kills
// (or their face, for burn), a pump on its own best creature, card draw in the second main phase, a
// board wipe when it is behind on creatures. Counters stay in hand; additional and alternative costs
// are left alone.
// Kicker: paid whenever it can be (as many times as it can, for multikicker).
// An additional cost to discard a card: a land if it holds one, else its cheapest card.
let pickFrom = null;
let aim = () => 0; // set per decision: aimer()
// What it gives up for "Sacrifice a …" costs: tokens only, never a card. Utility tokens first (Food,
// Clue, Blood…), then mana tokens, then the smallest creature token; nothing when it has none.
let fodderFrom = () => null;
function fodderPicker(st, pid) {
  return (uids, n = 1, not = null) => {
    const rank = (o) => (isCreature(st, o) ? 20 + pt(st, o)[0] : /Treasure|Gold|Powerstone/.test(o.token?.name || '') ? 10 : 0);
    const picks = uids.map((u) => st.objects[u]).filter((o) => o && o.token && o.uid !== not && o.controller === pid && !o.isCommander)
      .sort((x, y) => rank(x) - rank(y)).slice(0, n).map((o) => o.uid);
    return picks.length < n ? null : n === 1 ? picks[0] : picks;
  };
}
// "sacrifice an artifact or discard a card": a spare token, else a card from hand
const botPays = (uids) => { const t = fodderFrom(uids); return t ? { sacrifice: t } : { discard: pickFrom(uids) }; };
const kick = (f) => ({
  ...(f?.kicker?.max > 0 && !f.kickedTargets && { kicked: f.kicker.multi ? f.kicker.max : true }),
  ...(f?.discard?.length && pickFrom && { discard: f.discardN > 1 ? pickMany(f.discard, f.discardN) : pickFrom(f.discard) }),
  ...(f?.sacOrDiscard?.length && pickFrom && botPays(f.sacOrDiscard)),
  ...(f?.reveal?.length && { reveal: f.reveal[0] }),
  ...(f?.sacrifice && fodderFrom(f.sacrifice) && { sacrifice: fodderFrom(f.sacrifice) }),
  ...(f?.orMana && f.sacrificeMay && !f.orManaOk && fodderFrom(f.sacrificeMay) && { sacrifice: fodderFrom(f.sacrificeMay) }), // "or pay {3}": the mana when it can
  ...(f?.hasX && !f.xLife && f.maxX > 0 && !(f?.kicker?.max > 0) && !f.needsHelp && { x: f.maxX }), // X spells: as big as it can pay
  // convoke / delve / improvise: only when mana alone can't, with the fewest helpers (the server's pick)
  ...(f?.needsHelp && f.help?.least && { convoke: f.help.least.convoke, delve: f.help.least.delve }),
});
// what a counter's additional cost takes: "sacrifice a blue permanent" (Abjure), a discard
const gives = (f) => { const { sacrifice, discard, reveal } = kick(f); return { ...(sacrifice && { sacrifice }), ...(discard && { discard }), ...(reveal && { reveal }) }; };
// Whether the bot can pay a spell's additional costs (a sacrifice only with a spare token).
const pickMany = (uids, n) => { const out = []; for (let i = 0; i < n; i++) { const u = pickFrom(uids.filter((x) => !out.includes(x))); if (u) out.push(u); } return out; };
const payable = (f) => (!(f.discardN > 1) || f.discard.length >= f.discardN) && (!(f.orMana && f.sacrificeMay) || f.orManaOk || !!fodderFrom(f.sacrificeMay)) && (!f.sacrifice || !!fodderFrom(f.sacrifice)) && (!f.discard || f.discard.length > 0) && (!f.needsHelp || !!f.help?.least);

function spellPlay(st, pid, opp, hand, castable, step) {
  const opps = opponents(st, pid);
  const theirs = (x) => x && x.controller !== pid && opps.some((p) => p.id === x.controller);
  const oppCreatures = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => theirs(o) && isCreature(st, o));
  const myCreatures = battlefield(st, pid).filter((o) => isCreature(st, o));
  for (const o of hand) {
    if (isCreature(st, o) || isLand(st, o)) continue;
    const f = castable[o.uid]?.find((x) => !x.land && x.ok && x.now && x.normal !== false && payable(x));
    if (!f) continue;
    let text = textOf(st, o);
    let t = f.targets;
    let modes;
    // "costs {3} less to cast if it targets a creature that was dealt damage this turn": castable counts the discount
    // whenever some target would earn it, so it aims at one that does
    const deal = /costs \{\d+\} less to cast if it targets a (tapped|creature that was dealt damage)/i.exec(text)?.[1];
    if (deal && t?.legal) {
      t = { ...t, legal: t.legal.filter((u) => (/^tapped/i.test(deal) ? st.objects[u]?.tapped : st.objects[u]?.damage > 0)) };
      if (!t.legal.length) continue;
    }
    // a modal spell: the first mode that removes or burns something of the opponent's
    if (f.modes) {
      if ((f.choose || 1) !== 1) continue;
      const m = f.modes.find((x) => x.ok && x.targets && !x.targets.spell && /destroy|exile|damage/i.test(x.text || '') && x.targets.legal.some((u) => theirs(st.objects[u])));
      if (!m) continue;
      modes = [m.index]; t = m.targets; text = m.text;
    }
    const cast = (targets) => ({ type: 'cast', uid: o.uid, face: f.face, targets, ...(modes && { modes }), ...kick(f) });
    if (t) {
      if (t.spell) continue; // a counter: for the opponent's turn
      // "X target creatures": as many of the opponent's (or, helping, its own) as X can pay for
      if (t.x) {
        const pool = t.legal.map((u) => st.objects[u]).filter((x) => x && (helps(text) ? x.controller === pid : x.controller !== pid)).map((x) => x.uid);
        const n = Math.min(pool.length, f.maxX || 0);
        if (!n || (helps(text) && step !== 'main1')) continue;
        return { ...cast(pool.slice(0, n)), x: n };
      }
      // three or more targets: "Destroy six target creatures" (Hex) takes theirs only; "target artifact, target
      // creature, target enchantment, and target land" (Decimate) takes one of theirs of each kind; else not at all
      if (t.min > 2) {
        const pool = t.legal.map((u) => st.objects[u]).filter((x) => x && theirs(x));
        const kinds = [...text.matchAll(/target (artifact|creature|enchantment|land|planeswalker)\b/gi)].map((m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase());
        let pick = null;
        if (kinds.length === t.min && new Set(kinds).size === kinds.length) {
          const used = new Set();
          pick = kinds.map((k) => { const x = pool.find((y) => !used.has(y.uid) && new RegExp(`\\b${k}\\b`).test(typeOf(st, y))); if (x) used.add(x.uid); return x?.uid; });
          if (pick.some((u) => !u)) pick = null;
        } else if (pool.length >= t.min) pick = pool.slice(0, t.min).map((x) => x.uid);
        if (pick) return cast(pick);
        continue;
      }
      // two targets (a fight or bite): my biggest creature at something of theirs it kills
      if (t.min > 1 || t.max > 1) {
        // "3 damage to target creature and 2 damage to target player" (Hungry Flames): their creature and them
        if (/target creature and \d+ damage to target (?:player|opponent)/i.test(text)) {
          const c = best(t.legal.map((u) => st.objects[u]).filter((x) => theirs(x) && isCreature(st, x)), aim);
          if (c && t.legal.includes(opp.id)) return cast([c.uid, opp.id]);
          continue;
        }
        const mine = t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === pid && isCreature(st, x)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
        // "Target player draws two cards … up to one target creature" (Cost of Brilliance): itself, and its own creature
        if (/target (?:player|opponent)\b/i.test(text) && t.legal.includes(opp.id)) {
          if (/target player draws/i.test(text) && t.legal.includes(pid) && /\+1\/\+1 counter|gets \+/.test(text) && (mine || t.min < 2)) return cast(mine ? [pid, mine.uid] : [pid]);
          continue;
        }
        // "Destroy target land. ~ deals 13 damage to target creature." (Into the Maw of Hell): one of theirs for each
        const words = [...text.matchAll(/\btarget (artifact|creature|enchantment|land|planeswalker)\b(?! you control)/gi)].map((m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase());
        if (words.length === 2 && words[0] !== words[1] && !/target \w+ you control/i.test(text)) {
          const pool = t.legal.map((u) => st.objects[u]).filter(theirs);
          const [x, y] = words.map((k) => best(pool.filter((z) => new RegExp(`\\b${k}\\b`).test(typeOf(st, z))), aim));
          if (x && y && x !== y && /destroy|exile|damage/i.test(text)) return cast([x.uid, y.uid]);
          continue;
        }
        const prey = mine && best(t.legal.map((u) => st.objects[u]).filter((x) => theirs(x) && isCreature(st, x) && pt(st, x)[1] <= pt(st, mine)[0]), aim);
        if (prey) return cast([mine.uid, prey.uid]);
        continue;
      }
      const kickedDmg = f.kicker?.max > 0 && /kicked, it deals (\d+) damage instead/.exec(text)?.[1];
      const dmg = Number(kickedDmg || /deals (\d+) damage/.exec(text)?.[1] || 0);
      if (helps(text)) {
        const best = t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === pid && isCreature(st, x)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
        if (best && step === 'main1' && (easy() || !trickOf(st, o))) return cast([best.uid]); // tricks: in combat (trick())
        continue;
      }
      // burn: a lethal shot at any opponent first
      if (dmg) { const dead = best(opps.filter((p) => t.legal.includes(p.id) && p.life <= dmg), (p) => -p.life); if (dead) return cast([dead.id]); }
      // "costs {3} less to cast if it targets a tapped creature": only aimed at tapped ones (it may not afford the rest)
      const tappedOnly = /less to cast if it targets a tapped/i.test(text);
      const objs = t.legal.map((u) => st.objects[u]).filter((x) => theirs(x) && (!tappedOnly || x.tapped));
      const kill = best(objs.filter((x) => isCreature(st, x) && (!dmg || pt(st, x)[1] <= dmg)), aim);
      const walker = best(objs.filter((x) => isWalker(st, x) && (!dmg || (x.counters?.loyalty || 0) <= dmg)), aim);
      const pick = best([kill, walker].filter(Boolean), aim);
      // removal on a creature too small to matter waits for a better one (unless it is all there is to hit)
      if (pick && easy() && ROLL(`waste:${o.uid}`) < 0.5) return cast([pick.uid]); // easy fires removal at whatever
      if (hard() && dmg && t.legal.includes(opp.id) && burnInHand(st, pid) >= opp.life) return cast([opp.id]); // burn them out
      if (pick && (dmg || aim(pick) >= P.removalMin || !/destroy|exile/i.test(text) || oppCreatures.length <= 1)) return cast([pick.uid]);
      if (dmg && t.legal.includes(opp.id)) return cast([opp.id]);
      if (pick && (aim(pick) >= P.removalMin - 2 || oppCreatures.length <= 1)) return cast([pick.uid]);
      // "Target player sacrifices a creature", "… discards two cards", "… loses 3 life": the opponent
      if (!dmg && t.legal.includes(opp.id) && /target (?:player|opponent) (?:sacrifices|discards|loses|mills)/i.test(text)) return cast([opp.id]);
      continue;
    }
    if (modes) continue;
    if (/destroy all creatures/i.test(text)) {
      const value = (list) => list.reduce((n, x) => n + worth(st, x), 0);
      if (oppCreatures.length >= myCreatures.length + 2 && value(oppCreatures) > value(myCreatures) * 1.5 + 4) return { type: 'cast', uid: o.uid, face: f.face, ...kick(f) };
      continue;
    }
    if (/draw|scry/i.test(text) && step === 'main2') return { type: 'cast', uid: o.uid, face: f.face, ...kick(f) };
  }
  return null;
}

// Sacrifice-for-value abilities: a permanent that sacrifices itself (Food, Clue, Blood, Map, Junk,
// Mutagen tokens and cards like them), or one that sacrifices a token it has spare ("Sacrifice a Goblin:
// 2 damage", "Sacrifice a Food: draw"). Paid with mana left over from untapped lands, never by spending
// a Treasure. Sorcery-speed help (explore, +1/+1 counter, impulse draw) in the first main phase; card
// draw, life gain and pings in the second, or at an opponent's end step (`when` 'end').
// (Treasure and Gold need nothing here: auto-pay sacrifices them for mana when lands fall short.)
const manaValue = (cost) => (String(cost || '').match(/\{[^}]+\}/g) || []).reduce((n, sym) => n + (/^\{\d+\}$/.test(sym) ? Number(sym.slice(1, -1)) : /^\{[WUBRGC](\/[WUBRGP])?\}$/.test(sym) ? 1 : 0), 0);
// Food: eaten when hurt; with life to spare it keeps a few (to survive an attack, or for a card that wants one) and eats
// the rest with mana it has no other use for, two at a time so nobody waits long.
const KEEP_FOOD = 2, FOOD_AT_ONCE = 2;
const lifeOf = (ab) => Number(/gain (\d+) life/i.exec(ab.text || '')?.[1] || 0);
const foodsOf = (st, pid) => battlefield(st, pid).filter((o) => /\bFood\b/.test(typeOf(st, o)))
  .map((o) => ({ o, ab: (st.mana?.abilities?.[o.uid] || []).find((ab) => ab.ok && !ab.targets && !ab.sacrifice && lifeOf(ab) && /sacrifice/i.test(`${ab.cost} ${ab.text}`)) })).filter((x) => x.ab);
// The life in the Foods it has the mana to eat now (Treasures too).
function larder(st, pid, me, foods = foodsOf(st, pid)) {
  let mana = Object.values(st.mana?.sources || {}).reduce((n, s) => n + s.units.length, 0) + Object.values(me.manaPool || {}).reduce((n, x) => n + x, 0), gain = 0;
  for (const { ab } of foods) { mana -= manaValue(ab.cost); if (mana < 0) break; gain += lifeOf(ab); }
  return gain;
}
// About to lose `harm` life: a Food to eat now, when eating can keep it alive.
function eatToLive(st, pid, me, harm) {
  if (harm < me.life) return null;
  const foods = foodsOf(st, pid).sort((x, y) => lifeOf(y.ab) - lifeOf(x.ab));
  const gain = larder(st, pid, me, foods);
  return gain && me.life + gain > harm ? { type: 'activate', uid: foods[0].o.uid, index: foods[0].ab.index } : null;
}
function tokenPlay(st, pid, me, opp, hand, when, mem = {}) {
  // untapped lands, and artifacts that tap for mana (never a token: Treasures are kept)
  const spare = battlefield(st, pid).filter((o) => !o.tapped && (isLand(st, o) || (o.card && !isCreature(st, o) && st.mana?.sources?.[o.uid]))).length;
  const foods = foodsOf(st, pid).length, now = `${st.turn.number}:${when}`;
  if (mem.meal?.at !== now) mem.meal = { at: now, had: foods };
  const mine = battlefield(st, pid).filter((o) => isCreature(st, o)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0]);
  const lands = battlefield(st, pid).filter((o) => isLand(st, o)).length;
  const late = when === 'main2' || when === 'end';
  for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
    const o = st.objects[uid];
    if (!o) continue;
    for (const ab of list) {
      if (!ab.ok || ab.loyalty != null || ab.crew || ab.tapWith || ab.hasX || ab.sameMv || ab.counterFrom || ab.slots) continue; // sameMv: Kozilek
      // which costs it pays: a sacrifice, life (keeping 8 to spare), counters off the permanent, the card
      // exiled from its graveyard (encore, embalm, eternalize), or a spare land cycled from hand
      const fromYard = o.zone === 'graveyard' && ab.from === 'graveyard';
      const cycling = o.zone === 'hand' && ab.from === 'hand';
      const onField = o.zone === 'battlefield' && !isLand(st, o);
      if (!fromYard && !cycling && !onField) continue;
      if (/gets \+\d+\/\+\d+/i.test(ab.text || '') && !/counter/i.test(ab.text || '')) continue; // pumps: in combat (combatPump)
      if (ab.life && me.life - ab.life < 8) continue;
      if (cycling) { // flooded: cycle a land in hand for a fresh card
        if (!late || !isLand(st, o) || lands < 6 || !/draw|search/i.test(ab.text || '')) continue;
      }
      if (manaValue(ab.cost) > spare) continue;
      if (/^\s*Equip/.test(ab.text || '')) continue;
      if (/: Add (?:\{|one mana)/.test(ab.text || '')) continue; // mana for a sacrifice or a tapped creature (Ashnod's Altar): not on its own
      let sacrifice = null;
      if (ab.sacrifice) { // "Sacrifice a …": a spare token, never the source itself
        sacrifice = fodderFrom(ab.sacrifice, ab.sacrificeN || 1, uid);
        if (!sacrifice) continue;
      }
      const text = ab.text || '';
      const go = (extra = {}) => ({ type: 'activate', uid, index: ab.index, ...(sacrifice && { sacrifice }), ...(discard && { discard }), ...extra });
      let discard = null;
      if (ab.discard) { // Blood: rummage away a spare land
        const extraLand = hand.find((h) => isLand(st, h) && ab.discard.includes(h.uid) && lands >= 4);
        if (!extraLand) continue;
        discard = extraLand.uid;
      }
      if (ab.targets) {
        const dmg = Number(/deals? (\d+) damage/i.exec(text)?.[1] || 0);
        if (dmg) { // a ping: something of theirs it kills, else their face
          if (!late) continue;
          const dead = best(opponents(st, pid).filter((p) => ab.targets.includes(p.id) && p.life <= dmg), (p) => -p.life);
          if (dead) return go({ targets: [dead.id] });
          const kill = best(ab.targets.map((u) => st.objects[u]).filter((x) => x && x.controller !== pid && isCreature(st, x) && pt(st, x)[1] <= dmg), aim);
          if (kill) return go({ targets: [kill.uid] });
          // their face: only with a non-creature token to spare, or for the last points of life
          const fodderIsBody = sacrifice && isCreature(st, st.objects[[].concat(sacrifice)[0]]);
          if (opp && ab.targets.includes(opp.id) && (!fodderIsBody || opp.life <= dmg)) return go({ targets: [opp.id] });
          continue;
        }
        if (/destroy|exile/i.test(text) && !/graveyard/i.test(text)) { // removal: their biggest creature
          if (!late) continue;
          const t = best(ab.targets.map((u) => st.objects[u]).filter((x) => x && x.controller !== pid && (isCreature(st, x) || isWalker(st, x))), aim);
          if (t) return go({ targets: [t.uid] });
          continue;
        }
        if (when !== 'main1') continue;
        const t = mine.find((c) => ab.targets.includes(c.uid));
        if (t && /explore|\+1\/\+1 counter/i.test(text)) return go({ targets: [t.uid] });
        continue;
      }
      if (fromYard) { if (when === 'main1' && /token cop/i.test(text)) return go(); continue; }
      if (cycling) return go();
      if (/exile the top card/i.test(text)) { if (when === 'main1') return go(); continue; }
      if (!late) continue;
      if (/draw/i.test(text)) return go(discard ? { discard } : {});
      const life = lifeOf(ab);
      if (life && me.life <= (st.mode?.life || 20) - life) return go();
      if (life && foods > KEEP_FOOD && mem.meal.had - foods < FOOD_AT_ONCE && foodsOf(st, pid).some((x) => x.o.uid === uid && x.ab === ab)) return go();
    }
  }
  return null;
}

// Its creatures in a fight, each with what it fights: a blocker alone against its attacker, an attacker against its blockers.
function fights(st, pid) {
  const all = st.zones.battlefield.map((u) => st.objects[u]).filter(Boolean);
  return all.filter((o) => o.controller === pid && isCreature(st, o)).map((o) => {
    const foes = o.blocking ? all.filter((a) => a.uid === o.blocking) : o.attacking ? all.filter((b) => b.blocking === o.uid) : [];
    // a blocker with company: the others' damage counts too, so the attacker may be dying anyway
    return { o, foes: o.blocking && all.some((b) => b.blocking === o.blocking && b.uid !== o.uid) ? [] : foes };
  }).filter((x) => x.foes.length);
}
// The pump abilities it can pay for with spare lands: { uid, ab, p, t, cost }.
function pumpAbilities(st) {
  return Object.entries(st.mana?.abilities || {}).filter(([uid]) => st.objects[uid]?.zone === 'battlefield').flatMap(([uid, list]) => list
    .filter((ab) => ab.ok && ab.loyalty == null && !ab.sacrifice && !ab.discard && !ab.tapWith && !ab.life && !ab.hasX && !/\{T\}|sacrifice/i.test(ab.cost || '') && manaValue(ab.cost) > 0)
    .map((ab) => ({ uid, ab, cost: manaValue(ab.cost), m: /gets \+(\d+)\/([+-])(\d+)/i.exec(ab.text || '') })).filter((x) => x.m)
    .map(({ m, ...x }) => ({ ...x, p: +m[1], t: (m[2] === '-' ? -1 : 1) * +m[3] })));
}
// Spare mana into a creature's own pump when enough of it turns the fight ("{B}: this creature gets +1/+1").
function pumpFight(st, pid) {
  const spare = battlefield(st, pid).filter((o) => isLand(st, o) && !o.tapped).length;
  const pumps = pumpAbilities(st).filter((x) => x.cost <= spare);
  if (!pumps.length) return null;
  for (const { o, foes } of fights(st, pid)) {
    const as = fight(st, o, foes);
    for (const { uid, ab, p, t, cost } of pumps) {
      if (ab.targets ? !ab.targets.includes(o.uid) : uid !== o.uid) continue;
      const most = /only once each turn/i.test(ab.text) ? 1 : Math.floor(spare / cost);
      for (let n = 1; n <= most; n++) if (fight(st, o, foes, { p: p * n, t: t * n }) > as) return { type: 'activate', uid, index: ab.index, ...(ab.targets && { targets: [o.uid] }) };
    }
  }
  return null;
}

// After blocks: pump its unblocked attackers with spare land mana ("{R}: this creature gets +1/+0",
// Firebreathing; "{1}: target creature gets +1/+1" aimed at one of them).
function combatPump(st, pid) {
  const spare = battlefield(st, pid).filter((o) => isLand(st, o) && !o.tapped).length;
  const all = st.zones.battlefield.map((u) => st.objects[u]).filter(Boolean);
  const free = battlefield(st, pid).filter((o) => o.attacking && !all.some((b) => b.blocking === o.uid)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0]);
  if (!free.length) return null;
  for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
    if (st.objects[uid]?.zone !== 'battlefield') continue;
    for (const ab of list) {
      if (!ab.ok || ab.loyalty != null || ab.sacrifice || ab.discard || ab.tapWith || ab.life || ab.hasX || /\{T\}|sacrifice/i.test(ab.cost || '')) continue;
      if (!/gets \+[1-9]\d*\/\+\d+/i.test(ab.text || '') || manaValue(ab.cost) > spare || manaValue(ab.cost) === 0) continue;
      if (ab.targets) { const t = free.find((o) => ab.targets.includes(o.uid)); if (t) return { type: 'activate', uid, index: ab.index, targets: [t.uid] }; continue; }
      if (free.some((o) => o.uid === uid)) return { type: 'activate', uid, index: ab.index };
    }
  }
  return null;
}
