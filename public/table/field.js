// Battlefield layout: one shared absolutely-positioned layer holds every permanent's keyed node;
// each seat's field region only supplies a rectangle. Rows: creatures in front (towards the middle),
// lands at the back left and other permanents at the back right, as MTGA does. Identical untapped
// (or identically tapped) permanents without counters stack into one pile with a ×N badge.
import { cardOf, isLand, typeOf, objType } from './util.js';

const RATIO = 88 / 63;
// the back row (lands, other non-creature permanents) is drawn a little smaller than the front row, as
// in MTGA: creatures are what you read during play, lands are mostly counted
export const BACK = 0.8;

function groupKey(state, obj, hosts) {
  if (obj.isCommander || obj.attacking || obj.blocking || obj.note || obj.goadedBy?.length || obj.damage || obj.temp?.pt || obj.temp?.keywords?.length) return null;
  if (Object.values(obj.counters || {}).some(Boolean)) return null;
  if (hosts.has(obj.uid)) return null;
  const id = obj.card ? `c:${obj.card}:${obj.face || 0}` : obj.token ? `t:${JSON.stringify(obj.token)}` : null;
  if (!id) return null;
  return `${id}|${obj.tapped ? 1 : 0}|${obj.faceDown ? 1 : 0}`;
}

function rowOf(state, obj) {
  const card = cardOf(state, obj);
  if (!card || obj.faceDown) return 'front';
  if (isLand(card)) return 'lands';
  const type = objType(card, obj); // what it is now: a planeswalker that became a Dragon fights in the front row
  if (/\bPlaneswalker\b/.test(type) && !/\bCreature\b/.test(type)) return 'walkers'; // their own column, at the right
  if (/\b(Creature|Battle)\b/.test(type)) return 'front';
  return 'other';
}

// returns [{ key, uids, tapped, attachments: [uid] }] per row
export function buildRows(state, uids) {
  const bf = new Set(state.zones.battlefield);
  const hosts = new Map(); // host uid -> [attachment uids]
  const attached = new Set();
  for (const uid of uids) {
    const o = state.objects[uid];
    if (o?.attachedTo && bf.has(o.attachedTo) && o.attachedTo !== uid) {
      if (!hosts.has(o.attachedTo)) hosts.set(o.attachedTo, []);
      hosts.get(o.attachedTo).push(uid);
      attached.add(uid);
    }
  }
  const rows = { front: [], lands: [], other: [], walkers: [] };
  const byKey = new Map();
  for (const uid of uids) {
    if (attached.has(uid)) continue;
    const o = state.objects[uid];
    if (!o) continue;
    const row = rowOf(state, o);
    const key = groupKey(state, o, hosts);
    if (key && byKey.has(`${row}|${key}`)) { byKey.get(`${row}|${key}`).uids.push(uid); continue; }
    const g = { key: key ? `${row}|${key}` : `u:${uid}`, uids: [uid], tapped: !!o.tapped, attachments: hosts.get(uid) || [] };
    if (key) byKey.set(g.key, g);
    rows[row].push(g);
  }
  // attachments controlled by someone else but on our permanents still render with the host:
  // hosts map already covers any uid list passed in; foreign attachments are laid out by their host's seat
  return { rows, hosts, attached };
}

// Front-row card width that fits both rows (creatures in front, lands behind at BACK×) into height h.
export function fitWidth(h) { return (h * 0.94) / ((1 + BACK) * RATIO + 0.16); }

