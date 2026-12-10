// Library shortcuts read from a card's oracle text: "Scry 2", "Draw a card", "Target player mills two
// cards", "then shuffle"… Pure (no DOM), so node tests can import it. actions.js turns the results into
// one-click tools ("Scry 2 (from Opt)").
//
// parseCardText(textOrTexts) -> [{ kind, n?, who?, label }]
//   kind: 'scry' | 'surveil' | 'look' | 'draw' | 'mill' | 'shuffle' | 'search'
//   who (draw / mill): 'you' | 'player' (target player: anyone) | 'opponent' (target opponent) | 'opponents' (each opponent)

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const num = (s) => (/^\d+$/.test(s) ? Number(s) : WORDS[String(s).toLowerCase()] || 0);

// The subject of "mills" / "draws": who does it.
function whoOf(subject) {
  const s = (subject || '').toLowerCase().trim();
  if (!s || s === 'you') return 'you';
  if (/each opponent/.test(s)) return 'opponents';
  if (/target opponent|an opponent/.test(s)) return 'opponent';
  if (/each player/.test(s)) return 'all';
  return 'player'; // target player, that player, …
}
const SUBJECT = '(?:(target player|target opponent|each opponent|each player|that player|an opponent|you)\\s+)?';

export function parseCardText(texts) {
  const list = (Array.isArray(texts) ? texts : [texts]).filter((t) => typeof t === 'string' && t);
  const out = [];
  const seen = new Set();
  const add = (r) => {
    const k = `${r.kind}|${r.n || ''}|${r.who || ''}`;
    if (seen.has(k) || (r.n != null && !(r.n >= 1 && r.n <= 99))) return;
    seen.add(k);
    out.push({ ...r, label: labelFor(r) });
  };
  for (const raw of list) {
    const text = raw.replace(/\([^)]*\)/g, ' '); // reminder text repeats the keyword ("To scry 2, look at…")
    const found = []; // [index in the text, result]: offered in the order the card says them
    for (const m of text.matchAll(/\b(scry|surveil) (\d+)\b/gi)) found.push([m.index, { kind: m[1].toLowerCase(), n: Number(m[2]) }]);
    for (const m of text.matchAll(new RegExp(`\\blook at the top ${NUM}? ?cards? of your library`, 'gi'))) found.push([m.index, { kind: 'look', n: m[1] ? num(m[1]) : 1 }]);
    for (const m of text.matchAll(new RegExp(`${SUBJECT}(would )?draws? ${NUM} (?:additional )?cards?\\b`, 'gi'))) {
      if (!m[2]) found.push([m.index, { kind: 'draw', n: num(m[3]), who: whoOf(m[1]) }]); // "would draw" describes a replacement
    }
    for (const m of text.matchAll(new RegExp(`${SUBJECT}mills? ${NUM} cards?\\b`, 'gi'))) found.push([m.index, { kind: 'mill', n: num(m[2]), who: whoOf(m[1]) }]);
    const search = text.search(/\bsearch(es)? your library\b/i);
    if (search >= 0) found.push([search, { kind: 'search' }]);
    const shuffle = text.search(/\bshuffles?\b/i);
    if (shuffle >= 0) found.push([shuffle, { kind: 'shuffle' }]);
    for (const [, r] of found.sort((x, y) => x[0] - y[0])) add(r);
  }
  return out;
}

export function labelFor({ kind, n, who }) {
  switch (kind) {
    case 'scry': return `Scry ${n}`;
    case 'surveil': return `Surveil ${n}`;
    case 'look': return `Look at top ${n}`;
    case 'search': return 'Search library';
    case 'shuffle': return 'Shuffle';
    case 'draw':
    case 'mill': {
      const verb = kind === 'draw' ? 'Draw' : 'Mill';
      if (who === 'you') return `${verb} ${n}`;
      const subject = { player: 'Target player', opponent: 'Target opponent', opponents: 'Each opponent', all: 'Each player' }[who];
      return `${subject} ${kind === 'draw' ? 'draws' : 'mills'} ${n}`;
    }
    default: return kind;
  }
}
