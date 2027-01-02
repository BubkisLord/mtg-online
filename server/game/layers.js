// What a permanent is right now (DESIGN.md "Statics": continuous effects fed into the layer system).
// v1 uses the simplified layers the design allows, applied in this order:
//   types and printed P/T (the face it shows; a token's own) ·
//   7b: a P/T set by the table's P/T dialog (o.temp.pt) ·
//   7c: P/T counters (+1/+1, -1/-1, +2/+1, -0/-1 …), then until-end-of-turn pumps (o.temp.pump) and static anthems ·
//   abilities: printed keywords, keyword words in a token's text, until-end-of-turn grants
//   (o.temp.keywords) and static grants (`grant`). Abilities are worked out before anthems, so an
//   anthem may ask about them.
// Every rules question (combat, mana, targeting, the view sent to players) asks here.
import { scriptByName } from '../cards/registry.js';
import { matches, withAmounts, countOf } from './targets-filter.js';
import { checkIf } from './triggers.js';
import { isImpending } from './effects-widen10.js';
import { nyxAnimated } from './effects-batch-b.js';
import { blighted } from './effects-batch-d.js';
import { counterPT } from '../../public/counters.js';

// rules words the engine spells in camel case ("can't block" until end of turn, set by hand or by a card)
const CAMEL = { cantblock: 'cantBlock', cantattack: 'cantAttack', attackseachcombat: 'attacksEachCombat', noactivate: 'noActivate' };
export const KEYWORD_WORDS = ['flying', 'reach', 'haste', 'vigilance', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'menace', 'defender', 'hexproof', 'shroud', 'indestructible', 'flash', 'prowess'];
// a token's keywords, read from its rules text: built once per text, since every layer pass asks again
const KEYWORD_RES = KEYWORD_WORDS.map((k) => [k, new RegExp(`(^|[\\s,.])${k}([\\s,.]|$)`, 'i')]);
const tokenKeywordCache = new Map();
function tokenKeywords(text = '') {
  let ks = tokenKeywordCache.get(text);
  if (!ks) {
    ks = KEYWORD_RES.filter(([, re]) => re.test(text)).map(([k]) => k);
    if (tokenKeywordCache.size > 5000) tokenKeywordCache.clear();
    tokenKeywordCache.set(text, ks);
  }
  return ks;
}

// What a permanent is a copy of right now: "becomes a copy of … until end of turn" (o.temp.copied), "…
// until your next turn" (o.untilTurn), else for good (o.copied: Clone, or "becomes a copy of" with no end).
export function copyOf(o) {
  if (o?.temp?.copied) return o.temp.copied;
  const until = o?.untilTurn; // the latest "until your next turn" copy wins (asked on every rules check: no copies of the list)
  if (until) for (let i = until.length - 1; i >= 0; i--) if (until[i].copied) return until[i].copied;
  return o?.mutate?.top || o?.copied || null; // mutated: what was put on top (mutate.js)
}
// What lies under a mutated creature, whose abilities it has as well; not while it's a copy of something else for the turn
const belowOf = (o) => (o?.mutate?.below.length && !o.faceDown && copyOf(o) === (o.mutate.top || o.copied || null) ? o.mutate.below : null);

// The face an object shows: its type line, printed P/T, keywords and text.
// "in addition to its other types": a subtype goes at the end, a card type (Saheeli Rai: "an artifact in
// addition to its other types") before the first card type the line has.
const CARD_TYPE = /\b(Artifact|Enchantment|Creature|Land|Planeswalker|Battle|Instant|Sorcery|Kindred|Tribal)\b/;
// "Change the text of that creature by replacing all instances of one creature type with Vampire." (New Blood): o.typeSwap, its types and its script
// assimilated: a Borg artifact creature that has lost its other creature types (o.borg)
const KEEPS = /^(Equipment|Vehicle|Spacecraft|Food|Treasure|Clue|Blood|Aura|Saga|Forest|Island|Mountain|Plains|Swamp)$/;
const borg = (type) => { const [line, subs = ''] = type.split(' — '); return `${['Artifact', 'Creature'].filter((t) => !new RegExp(`\\b${t}\\b`).test(line)).reduce((t, w) => (w === 'Artifact' && /\bCreature\b/.test(t) ? t.replace('Creature', 'Artifact Creature') : `${t} ${w}`), line)} — ${[...subs.split(' ').filter((w) => KEEPS.test(w)), 'Borg'].join(' ')}`; };
const swapType = (o, type) => (o.borg ? borg(type) : o.typeSwap ? type.replace(new RegExp(`\\b${o.typeSwap[0]}\\b`, 'g'), o.typeSwap[1]) : type);
const swapScript = (o, script) => (o.typeSwap && script ? JSON.parse(JSON.stringify(script).replace(new RegExp(`\\b${o.typeSwap[0]}\\b`, 'g'), o.typeSwap[1])) : script);
function withAddedTypes(type, add) {
  if (!add?.length) return String(type);
  let t = type;
  const subs = [];
  for (const a of add) {
    if (a === 'Legendary') { if (!/\bLegendary\b/.test(t)) t = `Legendary ${t}`; continue; } // Adagia's copy
    if (!/^(Artifact|Enchantment|Creature|Land|Planeswalker)$/.test(a)) { subs.push(a); continue; }
    if (new RegExp(`\\b${a}\\b`).test(t)) continue;
    t = CARD_TYPE.test(t) ? t.replace(CARD_TYPE, `${a} $1`) : `${t} ${a}`;
  }
  const newSubs = subs.filter((a) => !new RegExp(`\\b${a}\\b`).test(t)); // "becomes an Angel in addition to its other types"
  return newSubs.length ? `${t}${/—/.test(t) ? ' ' : ' — '}${newSubs.join(' ')}` : t;
}
export function faceOf(game, o) {
  const f = faceShown(game, o), below = belowOf(o);
  if (!below) return f;
  const under = below.map((b) => { const u = faceShown(game, b); return b.token || b.copied?.token ? { ...u, keywords: [...u.keywords, ...tokenKeywords(u.text)] } : u; });
  return { ...f, keywords: [...f.keywords, ...under.flatMap((u) => u.keywords)], text: [f.text, ...under.map((u) => u.text)].filter(Boolean).join('\n') };
}
function faceShown(game, o) {
  { const w = wordsOf(game, o); if (w) { const other = faceOf(game, { card: w.card, token: w.token, face: w.face }); return { ...faceOf(game, { ...o, words: null }), keywords: other.keywords, text: other.text }; } }
  if (copyOf(o)) return copiedFace(game, o); // (an exchanged text box goes over what it copies)
  const card = game.card(o.card);
  const f = card?.faces?.[o.face || 0];
  const split = card?.layout === 'split';
  return {
    card,
    name: faceName(card, o),
    type: swapType(o, withAddedTypes(((o.token?.ownTypes ? String(o.token.types) : null) || (o.token?.notLegendary ? String((f?.type && !split ? f.type : card?.type) || '').replace(/\bLegendary\s+/, '') : null) || (f?.type && !split ? f.type : card?.type) || o.token?.types?.join?.(' ') || o.token?.types || ''), o.moreTypes || o.counters?.shadow > 0 ? [...(o.addTypes || []), ...(o.moreTypes || []), ...(o.counters?.shadow > 0 ? ['Wraith'] : [])] : o.addTypes)), // a shadow counter: Minas Morgul
    pt: o.token?.pt || (f && !split ? f.pt : null) || card?.pt || null,
    keywords: card?.faces?.length > 1 && f && !split && card?.keywords ? faceKeywords(card, f) : card?.keywords || o.token?.keywords || [],
    text: o.token ? o.token.text || '' : (f && !split ? f.text : card?.text) || '',
    colors: o.token?.colors || f?.colors || card?.colors || [],
  };
}

