// A list of owned cards as text: a CSV from a collection app (Moxfield, Archidekt, ManaBox, Deckbox, Dragon Shield,
// TCGplayer, Delver Lens…) or a plain list, "4 Lightning Bolt".
//   parseCollection(text)      -> { rows: [{ name, alt, id, qty }], csv, errors }
//   resolveCollection(p, db)   -> { cards: { cardId: qty }, unknown: [names] }
import { parseDeckText } from './text.js';

const MAX_QTY = 9999;
const key = (s) => String(s ?? '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
// Column names, the most trusted first.
const NAME = ['name', 'card name', 'card', 'cardname'];
const ALT = ['simple name'];                       // TCGplayer: the name without "(Borderless)"
const QTY = ['quantity', 'qty', 'count', 'quantityx', 'amount', 'owned', 'total qty'];
const SPLIT_QTY = ['reg qty', 'foil qty', 'regular qty', 'non foil qty', 'foil quantity', 'regular quantity', 'nonfoil quantity']; // apps that count foils apart
const ID = ['scryfall oracle id', 'oracle id'];

// One pass over the text: quoted fields may hold the separator, doubled quotes and line breaks.
function readCsv(text, sep) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !field.trim()) { quoted = true; field = ''; }
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function parseCollection(raw) {
  // some apps put Excel's "sep=," on the first line
  let text = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^\s+/, '');
  const hint = /^"?sep=(.)"?[ \t]*\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  const first = text.split('\n', 1)[0];
  for (const sep of new Set([hint?.[1], ',', ';', '\t'].filter(Boolean))) {
    const head = (readCsv(first, sep)[0] || []).map(key);
    const col = (names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
    const name = col(NAME);
    if (head.length > 1 && name >= 0) return fromCsv(readCsv(text, sep).slice(1), { name, alt: col(ALT), id: col(ID), qty: col(QTY), split: SPLIT_QTY.map((n) => head.indexOf(n)).filter((i) => i >= 0) });
  }
  const p = parseDeckText(text, { maxQty: MAX_QTY });
  return { csv: false, errors: p.errors, rows: [...p.commander, ...p.main, ...p.sideboard] };
}

function fromCsv(lines, col) {
  const rows = [], errors = [];
  const count = (s) => { const m = /^\s*(\d+)/.exec(s ?? ''); return m ? Number(m[1]) : null; }; // "3", "3x", "3.0"
  lines.forEach((r, i) => {
    if (!r.some((x) => x.trim())) return;
    const name = (r[col.name] || '').trim();
    // no count column at all: each row is one card
    const qty = col.qty >= 0 ? count(r[col.qty]) : col.split.length ? col.split.reduce((s, c) => s + (count(r[c]) || 0), 0) : 1;
    if (qty === 0) return; // a wish list row, or one sold
    if (!name || qty === null || qty > MAX_QTY) { errors.push({ line: i + 2, text: r.join(', ').slice(0, 120), reason: name ? 'no count' : 'no card name' }); return; }
    rows.push({ name, qty, alt: (r[col.alt] || '').trim() || null, id: (r[col.id] || '').trim() || null });
  });
  return { csv: true, rows, errors };
}

export function resolveCollection(parsed, db) {
  const cards = {}, unknown = new Set();
  for (const { name, alt, id, qty } of parsed.rows) {
    // shops write the version after the name: "Sol Ring (Borderless) (0410)"
    const c = (id && db.get(id)) || db.named(name) || (alt && db.named(alt)) || db.named(name.replace(/(\s*[([][^()[\]]*[)\]])+\s*$/, ''));
    if (!c) { unknown.add(name); continue; }
    if (c.token) continue; // tokens aren't deck cards
    cards[c.id] = Math.min(MAX_QTY, (cards[c.id] || 0) + qty);
  }
  return { cards, unknown: [...unknown] };
}
