// The sandbox tools that apply to an object or a player, as action lists for the preview strip
// (preview.js) or the built-in context menu: [{ label, key?, run, danger?, group? }].
import { keyLabel, cardOf, isLand, isPermanentCard, isCreature, isCreatureObj, objType, typeOf, cantAttackReason, cardName, printedPT, COLOR_NAME, clamp } from './util.js';
import { parseCardText } from './cardtext.js';
import { ptCounter } from '../counters.js';
import { quickCost } from './quick-cost.js';
import { slotOptions } from './pick-bar.js';

export function zoneOf(state, uid) {
  const z = state.zones;
  if (z.battlefield.includes(uid)) return 'battlefield';
  if (z.stack.includes(uid)) return 'stack';
  if (z.exile.includes(uid)) return 'exile';
  for (const [pid, pz] of Object.entries(z.byPlayer || {})) {
    if (pz.hand?.includes(uid)) return 'hand';
    if (pz.graveyard?.includes(uid)) return 'graveyard';
    if (pz.command?.includes(uid)) return 'command';
    if (pz.libraryTop?.includes(uid)) return 'library';
  }
  if (state.peek?.uids?.includes(uid)) return state.peek.from === 'hand' ? 'peekHand' : 'library';
  return state.objects[uid]?.zone || null;
}

// A spell is paid for: moving a card onto the stack, or a nonland card from hand or the command zone
// onto the battlefield, is a cast (unless `free`, for effects that skip the cost).
export function needsCast(ctx, uid, to) {
  const obj = ctx.state.objects[uid];
  if (!obj || obj.token) return false;
  const from = zoneOf(ctx.state, uid);
  if (to === 'stack') return from !== 'stack';
  return to === 'battlefield' && (from === 'hand' || from === 'command') && !isLand(cardOf(ctx.state, obj));
}
// A table with the sandbox off: nothing is done by hand (server/game/by-hand.js refuses it; here it isn't offered).
export const noHands = (ctx) => ctx.state?.options?.sandbox === false;
export const sayNoHands = (ctx) => ctx.ui.toast('Nothing is done by hand at this table. If a card isn’t doing what it should, use Report a problem in the table menu', { ms: 4200 });

// What the server says I can pay for and cast now (hand and command zone); elsewhere the server decides.
export function canCast(ctx, uid) {
  const faces = ctx.state.mana?.castable?.[uid];
  return !faces || faces.some((f) => f.ok && f.now !== false && !f.land);
}
// A land in my hand: can I play it now? (The server says: own turn, main phase, empty stack, once a turn.)
export function landNow(ctx, uid) {
  const f = (ctx.state.mana?.castable?.[uid] || []).find((x) => x.land);
  return f ? { ok: f.now !== false, why: f.late || null } : { ok: true, why: null };
}
// A spell in my hand with a land on its back (Turntimber Symbiosis): that land, as the server lists it.
export const backLand = (ctx, uid) => (isLand(cardOf(ctx.state, ctx.state.objects[uid])) ? null : (ctx.state.mana?.castable?.[uid] || []).find((f) => f.land) || null);
const playBack = (ctx, uid, f) => moveObj(ctx, uid, 'battlefield', { play: true, face: f.face });
// Why it can't be cast now, for a toast or a menu label: no mana, or sorcery-speed timing.
export function whyNotCast(ctx, uid) {
  const spells = (ctx.state.mana?.castable?.[uid] || []).filter((f) => !f.land);
  if (!spells.length || spells.some((f) => f.ok && f.now !== false)) return null;
  const paid = spells.find((f) => f.ok);
  return paid ? { timing: true, text: paid.late } : { timing: false, text: 'not enough mana' };
}
// The cast menu items for a card in hand or another zone: Cast, Cast choosing the mana, and Cast
// anyway (ignoring timing) when only the timing is in the way.
function castItems(ctx, uid) {
  const faces = (ctx.state.mana?.castable?.[uid] || []).filter((f) => !f.land);
  const ok = canCast(ctx, uid);
  const why = whyNotCast(ctx, uid);
  const fromYard = faces.some((f) => f.from === 'graveyard');
  const cost = faces.length === 1 && faces[0].cost && !fromYard ? (faces[0].payLife != null ? ` for ${faces[0].payLife} life` : ` ${faces[0].cost}`) : ''; // payLife: Bolas's Citadel
  const out = [];
  if (!fromYard) {
    const normal = !faces.length || faces.some((f) => f.normal !== false && f.ok && f.now !== false);
    const late = faces.find((f) => f.now === false)?.late;
    out.push({ label: normal ? `Cast${cost}` : `Cast${cost} (${late || why?.text || 'not enough mana'})`, group: 'primary', cast: true, disabled: !normal, run: () => castCard(ctx, uid) });
    out.push({ label: 'Cast, choosing the mana…', group: 'primary', cast: true, disabled: !normal, run: () => castCard(ctx, uid, { manual: true }) });
  }
  // alternative costs: flashback (from a graveyard), evoke, spectacle, overload
  for (const f of faces) {
    for (const a of f.alts || []) {
      const can = a.ok && (f.now !== false || a.anyTime);
      const why2 = a.met === false ? (a.why ? `only if ${a.why}` : 'no opponent lost life this turn') : !a.ok ? 'not enough mana' : f.now === false ? f.late : '';
      out.push({ label: `Cast with ${a.alt} ${a.cost}${why2 ? ` (${why2})` : ''}`, group: 'primary', disabled: !can, run: () => castCard(ctx, uid, { alt: a.alt }) });
    }
  }
  if (why?.timing) out.push({ label: 'Cast anyway (ignore timing)', group: 'primary', hands: true, run: () => castCard(ctx, uid, { anyway: true }) });
  return out;
}

// Name what a target is: a player, a card, or a face-down one.
export function targetLabel(state, t, me) {
  const p = state.players.find((x) => x.id === t);
  if (p) return p.id === me ? `${p.name} (you)` : p.name;
  const o = state.objects[t];
  const c = o && cardOf(state, o);
  if (!c || o.faceDown) return o?.zone === 'stack' ? 'a face-down spell' : 'a face-down card';
  const owner = state.players.find((x) => x.id === o.controller);
  const where = o.zone === 'stack' ? ' (spell)' : o.zone === 'graveyard' ? ' (graveyard)' : owner && o.controller !== me ? ` (${owner.name}'s)` : '';
  return `${cardName(c, o.face || 0)}${where}`;
}

// Targets that get different things: a prompt for each ("Destroy target creature", then "Put a counter on target creature you
// control"; server/game/target-slots.js), the earlier ones staying marked. One with a single way to go picks itself.
// Resolves like chooseTargets: in order, [] when the first is passed on, null if cancelled.
export async function pickSlots(ctx, title, slots, { source = null } = {}) {
  const from = source && cardOf(ctx.state, ctx.state.objects[source]), out = [];
  const who = from ? cardName(from) : title.match(/^([^:{]{1,42}): /)?.[1];
  for (const [i, s] of slots.entries()) {
    const can = slotOptions(s, out);
    if (!can.length && !s.min) continue;
    if (can.length < s.min) { ctx.ui.toast(`${title}: no legal target`, { kind: 'error' }); return null; }
    if (s.min === s.max && can.length === s.min) { out.push(...can); continue; }
    const picked = await ctx.ui.pickOnTable(`${who ? `${who}: ` : ''}${s.ask}`, can.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), { min: s.min, max: s.max, source, held: out, step: `Target ${i + 1} of ${slots.length}` });
    if (!picked) return null;
    if (!picked.length && !i) return [];
    out.push(...picked);
  }
  return out;
}

// Choose targets: none when there is no choice to make, else a list (opponents and theirs first, as the
// server orders them). Resolves to the target list, [] for none, or null if cancelled.
export async function chooseTargets(ctx, title, t, { source = null } = {}) {
  if (!t) return [];
  const { legal, min = 1, max = 1 } = t;
  if (legal.length < min) { ctx.ui.toast(`${title}: no legal target`, { kind: 'error' }); return null; }
  if (t.slots) return pickSlots(ctx, title, t.slots, { source });
  if (min === max && legal.length === min) return legal.slice();
  for (;;) {
    const picked = await ctx.ui.pickOnTable(title, legal.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), { min, max, source });
    if (!picked || !t.sameOwner || new Set(picked.map((u) => ctx.state.objects[u]?.owner)).size < 2) return picked;
    ctx.ui.toast('Choose cards from one graveyard', { kind: 'error' });
  }
}

const escalateText = (e) => (e.mana ? e.mana : e.tap ? 'tap an untapped creature you control' : e.discard ? 'discard a card' : `pay ${e.life} life`);

// Cast by dragging or double-clicking: for a cheaper cost when there is one (quick-cost.js), then as usual.
export async function quickCast(ctx, uid, opts = {}) {
  const faces = ctx.state.mana?.castable?.[uid], q = quickCost(faces);
  if (!q) return castCard(ctx, uid, opts);
  const name = cardName(cardOf(ctx.state, ctx.state.objects[uid]));
  let alt = q.alt?.alt;
  if (q.ask) {
    const cost = faces.find((f) => !f.land)?.cost;
    alt = await ctx.ui.choose(`Not enough mana for ${name}${cost ? ` (${cost})` : ''}: cast it another way?`,
      [...q.ask.map((a, i) => ({ label: `Cast with ${a.alt} ${a.cost}`, value: a.alt, primary: i === 0 })), { label: 'Cancel', value: null }], { card: uid });
    if (!alt) return;
  } else ctx.ui.toast(alt === 'free' ? `Casting ${name} for free` : `Casting ${name} for ${alt.startsWith('its') ? alt : `its ${alt} cost`}`);
  return castCard(ctx, uid, { ...opts, alt });
}

