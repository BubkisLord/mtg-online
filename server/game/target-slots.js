// One prompt for each thing a spell or ability does to a target ("Destroy target creature an opponent controls. Put a
// +1/+1 counter on target creature you control."): what each prompt asks and what it may pick. Targets that get the same
// thing ("exile target artifact and up to one other") are chosen together, in one prompt.
import { legalTargets, targetWord } from './targets.js';
import { weldOk } from './effects-widen8.js';

const EITHER_WAY = ['exchangeControl', 'drawForTheirCreatures']; // what one effect does to its two targets is the same whichever is which
// The same kind of target, and the same done to both?
export function sameForBoth(part) {
  if (part.target !== part.target2) return false;
  const done = (to) => JSON.stringify((part.do || []).filter((e) => e.to === to).map(({ to: _, ...e }) => e));
  if ((part.do || []).some((e) => EITHER_WAY.some((k) => k in e) || e.fight === 'targets')) return true;
  return done('target1') !== '[]' && done('target1') === done('target2');
}

const VERB = / (?:gains?|gets?|draws?|loses?|discards?|becomes?|sacrifices?|mills?|can[’']t|creates?|scries|connives|explores|fights|deals|phases|untaps|gains|has|have|puts?|exiles?|reveals?|returns?|shuffles?) /i;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// The words of `text` about its first and its second target, or null when they can't be told apart.
export function askWords(text) {
  // costs, a trigger's "When …," and what comes before "you may" say nothing about the target
  const t = String(text || '').replace(/\([^)]*\)/g, '').replace(/^(?:\{[^:]*|[+−-]?\d+|[^:.]{1,60}): /, '').replace(/^(?:When|Whenever|At)\b[^.]*?, (?=(?:you may|[a-z]))/, '').trim();
  const at = [...t.matchAll(/\btarget\b/gi)].map((m) => m.index);
  if (at.length !== 2) return null;
  const between = t.slice(at[0], at[1]);
  for (const cut of [/\. (?=[A-Z])/g, /; /g, /, then /g, /,? and then /g, /, and /g, / and /g]) {
    const m = [...between.matchAll(cut)].at(-1);
    if (!m) continue;
    const a = t.slice(0, at[0] + m.index), b = t.slice(at[0] + m.index + m[0].length);
    const first = a.split('. ').at(-1), second = b.split(/\. /)[0];
    return [first, second].map((s) => s.replace(/^you may /i, '').replace(/[.,;]$/, '').trim()).map((s) => {
      if (/^(?:\d+|X) damage\b/.test(s)) return `Deal ${s}`; // "… and 2 damage to target player"
      // "exchange control of target artifact and target creature": the second half has no verb of its own
      return /^(?:up to one |another |a second |other )*target\b/i.test(s) && !VERB.test(s) ? `Choose ${s.charAt(0).toLowerCase()}${s.slice(1)}` : cap(s);
    });
  }
  return null;
}

const KIND = /^(creature|permanent|planeswalker|land|artifact|enchantment|player|opponent|any|card|spell|exiled)$/;
// "a creature you control", for a target the card's words don't tell apart from the other
export function slotNoun(filter) {
  const s = String(filter), [kind, ...q] = s.split('.');
  if (s.includes(' or ') || !kind.split('|').every((k) => KIND.test(k) || /^[A-Z]/.test(k))) return `a target: ${targetWord(filter)}`;
  if (kind === 'any') return 'any target';
  const type = q.find((w) => /^[A-Z][a-z]+$/.test(w)), spell = q.includes('instantOrSorcery') ? 'instant or sorcery' : null;
  let noun = kind === 'exiled' ? 'card' : kind.split('|').join(' or ');
  if (kind === 'permanent' && type) noun = type;
  if (['card', 'exiled'].includes(kind)) noun = `${spell || q.find((w) => KIND.test(w) && w !== 'card') || ''} card`.trim();
  const words = [q.includes('other') ? 'other' : null, noun].filter(Boolean).join(' ');
  const where = q.includes('yourGraveyard') ? ' in your graveyard' : q.includes('opponentsGraveyard') ? ' in an opponent’s graveyard' : kind === 'exiled' ? ' in exile' : kind === 'card' ? ' in a graveyard'
    : q.includes('you') ? ' you control' : q.includes('notYou') ? ' an opponent controls' : '';
  return `${/^other/.test(words) ? 'an' : /^[aeiou]/i.test(words) ? 'an' : 'a'}${/^other/.test(words) ? words : ` ${words}`}${where}`;
}

// -> null (one prompt does), or a prompt for each: [{ ask, legal, min, max, pairs? }]. src, part, controller as legalTargets has them;
// text: the ability's, when the part has none. optional: it may be put off altogether. pairs: { first: [the seconds that fit it] }
export function targetSlots(game, src, part, controller = src.controller, { text = part.text, optional = false } = {}) {
  if (part.do?.some((e) => e.damageInOrder) && part.atLeast && part.upTo > part.atLeast) { // Drakuseth: 4 damage to the first, 3 to the others
    const [first, next] = part.do.find((e) => e.damageInOrder).damageInOrder, legal = legalTargets(game, src, part, controller);
    return [{ ask: `Deal ${first} damage to any target`, legal, min: 1, max: 1 }, { ask: `Deal ${next} damage to each of up to ${part.upTo - 1} other targets`, legal, min: 0, max: part.upTo - 1 }];
  }
  if (!part.target2 || sameForBoth(part)) return null;
  const [one, two] = [part.target, part.target2].map((target) => legalTargets(game, src, { target }, controller));
  const move = /\bmove\b[^.]*\bcounters?\b[^.]*\bfrom target\b/i.test(text || '');
  const words = askWords(text) || [part.target, part.target2].map((f, i) => `Choose ${slotNoun(f)}${move ? [' to move counters from', ' to put them on'][i] : ''}`);
  const fits = (a, b) => a !== b && (!part.weld || weldOk(game, a, b));
  const firsts = part.upTo2 ? one : one.filter((a) => two.some((b) => fits(a, b)));
  return [
    { ask: words[0], legal: firsts, min: optional ? 0 : 1, max: 1 },
    { ask: words[1], legal: two, min: part.upTo2 ? 0 : 1, max: 1, ...(part.weld && { pairs: Object.fromEntries(firsts.map((a) => [a, two.filter((b) => fits(a, b))])) }) },
  ];
}
// For the entries the table reads: { slots } or nothing
export const withSlots = (...args) => { const slots = targetSlots(...args); return slots ? { slots } : {}; };