// A two-faced card's keywords are listed for the whole card: each face has the ones its own text starts a
// line (or a comma-separated part of one) with (Etali's front face has trample, its back also indestructible).
const faceKw = new WeakMap();
function faceKeywords(card, f) {
  let byFace = faceKw.get(card);
  if (!byFace) faceKw.set(card, (byFace = new Map()));
  let out = byFace.get(f);
  if (!out) {
    const parts = String(f.text || '').replace(/\([^)]*\)/g, '').split('\n').flatMap((l) => l.split(/,\s*/)).map((x) => x.trim().toLowerCase());
    out = card.keywords.filter((k) => parts.some((x) => x === k.toLowerCase() || x.startsWith(`${k.toLowerCase()} `) || x.startsWith(`${k.toLowerCase()}—`)));
    byFace.set(f, out);
  }
  return out;
}

// The printed type line of the face showing (no effects): cheap, for checks over the whole battlefield.
// Bestowed: an Aura, not a creature ("Enchantment Creature — Satyr" -> "Enchantment — Aura")
const bestowedType = (line) => `${String(line || '').split(' — ')[0].replace(/\s*\bCreature\b/, '')} — Aura`;
// Reconfigure: "While attached, this isn't a creature." (rule 702.151b)
const unCreature = (line) => String(line || '').replace(/\s*\bCreature\b/, '');
const reconfigured = (game, o) => !!o?.attachedTo && o.zone === 'battlefield' && !o.token && (game.card(o.card)?.keywords || []).some((k) => /^reconfigure$/i.test(k));
export function typeLineOf(game, o) {
  if (o?.token && !o.token.spellCopy) return String(o.token.types || '');
  const card = game.card(o?.card);
  if (o?.bestowed) return bestowedType(card?.type);
  if (o?.nowEnchantment) return 'Enchantment';
  if (reconfigured(game, o)) return unCreature((card.layout !== 'split' && card.faces?.[o.face || 0]?.type) || card.type);
  return (card?.layout !== 'split' && card?.faces?.[o.face || 0]?.type) || card?.type || '';
}
// The name of the face an object shows (faceOf's name, without building the whole face: scriptOf asks often).
function faceName(card, o) {
  const f = card?.faces?.[o.face || 0];
  return o.token ? o.token.name : (f && card.layout !== 'split' ? f.name : card?.name) || '';
}

// A permanent that entered as a copy of another (Clone, `o.copied`): the copied card's (or token's)
// face, with the clone's exceptions: another name, types added in front ("an artifact in addition
// to its other types") or as subtypes ("a Dragon"), not legendary, keywords it also has.
function copiedFace(game, o) {
  const c = copyOf(o);
  const f = faceOf(game, { card: c.card, token: c.token, face: c.face || 0, addTypes: o.addTypes });
  let type = String(f.type);
  if (c.notLegendary) type = type.replace(/\bLegendary\s+/, '');
  for (const t of [...(c.front || [])].reverse()) if (!new RegExp(`\\b${t}\\b`).test(type)) type = `${t} ${type}`;
  for (const t of c.sub || []) if (!new RegExp(`\\b${t}\\b`).test(type)) type = type.includes('—') ? `${type} ${t}` : `${type} — ${t}`;
  // "except it's a Vehicle artifact with crew 3 and it loses all other card types" (Imposter Mech)
  if (c.vehicle) return { ...f, name: c.name || f.name, type: `${/\bLegendary\b/.test(type) ? 'Legendary ' : ''}Artifact — Vehicle`, text: `${f.text || ''}\nCrew ${c.vehicle}`, keywords: [...f.keywords.filter((k) => !/^crew$/i.test(k)), 'Crew'], ...(c.pt && { pt: c.pt }) };
  return { ...f, name: c.name || f.name, type, keywords: [...f.keywords, ...(c.keywords || [])], ...(c.pt && { pt: c.pt }) };
}

// The script of what an object shows (a token's own, if it has one; a face-down card none).
// `lost` (lostAbilities) may be passed by a caller asking about many permanents at once.
export function scriptOf(game, o, lost = null) {
  const s = baseScript(game, o);
  return s && !lostHere(game, o, lost) ? s : null;
}
// One part of scriptOf(game, o) (`scriptPart(game, o, 'station')` is scriptOf(game, o)?.station): the
// "loses all abilities" check reads the battlefield, so it's only made when the script has that part.
export function scriptPart(game, o, key, lost = null) {
  const v = baseScript(game, o)?.[key];
  return v === undefined || lostHere(game, o, lost) ? undefined : v;
}
function lostHere(game, o, lost) {
  if (o.zone !== 'battlefield') return false;
  const known = lost || memoLost(game);
  return known ? known.has(o.uid) : abilitiesLost(game, o);
}
// the script before abilities are lost
// "Exchange the text boxes of those creatures" (Exchange of Words), while the enchantment is there: { card, token, face } of the other
const wordsOf = (game, o) => (o?.words && o.zone === 'battlefield' && (o.words.lasts || game.objects.get(o.words.by)?.zone === 'battlefield') ? o.words : null);
function baseScript(game, o) {
  const s = scriptShown(game, o), below = belowOf(o);
  return below ? piled(o.mutate, [s, ...below.map((b) => scriptShown(game, b))]) : s;
}
// the scripts of a mutated creature as one: every list joined, anything else the topmost that has it
const pileMemo = new WeakMap();
function piled(key, scripts) {
  const was = pileMemo.get(key);
  if (was && was.scripts.every((s, i) => s === scripts[i])) return was.out;
  const out = {};
  for (const s of scripts) for (const [k, v] of Object.entries(s || {})) out[k] = Array.isArray(v) && Array.isArray(out[k]) ? [...out[k], ...v] : out[k] ?? v;
  const val = scripts.some(Boolean) ? out : null;
  pileMemo.set(key, { scripts, out: val });
  return val;
}
function scriptShown(game, o) {
  if (!o || o.faceDown) return null;
  { const w = wordsOf(game, o); if (w) return baseScript(game, w); }
  const cp = copyOf(o);
  if (cp) return scriptOf(game, { card: cp.card, token: cp.token, face: cp.face || 0 });
  if (o.token && !o.token.spellCopy) return o.token.script || null;
  const card = game.card(o.card);
  if (!card) return null;
  const name = faceName(card, o);
  return swapScript(o, scriptByName(name, card) || scriptByName(card.name, card));
}

