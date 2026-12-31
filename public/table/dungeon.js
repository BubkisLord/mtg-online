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

// Venturing on where a room leads to two: the rooms are clicked on the card itself. The open choice, when it is that.
const ROOM = /^room:(\d+)$/;
export function roomChoice(ctx) {
  const c = ctx.state.phase === 'playing' ? ctx.state.choice : null, n = ctx.dungeons?.get(ctx.me);
  return c?.mine && n && !n.classList.contains('parked') && c.options.length && c.options.every((o) => ROOM.test(o.value) && roomBox(n.dataset.name, Number(o.value.slice(5)))) ? c : null;
}
function markRooms(ctx) {
  const n = ctx.dungeons.get(ctx.me);
  if (!n) return;
  const c = roomChoice(ctx), id = c?.id ?? null;
  if (n._choice === id) return;
  n._choice = id;
  for (const b of n.querySelectorAll('.tb-room')) b.remove();
  n.classList.toggle('choosing', !!c);
  if (!c) return;
  n.dispatchEvent(new MouseEvent('mouseleave')); n.dispatchEvent(new PointerEvent('pointerleave')); // the preview would cover them
  for (const o of c.options) {
    const i = Number(o.value.slice(5));
    const b = h('button.tb-room', { type: 'button', title: o.label, 'aria-label': `Go to ${o.label}` }, h('span', { text: ctx.state.players.find((p) => p.id === ctx.me).dungeon.rooms[i]?.name || o.label }));
    Object.assign(b.style, roomBox(n.dataset.name, i));
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (ctx.state.choice?.id === id) ctx.send({ type: 'choose', id, values: [o.value] }); });
    b.addEventListener('keydown', (e) => e.stopPropagation()); // Enter picks the room, it doesn't open the card
    n.append(b);
  }
}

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
      const card = () => { const q = ctx.state.players.find((x) => x.id === pid); return q?.dungeon && !n._choice ? dungeonCard(ctx.state, q) : null; };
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
  markRooms(ctx);
}

// Puts a player's dungeon at the left of their battlefield and returns the space left for their permanents.
// floor: how far down it may reach (your own plate sits over the corner of your battlefield).
// clear: where what sticks out of the phase ladder ends.
export function placeDungeon(ctx, pid, rect, { hidden = false, maxW = 260, floor = Infinity, clear = 0 } = {}) {
  const n = ctx.dungeons?.get(pid);
  if (!n) return rect;
  n.classList.toggle('parked', hidden || rect.h < 20);
  if (hidden || rect.h < 20) return rect;
  const room = Math.min(rect.h, floor - rect.y);
  const cw = Math.min(maxW, (room * 0.94) / RATIO, rect.w * 0.2);
  const pad = Math.max(6, rect.w * 0.01, clear - rect.x);
  // while its player picks a room on it, it is at least big enough to read and tap (over whatever is beside it)
  const w = n._choice ? Math.max(cw, 230) : cw;
  n.style.setProperty('--cw', `${w.toFixed(1)}px`);
  n.style.transform = `translate(${(rect.x + pad).toFixed(1)}px, ${Math.max(8, Math.min(rect.y + (room - w * RATIO) / 2, rect.y + room - w * RATIO)).toFixed(1)}px)`;
  const used = cw + pad + Math.max(3, rect.w * 0.005);
  return { ...rect, x: rect.x + used, w: rect.w - used };
}
