// Deck lists as text, in the standard "4 Lightning Bolt" format that MTGA, Moxfield and most sites export.
// parseDeckText reads names and counts; resolveDeck matches names to cards in the index.

const HEADERS = {
  deck: 'main', main: 'main', mainboard: 'main', 'main deck': 'main', maindeck: 'main',
  sideboard: 'sideboard', side: 'sideboard', companion: 'sideboard',
  commander: 'commander', commanders: 'commander',
  maybeboard: 'skip', considering: 'skip', tokens: 'skip', about: 'about',
};
// "4x Lightning Bolt (M10) 146 *F*" -> qty 4, name, set M10, number 146
// (the "x" is the card X itself when only a set follows: "1 X (UNF)")
const LINE_RE = /^(\d+)(?:\s*[xX](?=\s+[^\s([]))?\s+(.+?)\s*$/;
// A set code is all capitals or all small letters: "Hazmat Suit (Used)" and "Captain (Rank)" are whole names.
const TAIL_RE = /\s+(?:\((?![A-Z][a-z]+\))([A-Za-z0-9]{2,6})\)|\[([A-Za-z0-9]{2,6})\])(?:\s+([A-Za-z0-9★-]+))?(?:\s+\*[A-Z]+\*)*\s*$|\s+\*[A-Z]+\*\s*$/;

export function parseDeckText(text, { maxQty = 250 } = {}) {
  const out = { name: null, main: [], sideboard: [], commander: [], errors: [] };
  let section = 'main', usedHeaders = false, blankAfterCards = false;
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  lines.forEach((raw, i) => {
    let line = raw.trim();
    if (!line) { if (out.main.length && section === 'main') blankAfterCards = true; return; }
    if (line.startsWith('//') || line.startsWith('#')) return;
    const head = line.replace(/:$/, '').toLowerCase();
    if (HEADERS[head]) { section = HEADERS[head]; usedHeaders = true; return; }
    if (section === 'about') { const m = /^name\s+(.+)$/i.exec(line); if (m) out.name = m[1].trim(); return; }
    if (section === 'skip') return;
    let into = section;
    if (/^SB:\s*/i.test(line)) { into = 'sideboard'; line = line.replace(/^SB:\s*/i, ''); }
    // MTGA/Moxfield: with no headers, a blank line separates the main deck from the sideboard
    else if (!usedHeaders && blankAfterCards && section === 'main') into = 'sideboard';
    const m = LINE_RE.exec(line);
    const qty = m ? Number(m[1]) : 1;
    let name = (m ? m[2] : line).replace(TAIL_RE, '').replace(/\s+\*CMDR\*$/i, '').trim();
    const isCmdr = /\*CMDR\*/i.test(line);
    if (!name || qty < 1 || qty > maxQty) { out.errors.push({ line: i + 1, text: raw.trim(), reason: 'not a card line' }); return; }
    name = name.replace(/\s*\/\/?\s*/g, (s) => (s.includes('//') ? ' // ' : s)); // "Fire//Ice" -> "Fire // Ice"
    out[isCmdr ? 'commander' : into].push({ name, qty });
  });
  return out;
}

// Turn names into card references. db: { named(name) -> card|null }.
// Returns { main, sideboard, commander (ref|null), partner (ref|null), unknown: [names] }
export function resolveDeck(parsed, db, { format = null } = {}) {
  const unknown = new Set();
  const resolve = (list) => {
    const merged = new Map();
    for (const { name, qty } of list) {
      const c = db.named(name);
      if (!c) { unknown.add(name); continue; }
      const e = merged.get(c.id) || { card: c.id, qty: 0, name: c.name };
      e.qty += qty;
      merged.set(c.id, e);
    }
    return [...merged.values()];
  };
  let main = resolve(parsed.main), sideboard = resolve(parsed.sideboard), cmd = resolve(parsed.commander);
  // A Commander list exported without headers: 99 cards, a blank line, then the commander.
  const count = (l) => l.reduce((s, e) => s + e.qty, 0);
  const looksCommander = format === 'commander' || (!format && count(main) + count(sideboard) === 100 && sideboard.length <= 2);
  if (!cmd.length && looksCommander && sideboard.length >= 1 && sideboard.length <= 2 && count(sideboard) <= 2) { cmd = sideboard; sideboard = []; }
  return {
    main, sideboard,
    commander: cmd[0]?.card || null, partner: cmd[1]?.card || null,
    commanderNames: cmd.map((e) => e.name),
    unknown: [...unknown],
  };
}

// A saved deck -> text, MTGA style. names: (ref) -> display name
export function exportDeckText(deck, nameOf = (ref) => ref) {
  const lines = [];
  const commanders = [deck.commander, deck.partner].filter(Boolean);
  if (commanders.length) lines.push('Commander', ...commanders.map((c) => `1 ${nameOf(c)}`), '');
  lines.push('Deck', ...deck.main.map((e) => `${e.qty} ${e.name || nameOf(e.card)}`));
  if (deck.sideboard?.length) lines.push('', 'Sideboard', ...deck.sideboard.map((e) => `${e.qty} ${e.name || nameOf(e.card)}`));
  return lines.join('\n') + '\n';
}