// "Enchanted creature … loses all abilities" (Lignify): an Aura on it with { loseAbilities } in its
// script (read straight from the Aura's card, so it can't loop through scriptOf)
const losesAbilities = (game, x) => {
  if (x.token || x.faceDown) return false;
  const card = game.card(x.card);
  return (scriptByName(card?.name, card)?.static || []).some((s) => s.loseAbilities);
};
// "gain control of that permanent, it loses all abilities" for as long as the source stays (Opportunistic Dragon): o.lockedBy
// "Nonbasic lands are Mountains" (Blood Moon), "Enchanted land is an Island" (Spreading Seas): the statics that set a land's
// type, read straight from the cards; such a land has no abilities of its own but the mana one that comes with the type
const landSetters = (game) => {
  const read = () => {
    const out = [];
    for (const u of game.zones?.battlefield || []) {
      const x = game.objects.get(u);
      for (const st of (x && !x.faceDown && baseScript(game, x)?.static) || []) if (st.landBecomes && !/\bLand\b/.test(typeLineOf(game, x))) out.push({ ...st, source: u, controller: x.controller });
    }
    return out;
  };
  return staticsMemo?.game === game ? (staticsMemo.setters ??= read()) : read(); // once per view
};
const LAND_TYPES = /\b(Plains|Island|Swamp|Mountain|Forest|Desert|Gate|Lair|Locus|Cave|Mine|Power-Plant|Tower|Urza's|Sphere|Town|Cloud|Planet)\b/g;
export const landLineAs = (line, t) => { const [front, back = ''] = String(line).split(/\s+—\s+/); return [front, [t, back.replace(LAND_TYPES, '').trim()].filter(Boolean).join(' ')].join(' — '); };
// o.lockTapped: only while the source stays tapped (Immovable Rod: "For as long as this artifact remains tapped")
export const lockHolds = (game, o) => { const s = o?.lockedBy && game.objects.get(o.lockedBy); return !!s && s.zone === 'battlefield' && (!o.lockTapped || !!s.tapped); };
const locked = (game, o) => lockHolds(game, o) || blighted(o); // blighted: Ultima, Origin of Oblivion
export const noLandTypes = (line) => { const [front, back = ''] = String(line).split(/\s+—\s+/), rest = back.replace(LAND_TYPES, '').replace(/\s+/g, ' ').trim(); return rest ? `${front} — ${rest}` : front; };
function abilitiesLost(game, o) {
  if (locked(game, o) || o.loseAll || (o.zone === 'battlefield' && (o.temp?.loseAll || o.untilTurn?.some((e) => e.loseAll)))) return true; // o.loseAll: "loses all abilities" for good (Oko, Thief of Crowns); untilTurn loseAll: until your next turn (Will Kenrith)
  for (const u of game.zones?.battlefield || []) {
    const x = game.objects.get(u);
    if (x?.attachedTo === o.uid && losesAbilities(game, x)) return true;
  }
  if (/\bLand\b/.test(typeLineOf(game, o)) && landSetters(game).some((s) => matches(game, s.filter, o, s))) return true;
  return false;
}
// The permanents that have lost all abilities, in one pass over the battlefield (for a caller about to
// ask scriptOf about every permanent: asking one at a time reads the whole battlefield each time).
export function lostAbilities(game) {
  const out = new Set();
  for (const u of game.zones?.battlefield || []) {
    const x = game.objects.get(u);
    if (x?.attachedTo && losesAbilities(game, x)) out.add(x.attachedTo);
    if (locked(game, x) || x?.loseAll || x?.temp?.loseAll || x?.untilTurn?.some((e) => e.loseAll)) out.add(u); // temp: until end of turn (Polymorphist's Jest)
  }
  const set = landSetters(game);
  if (set.length) for (const u of game.zones.battlefield) { const x = game.objects.get(u); if (/\bLand\b/.test(typeLineOf(game, x)) && set.some((s) => matches(game, s.filter, x, s))) out.add(u); }
  return out;
}
// Something read off the whole battlefield: once per read-only pass (while the statics are memoised), else each time
export function oncePerView(game, key, read) {
  if (staticsMemo?.game !== game) return read();
  const kept = (staticsMemo.kept ??= {});
  return (kept[key] ??= read());
}
// while the statics are memoised (a read-only pass), the same set is read once
function memoLost(game) {
  if (staticsMemo?.game !== game) return null;
  return (staticsMemo.lost ??= lostAbilities(game));
}

// Every static ability on the battlefield: [{ ...ability, source: uid, controller }].
// A static with a condition ("as long as you control an artifact") counts only while it holds. Its
// condition is read with conditional statics switched off, so a condition can't loop through itself.
let readingIf = false;
let staticsMemo = null; // { game, list } while a read-only pass (the view) runs: the statics are worked out once
export function withStaticsMemo(game, fn) {
  const prev = staticsMemo;
  staticsMemo = { game, list: null };
  try { return fn(); } finally { staticsMemo = prev; }
}
// the permanents with hone counters (read once per pass while the statics are memoised)
function honed(game) {
  const read = () => game.zones.battlefield.map((u) => game.objects.get(u)).filter((e) => e?.counters?.hone > 0);
  if (staticsMemo?.game === game) return (staticsMemo.honed ??= read());
  return read();
}
// "protection from each color that's not in your commander's color identity" (Commander's Plate); without a commander, from none
function outsideIdentity(game, pid) {
  const mine = [...game.objects.values()].filter((x) => x.isCommander && x.owner === pid);
  const ids = new Set(mine.flatMap((x) => game.card(x.card)?.identity || []));
  return mine.length ? [['W', 'white'], ['U', 'blue'], ['B', 'black'], ['R', 'red'], ['G', 'green']].filter(([c]) => !ids.has(c)).map(([, w]) => `protection from ${w}`) : [];
}
export function allStatics(game) {
  if (readingIf) return plain?.game === game ? (plain.list ??= readStatics(game)) : readStatics(game);
  if (staticsMemo?.game === game) return (staticsMemo.list ??= readAll(game));
  return readAll(game);
}
function readAll(game) {
  const was = plain;
  plain = { game, list: null };
  try { return readStatics(game); } finally { plain = was; }
}
// What an "as long as …" condition sees while the statics are being read: those without a condition. Nothing changes
// meanwhile, so they are read once, not once for each permanent it asks about (Thorin's Company took seconds a turn).
let plain = null;
function readStatics(game) {
  const out = [];
  // "As long as this card is in your graveyard and you control a Mountain, …" (Anger): `graveyardStatic`
  for (const p of game.players || []) for (const uid of (p.lost ? [] : game.zones.byPlayer[p.id]?.graveyard || [])) {
    const o = game.objects.get(uid);
    const gs = o && scriptOf(game, o)?.graveyardStatic;
    if (!gs || (gs.ifControl && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === p.id && new RegExp(`\\b${gs.ifControl}\\b`).test(typeLineOf(game, x)); }))) continue; // printed types: no layers here
    for (const ab of gs.static) out.push({ ...ab, source: uid, controller: p.id });
  }
  const lost = lostAbilities(game);
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    for (const ab of scriptOf(game, o, lost)?.static || []) {
      if (ab.if && (readingIf || !holds(game, ab.if, uid, o.controller))) continue;
      out.push({ ...ab, source: uid, controller: o.controller });
    }
  }
  for (const p of game.players || []) for (const em of (p.lost ? [] : p.emblems || [])) for (const ab of em.static || []) out.push({ ...ab, source: null, controller: p.id, emblem: true, emblemFrom: em.from });
  for (const ab of game.turn?.grantedStatics || []) out.push(ab); // "until end of turn, you may play cards from the top of your library" (Gwenom)
  return out;
}
export function holds(game, cond, source, controller) {
  readingIf = true;
  try { return checkIf(game, cond, { source, controller }); } finally { readingIf = false; }
}

