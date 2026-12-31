// The dungeon a player is in, as its card on their battlefield with the room they're in lit up. It isn't a permanent
// (nothing can target it, and it has no uid), so it has its own nodes: ctx.dungeons, pid -> node.
import { renderCard } from '../card-frame.js';
import { roomBox } from '../dungeon-map.js';
import { h, playerColour } from './util.js';

const RATIO = 88 / 63;

// The card to draw: the printed one, or its rooms written out when the card index lacks it.
export function dungeonCard(state, p) {
  const d = p.dungeon, c = d.card && state.cards?.[d.card];
  // the table runs every room (server/game/dungeons.js), whatever the card alone would say
  return { ...(c ? { ...c, status: 'full', scripting: undefined } : { id: `dungeon:${d.name}`, name: d.name, type: 'Dungeon', cost: '', colors: [], text: d.rooms.map((r) => `${r.name} — ${r.text}`).join('\n'), status: 'full' }), dungeonRoom: d.room };
}

const title = (p) => {
  const { name, room, rooms } = p.dungeon, r = rooms[room];
  const next = r?.leads?.length ? `Next: ${r.leads.map((j) => rooms[j]?.name).join(' or ')}.` : 'The last room.';
  return `${p.name} is in ${name}: ${r?.name} — ${r?.text} ${next}`;
};

export function syncDungeons(ctx, layer, hoverPreview) {
  const map = (ctx.dungeons ||= new Map());
  for (const p of ctx.state.players) {
    let n = map.get(p.id);
    const name = p.lost || p.conceded ? null : p.dungeon?.name;
    if (n && n.dataset.name !== name) { n.dispatchEvent(new MouseEvent('mouseleave')); n.remove(); map.delete(p.id); n = null; }
    if (!name) continue;
    if (!n) {
      n = h('div.tb-dungeon', { role: 'button', tabindex: '0' });
      n.dataset.name = name;
      const pid = p.id;
      const card = () => { const q = ctx.state.players.find((x) => x.id === pid); return q?.dungeon ? dungeonCard(ctx.state, q) : null; };
      const open = (e) => { e.preventDefault(); e.stopPropagation(); const c = card(); if (c) ctx.preview?.openPreview?.(c, { anchor: n }); };
      n.addEventListener('click', open);
      n.addEventListener('contextmenu', open);
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
      hoverPreview(n, card);
      map.set(p.id, n);
      const el = renderCard(card(), { size: 'hand', eager: true });
      el.style.setProperty('--w', 'var(--cw)');
      n.append(el);
      layer.append(n);
    }
    n.setAttribute('aria-label', title(p));
    n.style.setProperty('--seat', playerColour(ctx.state, p.id));
    if (n._room !== p.dungeon.room) { // the marker slides to the new room
      n._room = p.dungeon.room;
      const mark = n.querySelector('.cf-room'), box = roomBox(name, n._room);
      if (mark && box) Object.assign(mark.style, box);
      const here = p.dungeon.rooms[n._room]?.name;
      for (const line of n.querySelectorAll('.cf-rules p')) line.classList.toggle('here', line.textContent.startsWith(`${here} —`));
    }
  }
  for (const [pid, n] of map) if (!ctx.state.players.some((p) => p.id === pid)) { n.remove(); map.delete(pid); }
}

// Puts a player's dungeon at the left of their battlefield and returns the space left for their permanents.
// floor: how far down it may reach (your own plate sits over the corner of your battlefield).
export function placeDungeon(ctx, pid, rect, { hidden = false, maxW = 260, floor = Infinity } = {}) {
  const n = ctx.dungeons?.get(pid);
  if (!n) return rect;
  n.classList.toggle('parked', hidden || rect.h < 20);
  if (hidden || rect.h < 20) return rect;
  const room = Math.min(rect.h, floor - rect.y);
  const cw = Math.min(maxW, (room * 0.94) / RATIO, rect.w * 0.2);
  const pad = Math.max(6, rect.w * 0.01);
  n.style.setProperty('--cw', `${cw.toFixed(1)}px`);
  n.style.transform = `translate(${(rect.x + pad).toFixed(1)}px, ${(rect.y + (room - cw * RATIO) / 2).toFixed(1)}px)`;
  const used = cw + pad * 1.5;
  return { ...rect, x: rect.x + used, w: rect.w - used };
}
