// Filters: which objects or players a script's words mean. A filter is a dot-separated string, read
// left to right: a kind, then qualifiers that must all hold.
//
//   kinds:      either of two: artifact|enchantment, creature|planeswalker ·
//               any (creature, player or planeswalker) · player · opponent · creature · permanent ·
//               planeswalker · land · artifact · enchantment · spell · card (in a graveyard)
//   qualifiers: you / notYou (controlled by the source's controller, or not) · other (not the source) ·
//               attacking · attackedThisTurn · tapped · untapped · withCounter · basic · yourGraveyard ·
//               equipped / enchanted (what the source is attached to) ·
//               a colour word (black, white…) · nonX (nonblack, nonland, noncreature, nonAngel) ·
//               a capitalised word is a type or subtype (Knight, Angel, Land) ·
//               token · commander · a keyword (flying, deathtouch…) · powerN / toughN / mvN (N or greater) ·
//               powerLeN / toughLeN / mvLeN (N or less) · mvOdd / mvEven · noCounters · chosenType / notChosenType (the source's chosen creature type)
//
//   matches(game, filter, target, ctx) -> boolean
//     target: an object, or a player id; ctx: { source: uid, controller: pid }
import { abilityCount } from './abilities.js';
import { preconWord } from './effects-precon.js';
import { widenWord } from './effects-widen.js';
import { widen2Word } from './effects-widen2.js';
import { widen4Count } from './effects-widen4.js';
import { widen5Count } from './effects-widen5.js';
import { widen6Count, widen6Word } from './effects-widen6.js';
import { widen7Count, widen7Word } from './effects-widen7.js';
import { widen8Count, widen8Word } from './effects-widen8.js';
import { allColors, widen9Count } from './effects-widen9.js';
import { widen10Word } from './effects-widen10.js';
import { widen11Count } from './effects-widen11.js';
import { widen12Count, widen12Word } from './effects-widen12.js';
import { widen13Count, widen13Word } from './effects-widen13.js';
import { loadedCount, loadedWord } from './effects-loaded.js';
import { playedCount } from './effects-played.js';
import { blighted } from './effects-batch-d.js';
import { landsAreDeserts } from './zones.js';
import { blocksOf } from './util.js';
import { castsOf } from './mana.js';
import { scriptByName } from '../cards/registry.js';
import { animatedLine, copyOf, faceOf, characteristics, KEYWORD_WORDS, devotionTo, allStatics, landLineAs, noLandTypes, oncePerView, scriptOf, hasStatic, holds } from './layers.js';

const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const TYPE_WORDS = ['creature', 'land', 'artifact', 'enchantment', 'planeswalker', 'instant', 'sorcery', 'battle'];