// Cast: pick the half (split cards) and X, optionally pick the mana sources (`manual`), then send it.
export async function castCard(ctx, uid, { to = 'stack', manual = false, anyway = false, alt = null } = {}) {
  if (noHands(ctx)) { if (anyway) return sayNoHands(ctx); to = 'stack'; }
  const { state, ui } = ctx;
  const card = cardOf(state, state.objects[uid]);
  const name = cardName(card);
  const faces = state.mana?.castable?.[uid];
  const action = { type: 'cast', uid, to };
  if (anyway) action.anyway = true;
  if (alt) action.alt = alt;
  let chosen = null;
  if (faces) {
    const spells = faces.filter((f) => !f.land && (!alt || f.alts?.some((a) => a.alt === alt)));
    const ok = spells.filter((f) => (alt ? f.alts.find((a) => a.alt === alt).ok : f.ok) && (anyway || f.now !== false || (alt && f.alts.find((a) => a.alt === alt).anyTime)));
    if (!ok.length) {
      const late = spells.find((f) => f.ok && f.now === false);
      ui.toast(late ? `${late.name} can be cast ${late.late}` : `Not enough mana for ${name}${spells[0]?.cost ? ` (${spells[0].cost})` : ''}`, { kind: 'error' });
      return;
    }
    let f = ok[0];
    if (ok.length > 1) {
      f = await ui.choose(`Cast which half of ${name}?`, ok.map((o, i) => ({ label: `${o.name} ${o.cost}`, value: o, primary: i === 0 })), { card: uid });
      if (!f) return;
    }
    action.face = f.face;
    chosen = f;
    if (to === 'battlefield' && !f.permanent) action.to = 'stack';
    if (f.hasX) {
      const mostX = Math.max(f.maxX, f.help?.maxX || 0); // waterbend {X}: with everything that can help pay
      const r = await ui.form(f.xLife ? `${f.name}: pay X life (at most ${mostX})` : `Choose X for ${f.name} (at most ${mostX})`, [{ name: 'x', label: 'X', type: 'number', value: mostX }], { card: uid });
      if (!r) return;
      action.x = clamp(Math.floor(Number(r.x) || 0), 0, mostX);
    }
    // Convoke / delve: which creatures to tap and which graveyard cards to exile to help pay.
    if (f.help?.creatures?.length && (!alt || alt === f.help.alt)) {
      const c = await ui.pickOnTable(f.help.waterbend ? `Waterbend for ${f.name}: click artifacts and creatures to tap to help pay (each pays {1}; none: as few as it takes)` : f.help.improvise && !f.help.convoke ? `Improvise ${f.name}: click the artifacts to tap to help pay (each pays {1})` : `Convoke ${f.name}: click the creatures to tap to help pay (each pays {1} or one of its colour)`, f.help.creatures.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: 0, max: f.help.creatures.length, okLabel: 'Continue' });
      if (!c) return;
      if (c.length) action.convoke = c;
    }
    if (f.help?.graveyard?.length && (!alt || alt === f.help.alt)) {
      const d = await ui.pickOnTable(f.help.handHelp ? `${f.name}: exile which ${f.help.handHelp.label} from your hand? (each pays {${f.help.handHelp.each}})` : `Delve ${f.name}: exile which cards from your graveyard to help pay? (each pays {1})`, f.help.graveyard.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: 0, max: f.help.graveyard.length, okLabel: 'Continue' });
      if (!d) return;
      if (d.length) action.delve = d;
    }
    // Kicker: pay it or not (multikicker: how many times), when there's mana for it.
    if (f.kicker?.max > 0 && !alt) {
      if (f.kicker.multi) {
        const r = await ui.form(`${f.kicker.word || 'Multikicker'} ${f.kicker.cost} for ${f.name}: how many times? (at most ${f.kicker.max})`, [{ name: 'n', label: 'Times', type: 'number', value: f.kicker.max }], { card: uid });
        if (!r) return;
        const n = clamp(Math.floor(Number(r.n) || 0), 0, f.kicker.max);
        if (n) action.kicked = n;
      } else {
        const k = f.kicker.buyback ? await ui.choose(`Pay buyback for ${f.name}?`, [{ label: `Buyback (+${f.kicker.cost})`, value: 'yes', primary: true }, { label: 'No buyback', value: 'no' }, { label: 'Cancel', value: null }], { card: uid }) : f.kicker.evidence ? await ui.choose(`Collect evidence ${f.kicker.evidence} for ${f.name}?`, [{ label: `Exile cards with total mana value ${f.kicker.evidence}`, value: 'yes', primary: true }, { label: 'No evidence', value: 'no' }, { label: 'Cancel', value: null }], { card: uid }) : f.kicker.blight ? await ui.choose(`Blight ${f.kicker.blight} for ${f.name}?`, [{ label: `Put ${f.kicker.blight} -1/-1 counters on a creature`, value: 'yes', primary: true }, { label: 'No', value: 'no' }, { label: 'Cancel', value: null }], { card: uid }) : f.kicker.word === 'Gift' ? await ui.choose(`Promise an opponent a gift for ${f.name}?`, [{ label: 'Promise the gift', value: 'yes', primary: true }, { label: 'No gift', value: 'no' }, { label: 'Cancel', value: null }], { card: uid }) : await ui.choose(`Kick ${f.name}?`, [{ label: `Kicked (+${f.kicker.cost})`, value: 'yes', primary: true }, { label: 'Not kicked', value: 'no' }, { label: 'Cancel', value: null }], { card: uid });
        if (!k) return;
        if (k === 'yes') action.kicked = true;
        if (k === 'yes' && f.kicker.with?.length > 1) { // what evidence or blight takes
          const n = f.kicker.evidence, c = await ui.pickOnTable(n ? `Collect evidence ${n}: exile cards with total mana value ${n} or more from your graveyard (none: as few as it takes)` : `Blight ${f.kicker.blight}: which creature gets the -1/-1 counters?`, f.kicker.with.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: n ? 0 : 1, max: n ? f.kicker.with.length : 1, okLabel: 'Continue' });
          if (!c) return;
          if (c.length) action.optional = c;
        }
        if (k === 'yes' && f.kicker.help?.length) { // "you may waterbend {6}"
          const c = await ui.pickOnTable(`Waterbend ${f.kicker.cost}: click artifacts and creatures to tap to help pay (each pays {1}; none: as few as it takes)`, f.kicker.help.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: 0, max: f.kicker.help.length });
          if (!c) return;
          if (c.length) action.convoke = c;
        }
      }
    }
  }
  // Splice onto Arcane: other cards in hand whose effects are added for their splice cost
  if (chosen?.splice?.length && action.to === 'stack') {
    const c = await ui.pickOnTable(`Splice onto ${chosen.name}? Click cards in your hand to add their effects (${[...new Set(chosen.splice.map((s) => `${s.name}: +${s.cost}`))].join(', ')})`, chosen.splice.map((s) => ({ value: s.uid, label: s.name })), { min: 0, max: chosen.splice.length, okLabel: 'Continue' });
    if (!c) return;
    if (c.length) action.splice = c;
  }
  // A modal spell: choose its mode(s) first; the targets are then the chosen mode's.
  if (chosen?.modes && action.to === 'stack') {
    let n = chosen.choose || 1, least = chosen.chooseMin ?? n;
    if (chosen.kickedChooseAny && action.kicked) { n = chosen.kickedChooseAny; least = chosen.kickedChooseAll ? n : 1; } // kicked: any number
    const opts = chosen.modes.map((m) => ({ value: m.index, label: `${m.cost ? `+${m.cost}: ` : ''}${m.text || `Mode ${m.index + 1}`}`, disabled: !m.ok, sub: m.ok ? null : m.why || 'no legal target' }));
    const repeat = async () => { // "Choose three. You may choose the same mode more than once."
      const out = [];
      let paws = chosen.pawprints; // "Choose up to five {P} worth of modes" (Season of Gathering)
      while (paws > 0) {
        const v = await ui.choose(`${chosen.name}: choose a mode (${paws} {P} left)`, [...opts.filter((o) => chosen.modes[o.value].paw <= paws), ...(out.length ? [{ label: 'That is all', value: 'done', primary: true }] : []), { label: 'Cancel', value: null }], { card: uid });
        if (v == null) return null;
        if (v === 'done') break;
        out.push(v);
        paws -= chosen.modes[v].paw;
      }
      for (let i = 0; i < n && !chosen.pawprints; i++) {
        const v = await ui.choose(`${chosen.name}: choose a mode (${i + 1} of ${n})`, [...opts.filter((o) => !o.disabled), { label: 'Cancel', value: null }], { card: uid });
        if (v == null) return null;
        out.push(v);
      }
      return out;
    };
    const picked = chosen.repeatModes ? await repeat() : n === 1
      ? await ui.choose(`${chosen.name}: choose one`, [...opts, { label: 'Cancel', value: null }], { sub: 'Hide this with “See the board” to look before you choose.', card: uid }).then((v) => (v == null ? null : [v]))
      : await ui.pickList(`${chosen.name}: choose ${least === n ? n : least === 1 && n === 2 ? 'one or both' : `${least} or more`}`, opts.filter((o) => !o.disabled), { min: least, max: n, card: uid, sub: chosen.escalate ? `Escalate (${escalateText(chosen.escalate)}): paid once for each mode beyond the first.` : null });
    if (!picked) return;
    picked.sort((a, b) => a - b); // carried out in printed order
    action.modes = picked;
    const aimed = picked.map((i) => chosen.modes[i]).filter((m) => m.targets);
    if (aimed.length === 1) chosen = { ...chosen, targets: aimed[0].targets };
    else if (aimed.length > 1) { // several targeted modes: a list of targets for each
      const lists = [];
      for (const m of aimed) {
        const ts = await chooseTargets(ctx, `${chosen.name}, “${m.text}”: choose ${m.targets.max > 1 ? 'targets' : 'a target'}`, m.targets, { source: uid });
        if (!ts) return;
        lists.push(ts);
      }
      action.targets = lists;
      chosen = { ...chosen, targets: null };
    }
    // Escalate: tap creatures or discard cards, one for each mode beyond the first
    const extra = picked.length - 1;
    if (extra > 0 && (chosen.escalate?.tap || chosen.escalate?.discard)) {
      const pool = (chosen.escalate.tap ? chosen.escalate.creatures : chosen.escalate.hand).filter((u) => !(action.convoke || []).includes(u));
      if (pool.length < extra) { ui.toast(`${chosen.name}: not enough ${chosen.escalate.tap ? 'untapped creatures' : 'cards'} to escalate ${extra} time${extra > 1 ? 's' : ''}`, { kind: 'error' }); return; }
      const e = await ui.pickOnTable(`Escalate ${chosen.name}: click ${extra} ${chosen.escalate.tap ? `creature${extra > 1 ? 's' : ''} to tap` : `card${extra > 1 ? 's' : ''} to discard`}`, pool.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: extra, max: extra });
      if (!e) return;
      action.escalate = e;
    }
  }
  // A scripted spell with targets: picked here (by itself when there is only the one).
  // "X target creatures" / "up to X target …": as many as the X chosen
  if (chosen?.targets?.x) {
    const n = Math.min(action.x || 0, chosen.targets.legal.length);
    if (chosen.targets.x === 'exactly' && (action.x || 0) > chosen.targets.legal.length) { ui.toast(`${chosen.name} needs ${action.x} targets, and there are only ${chosen.targets.legal.length}`, { kind: 'error' }); return; }
    chosen = { ...chosen, targets: { ...chosen.targets, min: chosen.targets.x === 'exactly' ? n : 0, max: n } };
    if (n === 0) chosen = { ...chosen, targets: null };
  }
  // "As an additional cost to cast this spell, sacrifice X creatures": the sacrifices set X, then X targets
  if (chosen?.sacrificeX) {
    const s = await ui.pickOnTable(`${chosen.name}: click the creatures to sacrifice (X is how many)`, chosen.sacrificeX.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: 0, max: chosen.sacrificeX.length, okLabel: 'Continue' });
    if (!s) return;
    action.sacrificeMany = s;
    action.x = s.length;
  }
  if (alt === 'bestow' && chosen?.bestow) chosen = { ...chosen, targets: chosen.bestow }; // an Aura: the creature it enchants
  if (action.kicked && chosen?.kickedTargets) chosen = { ...chosen, targets: chosen.kickedTargets }; // what it targets instead once it's kicked
  if (alt === 'mutate' && chosen?.mutate) chosen = { ...chosen, targets: chosen.mutate }; // the creature it goes onto
  // Fuse: both halves are cast, so each half's targets in turn
  if (alt === 'fuse' && chosen?.fuse) {
    const lists = [];
    for (const [i, part] of chosen.fuse.entries()) {
      const ts = await chooseTargets(ctx, `${name}: choose the target${part.max > 1 ? 's' : ''} for the ${i ? 'second' : 'first'} half`, part, { source: uid });
      if (!ts) return;
      lists.push(ts);
    }
    action.targets = lists.length > 1 ? lists : lists[0];
    chosen = { ...chosen, targets: null };
  }
  if (chosen?.targets && action.to === 'stack' && alt !== 'overload') { // overloaded: "each", no targets
    const tsp = chosen.sacrificeX && chosen.targets.x ? { ...chosen.targets, min: Math.min(action.x, chosen.targets.legal.length), max: action.x } : chosen.targets;
    const ts = tsp.max === 0 ? [] : await chooseTargets(ctx, `${chosen.name}: choose ${tsp.max > 1 ? 'targets' : 'a target'}`, tsp, { source: uid });
    if (!ts) return;
    action.targets = ts;
  }
  // An additional cost: discard a card.
  if (chosen?.discard) {
    const many = chosen.discardN || 1; // "discard two cards" (Cathartic Reunion)
    if (chosen.discard.length < many && !chosen.orLife && !chosen.orMana) { ui.toast(`${chosen.name} needs ${many > 1 ? `${many} other cards` : 'another card'} in your hand to discard`, { kind: 'error' }); return; }
    const or = chosen.orLife ? { value: 'life', label: `Pay ${chosen.orLife} life` } : chosen.orMana ? { value: 'mana', label: `Pay ${chosen.orMana} more` } : null;
    const d = await ui.pickOnTable(`${chosen.name}: click ${many > 1 ? `${many} cards` : 'a card'} in your hand to discard${chosen.orLife ? `, or pay ${chosen.orLife} life` : chosen.orMana ? `, or pay ${chosen.orMana} more` : ''}`, chosen.discard.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), or ? { extras: [or] } : many > 1 ? { min: many, max: many } : {});
    if (!d) return;
    if (d[0] !== 'life' && d[0] !== 'mana') action.discard = many > 1 ? d : d[0];
  }
  // "pay 5 life or pay {2}" (Redirect Lightning)
  if (chosen?.lifeOrMana) {
    const { life, mana, lifeOk, manaOk } = chosen.lifeOrMana;
    const w = await ui.choose(`${chosen.name}: pay ${mana} more, or ${life} life?`, [{ label: `Pay ${mana} more`, value: 'mana', primary: true, disabled: !manaOk }, { label: `Pay ${life} life`, value: 'life', disabled: !lifeOk }, { label: 'Cancel', value: null }], { card: uid });
    if (!w) return;
    action.payLife = w === 'life';
  }
  // An additional cost: sacrifice an artifact or discard a card (Demand Answers): one click on either
  if (chosen?.sacOrDiscard) {
    const s = await ui.pickOnTable(`${chosen.name}: click what to sacrifice, or a card in your hand to discard`, chosen.sacOrDiscard.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })));
    if (!s) return;
    if (state.objects[s[0]]?.zone === 'hand') action.discard = s[0]; else action.sacrifice = s[0];
  }
  // An additional cost: sacrifice a creature (Village Rites).
  if (chosen?.sacrifice) {
    if (!chosen.sacrifice.length) { ui.toast(`${chosen.name} needs something of yours to sacrifice`, { kind: 'error' }); return; }
    const s = await ui.pickOnTable(`${chosen.name}: click the permanent to sacrifice`, chosen.sacrifice.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })));
    if (!s) return;
    action.sacrifice = s[0];
  }
  // An additional cost: a card in hand shown to everyone (Titan's Presence)
  if (chosen?.reveal && chosen.orMana) { // "reveal an Elf card from your hand or pay {3}" (Wren's Run Vanquisher)
    const s = chosen.reveal.length ? await ui.pickOnTable(`${chosen.name}: click a card in your hand to reveal, or pay ${chosen.orMana} more`, chosen.reveal.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { extras: [{ value: 'mana', label: `Pay ${chosen.orMana} more` }] }) : ['mana'];
    if (!s) return;
    if (s[0] !== 'mana') action.reveal = s[0];
  } else if (chosen?.reveal) {
    if (!chosen.reveal.length) { ui.toast(`${chosen.name} needs a card in your hand to reveal`, { kind: 'error' }); return; }
    const s = await ui.pickOnTable(`${chosen.name}: click the card in your hand to reveal`, chosen.reveal.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })));
    if (!s) return;
    action.reveal = s[0];
  }
  // An additional cost: a creature card exiled from the graveyard (Headless Skaab)
  if (chosen?.exileCard?.length > 1) {
    const s = await ui.pickOnTable(`${chosen.name}: choose a creature card in your graveyard to exile`, chosen.exileCard.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })));
    if (!s) return;
    action.exileCard = s[0];
  }
  // An optional additional cost: "you may sacrifice an artifact" (Voltage Surge)
  if (chosen?.sacrificeMay?.length && chosen.orMana) {
    const s = await ui.pickOnTable(`${chosen.name}: click a permanent to sacrifice, or pay ${chosen.orMana} more`, chosen.sacrificeMay.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { extras: [{ value: 'mana', label: `Pay ${chosen.orMana} more` }] });
    if (!s) return;
    if (s[0] !== 'mana') action.sacrifice = s[0];
  } else if (chosen?.sacrificeMay?.length) {
    const s = await ui.pickOnTable(`${chosen.name}: click a permanent to sacrifice for the bigger effect, or skip`, chosen.sacrificeMay.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { extras: [{ value: 'none', label: "Don't sacrifice" }] });
    if (!s) return;
    if (s[0] !== 'none') action.sacrifice = s[0];
  }
  // "You may have this creature enter as a copy of …" (Clone): picked now, checked as it resolves
  if (chosen?.clone?.length) {
    const opts = chosen.clone.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) }));
    const c = await ui.pickOnTable(`${name}: click what it enters as a copy of`, opts, { extras: [{ value: 'none', label: `Enter as ${name}` }] });
    if (!c) return;
    action.copy = c[0];
  }
  // A battle: which opponent protects it (rule 310.11a), when there's more than one to pick from
  const opps = (state.players || []).filter((p) => p.id !== ctx.me && !p.lost && !p.conceded);
  if (/\bBattle\b/.test(card?.type || '') && opps.length > 1 && ['stack', 'battlefield'].includes(action.to)) {
    const prot = await ui.choose(`${name}: which opponent protects it?`, [...opps.map((p, i) => ({ label: p.name, value: p.id, primary: i === 0 })), { label: 'Cancel', value: null }], { sub: 'They defend it, and you attack it to defeat it.', card: uid });
    if (!prot) return;
    action.protector = prot;
  }
  // Read ahead: the chapter the Saga enters on
  if (card?.scripting?.enters?.readAhead) {
    const ch = await chooseChapter(ctx, name, card.scripting.enters.readAhead, uid);
    if (!ch) return;
    action.chapter = ch;
  }
  // "As this enters, choose a creature type" (Herald's Horn, Unclaimed Territory)
  if (card?.scripting?.enters?.chooseType) {
    const t = await chooseCreatureType(ctx, name);
    if (!t) return;
    action.chooseType = t;
  }
  if (card?.scripting?.enters?.chooseLandType) { // "choose a basic land type" (Multiversal Passage)
    const t = await chooseLandType(ctx, name, uid);
    if (!t) return;
    action.chooseType = t;
  }
  if (card?.scripting?.enters?.chooseColor) { // "As this enters, choose a color." (Caged Sun, Heraldic Banner)
    const color = await ctx.ui.choose(`${name}: choose a colour`, [...COLOR_OPTS.filter(([c]) => c !== card.scripting.enters.chooseColor.not).map(([value, label]) => ({ value, label })), { label: 'Cancel', value: null }], { card: uid });
    if (!color) return;
    action.color = color;
  }
  if (card?.scripting?.enters?.chooseCardType) { // Cloud Key
    const t = await chooseCardType(ctx, name, uid);
    if (!t) return;
    action.chooseCardType = t;
  }
  // "Flashback—Sacrifice three creatures." (Dread Return): which ones
  const sacAlt = action.alt && chosen?.alts?.find((a) => a.alt === action.alt)?.sacrificeAlt;
  if (sacAlt) {
    const s = sacAlt.can.length === sacAlt.n ? sacAlt.can : await ui.pickOnTable(`${name}: click ${sacAlt.n === 1 ? 'the' : `the ${sacAlt.n}`} ${sacAlt.label} to sacrifice`, sacAlt.can.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { min: sacAlt.n, max: sacAlt.n });
    if (!s) return;
    action.sacrificeMany = s;
  }
  // "exile a blue card from your hand rather than pay …" (Force of Will): which one
  const pitch = action.alt && chosen?.alts?.find((a) => a.alt === action.alt)?.exileFromHand;
  if (pitch) { action.exileHand = await pickPitch(ctx, name, pitch, uid); if (!action.exileHand) return; }
  const altCost = action.alt && chosen?.alts?.find((a) => a.alt === action.alt)?.cost;
  const pay = await pickPayment(ctx, name, chosen && (altCost || `${chosen.cost || ''}${chosen.kicker?.word === 'Gift' ? '' : (chosen.kicker?.cost || '').repeat(Number(action.kicked) || 0)}${(action.modes || []).map((i) => chosen.modes[i].cost || '').join('')}${action.payLife === false ? chosen.lifeOrMana?.mana || '' : ''}`) + (action.splice || []).map((u) => chosen.splice.find((s) => s.uid === u).cost).join(''), { manual });
  if (pay === null) return;
  if (pay) action.pay = pay;
  ctx.send(action);
}

