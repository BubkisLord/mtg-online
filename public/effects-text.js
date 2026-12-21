// What is changing a permanent, in words: the server's obj.effects (server/game/layers.js explainEffects),
// shown on the card (the table's effects marker) and in its preview's "Effects" list.
// Which way an effect pushes the permanent: up (a pump, a gained ability, a shield), down (a minus, a lost
// ability, a creature someone took) or neither (a set P/T, a type change).
export function effectTone(e) {
  if (e.kind === 'lose' || e.kind === 'control' || e.kind === 'goad') return 'down';
  if (e.kind === 'pump' || e.kind === 'anthem') { const m = /^([+−-]\d+)\/([+−-]\d+)$/.exec(e.text); if (m) { const n = (s) => Number(s.replace('−', '-')); const v = n(m[1]) + n(m[2]); return v > 0 ? 'up' : v < 0 ? 'down' : ''; } }
  if (e.kind === 'keyword') return /^(can't|its activated)/.test(e.text) ? 'down' : 'up';
  if (e.kind === 'shield') return /no combat damage|Exiled instead/.test(e.text) ? 'down' : 'up';
  return '';
}
// One line of plain words: "+3/+3 from Giant Growth, until end of turn".
export function effectLine(e) {
  return `${e.kind === 'keyword' ? e.text[0].toUpperCase() + e.text.slice(1) : e.text}${e.times > 1 ? ` ×${e.times}` : ''}${e.from ? ` from ${e.from}` : ''}${e.until ? `, until ${e.until}` : ''}`;
}
// The effects worth a marker on the card itself (counters already have their badges).
export const boardEffects = (obj) => (obj?.effects || []).filter((e) => e.kind !== 'counter');
// Keywords it has now that its card doesn't print (lower case): gained from a spell, an anthem, an Aura.
export function gainedKeywords(card, obj) {
  if (!obj?.live?.keywords) return [];
  const printed = new Set([...(card?.keywords || [])].map((k) => String(k).toLowerCase()));
  return obj.live.keywords.map((k) => String(k).toLowerCase()).filter((k) => !printed.has(k));
}
