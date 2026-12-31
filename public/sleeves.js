// Card backs ("sleeves"): what a deck's cards look like from behind. Shared by the server (to check a choice) and the client
// (the picker, the table). A back is either one of the ready-made ones, by its id, or the player's own, as one short string:
//   back~<design>~<ground>~<second>~<trim>~<finish>~<plate>~<logo>~<ink>~<size>~<height>~<picture>
//   design   DESIGNS below; 'picture' lays a picture under the frame    ground, second, trim   colours, six hex digits
//   finish   FINISHES; plate: PLATES, what the logo sits on             ink    'trim', 'own' (the file's colours) or six hex digits
//   logo     '' none | i:<emblem> | m:<mana symbol> | s:<set code> | u:<account>-<hash> (uploaded, server/back-pictures.js)
//   size, height   0 to 100 (the logo's; 50, 50 is the normal size in the middle)
//   picture  '' | art:<oracleId>/<printId>[@y] | up:<account>-<hash>[@y]    y: how far down the picture it is cut
// card-back.js draws it.
export const DESIGNS = [
  { id: 'tome', name: 'Spellbook', note: 'Worn leather around a tall oval', c: ['5c1a1c', '1c4a45', 'd6a954'] },
  { id: 'window', name: 'Rose window', note: 'Leaded stained glass', c: ['8c1f2f', '1f4f8c', 'e0b64c'] },
  { id: 'waves', name: 'Great wave', note: 'Rolling waves and a low sun', c: ['174a6b', 'ead9b0', 'c9402e'] },
  { id: 'deco', name: 'Gala', note: 'Art deco fans and stepped lines', c: ['10201f', '1f5a50', 'e2be6a'] },
  { id: 'scales', name: 'Dragon hide', note: 'Overlapping scales, lit from the middle', c: ['7a1710', 'e0621c', 'e8bd62'] },
  { id: 'runes', name: 'Runestone', note: 'Glowing runes cut in rock', c: ['4a5158', '59d2e8', 'b9c4c9'] },
  { id: 'scroll', name: 'Filigree', note: 'Curling metalwork on enamel', c: ['12454a', '0c2529', 'd98f52'] },
  { id: 'hedron', name: 'Hedron', note: 'Cut stone facets', c: ['2f6d74', 'c96f3a', 'e9dcc0'] },
  { id: 'briar', name: 'Briar', note: 'Thorned vines closing in', c: ['16241a', '4f7a37', 'c23a55'] },
  { id: 'split', name: 'Two guilds', note: 'Two colours, one seam', c: ['1f3f86', '9c1f22', 'e6c77a'] },
  { id: 'nebula', name: 'Blind Eternities', note: 'Clouds of colour between worlds', c: ['5b2a9c', '1c9aa8', 'd9d2f0'] },
  // quiet: the minimal ones, grouped on their own in the editor
  { id: 'plain', quiet: true, name: 'Plain', note: 'One colour and a fine line', c: ['1c1c20', '2c2c33', 'c8c8cf'] },
  { id: 'linen', quiet: true, name: 'Linen', note: 'Woven cloth with a stitched edge', c: ['d8cfbd', 'b9ac94', '6b5a45'] },
  { id: 'halo', quiet: true, name: 'Halo', note: 'A single thin ring', c: ['14213a', '1e3157', 'd9c48f'] },
  { id: 'brackets', quiet: true, name: 'Brackets', note: 'Four corners, nothing else', c: ['23312a', '2b3d34', 'c9b27c'] },
  { id: 'contour', quiet: true, name: 'Contour', note: 'Faint map lines, tone on tone', c: ['2b2a33', '4b4a5a', '9a98ad'] },
  { id: 'pinstripe', quiet: true, name: 'Pinstripe', note: 'Fine stripes, like a suit', c: ['3a1420', '6a2c3c', 'd8b7a0'] },
  { id: 'dusk', quiet: true, name: 'Dusk', note: 'Two colours fading past one line', c: ['2a2350', 'c9705a', 'f3dcc0'] },
  { id: 'picture', name: 'Picture', note: 'Any card’s art, or your own', c: ['14110f', '14110f', 'd6b26a'] },
];
export const FINISHES = [{ id: 'matte', name: 'Matte' }, { id: 'foil', name: 'Rainbow foil' }, { id: 'shine', name: 'Passing shine' }, { id: 'stars', name: 'Twinkling stars' }, { id: 'embers', name: 'Rising embers' }];
export const PLATES = [{ id: 'none', name: 'Nothing' }, { id: 'disc', name: 'Medallion' }, { id: 'shield', name: 'Shield' }, { id: 'gem', name: 'Lozenge' }];
// Ground, second colour and trim that go together
export const PALETTES = [
  ['Plains', 'e9dfbf', 'b98a3c', '7a5320'], ['Island', '14436e', '3f8fbf', 'd3dde6'], ['Swamp', '1d1a22', '56406b', 'b59ad0'], ['Mountain', '7c1a14', 'd9581f', 'f0c06a'], ['Forest', '1d4a26', '6f8f35', 'd9bd6b'],
  ['Creed', 'e4e0d8', 'a3141c', '8d1218'], ['Dimir', '10243f', '1a1a24', '8fb2cc'], ['Rakdos', '1a1010', '96161a', 'd8a05a'], ['Selesnya', '2f5a34', 'e6dfc2', 'e2c878'], ['Izzet', '1d3f8a', 'b3241f', 'd9dfe6'], ['Orzhov', '15130f', 'e8e2d0', 'c9a24f'],
  ['Phyrexia', '20261f', '8fae5a', 'd4dccb'], ['Rose gold', '3d1f26', '9c4d5e', 'efb8a6'], ['Ice', 'b9d8e6', '3a7fa6', 'f4fbff'], ['Ink', '101216', '2b3038', 'e6e6ea'],
];
// The built-in logos: the set icons (set-icons.js) and a few more, in a 32x32 box
export const MORE_EMBLEMS = {
  hourglass: '<path d="M6 2h20v4h-2c0 5-3 7.500-5.500 10 2.500 2.500 5.500 5 5.500 10h2v4H6v-4h2c0-5 3-7.500 5.500-10C11 13.500 8 11 8 6H6z"/>',
  key: '<path fill-rule="evenodd" d="M10 1a8 8 0 0 1 2.500 15.600V20h4v3.500h-4V26h5v4h-10V16.600A8 8 0 0 1 10 1zm0 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z" transform="translate(5 0)"/>',
  paw: '<ellipse cx="6" cy="14" rx="3.400" ry="4.600"/><ellipse cx="12" cy="7.500" rx="3.500" ry="5"/><ellipse cx="20" cy="7.500" rx="3.500" ry="5"/><ellipse cx="26" cy="14" rx="3.400" ry="4.600"/><path d="M16 14.500c4.500 0 9 5.500 9 10 0 5-5 4.500-9 3.500-4 1-9 1.500-9-3.500 0-4.500 4.500-10 9-10z"/>',
  sun: '<circle cx="16" cy="16" r="6.500"/><path d="M16 0l2.600 7h-5.200zM16 32l2.600-7h-5.200zM0 16l7-2.600v5.200zM32 16l-7-2.600v5.200zM4.700 4.700l6.800 3.100-3.700 3.700zM27.300 27.300l-6.800-3.100 3.700-3.700zM27.300 4.700l-6.800 3.100 3.700 3.700zM4.700 27.300l6.800-3.100-3.700-3.700z"/>',
  tree: '<path d="M16 1c4 0 6.500 2.500 7 5.500 3.500.5 6 3 6 6.500 0 4-3 6.500-7 6.500-1.500 0-3-.5-4-1.300V25c0 2 2 3.500 5 5H9c3-1.500 5-3 5-5v-6.800c-1 .8-2.500 1.300-4 1.300-4 0-7-2.500-7-6.500 0-3.500 2.500-6 6-6.500C9.500 3.500 12 1 16 1z"/>',
  wings: '<path d="M16 9l2 4c4-1 8-5 13-11 0 7-1 11-4 13l2 .500c-1 3-3 5-6 5.500l1 1c-2 2-4 2.500-6 2l-2 6-2-6c-2 .500-4 0-6-2l1-1c-3-.500-5-2.500-6-5.500l2-.500C2 13 1 9 1 2c5 6 9 10 13 11z"/>',
};
export const MANA = ['W', 'U', 'B', 'R', 'G', 'C', 'S', 'E'];