// lay out the groups of one seat inside rect (layer coords). mirror: opponent (back row on top).
//   cw: the preferred card width (from the space available; shared by both halves in a duel)
//   minW: never smaller than this; a row that still doesn't fit overlaps its cards instead
// Rows are centred. The back row sits against the player's edge, the front row towards the middle;
// the space left between the front row and the midline is the battle line attackers slide into.
// returns placements: [{ uid, x, y, z, cw, pile?: n, group, attachment? }]
export function layoutSeat(state, rect, uids, { cw: want, minW = 48, mirror, hoverKey, foreignAttachments }) {
  const { rows } = buildRows(state, uids);
  const pad = Math.max(8, rect.w * 0.02);
  // planeswalkers stand apart in a column at the right edge (the creatures' rows take what's left)
  const walkers = rows.walkers;
  const colK = 1.18; // column width per card width
  let innerW = rect.w - pad * 2;

  const attCount = (g) => g.attachments.length + (foreignAttachments?.get(g.uids[0])?.length || 0);
  // slot width of a group at card width w (fan: the hovered pile spreads out)
  const slotW = (g, w) => {
    const n = g.uids.length;
    const fan = g.key === hoverKey && n > 1;
    const base = g.tapped ? w * RATIO : w;
    const pileExtra = n > 1 ? (fan ? (n - 1) * base * 0.62 : Math.min(n - 1, 4) * w * 0.1) : 0;
    return base + pileExtra + attCount(g) * w * 0.2;
  };
  const rowW = (gs, w, sepAt = -1) => gs.reduce((s, g) => s + slotW(g, w), 0) + Math.max(0, gs.length - 1) * w * 0.1 + (sepAt > 0 ? w * 0.35 : 0);

  // fit both rows into the rect's height, then shrink until the widest row fits (down to minW).
  // Sizes stay put as permanents come and go: only crowding (width) shrinks them.
  const backK = BACK;
  const fit = (front, back, sep, fsep = -1) => {
    let w = Math.max(minW, Math.min(want, fitWidth(rect.h)));
    for (let i = 0; i < 14; i++) {
      const widest = Math.max(rowW(front, w, fsep) / innerW, rowW(back, w * backK, sep) / innerW);
      if (widest <= 1 || w <= minW) break;
      w = Math.max(minW, w * Math.max(0.82, 1 / widest));
    }
    return w;
  };
  // Non-creature permanents (artifacts, enchantments) normally sit behind with the lands; when that
  // back row is the crowded one, they move up beside the creatures instead if that keeps cards larger.
  let front = rows.front, back = [...rows.lands, ...rows.other];
  let sep = rows.lands.length && rows.other.length ? rows.lands.length : -1, frontSep = -1;
  const full0 = innerW;
  let cw = fit(front, back, sep);
  if (walkers.length) for (let i = 0; i < 3; i++) { innerW = full0 - cw * colK; cw = fit(front, back, sep); }
  if (rows.other.length && rows.lands.length) {
    const f2 = [...rows.front, ...rows.other], s2 = rows.front.length ? rows.front.length : -1;
    const cw2 = fit(f2, rows.lands, -1, s2);
    if (cw2 > cw * 1.06) { front = f2; back = rows.lands; sep = -1; frontSep = s2; cw = cw2; }
  }
  const bw = cw * backK;
  const ch = cw * RATIO;
  const out = [];

  function placeGroup(g, x, y, z, squeeze, cw) {
    const ch = cw * RATIO;
    const n = g.uids.length;
    const fan = g.key === hoverKey && n > 1;
    const base = g.tapped ? ch : cw;
    const atts = [...g.attachments, ...(foreignAttachments?.get(g.uids[0]) || [])];
    const attStep = cw * 0.2 * squeeze;
    // attachments tucked under, offset to the left and up so a corner shows
    atts.forEach((uid, i) => {
      out.push({ uid, x: x + i * attStep + (base - cw) / 2, y: y - ch * 0.07 * (atts.length - i), z: z + i, cw, attachment: true });
    });
    const hx = x + atts.length * attStep;
    g.uids.forEach((uid, i) => {
      const off = n > 1 ? (fan ? i * base * 0.62 : Math.min(i, 4) * cw * 0.1 * squeeze) : 0;
      const dy = n > 1 && !fan ? -Math.min(i, 4) * ch * 0.016 : 0;
      out.push({ uid, x: hx + off + (base - cw) / 2, y: y + dy, z: z + atts.length + i + (fan ? 400 : 0), cw, pile: i === n - 1 && n > 1 ? n : 0, group: g.key });
    });
  }

  // a centred row; if it is still too wide at minW, the slots overlap evenly
  function placeRow(groups, y, z0, sepAfter = -1, cw) {
    if (!groups.length) return;
    const gapX = cw * 0.1;
    const full = rowW(groups, cw, sepAfter);
    const squeeze = full > innerW ? Math.max(0.2, (innerW - slotW(groups.at(-1), cw)) / Math.max(1, full - slotW(groups.at(-1), cw))) : 1;
    let x = rect.x + pad + Math.max(0, (innerW - Math.min(full, innerW)) / 2), z = z0;
    groups.forEach((g, i) => {
      placeGroup(g, x, y, z, squeeze, cw);
      x += (slotW(g, cw) + gapX + (i === sepAfter - 1 ? cw * 0.35 : 0)) * squeeze;
      z += g.uids.length + g.attachments.length + 2;
    });
  }

  const bh = bw * RATIO;
  const edge = Math.max(4, rect.h * 0.02);
  const slack = Math.max(0, rect.h - edge * 2 - ch - bh);
  const rowGap = Math.min(ch * 0.12, slack * 0.75); // room for the back row's ×N badges
  // both rows always keep their slots (centred as one block), so nothing jumps when the first
  // creature or land arrives
  const lead = Math.max(0, rect.h - edge * 2 - ch - bh - rowGap) / 2;
  const backY = mirror ? rect.y + edge + lead : rect.y + rect.h - edge - lead - bh;
  const frontY = mirror ? backY + bh + rowGap : backY - rowGap - ch;
  placeRow(back, backY, 10, sep, bw);
  placeRow(front, frontY, 100, frontSep, cw);
  if (walkers.length) {
    // stacked top to bottom over both rows' height; overlapping (name bars showing) when crowded
    const top = Math.min(frontY, backY), bottom = Math.max(frontY + ch, backY + bh);
    const span = bottom - top;
    const n = walkers.length;
    const step = n > 1 ? Math.min(ch + cw * 0.08, (span - ch) / (n - 1)) : 0;
    const used = ch + step * (n - 1);
    let y = top + Math.max(0, (span - used) / 2);
    const x = rect.x + rect.w - pad - cw * (colK + 1) / 2;
    walkers.forEach((g, i) => { placeGroup(g, x, y, 300 + i * 4, 1, cw); y += step; });
  }
  return { placements: out, cw };
}
