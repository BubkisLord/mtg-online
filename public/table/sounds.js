// Which sounds a change at the table makes. Read from two client states in a row and the events between them, like
// feedback.js, so it doesn't matter whether a card, a click or a bot did it. sound.js makes them.
//   soundsFor(prev, next, { me, events }) -> { play: [effects, in order], alert: one kind or null }   (pure)
import { ptCounter } from '../counters.js';

const MAX = 5; // more than this at once is only noise

export function soundsFor(prev, next, { me = null, events = [] } = {}) {
  const none = { play: [], alert: null };
  if (!prev || !next || prev.code !== next.code || prev.lesson !== next.lesson) return none; // just sat down
  const out = [], add = (k) => { if (!out.includes(k)) out.push(k); };
  const types = new Set((events || []).map((e) => e.type));
  if (prev.phase !== 'ended' && next.phase === 'ended') {
    return { play: [next.winner && (!me || next.winner === me) ? 'win' : 'lose'], alert: null };
  }
  if (types.has('coin') || types.has('roll') && events.some((e) => e.type === 'roll' && e.sides === 2)) add('coin');
  if (events.some((e) => e.type === 'roll' && e.sides !== 2)) add('roll');
  if (events.some((e) => (e.type === 'chat' || e.type === 'emote') && e.by !== me)) add('chat');
  // nothing below without an event: after a reconnect or a resync the table has changed, but not just now
  if (next.phase === 'playing' && prev.phase === 'playing' && events.length) {
    const on = (s) => s.zones?.battlefield || [], had = new Set(on(prev)), stacked = new Set(prev.zones?.stack || []);
    const obj = (u) => next.objects?.[u], person = (s, id) => (s.players || []).find((p) => p.id === id);
    if (types.has('countered')) add('counter');
    const pile = (next.zones?.stack || []).filter((u) => !stacked.has(u));
    if (pile.some((u) => !obj(u)?.ability)) add('cast');
    if (pile.some((u) => obj(u)?.ability)) add('trigger');
    const came = on(next).filter((u) => !had.has(u));
    if (came.some((u) => /\bLand\b/.test(typeOf(next, u)))) add('land');
    if (came.some((u) => !/\bLand\b/.test(typeOf(next, u)))) add('arrive');
    if (events.some((e) => e.type === 'declareAttackers' && e.uids?.length)) add('attack');
    if (events.some((e) => e.type === 'declareBlockers') && Object.values(next.objects || {}).some((o) => o.blocking && !prev.objects?.[o.uid]?.blocking)) add('block');
    let hit = false;
    for (const p of next.players || []) {
      const d = p.life - (person(prev, p.id)?.life ?? p.life);
      if (d < 0) { if (p.id === me) add('hurt'); else hit = true; } else if (d > 0) add('heal');
    }
    const marked = on(next).some((u) => had.has(u) && (obj(u)?.damage || 0) > (prev.objects?.[u]?.damage || 0));
    if ((hit || marked || events.some((e) => e.type === 'combatDamage' && !e.adjusted && Object.keys(e.damage?.creatures || {}).length)) && !out.includes('hurt')) add('hit');
    if (types.has('dies') || types.has('sacrifice')) add('dies');
    if (on(next).some((u) => had.has(u) && more(obj(u)?.counters, prev.objects?.[u]?.counters))) add('plus');
    if (types.has('emblem') || types.has('monarch') || types.has('initiative') || (next.players || []).some((p) => (p.emblems || []).length > (person(prev, p.id)?.emblems || []).length)) add('emblem');
    if (types.has('discard') || types.has('mill')) add('discard');
    if (types.has('shuffle')) add('shuffle');
    if (types.has('draw')) add('draw');
    if ((next.players || []).some((p) => p.lost && !person(prev, p.id)?.lost)) add('out');
  } else if (next.phase === 'mulligan' && (prev.phase !== 'mulligan' || types.has('mulligan'))) add('shuffle');
  return { play: out.slice(0, MAX), alert: alertFor(prev, next, me) };
}
const typeOf = (s, u) => { const o = s.objects?.[u]; return o?.live?.type || s.cards?.[o?.card]?.type || o?.token?.type || ''; };
const good = (k) => k === 'loyalty' || (ptCounter(k) || [0, 0]).reduce((s, n) => s + n) > 0; // not a -1/-1 counter
const more = (a, b) => Object.keys(a || {}).some((k) => a[k] > (b?.[k] || 0) && good(k));

// One thing at most that needs you. A window to respond in counts only when you have something to respond with.
function alertFor(prev, next, me) {
  if (!me || next.phase === 'ended') return null;
  if (next.choosing === me && prev.choosing !== me) return 'choose';
  if (next.phase !== 'playing') return null;
  if (next.turn?.active === me && (prev.phase !== 'playing' || prev.turn?.active !== me || prev.turn.number !== next.turn.number)) return 'turn';
  if (next.choice?.mine && next.choice.id !== (prev.choice?.mine ? prev.choice.id : null)) return 'choose';
  const w = (s) => (s.priority?.mine ? s.priority.uid || `${s.turn?.number}:${s.priority.step}` : null);
  const can = (next.mana?.responses || []).length > 0 || Object.values(next.mana?.castable || {}).flat().some((f) => f && !f.land && f.ok && f.now);
  if (w(next) && w(next) !== w(prev) && can && (next.priority.uid ? next.objects?.[next.priority.uid]?.controller !== me : next.turn?.active !== me)) return 'respond';
  return null;
}
