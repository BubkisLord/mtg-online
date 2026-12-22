// Playmats: what a player's half of the table is laid with (our own designs, drawn in table.css as .mat-<id>).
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
export const playmatOk = (id) => IDS.has(id) && id !== 'none'; // none is stored as no choice