const num = (v) => (/^-?\d+$/.test(String(v)) ? Number(v) : null);
const isCreatureType = (type) => /\bCreature\b/.test(type);

// While the view is built (withCharacteristicsMemo, around stateFor) nothing changes, so each object's
// characteristics are worked out once. Not while a condition or a counted P/T is being read, which
// see the board differently on purpose.
let charMemo = null; // { game, map }
export function withCharacteristicsMemo(game, fn) {
  const prev = charMemo;
  charMemo = { game, map: new Map() };
  try { return fn(); } finally { charMemo = prev; }
}
// Both memos, for a read-only pass over the board outside the view.
export const readOnce = (game, fn) => withStaticsMemo(game, () => withCharacteristicsMemo(game, fn));
export function characteristics(game, o) {
  if (charMemo?.game !== game || readingIf || cdaReading.size || !o) return characteristicsNow(game, o);
  let c = charMemo.map.get(o);
  if (!c) charMemo.map.set(o, c = characteristicsNow(game, o));
  return c;
}
function characteristicsNow(game, o) {
  const c = compute(game, o);
  // the Ring's first ability: "Your Ring-bearer is legendary …"
  if (o.zone === 'battlefield' && ringBearerOf(game, o.controller) === o.uid && !/\bLegendary\b/.test(c.type)) return { ...c, type: `Legendary ${c.type}` };
  return c;
}
// The Ring (the Lord of the Rings cards): a player's Ring-bearer, while it is on the battlefield under their control.
export function ringBearerOf(game, pid) {
  const p = game.playerById?.(pid);
  const u = p?.ring?.bearer;
  const o = u && game.objects.get(u);
  return o && o.zone === 'battlefield' && o.controller === pid ? u : null;
}
const cdaReading = new Set();

