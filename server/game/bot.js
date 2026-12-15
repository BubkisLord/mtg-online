// A rudimentary bot: a rules-only player that decides from its own view, stateFor(pid), exactly
// what a client would see, and sends only the intents the table UI sends: keep, play a land, cast
// (auto-paid, auto-targeted), attack, block, Counter, pass, Next step, discard to seven. It never
// uses a sandbox tool. The server seats it (index.js runs it on a timer); the whole-game tests drive
// it directly (test/driver.js).
//
// Its plan is simple: keep any hand, play a land, cast its biggest creature, aim removal and burn at
// the opponent's biggest creature (or their face), pump its own, draw cards, equip, counter the
// opponent's spells when it can, attack where no blocker eats the attacker, block to survive or trade
// (or chump when the attack would kill it), and discard lands first at cleanup. Choices: an optional
// one ("you may", "up to") takes its own things, a forced one the opponent's.
//
//   decide(game, pid, rng) -> an action, or null (nothing to do: waiting on someone else)
import { counterPT } from '../../public/counters.js';

const typeOf = (st, o) => {
  const c = o && st.cards[o.card];
  return c ? (c.faces?.[o.face || 0]?.type || c.type || '') : '';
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
  return isCreature(st, o) && !o.tapped && !o.attacking && !has(st, o, 'defender') && !has(st, o, 'cantattack') && (!o.summoningSick || has(st, o, 'haste'));
}
// Could this creature block that attacker? (flying needs flying or reach)
// (fear: artifact or black; intimidate: artifact or a shared colour; can't be blocked at all)
const colors = (st, o) => st.cards[o.card]?.colors || o.token?.colors || [];
const isArtifact = (st, o) => /\bArtifact\b/.test(o.live?.type || typeOf(st, o));
const canBlock = (st, b, atk) => isCreature(st, b) && !b.tapped && !has(st, b, 'cantblock') && !has(st, atk, 'unblockable')
  && (!has(st, atk, 'flying') || has(st, b, 'flying') || has(st, b, 'reach'))
  && (!has(st, atk, 'fear') || isArtifact(st, b) || colors(st, b).includes('B'))
  && (!has(st, atk, 'intimidate') || isArtifact(st, b) || colors(st, b).some((x) => colors(st, atk).includes(x)))
  && (!has(st, atk, 'skulk') || pt(st, b)[0] <= pt(st, atk)[0]);


// ---- Who and what to aim at ----------------------------------------------------------------
// worth: how much a permanent matters (a creature's stats and keywords, a planeswalker's loyalty,
// a commander). threat: how dangerous an opponent is to this bot (their board, the damage they've
// sent its way lately, how close they are to dying, commander damage they've dealt it). The bot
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
export function threat(st, pid, p, mem) {
  const board = battlefield(st, p.id).filter((o) => !isLand(st, o)).reduce((n, o) => n + worth(st, o), 0);
  const low = Math.max(0, (startLife(st) - p.life) / startLife(st)) * 12; // nearly dead: worth finishing
  const dealt = Object.entries(st.players.find((x) => x.id === pid)?.commanderDamage || {})
    .reduce((n, [cid, d]) => n + (st.objects[cid]?.controller === p.id ? d : 0), 0);
  return board + low + 2 * (mem?.grudge[p.id] || 0) + dealt * 0.8;
}
const opponents = (st, pid) => st.players.filter((p) => p.id !== pid && !p.lost);
// How much an opponent's thing is worth removing: its worth, more when its controller is the big threat.
function aimer(st, pid, mem) {
  const opps = opponents(st, pid);
  const th = Object.fromEntries(opps.map((p) => [p.id, threat(st, pid, p, mem)]));
  const top = Math.max(1, ...Object.values(th));
  return (o) => worth(st, o) * (0.7 + 0.6 * ((th[o.controller] ?? 0) / top));
}
const best = (list, score) => list.reduce((b, x) => (b == null || score(x) > score(b) ? x : b), null);
const deathtouch = (st, o) => has(st, o, 'deathtouch');
// Would blocker b kill the attacker and live?
const eats = (st, b, atk) => { const [bp, bt] = pt(st, b), [ap, at] = pt(st, atk); return (bp >= at || deathtouch(st, b)) && bt > ap && !deathtouch(st, atk); };

