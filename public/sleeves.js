// Sleeves: the card backs a deck can use (our own designs, drawn in card-frame.css as .sleeve-<id>).
// Shared by the server (to check a deck's choice) and the client (pickers, the table).
export const SLEEVES = [
  { id: 'oxblood', name: 'Oxblood', note: 'The house back: brass on deep red' },
  { id: 'azure', name: 'Azure Tide', note: 'Silver on deep sea blue' },
  { id: 'verdant', name: 'Verdant', note: 'Gold on forest green' },
  { id: 'obsidian', name: 'Obsidian', note: 'Violet sheen on black glass' },
  { id: 'ivory', name: 'Ivory', note: 'Gilt on pale parchment' },
  { id: 'ember', name: 'Ember', note: 'Molten orange on charcoal' },
  { id: 'aether', name: 'Aether', note: 'Teal and copper filigree' },
  { id: 'royal', name: 'Royal', note: 'Gold on imperial purple' },
  { id: 'storm', name: 'Stormcloud', note: 'Electric blue on slate' },
  { id: 'rose', name: 'Rosewood', note: 'Blush pink on dark wood' },
];
export const SLEEVE_IDS = new Set(SLEEVES.map((s) => s.id));
export const DEFAULT_SLEEVE = 'oxblood';
export const sleeveOk = (id) => SLEEVE_IDS.has(id);
