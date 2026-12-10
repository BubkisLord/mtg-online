// The hand fan: cards on a shallow arc (up to ±12° at the ends), about 30% of each card below the
// screen edge. Hovering lifts a card straight up to full size and spreads its neighbours.
import { store } from './util.js';

export function handOrderKey(ctx) { return `mtg.handOrder.${ctx.state.code || 'dev'}.${ctx.me}`; }

// stable order: remembered uids first (in remembered order), new ones appended (draws land on the right)
export function orderedHand(ctx, uids) {
  const saved = store.get(handOrderKey(ctx), []);
  const set = new Set(uids);
  const out = saved.filter((u) => set.has(u));
  for (const u of uids) if (!out.includes(u)) out.push(u);
  if (out.length !== saved.length || out.some((u, i) => saved[i] !== u)) store.set(handOrderKey(ctx), out);
  return out;
}

export function saveHandOrder(ctx, uids) { store.set(handOrderKey(ctx), uids); }

// geometry: area = { left, right, bottom } in px; returns placements per uid
export function layoutHand(uids, { left, right, bottom, cw, show = 0.64, hover, gapAt, dragging }) {
  const ch = cw * 88 / 63;
  const n = uids.length + (gapAt != null ? 1 : 0);
  const maxAng = Math.min(12, 1.6 * (n - 1));
  // the end cards lean outwards: keep their top corners inside the area too
  const lean = Math.sin(maxAng * Math.PI / 180) * ch * 0.92; // rotation pivots on the bottom edge, below the screen
  left += lean; right -= lean;
  const avail = right - left;
  const step = n > 1 ? Math.min(cw * 1.02, (avail - cw) / (n - 1)) : 0;
  const total = cw + step * (n - 1);
  const x0 = left + (avail - total) / 2;
  const restTop = bottom - ch * show;
  const lift = 1.36;
  const out = [];
  let slot = 0;
  const hi = hover == null ? -1 : uids.indexOf(hover);
  uids.forEach((uid, i) => {
    if (gapAt != null && slot === gapAt) slot++;
    const t = n > 1 ? (slot / (n - 1)) * 2 - 1 : 0;
    let x = x0 + step * slot;
    let y = restTop + t * t * ch * 0.06;
    let rot = t * maxAng;
    let scale = 1, z = 10 + slot;
    if (hi >= 0 && !dragging) {
      if (i === hi) {
        scale = lift; rot = 0; z = 200;
        y = bottom - ch - 8; // transform origin is the bottom edge, so the scaled card grows upwards
      } else {
        const d = i - hi;
        const spread = Math.max(0, (cw * lift - step) / 2 + cw * 0.06);
        x += Math.sign(d) * spread * Math.max(0, 1 - (Math.abs(d) - 1) * 0.3);
      }
    }
    out.push({ uid, x, y, rot, scale, z, cw });
    slot++;
  });
  return { placements: out, step, x0, ch };
}

// insertion index for a pointer x over the hand
export function gapIndex(x, { x0, step }, n) {
  if (!step) return 0;
  return Math.max(0, Math.min(n, Math.round((x - x0 - step / 2) / step)));
}
