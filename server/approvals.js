// Approval of decks with custom cards (DESIGN.md "Custom cards and approval"). One file per deck in data/approvals:
//   { schema: 1, deck, version, submittedAt, reviewers: [account], verdicts: { [account]: { verdict: 'approve'|'changes', at, stamp, saw } },
//     comments: [{ by, at, text, card?, version }], sim?: { stamp, …report (sims.js) } }
// A deck with no custom card needs none of this. Otherwise it is
//   draft      not sent for review, or its list changed since: only its owner sees it in the library
//   in-review  sent; somebody hasn't looked at it as it is now
//   changes    somebody asked for changes to it as it is now
//   approved   every friend its owner had when it was sent has approved it as it is now
// `stamp` names a deck's version and its custom cards' versions. A verdict counts only while its stamp is still the deck's,
// so editing a custom card sends every deck using it back to review. `saw` is what the reviewer saw: what has changed since.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './config.js';
import { isCustomRef } from './decks/format.js';

export class ApprovalError extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const dir = () => path.join(process.env.MTG_DATA || DATA_DIR, 'approvals');
const file = (id) => path.join(dir(), `${id}.json`);
const MAX_COMMENTS = 200, MAX_TEXT = 600;

function read(id) {
  if (!/^[a-z0-9-]{1,64}$/.test(id || '')) return null;
  try {
    const r = JSON.parse(fs.readFileSync(file(id), 'utf8'));
    return { ...r, reviewers: r.reviewers || [], verdicts: r.verdicts || {}, comments: r.comments || [] };
  } catch (e) { if (e.code !== 'ENOENT') console.warn(`approval of ${id} could not be read: ${e.message}`); return null; }
}
function write(rec) {
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = `${file(rec.deck)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2));
  fs.renameSync(tmp, file(rec.deck));
}
export function forgetApproval(id) { fs.rmSync(file(id), { force: true }); }

const entries = (d) => [...(d.commander ? [{ card: d.commander, qty: 1 }] : []), ...(d.partner ? [{ card: d.partner, qty: 1 }] : []), ...d.main, ...d.sideboard];
export const customRefs = (d) => [...new Set(entries(d).map((e) => e.card).filter(isCustomRef))].sort();
// the custom words its cards could use: { 'My Set: Fellowship N': what it does }
const wordsOf = (d, db) => { const used = new Set(customRefs(d).map((r) => r.split('/')[0])); return Object.fromEntries((db.sets || []).filter((s) => used.has(s.id)).flatMap((s) => (s.keywords || []).map((k) => [`${s.name}: ${k.name}${k.param ? ` ${k.param}` : ''}`, k.glossary || '']))); };
const stampOf = (d, db) => {
  const words = wordsOf(d, db);
  return [`v${d.version}`, ...customRefs(d).map((r) => `${r}@${db.get(r)?.custom?.version ?? '-'}`), ...(Object.keys(words).length ? [`words@${crypto.createHash('sha256').update(JSON.stringify(words)).digest('hex').slice(0, 8)}`] : [])].join(' ');
};

// Where a deck stands, or null when it has no custom cards.
export function approvalOf(deck, db, rec = undefined) {
  if (!customRefs(deck).length) return null;
  rec = rec === undefined ? read(deck.id) : rec;
  const stamp = stampOf(deck, db);
  if (!rec || rec.version !== deck.version) return { status: 'draft', stamp, version: deck.version, sent: !!rec?.submittedAt, reviewers: [] };
  const reviewers = rec.reviewers.map((id) => { const v = rec.verdicts[id]; return { id, verdict: v?.stamp === stamp ? v.verdict : null, before: v && v.stamp !== stamp ? v.verdict : null }; });
  const status = reviewers.some((r) => r.verdict === 'changes') ? 'changes' : reviewers.every((r) => r.verdict === 'approve') ? 'approved' : 'in-review';
  return { status, stamp, version: deck.version, sent: true, reviewers };
}
// players: the others at the table. Each must be one of those who approved it: a stranger never was.
export const isApproved = (deck, db, players = []) => { const a = approvalOf(deck, db); return !a || (a.status === 'approved' && players.every((id) => id === deck.owner || a.reviewers.some((r) => r.id === id))); };

// The deck as a reviewer saw it: counts by card, and each custom card as printed.
const PRINTED = ['name', 'cost', 'type', 'text', 'pt', 'loyalty', 'defense', 'colors'];
function snapshot(deck, db) {
  const count = (l) => { const m = {}; for (const e of l) m[e.card] = (m[e.card] || 0) + e.qty; return m; };
  return {
    version: deck.version, main: count([...entries({ ...deck, sideboard: [] })]), side: count(deck.sideboard),
    cards: Object.fromEntries(customRefs(deck).map((r) => { const c = db.get(r); return [r, c ? { version: c.custom?.version, ...Object.fromEntries(PRINTED.filter((k) => c[k] != null).map((k) => [k, (k === 'text' && c.printed) || c[k]])) } : null]; })),
    words: wordsOf(deck, db),
  };
}
// What is different now: cards in and out, and custom cards that read differently.
function changesSince(saw, now) {
  const diff = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].map((card) => ({ card, from: a[card] || 0, to: b[card] || 0 })).filter((x) => x.from !== x.to);
  const cards = [];
  for (const [ref, c] of Object.entries(now.cards)) {
    const was = saw.cards?.[ref];
    if (!was || !c) continue;
    const fields = PRINTED.filter((k) => JSON.stringify(was[k] ?? null) !== JSON.stringify(c[k] ?? null)).map((k) => ({ field: k, from: was[k] ?? null, to: c[k] ?? null }));
    if (fields.length) cards.push({ card: ref, fields });
  }
  const words = [...new Set([...Object.keys(saw.words || {}), ...Object.keys(now.words)])].filter((k) => saw.words?.[k] !== now.words[k]).map((k) => ({ word: k, from: saw.words?.[k] ?? null, to: now.words[k] ?? null }));
  return { words, version: saw.version, main: diff(saw.main, now.main), side: diff(saw.side, now.side), cards };
}

const owns = (deck, who) => !!who.player && (deck.owner ? deck.owner === who.player.id : !!who.host);

// For the library and lists: null, or { status, waiting: is it waiting for me, done, of }
export function approvalFor(deck, db, me) {
  const a = approvalOf(deck, db);
  return a && { status: a.status, waiting: a.status !== 'draft' && a.reviewers.some((r) => r.id === me && !r.verdict), done: a.reviewers.filter((r) => r.verdict).length, of: a.reviewers.length };
}

// Everything the review page shows.
export function reviewOf(deck, db, who) {
  const rec = read(deck.id), a = approvalOf(deck, db, rec);
  if (!a) return null;
  const me = who.player?.id, mine = owns(deck, who), last = rec?.verdicts[me];
  return {
    ...a, mine, canReview: a.status !== 'draft' && a.reviewers.some((r) => r.id === me), submittedAt: rec?.submittedAt || null,
    comments: rec?.comments || [], ...(rec?.sim?.stamp === a.stamp && { sim: rec.sim }), ...(last && last.stamp !== a.stamp && last.saw && { since: { verdict: last.verdict, at: last.at, ...changesSince(last.saw, snapshot(deck, db)) } }),
  };
}

export function submit(deck, db, who, accounts) {
  if (!owns(deck, who)) throw new ApprovalError('Only its owner can send a deck for review', 403);
  if (!customRefs(deck).length) throw new ApprovalError('A deck with no custom cards needs no approval');
  const gone = customRefs(deck).filter((r) => !db.get(r));
  if (gone.length) throw new ApprovalError(`${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} missing: take ${gone.length === 1 ? 'it' : 'them'} out of the deck first`);
  const rec = read(deck.id);
  if (rec?.version === deck.version) throw new ApprovalError('This version is already with the others');
  write({ schema: 1, deck: deck.id, version: deck.version, submittedAt: new Date().toISOString(), reviewers: accounts.map((a) => a.id).filter((id) => id !== who.player.id), verdicts: rec?.verdicts || {}, comments: rec?.comments || [], ...(rec?.sim && { sim: rec.sim }) });
}

// verdict: 'approve', 'changes', or none for a comment alone. stamp: the deck the reviewer was looking at.
export function review(deck, db, who, { verdict = null, stamp = null, text = '', card = null } = {}) {
  const me = who.player?.id, rec = read(deck.id), a = approvalOf(deck, db, rec);
  if (!a || a.status === 'draft') throw new ApprovalError('That deck isn’t up for review', 409);
  const reviewer = a.reviewers.some((r) => r.id === me);
  if (!reviewer && !owns(deck, who)) throw new ApprovalError('You aren’t reviewing this deck', 403);
  text = String(text ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, MAX_TEXT);
  if (card != null && !entries(deck).some((e) => e.card === card)) throw new ApprovalError('That card isn’t in this deck');
  if (verdict) {
    if (!['approve', 'changes'].includes(verdict)) throw new ApprovalError('Approve it or ask for changes');
    if (!reviewer) throw new ApprovalError('You can’t review your own deck', 403);
    if (stamp !== a.stamp) throw new ApprovalError('It changed while you were looking at it. Here it is as it is now.', 409);
    const said = rec.comments.some((c) => c.by === me && c.stamp === a.stamp);
    if (verdict === 'changes' && !text && !said) throw new ApprovalError('Say what you’d change');
    rec.verdicts[me] = { verdict, at: new Date().toISOString(), stamp: a.stamp, saw: snapshot(deck, db) };
  } else if (!text) throw new ApprovalError('Write something first');
  if (text) rec.comments = [...rec.comments, { by: me, at: new Date().toISOString(), text, ...(card && { card }), version: deck.version, stamp: a.stamp, ...(verdict && { verdict }) }].slice(-MAX_COMMENTS);
  write(rec);
}

// A sim report, kept while the deck is as it was when the games began.
export function saveSim(deck, db, stamp, report) {
  if (approvalOf(deck, db)?.stamp !== stamp) return false;
  write({ schema: 1, deck: deck.id, version: 0, reviewers: [], verdicts: {}, comments: [], ...read(deck.id), sim: { stamp, ...report } });
  return true;
}

// Back to a draft; what was said stays.
export function withdraw(deck, who) {
  if (!owns(deck, who)) throw new ApprovalError('Only its owner can take it back', 403);
  const rec = read(deck.id);
  if (rec) write({ ...rec, version: 0 });
}