// A face-down permanent: a nameless 2/2 (faceDownAs: Tezzeret, Cruel Machinist's 5/5 artifact creatures) …
const faceDownPlain = (game, o) => ({ name: 'Face-down', type: o.faceDownAs?.type || 'Creature', creature: true, power: o.faceDownAs?.pt?.[0] ?? 2, toughness: o.faceDownAs?.pt?.[1] ?? 2, keywords: new Set((o.cloaked || /^Disguise /m.test(game.card(o.card)?.text || '')) && o.zone !== 'exile' ? ['ward {2}'] : []), colors: [], text: '' });
// … on the battlefield it goes through the layers like anything else, so counters, pumps, anthems and Equipment count
const faceDownFace = (game, o) => { const c = faceDownPlain(game, o); return { name: c.name, type: c.type, pt: [c.power, c.toughness], keywords: [...c.keywords], colors: [], text: '' }; };
function compute(game, o) {
  if (o.faceDown && o.zone !== 'battlefield') return faceDownPlain(game, o);
  const f = o.faceDown ? faceDownFace(game, o) : faceOf(game, o);
  if (o.bestowed) { f.type = bestowedType(f.type); f.pt = null; }
  if (reconfigured(game, o)) { f.type = unCreature(f.type); f.pt = null; }
  if (o.nowEnchantment) { f.type = 'Enchantment'; f.pt = null; } // the Enduring creatures, back from the graveyard
  if (o.onlyArtifact) { f.type = /\bLegendary\b/.test(f.type) ? 'Legendary Artifact' : 'Artifact'; f.pt = null; } // Espers to Magicite
  const keywords = new Set(f.keywords.map((k) => String(k).toLowerCase()));
  if (keywords.has('hexproof') && /\bhexproof from\b/i.test(f.text) && !/\bhexproof\b(?! from)/i.test(f.text)) keywords.delete('hexproof'); // the card lists "hexproof from …" as plain hexproof
  if (o.token || copyOf(o)?.token) for (const k of tokenKeywords(f.text)) keywords.add(k);
  for (const k of o.temp?.keywords || []) keywords.add(CAMEL[String(k).toLowerCase()] || String(k).toLowerCase());
  for (const k of o.keywordsKept || []) keywords.add(CAMEL[String(k).toLowerCase()] || String(k).toLowerCase()); // riot's haste: for as long as it stays (effects-decks.js keepKeyword)
  for (const e of o.untilTurn || []) if (e.keyword) keywords.add(e.keyword); // "until your next turn" (Throne of the Dead Three: hexproof)
  const c = { name: f.name, type: String(f.type), creature: isCreatureType(String(f.type)), keywords, colors: o.addColors?.length ? [...new Set([...(f.colors || []), ...o.addColors])] : f.colors, text: f.text, power: null, toughness: null };
  // a crewed Vehicle (or anything that "becomes an artifact creature until end of turn")
  // a Spacecraft is an artifact creature once it has enough charge counters ("It's an artifact creature at 8+")
  const station = o.zone === 'battlefield' && scriptPart(game, o, 'station');
  if (station?.creatureAt != null && !c.creature && (o.counters?.charge || 0) >= station.creatureAt) { c.creature = true; c.type = c.type.replace(/\bArtifact\b/, 'Artifact Creature'); }
  if (o.temp?.creature && !c.creature) { c.creature = true; c.type = c.type.replace(/^((?:Legendary )?(?:Artifact ))?/, (x) => `${x || 'Artifact '}Creature `).replace(/\s+/g, ' '); }
  const onField = o.zone === 'battlefield';
  // "becomes an artifact in addition to its other types" until end of turn (Stone by Sunlight)
  if (onField && o.temp?.creatureType && c.creature) c.type = `${c.type.split(' — ')[0]} — ${o.temp.creatureType}`; // "becomes the creature type of your choice until end of turn"
  for (const t of (onField && c.creature && o.temp?.subtypes) || []) if (!new RegExp(`\\b${t}\\b`).test(c.type)) c.type = c.type.includes(' — ') ? `${c.type} ${t}` : `${c.type} — ${t}`; // Loki's Scepter
  for (const t of (onField && o.temp?.types) || []) if (!new RegExp(`\\b${t}\\b`).test(c.type)) c.type = c.type.replace(/^((?:Legendary |Snow )*)/, `$1${t} `);
  // "Until end of turn, this land becomes a 3/3 red and green Elemental creature with hexproof. It's
  // still a land." (o.temp.animate), and earthbend's lasting 0/0 creature with haste (o.animated)
  // also "until your next turn, it becomes a 5/5 Elemental creature" (o.untilTurn, Nissa, Vital Force) and
  // "During your turn, ~ is a 4/4 … creature" ({ static: [{ animateSelf: {…}, when: 'yourTurn' }] }, Gideon Blackblade)
  const anim = onField ? o.temp?.animate || o.animated || o.untilTurn?.find((e) => e.animate)?.animate || yourTurnAnimate(game, o) : null;
  if (anim) animated(c, anim, keywords);
  const statics = onField ? allStatics(game) : [];
  // Abilities first (grants), so anthems can ask about them.
  for (const s of statics) if (s.protectOutsideIdentity && matches(game, s.filter, o, s)) for (const k of outsideIdentity(game, s.controller)) keywords.add(k); // Commander's Plate
  for (const s of statics) if (s.protectChosenColor && matches(game, s.filter, o, s)) { const c = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' }[game.objects.get(s.source)?.chosenColor]; if (c) keywords.add(`protection from ${c}`); } // Flickering Ward
  for (const s of statics) if (s.protectChosenType && matches(game, s.filter, o, s)) { const t = game.objects.get(s.source)?.chosenCardType; if (t) keywords.add(`protection from ${t === 'Sorcery' ? 'sorceries' : `${t.toLowerCase()}s`}`); } // Serra's Emissary
  for (const s of statics) if (s.grant && matches(game, s.filter || 'creature.you', o, s)) for (const k of [].concat(s.grant)) keywords.add(k);
  if (o.faceDown && c.creature) for (const s of statics) if (s.faceDownHas && s.controller === o.controller) keywords.add(s.faceDownHas); // Roshan: "Face-down creatures you control have menace"
  // "… and is an Angel in addition to its other types" (Angelic Destiny); "… and is goaded" (an Aura):
  // the goad lasts as long as the static does, by the static's controller.
  for (const s of statics) {
    if (s.addType && !new RegExp(`\\b${s.addType}\\b`).test(c.type) && matches(game, s.filter, o, s)) c.type = s.typeFirst ? c.type.replace(/^((?:Token |Legendary |Basic |Snow )*)/, `$1${s.addType} `) : c.type.replace(/\s*—|$/, (x) => ` ${s.addType}${x}`); // "are Forest lands in addition to their other types" (Ashaya)
    const sub = s.addSubtype === 'chosen' ? game.objects.get(s.source)?.chosenType : s.addSubtype; // Rukarumel: "are the chosen type in addition"
    if (sub && matches(game, s.filter, o, s) && !new RegExp(`\\b${sub}\\b`).test(c.type)) c.type = c.type.includes('—') ? `${c.type} ${sub}` : `${c.type} — ${sub}`;
    if (s.goad && matches(game, s.filter, o, s)) (c.goaders ||= []).push(s.controller);
  }
  // Shadowspear: "Permanents your opponents control lose hexproof and indestructible until end of turn."
  if (onField && (game.turn?.stripHexInd || []).some((pid) => pid !== o.controller)) { keywords.delete('hexproof'); keywords.delete('indestructible'); }
  if (onField && (game.turn?.stripHexShroud || []).some((pid) => pid !== o.controller)) { keywords.delete('hexproof'); keywords.delete('shroud'); } // Arcane Lighthouse
  // Theros gods: "As long as your devotion to red is less than five, ~ isn't a creature."
  const dev = onField ? (scriptOf(game, o)?.static || []).find((s) => s.devotionCreature)?.devotionCreature : null;
  const ncw = onField ? (scriptOf(game, o)?.static || []).find((s) => s.notCreatureWhile)?.notCreatureWhile : null; // The Warring Triad: "As long as there are fewer than eight cards in your graveyard, … isn't a creature."
  const notCreature = (!!dev && devotionTo(game, o.controller, dev.colors) < dev.n) || (!!ncw && checkIf(game, ncw, { controller: o.controller, source: o.uid }));
  if (notCreature || isImpending(o)) { c.creature = false; c.type = c.type.replace(/\s*\bCreature\b/, '').replace(/\s+/g, ' ').trim(); }
  // keyword counters (rule 122.1b): a flying counter gives flying, and so on
  if (onField) for (const k of KEYWORD_WORDS) if (o.counters?.[k] > 0) keywords.add(k);
  if (onField && o.counters?.shadow > 0) keywords.add('shadow'); // Minas Morgul
  if (onField && o.temp?.setColors) c.colors = [...o.temp.setColors]; // "becomes red" (Crimson Wisps)
  if (!onField && allStatics(game).some((s) => s.allColorless)) c.colors = []; // Mycosynth Lattice: spells and cards anywhere else
  if (onField && o.temp?.noTypes) c.type = c.type.split(' — ')[0];
  if (onField && o.temp?.colorless) c.colors = []; // Ultimate Spider-Man
  for (const k of (onField && o.temp?.loses) || []) keywords.delete(k); // "Target creature loses flying until end of turn"
  for (const s of statics) if (s.loseKeyword && matches(game, s.filter, o, s)) keywords.delete(s.loseKeyword); // "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer)
  for (const e of (onField && o.untilTurn) || []) if (e.loseKeyword) keywords.delete(e.loseKeyword); // "until your next turn … loses flying" (Mu Yanling, Sky Dancer)
  let [p, t] = o.temp?.pt ? o.temp.pt : onField && o.baseNow ? o.baseNow : anim?.landsPt ? landsPt(game, o) : anim?.pt ? [...anim.pt] : (f.pt ? f.pt.map(num) : [null, null]);
  // "Equipped creature has base power and toughness 7/7" (a static, layer 7b)
  if (!o.temp?.pt) for (const s of statics) if (s.basePt && matches(game, s.filter, o, s)) [p, t] = withAmounts(game, s.basePt, { ...s, subject: o.uid }); // or counted: "where X is your life total" (Aettir and Priwen)
  // Duplicant: "the power, toughness, and creature types of the last creature card exiled with it"
  if (onField && o.toughSet != null) t = o.toughSet; // "Exchange your life total with this creature's toughness" (Tree of Redemption, layer 7b)
  if (onField && o.imprint && !o.temp?.pt) { [p, t] = o.imprint.pt; for (const st of o.imprint.subtypes) if (!new RegExp(`\\b${st}\\b`).test(c.type)) c.type = `${c.type} ${st}`; }
  // "Enchanted creature is a Treefolk with base power and toughness 0/4 and loses all abilities." (Lignify)
  if (onField && lostHere(game, o, null)) { keywords.clear(); c.text = ''; }
  for (const k of (onField && o.temp?.keywordsAfter) || []) keywords.add(k); // gained after it lost all abilities this turn (Final Showdown)
  if (onField && blighted(o)) c.type = noLandTypes(c.type); // "it loses all land types and abilities" (Ultima, Origin of Oblivion)
  // "Nonbasic lands are Mountains" (Blood Moon): the land types it had are gone
  if (onField && /\bLand\b/.test(c.type)) for (const s of statics) if (s.landBecomes && matches(game, s.filter, o, s)) c.type = landLineAs(c.type, s.landBecomes);
  // the Archetypes: "… lose flying and can't have or gain flying"
  for (const s of statics) if (s.strip && matches(game, s.filter, o, s)) for (const k of s.strip) keywords.delete(k);
  // "Enchanted creature is an Insect artifact creature … and loses all other … card types" (Darksteel Mutation): { setType }
  for (const s of statics) if (s.setName && matches(game, s.filter, o, s)) c.name = s.setName; // Witness Protection
  for (const s of statics) if (s.setType && matches(game, s.filter, o, s)) { const sub = c.type.split(/\s*—\s*/)[1]; const sup = s.keepSupertypes ? /^(?:(?:Legendary|Snow|Basic|World) )*/.exec(c.type)[0] : ''; c.type = `${sup}${s.setType}${sub ? ` — ${sub}` : ''}`; c.creature = isCreatureType(s.setType); }
  for (const s of statics) if (s.setSubtype && matches(game, s.filter, o, s)) c.type = `${c.type.split(/\s*—\s*/)[0]} — ${s.setSubtype}`;
  if (o.temp?.creature && !c.creature && statics.some((s) => s.setType && matches(game, s.filter, o, s))) { c.creature = true; c.type = c.type.replace(/^((?:Legendary )?(?:Artifact ))?/, (x) => `${x || 'Artifact '}Creature `).replace(/\s+/g, ' '); } // crewed after it became a Vehicle
  for (const s of statics) if (s.setColors && matches(game, s.filter, o, s)) c.colors = [...s.setColors]; // "is a green Elk creature" (Kenrith's Transformation)
  // "… and has indestructible, and it loses all other abilities": granted after the loss ({ grantAfter })
  for (const s of statics) if (s.grantAfter && matches(game, s.filter, o, s)) for (const k of [].concat(s.grantAfter)) keywords.add(k);
  // a characteristic-defining P/T ("~'s power and toughness are each equal to the number of artifacts
  // you control", layer 7a); while it's being counted, it reads as 0 (a count can include itself)
  const cda = !o.temp?.pt && !(onField && o.baseNow) && !anim?.pt && !copyOf(o) && scriptPart(game, o, 'cdaPt');
  if (cda) {
    let n = 0;
    if (!cdaReading.has(o.uid)) { cdaReading.add(o.uid); try { n = countOf(game, cda.count, { controller: o.controller, source: o.uid }) * (cda.times || 1); } finally { cdaReading.delete(o.uid); } }
    n += cda.plus || 0; // "1 plus the number of lands you control"
    if (cda.toughOnly) t = n; // "Daxos's toughness is equal to your devotion to white"
    else { p = n; if (!cda.powerOnly) t = n; else if (t == null) t = 0; }
  }
  const like = !o.temp?.pt && onField && !o.baseNow && copyOf(o)?.cda; // "except … its power and toughness are each equal to …" (Colossal Clone Master)
  if (like && !cdaReading.has(o.uid)) { cdaReading.add(o.uid); try { p = t = countOf(game, like, { controller: o.controller, source: o.uid }); } finally { cdaReading.delete(o.uid); } }
  if (!o.temp?.pt && t != null) for (const s of statics) if (s.baseToughness != null && matches(game, s.filter, o, s)) t = s.baseToughness; // Maha
  const add = (dp, dt) => { if (p != null) p += dp; if (t != null) t += dt; };
  add(...counterPT(o.counters)); // +1/+1, -1/-1, +2/+1, -0/-1 …
  // hone counters: "Each hone counter on an Equipment grants +1/+0 to equipped creature"
  if (onField && c.creature) for (const e of honed(game)) if (e.attachedTo === o.uid) add(e.counters.hone, 0);
  for (const [dp, dt] of o.temp?.pump || []) add(dp, dt);
  for (const e of o.untilTurn || []) if (e.pump) add(...e.pump); // "until your next turn" (Fungi Cavern)
  for (const s of statics) if (s.anthem && matches(game, s.filter || 'creature.you', o, s)) { const [dp, dt] = withAmounts(game, s.anthem, { ...s, subject: o.uid, affected: o.uid }); add(dp, dt); }
  if (onField && o.temp?.switched) [p, t] = [t, p]; // layer 7d, after everything else
  c.power = notCreature ? null : p; c.toughness = notCreature ? null : t;
  return c;
}

// Devotion (rule 700.5): the mana symbols of those colours among the mana costs of permanents a player
// controls (a hybrid symbol counts once). Read from printed costs, so it never asks for characteristics.
export function devotionTo(game, pid, colors) {
  let n = 0;
  for (const u of game.zones.battlefield) {
    const x = game.objects.get(u);
    if (!x || x.controller !== pid || x.faceDown || (x.token && !x.card)) continue;
    const card = game.card(x.card);
    const cost = card?.faces?.length > 1 && card.layout !== 'split' ? card.faces[x.face || 0]?.cost : card?.cost;
    for (const [, sym] of String(cost || '').matchAll(/\{([^}]+)\}/g)) if (colors.some((c) => sym.toUpperCase().split('/').includes(c))) n++;
  }
  return n;
}