// The cards in hand to exile instead of paying mana: asked only when there is a choice. -> [uid…], or null when cancelled
export async function pickPitch(ctx, name, { n, color }, not) {
  const can = (ctx.state.zones.byPlayer[ctx.me]?.hand || []).filter((u) => u !== not && (cardOf(ctx.state, ctx.state.objects[u])?.colors || []).includes(color));
  if (can.length <= n) return can;
  return ctx.ui.pickOnTable(`${name}: exile ${n === 1 ? 'which card' : `which ${n} cards`}?`, can.map((u) => ({ value: u, label: cardName(cardOf(ctx.state, ctx.state.objects[u])) })), { min: n, max: n, source: not, okLabel: 'Exile' });
}

// Settings › Auto-pay mana, off: which sources pay is asked every time something costs mana (`cost` is its text).
// -> undefined: the engine pays; null: cancelled; else the uids picked (none is fine: the pool pays)
export async function pickPayment(ctx, name, cost, { manual = false, okLabel = 'Cast' } = {}) {
  const costsMana = /\{(?!0\}|T\}|Q\}|E\})[^}]+\}/.test(cost || '');
  if (!manual && !(ctx.settings?.autoPay === false && costsMana && Object.keys(ctx.state.mana?.sources || {}).length)) return undefined;
  return ctx.ui.pickMany(`Click the lands and other sources that pay for ${name}${costsMana ? ` (${cost})` : ''}`, (u) => !!ctx.state.mana?.sources?.[u], okLabel);
}

// Keywords until end of turn, toggled by hand (a card's "has flying as long as…"); the rules the
// engine runs (flying, menace, trample…) then apply to it.
const GRANTABLE = [['flying', 'Flying'], ['menace', 'Menace'], ['trample', 'Trample'], ['haste', 'Haste'], ['vigilance', 'Vigilance'], ['lifelink', 'Lifelink'], ['deathtouch', 'Deathtouch'], ['first strike', 'First strike'], ['double strike', 'Double strike'], ['reach', 'Reach'], ['hexproof', 'Hexproof'], ['indestructible', 'Indestructible'], ['unblockable', 'Can’t be blocked'], ['defender', 'Defender']];
export async function grantKeywords(ctx, uid) {
  const obj = ctx.state.objects[uid];
  if (!obj) return;
  const now = (obj.temp?.keywords || []).map((k) => String(k).toLowerCase());
  const extra = now.filter((k) => !GRANTABLE.some(([v]) => v === k)).map((k) => [k, k[0].toUpperCase() + k.slice(1)]);
  const name = cardName(cardOf(ctx.state, obj), obj.face || 0);
  const picked = await ctx.ui.pickList(`${name}: keywords until end of turn`, [...GRANTABLE, ...extra].map(([value, label]) => ({ value, label })), { min: 0, max: GRANTABLE.length + extra.length, selected: now, okLabel: 'Apply', sub: 'Toggle what it has this turn (from a card’s condition). They wear off at end of turn.' });
  if (!picked) return;
  ctx.send({ type: 'keywords', uid, keywords: picked });
}