export function decide(game, pid, rng = Math.random) {
  const st = game.stateFor(pid);
  fodderFrom = fodderPicker(st, pid);
  const me = st.players.find((p) => p.id === pid);
  if (!me || me.lost) return null;

  if (st.phase === 'mulligan') {
    if (!me.kept) return { type: 'keep' };
    if (me.toBottom > 0) return { type: 'bottom', uids: st.zones.byPlayer[pid].hand.slice(0, me.toBottom) };
    return null;
  }
  if (st.phase !== 'playing') return null;
  if (st.suggestLoss?.pid === pid) return { type: 'concede' }; // a state-based loss the table only suggests

  const mem = memoryOf(game, st, pid);
  remember(st, pid, mem);
  aim = aimer(st, pid, mem);
  // the focus: the opponent most worth hitting
  const opp = best(opponents(st, pid), (p) => threat(st, pid, p, mem));
  if (!opp) return st.priority?.mine ? { type: 'pass' } : null;
  // A choice the engine waits on (a trigger's target, a search, the legend rule).
  const ch = st.choice;
  if (ch?.mine) {
    const ownerOf = (v) => st.objects[v]?.controller ?? (st.players.some((p) => p.id === v) ? v : null);
    const mineFirst = (ch.min ?? 1) === 0 || ch.kind === 'legend';
    const rank = (v) => (st.objects[v] ? (st.objects[v].controller === pid ? worth(st, st.objects[v]) : aim(st.objects[v])) : st.players.some((p) => p.id === v && v !== pid) ? threat(st, pid, st.players.find((p) => p.id === v), mem) : 0);
    const group = (v) => ((ownerOf(v) === pid) === mineFirst ? 0 : 1);
    const sorted = ch.options.filter((o) => !o.disabled).map((o, i) => ({ o, i }))
      .sort((x, y) => group(x.o.value) - group(y.o.value) || (ch.kind === 'legend' ? x.i - y.i : rank(y.o.value) - rank(x.o.value) || x.i - y.i)).map((x) => x.o);
    const take = sorted.filter((o) => ch.kind !== 'trigger' || (ch.min ?? 1) > 0 || ownerOf(o.value) === pid || ownerOf(o.value) == null).slice(0, ch.max ?? 1);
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
    const counter = theirs && (st.mana?.responses || []).find((r) => r.counter && r.targets.includes(top));
    if (counter) return { type: 'cast', uid: counter.uid, face: counter.face, targets: [top] };
    // An opponent's end step with nothing on the stack: crack a Clue, eat a Food with the mana it held up.
    if (!top && st.turn.step === 'end' && st.turn.active !== pid) {
      const hand = st.zones.byPlayer[pid].hand.map((u) => st.objects[u]).filter(Boolean);
      const used = tokenPlay(st, pid, me, opp, hand, 'end');
      if (used) return used;
    }
    return { type: 'pass' };
  }
  if (pr || st.zones.stack.length) return null;

  const c = st.combat;
  const step = st.turn.step;
  const active = st.turn.active === pid;

  // Defending: block an attacker with a creature that survives it or trades with it (or chump when
  // the attack would be lethal), one block at a time, then confirm.
  if (step === 'blockers' && c?.declared && c.defenders.includes(pid) && !c.blocksDone.includes(pid)) {
    const attackers = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o?.attacking === pid);
    const mine = battlefield(st, pid).filter((o) => isCreature(st, o));
    const used = new Set(mine.filter((o) => o.blocking).map((o) => o.uid));
    const incoming = attackers.filter((a) => !mine.some((b) => b.blocking === a.uid)).reduce((n, a) => n + pt(st, a)[0] * (has(st, a, 'double strike') ? 2 : 1), 0);
    // the most dangerous attackers first; each takes the cheapest blocker that eats it, else a fair trade,
    // else (when the attack would be lethal) the cheapest chump
    for (const atk of [...attackers].sort((x, y) => worth(st, y) - worth(st, x))) {
      if (mine.some((b) => b.blocking === atk.uid)) continue;
      if (has(st, atk, 'menace')) continue; // one blocker can't; the bot doesn't double-block
      const [ap, at] = pt(st, atk);
      const legal = st.mana?.blocks; // the server's word on what may block what (fear, intimidate…)
      const free = mine.filter((x) => !used.has(x.uid) && !x.blocking && (legal ? !!legal[x.uid]?.includes(atk.uid) : canBlock(st, x, atk)))
        .sort((x, y) => worth(st, x) - worth(st, y));
      const survives = (x) => pt(st, x)[1] > ap && !deathtouch(st, atk);
      const kills = (x) => pt(st, x)[0] >= at || deathtouch(st, x);
      const b = free.find((x) => survives(x) && kills(x))
        || free.find((x) => survives(x) && ap > 0)
        || free.find((x) => kills(x) && worth(st, atk) >= worth(st, x) - (rng() < 0.5 ? 1 : 0))
        || (incoming >= me.life ? free[0] : null);
      if (b) return { type: 'block', uid: b.uid, attacker: atk.uid };
    }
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
    // Cast the biggest creature it can; hold counters for the opponent's turn.
    // (the creature face itself: an adventure's cheaper spell half doesn't count)
    pickFrom = (uids) => [...uids].sort((x, y) => (isLand(st, st.objects[y]) - isLand(st, st.objects[x])) || (mv(st, st.objects[x]) - mv(st, st.objects[y])))[0];
    const creatureFace = (o) => castable[o.uid]?.find((f) => f.ok && f.now && f.normal !== false && payable(f) && /\bCreature\b/.test(st.cards[o.card]?.faces?.[f.face || 0]?.type || st.cards[o.card]?.type || ''));
    const spells = hand.filter((o) => isCreature(st, o) && creatureFace(o))
      .sort((x, y) => mv(st, y) - mv(st, x));
    if (spells.length) { const f = creatureFace(spells[0]); return { type: 'cast', uid: spells[0].uid, face: f.face, ...kick(f) }; }
    const other = spellPlay(st, pid, opp, hand, castable, step);
    if (other) return other;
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
    const used = tokenPlay(st, pid, me, opp, hand, step);
    if (used) return used;
    return step === 'main1' ? { type: 'nextStep', to: 'attackers' } : { type: 'nextStep' };
  }
  if (step === 'attackers' && c && !c.declared) {
    // Goaded creatures (and ones that attack each combat if able) attack first, at a player who didn't goad them where there is one.
    for (const o of battlefield(st, pid)) {
      if (!(o.goadedBy?.length || has(st, o, 'attackseachcombat')) || !canAttack(st, o)) continue;
      const opps = st.players.filter((x) => x.id !== pid && !x.lost);
      const others = opps.filter((x) => !(o.goadedBy || []).includes(x.id));
      const t = (others.length ? others : opps)[0];
      if (t) return { type: 'attack', uid: o.uid, target: t.id };
    }
    const plan = attackPlan(st, pid, me, mem);
    const next = plan.find((x) => !st.objects[x.uid].attacking);
    if (next) return { type: 'attack', uid: next.uid, target: next.target, ...(next.at && { at: next.at }) };
    return { type: 'nextStep' }; // confirm (no attackers: combat goes by)
  }
  if (step === 'blockers' && c?.declared && c.waiting?.length) return null; // the defender is choosing
  if (step === 'blockers' && c?.declared) { const pump = combatPump(st, pid); if (pump) return pump; }
  return { type: 'nextStep' };
}


