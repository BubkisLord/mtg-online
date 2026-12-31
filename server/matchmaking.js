// The queue behind "Find a game". Pure: index.js adds players, asks for groups that can start, and seats them.
//   entry: { account, name, mode, deck, ws, at }
import { MODES } from './game/engine.js';

export const PATIENCE_MS = 45000; // after this long, a table bigger than two starts with fewer players
const IDEAL = 4;

// How many a game wants, and the fewest it settles for.
export const sizesOf = (mode) => { const m = MODES[mode]; return { ideal: Math.min(m.maxPlayers, m.maxPlayers === 2 ? 2 : IDEAL), least: m.minPlayers }; };

export function makeQueue({ blocked = () => false, patience = PATIENCE_MS } = {}) {
  const waiting = new Map(); // account -> entry, in the order they came
  return {
    add(entry) { waiting.delete(entry.account); waiting.set(entry.account, entry); },
    remove: (account) => waiting.delete(account),
    get: (account) => waiting.get(account) || null,
    count: (mode) => [...waiting.values()].filter((e) => e.mode === mode).length,
    all: () => [...waiting.values()],
    // The groups that can start now, longest wait first; they leave the queue. Nobody meets someone they blocked.
    take(now = Date.now()) {
      const groups = [];
      const line = [...waiting.values()].sort((a, b) => a.at - b.at);
      for (const first of line) {
        if (!waiting.has(first.account)) continue;
        const { ideal, least } = sizesOf(first.mode), group = [first];
        for (const e of line) {
          if (group.length >= ideal) break;
          if (waiting.has(e.account) && e.mode === first.mode && !group.includes(e) && !group.some((g) => blocked(g.account, e.account))) group.push(e);
        }
        if (group.length < ideal && !(group.length >= least && now - first.at >= patience)) continue;
        for (const e of group) waiting.delete(e.account);
        groups.push(group);
      }
      return groups;
    },
  };
}
