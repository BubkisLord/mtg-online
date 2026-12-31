// What goes when a player deletes their account: their record, collection, pictures, decks and custom sets.
// A set someone else's deck still uses stays, out of sight. Finished games stay in the other players' records.
import fs from 'node:fs';
import path from 'node:path';
import { listDeckObjects, deleteDeck } from './decks-store.js';
import { forgetApproval } from './approvals.js';
import { deleteSet, disownSet } from './sets-store.js';
import { dropMatPictures } from './playmat-pictures.js';
import { dropBackPictures } from './back-pictures.js';

export function deleteBelongings(id, { dataDir, sets }) {
  for (const d of listDeckObjects()) if (d.owner === id) { deleteDeck(d.id); forgetApproval(d.id); }
  const used = new Set(listDeckObjects().flatMap((d) => [d.commander, d.partner, ...d.main.map((e) => e.card), ...d.sideboard.map((e) => e.card)]).filter((r) => r?.includes('/')).map((r) => r.split('/')[0]));
  for (const s of sets) if (s.owner === id) { if (used.has(s.id)) disownSet(s.id, { dataDir }); else deleteSet(s.id, { dataDir }); }
  for (const kind of ['profiles', 'collections']) for (const end of ['', '.bad']) fs.rmSync(path.join(dataDir, kind, `${id}.json${end}`), { force: true });
  dropMatPictures(id, { dataDir });
  dropBackPictures(id, { dataDir });
}