// Activate an ability of a permanent I control (equip, Sakura-Tribe Elder): targets first, then send.
export async function activateAbility(ctx, uid, ab) {
  let sacrifice = null;
  if (ab.sacrifice) {
    const n = ab.sacrificeN || 1; // "Sacrifice two Foods"
    const s = await ctx.ui.pickOnTable(`${ab.text}: click ${n === 1 ? 'what' : `the ${n}`} to ${ab.counterFrom ? `take a ${ab.counterFrom} counter from` : ab.bounce ? 'return to its owner\'s hand' : ab.exile ? 'exile' : 'sacrifice'}`, ab.sacrifice.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), { min: n, max: n });
    if (!s) return;
    sacrifice = n === 1 ? s[0] : s;
  }
  let discard = null;
  if (ab.discard) {
    const n = ab.discardN || 1;
    const d = await ctx.ui.pickOnTable(`${ab.text}: click ${n > 1 ? `${n} cards` : 'a card'} in your hand to discard`, ab.discard.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), n > 1 ? { min: n, max: n } : {});
    if (!d) return;
    discard = n > 1 ? d : d[0];
  }
  // "Tap three untapped Zombies you control": click that many
  let tapWith = null;
  if (ab.tapWith) {
    const n = ab.tapWith.n;
    tapWith = await ctx.ui.pickOnTable(`${ab.text}: click ${n} to ${ab.tapWith.untap ? 'untap' : 'tap'}`, ab.tapWith.options.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), { min: n, max: n });
    if (!tapWith) return;
  }
  // Crew N: tap creatures with total power N or more
  let crew = null;
  if (ab.crew) {
    const opts = ab.crew.creatures.map((c) => ({ value: c.uid, label: `${targetLabel(ctx.state, c.uid, ctx.me)} (power ${c.power})` }));
    crew = ab.crew.one
      ? await ctx.ui.pickOnTable(`${ab.text}: click another untapped creature to tap`, opts, { min: 1, max: 1 })
      : await ctx.ui.pickOnTable(`${ab.text}: click creatures with total power ${ab.crew.n} or more to tap`, opts, { min: 1, max: opts.length });
    if (!crew) return;
    const total = crew.reduce((n, u) => n + (ab.crew.creatures.find((c) => c.uid === u)?.power || 0), 0);
    if (total < ab.crew.n) { ctx.ui.toast(`Those have total power ${total}; ${ab.text} needs ${ab.crew.n}`, { kind: 'error' }); return; }
  }
  // {X} in the cost
  let x = null;
  if (ab.hasX) {
    const r = await ctx.ui.form(`Choose X for ${ab.text} (at most ${ab.maxX})`, [{ name: 'x', label: 'X', type: 'number', value: ab.maxX }], { card: uid });
    if (!r) return;
    x = Math.max(0, Math.min(ab.maxX, Math.floor(Number(r.x) || 0)));
  }
  const legal = ab.targets && sacrifice ? ab.targets.filter((u) => u !== sacrifice) : ab.targets;
  const t = ab.targets ? await chooseTargets(ctx, ab.text, { ...ab.aim, legal, ...(ab.aim?.slots && { slots: ab.aim.slots.map((s) => ({ ...s, legal: s.legal.filter((u) => u !== sacrifice) })) }), ...(ab.aim?.x && { min: ab.aim.x === 'exactly' ? x ?? 0 : 0, max: x ?? 0 }) }, { source: uid }) : [];
  if (!t) return;
  // Waterbend {3}: artifacts and creatures that help pay (none picked: as few as it takes)
  let convoke = null;
  if (ab.waterbend) {
    convoke = await ctx.ui.pickOnTable(`${ab.text}: click artifacts and creatures to tap to help pay (each pays {1}; none: as few as it takes)`, ab.waterbend.map((u) => ({ value: u, label: targetLabel(ctx.state, u, ctx.me) })), { min: 0, max: ab.waterbend.length });
    if (!convoke) return;
  }
  const pay = convoke ? undefined : await pickPayment(ctx, ab.text, ab.cost, { okLabel: 'Activate' });
  if (pay === null) return;
  ctx.send({ type: 'activate', uid, index: ab.index, ...(convoke?.length && { convoke }), ...(pay && { pay }), ...(t.length && { targets: t }), ...(sacrifice && { sacrifice }), ...(discard && { discard }), ...(crew && { crew }), ...(tapWith && { tapWith }), ...(x != null && { x }) });
}
function abilityItems(ctx, uid) {
  return (ctx.state.mana?.abilities?.[uid] || []).map((ab) => ({
    label: `${ab.text}${ab.manual ? ' (by hand)' : ''}${ab.ok ? '' : ` (${ab.why || 'can\'t pay'})`}`, group: 'primary', disabled: !ab.ok, run: () => activateAbility(ctx, uid, ab),
    ...(ab.loyalty != null && { loyalty: ab.loyalty }),
  }));
}

// Tap (or untap) a permanent. Your land that makes more than one colour asks which.
export async function tapObj(ctx, uid, { forMana = false } = {}) {
  const { state } = ctx;
  const o = state.objects[uid];
  if (!o) return;
  const src = !o.tapped && o.controller === ctx.me ? state.mana?.sources?.[uid] : null;
  if (noHands(ctx) && !(o.tapped ? isLand(cardOf(state, o)) || forMana : src && (!src.creature || forMana))) return; // nothing to tap it for
  if (src && (!src.creature || forMana)) {
    const multi = src.units.find((u) => u.length > 1);
    if (multi) {
      const c = await ctx.ui.choose(`Tap ${cardName(cardOf(state, o))} for which mana?`, [
        ...multi.map((m, i) => ({ label: `${COLOR_NAME[m] || m} {${m}}`, value: m, primary: i === 0 })),
        ...(noHands(ctx) ? [] : [{ label: 'No mana', value: 'none' }])], { card: uid });
      if (!c) return;
      return ctx.send(c === 'none' ? { type: 'tap', uid, mana: false } : { type: 'tap', uid, mana: c });
    }
    if ((forMana || (noHands(ctx) && !isLand(cardOf(state, o)))) && src.units.length) return ctx.send({ type: 'tap', uid, mana: src.units[0][0] });
  }
  ctx.send({ type: 'tap', uid });
}

// move with the Commander replacement question
export async function moveObj(ctx, uid, to, extra = {}) {
  const { manual, ...rest } = extra;
  if (noHands(ctx) && (!['battlefield', 'stack'].includes(to) || rest.free || rest.anyway || rest.faceDown)) return sayNoHands(ctx);
  if (!rest.free && !rest.play && needsCast(ctx, uid, to)) {
    const land = to === 'battlefield' && backLand(ctx, uid);
    return land && land.now !== false ? playFromHand(ctx, uid, { manual, to }) : quickCast(ctx, uid, { to, manual });
  }
  extra = rest;
  const obj = ctx.state.objects[uid];
  // your commander dying or exiled by hand goes there first, so what it does then happens; the server asks about the command zone
  if (obj?.isCommander && obj.zone === 'battlefield' && ['graveyard', 'exile'].includes(to) && obj.owner === ctx.me) extra = { ...rest, ask: true };
  else if (obj?.isCommander && ['graveyard', 'exile', 'hand', 'library'].includes(to) && obj.owner === ctx.me) {
    const choice = await ctx.ui.choose(`Send ${cardName(cardOf(ctx.state, obj))} to the command zone instead?`, [
      { label: 'Command zone', value: 'command', primary: true }, { label: `No, ${to === 'library' ? 'to the library' : `to ${to}`}`, value: to }], { card: uid });
    if (!choice) return;
    to = choice;
  }
  const action = { type: 'move', uid, to, ...extra };
  if (to !== 'library') delete action.index;
  if (to === 'battlefield' && obj?.zone !== 'battlefield') {
    const asks = await entersChoices(ctx, obj, extra.transformed ? 1 : extra.face || 0);
    if (!asks) return;
    Object.assign(action, asks);
  }
  ctx.send(action);
}

// Read ahead: which chapter a Saga enters on (the chapters below it don't happen). null: cancelled.
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
async function chooseChapter(ctx, name, last, card) {
  const opts = Array.from({ length: last }, (_, i) => ({ value: i + 1, label: `Chapter ${ROMAN[i] || i + 1}`, primary: i === 0 }));
  return ctx.ui.choose(`${name}: read ahead to which chapter?`, opts, { sub: 'It enters with that many lore counters; the chapters before it are skipped.', card });
}

// What a card asks as it enters: "you may pay 2 life; if you don't, it enters tapped" (shock lands),
// "choose a color" (Thriving lands). null: the player cancelled.
const COLOR_OPTS = [['W', 'White'], ['U', 'Blue'], ['B', 'Black'], ['R', 'Red'], ['G', 'Green']];
async function entersChoices(ctx, obj, face = 0) {
  const card = cardOf(ctx.state, obj);
  const enters = face ? card?.scripting?.entersBack : card?.scripting?.enters;
  if (!enters) return {};
  const out = {};
  const name = cardName(card, face || obj.face || 0);
  if (enters.chooseColor) {
    const opts = COLOR_OPTS.filter(([c]) => c !== enters.chooseColor.not).map(([value, label]) => ({ value, label }));
    const color = await ctx.ui.choose(`${name}: choose a colour`, opts, { card });
    if (!color) return null;
    out.color = color;
  }
  if (enters.chooseType) {
    const t = await chooseCreatureType(ctx, name, card);
    if (!t) return null;
    out.chooseType = t;
  }
  if (enters.chooseLandType) {
    out.chooseType = await chooseLandType(ctx, name, card);
    if (!out.chooseType) return null;
  }
  if (enters.chooseCardType) {
    out.chooseCardType = await chooseCardType(ctx, name, card);
    if (!out.chooseCardType) return null;
  }
  if (enters.readAhead) {
    const ch = await chooseChapter(ctx, name, enters.readAhead, card);
    if (!ch) return null;
    out.chapter = ch;
  }
  if (enters.copyLand) { // Vesuva
    const lands = Object.values(ctx.state.objects).filter((o) => o.zone === (enters.copyLand === 'graveyard' ? 'graveyard' : 'battlefield') && // Echoing Deeps: one in a graveyard
       /\bLand\b/.test(o.live?.type || cardOf(ctx.state, o)?.type || ''));
    const c = lands.length ? await ctx.ui.pickOnTable(`${name}: click the land it enters tapped as a copy of`, lands.map((o) => ({ value: o.uid, label: targetLabel(ctx.state, o.uid, ctx.me) })), { extras: [{ value: 'none', label: `Enter as ${name}` }] }) : ['none'];
    if (!c) return null;
    out.copy = c[0];
  }
  if (enters.payLife) {
    const life = ctx.state.players.find((p) => p.id === ctx.me)?.life ?? 0;
    const pay = await ctx.ui.choose(`${name}: pay ${enters.payLife} life to have it enter untapped?`, [
      { label: `Pay ${enters.payLife} life (${life} → ${life - enters.payLife})`, value: 'pay', primary: true, disabled: life < 1 },
      { label: 'Enter tapped', value: 'tapped' }], { card });
    if (!pay) return null;
    out.payLife = pay === 'pay';
  }
  return out;
}