// An animated permanent: a creature (and an artifact, if it says so) with its other types, the
// creature types added, its new colours (if any) and keywords.
function yourTurnAnimate(game, o) {
  // "Forests you control are 1/1 green Elf creatures that are still lands." (Ambush Commander): by the printed land type
  const al = landAnimator(game, o);
  if (al) return al;
  const nyx = nyxAnimated(game, o); // Starfield of Nyx
  if (nyx) return nyx;
  // "As long as ~ has seven or more loyalty counters on him, he's a 7/7 Dragon God creature" (Grand Master of Flowers):
  // { animateSelf: {…}, when: { loyaltyAtLeast: 7 } }
  if (o.counters?.loyalty > 0) { const lw = (scriptOf(game, o)?.static || []).find((s) => s.animateSelf && s.when?.loyaltyAtLeast); if (lw && o.counters.loyalty >= lw.when.loyaltyAtLeast) return lw.animateSelf; }
  // "As long as ~ has three or more fire counters on it, it's an artifact creature." (War Balloon): { creatureWhile: condition }
  const cw = (scriptOf(game, o)?.static || []).find((s) => s.creatureWhile);
  if (cw && checkIf(game, cw.creatureWhile, { controller: o.controller, source: o.uid })) return { artifact: true };
  if (game.turn?.active !== o.controller) return null;
  const own = (scriptOf(game, o)?.static || []).find((s) => s.animateSelf && s.when === 'yourTurn')?.animateSelf;
  if (own) return own;
  // "During your turn, each non-Equipment artifact … you control with mana value 4 or greater is a 4/4 Elemental creature" (Bello)
  // (asked of every permanent, very often: only when some card in play says so)
  if (!oncePerView(game, 'animatesOthers', () => game.zones.battlefield.some((u) => hasStatic(game, game.objects.get(u), 'animateOthers')))) return null;
  for (const st of allStatics(game)) if (st.animateOthers && st.controller === o.controller && matches(game, st.filter, o, { controller: st.controller, source: st.source })) return st.animateOthers;
  return null;
}
// Does a permanent's card (or the one it copies) have a static of this kind? Remembered per card: it is asked of every permanent, very often.
const kinds = new WeakMap();
export function hasStatic(game, x, key) {
  const says = (card) => {
    if (!card) return false;
    let k = kinds.get(card);
    if (!k) kinds.set(card, k = new Set((card.faces?.length > 1 ? [card.name, ...card.faces.map((f) => f.name)] : [card.name]).flatMap((n) => scriptByName(n, card)?.static || []).flatMap((st) => Object.keys(st))));
    return k.has(key);
  };
  return says(game.card(x.card)) || (!!x.copied && says(game.card(x.copied.card)));
}
// (read straight from the cards, as landSetters does: asking allStatics for every land made big games crawl)
const landAnimators = (game) => {
  const read = () => {
    const out = [];
    for (const u of game.zones?.battlefield || []) {
      const x = game.objects.get(u);
      if (x && !x.faceDown && !x.token && hasStatic(game, x, 'animateLands')) for (const st of baseScript(game, x)?.static || []) if (st.animateLands) out.push({ ...st, source: u, controller: x.controller });
    }
    return out;
  };
  return staticsMemo?.game === game ? (staticsMemo.landAnim ??= read()) : read();
};
function landAnimator(game, o) {
  if (!/\bLand\b/.test(game.card(o.card)?.type || '')) return null;
  for (const st of landAnimators(game)) if (st.controller === o.controller && new RegExp(`\\b${st.animateLands.type}\\b`).test(game.card(o.card)?.type || '')) return st.animateLands.as;
  return null;
}
// A permanent's type line with what animates it, for filters (targets-filter.js)
let asking = false; // what an animation depends on ("as long as you control …") reads the plain types
export function animatedLine(game, o, line) {
  if (asking) return line;
  asking = true;
  try {
    // (what animates itself by a condition is never a land: skipping them keeps this cheap)
    const anim = o.temp?.animate || o.animated || o.untilTurn?.find((e) => e.animate)?.animate || (/\bLand\b/.test(line) ? landAnimator(game, o) : yourTurnAnimate(game, o));
    // crewed, or a Spacecraft with enough charge counters (as characteristics has it above)
    if (o.temp?.creature || o.counters?.charge && o.counters.charge >= (scriptPart(game, o, 'station')?.creatureAt ?? Infinity)) line = line.replace(/^((?:Legendary )?(?:Artifact ))?/, (x) => `${x || 'Artifact '}Creature `).replace(/\s+/g, ' ');
    if (!anim) return line;
    const c = { type: line };
    animated(c, anim, new Set());
    return c.type;
  } finally { asking = false; }
}
// "This creature's power and toughness are each equal to the number of lands you control." (Druid Class), by the printed types
const landsPt = (game, o) => { const n = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && /\bLand\b/.test(typeLineOf(game, x)); }).length; return [n, n]; };
function animated(c, anim, keywords) {
  let [main, sub = ''] = c.type.split(/\s*—\s*/);
  if (anim.artifact && !/\bArtifact\b/.test(main)) main = main.replace(/^((?:Legendary |Snow |Basic )*)/, '$1Artifact ');
  if (anim.main) { main = anim.main; sub = ''; } // "becomes a legendary 4/4 red Dragon creature": it stops being what it was
  if (!/\bCreature\b/.test(main)) main = /\bLand\b/.test(main) ? main.replace(/\bLand\b/, 'Land Creature') : `${main} Creature`;
  for (const t of anim.types || []) if (!new RegExp(`\\b${t}\\b`).test(sub)) sub = `${sub} ${t}`.trim();
  c.type = sub ? `${main} — ${sub}` : main;
  c.creature = true;
  if (anim.colors) c.colors = [...anim.colors];
  for (const k of anim.keywords || []) keywords.add(k);
}