const HEX = /^[0-9a-f]{6}$/;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const OWN = '[a-z0-9-]{1,24}-[0-9a-f]{12}';
const LOGO = new RegExp(`^(?:|i:[a-z]{2,12}|m:[A-Z]{1,2}|s:[a-z0-9]{2,6}|u:${OWN})$`);
const PICTURE = new RegExp(`^(?:|art:${UUID}/${UUID}(?:@(?:\\d{1,2}|100))?|up:${OWN}(?:@(?:\\d{1,2}|100))?)$`);
const has = (list, id) => list.some((x) => x.id === id);
const pct = (v) => /^(?:\d{1,2}|100)$/.test(v);

const FIELDS = ['design', 'a', 'b', 'm', 'finish', 'plate', 'logo', 'ink', 'size', 'y', 'pic'];
export const makeBack = (s) => `back~${FIELDS.map((k) => s[k]).join('~')}`;
// -> { design, a, b, m, finish, plate, logo, ink, size, y, pic }, or null when it isn't a back of a player's own
export function parseBack(id) {
  if (typeof id !== 'string' || id.length > 260 || !id.startsWith('back~')) return null;
  const v = id.slice(5).split('~');
  if (v.length !== FIELDS.length) return null;
  const s = Object.fromEntries(FIELDS.map((k, i) => [k, v[i]]));
  if (!has(DESIGNS, s.design) || ![s.a, s.b, s.m].every((c) => HEX.test(c)) || !has(FINISHES, s.finish) || !has(PLATES, s.plate) || !LOGO.test(s.logo)
    || !(s.ink === 'trim' || s.ink === 'own' || HEX.test(s.ink)) || !pct(s.size) || !pct(s.y) || !PICTURE.test(s.pic)) return null;
  return { ...s, size: Number(s.size), y: Number(s.y) };
}