// The attack, planned whole each time (the bot declares one creature per call):
// 1. anyone it can kill this turn dies (the biggest threat among them);
// 2. otherwise it keeps home enough blockers to survive the crack-back from the most dangerous opponent;
// 3. each other creature attacks where no blocker eats it: a planeswalker it can finish (or one near its
//    ultimate), else the focus opponent, else any opponent it can safely hit.
function attackPlan(st, pid, me, mem) {
  const opps = opponents(st, pid);
  const mine = battlefield(st, pid).filter((o) => isCreature(st, o));
  const ready = mine.filter((o) => canAttack(st, o) || o.attacking);
  const power = (o) => pt(st, o)[0] * (has(st, o, 'double strike') ? 2 : 1);
  const blockersOf = (p) => battlefield(st, p.id).filter((o) => isCreature(st, o) && !o.tapped);
  const canBeBlockedBy = (o, p) => blockersOf(p).filter((b) => canBlock(st, b, o));
  // lethal: their untapped blockers stop the biggest attackers one each (menace needs two)
  const lethalOn = (p) => {
    const atk = ready.filter((o) => power(o) > 0 && (!o.attacking || o.attacking === p.id)).sort((x, y) => power(y) - power(x));
    let blockers = blockersOf(p).length, dmg = 0;
    for (const o of atk) {
      const need = has(st, o, 'menace') ? 2 : 1;
      if (canBeBlockedBy(o, p).length && blockers >= need) { blockers -= need; if (has(st, o, 'trample')) dmg += Math.max(0, power(o) - 3); continue; }
      dmg += power(o);
    }
    return dmg >= p.life;
  };
  const killable = opps.filter(lethalOn);
  if (killable.length) {
    const victim = best(killable, (p) => threat(st, pid, p, mem));
    return ready.filter((o) => power(o) > 0 && canAttack(st, o)).map((o) => ({ uid: o.uid, target: victim.id }));
  }
  // crack-back: the most any one opponent could swing at it next turn
  const swing = Math.max(0, ...opps.map((p) => battlefield(st, p.id).filter((o) => isCreature(st, o) && !has(st, o, 'defender')).reduce((n, o) => n + power(o), 0)));
  const theirBiggest = opps.flatMap((p) => battlefield(st, p.id).filter((o) => isCreature(st, o))).map(power).sort((x, y) => y - x);
  const home = new Set();
  let left = swing;
  for (const o of [...mine].filter((o) => !has(st, o, 'vigilance') && !o.attacking).sort((x, y) => pt(st, y)[1] - pt(st, x)[1])) {
    if (left < me.life) break;
    home.add(o.uid); left -= theirBiggest[home.size - 1] || 0;
  }
  const focus = best(opps, (p) => threat(st, pid, p, mem));
  const walkers = st.zones.battlefield.map((u) => st.objects[u]).filter((o) => o && o.controller !== pid && isWalker(st, o) && opps.some((p) => p.id === o.controller));
  const plan = [];
  const hitWalker = {};
  for (const o of ready) {
    if (o.attacking || home.has(o.uid)) continue;
    const p = power(o);
    if (p <= 0) continue;
    const safe = (q) => !blockersOf(q).some((b) => canBlock(st, b, o) && eats(st, b, o));
    const w = walkers.filter((x) => safe(opps.find((q) => q.id === x.controller)) && (x.counters?.loyalty || 0) - (hitWalker[x.uid] || 0) > 0)
      .sort((x, y) => aim(y) - aim(x))
      .find((x) => p >= (x.counters?.loyalty || 0) - (hitWalker[x.uid] || 0) || (x.counters?.loyalty || 0) >= 5);
    if (w) { hitWalker[w.uid] = (hitWalker[w.uid] || 0) + p; plan.push({ uid: o.uid, target: w.controller, at: w.uid }); continue; }
    const q = safe(focus) ? focus : best(opps.filter(safe), (x) => threat(st, pid, x, mem));
    if (q) plan.push({ uid: o.uid, target: q.id });
  }
  return plan;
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
const kick = (f) => ({
  ...(f?.kicker?.max > 0 && { kicked: f.kicker.multi ? f.kicker.max : true }),
  ...(f?.discard?.length && pickFrom && { discard: pickFrom(f.discard) }),
  ...(f?.sacrifice && fodderFrom(f.sacrifice) && { sacrifice: fodderFrom(f.sacrifice) }),
  ...(f?.hasX && !f.xLife && f.maxX > 0 && !(f?.kicker?.max > 0) && !f.needsHelp && { x: f.maxX }), // X spells: as big as it can pay
  // convoke / delve / improvise: only when mana alone can't, with the fewest helpers (the server's pick)
  ...(f?.needsHelp && f.help?.least && { convoke: f.help.least.convoke, delve: f.help.least.delve }),
});
// Whether the bot can pay a spell's additional costs (a sacrifice only with a spare token).
const payable = (f) => (!f.sacrifice || !!fodderFrom(f.sacrifice)) && (!f.discard || f.discard.length > 0) && (!f.needsHelp || !!f.help?.least);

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
      // two targets (a fight or bite): my biggest creature at something of theirs it kills
      if (t.min > 1 || t.max > 1) {
        const mine = t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === pid && isCreature(st, x)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
        const prey = mine && best(t.legal.map((u) => st.objects[u]).filter((x) => theirs(x) && isCreature(st, x) && pt(st, x)[1] <= pt(st, mine)[0]), aim);
        if (prey) return cast([mine.uid, prey.uid]);
        continue;
      }
      const kickedDmg = f.kicker?.max > 0 && /kicked, it deals (\d+) damage instead/.exec(text)?.[1];
      const dmg = Number(kickedDmg || /deals (\d+) damage/.exec(text)?.[1] || 0);
      if (helps(text)) {
        const best = t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === pid && isCreature(st, x)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
        if (best && step === 'main1') return cast([best.uid]);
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
      if (pick && (dmg || aim(pick) >= 5 || !/destroy|exile/i.test(text) || oppCreatures.length <= 1)) return cast([pick.uid]);
      if (dmg && t.legal.includes(opp.id)) return cast([opp.id]);
      if (pick) return cast([pick.uid]);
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
function tokenPlay(st, pid, me, opp, hand, when) {
  const spare = battlefield(st, pid).filter((o) => isLand(st, o) && !o.tapped).length;
  const mine = battlefield(st, pid).filter((o) => isCreature(st, o)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0]);
  const lands = battlefield(st, pid).filter((o) => isLand(st, o)).length;
  const late = when === 'main2' || when === 'end';
  for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
    const o = st.objects[uid];
    if (!o) continue;
    for (const ab of list) {
      if (!ab.ok || ab.loyalty != null || ab.crew || ab.tapWith || ab.hasX) continue;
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
      const life = /gain (\d+) life/i.exec(text);
      if (life && me.life <= (st.mode?.life || 20) - Number(life[1])) return go();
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