export const ptOf = (game, o) => { const c = characteristics(game, o); return { power: c.power, toughness: c.toughness }; };
export const keywordsOf = (game, o) => characteristics(game, o).keywords;
export const hasKeyword = (game, o, k) => keywordsOf(game, o).has(k);
export const isCreature = (game, o) => characteristics(game, o).creature;

// "Until your next turn, prevent all damage target permanent would deal" (Gideon of the Trials):
// o.pacified = { pid, after }, over once that player's next turn begins
export function pacified(game, o) {
  const pc = o?.pacified;
  if (!pc) return false;
  if (game.turn?.active === pc.pid && (game.turn?.number ?? 0) > pc.after) { delete o.pacified; return false; }
  return true;
}

// Why a permanent is what it is right now: each effect on it, in words, with where it came from and how
// long it lasts. Sent with the permanent (view.js `effects`) so the table can show it on the card and in
// its preview. [{ kind, text, from?, until? }]; kind: control · lose · pt · counter · pump · anthem ·
// keyword · type · shield · copy · goad. Counters are listed too (the preview has no badges).
const signed = (n) => (n >= 0 ? `+${n}` : `−${-n}`);
const ptText = ([p, t]) => `${signed(p)}/${signed(t)}`;
const KW_WORDS = { cantblock: "can't block", cantattack: "can't attack", unblockable: "can't be blocked", attackseachcombat: 'attacks each combat if able', noactivate: "its activated abilities can't be activated" };
export const keywordWords = (k) => KW_WORDS[String(k).toLowerCase()] || String(k).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
export function explainEffects(game, o) {
  if (!o || o.zone !== 'battlefield' || o.faceDown) return [];
  const out = [];
  const nameOf = (u) => { const x = u && game.objects.get(u); return x ? game.cardName(x) : null; };
  const who = (id) => game.playerById?.(id)?.name || 'someone';
  const srcOf = (s) => (s.emblem ? `${who(s.controller)}'s emblem${s.emblemFrom ? ` (${s.emblemFrom})` : ''}` : nameOf(s.source));
  // src: the permanent it came from, while that is on the battlefield (the table lights it up)
  const onField = (u) => (u && game.objects.get(u)?.zone === 'battlefield' ? u : null);
  const srcUid = (s) => (s.emblem ? null : onField(s.source));
  const push = (e) => {
    if (e.src === null || e.src === undefined) delete e.src;
    // the same effect from the same place twice (two +1/+1 pumps from one card): one line, ×2
    const same = out.find((x) => x.kind === e.kind && x.text === e.text && x.from === e.from && x.until === e.until);
    if (same) same.times = (same.times || 1) + 1; else out.push(e);
  };
  const next = (pid) => `${who(pid)}'s next turn`;
  // control
  if (o.controller !== o.owner || o.stolen) {
    const st = o.stolen;
    push({ kind: 'control', text: `${who(o.controller)} controls it (owner: ${who(o.owner)})`, ...(st?.link && { from: nameOf(st.link), src: onField(st.link) }), until: st?.until === 'eot' ? 'end of turn' : st?.until?.pid ? `the end of ${next(st.until.pid)}` : st?.link ? `as long as they control ${nameOf(st.link) || 'it'}` : null });
  }
  // copies
  const cp = copyOf(o);
  if (cp) push({ kind: 'copy', text: `A copy of ${cp.name || (cp.token ? cp.token.name : game.cardNameByRef?.(cp.card) || 'another permanent')}`, until: o.temp?.copied ? 'end of turn' : o.untilTurn?.some((e) => e.copied) ? 'your next turn' : null });
  // lost abilities
  if (lostHere(game, o, null)) {
    const aura = (game.zones?.battlefield || []).map((u) => game.objects.get(u)).find((x) => x?.attachedTo === o.uid && losesAbilities(game, x));
    const ut = o.untilTurn?.find((e) => e.loseAll);
  if (o.temp?.switched) push({ kind: 'pt', text: 'Power and toughness switched', until: 'end of turn' });
    push({ kind: 'lose', text: 'Has lost all its abilities', from: aura ? game.cardName(aura) : locked(game, o) ? nameOf(o.lockedBy) : ut?.from || null, src: aura?.uid || (locked(game, o) ? onField(o.lockedBy) : onField(ut?.fromUid)), until: ut ? next(ut.pid) : null });
  }
  const statics = allStatics(game);
  // set P/T and types
  if (o.baseNow && !o.temp?.pt) push({ kind: 'pt', text: `Base power and toughness ${o.baseNow[0]}/${o.baseNow[1]}` });
  if (o.temp?.pt) push({ kind: 'pt', text: `Base power and toughness ${o.temp.pt[0]}/${o.temp.pt[1]}`, until: 'end of turn' });
  const anim = o.temp?.animate || o.animated || o.untilTurn?.find((e) => e.animate)?.animate;
  if (anim) push({ kind: 'type', text: `Is a${anim.pt ? ` ${anim.pt[0]}/${anim.pt[1]}` : ''} creature${anim.keywords?.length ? ` with ${[].concat(anim.keywords).map(keywordWords).join(', ')}` : ''}`, until: o.temp?.animate ? 'end of turn' : o.untilTurn?.find((e) => e.animate) ? next(o.untilTurn.find((e) => e.animate).pid) : null });
  if (o.temp?.creatureType) push({ kind: 'type', text: `Is a ${o.temp.creatureType}`, until: 'end of turn' });
  if (o.temp?.creature) push({ kind: 'type', text: 'Is an artifact creature', until: 'end of turn' });
  for (const t of o.temp?.types || []) push({ kind: 'type', text: `Is also ${/^[AEIOU]/.test(t) ? 'an' : 'a'} ${t}`, until: 'end of turn' });
  for (const s of statics) {
    if (!s.filter && !s.basePt && !s.setType && !s.addSubtype) continue;
    if (s.basePt && matches(game, s.filter, o, s)) push({ kind: 'pt', text: `Base power and toughness ${withAmounts(game, s.basePt, { ...s, subject: o.uid }).join('/')}`, from: srcOf(s), src: srcUid(s) });
    if (s.setType && matches(game, s.filter, o, s)) push({ kind: 'type', text: `Is ${/^[AEIOU]/.test(s.setType) ? 'an' : 'a'} ${s.setType}`, from: srcOf(s), src: srcUid(s) });
    { const sub = s.addSubtype === 'chosen' ? game.objects.get(s.source)?.chosenType : s.addSubtype; if (sub && matches(game, s.filter, o, s)) push({ kind: 'type', text: `Is also ${/^[AEIOU]/.test(sub) ? 'an' : 'a'} ${sub}`, from: srcOf(s), src: srcUid(s) }); }
  }
  // counters (the preview has no badges)
  for (const [k, n] of Object.entries(o.counters || {})) if (n > 0) push({ kind: 'counter', text: `${n} ${k} counter${n === 1 ? '' : 's'}` });
  // P/T changes
  const pumpSrc = [...(o.temp?.from || [])].filter((e) => e.pump);
  for (const pp of o.temp?.pump || []) {
    const i = pumpSrc.findIndex((e) => e.pump[0] === pp[0] && e.pump[1] === pp[1]);
    const got = i >= 0 ? pumpSrc.splice(i, 1)[0] : null;
    push({ kind: 'pump', text: ptText(pp), from: got?.from || null, src: onField(got?.uid), until: 'end of turn' });
  }
  for (const e of o.untilTurn || []) if (e.pump) push({ kind: 'pump', text: ptText(e.pump), from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
  if (characteristics(game, o).creature) for (const e of honed(game)) if (e.attachedTo === o.uid) push({ kind: 'pump', text: ptText([e.counters.hone, 0]), from: game.cardName(e), src: e.uid });
  for (const s of statics) {
    if (!s.anthem || !matches(game, s.filter || 'creature.you', o, s)) continue;
    const [dp, dt] = withAmounts(game, s.anthem, { ...s, subject: o.uid, affected: o.uid });
    if (dp || dt) push({ kind: 'anthem', text: ptText([dp, dt]), from: srcOf(s), src: srcUid(s) });
  }
  // abilities
  const kwSrc = [...(o.temp?.from || [])].filter((e) => e.keyword);
  for (const k of o.temp?.keywords || []) {
    const i = kwSrc.findIndex((e) => String(e.keyword).toLowerCase() === String(k).toLowerCase());
    const got = i >= 0 ? kwSrc.splice(i, 1)[0] : null;
    push({ kind: 'keyword', text: keywordWords(k), keyword: String(k).toLowerCase(), from: got?.from || null, src: onField(got?.uid), until: 'end of turn' });
  }
  for (const k of o.keywordsKept || []) push({ kind: 'keyword', text: keywordWords(k), keyword: String(k).toLowerCase(), until: 'it leaves the battlefield' });
  for (const e of o.untilTurn || []) {
    if (e.keyword) push({ kind: 'keyword', text: keywordWords(e.keyword), keyword: e.keyword, from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
    if (e.loseKeyword) push({ kind: 'lose', text: `Loses ${keywordWords(e.loseKeyword)}`, from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
    if (e.cantAttack) push({ kind: 'keyword', text: "can't attack", keyword: 'cantattack', from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
    if (e.cantBlock) push({ kind: 'keyword', text: "can't block", keyword: 'cantblock', from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
    if (e.tripleToOpponents) push({ kind: 'keyword', text: 'deals triple combat damage to opponents', from: e.from || null, src: onField(e.fromUid), until: next(e.pid) });
  }
  for (const k of KEYWORD_WORDS) if (o.counters?.[k] > 0) push({ kind: 'keyword', text: k, keyword: k, from: `a ${k} counter` });
  for (const s of statics) {
    for (const key of ['grant', 'grantAfter']) {
      if (!s[key] || !matches(game, s.filter || 'creature.you', o, s)) continue;
      for (const k of [].concat(s[key])) push({ kind: 'keyword', text: keywordWords(k), keyword: String(k).toLowerCase(), from: srcOf(s), src: srcUid(s) });
    }
    if (s.goad && matches(game, s.filter, o, s)) push({ kind: 'goad', text: `Goaded by ${who(s.controller)}`, from: srcOf(s), src: srcUid(s) });
  }
  if ((game.turn?.stripHexInd || []).some((pid) => pid !== o.controller)) push({ kind: 'lose', text: 'Loses hexproof and indestructible', until: 'end of turn' });
  // shields and riders
  if (o.temp?.shield) push({ kind: 'shield', text: 'All damage dealt to it is prevented', until: 'end of turn' });
  if (o.temp?.regen) push({ kind: 'shield', text: `Regeneration shield${o.temp.regen > 1 ? ` ×${o.temp.regen}` : ''}`, until: 'end of turn' });
  if (o.temp?.exileIfDies) push({ kind: 'shield', text: "Exiled instead if it would die", until: 'end of turn' });
  if (o.temp?.noCombatDamage) push({ kind: 'shield', text: 'Deals no combat damage', until: 'end of turn' });
  return out;
}