const chooseLandType = (ctx, name, card) => ctx.ui.choose(`${name}: choose a basic land type`, [...['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map((t) => ({ label: t, value: t })), { label: 'Cancel', value: null }], { card });
const chooseCardType = (ctx, name, card) => ctx.ui.choose(`${name}: choose a card type`, [...['Artifact', 'Creature', 'Enchantment', 'Instant', 'Sorcery'].map((t) => ({ label: t, value: t })), { label: 'Cancel', value: null }], { card });

// A creature type: the ones my cards have most, or any other typed in.
async function chooseCreatureType(ctx, name, card = null) {
  const types = ctx.state.mana?.creatureTypes || [];
  const pick = await ctx.ui.choose(`${name}: choose a creature type`, [...types.map((t, i) => ({ label: t, value: t, primary: i === 0 })), { label: 'Another type…', value: '' }, { label: 'Cancel', value: null }], { card });
  if (pick == null) return null;
  if (pick) return pick;
  const r = await ctx.ui.form(`${name}: which creature type?`, [{ name: 'type', label: 'Creature type', type: 'text', value: '' }], { card });
  const t = String(r?.type || '').trim();
  return t || null;
}

export function playFromHand(ctx, uid, { manual = false, to = 'stack' } = {}) {
  const obj = ctx.state.objects[uid];
  const card = cardOf(ctx.state, obj);
  if (!card) return;
  if (isLand(card)) {
    const l = landNow(ctx, uid);
    if (!l.ok) { ctx.ui.toast(`Lands are played ${l.why}${noHands(ctx) ? '' : ' (right-click: Play anyway)'}`, { kind: 'error' }); return; }
    moveObj(ctx, uid, 'battlefield');
  }
  else {
    const land = backLand(ctx, uid), spell = canCast(ctx, uid), name = cardName(card);
    if (!land || land.now === false) return quickCast(ctx, uid, { to, manual });
    if (!spell && ctx.state.mana?.castable?.[uid]?.length) return playBack(ctx, uid, land);
    ctx.ui.choose(`${name}: cast it, or play its land?`, [{ label: `Cast ${name}`, value: 'cast', primary: true }, { label: `Play ${land.name} (your land for the turn)`, value: 'land' }], { card: uid })
      .then((v) => (v === 'land' ? playBack(ctx, uid, land) : v && quickCast(ctx, uid, { to, manual })));
  }
}

// resolve the top of the stack by hand: permanents to the battlefield, the rest to the graveyard
export function resolveStackObj(ctx, uid) {
  const card = cardOf(ctx.state, ctx.state.objects[uid]);
  ctx.send({ type: 'move', uid, to: card && isPermanentCard(card) ? 'battlefield' : 'graveyard' });
}

// Turning a card with two sides over by hand: "Transform into Insectile Aberration" (null: it has one side to show)
const TURNS = { transform: 'Transform into', double_faced_token: 'Transform into', modal_dfc: 'Turn over to', flip: 'Flip to' };
function turnOver(card, obj, run) {
  const to = card?.faces?.[obj.face ? 0 : 1];
  return to && TURNS[card.layout] ? { label: `${TURNS[card.layout]} ${to.name}`, hands: true, run } : null;
}
// "Exile it, then return it to the battlefield transformed"
const transformedLabel = (card) => (card?.layout === 'transform' && card.faces?.[1] ? `To battlefield transformed (${card.faces[1].name})` : null);

export function objectActions(ctx, uid) {
  const { state, me, send } = ctx;
  const obj = state.objects[uid];
  if (!obj || !me) return [];
  const card = cardOf(state, obj);
  const zone = zoneOf(state, uid);
  const mine = obj.controller === me || (obj.controller == null && obj.owner === me);
  const owned = obj.owner === me;
  const A = [];
  const over = !obj.faceDown && !obj.cloneOf && turnOver(card, obj, () => send({ type: 'transform', uid }));
  const mv = (label, to, extra, key) => A.push({ label, key, group: 'move', submenu: 'Move to…', run: () => moveObj(ctx, uid, to, extra) });

  const other = !obj.faceDown && transformedLabel(card);

  if (zone === 'battlefield') {
    if (mine) {
      // a prepared creature: cast a copy of its spell; prepare it by hand
      const prep = (state.mana?.castable?.[uid] || []).find((f) => f.via === 'prepared');
      if (prep) A.push({ label: `Cast ${prep.name} ${prep.cost}${prep.ok && prep.now !== false ? '' : ` (${prep.late || 'not enough mana'})`}`, group: 'primary', disabled: !(prep.ok && prep.now !== false), run: () => castCard(ctx, uid) });
      if (card?.layout === 'prepare') A.push({ label: obj.prepared ? 'Unprepare' : 'Prepare', group: 'other', run: () => send({ type: 'prepare', uid, on: !obj.prepared }) });
      A.push(...abilityItems(ctx, uid));
      const walker = !!card && /\bPlaneswalker\b/.test(objType(card, obj)) && !isCreatureObj(card, obj); // its loyalty abilities come first
      A.push({ label: obj.tapped ? 'Untap' : 'Tap', key: keyLabel(ctx.settings?.keybinds?.tapHovered || 'T'), group: walker ? 'other' : 'primary', hands: !(isLand(card) && (obj.tapped || state.mana?.sources?.[uid])), run: () => tapObj(ctx, uid) });
      if (over) A.push({ ...over, group: card.layout === 'transform' ? 'primary' : 'other' }); // in sight on a card that transforms
      if (!obj.tapped && state.mana?.sources?.[uid]?.creature) A.push({ label: 'Tap for mana', group: 'primary', run: () => tapObj(ctx, uid, { forMana: true }) });
      if (isCreatureObj(card, obj) || obj.attacking) A.push(...combatActions(ctx, uid));
      A.push({ label: '+1/+1 counter', group: 'counters', run: () => send({ type: 'counter', uid, kind: '+1/+1', delta: 1 }) });
      for (const [kind, n] of Object.entries(obj.counters || {})) if (n) {
        const pt = ptCounter(kind); // '+1 +2/+1' reads badly: say "Add a +2/+1 counter (2)"
        A.push({ label: pt ? `Add a ${kind} counter (${n})` : `+1 ${kind}`, group: 'counters', run: () => send({ type: 'counter', uid, kind, delta: 1 }) });
        A.push({ label: pt ? `Remove a ${kind} counter` : `−1 ${kind}`, group: 'counters', run: () => send({ type: 'counter', uid, kind, delta: -1 }) });
      }
      A.push({ label: 'Counter…', group: 'counters', run: async () => {
        const r = await ctx.ui.form('Counters', [{ name: 'kind', label: 'Kind', value: '+1/+1', list: ['+1/+1', '-1/-1', '+1/+0', '+0/+1', '+2/+2', '-0/-1', 'loyalty', 'charge', 'shield', 'stun', 'oil', 'lore', 'time'] }, { name: 'delta', label: 'Add (negative removes)', type: 'number', value: 1 }]);
        if (r && r.kind && Number(r.delta)) send({ type: 'counter', uid, kind: r.kind.trim(), delta: Number(r.delta) });
      } });
      A.push({ label: obj.temp?.keywords?.length ? `Keywords this turn (${obj.temp.keywords.join(', ')})…` : 'Give keywords this turn…', group: 'other', run: () => grantKeywords(ctx, uid) });
      A.push({ label: 'P/T until end of turn…', group: 'other', run: async () => {
        const base = obj.temp?.pt || printedPT(card, obj.face) || [0, 0];
        const r = await ctx.ui.form('Until end of turn', [{ name: 'p', label: 'Power', type: 'number', value: base[0] }, { name: 't', label: 'Toughness', type: 'number', value: base[1] }, { name: 'kw', label: 'Gains keywords (comma separated)', value: (obj.temp?.keywords || []).join(', ') }], { extra: obj.temp?.pt ? { label: 'Clear', value: 'clear' } : null });
        if (r === 'clear') return send({ type: 'pt', uid, pt: null, keywords: [] });
        if (r) send({ type: 'pt', uid, pt: [Number(r.p), Number(r.t)], keywords: r.kw ? r.kw.split(',').map((s) => s.trim()).filter(Boolean) : [] });
      } });
      A.push({ label: obj.faceDown ? 'Turn face up' : 'Turn face down', group: 'other', run: () => send({ type: 'flip', uid }) });
      if (obj.attachedTo) A.push({ label: 'Detach', group: 'other', run: () => send({ type: 'attach', uid, to: null }) });
      A.push({ label: 'Attach to…', group: 'other', run: () => ctx.ui.pickTarget('Click the permanent to attach to', (t) => t !== uid && state.zones.battlefield.includes(t), (to) => send({ type: 'attach', uid, to })) });
      for (const p of state.players) if (p.id !== obj.controller && !p.lost) A.push({ label: `Give control to ${p.name}`, group: 'other', run: () => send({ type: 'control', uid, to: p.id }) });
      A.push({ label: obj.note ? 'Edit note…' : 'Note…', group: 'other', run: async () => {
        const r = await ctx.ui.form('Note', [{ name: 'text', label: 'Note (visible to everyone)', value: obj.note || '' }]);
        if (r) send({ type: 'note', uid, text: r.text });
      } });
    } else {
      for (const p of state.players) if (p.id === me && p.id !== obj.controller) A.push({ label: 'Gain control', group: 'other', run: () => send({ type: 'control', uid, to: me }) });
      A.push({ label: obj.tapped ? 'Untap' : 'Tap', group: 'other', run: () => send({ type: 'tap', uid, mana: false }) });
      if (over && playingSeat(ctx)) A.push({ ...over, group: 'other' });
      A.push({ label: '+1/+1 counter', group: 'counters', run: () => send({ type: 'counter', uid, kind: '+1/+1', delta: 1 }) });
    }
    // Anyone at the table can move any permanent (a removal spell they cast): it goes to its owner's zones.
    if (mine || playingSeat(ctx)) {
      mv(mine ? 'To hand' : "To owner's hand", 'hand');
      mv('To graveyard', 'graveyard');
      mv('Exile', 'exile');
      mv('Library top', 'library', { index: 0 });
      mv('Library bottom', 'library', { index: -1 });
      if (obj.isCommander) mv('To command zone', 'command');
    }
  } else if (zone === 'hand' && owned) {
    if (card && isLand(card)) {
      const l = landNow(ctx, uid);
      A.push({ label: l.ok ? 'Play land' : `Play land (${l.why})`, group: 'primary', disabled: !l.ok, run: () => playFromHand(ctx, uid) });
      if (!l.ok) A.push({ label: 'Play anyway (extra land drop)', group: 'primary', hands: true, run: () => moveObj(ctx, uid, 'battlefield', { anyway: true }) });
      mv('To battlefield, not played (an effect)', 'battlefield', { free: true });
    } else {
      A.push(...castItems(ctx, uid));
      const back = backLand(ctx, uid);
      if (back) A.push({ label: back.now !== false ? `Play as a land (${back.name})` : `Play as a land (${back.late})`, group: 'primary', disabled: back.now === false, run: () => playBack(ctx, uid, back) });
      A.push(...abilityItems(ctx, uid)); // cycling, landcycling
      mv('To stack without paying', 'stack', { free: true });
      mv('To battlefield without paying', 'battlefield', { free: true });
    }
    if (other) mv(other, 'battlefield', { transformed: true, free: true });
    mv('Face down to battlefield', 'battlefield', { faceDown: true, free: true });
    mv('Discard', 'graveyard');
    mv('Exile', 'exile');
    mv('Library top', 'library', { index: 0 });
    mv('Library bottom', 'library', { index: -1 });
    A.push({ label: 'Reveal', group: 'other', run: () => send({ type: 'reveal', uid }) });
  } else if (zone === 'stack') {
    if (mine) {
      A.push({ label: card && isPermanentCard(card) ? 'Resolve (to battlefield)' : 'Resolve (to graveyard)', group: 'primary', hands: true, run: () => resolveStackObj(ctx, uid) });
      mv('Countered (to graveyard)', 'graveyard');
      mv('To hand', 'hand');
      mv('Exile', 'exile');
    } else if (playingSeat(ctx)) { // a counterspell or bounce cast by hand
      mv('Countered (to graveyard)', 'graveyard');
      mv("To owner's hand", 'hand');
      mv('Exile', 'exile');
    }
  } else if (['graveyard', 'exile', 'command', 'library'].includes(zone) && owned) {
    if (zone === 'graveyard' || zone === 'command') A.push(...abilityItems(ctx, uid)); // encore; commander ninjutsu
    // a land here: played if a card lets me (Crucible of Worlds, Oracle of Mul Daya), else by hand
    if (card && isLand(card) && zone !== 'command') {
      const l = state.mana?.landsElsewhere?.[uid];
      if (l) A.push({ label: l.now ? `Play land (${l.via})` : `Play land (${l.late})`, group: 'primary', disabled: !l.now, run: () => moveObj(ctx, uid, 'battlefield', { play: true }) });
      else A.push({ label: 'Play land anyway (a card lets me)', group: 'primary', hands: true, run: () => moveObj(ctx, uid, 'battlefield', { play: true, anyway: true }) });
    }
    mv('To hand', 'hand');
    mv(card && isLand(card) ? 'To battlefield, not played (an effect)' : 'To battlefield', 'battlefield');
    if (other) mv(other, 'battlefield', { transformed: true, free: true });
    if (zone !== 'graveyard') mv('To graveyard', 'graveyard');
    if (zone !== 'exile') mv('Exile', 'exile');
    if (zone !== 'library') { mv('Library top', 'library', { index: 0 }); mv('Library bottom', 'library', { index: -1 }); }
    if (!(card && isLand(card))) {
      A.push(...castItems(ctx, uid));
      mv('To stack without paying', 'stack', { free: true });
      if (zone === 'command') mv('To battlefield without paying', 'battlefield', { free: true });
    }
    if (obj.isCommander && zone !== 'command') mv('To command zone', 'command');
    A.push({ label: 'Reveal', group: 'other', run: () => send({ type: 'reveal', uid }) });
  } else if ((zone === 'graveyard' || zone === 'exile') && !owned && !obj.faceDown && card && playingSeat(ctx)) {
    A.push(...theirCardActions(ctx, uid, card, zone));
  }
  // what the card's own text says to do with a library: "Scry 2 (from Opt)"
  if (card && ((zone === 'battlefield' || zone === 'stack') && mine || zone === 'hand' && owned)) A.push(...cardTextActions(ctx, card));
  // what else the card says that the table doesn't run: "Amass Goblins…", "Create a Food token"
  if (card && !obj.faceDown && (zone === 'battlefield' || zone === 'stack') && mine) A.push(...byHandActions(ctx, uid, card));
  // "Return ~ from your graveyard to the battlefield" (Bloodghast): from the graveyard
  if (card && zone === 'graveyard' && owned) A.push(...byHandActions(ctx, uid, card, { graveyard: true }));
  if (noHands(ctx)) return A.filter((a) => a.group === 'primary' && !a.hands && !(a.cast && !state.mana?.castable?.[uid]));
  // primary first, then the card's own text, counters, other tools, and the moves last (preview.js may fold the 'move' group)
  const ORDER = ['primary', 'card', 'counters', 'other', 'move'];
  return A.map((a, i) => ({ a, i })).sort((x, y) => (ORDER.indexOf(x.a.group || 'primary') - ORDER.indexOf(y.a.group || 'primary')) || x.i - y.i).map((x) => x.a);
}

// Attacking and blocking from a creature's menu. In the right step these follow the rules (the server
// checks); "anyway" / "by hand" versions skip the checks for cards the engine doesn't understand.
function combatActions(ctx, uid) {
  const { state, me, send } = ctx;
  const obj = state.objects[uid];
  const card = cardOf(state, obj);
  const c = state.combat, step = state.turn?.step;
  const opps = state.players.filter((p) => p.id !== me && !p.lost && !p.conceded);
  const A = [];
  const choosing = c && step === 'attackers' && !c.declared && state.turn.active === me;
  if (obj.attacking) {
    A.push({ label: 'Stop attacking', group: 'primary', hands: !choosing, run: () => send({ type: 'attack', uid, target: null, ...(choosing ? {} : { force: true }) }) });
  } else if (choosing) {
    const why = cantAttackReason(card, obj);
    for (const p of opps) {
      const who = opps.length > 1 ? ` ${p.name}` : '';
      if (!why) A.push({ label: `Attack${who}`, group: 'primary', run: () => { ctx.attackTarget = p.id; send({ type: 'attack', uid, target: p.id }); } });
      else A.push({ label: `Attack${who} anyway (${why.replace(/^it (has|is) /, '')})`, group: 'primary', hands: true, run: () => send({ type: 'attack', uid, target: p.id, force: true }) });
    }
    // opponents' planeswalkers and the battles it doesn't protect
    for (const t of (ctx.attackOptions?.(null) || []).filter((x) => x.at)) {
      if (!why) A.push({ label: `Attack ${t.label}`, group: 'primary', run: () => { ctx.attackTarget = t.key; send({ type: 'attack', uid, target: t.target, at: t.at }); } });
      else A.push({ label: `Attack ${t.label} anyway (${why.replace(/^it (has|is) /, '')})`, group: 'primary', hands: true, run: () => send({ type: 'attack', uid, target: t.target, at: t.at, force: true }) });
    }
  } else if (state.phase === 'playing') {
    for (const p of opps) A.push({ label: `Mark as attacking${opps.length > 1 ? ` ${p.name}` : ''} (by hand)`, group: 'other', run: () => send({ type: 'attack', uid, target: p.id, force: true }) });
  }
  const blocking = c && step === 'blockers' && c.declared && c.defenders?.includes(me) && !c.blocksDone?.includes(me);
  if (blocking && obj.controller === me) {
    const attackers = state.zones.battlefield.filter((u) => state.objects[u]?.attacking === me);
    if (obj.blocking) A.push({ label: 'Stop blocking', group: 'primary', run: () => send({ type: 'block', uid, attacker: null }) });
    if ((!obj.blocking || obj.live?.blockMore) && attackers.length) {
      const why = state.mana?.blockWhy?.[uid], can = attackers.filter((u) => !why?.by?.[u]);
      if (can.length) A.push({ label: 'Block…', group: 'primary', run: () => ctx.ui.pickTarget('Click the attacker it blocks', (t) => can.includes(t), (t) => send({ type: 'block', uid, attacker: t })) });
      A.push({ label: can.length ? 'Block, ignoring the rules…' : `Block anyway (${why?.why || 'it can’t block'})…`, group: can.length ? 'other' : 'primary', hands: true, run: () => ctx.ui.pickTarget('Click the attacker it blocks', (t) => attackers.includes(t), (t) => send({ type: 'block', uid, attacker: t, force: true })) });
    }
  }
  return A;
}

const living = (state) => state.players.filter((p) => !p.lost && !p.conceded);
const opponentsOf = (ctx) => living(ctx.state).filter((p) => p.id !== ctx.me);

// One-click library tools from a card's oracle text (all faces). Who a "target player" is gets asked.
export function cardTextActions(ctx, card) {
  const { send } = ctx;
  const texts = [card.text, ...(card.faces || []).map((f) => f.text)];
  const from = ` (from ${cardName(card)})`;
  const pick = async (title, players) => {
    if (players.length <= 1) return players[0]?.id;
    return ctx.ui.choose(title, players.map((p, i) => ({ label: p.id === ctx.me ? `${p.name} (you)` : p.name, value: p.id, primary: i === 0 })));
  };
  return parseCardText(texts).map((r) => {
    const act = { label: r.label + from, group: 'card' };
    const verb = r.kind === 'draw' ? 'draw' : 'mill';
    switch (r.kind) {
      case 'scry': case 'surveil': case 'look': act.run = () => send({ type: 'peek', n: r.n, reason: r.kind }); break;
      case 'search': act.run = () => send({ type: 'peek', n: 999, reason: 'search' }); break;
      case 'shuffle': act.run = () => send({ type: 'shuffle' }); break;
      default: // draw / mill, for whoever the text names
        if (r.who === 'you') act.run = () => send({ type: verb, n: r.n });
        else if (r.who === 'opponents' || r.who === 'all') act.run = () => { for (const p of r.who === 'all' ? living(ctx.state) : opponentsOf(ctx)) send({ type: verb, n: r.n, pid: p.id }); };
        else act.run = async () => {
          const players = r.who === 'opponent' ? opponentsOf(ctx) : [...opponentsOf(ctx), ...living(ctx.state).filter((p) => p.id === ctx.me)];
          const pid = await pick(`Who ${verb}s ${r.n}?`, players);
          if (pid) send({ type: verb, n: r.n, pid });
        };
    }
    return act;
  });
}

// Buttons for what an unscripted card says (server/cards/hand-actions.js, sent as card.scripting.byHand):
// the server runs each one ('byHand') and logs it. An amount the text doesn't give is asked for; a
// target is clicked on the table (a player is picked from a list).
export function byHandActions(ctx, uid, card, { graveyard = false } = {}) {
  const list = card.scripting?.byHand || [];
  const { state, send } = ctx;
  const name = cardName(card);
  const amount = async (a) => {
    if (a.n != null) return a.n;
    const r = await ctx.ui.form(`${name}: ${a.label.replace(/…$/, '')}: how many?`, [{ name: 'n', label: 'Amount', type: 'number', value: 1 }]);
    const n = r && Math.round(Number(r.n));
    return Number.isInteger(n) && n >= 0 && n <= 99 ? n : null;
  };
  const playerPick = (title, opps = false) => {
    const players = opps ? opponentsOf(ctx) : [...opponentsOf(ctx), ...living(state).filter((p) => p.id === ctx.me)];
    if (players.length === 1) return Promise.resolve(players[0].id);
    return ctx.ui.choose(title, [...players.map((p, i) => ({ label: p.id === ctx.me ? `${p.name} (you)` : p.name, value: p.id, primary: i === 0 })), { label: 'Cancel', value: null }]);
  };
  const onTable = (prompt, test) => new Promise((resolve) => {
    ctx.ui.pickTarget(prompt, (t) => state.zones.battlefield.includes(t) && test(t), resolve);
  });
  const creatureOrWalker = (t) => { const c = cardOf(state, state.objects[t]); return !c || isCreatureObj(c, state.objects[t]) || /Planeswalker/.test(c.type || ''); };
  // A rough look at a filter ("creature|enchantment.notYou") so a click on the wrong kind of permanent
  // does nothing; the server checks the whole filter.
  const fits = (filter) => (t) => {
    const o = state.objects[t];
    const c = cardOf(state, o);
    const [kinds, ...quals] = String(filter || 'permanent').split('.');
    const type = o?.faceDown ? 'Creature' : String(c?.type || (o?.token ? 'Token Creature' : ''));
    const kindOk = kinds.split('|').some((k) => k === 'permanent' || k === 'any' || (k === 'creature' ? isCreatureObj(c, o) || /\bCreature\b/i.test(type) : new RegExp(`\\b${k}\\b`, 'i').test(type)));
    const mine = (o?.controller ?? o?.owner) === ctx.me;
    return kindOk && !(quals.includes('you') && !mine) && !(quals.includes('notYou') && mine) && !(quals.includes('other') && t === uid);
  };
  const withCounters = () => [
    ...state.zones.battlefield.filter((u) => Object.values(state.objects[u]?.counters || {}).some((k) => k > 0)).map((u) => ({ value: u, label: cardName(cardOf(state, state.objects[u])) || 'Token' })),
    ...living(state).filter((p) => p.poison > 0 || Object.values(p.counters || {}).some((k) => k > 0)).map((p) => ({ value: p.id, label: p.id === ctx.me ? `${p.name} (you)` : p.name })),
  ];
  const nameOf = (u) => cardName(cardOf(state, state.objects[u])) || 'a card';
  const mineZone = (z) => state.zones.byPlayer?.[ctx.me]?.[z] || [];
  // "card.creature.yourGraveyard": the type words a graveyard card must have (the server checks it all)
  const cardFits = (filter) => (u) => {
    const type = String(cardOf(state, state.objects[u])?.type || '');
    return String(filter).split('.').slice(1).every((q) => (q === 'instantOrSorcery' ? /\b(Instant|Sorcery)\b/.test(type) : /^(creature|artifact|enchantment|land|planeswalker|instant|sorcery|permanent)$/.test(q) ? (q === 'permanent' ? !/\b(Instant|Sorcery)\b/.test(type) : new RegExp(`\\b${q}\\b`, 'i').test(type)) : true));
  };
  const selfYard = (a) => a.kind === 'fromGraveyard' && a.self;
  return list.map((a, i) => [a, i]).filter(([a]) => (graveyard ? selfYard(a) : !selfYard(a))).map(([a, i]) => ({
    label: `${a.label} (by hand)`,
    group: 'card',
    run: async () => {
      const act = { type: 'byHand', uid, i, kind: a.kind };
      const n = 'n' in a ? await amount(a) : null;
      if ('n' in a && n == null) return;
      if ('n' in a && a.n == null) act.n = n;
      if (a.kind === 'amass' && a.who === 'choose') {
        const pid = await ctx.ui.choose(`${name}: whose Army gets the counters?`, [...living(state).map((p, k) => ({ label: p.id === ctx.me ? `${p.name} (you)` : p.name, value: p.id, primary: k === 0 && p.id === ctx.me })), { label: 'Cancel', value: null }]);
        if (!pid) return;
        act.pid = pid;
      }
      if (a.kind === 'counters' && a.on === 'pick') {
        const t = await onTable(`${name}: click the permanent to put the counters on`, () => true);
        if (!t) return;
        act.targets = [t];
      }
      if (a.kind === 'life' && a.who === 'pick') {
        const pid = await playerPick(`${name}: which player ${a.gain ? 'gains' : 'loses'} ${n} life?`);
        if (!pid) return;
        act.targets = [pid];
      }
      if (a.kind === 'damage' && a.to.startsWith('pick')) {
        let t = null;
        if (a.to === 'pickPlayer') t = await playerPick(`${name}: ${n} damage to which player?`);
        else if (a.to === 'pickCreature') t = await onTable(`${name}: click the creature to deal ${n} damage to`, creatureOrWalker);
        else {
          const who = await ctx.ui.choose(`${name}: ${n} damage to…`, [...living(state).map((p, k) => ({ label: p.id === ctx.me ? `${p.name} (you)` : p.name, value: p.id, primary: k === 0 && p.id !== ctx.me })), { label: 'A creature or planeswalker…', value: 'board' }, { label: 'Cancel', value: null }]);
          t = who === 'board' ? await onTable(`${name}: click the creature or planeswalker`, creatureOrWalker) : who;
        }
        if (!t) return;
        act.targets = [t];
      }
      if (a.kind === 'ring') { // the Ring tempts you: choose a Ring-bearer (none when you control no creature)
        const yours = state.zones.battlefield.filter((u) => state.objects[u]?.controller === ctx.me && fits('creature.you')(u));
        if (yours.length) {
          const t = await onTable(`${name}: the Ring tempts you. Click your Ring-bearer`, (u) => yours.includes(u));
          if (!t) return;
          act.targets = [t];
        }
      }
      if (a.kind === 'earthbend') {
        const t = await onTable(`${name}: click a land you control to earthbend`, fits('land.you'));
        if (!t) return;
        act.targets = [t];
      }
      if (a.kind === 'fight') { // the first creature (when it isn't ~ or what ~ is attached to), then the other
        const targets = [];
        if (a.first === 'pick') {
          const t1 = await onTable(`${name}: click ${a.firstWhat}`, fits(a.firstFilter || 'creature'));
          if (!t1) return;
          targets.push(t1);
        }
        const t2 = await onTable(`${name}: click ${a.what} to ${a.bite ? 'deal the damage to' : 'fight'}`, (t) => fits(a.filter)(t) && !targets.includes(t));
        if (!t2) return;
        act.targets = [...targets, t2];
      }
      if (a.kind === 'counterSpell') { // click the spell (or ability) on the stack
        const spells = (state.zones.stack || []).filter((u) => u !== uid && (a.abilities || !state.objects[u]?.ability)).reverse();
        if (!spells.length) { ctx.ui.toast?.(`${name}: there is no spell to counter`); return; }
        const t = await ctx.ui.pickOnTable(`${name}: click the spell to counter`, spells.map((u) => ({ value: u, label: targetLabel(state, u, ctx.me) })), { source: uid });
        if (!t?.[0]) return;
        act.targets = [t[0]];
      }
      if (a.kind === 'control' && a.on === 'player') {
        const pid = await playerPick(`${name}: gain control of ${a.what.replace(/ a player controls$/, '')} which player controls?`);
        if (!pid) return;
        act.pid = pid;
      }
      // "… becomes a copy of …": click what changes (when the card says "target …"), then what it copies (a
      // permanent on the table, or a card from a list of every graveyard and exile)
      if (a.kind === 'becomeCopy') {
        const ts = [];
        if (a.on === 'pick') {
          const t = await onTable(`${name}: click ${a.subjectWhat}, the one that becomes a copy`, fits(a.subjectFilter));
          if (!t) return;
          ts.push(t);
        }
        if (a.from === 'card') {
          const cards = [...Object.values(state.zones.byPlayer || {}).flatMap((z) => z.graveyard || []), ...(state.zones.exile || [])].filter((u) => state.objects[u] && !state.objects[u].faceDown && cardOf(state, state.objects[u]));
          if (!cards.length) { ctx.ui.toast?.(`${name}: there are no cards in graveyards or exile`); return; }
          const c = await ctx.ui.pickList(`${name}: a copy of which card?`, cards.map((u) => ({ value: u, label: `${nameOf(u)} (${state.zones.exile?.includes(u) ? 'exile' : 'graveyard'})` })), { min: 1, max: 1, okLabel: 'Copy' });
          if (!c?.[0]) return;
          ts.push(c[0]);
        } else {
          const t = await onTable(`${name}: click ${a.what} to copy`, (u) => fits(a.filter)(u) && !ts.includes(u) && (a.on !== 'self' || u !== uid));
          if (!t) return;
          ts.push(t);
        }
        act.targets = ts;
      }
      if (['destroy', 'exile', 'bounce', 'tap', 'untap', 'pump', 'goad', 'animate', 'control', 'copy', 'regenerate', 'double'].includes(a.kind) && a.on === 'pick') {
        const t = await onTable(`${name}: click ${a.what}`, fits(a.filter));
        if (!t) return;
        act.targets = [t];
      }
      if ((['draw', 'mill', 'discard', 'handPick'].includes(a.kind) || a.kind === 'sacrifice' && a.on === 'ask') && a.who === 'pick') {
        const pid = await playerPick(`${name}: which player?`);
        if (!pid) return;
        act.pid = pid;
      }
      if (a.kind === 'discard' && a.who === 'you' && !a.random && a.n !== 'hand') {
        const hand = mineZone('hand');
        const k = Math.min(n, hand.length);
        if (k) {
          const cards = await ctx.ui.pickList(`${name}: discard ${k === 1 ? 'a card' : `${k} cards`}`, hand.map((u) => ({ value: u, label: nameOf(u) })), { min: k, max: k, okLabel: 'Discard' });
          if (!cards) return;
          act.cards = cards;
        } else act.cards = [];
      }
      if (a.kind === 'sacrifice' && a.on === 'pick') {
        const picks = a.n === 1 ? [await onTable(`${name}: click ${a.what} to sacrifice`, fits(a.filter))] : await ctx.ui.pickMany(`${name}: click ${a.n} to sacrifice`, fits(a.filter), 'Sacrifice', a.n);
        if (!picks || !picks[0]) return;
        act.targets = picks;
      }
      if (a.kind === 'fromGraveyard' && !a.self) {
        const mineOnly = /yourGraveyard/.test(a.filter);
        const yards = mineOnly ? mineZone('graveyard') : Object.values(state.zones.byPlayer || {}).flatMap((z) => z.graveyard || []);
        const opts = yards.filter(cardFits(a.filter)).map((u) => ({ value: u, label: nameOf(u) }));
        if (!opts.length) { ctx.ui.toast?.(`No ${a.what} in ${mineOnly ? 'your graveyard' : 'any graveyard'}`); return; }
        const t = await ctx.ui.pickList(`${name}: return which card?`, opts);
        if (!t?.[0]) return;
        act.targets = [t[0]];
      }
      if (a.kind === 'divided') {
        const people = a.creatures ? [] : living(state).map((p) => ({ value: p.id, label: p.id === ctx.me ? `${p.name} (you)` : p.name }));
        const things = state.zones.battlefield.filter(creatureOrWalker).map((u) => ({ value: u, label: nameOf(u) }));
        const chosen = await ctx.ui.pickList(`${name}: divide ${n} damage among…`, [...people, ...things], { min: 1, max: Math.min(n, people.length + things.length), okLabel: 'Next' });
        if (!chosen?.length) return;
        const label = (t) => [...people, ...things].find((o) => o.value === t)?.label || t;
        const r = chosen.length === 1 ? { 0: n } : await ctx.ui.form(`${name}: ${n} damage, at least 1 each`, chosen.map((t, k) => ({ name: String(k), label: label(t), type: 'number', value: Math.floor(n / chosen.length) + (k < n % chosen.length ? 1 : 0) })));
        if (!r) return;
        act.split = chosen.map((t, k) => ({ t, n: Math.round(Number(r[k])) }));
      }
      if (a.kind === 'roll' && a.add) {
        const r = await ctx.ui.form(`${name}: roll a d${a.sides} and add…`, [{ name: 'add', label: `Add ${a.add}`, type: 'number', value: 0 }]);
        if (!r) return;
        act.add = Math.round(Number(r.add)) || 0;
      }
      if (a.kind === 'proliferate') {
        const opts = withCounters();
        if (!opts.length) { ctx.ui.toast?.('Nothing has counters to proliferate'); return; }
        const chosen = await ctx.ui.pickList(`${name}: proliferate`, opts, { min: 0, max: opts.length, sub: 'Each one you choose gets another counter of each kind it already has.', okLabel: 'Proliferate' });
        if (!chosen) return;
        act.targets = chosen;
      }
      send(act);
    },
  }));
}

export function libraryActions(ctx) {
  const { send } = ctx;
  const k = (id, def) => keyLabel(ctx.settings?.keybinds?.[id] || def);
  return [
    { label: 'Draw', key: k('draw', 'D'), run: () => send({ type: 'draw', n: 1 }) },
    { label: 'Draw', stepper: 2, run: (n) => send({ type: 'draw', n }) },
    { label: 'Mill', stepper: 1, group: 'look', run: (n) => send({ type: 'mill', n }) },
    { label: 'Scry', stepper: 1, group: 'look', run: (n) => send({ type: 'peek', n, reason: 'scry' }) },
    { label: 'Surveil', stepper: 1, group: 'look', run: (n) => send({ type: 'peek', n, reason: 'surveil' }) },
    { label: 'Look at top', stepper: 3, group: 'look', run: (n) => send({ type: 'peek', n, reason: 'look' }) },
    { label: 'Search library', group: 'search', run: () => send({ type: 'peek', n: 999, reason: 'search' }) },
    { label: 'Shuffle', key: k('shuffle', 'H'), group: 'search', run: () => send({ type: 'shuffle' }) },
  ];
}

// Another player's library: make them draw or mill, look at their top cards, shuffle it.
export function opponentLibraryActions(ctx, pid) {
  const { send } = ctx;
  return [
    { label: 'Make them draw', stepper: 1, run: (n) => send({ type: 'draw', n, pid }) },
    { label: 'Mill', stepper: 1, run: (n) => send({ type: 'mill', n, pid }) },
    { label: 'Look at top', stepper: 1, run: (n) => send({ type: 'peek', zone: 'library', of: pid, n, reason: 'look' }) },
    { label: 'Shuffle their library', group: 'shuffle', run: () => send({ type: 'shuffle', pid }) },
  ];
}

export function playerActions(ctx, pid) {
  const { send, me, state } = ctx;
  const p = state.players.find((x) => x.id === pid);
  if (!p || !me) return [];
  const A = [
    { label: 'Life +5', run: () => send({ type: 'life', pid, delta: 5 }) },
    { label: 'Life −5', run: () => send({ type: 'life', pid, delta: -5 }) },
    { label: 'Poison +1', run: () => send({ type: 'counter', pid, kind: 'poison', delta: 1 }) },
    { label: 'Poison −1', run: () => send({ type: 'counter', pid, kind: 'poison', delta: -1 }) },
    { label: 'Energy +1', run: () => send({ type: 'counter', pid, kind: 'energy', delta: 1 }) },
    { label: 'Energy −1', run: () => send({ type: 'counter', pid, kind: 'energy', delta: -1 }) },
    { label: 'Other counter…', run: async () => {
      const r = await ctx.ui.form(`Counters — ${p.name}`, [{ name: 'kind', label: 'Kind', value: 'experience', list: ['experience', 'energy', 'rad', 'ticket'] }, { name: 'delta', label: 'Add (negative removes)', type: 'number', value: 1 }]);
      if (r && r.kind && Number(r.delta)) send({ type: 'counter', pid, kind: r.kind.trim(), delta: Number(r.delta) });
    } },
  ];
  const generals = Object.values(state.objects).filter((o) => o.isCommander && o.commanderId && o.owner !== pid);
  if (generals.length) A.push({ label: 'Commander damage…', run: async () => {
    const nm = (o) => { const c = cardOf(state, o); return c ? cardName(c) : 'their commander'; };
    const o = generals.length === 1 ? generals[0] : await ctx.ui.choose(`Commander damage to ${p.id === me ? 'you' : p.name} from`, [...generals.map((g) => ({ label: `${nm(g)}: ${p.commanderDamage?.[g.commanderId] || 0}`, value: g })), { label: 'Cancel', value: null }]);
    if (!o) return;
    const r = await ctx.ui.form(`Damage from ${nm(o)}`, [{ name: 'delta', label: `Add to ${p.commanderDamage?.[o.commanderId] || 0} (negative removes)`, type: 'number', value: 1 }]);
    if (Number(r?.delta)) send({ type: 'cmdDamage', pid, from: o.commanderId, delta: Number(r.delta) });
  } });
  if (noHands(ctx)) A.length = 0;
  if (pid !== me && !noHands(ctx)) A.push({ label: 'Look at their hand', run: () => send({ type: 'peek', of: pid }) });
  if (pid === me) {
    if (!noHands(ctx)) A.push({ label: 'Create a token…', group: 'table', run: () => ctx.overlays?.tokenDialog() });
    if (!noHands(ctx)) A.push({ label: 'Untap all', key: keyLabel(ctx.settings?.keybinds?.untapAll || 'U'), group: 'table', run: () => send({ type: 'untapAll' }) });
    for (const key of state.alwaysYes || []) A.push({ label: `Ask me again: ${key.replace(/\?$/, '')}`, group: 'always', run: () => send({ type: 'alwaysYes', key }) });
    A.push({ label: 'Roll a die…', group: 'dice', run: async () => {
      const sides = await ctx.ui.choose('Roll which die?', [...[4, 6, 8, 10, 12, 20].map((d) => ({ label: `d${d}`, value: d, primary: d === 20 })), { label: 'Cancel', value: null }]);
      if (sides) send({ type: 'roll', sides, die: true });
    } });
    A.push({ label: 'Flip a coin', group: 'dice', run: () => send({ type: 'roll', sides: 2 }) });
  }
  // their library (or yours): the same tools as the library piles
  if (!p.lost && !p.conceded && !noHands(ctx)) {
    if (pid === me) A.push(...libraryActions(ctx).filter((x) => x.stepper != null && x.label !== 'Surveil' && x.label !== 'Look at top').map((x) => ({ ...x, group: 'library' })), { label: 'Shuffle your library', group: 'library', run: () => send({ type: 'shuffle' }) });
    else A.push(...opponentLibraryActions(ctx, pid).map((x) => ({ ...x, group: 'library' })));
  }
  // Gone for a minute or more (the server sets `away`): the others may move their turn on, or take them out.
  if (pid !== me && p.away && !p.lost && ['mulligan', 'playing'].includes(state.phase)) {
    if (state.phase === 'playing' && state.turn?.active === pid) A.push({ label: `End ${p.name}’s turn`, run: () => send({ type: 'endTurn' }) });
    A.push({ label: `Remove ${p.name} from the game`, danger: true, run: async () => {
      if (await ctx.ui.confirm(`Remove ${p.name}? They left the table.`, 'Remove', { danger: true, sub: 'They leave the game as if they had conceded, and can’t come back to it.' })) send({ type: 'eliminate', pid });
    } });
  }
  return A;
}

// A token's preview opened from a card ("Token: Orc Army" under Foray of Orcs): put copies onto the
// battlefield, or, for an Army, amass with it. The parent's text gives the count ("create two …") and
// the amass ("Amass Orcs 2"); the other counts are a click away in "More".
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const singular = (w) => String(w).replace(/ies$/, 'y').replace(/(?<!s)s$/, '');
export function tokenActions(ctx, { card, parent } = {}) {
  const { state, me, send } = ctx;
  if (!card || !me || noHands(ctx) || state?.phase !== 'playing' || !state.players?.some((p) => p.id === me && !p.lost && !p.conceded)) return [];
  const type = String(card.type || card.types || 'Token Creature');
  const pt = Array.isArray(card.pt) && card.pt.length === 2 ? card.pt.map(String) : null;
  const token = { name: card.name, types: type, colors: card.colors || [], text: card.text || '', ...(pt && { pt }), ...(card.id && { card: card.id }) };
  const words = String(parent?.text || '').replace(/\n/g, ' ');
  const esc = String(card.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const said = words.match(new RegExp(`\\bcreates? (a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)\\b[^.]*?\\b${esc} (?:artifact |enchantment |creature )*tokens?`, 'i'));
  const n0 = said ? NUMBER_WORDS[said[1].toLowerCase()] || Number(said[1]) || 1 : 1;
  const counts = [...new Set([n0, 1, 2, 3, 4, 5, 6, 8, 10])];
  const A = counts.map((n, i) => ({
    label: n === 1 ? 'Create' : `Create ${n}`, group: i < 3 ? 'primary' : 'create',
    run: () => send({ type: 'token', ...token, count: n }),
  }));
  if (/\bArmy\b/.test(type) && /\bCreature\b/i.test(type)) {
    const am = words.match(/\bAmass (\w+) (\d+)/i);
    const kind = am ? singular(am[1]) : (type.match(/—\s*(\w+) Army/) || [])[1] || String(card.name).replace(/\s*Army$/, '') || 'Zombie';
    const ns = [...new Set([...(am ? [Number(am[2])] : []), 1, 2, 3, 4, 5])];
    ns.forEach((n, i) => A.splice(i === 0 ? 0 : A.length, 0, {
      label: `Amass ${kind}s ${n}`, group: i === 0 ? 'primary' : 'amass',
      run: () => send({ type: 'amass', kind, n }),
    }));
  }
  return A;
}

const playingSeat = (ctx) => ctx.state?.phase === 'playing' && ctx.state.players?.some((p) => p.id === ctx.me && !p.lost && !p.conceded);
// A card in another player's graveyard or exile: when a card lets me play it (Gonti, Hostage Taker, an
// opponent's graveyard with Ghoulcaller's-style text, "exile it, you may cast it"), cast it or play it
// as mine; the table offers what a scripted card allows, the rest "a card lets me". Reanimating it
// under my control, and exiling it from their graveyard (Scavenging Ooze, Rest in Peace by hand).
function theirCardActions(ctx, uid, card, zone) {
  const { state, me } = ctx;
  const A = [];
  const mv = (label, to, extra) => A.push({ label, group: 'move', submenu: 'Move to…', run: () => moveObj(ctx, uid, to, extra) });
  if (isLand(card)) {
    const l = state.mana?.landsElsewhere?.[uid];
    if (l) A.push({ label: l.now ? `Play land (${l.via})` : `Play land (${l.late})`, group: 'primary', disabled: !l.now, run: () => moveObj(ctx, uid, 'battlefield', { play: true, controller: me }) });
    else A.push({ label: 'Play land (a card lets me)', group: 'primary', hands: true, run: () => moveObj(ctx, uid, 'battlefield', { play: true, anyway: true, controller: me }) });
  } else {
    const granted = (state.mana?.castable?.[uid] || []).some((f) => !f.land);
    const items = castItems(ctx, uid);
    // nothing scripted allows it: the same buttons, said to be on a card's word
    A.push(...(granted ? items : items.map((a) => (/^Cast[,(]| anyway/.test(a.label) || / \(/.test(a.label) ? a : { ...a, label: `${a.label} (a card lets me)` }))));
  }
  mv(isLand(card) ? 'To battlefield under my control, not played' : 'To battlefield under my control', 'battlefield', { controller: me, free: true });
  if (transformedLabel(card)) mv(`${transformedLabel(card)}, under my control`, 'battlefield', { controller: me, transformed: true, free: true });
  if (zone === 'graveyard') mv('Exile', 'exile');
  return A;
}
