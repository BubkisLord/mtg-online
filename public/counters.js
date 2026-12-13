// Counters that change power and toughness. Real cards use +1/+1 and -1/-1 most, but also +1/+0,
// +0/+1, +1/+2, +2/+2, -0/-1, -1/-0, -2/-1 and the like (rule 122.1a). Shared by the server
// (layers.js, the sandbox's counter action, the bot) and the client (the P/T plate and badges).

const PT_KIND = /^([+-]?)(\d{1,3})\/([+-]?)(\d{1,3})$/;
const DASHES = /[‐-―−]/g; // hyphen, en/em dash, minus sign -> '-'

// '+2/+1' -> [2, 1], '-0/-1' -> [0, -1]; anything else (charge, loyalty, '2/1x') -> null.
export function ptCounter(kind) {
  const m = PT_KIND.exec(String(kind ?? '').replace(DASHES, '-').replace(/\s+/g, ''));
  if (!m) return null;
  return [(m[1] === '-' ? -1 : 1) * Number(m[2]) || 0, (m[3] === '-' ? -1 : 1) * Number(m[4]) || 0];
}

// One spelling per kind, so '+2/+1', '+2/+1 counter', '2/1' and '＋2／＋1'-ish typing all stack
// together: a P/T kind keeps the signs it was given (so -0/-1 stays -0/-1), a missing sign is '+';
// other kinds are lower case with "counter(s)" taken off the end.
export function normCounterKind(kind) {
  const k = String(kind ?? '').replace(DASHES, '-').replace(/\s+/g, ' ').trim().replace(/\s*\bcounters?$/i, '').trim();
  const m = PT_KIND.exec(k.replace(/\s+/g, ''));
  if (m) return `${m[1] || '+'}${Number(m[2])}/${m[3] || '+'}${Number(m[4])}`;
  return k.toLowerCase();
}

// What all of an object's P/T counters add up to: [dPower, dToughness].
export function counterPT(counters) {
  let dp = 0, dt = 0;
  for (const [kind, n] of Object.entries(counters || {})) {
    const pt = n ? ptCounter(kind) : null;
    if (pt) { dp += pt[0] * n; dt += pt[1] * n; }
  }
  return [dp, dt];
}