function typeLine(game, o) {
  if (o.faceDown) return 'Creature';
  const line = String(faceOf(game, o).type || '');
  if (o.zone !== 'battlefield') return line;
  if (o.temp?.noTypes) return line.split(' — ')[0]; // "loses all creature types until end of turn"
  // an earthbent land, a crewed Vehicle: a creature too (layers.js)
  return madeLand(game, o, /\bCreature\b/.test(line) ? line : animatedLine(game, o, line));
}
// "Nontoken creatures you control are Forest lands in addition to their other types." (Ashaya). Its own filter reads the types without it.
let readingMade = false;
const landMakers = (game) => oncePerView(game, 'landMakers', () => {
  const out = [];
  for (const u of game.zones?.battlefield || []) {
    const x = game.objects.get(u);
    if (x.faceDown || !hasStatic(game, x, 'addType')) continue;
    for (const st of scriptOf(game, x)?.static || []) if (st.addType === 'Land') out.push({ ...st, source: u, controller: x.controller });
  }
  return out;
});
function madeLand(game, o, line) {
  if (readingMade || /\bLand\b/.test(line)) return line;
  readingMade = true;
  try {
    for (const s of landMakers(game)) if (matches(game, s.filter, o, s)) return `${line.replace(/\s*—|$/, (x) => ` Land${x}`)}${line.includes('—') ? '' : ' —'} ${s.addSubtype}`;
  } finally { readingMade = false; }
  return line;
}
const hasType = (line, word) => new RegExp(`\\b${word}\\b`, 'i').test(line);
// Mana value from the face's cost ({X} counts 0, a hybrid one, {2/W} two)
export const manaValueOf = (game, o) => {
  if (o.faceDown) return 0;
  const cp = o.zone === 'battlefield' && !o.mutate?.top ? copyOf(o) : null; // a copy has the mana value of what it copies
  if (cp ? cp.token && !cp.card : o.token && !o.card) return 0;
  const card = game.card(cp ? cp.card : o.card);
  if (card?.layout === 'meld' && !card.cost) return card.mv || 0; // a melded permanent: its two cards' together
  const cost = o.doors ? o.doors.map((i) => card?.faces?.[i]?.cost || '').join('') : String(card?.faces?.[(cp || o).face || 0]?.cost ?? card?.cost ?? ''); // doors: a Room's unlocked halves
  let n = 0;
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) { const s = m[1]; n += /^\d+$/.test(s) ? Number(s) : s === 'X' ? 0 : s.startsWith('2/') ? 2 : 1; }
  return n;
};
// Inside a filter, characteristics (which run statics, whose filters come back here) are read once:
// a nested look uses the printed face and until-end-of-turn changes only.
let depth = 0;
function live(game, o) {
  if (depth > 0) { const f = faceOf(game, o); const pt = (f.pt || []).map((x) => Number(x) || 0); return { keywords: new Set([...(f.keywords || []), ...(o.temp?.keywords || [])].map((k) => String(k).toLowerCase())), power: pt[0] ?? null, toughness: pt[1] ?? null }; }
  depth++;
  try { return characteristics(game, o); } finally { depth--; }
}
// Changeling counts as every creature type, not as a card type or supertype
const isSubtype = (w) => !/^(Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Battle|Legendary|Basic|Snow|Token|Equipment|Aura|Vehicle)$/.test(w);
const isChangeling = (game, o, line) => !o.temp?.noTypes && hasType(line, 'Creature') && ((faceOf(game, o).keywords || []).some((k) => /^changeling$/i.test(k)) || !!o.temp?.everyType || everyTypeFor(game, o)); // temp.everyType: Mirror Entity
// Do two objects share a creature type? (a changeling, or a creature under Maskwood Nexus, shares every one)
export function sharesCreatureType(game, a, b) {
  if (!a || !b) return false;
  const la = a.zone === 'battlefield' ? characteristics(game, a).type : typeLine(game, a), lb = b.zone === 'battlefield' ? characteristics(game, b).type : typeLine(game, b);
  if (!hasType(la, 'Creature') && !/\bKindred\b/.test(la)) return false;
  if (!hasType(lb, 'Creature') && !/\bKindred\b/.test(lb)) return false;
  const sa = subtypesOf(la.replace(/\bKindred\b/, 'Creature')), sb = subtypesOf(lb.replace(/\bKindred\b/, 'Creature'));
  const ca = isChangeling(game, a, la), cb = isChangeling(game, b, lb);
  if (ca) return cb || sb.length > 0;
  if (cb) return sa.length > 0;
  return sa.some((t) => sb.includes(t));
}
// Maskwood Nexus: "Creatures you control are every creature type. The same is true for creature spells you control and creature
// cards you own that aren't on the battlefield." ({ everyCreatureType: true } on a permanent's script)
export function everyTypeFor(game, o) {
  if (!game?.zones?.battlefield || !o) return false;
  const pid = o.zone === 'battlefield' || o.zone === 'stack' ? o.controller : o.owner;
  return game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.controller === pid && !x.faceDown && !!scriptByName(game.card(x.card)?.name, game.card(x.card))?.everyCreatureType; });
}
const subtypesOf = (line) => (/\bCreature\b/.test(line) ? (line.split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter((w) => w && isSubtype(w)) : []);
const colorsOf = (game, o) => (o.temp?.setColors ? o.temp.setColors : o.faceDown || o.temp?.colorless ? [] : allColors(game, o) ? ['W', 'U', 'B', 'R', 'G'] : faceOf(game, o).colors || []);

// A land's types with what other permanents make of it (Urborg, Blood Moon). Their own filters read the printed types.
const BASIC_LAND = /^(Plains|Island|Swamp|Mountain|Forest|Desert)$/; // (and Desert: Dune Chanter)
let readingLand = false;
function landTypes(game, o, line) {
  if (blighted(o)) line = noLandTypes(line);
  if (readingLand) return line;
  readingLand = true;
  try {
    for (const s of allStatics(game)) {
      if (s.landBecomes && matches(game, s.filter, o, s)) line = landLineAs(line, s.landBecomes);
      else if (s.addSubtype && BASIC_LAND.test(s.addSubtype) && matches(game, s.filter, o, s)) line += ` ${s.addSubtype}`;
    }
  } finally { readingLand = false; }
  return line;
}
const goadLinked = (game, o) => (o.goadLinks || []).some((l) => { const s = game.objects.get(l.src); return s?.zone === 'battlefield' && s.controller === l.pid; }); // Kang, Suspicious Captain
// Creature (and other) types that permanents give: "Other creatures you control are Assassins in addition to their other types", and with
// `offField` "creature spells you control and creature cards you own that aren't on the battlefield" too (Roshan). Their own filters read
// the printed types.
let readingSub = false;
function givenType(game, o, w) {
  if (readingSub || !game.zones?.battlefield || !isSubtype(w)) return false;
  const on = o.zone === 'battlefield', key = on ? 'addSubtype' : 'offField', pid = o.zone === 'stack' ? o.controller : o.owner;
  readingSub = true;
  try {
    const givers = oncePerView(game, `types:${key}`, () => game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x && !x.faceDown && hasStatic(game, x, key)).flatMap((x) => (scriptOf(game, x)?.static || [])
      .filter((s) => s.addSubtype && s[key] && (!s.if || holds(game, s.if, x.uid, x.controller))).map((s) => ({ ...s, source: x.uid, controller: x.controller, type: s.addSubtype === 'chosen' ? x.chosenType : s.addSubtype }))));
    return givers.some((s) => s.type === w && (on ? matches(game, s.filter, o, s) : s.controller === pid && hasType(typeLine(game, o), 'Creature')));
  } finally { readingSub = false; }
}
// Is it a Goblin, wherever it is? Its own types, changeling, and what permanents give it.
const isKind = (game, o, line, w) => hasType(line, w) || (isSubtype(w) && isChangeling(game, o, line)) || givenType(game, o, w);
export const typeWord = (game, o, w) => isKind(game, o, typeLine(game, o), w);
export function matches(game, filter, target, ctx = {}) {
  // "artifact or enchantment or creature.flying": whole filters, any one of them ("target artifact,
  // enchantment, or creature with flying"); '|' shares its qualifiers, ' or ' doesn't
  if (String(filter).includes(' or ')) return String(filter).split(' or ').some((f) => matches(game, f.trim(), target, ctx));
  const [kind, ...quals] = String(filter).split('.');
  // "artifact|enchantment.notYou": either kind, with the same qualifiers
  if (kind.includes('|')) return kind.split('|').some((k) => matches(game, [k, ...quals].join('.'), target, ctx));
  const isPlayer = typeof target === 'string';
  if (isPlayer) {
    const p = game.playerById(target);
    if (!p || p.lost) return false;
    if (!['any', 'player', 'opponent'].includes(kind)) return false;
    if (kind === 'opponent' && target === ctx.controller) return false;
    for (const q of quals) {
      if (q === 'you' && target !== ctx.controller) return false;
      if (q === 'notYou' && target === ctx.controller) return false;
      if (q === 'notEventPlayer' && target === (ctx.event?.pid ?? ctx.event?.player)) return false; // "another target player" (The Lord of Pain)
    }
    return true;
  }
  const o = target;
  if (!o) return false;
  const line = typeLine(game, o);
  switch (kind) {
    case 'any': if (o.zone !== 'battlefield' || !(hasType(line, 'Creature') || hasType(line, 'Planeswalker'))) return false; break;
    case 'player': case 'opponent': return false;
    case 'permanent': if (o.zone !== 'battlefield') return false; break;
    // 'spell.ability': an activated or triggered ability on the stack (Sublime Epiphany); 'spell.orAbility': either
    case 'spell': if (o.zone !== 'stack' || (!quals.includes('orAbility') && !o.ability !== !quals.includes('ability'))) return false; break;
    case 'card': if (o.zone !== 'graveyard') return false; break;
    case 'exiled': if (o.zone !== 'exile') return false; break; // a card in exile (borrowed.js: "creature cards exiled with it")
    default:
      // a subtype as the kind ('creature|Vehicle': "target creature or Vehicle")
      if (!TYPE_WORDS.includes(kind) && !/^(Vehicle|Equipment|Aura|Spacecraft)$/.test(kind)) return false;
      if (o.zone !== 'battlefield' || !hasType(line, kind)) return false;
  }
  for (const q of quals) {
    if (q === 'ability' || q === 'orAbility') continue;
    if (q === 'oneTarget') { if ([o.targets, ...(o.modeTargets || [])].flat().filter((t, i, all) => t != null && all.indexOf(t) === i).length !== 1) return false; continue; } // "with a single target" (Bolt Bend)
    if (q === 'you') { if (o.controller !== ctx.controller) return false; continue; }
    if (q === 'notYou') { if (o.controller === ctx.controller) return false; continue; }
    // "target creature defending player controls" (Master of Diversion): the player the source is attacking (or whose
    // planeswalker or battle it attacks); an opponent when it isn't attacking
    if (q === 'defending') {
      const src = ctx.source && game.objects?.get(ctx.source);
      const perm = src?.attackPerm && game.objects.get(src.attackPerm);
      const d = perm ? (perm.protector ?? perm.controller) : src?.attacking;
      if (d ? o.controller !== d : o.controller === ctx.controller) return false;
      continue;
    }
    if (q === 'other') { if (o.uid === ctx.source) return false; continue; }
    if (q === 'youOwn') { if (o.owner !== ctx.controller) return false; continue; } // "another target permanent you own" (Aminatou)
    if (q === 'self') { if (o.uid !== ctx.source) return false; continue; }
    // "target creature defending player controls": the player the attack event names
    if (q === 'defending') { const d = ctx.event?.defender ?? ctx.event?.player; if (!d || o.controller !== d) return false; continue; }
    if (q === 'attacking') { if (!o.attacking) return false; continue; }
    { const mc = /^mvLeYour([A-Z][a-z]+)$/.exec(q); if (mc) { const n = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === ctx.controller && hasType(typeLine(game, x), mc[1]); }).length; if (manaValueOf(game, o) > n) return false; continue; } } // "with mana value less than or equal to the number of Vampires you control"
    if (q === 'sharesTypeWithSource') { const src = game.objects.get(ctx.source); if (!src || src.uid === o.uid || !sharesCreatureType(game, src, o)) return false; continue; } // "that shares a creature type with it" (Titan of Littjara)
    if (q === 'powerEqTough') { const c = live(game, o); if ((c.power ?? 0) !== (c.toughness ?? 0)) return false; continue; } // "with power equal to its toughness"
    if (q === 'attackingYou') { if (!o.attacking || o.attacking !== ctx.controller) return false; continue; } // "creatures attacking you" (Arachnogenesis)
    if (q === 'unblocked') { if (!o.attacking || o.blocked || !(['damage', 'endCombat'].includes(game.turn?.step) || (game.turn?.step === 'blockers' && game.combat?.blocksDone?.includes(o.attacking)))) return false; continue; } // ninjutsu: blockers are declared and none blocks it
    if (q === 'attackedThisTurn') { if (!o.temp?.attacked) return false; continue; }
    if (q === 'tapped') { if (!o.tapped) return false; continue; }
    if (q === 'untapped') { if (o.tapped) return false; continue; }
    if (q === 'equipped' || q === 'enchanted') { if (game.objects.get(ctx.source)?.attachedTo !== o.uid) return false; continue; }
    // "target equipped creature": any Equipment (or Aura) attached to it
    if (q === 'notEnchanted') { if (game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.attachedTo === o.uid && hasType(characteristics(game, x).type, 'Aura'); })) return false; continue; } // "that aren't enchanted" (Winds of Rath)
    if (q === 'isEnchantedOther') { if (!game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.attachedTo === o.uid && u !== ctx.source && hasType(characteristics(game, x).type, 'Aura'); })) return false; continue; } // "Enchant creature with another Aura attached to it" (Daybreak Coronet)
    if (q === 'hasForetell') { if (!(game.card(o.card)?.keywords || []).some((k) => /^foretell$/i.test(k))) return false; continue; } // "card with foretell" (Niko Defies Destiny)
    if (q === 'basePowerOne') { if (Number((faceOf(game, o).pt || [])[0]) !== 1) return false; continue; } // "with base power 1" (Rapid Augmenter)
    if (q === 'twoTypes') { const t = game.card(o.card)?.type || o.token?.types || ''; if ((t.match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Tribal|Land|Planeswalker|Sorcery)\b/g) || []).length < 2) return false; continue; } // "a card with two or more card types" (Rendmaw)
    if (q === 'basePtOne') { const pt = (faceOf(game, o).pt || []).map(Number); if (!(pt[0] === 1 || pt[1] === 1)) return false; continue; } // "with base power or toughness 1" (Sword of the Squeak)
    if (q === 'isEquipped' || q === 'isEnchanted') { const t = q === 'isEquipped' ? 'Equipment' : 'Aura'; if (!game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x?.attachedTo === o.uid && hasType(characteristics(game, x).type, t); })) return false; continue; }
    if (q.startsWith('counter-')) { if (!(o.counters?.[q.slice(8)] > 0)) return false; continue; } // "with a bounty counter on it" (Mathas), "a divinity counter" (Kindred Boon)
    if (q === 'withCounter') { if (!Object.values(o.counters || {}).some((n) => n > 0)) return false; continue; }
    if (q === 'withPlusCounter') { if (!(o.counters?.['+1/+1'] > 0)) return false; continue; }
    if (q === 'withMinusCounter') { if (!(o.counters?.['-1/-1'] > 0)) return false; continue; } // Liliana, Death Wielder
    { const pl = /^ptLe(\d+)$/.exec(q); if (pl) { const c = live(game, o); if (!((c.power ?? 0) <= Number(pl[1]) || (c.toughness ?? 0) <= Number(pl[1]))) return false; continue; } } // "power or toughness 1 or less" (Tetsuko)
    if (q === 'sourceColor') { if (!(live(game, o).colors || []).includes(game.objects.get(ctx.source)?.chosenColor)) return false; continue; } // Heraldic Banner
    { const w = preconWord(game, q, o, ctx) ?? widenWord(game, q, o, ctx) ?? widen2Word(game, q, o) ?? widen6Word(game, q, o, ctx) ?? widen7Word(game, q, o, ctx) ?? widen8Word(game, q, o, ctx) ?? widen10Word(game, q, o) ?? widen12Word(game, q, o, ctx) ?? widen13Word(game, q, o, ctx) ?? loadedWord(game, q, o, ctx); if (w != null) { if (!w) return false; continue; } } // effects-precon.js, effects-widen.js
    if (q === 'ownedByYou') { if (o.owner !== ctx.controller) return false; continue; } // "creature you own" (Sword of Hearth and Home)
    if (q === 'renowned') { if (!o.renowned) return false; continue; }
    if (q === 'monstrous') { if (!o.monstrous) return false; continue; } // "as long as ~ is monstrous"
    if (q === 'blocking') { if (!o.blocking) return false; continue; }
    if (q === 'attackingOrBlocking') { if (!o.attacking && !o.blocking) return false; continue; }
    if (q === 'legendary') { if (!hasType(line, 'Legendary')) return false; continue; } // "target legendary creature card" (Loyal Retainers)
    if (q === 'basic') { if (!hasType(line, 'Basic')) return false; continue; }
    if (q === 'yourGraveyard') { if (o.zone !== 'graveyard' || o.owner !== ctx.controller) return false; continue; }
    if (q === 'eventPlayerYard') { if (o.zone !== 'graveyard' || o.owner !== (ctx.event?.player ?? ctx.event?.pid)) return false; continue; } // "from that player's graveyard"
    if (q === 'opponentsGraveyard') { if (o.zone !== 'graveyard' || o.owner === ctx.controller) return false; continue; } // "in your opponents' graveyards"
    if (COLOR[q]) { if (!colorsOf(game, o).includes(COLOR[q])) return false; continue; }
    if (q === 'nontoken') { if (o.token) return false; continue; } // before non(.+): a token copy of a card has no "Token" in its type line
    const non = /^non(.+)$/.exec(q);
    if (non) {
      const w = non[1];
      if (COLOR[w.toLowerCase()]) { if (colorsOf(game, o).includes(COLOR[w.toLowerCase()])) return false; continue; }
      if (KEYWORD_WORDS.includes(w.toLowerCase())) { if (live(game, o).keywords.has(w.toLowerCase())) return false; continue; } // "without flying": nonflying
      if (hasType(line, w)) return false;
      continue;
    }
    const anyOf = /^any((?:[A-Z][a-z]+-)+[A-Z][a-z]+)$/.exec(q); // "a Wolf or a Werewolf": anyWolf-Werewolf
    if (anyOf) { if (!anyOf[1].split('-').some((w) => hasType(line, w))) return false; continue; }
    { const cs = /^colors([WUBRG]{2,5})$/.exec(q); if (cs) { if (!colorsOf(game, o).some((c) => cs[1].includes(c))) return false; continue; } } // "red or green"
    if (q === 'dealtDamageThisTurn') { if (!(o.damage > 0) && !game.turn?.dmgBy?.[o.uid] && !game.turn?.damagedBy?.[o.uid]?.length) return false; continue; } // "that was dealt damage this turn"
    if (q === 'token') { if (!o.token) return false; continue; }
    if (q === 'plusCounter') { if (!(o.counters?.['+1/+1'] > 0)) return false; continue; } // "with a +1/+1 counter on it"
    if (q === 'mvOdd' || q === 'mvEven') { if ((manaValueOf(game, o) % 2 === 1) !== (q === 'mvOdd')) return false; continue; } // Thanos: "odd or even" (zero is even)
    if (q === 'permanentCard') { if (hasType(line, 'Instant') || hasType(line, 'Sorcery')) return false; continue; }
    if (q === 'instantOrSorcery') { if (!hasType(line, 'Instant') && !hasType(line, 'Sorcery')) return false; continue; }
    if (q === 'commander') { if (!o.isCommander) return false; continue; }
    if (q === 'historic') { if (!hasType(line, 'Legendary') && !hasType(line, 'Artifact') && !hasType(line, 'Saga')) return false; continue; }
    if (q === 'withFreerunning') { if (!(game.card(o.card)?.keywords || []).some((k) => /^freerunning$/i.test(k))) return false; continue; } // Jacob Frye
    if (q === 'withX') { if (!/\{X\}/.test(game.card(o.card)?.cost || '')) return false; continue; } // "a spell with {X} in its mana cost"
    if (q === 'colorless') { if (colorsOf(game, o).length) return false; continue; }
    if (q === 'colored') { if (!colorsOf(game, o).length) return false; continue; } // "one or more colors" (All Is Dust)
    if (q === 'monocolored') { if (colorsOf(game, o).length !== 1) return false; continue; } // Vanishing Verse
    // "… the greatest mana value among creatures and planeswalkers they control" (Soul Shatter): ties all count
    if (q === 'greatestMvCP') {
      const kin = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x?.controller === o.controller && /\b(Creature|Planeswalker)\b/.test(characteristics(game, x).type));
      if (manaValueOf(game, o) < Math.max(...kin.map((x) => manaValueOf(game, x)))) return false;
      continue;
    }
    if (q === 'multicolored') { if (colorsOf(game, o).length < 2) return false; continue; } // "target multicolored card" (Jared Carthalion)
    if (q === 'blockedWithLegend') { if (!game.turn?.blockedWithLegend?.[o.uid]) return false; continue; } // You Cannot Pass!
    if (q === 'notCommander') { if (o.isCommander) return false; continue; }
    // mentor: "target attacking creature with lesser power" (than the source)
    if (q === 'lessPower') { const s = game.objects.get(ctx.source); if (!s || s.zone !== 'battlefield' || !((live(game, o).power ?? 0) < (live(game, s).power ?? 0))) return false; continue; }
    // "with mana value less than or equal to that spell's mana value" (Hammerhead Tyrant): the cast spell in ctx.event
    if (q === 'mvLeEvent') { const sp = game.objects.get(ctx.event?.uid); if (sp && manaValueOf(game, o) > manaValueOf(game, sp)) return false; continue; }
    // "with lesser mana value" than the permanent the event names (Scrap Trawler: the artifact that went to a graveyard)
    if (q === 'mvLeSourcePower') { const src = game.objects.get(ctx.source); if (!src || manaValueOf(game, o) > (live(game, src).power ?? 0)) return false; continue; } // Winter Soldier, Reborn Avenger
    if (q === 'mvLtEvent') { const e = ctx.event; if (!e?.card || manaValueOf(game, o) >= manaValueOf(game, { card: e.card, face: e.face || 0 })) return false; continue; }
    if (q === 'goaded') { if (!(o.goadedBy?.length || allStatics(game).some((x) => x.goad && matches(game, x.filter, o, x)) || goadLinked(game, o))) return false; continue; } // "a goaded creature": read from the statics, since a static may ask while the creature is being worked out (Bothersome Quasit)
    if (q === 'enteredThisTurn') { if (o.enteredTurn !== (game.turn?.number ?? 0)) return false; continue; } // "that entered this turn"
    if (KEYWORD_WORDS.includes(q)) { if (!live(game, o).keywords.has(q)) return false; continue; }
    const pw = /^power(\d+)$/.exec(q);
    if (pw) { if (!((live(game, o).power ?? 0) >= Number(pw[1]))) return false; continue; }
    // powerLe2, tough4 (4 or greater), toughLe2, mv4 (mana value 4 or greater), mvLe3, noCounters
    const st = /^(power|tough|mv)(Le|Eq)?(\d+)$/.exec(q);
    if (st) {
      const c = st[1] === 'mv' ? null : live(game, o);
      const v = st[1] === 'mv' ? manaValueOf(game, o) : st[1] === 'power' ? c.power ?? 0 : c.toughness ?? 0;
      if (st[2] === 'Eq' ? v !== Number(st[3]) : st[2] ? v > Number(st[3]) : v < Number(st[3])) return false; // mvEq2: exactly (Spell Snare)
      continue;
    }
    // "of the chosen type": the source's chosen creature type (Herald's Horn, Patchwork Banner; a spell's
    // own choice, Kindred Dominance); notChosenType: "that aren't of the chosen type"
    if (q === 'chosenType' || q === 'notChosenType') {
      const t = game.objects.get(ctx.stackUid)?.chosenType || game.objects.get(ctx.source)?.chosenType;
      const is = !!t && (hasType(line, t) || isChangeling(game, o, line));
      if (is !== (q === 'chosenType')) return false;
      continue;
    }
    // "a creature with the least power among creatures they control" (Witch-king)
    if (q === 'mvLeTheirYard') { if (manaValueOf(game, o) > (game.zones.byPlayer[o.controller]?.graveyard?.length || 0)) return false; continue; } // Drown in the Loch
    if (q === 'tougherThanPower') { const c = characteristics(game, o); if (!((c.toughness ?? 0) > (c.power ?? 0))) return false; continue; } // "with toughness greater than its power" (Bedrock Tortoise)
    if (q === 'onCreature') { const h = o.attachedTo && game.objects.get(o.attachedTo); if (!h || h.zone !== 'battlefield' || !hasType(typeLine(game, h), 'Creature')) return false; continue; } // "Aura you control that's attached to a creature" (Sage's Reverie)
    if (q === 'onYourCreature') { const h = o.attachedTo && game.objects.get(o.attachedTo); if (!h || h.controller !== ctx.controller || !hasType(typeLine(game, h), 'Creature')) return false; continue; } // Halvar
    if (q === 'equippedByHost') { const h = game.objects.get(ctx.source)?.attachedTo; if (!h || !game.objects.get(h) || !hasType(typeLine(game, game.objects.get(h)), 'Equipment') || game.objects.get(h).attachedTo !== o.uid) return false; continue; } // the Runes, on an Equipment
    if (q === 'leastPower') { const ps = game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === o.controller && hasType(typeLine(game, x), 'Creature')).map((x) => live(game, x).power ?? 0); if ((live(game, o).power ?? 0) > Math.min(...ps)) return false; continue; }
    // "the greatest power among creatures that player controls" (Professor Onyx): among its controller's
    // (one that just died: among those it was with, the ones that died beside it included)
    if (q === 'greatestPower') { const ps = [...game.zones.battlefield.map((u) => game.objects.get(u)), ...(game.zones.battlefield.includes(o.uid) ? [] : [...(game.leftNow?.values() || [])].map((ev) => ev.snap).filter(Boolean))].filter((x) => x.controller === o.controller && hasType(typeLine(game, x), 'Creature')).map((x) => live(game, x).power ?? 0); if ((live(game, o).power ?? 0) < Math.max(...ps)) return false; continue; }
    if (q === 'colored') { if (!colorsOf(game, o).length && !(live(game, o).colors || []).length) return false; continue; } // "that's one or more colors"
    if (q === 'noCounters') { if (Object.values(o.counters || {}).some((n) => n > 0)) return false; continue; }
    if (/^[A-Z]\w*\//.test(q)) { if (!q.split('/').some((t) => isKind(game, o, line, t))) return false; continue; } // "Goblin or Orc"
    if (/^was(Plains|Island|Swamp|Mountain|Forest)$/.test(q)) { if (!hasType(line, q.slice(3))) return false; continue; } // its printed type (Conversion)
    if (BASIC_LAND.test(q) && o.zone === 'battlefield' && hasType(line, 'Land')) { if (!hasType(landTypes(game, o, line), q)) return false; continue; }
    if (q === 'Desert' && o.zone !== 'battlefield' && hasType(line, 'Land') && landsAreDeserts(game, o.owner)) continue; // Dune Chanter: land cards you own
    if (/^[A-Z]/.test(q)) { if (!isKind(game, o, line, q)) return false; continue; }
    if (TYPE_WORDS.includes(q)) { if (!hasType(line, q)) return false; continue; }
    throw new Error(`Unknown filter word "${q}" in ${filter}`);
  }
  return true;
}

