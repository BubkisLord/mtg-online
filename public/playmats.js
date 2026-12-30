// Playmats: what a player's half of the table is laid with (our own designs, drawn in table.css as .mat-<id>, or a picture).
// Each player picks one for all their decks. Shared by the server (to check the choice) and the client (the picker, the table).
export const PLAYMATS = [
  { id: 'none', name: 'Bare table', note: 'Just the felt' },
  { id: 'leather', name: 'Tooled leather', note: 'Brass stitching on saddle brown' },
  { id: 'tide', name: 'Tide chart', note: 'Depth lines on deep blue' },
  { id: 'grove', name: 'Grove', note: 'Growth rings on moss green' },
  { id: 'forge', name: 'Forge', note: 'Embers over black iron' },
  { id: 'chapel', name: 'Chapel', note: 'Sunburst on pale gold' },
  { id: 'crypt', name: 'Crypt', note: 'Violet haze on slate' },
  { id: 'aurora', name: 'Aurora', note: 'Teal and rose ribbons' },
  { id: 'starmap', name: 'Star map', note: 'Constellations on midnight' },
];
const IDS = new Set(PLAYMATS.map((m) => m.id));
// Or a picture: a card's art (art:<oracleId>/<printId>, any printing in the card's own list, prints.js) or one the player put up
// themselves (pic:<account>-<hash>, server/playmat-pictures.js). @0 to @100: how far down the picture the mat is cut (50: the middle).
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PICTURE = new RegExp(`^(?:art:(${UUID}/${UUID})|pic:([a-z0-9-]{1,24}-[0-9a-f]{12}))(?:@(\\d{1,2}|100))?$`);
// big: the same art redrawn for a whole mat (server/sharp-art.js), which can take a few seconds the first time.
// -> { url, big, y, art: 'oracleId/printId' or null, own: name or null }, or null for one of our designs. The urls are safe inside url("…").
export function matPicture(id) {
  const m = PICTURE.exec(id || '');
  return m && { url: m[1] ? `/art/p/${m[1]}.jpg` : `/mats/${m[2]}.webp`, big: m[1] ? `/art/m/${m[1]}.webp` : null, y: m[3] === undefined ? 50 : Number(m[3]), art: m[1] || null, own: m[2] || null };
}
export const matAt = (id, y) => `${String(id).replace(/@\d+$/, '')}@${Math.max(0, Math.min(100, Math.round(y)))}`;
// The class and style of an <i> that shows a mat. big: at full size; the small picture lies under it until it has loaded.
export function matLook(id, { big = false } = {}) {
  const p = matPicture(id);
  return p ? { cls: 'pm mat-picture', style: `--pm-pic: url("${p.url}"); ${big && p.big ? `--pm-big: url("${p.big}"); ` : ''}--pm-y: ${p.y}%` } : { cls: `pm mat-${IDS.has(id) ? id : 'none'}`, style: '' };
}
export const playmatOk = (id) => (IDS.has(id) && id !== 'none') || !!matPicture(id); // none is stored as no choice
