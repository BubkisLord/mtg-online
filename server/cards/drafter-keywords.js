// Lines whose abilities are read by drafting part of the card again: "Backup N" (everything printed below it is what the other
// creature gains) and "Max speed — …" (the ability after the dash, while your speed is 4). Used by drafter.js.
import { KEYWORDS } from './keywords.js';
import { KEYWORD_LINE, stripReminder } from './drafter.js';

const EXTRA = new Set(['drafted', 'status', 'triggers', 'activated']);
// -> the backup trigger, or null when what's below it can't be lent to another creature (a static, a "when it dies")
export function backupTrigger(card, draft) {
  const all = String(card.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const at = all.findIndex((l) => /^Backup \d+\b/.test(l)), below = all.slice(at + 1);
  if (at < 0 || below.some((l) => /^Backup\b/.test(l))) return null;
  const n = Number(/^Backup (\d+)/.exec(all[at])[1]);
  const words = below.filter((l) => KEYWORD_LINE(l)), other = below.filter((l) => !KEYWORD_LINE(l) && stripReminder(l));
  const keywords = words.flatMap((l) => stripReminder(l).toLowerCase().split(/,\s*/));
  if (keywords.some((k) => !KEYWORDS[k])) return null; // an evasion sentence combat.js reads from the card's own text (Chomping Kavu)
  if (words.some((l) => /[{\d—]/.test(stripReminder(l)))) return null; // a keyword with a cost or a number reads the card's own text
  let triggers = [], activated = [];
  if (other.length) {
    const s = draft({ ...card, text: other.join('\n') });
    if (!s || s.status !== 'full' || Object.keys(s).some((k) => !EXTRA.has(k))) return null;
    triggers = s.triggers || []; activated = s.activated || [];
    if (!triggers.length && !activated.length) return null; // a line the rules read from the card's own text (Chomping Kavu's evasion)
    if (triggers.some((t) => ['dies', 'leaves', 'etb', 'castSelf'].includes(t.on) && !t.who) || activated.some((a) => a.from)) return null;
  }
  return { on: 'etb', target: 'creature', text: `Backup ${n}: put ${n === 1 ? 'a +1/+1 counter' : `${n} +1/+1 counters`} on target creature. If that's another creature, it gains this creature's abilities until end of turn.`, do: [{ backup: { n, ...(keywords.length && { keywords }), ...(triggers.length && { triggers }), ...(activated.length && { activated }) } }] };
}

const MAX = { ability: { maxSpeed: true } };
const both = (cond) => (!cond ? MAX : null);
// "Max speed — Creatures you control have haste." -> that ability with the condition, or null
export function maxSpeedAbility(line, card, draft) {
  const s = draft({ ...card, text: line.replace(/^Max speed — /, '') });
  if (!s) return KEYWORD_LINE(line.replace(/^Max speed — /, '')) && /\bCreature\b|Vehicle/.test(card.type) ? { static: [{ grant: stripReminder(line.replace(/^Max speed — /, '')).toLowerCase().replace(/\.$/, '').split(/,\s*/), filter: 'permanent.self', if: MAX }] } : null;
  if (s.status !== 'full' || Object.keys(s).some((k) => !EXTRA.has(k) && k !== 'static')) return null;
  const out = {};
  for (const k of ['triggers', 'activated', 'static']) {
    if (!s[k]) continue;
    if (s[k].some((x) => !both(x.if))) return null;
    out[k] = s[k].map((x) => ({ ...x, if: MAX, ...(k !== 'static' && { text: `Max speed — ${x.text}` }) }));
  }
  return Object.keys(out).length ? out : null;
}