const ready = (id, name, note, design, colours, extra = {}) => {
  const [a, b, m] = colours || DESIGNS.find((d) => d.id === design).c;
  return { id, name, note, back: { design, a, b, m, finish: 'matte', plate: 'none', logo: '', ink: 'trim', size: 50, y: 50, pic: '', ...extra } };
};
// The ready-made ones. Decks name them by id, so an id is never dropped.
export const SLEEVES = [
  ready('oxblood', 'Spellbook', 'Worn leather around a tall oval', 'tome', null, { logo: 'i:star', size: 38 }),
  ready('azure', 'Great wave', 'Rolling waves and a low sun', 'waves'),
  ready('verdant', 'Briar', 'Thorned vines closing in', 'briar', null, { logo: 'i:leaf', plate: 'gem', ink: '8fb35a', size: 34 }),
  ready('obsidian', 'Two guilds', 'Midnight and blood, one seam', 'split', ['16181f', '7d1420', 'd8d2c4']),
  ready('ivory', 'Cathedral', 'Rose window in white and gold', 'window', ['e6d6a6', 'b06a2a', 'f0d27a']),
  ready('ember', 'Dragon hide', 'Scales with a fire behind them', 'scales', null, { logo: 'i:flame', plate: 'disc', size: 38 }),
  ready('aether', 'Filigree', 'Copper scrollwork on teal enamel', 'scroll', null, { logo: 'i:gear', plate: 'disc', size: 36 }),
  ready('royal', 'Gala', 'Gold deco fans on violet', 'deco', ['1f0f33', '5a2380', 'e8c56c']),
  ready('storm', 'Runestone', 'Glowing runes cut in rock', 'runes', null, { logo: 'i:bolt', ink: '8be8f7', size: 40 }),
  ready('rose', 'Rose window', 'Leaded glass in red and blue', 'window'),
  ready('prism', 'Hedron foil', 'Cut facets that catch the light', 'hedron', ['4a5a86', 'b06aa0', 'f0f2fa'], { finish: 'foil' }),
  ready('midnight', 'Halo', 'A single gold ring on navy', 'halo', null, { logo: 'i:moon', size: 26 }),
  ready('linen', 'Linen', 'Woven cloth with a stitched edge', 'linen'),
  ready('sage', 'Brackets', 'Four brass corners on dark green', 'brackets'),
  ready('contour', 'Contour', 'Faint map lines, tone on tone', 'contour'),
  ready('claret', 'Pinstripe', 'Fine stripes on claret', 'pinstripe'),
  ready('dusk', 'Dusk', 'Violet fading into the last light', 'dusk'),
  ready('gilded', 'Gilded deco', 'Beaten gold with a passing shine', 'deco', ['5c3c10', 'c08a2c', 'ffe9a8'], { finish: 'shine', logo: 'i:crown', plate: 'disc', size: 36 }),
  ready('starfall', 'Blind Eternities', 'Clouds of colour between worlds', 'nebula', null, { finish: 'stars' }),
  ready('molten', 'Molten hedron', 'Embers rising past black rock', 'hedron', ['1c1412', '9c2f10', 'ff9a4a'], { finish: 'embers' }),
];
export const SLEEVE_IDS = new Set(SLEEVES.map((s) => s.id));
export const DEFAULT_SLEEVE = 'oxblood';
export const sleeveOk = (id) => SLEEVE_IDS.has(id) || !!parseBack(id);
// The back a stored choice stands for; anything unknown is the house back.
export const backOf = (id) => parseBack(id) || (SLEEVES.find((s) => s.id === id) || SLEEVES[0]).back;
export const sleeveName = (id) => SLEEVES.find((s) => s.id === id)?.name || (parseBack(id) ? 'Your own' : SLEEVES[0].name);
// The names of the uploads a back shows (its logo, its picture)
export const uploadsIn = (id) => { const s = parseBack(id); return s ? [/^u:(.+)$/.exec(s.logo)?.[1], /^up:([^@]+)/.exec(s.pic)?.[1]].filter(Boolean) : []; };
// At a table with strangers uploads aren't shown: the back without its logo, and the plain design for its picture.
export function withoutUploads(id) {
  const s = parseBack(id);
  if (!s || !uploadsIn(id).length) return id;
  return makeBack({ ...s, logo: s.logo.startsWith('u:') ? '' : s.logo, ...(s.pic.startsWith('up:') && { design: s.design === 'picture' ? 'plain' : s.design, pic: '' }) });
}
