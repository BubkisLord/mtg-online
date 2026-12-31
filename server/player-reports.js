// Players reporting players: data/player-reports.json, read by the host in Settings › Moderation.
//   { schema: 1, seq, reports: [{ id, at, by, player, name, reason, note, code, chat?: [{ name, text }], done? }] }, newest last
import { jsonFile } from './json-file.js';

export const REASONS = { behaviour: 'Abuse in chat', name: 'Offensive name', picture: 'Offensive picture or card', stalling: 'Stalling or leaving', cheating: 'Cheating', other: 'Something else' };
const KEEP = 1000, MAX_NOTE = 600;
export class ReportError extends Error {}

export function makePlayerReports({ file }) {
  const store = jsonFile(file, () => ({ schema: 1, seq: 0, reports: [] }));
  const d = store.data;
  return {
    // game: one both sit at, for its last chat lines
    add({ by, player, name, reason, note, game = null }) {
      if (!Object.hasOwn(REASONS, reason)) throw new ReportError('Pick what it is about');
      const chat = game?.chat.slice(-30).map((c) => ({ name: game.playerById(c.pid)?.name || '?', text: c.text }));
      d.reports.push({ id: ++d.seq, at: new Date().toISOString(), by, player, name, reason, note: String(note ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, MAX_NOTE), code: game?.code || null, ...(chat?.length && { chat }) });
      if (d.reports.length > KEEP) d.reports.splice(0, d.reports.length - KEEP);
      store.save();
    },
    open: () => d.reports.filter((r) => !r.done).reverse(),
    settle(id) { const r = d.reports.find((x) => x.id === Number(id)); if (!r) throw new ReportError('No such report'); r.done = new Date().toISOString(); store.save(); },
    // Their own words go with a deleted account; reports about them stay with the host
    forget(id) { for (const r of d.reports) if (r.by === id) { r.by = null; r.note = ''; } store.save(); },
  };
}