// "for each creature you control", "equal to the number of cards in your hand": a count spec ->
// a number. spec: a filter (permanents on the battlefield, or cards in graveyards with the `card` kind),
// 'hand' (cards in the controller's hand) or 'opponents'.
export function countOf(game, spec, ctx = {}) {
  // "that card's power" (Mirkwood Elk): the first target's printed power, wherever it went
  if (spec === 'targetPower') { const o = game.objects.get(ctx.targets?.[0]); const c = o && game.card(o.card); return Math.max(0, parseInt(c?.pt?.[0] ?? c?.power, 10) || 0); }
  if (spec === 'eventObjectCounters') { const o = game.objects.get(ctx.event?.subject ?? ctx.event?.uid); return Object.values(o?.counters || {}).reduce((n, k) => n + k, 0); } // "the number of counters on it" (Spider-Man Noir)
  if (spec === 'eventObjectBlockers') { const it = ctx.event?.subject ?? ctx.event?.uid; return game.zones.battlefield.filter((u) => blocksOf(game.objects.get(u)).includes(it)).length; } // "for each creature blocking it" (She-Hulk)
  if (String(spec).startsWith('played:')) return playedCount(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen5:')) return widen5Count(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen6:')) return widen6Count(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen7:')) return widen7Count(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen8:')) return widen8Count(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen9:')) return widen9Count(game, spec.slice(7), ctx);
  if (String(spec).startsWith('loaded:')) return loadedCount(game, spec.slice(7), ctx);
  if (String(spec).startsWith('widen11:')) return widen11Count(game, spec.slice(8), ctx);
  if (String(spec).startsWith('widen13:')) return widen13Count(game, spec.slice(8), ctx);
  if (String(spec).startsWith('widen12:')) return widen12Count(game, spec.slice(8), ctx);
  if (String(spec).startsWith('widen4:')) return widen4Count(game, spec.slice(7), ctx);
  if (spec === 'votes') return ctx.votes || 0; // a vote's outcome: the votes this player or permanent got
  // "the number of opponents who voted for a choice you didn't vote for" (ctx.event: the finished vote)
  if (spec === 'disagreedOpponents') {
    const votes = ctx.event?.votes || [];
    const mine = new Set(votes.filter(([p]) => p === ctx.controller).map(([, x]) => x));
    return new Set(votes.filter(([p, x]) => p !== ctx.controller && !mine.has(x)).map(([p]) => p)).size;
  }
  if (String(spec).startsWith('ability:')) return abilityCount(game, spec.slice('ability:'.length), ctx); // abilities.js
  if (spec === 'spellsYouCastThisTurn') return game.turn?.spellsCast?.[ctx.controller] || 0; // Murmuration: "for each spell you've cast this turn"
  if (spec === 'itsAttacks') return game.objects.get(ctx.subject)?.temp?.attacks || 0; // Moraug: "for each time it has attacked this turn"
  if (spec === 'attackedThisTurn') return game.turn?.attackedWith || 0; // Rowdy Research: "each creature that attacked this turn"
  if (spec === 'life') return game.playerById(ctx.controller)?.life || 0; // "equal to your life total"
  if (spec === 'otherToughnessTotal') return game.zones.battlefield.reduce((n, u) => { const o = game.objects.get(u); if (u === ctx.source || o.controller !== ctx.controller) return n; const c = characteristics(game, o); return c.creature ? n + Math.max(0, c.toughness || 0) : n; }, 0); // Towering Titan
  if (spec === 'hand') return game.zones.byPlayer[ctx.controller]?.hand?.length || 0;
  if (spec === 'dungeonsDone') return new Set(game.playerById(ctx.controller)?.dungeonsDone || []).size; // "for each differently named dungeon you've completed"

  // X: the value chosen as the spell was cast or the ability activated (or the permanent was cast with)
  if (spec === 'X') { const st = game.objects.get(ctx.stackUid); return (st?.x ?? game.objects.get(ctx.source)?.x) || 0; }
  // "for each +1/+1 counter on ~": its counters, or as it last existed (a dies trigger's event)
  // "the greatest power among creatures you control" (Rishkar's Expertise): 'greatestPower:<filter>'
  // "X is the greatest power among creatures they control" (Inscription of Abundance): the target player's
  if (spec === 'greatestPowerTargetPlayer') {
    const t = (ctx.targets || []).find((x) => game.playerById?.(x));
    return Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === t && /\bCreature\b/.test(characteristics(game, o).type)).map((o) => characteristics(game, o).power || 0));
  }
  // "the greatest mana value among artifacts you control" (Pyreswipe Hawk): 'greatestMv:<filter>'
  if (String(spec).startsWith('greatestMv:')) { const f = spec.slice('greatestMv:'.length); return Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => matches(game, f, x, ctx)).map((x) => manaValueOf(game, x))); }
  if (String(spec).startsWith('colorsAmong:')) { const f = spec.slice('colorsAmong:'.length); return new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => matches(game, f, x, ctx)).flatMap((x) => live(game, x).colors || colorsOf(game, x))).size; } // "for each color among permanents you control"
  if (spec === 'party') { // "the number of creatures in your party": the most of Cleric, Rogue, Warrior and Wizard filled, one creature each
    const roles = ['Cleric', 'Rogue', 'Warrior', 'Wizard'];
    const cs = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && characteristics(game, o).creature).map((o) => roles.filter((r) => hasType(characteristics(game, o).type, r) || isChangeling(game, o, characteristics(game, o).type)));
    const seen = {}, list = cs.filter((rs) => rs.length && (seen[rs.join()] = (seen[rs.join()] || 0) + 1) <= 4); // four of a kind are enough
    const best = (i, used) => (used.size === 4 || i >= list.length ? used.size : Math.max(best(i + 1, used), ...list[i].filter((r) => !used.has(r)).map((r) => best(i + 1, new Set([...used, r])))));
    return best(0, new Set());
  }
  if (String(spec).startsWith('targetGrave:')) { // "the number of creature cards in target player's graveyard" (Corpse Augur)
    const kind = spec.slice('targetGrave:'.length), pid = (ctx.targets || []).find((t) => game.playerById?.(t));
    const ok = (c) => !kind || (kind === 'instant and sorcery' ? /\b(Instant|Sorcery)\b/.test(c?.type || '') : new RegExp(`\\b${kind[0].toUpperCase()}${kind.slice(1)}\\b`).test(c?.type || ''));
    return pid ? (game.zones.byPlayer[pid]?.graveyard || []).filter((u) => ok(game.card(game.objects.get(u)?.card))).length : 0;
  }
  if (spec === 'additionalPaid') return game.objects.get(ctx.stackUid)?.additionalPaid ? 1 : 0; // "If this spell's additional cost was paid" (Voltage Surge)
  if (spec === 'graveyardTypes') { const k = new Set(); for (const u of game.zones.byPlayer[ctx.controller]?.graveyard || []) for (const t of (game.card(game.objects.get(u)?.card)?.type || '').match(/\b(Artifact|Battle|Creature|Enchantment|Instant|Kindred|Land|Planeswalker|Sorcery)\b/g) || []) k.add(t); return k.size; } // Ursine Monstrosity
  if (spec === 'selfPowerWas') { const st = game.objects.get(ctx.stackUid); return st?.powerWas ?? Math.max(0, game.objects.get(ctx.source)?.zone === 'battlefield' ? live(game, game.objects.get(ctx.source)).power || 0 : 0); } // sacrificed as the cost
  if (spec === 'foretoldInExile') { let n = 0; for (const x of game.objects.values()) if (x.zone === 'exile' && x.foretold != null && x.owner === ctx.controller) n += 1; return n; } // Niko Defies Destiny
  if (spec === 'countersRemoved') return game.objects.get(ctx.stackUid)?.countersRemoved || 0; // "Remove all … counters" as the cost
  if (spec === 'discardedMv') return game.objects.get(ctx.stackUid)?.discardedMv || 0; // the card discarded to pay for the ability
  if (spec === 'greatestPowerGrave') return Math.max(0, ...(game.zones.byPlayer[ctx.controller]?.graveyard || []).map((u) => game.objects.get(u)).filter((x) => x && /\bCreature\b/.test(game.card(x.card)?.type || '')).map((x) => Number(game.card(x.card)?.pt?.[0]) || 0)); // Carrion Grub
  if (String(spec).startsWith('greatestPower:')) {
    const f = spec.slice('greatestPower:'.length);
    return Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => matches(game, f, x, ctx)).map((x) => live(game, x).power || 0));
  }
  // "the sacrificed creature's power" (Greater Good): what paid for the ability or spell, as it last was
  if (String(spec).startsWith('sacrificed:')) {
    const k = spec.slice('sacrificed:'.length);
    return Math.max(0, (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((n, x) => n + (x[k] || 0), 0));
  }
  // "that permanent's mana value" (Feed the Swarm): the target, as it last was
  if (spec === 'targetToughness') { const o = game.objects.get((ctx.targets || [])[0]); return o?.zone === 'battlefield' ? Math.max(0, live(game, o).toughness || 0) : 0; } // "life equal to its toughness" (before it's destroyed)
  if (spec === 'targetMv') { const t = (ctx.targets || [])[0]; const o = t && game.objects.get(t); return o ? manaValueOf(game, o) : ctx.targetMvs?.[0] ?? 0; }
  // "for each Equipment attached to it" (Bruenor): what is attached to the creature being pumped (ctx.subject)
  if (String(spec).startsWith('attachedToIt:')) {
    const kinds = spec.slice('attachedToIt:'.length).split('/');
    const it = ctx.subject ?? ctx.source; // its own trigger: "for each Equipment attached to it" (Catti-brie)
    return game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return it && x.attachedTo === it && kinds.some((k) => hasType(typeLine(game, x), k)); }).length;
  }
  if (String(spec).startsWith('selfCounters:')) {
    const kind = spec.slice('selfCounters:'.length);
    const src = game.objects.get(ctx.source);
    return (src?.zone === 'battlefield' ? src.counters?.[kind] : (ctx.event?.counters || ctx.event?.snap?.counters || game.objects.get(ctx.stackUid)?.countersWere)?.[kind]) || 0; // countersWere: sacrificed to pay for this (Blast Zone)
  }
  if (spec === 'instantSorceryCastThisTurn') return game.turn?.instantSorceryCast?.[ctx.controller] || 0; // Ral, Leyline Prodigy
  if (spec === 'destroyedThisWay') return game.lastDestroyed?.length || 0; // "for each permanent destroyed this way" (effects.js destroyAll)
  if (spec === 'lifeGainedThisTurn') { const p = game.playerById(ctx.controller); return p ? (p.lifeGainedThisTurn || 0) + Math.max(0, p.lastLife != null ? p.life - p.lastLife : 0) : 0; } // (+ what was gained since the last check: Fortifying Draught) // "the amount of life you gained this turn"
  // "its power" in a leaves-the-battlefield trigger: as it last was
  if (spec === 'eventPower') { const s = ctx.event?.snap; return s ? Math.max(0, characteristics(game, s).power ?? 0) : 0; }
  if (spec === 'eventToughness') { const s = ctx.event?.snap; return s ? Math.max(0, characteristics(game, s).toughness ?? 0) : 0; }
  if (spec === 'paidX') return game.objects.get(ctx.stackUid)?.resolving?.paidX || 0; // "pay {X}… If you do, draw X cards"
  // amass "When you do": the amassed Army's power (Foray of Orcs, Grishnákh)
  if (spec === 'armyPower') { const u = game.objects.get(ctx.stackUid)?.amassed; const a = u && game.objects.get(u); return a?.zone === 'battlefield' ? Math.max(0, live(game, a).power || 0) : 0; }
  if (spec === 'sacrificedPower') return Math.max(0, (game.objects.get(ctx.stackUid)?.sacrificed || []).reduce((n, x) => n + (x.power || 0), 0)); // "the sacrificed creature's power" (Ob Nixilis of the Black Oath's emblem)
  if (spec === 'sacrificedCount') return (game.objects.get(ctx.stackUid)?.sacrificed || []).length; // "for each creature sacrificed this way"
  if (spec === 'sacrificedLegendary') return (game.objects.get(ctx.stackUid)?.sacrificed || []).some((x) => x.legendary) ? 1 : 0;
  // "that spell's mana value" (Saruman): the spell a cast trigger is about
  if (spec === 'eventMv') { const s = game.objects.get(ctx.event?.uid); return s ? manaValueOf(game, s) : 0; }
  // "the number of instant and sorcery cards in that player's graveyard" (The Mouth of Sauron): the target player's
  if (spec === 'targetGraveyardSpells') { const t = (ctx.targets || []).find((x) => game.playerById(x)); return t ? (game.zones.byPlayer[t]?.graveyard || []).filter((u) => /\b(Instant|Sorcery)\b/.test(typeLine(game, game.objects.get(u)))).length : 0; }
  // "Target opponent loses 2 life for each creature card in their graveyard" (Liliana, Death Mage −7)
  if (spec === 'targetGraveyardCreatures') { const t = (ctx.targets || []).find((x) => game.playerById(x)); return t ? (game.zones.byPlayer[t]?.graveyard || []).filter((u) => /\bCreature\b/.test(typeLine(game, game.objects.get(u)))).length : 0; }
  // "for each artifact that player controls" (Cavern-Hoard Dragon): the player the event is about
  if (spec === 'eventPlayerArtifacts') { const pid = ctx.event?.player; return game.zones.battlefield.filter((u) => { const o = game.objects.get(u); return o.controller === pid && hasType(typeLine(game, o), 'Artifact'); }).length; }
  // "equal to the damage dealt to target opponent this turn" (Knollspine Dragon)
  if (spec === 'targetDamageThisTurn') { const t = (ctx.targets || []).find((x) => game.playerById(x)); return t ? game.playerById(t).damageThisTurn || 0 : 0; }
  if (spec === 'flashback') return game.objects.get(ctx.stackUid)?.flashback ? 1 : 0; // "If this spell was cast from a graveyard"
  if (spec === 'selfToughness') { const s = game.objects.get(ctx.source); return s?.zone === 'battlefield' ? Math.max(0, live(game, s).toughness || 0) : 0; }
  if (spec === 'selfPower') { const s = game.objects.get(ctx.source); return s?.zone === 'battlefield' ? Math.max(0, live(game, s).power || 0) : 0; } // "equal to its power"
  if (spec === 'webSlungMv') { const s = game.objects.get(ctx.source); return s?.webSlung?.mv || 0; } // "the mana value of the returned creature"
  if (String(spec).startsWith('handShortOf:')) return Math.max(0, Number(spec.slice('handShortOf:'.length)) - (game.zones.byPlayer[ctx.controller]?.hand?.length || 0)); // "draw cards equal to the difference"
  if (spec === 'isMonarch') return game.monarch === ctx.controller ? 1 : 0;
  // Shared Animosity: the other attackers sharing a creature type with the creature the event is about
  if (spec === 'snowSpent') return game.objects.get(ctx.stackUid)?.snowSpent || game.objects.get(ctx.source)?.snowSpent || 0; // Graven Lore
  if (spec === 'eventPowerDiff') { const s = game.objects.get(ctx.source), x = ctx.event?.snap; return s && x ? Math.max(0, (characteristics(game, x).power || 0) - (characteristics(game, s).power || 0)) : 0; } // Drizzt Do'Urden
  // "the greatest number of creatures you control that have a creature type in common" (Skemfar Shadowsage)
  if (spec === 'mostSharedType') {
    const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller && hasType(characteristics(game, o).type, 'Creature'));
    const n = new Map(); let all = 0;
    for (const o of mine) { const line = characteristics(game, o).type; if (isChangeling(game, o, line)) all++; else for (const t of subtypesOf(line)) n.set(t, (n.get(t) || 0) + 1); }
    return all + Math.max(0, ...n.values());
  }
  // "each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it" (Coat of
  // Arms): read from the type lines without the statics, as this is asked while they are worked out
  if (spec === 'sharesTypeWithIt') {
    const me = game.objects.get(ctx.subject);
    if (!me) return 0;
    const line = typeLine(game, me), any = isChangeling(game, me, line), subs = subtypesOf(line);
    if (!any && !subs.length) return 0;
    return game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== me.uid && hasType(typeLine(game, x), 'Creature')).filter((x) => { const l = typeLine(game, x), o = isChangeling(game, x, l), t = subtypesOf(l); return (any && (o || t.length)) || (o && subs.length) || t.some((w) => subs.includes(w)); }).length;
  }
  if (spec === 'sharedTypeAttackers') {
    const me = game.objects.get(ctx.event?.uid);
    if (!me) return 0;
    const subs = (x) => (typeLine(game, x).split(/\s+[—-]\s+/)[1] || '').split(/\s+/).filter(Boolean);
    const mine = subs(me);
    return game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.uid !== me.uid && x.attacking && subs(x).some((t) => mine.includes(t))).length;
  }
  if (spec === 'cardsInHands') return game.players.filter((p) => !p.lost).reduce((n, p) => n + (game.zones.byPlayer[p.id]?.hand.length || 0), 0); // "the total number of cards in all players' hands"
  // "that creature's power" before it's destroyed (Azog); "if you controlled that creature"
  if (spec === 'targetLivePower') { const o = game.objects.get(ctx.targets?.[0]); return o?.zone === 'battlefield' ? Math.max(0, live(game, o).power || 0) : 0; }
  if (spec === 'targetYours') { const o = game.objects.get(ctx.targets?.[0]); return o?.zone === 'battlefield' && o.controller === ctx.controller ? 1 : 0; }
  if (spec === 'lastRoll') return game.lastRoll?.result || 0; // "equal to the result" (effects.js rollDie)
  if (spec === 'otherRoll') return game.lastRoll?.other || 0; // "the other result" of two dice (the Endeavors: effects-lanec.js)
  if (spec === 'rollAdded') return game.lastRoll?.added || 0; // what a roll added (Song of Inspiration: their total mana value)
  if (spec === 'eventN') return ctx.event?.n || 0; // "that many": the trigger's count (cards discarded)
  if (spec === 'cardsDrawnThisTurn') return game.turn?.drawn?.[ctx.controller] || 0; // "for each card you've drawn this turn" (Niko Aris)
  if (spec === 'castCommanderCasts') { const o = game.objects.get(ctx.event?.uid); return o?.isCommander ? castsOf(game, o) : game.playerById(ctx.controller)?.commanderCasts || 0; } // Study Hall: the commander just cast, not both partners
  if (spec === 'commanderCasts') return game.playerById(ctx.controller)?.commanderCasts || 0; // "the number of times it's been cast from the command zone"
  // "a card for each tapped creature target player controls" (Tamiyo, the Moon Sage)
  if (spec === 'targetPlayerTappedCreatures') { const t = (ctx.targets || []).find((x) => typeof x === 'string' && game.playerById(x)); return t ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === t && o.tapped && live(game, o).creature).length : 0; }
  if (spec === 'opponents') return game.players.filter((p) => !p.lost && p.id !== ctx.controller).length;
  if (spec === 'nontokenDiedThisTurn') return game.turn?.nontokenDied || 0; // Gadrak: "each nontoken creature that died this turn"
  // "the greatest mana value among permanents you control" (Will of the Temur)
  if (spec === 'greatestMvYou') return Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === ctx.controller).map((o) => manaValueOf(game, o)));
  if (spec === 'yourFallenThisTurn') { const t = game.turn?.number ?? 0; return (game.zones.byPlayer[ctx.controller]?.graveyard || []).filter((u) => { const o = game.objects.get(u); return o?.fellTurn === t && /\bCreature\b/.test(String(game.card(o.card)?.type || '')); }).length; } // Caller of the Claw: nontoken creatures put into your graveyard from the battlefield this turn
  if (spec === 'creaturesDiedThisTurn') return game.turn?.creaturesDied || 0; // "the number of creatures that died this turn"
  if (spec === 'tokensMadeThisTurn') return game.turn?.tokensMade?.[ctx.controller] || 0; // "the number of tokens you created this turn"
  // "the number of differently named tokens you control" (Neriv)
  if (spec === 'differentTokenNames') return new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.token && o.controller === ctx.controller).map((o) => game.cardName(o))).size;
  // "equal to the number of creatures target player controls" (Will of the Mardu)
  if (spec === 'targetPlayerCreatures') { const t = (ctx.targets || []).find((x) => typeof x === 'string' && game.playerById(x)); return t ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o.controller === t && live(game, o).creature).length : 0; }
  // how many times the spell (or the permanent it became) was kicked
  // Converge: the colors of mana spent to cast the spell (or the permanent it became)
  // Prossh: "X is the amount of mana spent to cast it"; Hydroid Krasis: "half X, rounded down" (a cast trigger's spell)
  if (spec === 'eventManaSpent') return game.objects.get(ctx.event?.uid)?.manaSpent || 0;
  if (spec === 'eventHalfX') return Math.floor((game.objects.get(ctx.event?.uid)?.x || 0) / 2);
  // "equal to your devotion to red" ('devotion:R', 'devotion:WB')
  if (String(spec).startsWith('devotion:')) return devotionTo(game, ctx.controller, spec.slice('devotion:'.length).split(''));
  if (spec === 'colorsSpent') return (game.objects.get(ctx.stackUid)?.colorsSpent ?? game.objects.get(ctx.source)?.colorsSpent) || 0;
  if (spec === 'kicked') return (game.objects.get(ctx.stackUid)?.kicked ?? game.objects.get(ctx.source)?.kicked) || 0;
  let n = 0;
  for (const o of game.objects.values()) if ((o.zone === 'battlefield' || o.zone === 'graveyard') && !o.ability && matches(game, spec, o, ctx)) n++;
  // "gets +1/+1 for each other creature you control" on something else's static (Heroes' Podium, Bravado): "other" than the one that
  // gets it, unless the source is one of them itself (Ancestral Mask's other enchantments), when the count above already left one out
  if (n && ctx.affected && ctx.affected !== ctx.source && typeof spec === 'string' && /\.other(?=\.|$)/.test(spec) && !/[ |]/.test(spec)) {
    const all = spec.replace(/\.other(?=\.|$)/, ''), is = (u) => { const o = game.objects.get(u); return !!o && o.zone === 'battlefield' && matches(game, all, o, ctx); };
    if (is(ctx.affected) && !is(ctx.source)) n--;
  }
  return n;
}
// A value with counts in it ({ forEach: spec, times?, plus? }, anywhere inside arrays and objects) -> numbers.
const NESTED = new Set(['do', 'most', 'each', 'perVoted', 'unvoted', 'emblem', 'script']); // a token's own text counts as it goes too (Urza's Constructs); // an emblem's statics count as they apply (Ellywick Tumblestrum), not as it's made
export function withAmounts(game, v, ctx = {}) {
  if (Array.isArray(v)) return v.map((x) => withAmounts(game, x, ctx));
  if (v && typeof v === 'object') {
    if ('forEach' in v) return countOf(game, v.forEach, ctx) * (v.times ?? 1) + (v.plus || 0);
    // nested effect lists (a vote's outcomes, "you may …") are worked out when they run
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, NESTED.has(k) ? x : withAmounts(game, x, ctx)]));
  }
  return v;
}

