// Short words the effects of the newest precons (effects-loaded*.js) share.
import { zoneList } from './zones.js';
import { characteristics, isCreature } from './layers.js';
import { matches, manaValueOf } from './targets-filter.js';

export const late = {}; // what a module that loads later puts here (combat.js: cantBlock)
// One-off rules by name, filled by effects-loaded3.js and later: FX[name](game, ctx, ask, once, arg, eff) is the effect { fx: name, arg },
// IFS[name](game, ctx, arg) the condition { fx: name, arg }, NUM[name](game, ctx) the count 'loaded:name', OK[name](game, watcher, event, trigger)
// what lets a trigger { on: 'ev:<event type>', ok: name } go off (an object it gives becomes the event's `extra`), WORDS[name](game, object, ctx)
// the filter word fx<Name>.
export const FX = {}, IFS = {}, NUM = {}, OK = {}, WORDS = {};
// What the turn remembers for these cards, forgotten as the next one begins (turns.js)
const TURN = ['jacesOff', 'gates', 'whenCast', 'hitBy', 'hurtKinds', 'blockChooser', 'blockPlan', 'hitTypes', 'putOnCreature', 'sacrificedNontoken', 'yoursDied', 'aimedAtYours', 'countersOnNow', 'freshYard', 'leftYard', 'lifeLost', 'marked'];
export const newTurn = (turn) => { for (const k of TURN) delete turn[k]; };
export const at = (game, u) => { const o = game.objects.get(u); return o?.zone === 'battlefield' ? o : null; };
export const field = (game) => game.zones.battlefield.map((u) => game.objects.get(u));
export const cardOf = (game, o) => game.card(o?.card);
export const typeOf = (game, o) => { const c = cardOf(game, o); return String((c?.faces?.length > 1 ? c.faces[o.face || 0]?.type : null) || c?.type || o?.token?.types || ''); };
export const opt = (game, u) => ({ value: u, label: game.cardName(game.objects.get(u)), card: game.objects.get(u).card });
export const names = (game, objs) => objs.map((o) => game.cardName(o)).join(', ');
export const inTurnOrder = (game, pid) => { const ps = game.players, i = Math.max(0, ps.findIndex((p) => p.id === pid)); return ps.map((_, k) => ps[(i + k) % ps.length]).filter((p) => !p.lost); };
export const foes = (game, pid) => inTurnOrder(game, pid).filter((p) => p.id !== pid);
export const mark = (game, ctx, eff) => { const r = eff?.mark && game.objects.get(ctx.stackUid)?.resolving; if (r) (r.marks ||= {})[eff.mark] = true; };
export const tilEnd = (game, ctx, s) => { if (game.turn) (game.turn.grantedStatics ||= []).push({ ...s, source: null, name: ctx.name, controller: ctx.controller }); };
export const those = (game, filter, ctx) => field(game).filter((o) => matches(game, filter, o, { controller: ctx.controller, source: ctx.source, event: ctx.event, stackUid: ctx.stackUid }));
export const mine = (game, pid) => field(game).filter((o) => o.controller === pid && isCreature(game, o));
export const power = (game, o) => Math.max(0, characteristics(game, o).power || 0);
export const worth = (game, o) => { const c = characteristics(game, o); return (o.isCommander ? 50 : 0) + (o.token ? 0 : 2) + manaValueOf(game, o) + (c.power || 0) + (c.toughness || 0); };
export const zone = (game, z, pid) => (z === 'exile' ? (game.zones.exile || []) : zoneList(game, z, pid)).map((u) => game.objects.get(u));
export const later = (game, ctx, step, does, text, more = {}) => (game.delayed ||= []).push({ step, afterTurn: -1, controller: ctx.controller, card: null, do: does, text: `${ctx.name}: ${text}`, ...more });
export const YES = [{ value: 'yes', label: 'Yes', primary: true }, { value: 'no', label: 'No' }];

// An effect told as one plain function, however many questions it asks. `ask(id, pid, prompt, options, min, max, private)` gives the
// answers (values), `once(id, fn)` does something a single time and gives what it returned: the function runs again from the top with
// each answer, so whatever changes the game before a later question goes inside a `once`. (What `once` keeps is plain data: uids, not objects.)
export function flow(game, ctx, key, fn) {
  const r = game.objects.get(ctx.stackUid)?.resolving || (ctx.resolving ||= {});
  const s = ((r.flow ||= {})[key] ||= { got: {}, done: {} });
  let ans = ctx.answer ?? null, out;
  const ask = (id, pid, prompt, options, min = 1, max = 1, priv = false) => {
    if (id in s.got) return s.got[id];
    const most = Math.min(max, options.length), least = Math.min(min, most);
    if (!most) return (s.got[id] = []);
    if (least === options.length) return (s.got[id] = options.map((o) => o.value)); // nothing to choose
    if (ans == null) throw { flowWait: { pid, kind: 'resolve', private: priv, prompt: `${ctx.name}: ${prompt}`, options, min: least, max: most } }; // eslint-disable-line no-throw-literal
    const ok = options.map((o) => o.value), got = [...new Set([].concat(ans))].filter((v) => ok.includes(v)).slice(0, most);
    for (const v of ok) if (got.length < least && !got.includes(v)) got.push(v);
    ans = null;
    return (s.got[id] = got);
  };
  const once = (id, f) => { if (!(id in s.done)) s.done[id] = f() ?? null; return s.done[id]; };
  try { out = fn(ask, once); } catch (e) { if (e?.flowWait) return { wait: e.flowWait }; throw e; }
  delete r.flow[key];
  return out;
}
// What entered while `fn` ran (the tokens it made, say)
export function entered(game, fn) {
  const was = new Set(game.zones.battlefield), said = fn();
  return { said, made: field(game).filter((o) => !was.has(o.uid)) };
}
