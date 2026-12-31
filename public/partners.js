// Who can command a deck, and which two cards can do it together (rule 702.124). Pure: the deck checker
// (server/decks/format.js) and the deckbuilder both use it, on card data { name, type, text, pt }.
import { normName } from './names.js';

// a legendary creature, a legendary Vehicle or Spacecraft with P/T (rule 903.3, 2025), or "can be your commander"
export function canCommand(c) {
  const t = c?.type || '';
  if (/can be your commander/i.test(c?.text || '')) return true;
  if (!/\bLegendary\b/.test(t)) return false;
  return /\bCreature\b/.test(t) || (/\b(Vehicle|Spacecraft)\b/.test(t) && !!c.pt);
}

const front = (s) => String(s || '').split(' // ')[0].trim();
const isBackground = (c) => /\bBackground\b/.test(c?.type || '');
// "Doctor's companion": the other must be a legendary Time Lord Doctor creature with no other creature types
const isDoctor = (c) => /\bLegendary\b.*\bCreature\b/.test(c?.type || '') && /—\s*Time Lord Doctor\s*$/.test(front(c?.type));

// What the card's own text lets it pair with: { kind, name? }[]
export function pairing(c) {
  const out = [];
  for (const raw of String(c?.text || '').split('\n')) {
    for (const part of raw.replace(/\([^)]*\)/g, '').split(/,(?! )|;/)) {
      const line = part.trim().replace(/[’]/g, "'");
      let m;
      if ((m = line.match(/^Partner with (.+?)\.?$/i))) out.push({ kind: 'with', name: m[1] });
      else if ((m = line.match(/^Partner\s*[—–-]\s*(.+?)\.?$/i))) out.push({ kind: `partner:${m[1].toLowerCase()}` }); // Friends forever, Character select, Survivors…
      else if (/^Partner\.?$/i.test(line)) out.push({ kind: 'partner' });
      else if (/^Friends forever\.?$/i.test(line)) out.push({ kind: 'partner:friends forever' });
      else if (/^Choose a Background\.?$/i.test(line)) out.push({ kind: 'background' });
      else if (/^Doctor's companion\.?$/i.test(line)) out.push({ kind: 'doctor' });
    }
  }
  return out;
}

// May these two command a deck together? (either order)
export function canPair(a, b) {
  if (!a || !b || a.name === b.name) return false;
  const pa = pairing(a), pb = pairing(b);
  const has = (list, kind) => list.some((x) => x.kind === kind);
  const names = (list, c) => list.some((x) => x.kind === 'with' && [c.name, front(c.name)].some((n) => normName(n) === normName(x.name)));
  if (names(pa, b) && names(pb, a)) return true;
  if (pa.some((x) => x.kind.startsWith('partner') && has(pb, x.kind))) return true;
  if ((has(pa, 'background') && isBackground(b)) || (has(pb, 'background') && isBackground(a))) return true;
  return (has(pa, 'doctor') && isDoctor(b)) || (has(pb, 'doctor') && isDoctor(a));
}

// Could it have a second commander at all? (the deckbuilder's hint)
export const wantsPartner = (c) => pairing(c).length > 0 || isDoctor(c);