// Which cards in a hand fit "a noncreature, nonland card", "an artifact or creature card", "a nonland
// card with mana value 3 or less": { types?: any of, non?: none of, colors?: any of, mvLe?, mvGe? }.
export function handCardFits(game, o, spec = {}) {
  if (!o) return false;
  const f = faceOf(game, o);
  const line = String(f.type || '');
  const has = (w) => new RegExp(`\\b${w}\\b`, 'i').test(line);
  if (spec.types?.length && !spec.types.some(has)) return false;
  if (spec.allTypes?.length && !spec.allTypes.every(has)) return false; // "a Vampire creature card"
  if (spec.non?.some(has)) return false;
  if (spec.colors?.length && !spec.colors.some((c) => (f.colors || []).includes(c))) return false;
  const mv = spec.mvLe != null || spec.mvGe != null ? manaValueOf(game, o) : 0;
  if (spec.mvLe != null && mv > spec.mvLe) return false;
  if (spec.mvGe != null && mv < spec.mvGe) return false;
  return true;
}
export function handCardWords(spec = {}) {
  const C = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  const w = [...(spec.non || []).map((t) => `non${t}`), [...(spec.colors || []).map((c) => C[c]), ...(spec.types || []), ...(spec.allTypes?.length ? [spec.allTypes.join(' ').toLowerCase()] : [])].join(' or ')].filter(Boolean).join(', ');
  const mv = spec.mvLe != null ? ` with mana value ${spec.mvLe} or less` : spec.mvGe != null ? ` with mana value ${spec.mvGe} or more` : '';
  return `${w ? `${w} ` : ''}card${mv}`;
}
