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
  && (!has(st, atk, 'intimidate') || isArtifact(st, b) || colors(st, b).some((x) => colors(st, atk).includes(x)));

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

  const opp = st.players.find((p) => p.id !== pid && !p.lost);
  // A choice the engine waits on (a trigger's target, a search, the legend rule).
  const ch = st.choice;
  if (ch?.mine) {
    const ownerOf = (v) => st.objects[v]?.controller ?? (st.players.some((p) => p.id === v) ? v : null);
    const mineFirst = (ch.min ?? 1) === 0 || ch.kind === 'legend';
    const sorted = ch.options.filter((o) => !o.disabled).sort((x, y) => ((ownerOf(x.value) === pid) === mineFirst ? -1 : 1) - ((ownerOf(y.value) === pid) === mineFirst ? -1 : 1));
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
    const incoming = attackers.filter((a) => !mine.some((b) => b.blocking === a.uid)).reduce((n, a) => n + pt(st, a)[0], 0);
    for (const atk of attackers) {
      if (mine.some((b) => b.blocking === atk.uid)) continue;
      if (has(st, atk, 'menace')) continue; // one blocker can't; the bot doesn't double-block
      const [ap, at] = pt(st, atk);
      const legal = st.mana?.blocks; // the server's word on what may block what (fear, intimidate…)
      const free = mine.filter((x) => !used.has(x.uid) && !x.blocking && (legal ? !!legal[x.uid]?.includes(atk.uid) : canBlock(st, x, atk)));
      const b = free.find((x) => pt(st, x)[1] > ap) // survives
        || free.find((x) => pt(st, x)[0] >= at && rng() < 0.6) // trades
        || (incoming >= me.life ? free[0] : null); // chump to live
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
    // A planeswalker: its plus (or zero) ability each turn, aimed at an opponent's permanent when it targets.
    for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
      const abs = list.filter((ab) => ab.ok && ab.loyalty != null && ab.loyalty >= 0).sort((x, y) => y.loyalty - x.loyalty);
      for (const ab of abs) {
        if (!ab.targets) return { type: 'activate', uid, index: ab.index };
        const t = ab.targets.find((u) => (st.objects[u] ? st.objects[u].controller !== pid : u !== pid));
        if (t) return { type: 'activate', uid, index: ab.index, targets: [t] };
        if (ab.upTo) return { type: 'activate', uid, index: ab.index, targets: [] };
      }
    }
    // Equip: the biggest creature that has nothing on it yet.
    for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
      for (const ab of list) {
        if (!ab.ok || !/^Equip/.test(ab.text) || !ab.targets?.length || st.objects[uid]?.attachedTo) continue;
        const best = ab.targets.map((u) => st.objects[u]).filter(Boolean).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
        if (best) return { type: 'activate', uid, index: ab.index, targets: [best.uid] };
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
    // Attack with each creature that no untapped opposing creature can block and kill while surviving.
    const blockers = battlefield(st, opp.id).filter((o) => isCreature(st, o) && !o.tapped);
    for (const o of battlefield(st, pid)) {
      if (!canAttack(st, o)) continue;
      const [p, t] = pt(st, o);
      const bad = blockers.some((b) => canBlock(st, b, o) && pt(st, b)[0] >= t && pt(st, b)[1] > p);
      if (!bad && p > 0) return { type: 'attack', uid: o.uid, target: opp.id };
    }
    return { type: 'nextStep' }; // confirm (no attackers: combat goes by)
  }
  if (step === 'blockers' && c?.declared && c.waiting?.length) return null; // the defender is choosing
  if (step === 'blockers' && c?.declared) { const pump = combatPump(st, pid); if (pump) return pump; }
  return { type: 'nextStep' };
}

// A noncreature spell worth casting now: removal or burn at the opponent's biggest creature it kills
// (or their face, for burn), a pump on its own best creature, card draw in the second main phase, a
// board wipe when it is behind on creatures. Counters stay in hand; additional and alternative costs
// are left alone.
// Kicker: paid whenever it can be (as many times as it can, for multikicker).
// An additional cost to discard a card: a land if it holds one, else its cheapest card.
let pickFrom = null;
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
  const oppCreatures = battlefield(st, opp.id).filter((o) => isCreature(st, o));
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
      const m = f.modes.find((x) => x.ok && x.targets && !x.targets.spell && /destroy|exile|damage/i.test(x.text || '') && x.targets.legal.some((u) => st.objects[u]?.controller === opp.id));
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
        const prey = mine && t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === opp.id && isCreature(st, x) && pt(st, x)[1] <= pt(st, mine)[0])
          .sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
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
      const kill = t.legal.map((u) => st.objects[u]).filter((x) => x && x.controller === opp.id && isCreature(st, x) && (!dmg || pt(st, x)[1] <= dmg))
        .sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
      if (kill) return cast([kill.uid]);
      if (dmg && t.legal.includes(opp.id)) return cast([opp.id]);
      // "Target player sacrifices a creature", "… discards two cards", "… loses 3 life": the opponent
      if (!dmg && t.legal.includes(opp.id) && /target (?:player|opponent) (?:sacrifices|discards|loses|mills)/i.test(text)) return cast([opp.id]);
      continue;
    }
    if (modes) continue;
    if (/destroy all creatures/i.test(text)) {
      if (oppCreatures.length >= myCreatures.length + 2) return { type: 'cast', uid: o.uid, face: f.face, ...kick(f) };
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
      if (!ab.ok || ab.loyalty != null || ab.crew || ab.hasX) continue;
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
      const go = (extra = {}) => ({ type: 'activate', uid, index: ab.index, ...(sacrifice && { sacrifice }), ...extra });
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
          const kill = ab.targets.map((u) => st.objects[u]).filter((x) => x && x.controller !== pid && isCreature(st, x) && pt(st, x)[1] <= dmg).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
          if (kill) return go({ targets: [kill.uid] });
          // their face: only with a non-creature token to spare, or for the last points of life
          const fodderIsBody = sacrifice && isCreature(st, st.objects[[].concat(sacrifice)[0]]);
          if (opp && ab.targets.includes(opp.id) && (!fodderIsBody || opp.life <= dmg)) return go({ targets: [opp.id] });
          continue;
        }
        if (/destroy|exile/i.test(text) && !/graveyard/i.test(text)) { // removal: their biggest creature
          if (!late) continue;
          const t = ab.targets.map((u) => st.objects[u]).filter((x) => x && x.controller !== pid && isCreature(st, x)).sort((x, y) => pt(st, y)[0] - pt(st, x)[0])[0];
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
      if (!ab.ok || ab.loyalty != null || ab.sacrifice || ab.life || ab.hasX || /\{T\}|sacrifice/i.test(ab.cost || '')) continue;
      if (!/gets \+[1-9]\d*\/\+\d+/i.test(ab.text || '') || manaValue(ab.cost) > spare || manaValue(ab.cost) === 0) continue;
      if (ab.targets) { const t = free.find((o) => ab.targets.includes(o.uid)); if (t) return { type: 'activate', uid, index: ab.index, targets: [t.uid] }; continue; }
      if (free.some((o) => o.uid === uid)) return { type: 'activate', uid, index: ab.index };
    }
  }
  return null;
}
