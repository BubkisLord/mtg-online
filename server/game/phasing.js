// Phasing (rule 702.26): a phased-out permanent is treated as though it doesn't exist until it phases in
// during its controller's next untap step. It leaves game.zones.battlefield for game.zones.phased with the
// same uid, counters and attachments (nothing leaves or enters the battlefield, so no triggers), and what
// is attached to it phases out with it ("indirectly"). Kaito Shizuki; Teferi, Master of Time.
import { zoneList } from './zones.js';
import { blocksOf, stopBlocking } from './util.js';

export function phaseOut(game, o) {
  if (!o || o.zone !== 'battlefield') return [];
  const out = [];
  const go = (x, pid) => {
    const bf = game.zones.battlefield, i = bf.indexOf(x.uid);
    if (i < 0) return;
    bf.splice(i, 1);
    zoneList(game, 'phased').push(x.uid);
    x.zone = 'phased'; x.phasedFor = pid;
    x.attacking = null; x.attackPerm = null; x.blocking = null; x.blocked = false;
    out.push(x);
    for (const u of [...bf]) { const y = game.objects.get(u); if (y?.attachedTo === x.uid) go(y, pid); }
  };
  go(o, o.controller);
  if (game.combat) for (const x of game.objects.values()) for (const p of out) if (blocksOf(x).includes(p.uid)) stopBlocking(x, p.uid);
  return out;
}

// The untap step: everything phased out for this player phases back in first (rule 502.1).
export function phaseIn(game, pid) {
  const list = game.zones.phased;
  if (!list?.length) return [];
  const back = [];
  for (const u of [...list]) {
    const o = game.objects.get(u);
    if (o && o.phasedFor !== pid) continue;
    if (o?.phaseHold && !(o.phaseHold.seen && (game.turn?.number ?? 0) > o.phaseHold.seen)) continue; // held until the end of that player's next turn
    if (o) delete o.phaseHold;
    list.splice(list.indexOf(u), 1);
    if (!o) continue;
    o.zone = 'battlefield'; delete o.phasedFor;
    game.zones.battlefield.push(u);
    back.push(o);
  }
  if (back.length) game.emit('phase', { pid, text: `${back.map((o) => game.cardName(o)).join(', ')} phased in.` }, { by: null, manual: false });
  return back;
}
