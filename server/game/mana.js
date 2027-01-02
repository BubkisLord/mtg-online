// Mana: reading mana costs and mana abilities from card text, and paying a cost from the pool and
// the player's untapped sources (DESIGN.md "Costs, choices and card types").
// Auto-pay taps the sources that leave the most options open: pool mana first, then plain sources
// (basics before duals, lands before creatures), keeping the colours the rest of the hand needs.
import { handOnly } from './effects-widen3.js';
import { blackByLife, tideSlot, manaTimes, mimicked } from './effects-widen5.js';
import { manaTwice } from './effects-widen10.js';
import { anyColorPips, sacOk, tapAlt } from './effects-widen6.js';
import { broodYard } from './effects-widen7.js';
import { evenBarred, handHelp, legendNeeded, tapCounter, wubrgLess } from './effects-widen8.js';
import { greenByLife, lensName } from './effects-widen9.js';
import { byCounters, lessForAll, moreElsewhere, noncreatureSpent, yardOpen, yardPermanents } from './effects-widen11.js';
import { castsFree, sharesImprint } from './effects-widen12.js';
import { castCostProblem, givenOffspring, givenEvoke, energyInstead } from './effects-loaded.js';
import { borrowedMana } from './borrowed.js';
import { castBlocked, partySize } from './abilities.js';
import { copyOf, faceOf, oncePerView, hasKeyword, allStatics, scriptOf, characteristics, lostAbilities, typeLineOf } from './layers.js';
import { matches, countOf, handCardFits, everyTypeFor, manaValueOf, typeWord } from './targets-filter.js';
import { scriptByName } from '../cards/registry.js';
import { KEYWORDS } from '../cards/keywords.js';
import { late } from './loaded-rules.js';
import { GameError } from './errors.js';
import { moveObject, zoneList } from './zones.js';
import { landsAllowed, landsFromSource, staticsOf, castFromTopStatics, lifeGained } from './statics.js';
import { checkIf } from './triggers.js';
import { creatureSpellsBarred } from './effects-precon.js';
import { countersToSpend } from './effects-batch-b.js';
import { sharedOpen, eminenceOf } from './effects-precon2.js';

export const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
const PAIN = /deals (\d+) damage to you/i;
const X_MAX = 99;
const anyOneColor = (n) => (n ? WUBRG.map((c) => Array(n).fill(c)) : []);

// ---------- costs ----------
// '{2}{W/U}{G/P}{X}' -> { generic, x, pips: [{ colors, kind: 'mana' | 'twobrid' | 'phyrexian' | 'snow' }], text }
export function parseCost(str) {
  const out = { generic: 0, x: 0, pips: [], text: str || '' };
  for (const [, raw] of String(str || '').matchAll(/\{([^}]+)\}/g)) {
    const s = raw.toUpperCase();
    if (/^\d+$/.test(s)) out.generic += Number(s);
    else if (s === 'X' || s === 'Y' || s === 'Z') out.x += 1;
    else if (COLORS.includes(s)) out.pips.push({ kind: 'mana', colors: [s] });
    else if (s === 'S') out.pips.push({ kind: 'snow', colors: [] });
    else if (s.includes('/')) {
      const parts = s.split('/');
      const colors = parts.filter((c) => COLORS.includes(c));
      if (parts.includes('P')) out.pips.push({ kind: 'phyrexian', colors });
      else if (parts[0] === '2' && colors.length === 1) out.pips.push({ kind: 'twobrid', colors });
      else if (colors.length) out.pips.push({ kind: 'mana', colors });
    }
    // anything else ({HW}, {½}…) is too rare to charge for
  }
  return out;
}

// "each spell that would cost less than three mana to cast costs three mana to cast" (Trinisphere: cost.atLeast): the generic mana added. What
// convoke and delve pay (helped) isn't a lower cost, so it's told from the cost before them (cost.full).
const toLeast = (cost, x = 0, extraGeneric = 0) => { if (!cost.atLeast) return 0; const b = cost.full || cost; return Math.max(0, cost.atLeast - Math.max(0, b.generic + extraGeneric + b.x * x - (b.less || 0)) - b.pips.length); };
export const genericOf = (cost, x = 0, extraGeneric = 0) => { const add = toLeast(cost, x, extraGeneric), b = cost.full || cost; return add ? Math.max(0, Math.max(0, cost.generic + extraGeneric + cost.x * x - (b.less || 0)) + add - ((cost.less || 0) - (b.less || 0))) : Math.max(0, cost.generic + extraGeneric + cost.x * x - (cost.less || 0)); };
export const costText = (cost, x = 0, extraGeneric = 0) => {
  const n = genericOf(cost, x, extraGeneric);
  const pip = (p) => `{${p.kind === 'snow' ? 'S' : p.kind === 'twobrid' ? `2/${p.colors[0]}` : p.kind === 'phyrexian' ? `${p.colors.join('/')}/P` : (p.shown || p.colors).join('/')}}`;
  const s = (n ? `{${n}}` : '') + cost.pips.map(pip).join('');
  return s || '{0}';
};

// The ways a card can be cast: one per castable face for split, adventure and modal double-faced cards.
export function castFaces(card) {
  if (!card) return [];
  const faces = card.faces || [];
  if (['split', 'adventure', 'modal_dfc', 'prepare'].includes(card.layout) && faces.length > 1) {
    return faces.map((f, i) => ({ face: i, name: f.name, cost: f.cost || '', type: f.type || '' }));
  }
  return [{ face: 0, name: card.name, cost: card.cost ?? faces[0]?.cost ?? '', type: (faces.length > 1 && !['split', 'adventure', 'prepare'].includes(card.layout) && faces[0].type) || card.type || faces[0]?.type || '' }];
}
// One face as it is cast: also the back of a transforming card (disturb, "More Than Meets the Eye")
export const castFace = (card, i) => castFaces(card)[i] || (card?.faces?.[i] ? { face: i, name: card.faces[i].name, cost: '', type: card.faces[i].type || '' } : undefined);
// Where a resolved spell goes instead of the graveyard: an Adventure (cast as its Adventure half) is
// exiled, and its owner may cast the creature later from exile; an Omen is shuffled into its owner's
// library. null: the usual place.
export function afterSpell(game, o) {
  if (o?.shuffleAfter && !o.flashback) return 'library'; // Green Sun's Zenith
  if ((o?.buyback || o?.backToHand) && !o.flashback) return 'hand'; // Buyback: it returns to its owner's hand as it resolves
  const card = !o?.token && game.card(o?.card);
  if (!card || !(o.face > 0) || !['adventure'].includes(card.layout)) return null;
  const type = card.faces?.[o.face]?.type || '';
  if (/\bAdventure\b/.test(type)) return 'exile';
  if (/\bOmen\b/.test(type)) return 'library';
  return null;
}
// A card on an adventure: its owner may cast the creature half from exile.
export const onAdventure = (game, o, pid) => o?.zone === 'exile' && o.adventureBy === pid;
export const isLandType = (type) => /\bLand\b/.test(type || '') && !/\bCreature\b/.test(type || '');
export const isPermanentType = (type) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(type || '');

// The face of a card that is played as a land: a land's own front, else the back of a spell/land card. null: none.
export const landFaceOf = (card, want = null) => { const fs = castFaces(card).filter((f) => isLandType(f.type)); return (fs.find((f) => f.face === want) || (want == null && fs[0]) || null)?.face ?? null; };
// ---------- timing ----------
// Instants and cards with flash can be cast any time you could respond; everything else only at
// sorcery speed: your own turn, a main phase, and an empty stack. Returns why not, or null.
// Playing a land: your own turn, a main phase, an empty stack, and one a turn plus any extra land
// drops (rule 305.2; statics.js). Returns why not, or null. A land put onto the battlefield by an
// effect isn't played.
export function landProblem(game, pid) {
  const t = game.turn;
  if (t?.active !== pid) return 'only on your own turn';
  if (t.step !== 'main1' && t.step !== 'main2') return 'only in one of your main phases';
  if (game.zones.stack.length) return 'only while the stack is empty';
  const n = game.playerById(pid)?.landsPlayed || 0;
  const allowed = landsAllowed(game, pid);
  if (n >= allowed) return allowed === 1 ? 'once a turn, and you have played one' : `${allowed} times a turn, and you have played ${n}`;
  return null;
}

// Where a land is played from: 'hand', or another zone a static allows ('graveyard' with Crucible of
// Worlds, 'libraryTop' with Oracle of Mul Daya). Returns the zone key, or null if this isn't a place
// lands can be played from (exile, a library card that isn't on top, no permission).
// "Mayhem (You may play this card from your graveyard if you discarded it this turn.)" (Oscorp Industries)
const mayhemLand = (game, o) => o.discardedTurn != null && o.discardedTurn === game.turn?.number && /^Mayhem\b/m.test(game.card(o.card)?.text || '');
export function landPlayFrom(game, pid, o) {
  // impulse draw (a card of anyone's: Fiend of the Shadows), an adventure; "you may cast spells from among them" is for spells only
  if (o.zone === 'exile') return (!o.playableBy?.castOnly && playableFromExile(game, o, pid)) || onAdventure(game, o, pid) ? 'exile' : null;
  if (o.owner !== pid) return null;
  if (o.zone === 'hand') return 'hand';
  if (o.zone === 'graveyard') return landsFromSource(game, pid, 'graveyard', o) || mayhemLand(game, o) ? 'graveyard' : null;
  if (o.zone === 'library') return game.zones.byPlayer[pid].library[0] === o.uid && landsFromSource(game, pid, 'libraryTop', o) ? 'libraryTop' : null;
  return null;
}

// For the client: lands in my graveyard and on top of my library that I may play (now or later this
// turn). { uid: { now, late, from, via } }
export function landsElsewhereFor(game, pid) {
  const z = game.zones.byPlayer[pid];
  const p = game.playerById(pid);
  if (!z || !p || p.lost || game.phase !== 'playing') return {};
  const out = {};
  const late = landProblem(game, pid);
  const consider = (uid) => {
    const o = game.objects.get(uid);
    const card = game.card(o.card);
    if (!card || landFaceOf(card) == null) return;
    const from = landPlayFrom(game, pid, o);
    if (!from) return;
    out[uid] = { now: !late, late, from, via: from === 'exile' ? 'impulse draw' : !landsFromSource(game, pid, from, game.objects.get(uid)) ? 'mayhem' : ((ls) => (ls.source ? game.cardName(game.objects.get(ls.source)) : ls.name))(landsFromSource(game, pid, from, game.objects.get(uid))) };
  };
  for (const uid of z.graveyard) consider(uid);
  if (z.library[0]) consider(z.library[0]);
  for (const uid of game.zones.exile || []) consider(uid);
  return out;
}
// Defenders still to declare blockers, as combat.js waitingOn has it (not imported: the modules load
// each other). A player away for a minute (turns.js AWAY_MS) isn't waited for.
const blocksPending = (game, now = Date.now()) => (game.combat.defenders || []).some((pid) => {
  const p = game.playerById(pid);
  return p && !game.combat.blocksDone.includes(pid) && !p.lost && !(!p.bot && !p.connected && now - (p.disconnectedAt || 0) >= 60000);
});
// Sorcery speed: your own turn, a main phase, an empty stack. Why not, or null.
export function sorceryProblem(game, pid) {
  const t = game.turn;
  return t?.active !== pid ? 'only on your own turn' : t.step !== 'main1' && t.step !== 'main2' ? 'only in one of your main phases' : game.zones.stack.length ? 'only while the stack is empty' : null;
}
export const hasFlash = (card) => (card?.keywords || []).some((k) => /^flash$/i.test(k));
// Split second: while such a spell is on the stack, no spells and no abilities other than mana abilities
export const splitSecond = (game) => (game.zones?.stack || []).some((u) => { const s = game.objects.get(u); return s && !s.ability && !s.faceDown && /^Split second\b/m.test(game.card(s.card)?.text || ''); });

export function timingProblem(game, pid, card, f) {
  if (card && f && splitSecond(game)) return 'once the split second spell has resolved';
  // Blocks are declared before the attacking player gets priority in the declare blockers step (rule
  // 509.1), so the attacker's trick waits until the defenders have chosen. (A defender may still cast
  // while choosing blocks: that prompt is their window, see turns.js pauseAt.)
  if (card && f && pid === game.turn?.active && game.turn.step === 'blockers' && game.combat?.declared && blocksPending(game)) return 'once blockers are declared';
  // "Cast this spell only during the declare attackers step and only if you've been attacked this step."
  // (blocks still to be chosen: that prompt is the defender's window after attacks)
  if (card && f && scriptByName(card.name, card)?.castWhenAttacked && !(['attackers', 'blockers'].includes(game.turn?.step) && game.combat?.declared && game.combat.defenders.includes(pid) && !game.combat.blocksDone.includes(pid))) return "once you've been attacked, in the declare attackers step";
  { const why = card && f && castCostProblem(game, pid, scriptByName(f.name || card.name, card)); if (why) return why; } // effects-loaded.js
  { const cd = card && f && scriptByName(card.name, card)?.castDuring; if (cd && !cd.includes(game.turn?.step)) return cd.length === 1 ? `only during the ${{ blockers: 'declare blockers', attackers: 'declare attackers' }[cd[0]] || cd[0]} step` : 'only during combat'; } // Mirror Match, Cauldron Dance
  // "Each opponent can cast spells only any time they could cast a sorcery." (Teferi, Time Raveler)
  // "Your opponents can't cast noncreature spells." (Narset Transcendent's emblem: { opponentsNoNoncreature })
  if (card && f && !/\bCreature\b/.test(f.type || '') && allStatics(game).some((s) => s.opponentsNoNoncreature && s.controller !== pid)) return "only once no opponent's emblem stops noncreature spells";
  if (card && f && /\b(Creature|Planeswalker)\b/.test(f.type || '') && creatureSpellsBarred(game)) return "once Single Combat's effect ends";
  if (card && f && !/\bCreature\b/.test(f.type || '') && game.turn && game.playerById(pid)?.noNoncreatureTurn === game.turn.number) return 'on a later turn (Ranger-Captain of Eos)';
  if (card && f && castBlocked(game, pid)) return castBlocked(game, pid); // Dragonlord Dromoka (abilities.js)
  { const no = card && f && (legendNeeded(game, pid, f.type) || evenBarred(game, pid, f) || noncreatureSpent(game, pid, f.type)); if (no) return no; } // Urza's Ruinous Blast, Void Winnower
  // "~ has flash as long as you control a Desert." (Colossal Rattlewurm): { flashIf: condition }
  const flashIf = card && f && scriptByName(f.name || card.name, card)?.flashIf;
  // "You can't cast ~ during your first, second, or third turns of the game." (Spider-Man 2099)
  const wait = card && f && scriptByName(f.name || card.name, card)?.notYourFirstTurns;
  if (wait && game.turn?.active === pid && (game.playerById(pid)?.turnsTaken ?? game.turn.number) <= wait) return `only after your first ${wait} turns`;
  const flashy = (flashIf && checkIf(game, flashIf, { controller: pid, source: null })) || card && f && scriptByName(f.name || card.name, card)?.flashThenSacrifice; // Necromancy
  const hush = card && f && allStatics(game).some((s) => s.opponentsSorceryOnly && s.controller !== pid);
  if (!hush && (!card || !f || /\bInstant\b/.test(f.type) || hasFlash(card) || flashy)) return null;
  if (!card || !f) return null;
  if (!hush && game.turn && game.playerById(pid)?.flashTurn === game.turn.number) return null; // Emergence Zone
  // Progenitor's Icon: the next spell of a type this turn (triggers.js uses it up when it's cast)
  if (!hush && (game.turn?.flashNext?.[pid] || []).some((t) => t === '*' || new RegExp(`\\b${t}\\b`).test(f.type || '') || ((card.keywords || []).some((k) => /^changeling$/i.test(k)) && /\bCreature\b/.test(f.type || '')))) return null;
  // "you may cast creature spells as though they had flash" (a static or emblem's `flashFor: 'Creature'`)
  if (!hush && allStatics(game).some((s) => s.flashFor && (s.controller === pid || s.flashAnyPlayer) && !(s.firstEachTurn && game.turn?.creatureCast?.[pid]) && new RegExp(`\\b${s.flashFor}\\b`).test(f.type || '') && !(s.flashColorless && (f.colors || card.colors || []).length) && !(s.flashColor && !(f.colors || card.colors || []).includes(s.flashColor)))) return null;
  const t = game.turn;
  if (t?.active !== pid) return 'only on your own turn';
  if (t.step !== 'main1' && t.step !== 'main2') return 'only in one of your main phases';
  if (game.zones.stack.length) return 'only while the stack is empty';
  return null;
}

// ---------- mana abilities ----------
// "Spend this mana only to cast a creature spell (of the chosen type)", "…an instant or sorcery spell",
// "…a Dragon creature spell", "…Ninja or Turtle spell" -> { alts: [['Dragon', 'Creature'], …], chosen }
// (any one alternative, all its words on the spell's type line); null when it isn't one we read.
const TYPE_WORD = /^(artifact|creature|enchantment|instant|sorcery|planeswalker|legendary|[A-Z][a-z]+)$/;
export function spendOnly(extra) {
  // "…only to foretell a card from your hand or cast an instant or sorcery spell" (Karfell Harbinger): foretell too
  const fore = /^Spend this mana only to foretell a card from your hand or (cast .+)$/.exec(String(extra || '').trim());
  if (fore) { const o = spendOnly(`Spend this mana only to ${fore[1]}`); return o && { ...o, foretell: true }; }
  if (/^Spend this mana only to cast an? \w+ spell or an? \w+ spell\.$/.test(String(extra || '').trim())) extra = extra.replace(/ spell or an? /, ' or '); // "a Dragon spell or an Omen spell"
  // "…, and that spell can't be countered." (Cavern of Souls, Delighted Halfling): sandbox.js marks the spell it paid for
  const safe = /^(Spend this mana only to cast [^,]+), and that spell can't be countered\.$/.exec(String(extra || '').trim());
  if (safe) { const o = spendOnly(`${safe[1]}.`); return o && { ...o, safe: true }; }
  // "… an Assassin spell or a spell that has freerunning, or to activate an ability of an Assassin source." (Brotherhood Headquarters)
  const free = /^Spend this mana only to cast an? ([A-Z][a-z]+) spell or a spell that has freerunning, or to activate an ability of an? \1 source\.$/.exec(String(extra || '').trim());
  if (free) return { alts: [[free[1]]], chosen: false, abilityOf: free[1], freerunning: true };
  const m = /^Spend this mana only to cast (?:an? )?(.+?) spells?( of the chosen type)?(?: or (?:to )?activate .+?)?\.?(?: Activate only if you control \w+ or more lands\.?)?$/.exec(String(extra || '').trim());
  if (!m) return null;
  if (/^colorless(?: [A-Z][a-z]+)?$/.test(m[1])) return { alts: [m[1].split(' ').slice(1)], chosen: false, colorless: true, ...(/ to activate an ability\.?$/.test(extra) && { abilities: true }) }; // Shrine of the Forsaken Gods, Eldrazi Temple
  const alts = m[1].split(/ and\/or | or |, /).map((alt) => alt.split(' ')); // "Aura and/or Equipment" (Codsworth)
  if (!alts.every((ws) => ws.every((w) => TYPE_WORD.test(w)))) return null;
  // "… or activate abilities of creature sources", "… of Dragons", "… of artifacts": the abilities of what has that type (sourcesFor)
  const of = (/\bactivate abilities of ([A-Za-z]+?)(?: sources|s)?\.?$/.exec(m[0]) || /\bactivate an ability of an? ([A-Z][a-z]+) source\.?$/.exec(m[0]))?.[1]; // Villainous Hideout
  return { alts: alts.map((ws) => ws.map((w) => w[0].toUpperCase() + w.slice(1))), chosen: !!m[2], ...(of && { abilityOf: of[0].toUpperCase() + of.slice(1) }) };
}
// Can mana with this restriction pay for that spell? (type: the face's type line; changeling: every creature type)
export function spendOk(only, spell, chosenType = null) {
  if (!only) return true;
  if (spell?.foretell) return !!only.foretell; // paying to foretell a card (triggers.js)
  if (only.foretellSpells) return !!spell?.hasForetell; // "…or cast spells that have foretell" (Niko Defies Destiny)
  if (!spell) return !!only.abilities; // abilities: "or to activate an ability" (Sage of the Unknowable)
  if (only.freerunning && spell.hasFreerunning) return true;
  const has = (w) => new RegExp(`\\b${w}\\b`).test(spell.type) || spell.given?.(w) || (spell.changeling && /\bCreature\b/.test(spell.type) && !/^(Creature|Artifact|Enchantment|Instant|Sorcery|Planeswalker|Legendary|Land)$/.test(w));
  if (only.commander && !spell.commander) return false; // "only to cast your commander" (Queen's Diamond)
  if (only.colorless && !spell.colorless) return false;
  if (only.big && !(spell.mv >= 5 || spell.hasX)) return false; // Troyan, Gutsy Explorer
  if (only.mono && !(spell.colors?.length === 1 && spell.colors[0] === only.mono)) return false; // "monocolored spells of that color"
  if (only.chosen && !(chosenType && has(chosenType))) return false;
  return only.alts.some((ws) => ws.every(has));
}
// The sources as they can pay for this spell ({ type, changeling }) or, with null, an ability:
// colours only a restricted ability makes are dropped where the restriction doesn't allow them.
export function sourcesFor(game, sources, spell) {
  // { ability: o }: an ability of that object
  const fits = (only, t) => (spell?.ability ? !!only.abilities || (!!only.abilityOf && new RegExp(`\\b${only.abilityOf}\\b`).test(characteristics(game, spell.ability).type)) : spendOk(only, spell, t));
  return sources.flatMap((s) => {
    if (s.filter?.only && !fits(s.filter.only)) { const { filter: _f, ...rest } = s; s = rest; if (!s.units.length) return []; } // Great Hall of the Citadel: legendary spells only
    if (s.rich && fits(s.rich.only, game.objects.get(s.uid)?.chosenType)) return [{ ...s, units: s.rich.units }]; // Eldrazi Temple
    if (!s.only || fits(s.only, game.objects.get(s.uid)?.chosenType)) return [s];
    const units = s.units.map((u) => u.filter((c) => !s.only.colors.includes(c))).filter((u) => u.length);
    return units.length || s.filter ? [{ ...s, units }] : [];
  });
}
// What a spell is, for restricted mana: its face's type line and whether it has changeling.
export const spellOf = (game, o, face = 0) => { const f = castFaces(game.card(o.card))[face]; return { type: f?.type || '', commander: !!o.isCommander, mv: manaValueOf(game, o), hasX: /\{X\}/.test(f?.cost || ''), given: (w) => /\bCreature\b/.test(f?.type || '') && typeWord(game, o, w), hasFreerunning: (game.card(o.card)?.keywords || []).some((k) => /^freerunning$/i.test(k)), hasForetell: (f?.keywords || game.card(o.card)?.keywords || []).some((k) => /^foretell$/i.test(k)), colors: f?.colors || game.card(o.card)?.colors || [], colorless: !(f?.colors || game.card(o.card)?.colors || []).length, changeling: (f?.keywords || game.card(o.card)?.keywords || []).some((k) => /^changeling$/i.test(k)) || everyTypeFor(game, o) }; }; // Maskwood Nexus

const NUMS = { two: 2, three: 3, four: 4, five: 5 };
// Every way to make n mana in any combination of colours (unordered): [['W','W'], ['W','U'], …]
function combos(n, from = 0) {
  if (n === 0) return [[]];
  const out = [];
  for (let i = from; i < WUBRG.length; i++) for (const rest of combos(n - 1, i)) out.push([WUBRG[i], ...rest]);
  return out;
}
// Plain "{T}: Add …" lines only; anything with another cost (sacrifice, pay life, {1}) stays manual.
// -> [{ choices: [['G'], ['R']] (pick one), extra: 'This land deals 1 damage to you.' }]
export function parseManaAbilities(text) {
  const out = [];
  let m2;
  for (let line of String(text || '').split('\n')) {
    line = line.trim().replace(/^\((.*)\)$/, '$1');
    // "{T}, Pay 1 life: Add one mana of any color." (Spire of Industry): the life is paid like pain
    // "{T}, Mill a card: Add {C}." (Millikin): the top card of the library goes to the graveyard
    line = line.replace(/^\{T\}: For each colou?r among permanents you control, add one mana of that colou?r\.$/, '{T}: Add one mana of each color among permanents you control.'); // Faeburrow Elder
    line = line.replace(/^(?:[A-Z][a-z]+ — )?\{T\}: Choose a colou?r\. Add an amount of mana of that colou?r equal to the number of opponents you attacked this turn\.$/, '{T}: Add BATTLEFRONT.');
    line = line.replace(/^(?:Metalcraft|Vivid|Ferocious|Fathomless descent) — (?=\{T\}:)/, '').replace(/^\{T\}: For each colou?r among permanents you control, add one mana of that colou?r\.$/, '{T}: Add one mana of each color among permanents you control.'); // Mox Opal, Bloom Tender
    const fast = /^Max speed — \{T\}: Add/.test(line); // Howlsquad Heavy
    if (fast) line = line.slice('Max speed — '.length);
    const millCost = /^\{T\}, Mill a card:/.test(line);
    if (millCost) line = line.replace(', Mill a card:', ':');
    const m = /^\{T\}(?:, Pay (\d+) life)?: Add ([^.]+)\.\s*(.*)$/.exec(line);
    if (!m) continue;
    const lifeCost = m[1] ? Number(m[1]) : 0;
    m.splice(1, 1);
    const what = m[1].trim();
    const syms = [...what.matchAll(/\{([WUBRGC])\}/g)].map((x) => x[1]);
    let choices = null;
    if (/^(\{[WUBRGC]\})+$/.test(what)) choices = [syms];
    else if (syms.length > 1 && what.replace(/\{[WUBRGC]\}/g, '').replace(/,|\bor\b|\s/g, '') === '') choices = syms.map((c) => [c]);
    else if (/^one mana of any colou?r$/i.test(what)) choices = WUBRG.map((c) => [c]);
    // "Add three mana of any one color." (Gilded Lotus); "two mana in any combination of colors"
    else if ((m2 = /^(two|three|four|five) mana of any one colou?r$/i.exec(what))) choices = WUBRG.map((c) => Array(NUMS[m2[1].toLowerCase()]).fill(c));
    else if ((m2 = /^(two|three) mana in any combination of colou?rs$/i.exec(what))) choices = combos(NUMS[m2[1].toLowerCase()]);
    // "Add two mana in any combination of {U}, {B}, and/or {R}." (Relic of Sauron)
    else if ((m2 = /^(two|three) mana in any combination of ((?:\{[WUBRG]\}(?:,? (?:and\/)?or |, )?)+)$/i.exec(what))) { const only = syms; choices = combos(NUMS[m2[1].toLowerCase()]).filter((c) => c.every((x) => only.includes(x))); }
    // "Add {G} for each Elf you control." (Elvish Archdruid): worked out on the battlefield
    else if (syms.length === 1 && (m2 = /^\{[WUBRGC]\} for each ([A-Z][a-z]+) you control$/.exec(what))) choices = { perType: m2[1], sym: syms[0] };
    // "Add {G} for each Elf on the battlefield" (Priest of Titania: everyone's), "{G} for each creature you control" (Circle of Dreams Druid)
    else if (syms.length === 1 && (m2 = /^\{[WUBRGC]\} for each ([A-Z][a-z]+) on the battlefield$/.exec(what))) choices = { perType: m2[1], sym: syms[0], everyone: true };
    else if (syms.length === 1 && /^\{[WUBRGC]\} for each Urza's land you control$/.test(what)) choices = { perType: "Urza's", sym: syms[0] }; // Urza's Workshop
    else if (syms.length === 1 && (m2 = /^\{[WUBRGC]\} for each (creature|artifact|land|enchantment) you control$/.exec(what))) choices = { perType: m2[1][0].toUpperCase() + m2[1].slice(1), sym: syms[0] };
    // "Add {G} for each creature you control with defender." (Overgrown Battlement); "Add X mana in any combination of
    // colors, where X is the number of creatures you control with defender." (Axebane Guardian)
    else if (syms.length === 1 && (m2 = /^\{[WUBRGC]\} for each creature you control with ([a-z]+)$/.exec(what))) choices = { perKeyword: m2[1], sym: syms[0] };
    else if ((m2 = /^X mana in any combination of colou?rs, where X is the number of creatures you control with ([a-z]+)$/.exec(what))) choices = { perKeyword: m2[1], combo: true };
    // "Add X mana of any one color, where X is the number of enchantments you control." (Sanctum Weaver)
    else if ((m2 = /^X mana of any one colou?r, where X is the number of (creature|artifact|enchantment|land)s you control$/.exec(what))) choices = { perType: m2[1][0].toUpperCase() + m2[1].slice(1), anyOne: true };
    // "Add X mana of any one color, where X is the amount of life you gained this turn." (Accomplished Alchemist)
    else if (/^X mana of any one colou?r, where X is the amount of life you gained this turn$/.test(what)) choices = { lifeGained: true };
    else if (/^X mana of any one colou?r, where X is the number of permanent cards in your graveyard$/.test(what)) choices = { yardPermanents: true }; // The Core
    // "Add an amount of {G} equal to Marwyn's power."
    else if (syms.length === 1 && /^an amount of \{[WUBRGC]\} equal to (?:~|[^']+)'s power$/.test(what)) choices = { perPower: true, sym: syms[0] };
    else if (/^X mana of any one colou?r, where X is this creature's power$/.test(what)) choices = { perPower: true, anyOne: true }; // Kami of Whispered Hopes
    // "Add X mana of any one color, where X is the number of Elves on the battlefield." (Wirewood Channeler)
    else if ((m2 = /^X mana of any one colou?r, where X is the number of ([A-Z][a-z]+?)(?:e?s)? on the battlefield$/.exec(what))) choices = { perType: m2[1] === 'Elv' ? 'Elf' : m2[1], anyOne: true, everyone: true };
    else if (/^one mana of each color among permanents you control$/.test(what)) choices = { colorsAmong: true };
    else if (/^X mana of any one colou?r, where X is the greatest power among creatures you control$/.test(what)) choices = { greatestTough: true, power: true }; // Avatar Kyoshi
    else if (syms.length === 1 && /^an amount of \{[WUBRGC]\} equal to the greatest power among creatures you control$/.test(what)) choices = { greatestTough: true, power: true, sym: syms[0] }; // Bighorner Rancher
    else if (/^one mana of any of the exiled card's colou?rs$/.test(what)) choices = 'imprintColors'; // Chrome Mox (effects-widen.js imprintFromHand)
    else if (what === 'BATTLEFRONT') choices = { attackedOpponents: true }; // The Beacon of Kahless
    else if (/^X mana of any one colou?r, where X is the greatest toughness among other creatures you control$/.test(what)) choices = { greatestTough: true }; // Arbor Adherent
    // "Add {G} or one mana of the chosen color." (Thriving lands, Valgavoth's Lair): worked out on the battlefield
    else if (/^(?:((?:\{[WUBRG]\})) or )?one mana of the chosen colou?r$/i.test(what)) choices = { chosen: syms };
    else if ((m2 = /^(two|three|four|five) mana of the chosen colou?r$/i.exec(what))) choices = { chosenN: NUMS[m2[1].toLowerCase()] }; // Throne of Eldraine
    // worked out on the battlefield (manaAbilitiesOf): the commander's colours, an opponent's lands'
    else if (/^one mana of any colou?r in your commanders?'s? colou?r identity$/i.test(what)) choices = 'identity';
    else if (/^one mana of any colou?r that a land an opponent controls could produce$/i.test(what)) choices = 'opponentLands';
    else if (/^one mana of any type that a land you control could produce$/i.test(what)) choices = 'yourLands'; // Reflecting Pool
    else if ((m2 = /^one mana of any (type|colou?r) that a Gate you control could produce$/i.exec(what))) choices = m2[1] === 'type' ? 'yourGatesAny' : 'yourGates'; // Plaza of Harmony, Gond Gate
    else if ((m2 = /^X mana of any one colou?r, where X is the number of ([A-Z][a-z]+) you control$/.exec(what))) choices = { perType: m2[1].replace(/ies$/, 'y').replace(/s$/, ''), anyOne: true }; // Harabaz Druid
    else if (/^one mana of any colou?r among legendary creatures and planeswalkers you control$/i.test(what)) choices = 'legendColors'; // Mox Amber
    else if (/^one mana of any colou?r among legendary permanents you control$/i.test(what)) choices = 'legendPermColors'; // Plaza of Heroes
    else if (/^one mana of any colou?r among legendary creature cards in your graveyard$/i.test(what)) choices = 'legendYardColors'; // The Grey Havens
    // "Add {C} for each charge counter on this artifact" (Everflowing Chalice), "{G} for each +1/+1
    // counter on this creature" (Gyre Sage): worked out on the battlefield
    else if (syms.length === 1 && (m2 = /^\{[WUBRGC]\} for each (\S+) counter on (?:~|this \w+)$/i.exec(what))) choices = { perCounter: m2[1], sym: syms[0] };
    if (choices) out.push({ choices, extra: m[2].trim().replace(/^Activate only as an instant\.$|^When you do, mill two cards\.$/, ''), ...(lifeCost && { lifeCost }), ...(millCost && { millCost: 1 }), ...(fast && { fast }) });
  }
  // "{T}, Pay {E}: Add one mana of any color." (Aether Hub): energy is a counter you have
  if (/^\{T\}, Pay \{E\}: Add one mana of any colou?r\.$/m.test(String(text || '').replace(/ ?\([^)]*\)/g, ''))) out.push({ choices: WUBRG.map((c) => [c]), extra: '', counter: 'energy' });
  // "{T}, Remove a charge counter from this land: Add one mana of any color." (Vivid lands)
  for (const m of String(text || '').matchAll(/^\{T\}, Remove an? (\w+|[+-]1\/[+-]1) counter from [^:]+: Add one mana of any colou?r\.$/gm)) out.push({ choices: WUBRG.map((c) => [c]), extra: '', counter: m[1] });
  // "{T}, Remove a component counter from this artifact: Add two mana of different colors." (Component Pouch)
  for (const m of String(text || '').matchAll(/^\{T\}, Remove an? (\w+) counter from [^:]+: Add two mana of different colou?rs\.$/gm)) out.push({ choices: WUBRG.flatMap((c, i) => WUBRG.slice(i + 1).map((d) => [c, d])), extra: '', counter: m[1] });
  return out;
}

const BASIC = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };

// What an object on the battlefield can tap for: its current face's text (tokens: their own text).
// Filter mana: "{1}, {T}: Add {G}{W}." (signets, filter lands) or "{R/W}, {T}: Add {R}{R}, {R}{W}, or
// {W}{W}." -> { cost: null (one generic) | ['R', 'W'] (one hybrid pip), units: [[...], [...]] } or null.
// "{1}, {T}: Add one mana of any color." (Heap Gate, H.E.R.B.I.E.) filters too.
// Opal Palace: "{1}, {T}: Add one mana of any color in your commander's color identity. If you spend this mana to cast your commander, …"
// Any mana cost works ("{2}, {T}: Add one mana of any color." Celestial Prism; "{G}, {T}: …" Ceta Disciple; "{5}, {T}:
// Add {W}{U}{B}{R}{G}." Crystal Quarry), and "Add four mana in any combination of colors." (Baxter Building).
const FILTER = /^((?:\{(?:\d|[WUBRG](?:\/[WUBRG])?)\})+), \{T\}: Add ((?:\{[WUBRGC]\})+(?:(?:, | or |, or )(?:\{[WUBRGC]\})+)*|one mana of any colou?r(?: in your commander's colou?r identity)?|(?:two|three|four|five) mana in any combination of colou?rs)\.(?: If you spend this mana to cast your commander, [^\n]*| (Spend this mana only to cast [^.\n]+\.))?$/m;
const ANYN = { two: 2, three: 3, four: 4, five: 5 };
const filterCombos = (what, identity = WUBRG) => (/ in any combination of colou?rs$/.test(what) ? [Array(ANYN[what.split(' ')[0]]).fill('*')] : /^one mana/.test(what) ? (/identity$/.test(what) ? WUBRG.filter((c) => identity.includes(c)) : WUBRG).map((c) => [c]) : what.split(/, or |, | or /).map((x) => x.match(/[WUBRGC]/g)));
// the activation cost's slots: one per mana, null for generic, the colours for a coloured or hybrid pip
const filterCost = (cost) => [...cost.matchAll(/\{([^}]+)\}/g)].flatMap(([, p]) => (/^\d$/.test(p) ? Array(Number(p)).fill(null) : [p.split('/')]));
// the colours of a player's commanders ("your commander's color identity")
const identityOf = (game, pid) => { const ids = new Set(); for (const x of game.objects.values()) if (x.isCommander && x.owner === pid) for (const c of game.card(x.card)?.identity || []) ids.add(c); return [...ids]; };
export const isFilterLine = (line) => { const m = FILTER.exec(line); return !!m && filterCombos(m[2]).every((x, _, all) => x.length === all[0].length); };
export function filterAbilityOf(game, o) {
  if (o.faceDown || o.token) return null;
  const card = game.card(o.card);
  const face = card?.faces?.[o.face || 0];
  const text = (o.face && face ? face.text : card?.text ?? face?.text) || '';
  const m = FILTER.exec(text.replace(/\s*\([^)]*\)/g, ''));
  if (!m) return null;
  const combos = filterCombos(m[2], identityOf(game, o.controller));
  if (!combos.length || !combos.every((c) => c.length === combos[0].length)) return null; // no commander: no colours
  const units = combos[0].map((_, i) => [...new Set(combos.flatMap((c) => (c[i] === '*' ? WUBRG : [c[i]])))]);
  const slots = filterCost(m[1]);
  return { cost: slots[0] ?? null, costSlots: slots, units, ...(/If you spend this mana to cast your commander/.test(m[0]) && { commanderCounters: true }), ...(m[3] && { only: spendOnly(m[3]) }) }; // only: Great Hall of the Citadel
}

export function manaAbilitiesOf(game, o) {
  if (o.faceDown) return [];
  const card = game.card(o.card);
  const face = card?.faces?.[o.face || 0];
  const as = o.zone === 'battlefield' && copyOf(o) ? faceOf(game, o) : null; // a copy taps as what it copies (Thespian's Stage)
  const text = as ? as.text : o.token ? o.token.text : (o.face && face ? face.text : card?.text ?? face?.text);
  const type0 = as ? as.type : o.token ? o.token.types : (o.face && face ? face.type : card?.type ?? face?.type) || '';
  // "Nontoken creatures you control are Forest lands in addition to their other types." (Ashaya)
  const alsoLand = o.zone === 'battlefield' ? allStatics(game).filter((s) => s.addType === 'Land' && BASIC[s.addSubtype] && !/\bLand\b/.test(type0) && matches(game, s.filter, o, s)) : [];
  const type = alsoLand.length ? `${type0} Land ${alsoLand.map((s) => s.addSubtype).join(' ')}` : type0;
  // Powerstone, Vibranium: {C} that only casts artifact spells
  if (scriptOf(game, o)?.manaOnlyArtifact) return [{ choices: [['C']], extra: '', only: { alts: [['Artifact']], chosen: false }, type }];
  // "{T}: Add {G}{U}. Spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs." (Troyan): { manaTap: [{ choices, only }] }
  if (scriptOf(game, o)?.manaTap && !lostAbilities(game).has(o.uid)) return scriptOf(game, o).manaTap.filter((x) => !x.if || checkIf(game, x.if, { controller: o.controller, source: o.uid })).map((x) => ({ extra: '', type, ...structuredClone(x), ...(x.perCount && { choices: anyOneColor(Math.max(0, countOf(game, x.perCount, { controller: o.controller, source: o.uid }))) }) })).filter((x) => x.choices.length); // perCount: "Add X mana of any one color" (Mona Lisa, Command Chair, Queen's Diamond)
  // Gemstone Caverns: "{T}: Add {C}. If this land has a luck counter on it, instead add one mana of any color."
  { const k = scriptOf(game, o)?.anyManaWith; if (k && !lostAbilities(game).has(o.uid)) return [{ choices: o.counters?.[k] > 0 ? WUBRG.map((c) => [c]) : [['C']], extra: '', type }]; }
  // Treasure and Gold: sacrifice it for one mana of any colour (cards/tokens.js)
  // an Aura made it lose all abilities (Minimus Containment, Imprisoned in the Moon): only what statics grant
  const lost = o.zone === 'battlefield' && lostAbilities(game).has(o.uid);
  const sac = lost ? null : scriptOf(game, o)?.manaSac;
  // Alchemist's Talent: Treasures you control have "{T}, Sacrifice this artifact: Add two mana of any one color."
  const two = sac && /\bTreasure\b/.test(type) && o.zone === 'battlefield' && staticsOf(game, o.controller).some((s) => s.treasureTwo);
  if (sac) return [{ choices: WUBRG.map((c) => Array(two ? 2 : sac.n || 1).fill(c)), extra: '', sacrifice: true, tap: sac.tap !== false, type }]; // sac.n: Black Lotus (three of one color)
  // "Choose a color. Add one mana of that color for each charge counter on this artifact." (Astral Cornucopia)
  const per = !lost && scriptOf(game, o)?.colorPerCounter;
  if (per) return o.counters?.[per] > 0 ? [{ choices: WUBRG.map((c) => Array(o.counters[per]).fill(c)), extra: '', type }] : [];
  const abilities = lost ? [] : parseManaAbilities(text);
  if (!abilities.length && !lost) { // a custom basic with no reminder text still taps for its colour
    const line = o.zone === 'battlefield' && o.chosenType && scriptOf(game, o)?.chooseLandType ? `${type} ${o.chosenType}` : type; // Multiversal Passage
    const colors = Object.entries(BASIC).filter(([t]) => new RegExp(`\\b${t}\\b`).test(line)).map(([, c]) => c);
    if (colors.length && /\bLand\b/.test(type)) abilities.push({ choices: colors.map((c) => [c]), extra: '' });
  }
  else if (alsoLand.length && !abilities.some((a) => !Array.isArray(a.choices) || a.choices.some((c) => c.length > 1))) abilities.push({ choices: alsoLand.map((s) => [BASIC[s.addSubtype]]), extra: '' }); // one that taps for more keeps that
  for (const x of lost ? [] : [...mimicked(game, o), ...borrowedMana(game, o)]) abilities.push(...manaAbilitiesOf(game, x).map(({ type: _t, ...a }) => a)); // Marvin, Murderous Mimic
  if (o.sagaMana && !lost) abilities.push({ choices: [['C']], extra: '' }); // Urza's Saga, chapter I
  // Granted by a static ("Each creature you control with a counter on it has '{T}: Add {G}.'").
  if (o.zone === 'battlefield') {
    for (const st of allStatics(game)) {
      if (st.grantMana && matches(game, st.filter || 'creature.you', o, { controller: st.controller, source: st.source })) abilities.push({ choices: st.grantMana === 'any' ? WUBRG.map((c) => [c]) : st.grantMana === 'any2' ? WUBRG.map((c) => [c, c]) : [[...st.grantMana]], extra: '', ...(st.manaFor && { only: { alts: st.manaFor.map((t) => [t]), chosen: false, ...(st.manaAbilities && { abilityOf: st.manaAbilities }) } }) });
      if (st.grantManaPer && o.counters?.[st.grantManaPer] > 0 && matches(game, st.filter, o, { controller: st.controller, source: st.source })) abilities.unshift({ choices: WUBRG.map((c) => Array(o.counters[st.grantManaPer]).fill(c)), extra: '', most: true }); // The Eternity Elevator
      if (st.grantManaSac && matches(game, st.filter, o, { controller: st.controller, source: st.source })) abilities.push({ choices: WUBRG.map((x) => [x]), extra: '', sacrifice: true, tap: true }); // "{T}, Sacrifice this artifact: Add one mana of any color" (Minimus Containment)
    }
  }
  return abilities.map((a) => {
    let { choices } = a;
    // "Any colour in your commander's colour identity" (Arcane Signet, Command Tower): none without one.
    if (choices?.perType) { const t = choices.perType, all = choices.everyone; const n = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return (all || x.controller === o.controller) && new RegExp(`\\b${t}\\b`).test(characteristics(game, x).type); }).length; choices = !n ? [] : choices.anyOne ? WUBRG.map((c) => Array(n).fill(c)) : [Array(n).fill(choices.sym)]; }
    if (choices?.perKeyword) { const k = choices.perKeyword; const n = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && characteristics(game, x).creature && hasKeyword(game, x, k); }).length; choices = !n ? [] : choices.combo ? combos(Math.min(n, 8)) : [Array(n).fill(choices.sym)]; }
    if (choices?.greatestTough) { const n = Math.max(0, ...game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => (choices.power || x.uid !== o.uid) && x.controller === o.controller && characteristics(game, x).creature).map((x) => characteristics(game, x)[choices.power ? 'power' : 'toughness'] || 0)); choices = n ? WUBRG.map((c) => Array(n).fill(c)) : []; }
    if (choices?.colorsAmong) { const cs = WUBRG.filter((c) => game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && (characteristics(game, x).colors || []).includes(c); })); choices = cs.length ? [cs] : []; }
    if (choices?.attackedOpponents) { const n = (game.turn?.attackedPlayers?.[o.controller] || []).length; choices = n ? WUBRG.map((c) => Array(n).fill(c)) : []; }
    if (choices?.lifeGained) { const n = game.playerById(o.controller)?.lifeGainedThisTurn || 0; choices = n ? WUBRG.map((c) => Array(n).fill(c)) : []; }
    if (choices?.yardPermanents) { const n = yardPermanents(game, o.controller); choices = n ? WUBRG.map((c) => Array(n).fill(c)) : []; }
    if (choices?.perPower) { const n = Math.max(0, characteristics(game, o).power || 0); choices = !n ? [] : choices.anyOne ? WUBRG.map((c) => Array(n).fill(c)) : [Array(n).fill(choices.sym)]; }
    // Raucous Audience: "Add {G}. If you control a creature with power 4 or greater, add {G}{G} instead."
    const insteadIf = /^If you control a creature with power (\d+) or greater, add ((?:\{[WUBRGC]\})+) instead\.$/.exec(a.extra || '');
    if (insteadIf) {
      if (game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && characteristics(game, x).creature && (characteristics(game, x).power || 0) >= Number(insteadIf[1]); })) choices = [insteadIf[2].match(/[WUBRGC]/g)];
      a = { ...a, extra: '' };
    }
    // Ilysian Caryatid: "If you control a creature with power 4 or greater, add two mana of any one color instead."
    const twoIf = /^If you control a creature with power (\d+) or greater, add two mana of any one color instead\.$/.exec(a.extra || '');
    if (twoIf) {
      if (game.zones.battlefield.some((u) => { const x = game.objects.get(u), c = x.controller === o.controller && characteristics(game, x); return c && c.creature && (c.power || 0) >= Number(twoIf[1]); })) choices = WUBRG.map((c) => [c, c]);
      a = { ...a, extra: '' };
    }
    // Urza's lands: "If you control an Urza's Power-Plant and an Urza's Tower, add {C}{C} instead." (by name)
    const insteadNames = /^If you control an? (.+?) and an? (.+?), add ((?:\{[WUBRGC]\})+) instead\.$/.exec(a.extra || '');
    if (insteadNames) {
      const has = (n) => game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && (game.cardName(x).replace(/-/g, ' ') === n.replace(/-/g, ' ') || n.split(' ').every((w) => characteristics(game, x).type.includes(w))); }); // a land that is every nonbasic type counts (Planar Nexus)
      if (has(insteadNames[1]) && has(insteadNames[2])) choices = [insteadNames[3].match(/[WUBRGC]/g)];
      a = { ...a, extra: '' };
    }
    if (choices?.perCounter) { const n = o.counters?.[choices.perCounter] || 0; choices = n ? [Array(n).fill(choices.sym)] : []; }
    if (choices?.chosenN) choices = o.chosenColor ? [Array(choices.chosenN).fill(o.chosenColor)] : [];
    if (choices?.chosen) choices = [...new Set([...choices.chosen, ...(o.chosenColor ? [o.chosenColor] : [])])].map((c) => [c]);
    if (choices === 'identity') {
      const ids = new Set();
      for (const x of game.objects.values()) if (x.isCommander && x.owner === o.controller) for (const c of game.card(x.card)?.identity || []) ids.add(c);
      choices = WUBRG.filter((c) => ids.has(c)).map((c) => [c]);
    }
    // "Any colour a land an opponent controls could produce" (Exotic Orchard, Fellwar Stone).
    if (choices === 'imprintColors') choices = (o.imprintColors || []).map((c) => [c]);
    if (choices === 'legendColors') { const cs = new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === o.controller).map((x) => characteristics(game, x)).filter((c) => /\bPlaneswalker\b/.test(c.type) || (c.creature && /\bLegendary\b/.test(c.type))).flatMap((c) => c.colors || [])); choices = WUBRG.filter((c) => cs.has(c)).map((c) => [c]); }
    if (choices === 'legendYardColors') { const cs = new Set((game.zones.byPlayer[o.controller]?.graveyard || []).map((u) => game.card(game.objects.get(u)?.card)).filter((c) => /\bLegendary\b.*\bCreature\b/.test(c?.type || '')).flatMap((c) => c.colors || c.faces?.[0]?.colors || [])); choices = WUBRG.filter((c) => cs.has(c)).map((c) => [c]); }
    if (choices === 'legendPermColors') { const cs = new Set(game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === o.controller).map((x) => characteristics(game, x)).filter((c) => /\bLegendary\b/.test(c.type)).flatMap((c) => c.colors || [])); choices = WUBRG.filter((c) => cs.has(c)).map((c) => [c]); }
    if (['opponentLands', 'yourLands', 'yourGates', 'yourGatesAny'].includes(choices)) {
      const gates = /Gates/.test(choices), mine = choices !== 'opponentLands', noC = choices === 'yourGates', ids = new Set(); // yours: any type, so {C} too
      for (const u of game.zones.battlefield) {
        const x = game.objects.get(u);
        if ((x.controller === o.controller) !== mine || !/\bLand\b/.test(typeLineOf(game, x)) || (gates && !/\bGate\b/.test(typeLineOf(game, x)))) continue;
        const card = game.card(x.card);
        for (const ab of parseManaAbilities((x.face && card?.faces?.[x.face]?.text) || card?.text || card?.faces?.[0]?.text || '')) if (Array.isArray(ab.choices)) for (const ch of ab.choices) for (const c of ch) if (c !== 'C' || (mine && !noC)) ids.add(c);
        for (const [t, c] of Object.entries(BASIC)) if (new RegExp(`\\b${t}\\b`).test(typeLineOf(game, x))) ids.add(c);
      }
      choices = [...WUBRG, 'C'].filter((c) => ids.has(c)).map((c) => [c]);
    }
    // Incubation Druid: "If this creature has a +1/+1 counter on it, add three mana of that type instead."
    if (/^If this creature has a \+1\/\+1 counter on it, add three mana of that type instead\.$/.test(a.extra || '')) { if (o.counters?.['+1/+1'] > 0) choices = choices.map((ch) => [ch[0], ch[0], ch[0]]); a = { ...a, extra: '' }; }
    // Nissa, Who Shakes the World: "Whenever you tap a Forest for mana, add an additional {G}."
    if (o.zone === 'battlefield' && Array.isArray(choices) && /\bForest\b/.test(characteristics(game, o).type)) {
      const extra = allStatics(game).filter((st) => st.forestExtra && st.controller === o.controller).length;
      if (extra) choices = choices.map((ch) => [...ch, ...Array(extra).fill('G')]);
    }
    // High Tide: "whenever a player taps an Island for mana, that player adds an additional {U}" this turn
    if (game.turn?.highTide && o.zone === 'battlefield' && Array.isArray(choices) && /\bIsland\b/.test(characteristics(game, o).type)) choices = choices.map((ch) => [...ch, ...Array(game.turn.highTide).fill('U')]);
    if (game.turn?.muck && o.zone === 'battlefield' && Array.isArray(choices) && /\bSwamp\b/.test(characteristics(game, o).type)) choices = choices.map((ch) => [...ch, ...Array(game.turn.muck).fill('B')]); // Bubbling Muck
    // Forsaken Monument: "Whenever you tap a permanent for {C}, add an additional {C}."
    if (o.zone === 'battlefield' && Array.isArray(choices)) {
      const cx = allStatics(game).filter((st) => st.colorlessExtra && st.controller === o.controller).length;
      if (cx) choices = choices.map((ch) => (ch.includes('C') ? [...ch, ...Array(cx).fill('C')] : ch));
    }
    const only = a.only || (/^Spend this mana only to cast monocolored spells of that colou?r\.$/.test(a.extra || '') ? { alts: [[]], chosen: false, mono: o.chosenColor } : spendOnly(a.extra));
    return { ...a, choices, type, ...(only && { only, extra: '' }) };
  }).filter((a) => {
    if (!a.choices.length) return false;
    if (a.counter === 'energy' ? !(game.playerById(o.controller)?.counters?.energy > 0) : a.counter && !(o.counters?.[a.counter] > 0)) return false;
    // "Activate only if you control five or more lands." (Temple of the False God)
    // "Activate only if you control an artifact." (Spire of Industry)
    // "… a creature with power 4 or greater" (Fanatic of Rhonas); "… a Swamp or a Mountain" (the Verges)
    if (a.fast && (game.playerById(o.controller)?.speed || 0) < 4) return false;
    const strong = /^Activate only if you control a creature with power (\d+) or greater/i.exec(a.extra || '');
    if (strong && !game.zones.battlefield.some((u) => { const x = game.objects.get(u), c = x.controller === o.controller && characteristics(game, x); return c && c.creature && (c.power || 0) >= Number(strong[1]); })) return false;
    const kind = /Activate only if you control an? (artifact|creature|enchantment|[A-Z][a-z]+)\b(?: or an? ([A-Z][a-z]+)\b)?/i.exec(a.extra || '');
    if (kind && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && new RegExp(`\\b(?:${kind[1]}${kind[2] ? `|${kind[2]}` : ''})\\b`, 'i').test(characteristics(game, x).type); })) return false;
    // "Activate only if this land entered this turn or if you control a basic land." (Dark Fortress)
    if (/Activate only if this land entered this turn or if you control a basic land/i.test(a.extra || '')
      && o.enteredTurn !== (game.turn?.number ?? 0)
      && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === o.controller && /\bBasic\b.*\bLand\b/.test(characteristics(game, x).type); })) return false;
    if (/^Activate only if you control three or more artifacts/i.test(a.extra || '')) return game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && /\bArtifact\b/.test(characteristics(game, x).type); }).length >= 3; // Metalcraft: Mox Opal
    const need = /Activate only if you control (\w+) or more lands/i.exec(a.extra || '');
    if (need) {
      const n = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }[need[1].toLowerCase()] ?? Number(need[1]);
      const lands = game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === o.controller && /\bLand\b/.test(typeLineOf(game, x)); }).length;
      if (lands < n) return false;
    }
    return true;
  });
}

const hasHaste = (game, o) => hasKeyword(game, o, 'haste');

// The counter a mana ability costs: one on the permanent (Vivid lands), or an energy of its controller's (Aether Hub). n -1 gives it back.
export function spendCounter(p, o, kind, n = 1) {
  const on = kind === 'energy' ? (p.counters ||= {}) : (o.counters ||= {});
  on[kind] = Math.max(0, (on[kind] || 0) - n);
}

// The untapped permanents a player can tap for mana right now.
// (one list per view, shared by every card in hand that asks: read it, don't change it)
export const manaSources = (game, pid) => oncePerView(game, `mana:${pid}`, () => readManaSources(game, pid));
const kinnans = (game, pid) => staticsOf(game, pid).filter((s) => s.landManaExtra && s.nonland);
function readManaSources(game, pid) {
  const out = [];
  // "Activated abilities of artifacts your opponents control can't be activated" (Karn, the Great Creator): mana abilities too
  let energy = game.playerById(pid)?.counters?.energy || 0;
  const noAct = allStatics(game).some((s) => [].concat(s.grant || []).includes('noActivate')) || game.zones.battlefield.some((u) => game.objects.get(u).temp?.keywords?.includes('noActivate')); // the second: Koma, this turn
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.controller !== pid) continue;
    if ((noAct || o.untilTurn?.some((e) => e.keyword === 'noActivate')) && hasKeyword(game, o, 'noActivate')) continue;
    let abilities = manaAbilitiesOf(game, o);
    // energy is shared: only as many of these as there is energy for
    if (!o.tapped && abilities.some((a) => a.counter === 'energy') && energy-- <= 0) abilities = abilities.filter((a) => a.counter !== 'energy');
    if (o.tapped && !(abilities[0]?.sacrifice && !abilities[0].tap)) continue; // Gold needs no untapping
    const filter = filterAbilityOf(game, o);
    if (!abilities.length && !filter) continue;
    const type = abilities[0]?.type || typeLineOf(game, o);
    const creature = /\bCreature\b/.test(type);
    if (creature && o.summoningSick && !hasHaste(game, o)) continue;
    if (!abilities.length) { if (!/\bLand\b/.test(type)) for (const _ of kinnans(game, pid)) filter.units.push([...new Set(filter.units.flat())]); out.push({ uid, units: [], filter, creature, snow: /\bSnow\b/.test(type), extra: '', pain: {}, name: game.cardName(o) }); continue; }
    // One ability per source: the first all-single-mana one merges into one flexible unit; otherwise the first.
    // a granted ability that makes more of one fixed kind (Liliana of the Dark Realms' emblem: Swamps tap for {B}{B}{B}{B}) wins
    if (abilities.some((a) => a.most)) abilities = abilities.filter((a) => a.most); // "add X mana of any one color" beats what it printed
    const big = abilities.find((a) => a.choices.length === 1 && a.choices[0].length > 1 && !a.only && !a.extra);
    const singles = big ? [] : abilities.filter((a) => a.choices.every((c) => c.length === 1));
    const units = big ? big.choices[0].map((c) => [c]) : singles.length
      ? [[...new Set(singles.flatMap((a) => a.choices.map((c) => c[0])))]]
      : abilities[0].choices[0].map((_, i) => [...new Set(abilities[0].choices.map((c) => c[i]).filter(Boolean))]);
    // "If a land is tapped for two or more mana, it produces {C} instead of any other type and amount." (Damping Sphere)
    const plain = /\bLand\b/.test(type) && allStatics(game).some((s) => s.landsMakeOne);
    if (plain && units.length > 1) units.splice(0, units.length, ['C']);
    if (plain && filter?.units?.length > 1) filter.units.splice(0, filter.units.length, ['C']);
    // Pain: "This land deals 1 damage to you." for the colours of that ability (Battlefield Forge, talismans).
    // Colours only a restricted ability makes ("Spend this mana only to cast a creature spell"):
    // sourcesFor drops them where the restriction doesn't allow them.
    const restricted = singles.filter((a) => a.only);
    const open = new Set(singles.filter((a) => !a.only).flatMap((a) => a.choices.map((c) => c[0])));
    const only = restricted.length ? { ...restricted[0].only, colors: [...new Set(restricted.flatMap((a) => a.choices.map((c) => c[0])))].filter((c) => !open.has(c)) } : (!singles.length && abilities[0].only ? { ...abilities[0].only, colors: COLORS } : null);
    // "{T}: Add {C}. {T}: Add {C}{C}. Spend this mana only …" (Eldrazi Temple, Shrine of the Forsaken Gods): more of it, where that's allowed
    const more = singles.length ? abilities.find((a) => a.only && Array.isArray(a.choices) && a.choices[0]?.length > units.length) : null;
    const rich = more && !(/\bLand\b/.test(type) && allStatics(game).some((s) => s.landsMakeOne)) && { only: more.only, units: more.choices[0].map((_, i) => [...new Set(more.choices.map((c) => c[i]))]) };
    // "If you tap a permanent for mana, it produces three times as much of that mana instead." (Nyxbloom Ancient)
    if (abilities[0].tap !== false) for (const list of [units, rich?.units]) if (list) { const was = [...list]; for (let k = manaTimes(game, pid) * manaTwice(game, pid); k > 1; k--) list.push(...was.map((u) => [...u])); }
    const pain = {};
    for (const a of abilities) { const m = PAIN.exec(a.extra || ''); const n = a.lifeCost || (m ? Number(m[1]) : 0); if (n) for (const ch of a.choices) for (const c of ch) pain[c] = Math.max(pain[c] || 0, n); }
    const lifePaid = abilities.some((a) => a.lifeCost);
    const mill = abilities.some((a) => a.millCost);
    if (mill && !(game.zones.byPlayer[pid]?.library || []).length) continue; // nothing to mill: can't pay
    // Colours only a counter-costing ability makes (Vivid lands): taking one removes a counter.
    const free = new Set(singles.filter((a) => !a.counter).flatMap((a) => a.choices.map((c) => c[0])));
    const costly = singles.find((a) => a.counter) || abilities.find((a) => a.counter && a.counter !== 'energy' && a.choices[0]?.length > 1); // Component Pouch: two mana for a counter
    const counterCost = costly ? { kind: costly.counter, colors: WUBRG.filter((c) => !free.has(c)) } : null;
    // Fertile Ground / Wild Growth on this land, Mirari's Wake for its controller: one more mana when it's
    // tapped (for "any type that land produced", only a land that makes one kind of mana)
    // `creatures`: "Whenever you tap a creature for mana, add an additional {G}" (Badgermole Cub), `landCreature` only
    // a land creature; `allPlayers`: "Whenever a player taps a land for mana" (Mana Flare); `landType`: "a Swamp",
    // "a basic land", "a Mountain, Forest, or Plains" (Keeper of Progenitus)
    // "Whenever you tap a nonland permanent for mana, add one mana of any type that permanent produced." (Kinnan; Treasures and signets too)
    if (abilities[0].tap !== false && !/\bLand\b/.test(type)) for (const _ of kinnans(game, pid)) { units.push([...new Set(units.flat())]); if (filter) filter.units.push([...new Set(filter.units.flat())]); }
    if (!abilities[0].sacrifice && abilities[0].tap !== false) for (const st of allStatics(game)) {
      if (!st.landManaExtra || st.nonland) continue;
      if (st.whileMonarch && game.monarch !== pid) continue; // Regal Behemoth: "while you're the monarch"
      if (st.creatures ? !creature || (st.landCreature && !/\bLand\b/.test(type)) : !/\bLand\b/.test(type)) continue;
      if (st.landType && !st.landType.split('|').some((t) => (t === 'basic' ? /\bBasic\b/.test(type) : new RegExp(`\\b${t}\\b`).test(type)))) continue;
      if (st.onEnchanted ? game.objects.get(st.source)?.attachedTo !== uid : !st.allPlayers && st.controller !== pid) continue;
      if (st.sameAsExiled && game.cardName(o) !== lensName(game, st.source)) continue; // Extraplanar Lens
      if (st.landManaExtra === 'any') units.push([...WUBRG]);
      else if (st.landManaExtra === 'produced') units.push([...new Set(units.flat())]); // "one mana of any type that land produced"
      else if (st.landManaExtra === 'any2') units.push([...WUBRG], [...WUBRG]); // "two mana in any combination of colors" (Market Festival)
      else if (st.landManaExtra === 'chosen') { const c = game.objects.get(st.source)?.chosenColor; if (c) units.push([c]); } // Utopia Sprawl's chosen color
      else if (st.landManaExtra === 'chosenOnly') { const c = game.objects.get(st.source)?.chosenColor; if (c && units.some((x) => x.includes(c))) units.push([c]); } // Caged Sun: "one or more mana of the chosen color"
      else if (st.landManaExtra === 'produced') units.push([...new Set(units.flat())]); // Vorinclex, Voice of Hunger: as Kinnan's
      else if (st.landManaExtra === 'same') { if (units.length === 1 && units[0].length === 1) units.push([units[0][0]]); }
      else for (const c of st.landManaExtra) units.push([c]); // 'GG' (Overgrowth) adds two
    }
    const extra = (singles.length ? singles : abilities).map((a) => a.extra).filter((x) => x && !PAIN.test(x) && !/^Activate only if/i.test(x))[0] || '';
    const gain = Number(/^You gain (\d+) life\.$/.exec(extra)?.[1] || 0); // Pristine Talisman
    const stays = /^This land doesn't untap during your next untap step\.$/.test(extra); // Cinder Marsh
    out.push({ uid, units, creature, snow: /\bSnow\b/.test(type), extra: stays ? "it won't untap next untap step" : extra, pain, ...(gain && { gain }), ...(stays && { stays }), ...(lifePaid && { lifePaid }), ...(mill && { mill: 1, extra: 'milled a card' }), name: game.cardName(o), ...(filter && { filter }), ...(abilities[0].sacrifice && { sacrifice: true, extra: 'sacrificed it' }), ...(rich && { rich }), ...(only?.colors.length && { only }), ...(counterCost?.colors.length && { counterCost }) });
  }
  return out;
}

// ---------- paying ----------
// Min-cost assignment (Hungarian algorithm) of n slots to m >= n units. cost[i][j] = Infinity when not allowed.
function assign(cost, n, m) {
  const INF = 1e15, u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF, j1 = -1;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = cost[i0 - 1][j - 1];
        const cur = (c === Infinity ? INF : c) - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      if (j1 < 0) return null;
      for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const match = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) match[p[j] - 1] = j - 1;
  for (let i = 0; i < n; i++) if (match[i] < 0 || cost[i][match[i]] === Infinity) return null;
  return match;
}

// How much tapping a source costs us later: more colours, a creature, or a colour the rest of the
// hand wants all make it dearer. demand: { W: pips still wanted, … }
function sourceWeight(src, demand) {
  const colors = new Set(src.units.flat());
  const want = Math.max(0, ...[...colors].map((c) => demand[c] || 0));
  return 10 + 4 * (colors.size - 1) + (src.creature ? 8 : 0) + (src.sacrifice ? 40 : 0) + Math.min(want, 6);
}

// Can `cost` (with X = x and extra generic) be paid from `pool` and `sources`? Returns the cheapest
// payment { tap: [{ uid, made: ['G'], name, extra }], fromPool: { G: 1 }, float: { C: 1 }, life } or null.
export function solve(cost, { pool, sources, life = 0, x = 0, extraGeneric = 0, demand = {} }) {
  const twobrids = cost.pips.map((p, i) => (p.kind === 'twobrid' ? i : -1)).filter((i) => i >= 0);
  let best = null;
  const combos = 1 << Math.min(twobrids.length, 6);
  for (let mask = 0; mask < combos; mask++) {
    const slots = []; // { colors: [...] | null (any), snow, phyrexian }
    let generic = genericOf(cost, x, extraGeneric);
    if (cost.leastTotal) generic = Math.max(generic, Math.min(cost.generic + cost.x * x, cost.leastTotal - cost.pips.length)); // Training Grounds: never less than one mana
    cost.pips.forEach((p, i) => {
      const t = twobrids.indexOf(i);
      if (t >= 0 && mask & (1 << t)) { generic += 2; return; }
      if (p.kind === 'snow') slots.push({ colors: null, snow: true });
      else slots.push({ colors: p.colors, phyrexian: p.kind === 'phyrexian' });
    });
    for (let i = 0; i < generic; i++) slots.push({ colors: null });
    // Filter sources (signets, filter lands): try tapping each subset of them for their two mana,
    // each adding a slot for its own activation cost that it can't pay itself.
    const filters = sources.map((s, i) => (s.filter ? i : -1)).filter((i) => i >= 0).slice(0, 5);
    for (let fm = 0; fm < 1 << filters.length; fm++) {
      const use = new Set(filters.filter((_, k) => fm & (1 << k)));
      const srcs = sources.map((s, i) => (use.has(i) ? { ...s, units: s.filter.units, extra: '', pain: {}, filtered: true } : s)).filter((s) => s.units.length);
      const extra = [...use].flatMap((i) => (sources[i].filter.costSlots || [sources[i].filter.cost]).map((colors) => ({ colors, notSrc: srcs.findIndex((s) => s.uid === sources[i].uid) })));
      const r = solveSlots([...slots, ...extra], { pool, sources: srcs, life, demand });
      if (r && (!best || r.score < best.score)) best = r;
    }
  }
  return best;
}

function solveSlots(slots, { pool, sources, life, demand }) {
  if (!slots.length) return { score: 0, tap: [], fromPool: {}, float: {}, life: 0 };
  const units = []; // { colors, snow, cost, pool?: color, src?: index, life? }
  for (const c of COLORS) for (let i = 0; i < (pool[c] || 0); i++) units.push({ colors: [c], cost: 0, pool: c });
  sources.forEach((s, si) => {
    const w = sourceWeight(s, demand) / s.units.length;
    for (const u of s.units) units.push({ colors: u, snow: s.snow, cost: w, src: si, pain: s.pain || {} });
  });
  const phyrexian = slots.filter((s) => s.phyrexian).length;
  for (let i = 0; i < Math.min(phyrexian, Math.floor(life / 2)); i++) units.push({ life: true, cost: 1000 });
  if (units.length < slots.length) return null;
  const cost = slots.map((s) => units.map((u) => {
    if (u.life) return s.phyrexian ? u.cost : Infinity;
    if (s.snow && !u.snow) return Infinity;
    if (s.colors && !u.colors.some((c) => s.colors.includes(c))) return Infinity;
    if (s.notSrc != null && u.src === s.notSrc) return Infinity;
    // a colour that hurts (a pain land's coloured mana) only when nothing painless will do
    const ok = s.colors ? u.colors.filter((c) => s.colors.includes(c)) : u.colors;
    if (u.pain && ok.every((c) => u.pain[c])) return u.cost + 3 + (s.colors ? 0 : (u.colors.length - 1) * 0.5);
    // a flexible unit spent on generic costs a little more than a plain one
    return u.cost + (s.colors ? 0 : (u.colors.length - 1) * 0.5);
  }));
  const match = assign(cost, slots.length, units.length);
  if (!match) return null;
  const res = { score: 0, tap: [], fromPool: {}, float: {}, life: 0 };
  const made = new Map(); // source index -> colours used
  match.forEach((j, i) => {
    const u = units[j], s = slots[i];
    res.score += cost[i][j];
    if (u.life) { res.life += 2; return; }
    const free = (cs) => (u.pain ? cs.filter((c) => !u.pain[c]) : cs);
    const fits = s.colors ? u.colors.filter((c) => s.colors.includes(c)) : u.colors;
    const color = s.colors ? (free(fits)[0] ?? fits[0]) : leastWanted(free(u.colors).length ? free(u.colors) : u.colors, demand);
    if (u.pool) res.fromPool[u.pool] = (res.fromPool[u.pool] || 0) + 1;
    else { if (!made.has(u.src)) made.set(u.src, []); made.get(u.src).push(color); }
  });
  for (const [si, used] of made) {
    const s = sources[si];
    const hurt = painOf(s.pain, used);
    const counter = s.counterCost && used.some((c) => s.counterCost.colors.includes(c)) ? s.counterCost.kind : null;
    res.tap.push({ uid: s.uid, made: used, name: s.name, extra: hurt ? (s.lifePaid ? `you paid ${hurt} life` : `it dealt ${hurt} damage to you`) : counter ? `removed a ${counter} counter` : s.extra, hurt, ...(s.sacrifice && { sacrifice: true }), ...(counter && { counter }), ...(s.gain && { gain: s.gain }), ...(s.stays && { stays: true }), ...(s.mill && { mill: s.mill }), ...(s.filtered && s.filter?.commanderCounters && { commanderCounters: true }) });
    // a source that makes more than was needed (Sol Ring for {1}) leaves the rest in the pool
    const rest = s.units.map((u) => u[0]);
    for (const c of used) { const k = rest.indexOf(c); if (k >= 0) rest.splice(k, 1); else rest.pop(); }
    for (const c of rest) res.float[c] = (res.float[c] || 0) + 1;
  }
  return res;
}
const leastWanted = (colors, demand) => [...colors].sort((a, b) => (demand[a] || 0) - (demand[b] || 0))[0];

// ---------- game-aware ----------
// Commander tax for casting this object now.
// Tax is counted for each commander by itself (rule 903.8). p.commanderCasts is every cast from the command zone; with two
// commanders p.commanderTax says whose they were ({ commanderId: n }), and is null with one.
export const castsOf = (game, o) => { const p = game.playerById(o?.owner); return (p?.commanderTax ? p.commanderTax[o.commanderId] : p?.commanderCasts) || 0; };
export const taxFor = (game, o) => (o.zone === 'command' && o.isCommander ? 2 * castsOf(game, o) : 0);
// A commander was cast from the command zone: count it and say what it costs next time.
export function countCommanderCast(game, obj, by) {
  const p = game.playerById(obj.owner);
  p.commanderCasts += 1;
  if (p.commanderTax) p.commanderTax[obj.commanderId] = (p.commanderTax[obj.commanderId] || 0) + 1;
  const n = castsOf(game, obj);
  game.emit('commanderCast', { pid: p.id, uid: obj.uid, casts: n, text: `${p.name} has cast ${p.commanderTax ? game.cardName(obj) : 'their commander'} ${n === 1 ? 'once' : `${n} times`} (tax now {${2 * n}}).` }, { by });
}

// Coloured pips the player's other cards in hand and command zone still want.
function demandFor(game, pid, exceptUid) {
  const demand = {};
  const z = game.zones.byPlayer[pid];
  for (const uid of [...(z?.hand || []), ...(z?.command || [])]) {
    if (uid === exceptUid) continue;
    for (const f of castFaces(game.card(game.objects.get(uid)?.card))) {
      for (const p of parseCost(f.cost).pips) for (const c of p.colors) demand[c] = (demand[c] || 0) + 1;
    }
  }
  return demand;
}

// The sources a manual payment may use: the listed uids, each an untapped mana source of yours.
export function pickSources(game, pid, pay) {
  const all = manaSources(game, pid);
  if (pay == null) return all;
  if (!Array.isArray(pay) || pay.length > 100) throw new GameError('Bad list of mana sources');
  const want = new Set(pay);
  for (const uid of want) if (!all.some((s) => s.uid === uid)) throw new GameError('You can only tap your own untapped mana sources');
  return all.filter((s) => want.has(s.uid));
}

// The payment for casting object o (face, X): null when it can't be paid.
// "This spell costs {1} less to cast for each creature on the battlefield" (a script's `costLess`).
// "Dragon spells you cast cost {1} less to cast" (a static { costLess: n, spells: 'Dragon' } on a
// permanent the caster controls): the type line of the face being cast has that word.
// "costs {2} less to cast if it targets a tapped creature" (costLessTapped): with its targets known
// (on cast), one of them tapped; before that (can it be cast?), any tapped permanent at all.
function reduced(game, o, cost, face = 0, targets = null) {
  const rule = scriptOf(game, o)?.costLess;
  const lessTapped = scriptOf(game, o)?.costLessTapped || 0;
  const onlyCreature = scriptOf(game, o)?.costLessTappedCreature;
  const tappedOne = (u) => { const t = game.objects.get(u); return t?.zone === 'battlefield' && t.tapped && (!onlyCreature || /\bCreature\b/.test(characteristics(game, t).type)); };
  const tappedOk = lessTapped && (targets ? targets.some(tappedOne) : game.zones.battlefield.some(tappedOne));
  // "costs {3} less to cast if it targets a creature that was dealt damage this turn" (Bitter Downfall)
  const lessDamaged = scriptOf(game, o)?.costLessDamaged || 0;
  const damagedOne = (u) => { const t = game.objects.get(u); return t?.zone === 'battlefield' && (t.damage > 0 || t.deathtouched); };
  const damagedOk = lessDamaged && (targets ? targets.some(damagedOne) : game.zones.battlefield.some(damagedOne));
  const me = (o.zone === 'exile' || o.zone === 'graveyard') && o.playableBy?.pid ? o.playableBy.pid : o.controller ?? o.owner; // someone else's card you may cast: your discounts
  const opps = (game.players || []).filter((p) => !p.lost && p.id !== me);
  let n = !rule ? 0 : rule === 'perCreature' ? game.zones.battlefield.filter((u) => /\bCreature\b/.test(characteristics(game, game.objects.get(u)).type)).length
    : rule === 'perOpponent' ? opps.length // undaunted
    : rule === 'perAttacking' || rule === 'perAttackingYou' ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.attacking && (rule === 'perAttacking' || x.controller === me)).length // Embercleave, Ancient Stone Idol
    : rule === 'perParty' ? partySize(game, me) // Journey to Oblivion (abilities.js)
    : rule === 'yourPower' ? game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x.controller === me && characteristics(game, x).creature).reduce((s, x) => s + Math.max(0, characteristics(game, x).power || 0), 0) // Ghalta, Primal Hunger
    : typeof rule === 'object' && rule.forEach ? countOf(game, rule.forEach, { controller: me, source: o.uid }) * (rule.times ?? 1) // "{1} less for each creature card in your graveyard" (Ghoultree)
    : rule === 'oppArtifactsMax' ? Math.max(0, ...opps.map((p) => game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === p.id && /\bArtifact\b/.test(characteristics(game, x).type); }).length)) // Cavern-Hoard Dragon
    : Number(rule) || 0;
  const type = castFaces(game.card(o.card))[face]?.type || '';
  // Affinity for artifacts: {1} less for each artifact you control
  // (and "Affinity for Foods": {1} less for each Food)
  const aff = /Affinity for (?:snow (land)|([A-Z]?[a-z]+?))s\b/.exec(castFaces(game.card(o.card))[face]?.text || game.card(o.card)?.text || ''); // "snow lands" (Icebreaker Kraken)
  if (aff && (castFaces(game.card(o.card))[face]?.keywords || game.card(o.card)?.keywords || []).some((k) => /^affinity/i.test(k))) {
    const t = aff[1] ? 'Land' : aff[2][0].toUpperCase() + aff[2].slice(1);
    n += game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === (o.controller ?? o.owner) && (t === 'Token' ? !!x.token : new RegExp(`\\b${t}\\b`).test(characteristics(game, x).type)) && (!aff[1] || /\bSnow\b/.test(characteristics(game, x).type)); }).length; // "Affinity for tokens" (Junk Winder)
  }
  // (an emblem's too: Saheeli, Filigree Master's "Artifact spells you cast cost {1} less to cast")
  const emblemStatics = (game.playerById(me)?.lost ? [] : game.playerById(me)?.emblems || []).flatMap((e) => e.static || []);
  for (const st of [...staticsOf(game, me), ...emblemStatics, ...eminenceOf(game, me, o)]) {
    if (!st.costLess || (!st.spells && !st.color && !st.notFromHand && !st.anySpell && !st.fromYard && !st.elsewhere)) continue;
    if (st.elsewhere && o.zone !== 'graveyard' && o.zone !== 'exile') continue; // "Spells you cast from your graveyard or from exile" (Doc Aurlock)
    if (st.firstX && (!/\{X\}/.test(castFaces(game.card(o.card))[face]?.cost || '') || (game.turn?.castLog?.[me] || []).some((x) => x.hasX))) continue; // "The first spell you cast with {X} in its mana cost each turn" (Zimone, Infinite Analyst)
    if (st.spellMvGe && manaValueOf(game, { ...o, face }) < st.spellMvGe) continue; // "Colorless spells you cast with mana value 7 or greater" (It That Heralds the End)
    if (st.onlyFx && !late[st.onlyFx]?.(game, me, o, face)) continue; // a one-off condition by name (Momo, Friendly Flier)
    if (st.firstCreature && game.turn?.creatureCast?.[me]) continue; // "The first creature spell you cast each turn" (Conduit of Ruin)
    if (st.fromYard && o.zone !== 'graveyard') continue; // "Spells you cast from your graveyard cost {2} less to cast." (Green Goblin) // anySpell: "The next spell you cast" (Saheeli, the Gifted)
    if (st.if && !checkIf(game, st.if, { controller: st.controller ?? me, source: st.source })) continue;
    if (st.notFromHand && o.zone === 'hand') continue; // Sage of the Beyond: "Spells you cast from anywhere other than your hand"
    // "Black creature spells", "Noncreature spells" (spells: '!Creature'), "Red spells" (color only)
    if (st.spells && (st.spells.startsWith('!') ? new RegExp(`\\b(?:${st.spells.slice(1)})\\b`).test(type) : !new RegExp(`\\b(?:${st.spells})\\b`).test(type))) continue;
    // "Colorless spells you cast cost {2} less" (Ugin, the Ineffable): color 'colorless'
    if (st.color && (st.color === 'colorless' ? (game.card(o.card)?.colors || []).length > 0 : !(game.card(o.card)?.colors || []).includes(st.color))) continue;
    if (st.sharesImprinted && !sharesImprint(game, st.source, type)) continue; // Semblance Anvil
    if (st.chosenCardType && !new RegExp(`\\b${game.objects.get(st.source)?.chosenCardType || 'none'}\\b`).test(type)) continue; // Cloud Key
    if (st.colorsAny && !(game.card(o.card)?.colors || []).some((c) => st.colorsAny.includes(c))) continue; // "that's red or green" (Goblin Anarchomancer)
    // "Creature spells you cast with power 4 or greater" (Goreclaw): the printed power of the face cast
    if (st.minPower != null && !((parseInt(castFaces(game.card(o.card))[face]?.pt?.[0] ?? game.card(o.card)?.pt?.[0], 10) || 0) >= st.minPower)) continue;
    // "Creature spells you cast of the chosen type" (Herald's Horn)
    if (st.chosen && !spendOk({ alts: [['Creature']], chosen: true }, spellOf(game, o, face), game.objects.get(st.source)?.chosenType)) continue;
    // "Creature and planeswalker spells you cast have affinity for artifacts" (Tezzeret, Master of the Bridge): costLess 'perArtifact'
    // "… cost {1} less to cast for each +1/+1 counter on ~" (Herald of War): { costLess: { forEach, times } }
    if (typeof st.costLess === 'object') { n += countOf(game, st.costLess.forEach, { controller: me, source: st.source }) * (st.costLess.times || 1); continue; }
    n += st.costLess === 'perArtifact' ? game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === me && /\bArtifact\b/.test(characteristics(game, x).type); }).length : st.costLess;
  }
  // "mana of any type can be spent to cast that spell" (Lidless Gaze, Hostage Taker): coloured pips become generic
  if ((o.zone === 'exile' || yardCastNow(game, o, me)) && o.playableBy?.anyMana) {
    const coloured = cost.pips.filter((x) => x.kind === 'mana').length;
    cost = { ...cost, generic: cost.generic + coloured, pips: cost.pips.filter((x) => x.kind !== 'mana') };
  }
  // "costs {2} less to cast if it targets a blue spell" (Mystical Dispute): { costLessTarget: { n, filter } }; before its targets are
  // known, whether there is one it could target
  const lt = scriptOf(game, o)?.costLessTarget;
  if (lt && (targets ? targets.map((u) => game.objects.get(u) || u) : [...game.zones.battlefield, ...game.zones.stack].map((u) => game.objects.get(u))).some((x) => x && matches(game, lt.filter, x, { controller: me, source: o.uid }))) n += lt.n;
  // Strong Back: "Aura spells you cast that target enchanted creature cost {3} less to cast." (before the target is known: if they could)
  if (/\bAura\b/.test(type)) for (const st of staticsOf(game, me)) if (st.auraLessOnHost) { const host = game.objects.get(st.source)?.attachedTo; if (host && (!targets?.length || targets.includes(host))) n += st.auraLessOnHost; }
  // "Spells you cast that target a creature cost {2} less to cast." (Killian, Ink Duelist); before the target is known: if they could
  for (const st of staticsOf(game, me)) if (st.creatureTargetLess && (targets ? targets.some((u) => game.objects.get(u)?.zone === 'battlefield' && characteristics(game, game.objects.get(u)).creature) : /\bAura\b/.test(type) ? scriptOf(game, o)?.aura === 'creature' : /"target2?":"[^"]*(creature|any|permanent)/.test(JSON.stringify([scriptOf(game, o)?.spell, scriptOf(game, o)?.modes])))) n += st.creatureTargetLess;
  if (tappedOk) n += lessTapped;
  if (damagedOk) n += lessDamaged;
  // "Flashback … This spell costs {X} less to cast this way, where X is the greatest mana value of a commander you own on the battlefield or in the command zone." (Visions of Glory)
  if (o.zone === 'graveyard' && scriptOf(game, o)?.flashbackLessCommanderMv) {
    const mine = [...game.objects.values()].filter((x) => x.isCommander && x.owner === me && (x.zone === 'battlefield' || x.zone === 'command'));
    n += Math.max(0, ...mine.map((x) => game.card(x.card)?.mv ?? game.card(x.card)?.cmc ?? 0));
  }
  const lessIf = scriptOf(game, o)?.costLessIf; // "costs {1} less to cast if you control a creature with a +1/+1 counter on it"
  if (lessIf && checkIf(game, lessIf.if, { controller: me, source: o.uid })) n += lessIf.n;
  // Kasmina, Enigmatic Mentor: "Spells your opponents cast that target a creature or planeswalker you control cost {2} more to cast."
  let more = 0;
  for (const st of allStatics(game)) {
    if (!st.taxTargeting || st.controller === me || !targets?.length) continue;
    if (targets.some((u) => { const t = game.objects.get(u); return t?.zone === 'battlefield' && t.controller === st.controller && /\b(Creature|Planeswalker)\b/.test(characteristics(game, t).type); })) more += st.taxTargeting;
  }
  // Dovin, Hand of Control: "Artifact, instant, and sorcery spells your opponents cast cost {1} more to cast."
  // spells: 'A|B' (any of those types), '!Creature' (Thalia: "Noncreature spells"), '' (every spell)
  const taxed = (spells) => !spells || (spells.startsWith('!') ? !new RegExp(`\\b(?:${spells.slice(1)})\\b`).test(type) : new RegExp(`\\b(?:${spells})\\b`).test(type));
  for (const st of allStatics(game)) if (st.taxOpponentSpells && st.controller !== me && taxed(st.taxOpponentSpells.spells) && (!st.taxOpponentSpells.yourTurn || game.turn?.active === st.controller)) more += st.taxOpponentSpells.n;
  // Feroz's Ban: "Creature spells cost {2} more to cast." (everyone's)
  for (const st of allStatics(game)) if (st.taxAllSpells && taxed(st.taxAllSpells.spells) && !(st.taxAllSpells.notOwnTurn && game.turn?.active === me)) more += st.taxAllSpells.n; // notOwnTurn: Defense Grid
  more += moreElsewhere(game, me, o); // Aven Interrupter
  n += lessForAll(game); // Helm of Awakening
  more += late.costMore?.(game, me, o, face) || 0; // Disruptor Flute, Damping Sphere
  // "Spells your opponents cast that target this creature cost {2} more to cast." (Icefall Regent)
  for (const st of allStatics(game)) if (st.taxTargetingSelf && st.controller !== me && targets?.includes(st.source)) more += st.taxTargetingSelf;
  // Monastery Siege: "Spells your opponents cast that target you or a permanent you control cost {2} more to cast."
  for (const st of allStatics(game)) if (st.taxTargetingYours && st.controller !== me && targets?.some((u) => u === st.controller || (game.objects.get(u)?.zone === 'battlefield' && game.objects.get(u).controller === st.controller))) more += st.taxTargetingYours;
  if (o.zone === 'exile' && o.playableBy?.more) more += o.playableBy.more; // "A spell cast this way costs {2} more to cast." (Elite Spellbinder)
  if (more) cost = { ...cost, generic: cost.generic + more };
  // "This spell costs {U} less to cast for each instant and sorcery spell you've cast this turn." (Demilich): { costLessPips: { color, forEach } }
  const lp = scriptOf(game, o)?.costLessPips;
  if (lp) { let k = countOf(game, lp.forEach, { controller: me, source: o.uid }); cost = { ...cost, pips: cost.pips.filter((p) => !(k > 0 && p.kind === 'mana' && p.colors.length === 1 && p.colors[0] === lp.color && k-- > 0)) }; }
  cost = greenByLife(game, me, o, face, wubrgLess(game, me, o, face, cost)); // Morophon, Defiler of Vigor
  cost = anyColorPips(game, me, blackByLife(game, me, cost)); // K'rrik, Chromatic Orrery
  const atLeast = late.atLeast?.(game); // Trinisphere
  if (atLeast) cost = { ...cost, atLeast };
  if (scriptOf(game, o)?.noManaSpent) cost = { ...cost, noMana: true }; // "You can't spend mana to cast this spell." (Hogaak)
  return n ? { ...cost, less: (cost.less || 0) + n } : cost; // taken off the generic part, X included
}

// Convoke and delve: what tapped creatures / exiled graveyard cards pay for. help = { colors: [[…]…]
// (each convoking creature's colours), delve: n } -> the cost left. A creature pays a coloured pip of
// one of its colours if there is one left, else {1}; each delved card pays {1}.
export function helped(cost, help) {
  if (!help) return cost;
  const out = { ...cost, pips: [...cost.pips], ...(cost.atLeast && { full: cost }) };
  let less = help.delve || 0;
  for (const cs of help.colors || []) {
    const i = out.pips.findIndex((pp) => pp.kind === 'mana' && pp.colors.some((c) => cs.includes(c)));
    if (i >= 0) out.pips.splice(i, 1); else less++;
  }
  return less ? { ...out, less: (out.less || 0) + less } : out;
}
// Waterbend: "As an additional cost to cast this spell, (you may) waterbend {5}": each artifact or creature you tap helps
// by paying {1} of it. -> { cost, may } | null. The optional one is paid like kicker (kickerOf).
export function waterbendOf(card) {
  const m = /^As an additional cost to cast this spell, (you may )?waterbend (\{(?:\d+|X)\})/m.exec(card?.text || '');
  return m ? { cost: m[2], may: !!m[1] } : null;
}
// What an untapped artifact or creature of yours could be tapped for: the ones that can help waterbend
export const waterbenders = (game, pid, except = null) => game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return u !== except && x.controller === pid && !x.tapped && /\b(Artifact|Creature)\b/.test(characteristics(game, x).type); });
// The fewest of them that make `cost` payable (null: not even with all): creatures that can't attack anyway, then the smallest.
// opts: what solve() takes, sources from all your permanents.
export function waterHelp(game, cost, opts, helpers) {
  const power = (u) => characteristics(game, game.objects.get(u)).power || 0;
  const order = [...helpers].sort((a, b) => (!!game.objects.get(b).summoningSick - !!game.objects.get(a).summoningSick) || (power(a) - power(b)));
  for (let n = 0; n <= order.length; n++) { const tapped = order.slice(0, n), pay = waterPay(cost, opts, tapped); if (pay) return { tapped, payment: pay }; }
  return null;
}
export const waterPay = (cost, opts, tapped) => {
  const room = (cost.generic || 0) + (cost.x || 0) * (opts.x || 0);
  return tapped.length > room ? null : solve(helped(cost, { delve: tapped.length }), { ...opts, sources: opts.sources.filter((s) => !tapped.includes(s.uid)) });
};
// Whether a card can be cast with convoke / delve -> { convoke, delve } (keywords).
export function castHelpOf(card) {
  const ks = (card?.keywords || []).map((k) => k.toLowerCase());
  const improvise = ks.includes('improvise') || /^Improvise\b/m.test(card?.text || '');
  return { convoke: ks.includes('convoke'), delve: ks.includes('delve'), improvise, waterbend: waterbendOf(card) };
}
// Everything that could help pay for o: my untapped creatures (convoke) or artifacts (improvise: each
// pays {1}), my other graveyard cards (delve).
export function helpAvailable(game, pid, o, { kicked = false } = {}) {
  const h = castHelpOf(game.card(o.card));
  if (!h.improvise && !/\bArtifact\b/.test(game.card(o.card)?.type || '') && staticsOf(game, pid).some((s) => s.improviseNonartifact)) h.improvise = true; // Inspiring Statuary
  const convokeGiven = !h.convoke && staticsOf(game, pid).some((s) => (s.exileConvoke && o.zone === 'exile' && !(s.exileConvoke === 'noncreature' && /\bCreature\b/.test(castFaces(game.card(o.card))[0]?.type || ''))) || (s.grantConvoke && new RegExp(`\\b${s.grantConvoke}\\b`).test(game.card(o.card)?.type || ''))); // "Spells you cast from exile have convoke." (Hoarding Broodlord)
  if (convokeGiven) h.convoke = true;
  if (!h.improvise && game.turn && game.playerById(pid)?.nextImprovise === game.turn.number) h.improvise = true; // Archway of Innovation
  { const mist = handHelp(game, pid, o); if (mist) return { creatures: [], graveyard: mist.cards, handHelp: { each: mist.each, label: mist.label } }; } // March of Swirling Mist: cards of the hand, {2} each
  if (h.waterbend) return { waterbend: h.waterbend, creatures: !h.waterbend.may || kicked ? waterbenders(game, pid) : [], graveyard: [] };
  return {
    creatures: h.convoke || h.improvise ? game.zones.battlefield.filter((u) => { const x = game.objects.get(u); const c = characteristics(game, x); return x.controller === pid && !x.tapped && ((h.convoke && c.creature) || (h.improvise && /\bArtifact\b/.test(c.type))); }) : [],
    ...(h.improvise && { improvise: true, convoke: h.convoke }), ...(convokeGiven && { convokeGiven }),
    graveyard: h.delve ? (game.zones.byPlayer[pid]?.graveyard || []).filter((u) => u !== o.uid) : [],
  };
}
// Each tapped helper pays {1} or one of its colours (convoke; an artifact tapped to improvise pays {1}).
export const helpFrom = (game, creatures, graveyard, card = null, convokeGiven = false) => {
  if (!creatures?.length && !graveyard?.length) return null;
  const h = card ? castHelpOf(card) : { convoke: true };
  const colorsOf = (u) => { const c = characteristics(game, game.objects.get(u)); return (h.convoke || convokeGiven) && c.creature ? c.colors || [] : []; };
  return { colors: (creatures || []).map(colorsOf), delve: (graveyard || []).length * (scriptByName(card?.name, card)?.exileHandLess?.each || 1) };
};

// The fewest helpers that let this face be cast: graveyard cards first (delve), then creatures or
// artifacts that can't attack anyway (summoning sick), then the smallest. -> { convoke: [uid…], delve: [uid…] }
export function leastHelp(game, p, o, face, av = helpAvailable(game, p.id, o), costStr = null) {
  const card = game.card(o.card);
  const power = (u) => characteristics(game, game.objects.get(u)).power || 0;
  const creatures = [...av.creatures].sort((a, b) => (!!game.objects.get(b).summoningSick - !!game.objects.get(a).summoningSick) || (power(a) - power(b)));
  const order = [...av.graveyard.map((u) => ['delve', u]), ...creatures.map((u) => ['convoke', u])];
  const pick = { convoke: [], delve: [] };
  for (const [k, u] of order) {
    pick[k].push(u);
    if (maxX(game, p, o, face, costStr, { ...helpFrom(game, pick.convoke, pick.delve, card, av.convokeGiven), tapped: pick.convoke }) >= 0) return pick;
  }
  return null;
}

// A cost with a spell's waterbend added, when it has to be paid
const withWater = (game, o, cost) => { const w = waterbendOf(game.card(o.card)); return w && !w.may ? `${cost || ''}${w.cost}` : cost; };
export function paymentFor(game, p, o, { face = 0, x = 0, pay = null, cost: costStr = null, help = null, targets = null } = {}) {
  const f = castFaces(game.card(o.card))[face];
  const cost = helped(reduced(game, o, parseCost(withWater(game, o, costStr ?? f?.cost)), face, targets), help);
  const busy = new Set(help?.tapped || []);
  const sources = sourcesFor(game, pickSources(game, p.id, pay), spellOf(game, o, face)).filter((s) => !busy.has(s.uid));
  return {
    cost, face: f, tax: taxFor(game, o),
    payment: solve(cost, { pool: cost.noMana ? {} : poolFor(game, p, o, face), sources: cost.noMana ? [] : sources, life: p.life, x, extraGeneric: taxFor(game, o), demand: demandFor(game, p.id, o.uid) }),
  };
}

// The largest X this face can be cast with (0 when there is no X, -1 when it can't be cast at all).
export function maxX(game, p, o, face = 0, costStr = null, help = null) {
  const f = castFaces(game.card(o.card))[face];
  const cost = helped(reduced(game, o, parseCost(withWater(game, o, costStr ?? f?.cost)), face), help);
  // convoke creatures also tap for mana: leave out the ones that help
  const busy = new Set(help?.tapped || []);
  const args = { pool: cost.noMana ? {} : poolFor(game, p, o, face), sources: cost.noMana ? [] : sourcesFor(game, manaSources(game, p.id), spellOf(game, o, face)).filter((s) => !busy.has(s.uid)), life: p.life, extraGeneric: taxFor(game, o) };
  if (!solve(cost, { ...args, x: 0 })) return -1;
  if (!cost.x) return 0;
  let x = 0;
  while (x < X_MAX && solve(cost, { ...args, x: x + 1 })) x++;
  return x;
}

// The creature cards in a player's graveyard ("As an additional cost to cast this spell, exile a creature card from your graveyard").
export const creatureCardsIn = (game, pid, except) => (game.zones.byPlayer[pid]?.graveyard || []).filter((u) => u !== except && /\bCreature\b/.test(game.card(game.objects.get(u)?.card)?.type || ''));

// "Splice onto Arcane {1}{R}" (Desperate Ritual): the other cards in hand that can be spliced onto this spell. Only untargeted ones, onto a
// spell that runs by itself. -> [{ uid, name, cost }]
export function spliceCards(game, pid, o, face = 0) {
  const f = castFaces(game.card(o.card))[face];
  if (!/\bArcane\b/.test(f?.type || '') || !scriptByName(f.name, game.card(o.card))?.spell) return [];
  return (game.zones.byPlayer[pid]?.hand || []).filter((u) => u !== o.uid).flatMap((u) => {
    const card = game.card(game.objects.get(u).card), sp = scriptByName(card?.name, card);
    return sp?.splice && sp.spell?.every((x) => !x.target) ? [{ uid: u, name: card.name, cost: sp.splice }] : [];
  });
}

// Kicker: an optional additional cost ("Kicker {4}", "Multikicker {2}": any number of times) -> { cost, multi } | null.
// "Each Sliver spell you cast has replicate. The replicate cost is equal to its mana cost." (Hatchery Sliver): a static's grantReplicate,
// for a spell with no kicker of its own
const payableWith = (...a) => late.optionalWith(...a); // (castableFor has a `late` of its own)
export function kickerFor(game, pid, card, face = 0) {
  const own = kickerOf(card, face);
  if (own || !card) return own;
  { const opt = scriptByName(castFaces(card)[face]?.name || card.name, card)?.optional; if (opt) return { cost: '{0}', multi: false, ...opt }; } // "you may collect evidence 6", "you may blight 2": { optional: { word, evidence | blight } }
  if (scriptByName(castFaces(card)[face]?.name || card.name, card)?.gift) return { cost: '{0}', multi: false, word: 'Gift' }; // "You may promise an opponent a gift as you cast this spell."
  const type = castFaces(card)[face]?.type || card.type || '';
  const g = staticsOf(game, pid).find((s) => s.grantReplicate && new RegExp(`\\b${s.grantReplicate}\\b`).test(type));
  const cost = castFaces(card)[face]?.cost ?? card.cost;
  return g && cost ? { cost: g.replicateCost || cost, multi: true, word: 'Replicate' } : givenOffspring(game, pid, type);
}
export function kickerOf(card, face = 0) {
  const text = (card?.faces?.length > 1 ? card.faces[face]?.text : null) ?? card?.text ?? card?.faces?.[0]?.text ?? '';
  const tk = /^Kicker—Tap an untapped ([A-Z][a-z]+) you control\b/m.exec(text); // Blood Tribute: a creature tapped in place of mana
  if (tk) return { cost: '', multi: false, tapType: tk[1] };
  const m = /^(?:(Multi)?[Kk]icker|(Offspring|Buyback|Squad|Replicate)) ((?:\{[^}]+\})+)(?: \(|$)/m.exec(text); // offspring and buyback: an optional cost paid like kicker
  if (/^Kicker \{X\}(?:[. (]|$)/m.test(text)) return { cost: '{1}', multi: true, word: 'Kicker (X)' }; // Thieving Skydiver: X is how many times {1} was paid
  const water = m ? null : waterbendOf(card);
  if (water) return water.may ? { cost: water.cost, multi: false, word: 'Waterbend' } : null;
  return m ? { cost: m[3], multi: !!m[1] || /^(Squad|Replicate)$/.test(m[2] || ''), ...(m[2] && { word: m[2] }), ...(m[2] === 'Buyback' && { buyback: true }) } : null;
}
// The cost with kicker paid `times` times on top.
export const kickedCost = (base, kicker, times) => (times > 0 && kicker ? `${base || ''}${kicker.cost.repeat(times)}` : base);

// Alternative costs a card has from its keywords (flashback, evoke, spectacle), read from its text:
// [{ alt, cost, from?: 'graveyard', ok: whether its condition holds now }].
export function altCostsFor(game, pid, card, o = null) {
  if (!card) return [];
  const out = [];
  // Miracle: the first card you drew this turn, cast for its miracle cost at any time this turn while it stays in hand
  const text = card.text || card.faces?.[0]?.text || ''; // a two-faced card's text is on its faces
  const mir = /^Miracle ((?:\{[^}]+\})+)/m.exec(text);
  if (mir && o?.zone === 'hand' && o.miracle != null && o.miracle === game.turn?.number) out.push({ alt: 'miracle', cost: mir[1], from: 'hand', ok: true, anyTime: true });
  // "Nonland cards in your hand have miracle {0}." (Molecule Man)
  else if (o?.zone === 'hand' && o.miracle != null && o.miracle === game.turn?.number && !isLandType(castFaces(card)[0].type)) { const g = staticsOf(game, pid).find((s) => s.grantMiracle); if (g) out.push({ alt: 'miracle', cost: g.grantMiracle, from: 'hand', ok: true, anyTime: true }); }
  // "You may cast spells from your hand without paying their mana costs." (Tamiyo, Field Researcher's emblem)
  if ((!o || o.zone === 'hand') && ((game.playerById(pid)?.emblems || []).some((e) => (e.static || []).some((s) => s.castFromHandFree && (s.turn == null || s.turn === game.turn?.number))) || (o && !isLandType(castFaces(card)[0].type) && staticsOf(game, pid).some((s) => s.castFromHandFree)))) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: true });
  if (!out.some((x) => x.alt === 'free') && o && castsFree(game, staticsOf(game, pid), o)) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: true }); // Dracogenesis
  const em = (k) => (game.playerById(pid)?.emblems || []).some((e) => (e.static || []).some((s) => s[k]));
  // "Once during each of your turns, you may cast a spell without paying its mana cost." (Chandra, Pride of Avishkar's emblem)
  // (One with the Multiverse: from your hand or the top of your library)
  const onceFree = () => staticsOf(game, pid).some((s) => s.freeOncePerYourTurn);
  if ((!o || o.zone === 'hand' || o.zone === 'library') && game.turn?.active === pid && game.playerById(pid)?.freeOnceTurn !== game.turn?.number && !out.some((x) => x.alt === 'free') && (o?.zone === 'library' ? onceFree() && !!castFromTopBy(game, pid, o) : em('freeOncePerYourTurn') || onceFree())) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: true, once: true });
  // "Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand." (Darksteel Monolith)
  if (o?.zone === 'hand' && !(card.colors || []).length && !/\bLand\b/.test(card.type || '') && !out.some((x) => x.alt === 'free')) {
    const used = game.playerById(pid)?.monolith;
    if (staticsOf(game, pid).filter((s) => s.freeColorlessEachTurn).length > (used?.turn === game.turn?.number ? used.n : 0)) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: true, monolith: true });
  }
  { const e = energyInstead(game, pid, card, o); if (e) out.push(e); } // Nissa, Worldsoul Speaker
  { const e = givenEvoke(game, pid, card, o); if (e) out.push(e); } // Ashling, the Limitless
  // Fuse: both halves cast from the hand, for both costs (effects.js scriptFor puts their effects together)
  if (o?.zone === 'hand' && card.layout === 'split' && [...(card.keywords || []), ...(card.faces?.[0]?.keywords || [])].some((k) => /^fuse$/i.test(k))) out.push({ alt: 'fuse', cost: card.faces.map((f) => f.cost || '').join(''), from: 'hand', ok: true });
  // Evoke with an exiled card for its cost (Endurance), for a script that sacrifices it when evoked
  const ev = o?.zone === 'hand' && /^Evoke—Exile an? (white|blue|black|red|green) card from your hand/m.exec(text);
  if (ev && scriptByName(card.name, card)?.triggers?.some((t) => t.if === 'evoked')) { const pitch = { n: 1, color: { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[ev[1]] }; out.push({ alt: 'evoke', cost: '{0}', from: 'hand', ok: pitchCards(game, pid, pitch, o.uid).length > 0, why: `you have another ${ev[1]} card to exile`, exileFromHand: pitch }); }
  // "If this spell is the first spell you've cast this game, you may cast it without paying its mana cost." (Once Upon a Time)
  if (o?.zone === 'hand' && !out.some((x) => x.alt === 'free') && !game.playerById(pid)?.castEver && scriptByName(card.name, card)?.freeFirstSpell) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: true });
  // "You may pay {W} and tap four untapped creatures you control with flying rather than pay …" (Sephara): { tapAlt }
  const ta = o && (['hand', 'command'].includes(o.zone) || (o.zone === 'graveyard' && scriptByName(card.name, card)?.tapAlt?.alt === 'flashback')) && tapAlt(game, pid, scriptByName(card.name, card)?.tapAlt, o);
  if (ta) out.push(ta);
  // "Flashback—Sacrifice three creatures." (Dread Return), "You may sacrifice a nontoken white creature rather than pay …" (Flare of Fortitude)
  const sa = o && scriptByName(card.name, card)?.sacrificeAlt;
  if (sa) {
    const can = game.zones.battlefield.filter((u) => sacOk(game, sa.filter, game.objects.get(u), { controller: pid, source: o.uid }));
    out.push({ alt: sa.alt, cost: '{0}', from: sa.alt === 'flashback' ? 'graveyard' : 'hand', ok: can.length >= sa.n, why: `you have ${sa.n} ${sa.label} to sacrifice`, sacrificeAlt: { n: sa.n, label: sa.label, can } });
  }
  // "Instant and sorcery cards in your graveyard have retrace." (Wrenn and Six's emblem)
  if ((!o || o.zone === 'graveyard') && /\b(?:Instant|Sorcery)\b/.test(card.type || '') && !(card.keywords || []).some((w) => /^retrace$/i.test(w)) && em('retraceInstantSorcery')) {
    out.push({ alt: 'retrace', cost: card.cost, from: 'graveyard', ok: (game.zones.byPlayer[pid]?.hand || []).some((u) => /\bLand\b/.test(game.card(game.objects.get(u)?.card)?.type || '')), discardLand: true });
  }
  for (const k of (card.keywords || []).map((w) => w.toLowerCase())) {
    const def = KEYWORDS[k];
    const alt = def?.alt?.(text);
    if (!alt) continue;
    const ok = (def.if !== 'opponentLostLife' || game.players.some((x) => x.id !== pid && !x.lost && x.lostLifeThisTurn))
      && (def.if !== 'tappedCreature' || game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === pid && x.tapped && /\bCreature\b/.test(characteristics(game, x).type); })) && (!alt.life || (game.playerById(pid)?.life ?? 0) >= alt.life)
      && (def.if !== 'unblockedAttacker' || late.sneakers(game, pid).length > 0) // sneak
      && (def.if !== 'assassinHit' || !!game.turn?.assassinHit?.[pid]) // freerunning
      && (def.if !== 'castAnother' || (game.turn?.spellsCast?.[pid] || 0) > 0)
      && (def.if !== 'discardedNow' || (o?.discardedTurn != null && o.discardedTurn === game.turn?.number))
      && (def.if !== 'cardInHand' || (game.zones.byPlayer[pid]?.hand || []).length > 0)
      // escape: enough other cards in your graveyard to exile
      && (def.if !== 'escapeExile' || (game.zones.byPlayer[pid]?.graveyard || []).filter((u) => u !== o?.uid).length >= (alt.exileOthers || 0))
      // foretell: a card you foretold on an earlier turn
      && (def.if !== 'landInHand' || (game.zones.byPlayer[pid]?.hand || []).some((u) => { const c = game.card(game.objects.get(u)?.card); return !!c && /\bLand\b/.test(c.type || ''); }))
      && (def.if !== 'foretold' || (o?.zone === 'exile' && o.owner === pid && o.foretold != null && o.foretold < (game.turn?.number ?? 0)));
    if (def.if === 'foretold' && !(o?.zone === 'exile' && o.foretold != null)) continue;
    if (def.if === 'madness' && !(o?.zone === 'exile' && o.madness != null && o.owner === pid && o.madness === game.turn?.number)) continue; // madness: only the card discarded into exile this turn
    out.push({ alt: k, ...(alt.impending && { impending: alt.impending }), cost: alt.cost === 'own' ? card.cost : alt.cost, from: k === 'blitz' && o?.zone === 'graveyard' && /from your graveyard using its blitz ability/.test(text) ? 'graveyard' : def.from || 'hand', ok, ...(def.why && { why: def.why }), ...(alt.discardLand && { discardLand: true }), ...(alt.discardAny && { discardAny: true }), ...(alt.life && { life: alt.life }), ...(alt.face && { face: alt.face }), ...(alt.faceDown && { faceDown: true, morph: alt.morph }), ...(alt.exileOthers && { exileOthers: alt.exileOthers }) });
  }
  // "You may pay {0} rather than pay the mana cost for Zombie creature spells you cast." (Rooftop Storm): { payZeroFor: handCardFits spec }
  if (o && ['hand', 'command'].includes(o.zone) && !out.some((x) => x.alt === 'free') && staticsOf(game, pid).some((x) => x.payZeroFor && handCardFits(game, o, x.payZeroFor))) out.push({ alt: 'free', cost: '{0}', from: o.zone, ok: true });
  { const t = ['hand', 'command'].includes(o?.zone) && !/\bLand\b/.test(card.type || '') && !out.some((x) => x.alt === 'free') && byCounters(game, pid, o); if (t) out.push(t); } // As Foretold
  // "Once during each of your turns, you may cast a Zombie creature spell from your graveyard." (Gisa and Geralf, Karador,
  // Lurrus, Danitha, Rivaz): its own cost, once per source each of your turns (sandbox.js marks p.yardOnce)
  if (o?.zone === 'graveyard' && o.owner === pid && (game.turn?.active === pid || staticsOf(game, pid).some((x) => x.castFromYardOnce && x.anyTurn))) {
    const used = game.playerById(pid)?.yardOnce;
    const s = staticsOf(game, pid).find((x) => x.castFromYardOnce && (x.anyTurn || game.turn?.active === pid) && !(used?.turn === game.turn?.number && used.from.includes(x.source)) && (!x.castFromYardOnce.fresh || game.turn?.freshYard?.[o.uid]) && handCardFits(game, o, x.castFromYardOnce)); // fresh: put there from anywhere but the battlefield this turn (Banon)
    if (s) out.push({ alt: 'graveyard', cost: card.cost, from: 'graveyard', ok: !s.castFromYardOnce.exileOthers || (game.zones.byPlayer[pid]?.graveyard || []).length > s.castFromYardOnce.exileOthers, ...(s.castFromYardOnce.exileOthers && { exileOthers: s.castFromYardOnce.exileOthers, why: `you have ${s.castFromYardOnce.exileOthers} other cards in your graveyard to exile` }), yardOnce: s.source, ...(s.castFromYardOnce.exileAfter && { yardOnceExile: true }), ...(s.castFromYardOnce.tapped && { entersTapped: true }), ...(s.yardGift && { yardGift: s.yardGift }) });
    // "cast a permanent spell of each permanent type from your graveyard" (Muldrotha)
    else if (game.turn?.active === pid) { const slot = card.cost && tideSlot(game, pid, castFaces(card)[0].type); if (slot) out.push({ alt: 'graveyard', cost: castFaces(card)[0].cost, from: 'graveyard', ok: true, yardOnce: slot }); }
  }
  { const by = o && broodYard(game, pid, o, card); if (by && !out.some((x) => x.alt === 'graveyard')) out.push(by); } // Exploration Broodship
  // "During your turn, nonland permanent cards in your graveyard have retrace." (Six)
  if (o?.zone === 'graveyard' && o.owner === pid && card.cost && isPermanentType(card.type) && !/\bLand\b/.test(card.type || '') && !out.some((x) => x.alt === 'retrace') && staticsOf(game, pid).some((s) => s.retracePermanents)) {
    out.push({ alt: 'retrace', cost: card.cost, from: 'graveyard', ok: (game.zones.byPlayer[pid]?.hand || []).some((u) => /\bLand\b/.test(game.card(game.objects.get(u)?.card)?.type || '')), discardLand: true });
  }
  // "Each nonland card in your graveyard has mayhem. The mayhem cost is equal to its mana cost." (Green Goblin)
  if (o?.zone === 'graveyard' && o.owner === pid && card.cost && !/\bLand\b/.test(card.type || '') && o.discardedTurn != null && o.discardedTurn === game.turn?.number && !out.some((x) => x.alt === 'mayhem') && staticsOf(game, pid).some((s) => s.mayhemAll)) out.push({ alt: 'mayhem', cost: card.cost, from: 'graveyard', ok: true });
  // "Each legendary spell you cast that's one or more colors has web-slinging {G}{W}{U}." (Amazing Spider-Man)
  if (o && ['hand', 'command'].includes(o.zone) && /\bLegendary\b/.test(card.faces?.length > 1 ? card.faces[0].type || '' : card.type || '') && (card.colors?.length || card.faces?.[0]?.colors?.length) && !out.some((x) => x.alt === 'web-slinging')) {
    const ws = staticsOf(game, pid).find((s) => s.webSlingLegends)?.webSlingLegends;
    if (ws) out.push({ alt: 'web-slinging', cost: ws, from: 'hand', ok: game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === pid && x.tapped && /\bCreature\b/.test(characteristics(game, x).type); }), why: 'you have a tapped creature to return' });
  }
  // "Assassin spells you cast have freerunning {B}{B}." (Ezio Auditore da Firenze)
  if (o && ['hand', 'command', 'exile'].includes(o.zone) && !/\bLand\b/.test(castFaces(card)[0]?.type || '') && !out.some((x) => x.alt === 'freerunning')) {
    const give = staticsOf(game, pid).find((s) => s.assassinFreerunning)?.assassinFreerunning;
    if (give && typeWord(game, o, 'Assassin')) out.push({ alt: 'freerunning', cost: give, from: 'hand', ok: !!game.turn?.assassinHit?.[pid], why: 'you dealt combat damage to a player this turn with an Assassin or commander', noX: true });
  }
  // "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus exile three other cards" (Underworld Breach)
  if (o?.zone === 'graveyard' && o.owner === pid && card.cost && !/\bLand\b/.test(card.type || '') && !out.some((x) => x.alt === 'escape')) {
    const n = staticsOf(game, pid).find((s) => s.escapeAll)?.escapeAll;
    if (n) out.push({ alt: 'escape', cost: card.cost, from: 'graveyard', ok: (game.zones.byPlayer[pid]?.graveyard || []).length > n, exileOthers: n });
  }
  // "You may cast this card from your graveyard (as long as you control a Zombie)." (Skaab Ruinator, Gravecrawler):
  // its own cost, from the graveyard; it isn't exiled after
  // "You may cast this card from your graveyard by exiling four instant and/or sorcery cards from your graveyard in addition to paying its
  // other costs." (Demilich): { yardCastExile: { n, types } }
  const yce = o ? scriptOf(game, o)?.yardCastExile : null;
  if (yce && o.zone === 'graveyard' && o.owner === pid) out.push({ alt: 'from graveyard', cost: card.cost, from: 'graveyard', ok: (game.zones.byPlayer[pid]?.graveyard || []).filter((u) => u !== o.uid && new RegExp(`\\b(?:${yce.types})\\b`).test(game.card(game.objects.get(u)?.card)?.type || '')).length >= yce.n, exileOthers: yce.n, exileTypes: yce.types });
  const fromYard = o ? scriptOf(game, o)?.castFromGraveyard : null;
  if (fromYard && o.zone === 'graveyard' && o.owner === pid) {
    const ok = (!fromYard.ifControl || game.zones.battlefield.filter((u) => { const x = game.objects.get(u); return x.controller === pid && matches(game, fromYard.ifControl, x, { controller: pid, source: o.uid }); }).length >= (fromYard.n || 1)) // n: "three or more tapped Pirates and/or Vehicles" (The Indomitable)
      && (!fromYard.countersOff || countersToSpend(game, pid, o, fromYard.countersOff));
    out.push({ alt: 'graveyard', cost: fromYard.cost || card.cost, from: 'graveyard', ok, ...(fromYard.discard && { discardAny: true }), ...(fromYard.countersOff && { countersOff: fromYard.countersOff }) }); // discard: "by discarding a card in addition to paying its other costs" (Dragon Man)
  }
  if (o?.zone === 'graveyard' && ((o.flashbackGiven != null && o.flashbackGiven === game.turn?.number) || (card.cost && /\b(?:Instant|Sorcery)\b/.test(card.type || '') && staticsOf(game, pid).some((s) => s.yardFlashback))) && o.owner === pid && !out.some((a) => a.alt === 'flashback')) out.push({ alt: 'flashback', cost: card.cost, from: 'graveyard', ok: true }); // Snapcaster Mage
  // "You may pay {1}{B} rather than pay this spell's mana cost." (Baleful Mastery, the Bringers): { payInstead }
  // "If you control a commander, you may cast this spell without paying its mana cost." (Flawless Maneuver and its cycle)
  if (o?.zone === 'hand' && /^If you control a commander, you may cast this spell without paying its mana cost\.$/m.test(text)) out.push({ alt: 'free', cost: '{0}', from: 'hand', ok: game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.isCommander && x.controller === pid; }) });
  // "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast." (Fist of Suns)
  if (['hand', 'command'].includes(o?.zone) && !/^(?:Basic )?(?:Snow )?(?:Legendary )?Land\b/.test(card.type || '') && staticsOf(game, pid).some((s) => s.payFiveColors)) out.push({ alt: 'Fist of Suns', cost: '{W}{U}{B}{R}{G}', from: 'hand', ok: true });
  // "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G}
  // rather than pay this spell's mana cost." (Cobra Trap): { payInsteadIf: { cost, flag } }, the flag kept for the turn by player
  // a card foretold by Ethereal Valkyrie: "Its foretell cost is its mana cost reduced by {2}" (o.foretoldCost)
  if (o?.zone === 'exile' && o.foretold != null && o.foretoldCost != null) out.push({ alt: 'foretell', cost: o.foretoldCost, from: 'exile', ok: o.owner === pid && o.foretold < (game.turn?.number ?? 0) });
  const insteadIf = o && o.zone === 'hand' ? scriptOf(game, o)?.payInsteadIf : null;
  if (insteadIf?.life && (game.playerById(pid)?.life ?? 0) >= insteadIf.life) out.push({ alt: `${insteadIf.life} life`, cost: insteadIf.cost, from: 'hand', ok: checkIf(game, insteadIf.when, { controller: pid, source: o.uid }), life: insteadIf.life }); // Snuff Out
  else if (insteadIf && !insteadIf.life) out.push({ alt: insteadIf.when ? 'its other cost' : 'its trap cost', cost: insteadIf.cost, from: 'hand', ok: insteadIf.when ? checkIf(game, insteadIf.when, { controller: pid, source: o.uid }) : !!game.turn?.[insteadIf.flag]?.[pid] }); // when: a condition instead (Blasphemous Edict)
  const instead = o && o.zone === 'hand' ? scriptOf(game, o)?.payInstead : null;
  if (instead) out.push({ alt: 'its other cost', cost: instead, from: 'hand', ok: true });
  // "You may exile two green cards from your hand rather than pay this spell's mana cost." (Allosaurus Rider): { exileInstead }
  const pitch = o && o.zone === 'hand' ? scriptOf(game, o)?.exileInstead : null;
  if (pitch) out.push({ alt: `exile ${pitch.label}`, cost: '{0}', from: 'hand', ok: pitchCards(game, pid, pitch, o.uid).length >= pitch.n && (game.playerById(pid)?.life ?? 0) >= (pitch.life || 0) && !(pitch.notYourTurn && game.turn?.active === pid), exileFromHand: pitch, ...(pitch.life && { life: pitch.life }) }); // Force of Will: 1 life too; Force of Negation: not on your turn
  // Aftermath (a split card): its second half is cast only from your graveyard, then exiled
  if ((card.keywords || []).some((w) => /^aftermath$/i.test(w)) && card.faces?.[1]) out.push({ alt: 'aftermath', cost: card.faces[1].cost, from: 'graveyard', ok: true, face: 1 });
  return out;
}

// Convoke and delve for a card that could be cast: with every creature and graveyard card helping, can it be? null: nothing can help
function helpNow(game, p, o, face, mx, cost = null, av = helpAvailable(game, p.id, o)) {
  if (!av.creatures.length && !av.graveyard.length) return null;
  const most = maxX(game, p, o, face, cost, { ...helpFrom(game, av.creatures, av.graveyard, game.card(o.card), av.convokeGiven), tapped: av.creatures });
  const help = { creatures: av.creatures, graveyard: av.graveyard, ok: most >= 0, ...(av.handHelp && { handHelp: av.handHelp, maxX: Math.max(0, most) }), ...(av.improvise && { improvise: true, convoke: !!av.convoke }), ...(av.waterbend && { waterbend: true, maxX: Math.max(0, most) }) };
  if (help.ok && mx < 0) help.least = leastHelp(game, p, o, face, av, cost); // the fewest helpers that do it (bots use it)
  return help;
}
// the same for a card in exile, whose offer has no other ways to pay: what it adds to it
const exileHelp = (game, p, o, face, mx, cost = null) => { const help = helpNow(game, p, o, face, mx, cost); return help ? { ok: mx >= 0 || help.ok, help, ...(mx < 0 && help.ok && { needsHelp: true }) } : null; };

// The cards in hand that can be exiled to pay an exileInstead cost (any other card of that colour)
export const pitchCards = (game, pid, pitch, not) => (game.zones.byPlayer[pid]?.hand || []).filter((u) => u !== not && (game.card(game.objects.get(u)?.card)?.colors || []).includes(pitch.color));
// For the client: which of my cards in hand and the command zone can be cast now, per face.
// ok: the mana is there; now: the timing allows it (late: why not). { uid: [{ face, name, cost, ok, now, late, maxX, land }] }
export function castableFor(game, pid) {
  const p = game.playerById(pid);
  const z = game.zones.byPlayer[pid];
  if (!p || !z || game.phase !== 'playing' || p.lost) return {};
  const out = {};
  for (const uid of [...z.hand, ...z.command]) {
    const o = game.objects.get(uid);
    const faces = castFaces(game.card(o.card));
    if (!faces.length) continue;
    const after = (game.card(o.card)?.keywords || []).some((w) => /^aftermath$/i.test(w)); // its second half: graveyard only
    out[uid] = faces.filter((f) => !(after && f.face === 1)).map((f) => {
      if (isLandType(f.type)) { const late = landProblem(game, pid); return { face: f.face, name: f.name, land: true, ok: true, now: !late, late }; }
      const mx = maxX(game, p, o, f.face);
      const sneak = altCostsFor(game, pid, game.card(o.card), o).some((a) => a.alt === 'sneak' && a.ok) && !castBlocked(game, pid) && !splitSecond(game), slow = timingProblem(game, pid, game.card(o.card), f), late = sneak ? null : slow; // sneak: in the declare blockers step
      const alts = altCostsFor(game, pid, game.card(o.card), o).filter((a) => !(sneak && slow) || a.alt === 'sneak').filter((a) => a.from === 'hand' && (a.alt !== 'fuse' || f.face === 0)).map((a) => ({ ...a, met: a.ok, ok: a.ok && maxX(game, p, o, f.face, a.cost) >= 0 })); // met: its condition (spectacle)
      // convoke / delve: with every creature and graveyard card helping, can it be cast?
      const av = helpAvailable(game, pid, o);
      const help = helpNow(game, p, o, f.face, mx, null, av);
      // kicker: the cost and how many times it can be paid now
      const k = kickerFor(game, pid, game.card(o.card), f.face);
      let kick = null;
      const kHelp = av.waterbend?.may ? waterbenders(game, pid) : null; // "you may waterbend {6}": what could help pay it
      if (k?.tapType && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === pid && !x.tapped && new RegExp(`\\b${k.tapType}\\b`).test(characteristics(game, x).type); })) { /* no untapped Vampire to tap: no kicker */ } else
      if ((k?.evidence || k?.blight) && !payableWith(game, pid, k, uid)) { /* too little evidence in the graveyard, or no creature to blight */ } else
      if (k && mx >= 0) { let n = 0; while (n < (k.multi ? 9 : 1) && maxX(game, p, o, f.face, kickedCost(f.cost, k, n + 1), kHelp && { ...helpFrom(game, kHelp, [], game.card(o.card)), tapped: kHelp }) >= 0) n++; kick = { ...(kHelp?.length && { help: kHelp }), cost: k.cost, multi: k.multi, max: n, ...(k.word && { word: k.word }), ...(k.buyback && { buyback: true }), ...((k.evidence || k.blight) && { evidence: k.evidence, blight: k.blight, with: payableWith(game, pid, k, uid) }) }; }
      const splice = mx >= 0 ? spliceCards(game, pid, o, f.face).filter((x) => maxX(game, p, o, f.face, `${f.cost || ''}${x.cost}`) >= 0) : [];
      return { face: f.face, name: f.name, cost: costText(reduced(game, o, parseCost(withWater(game, o, f.cost)), f.face), 0, taxFor(game, o)), ...(splice.length && { splice }), ok: mx >= 0 || alts.some((a) => a.ok) || !!help?.ok, now: !late, late, ...(scriptOf(game, o)?.additional?.xLife && mx >= 0 ? { maxX: Math.max(0, p.life), hasX: true, xLife: true } : { maxX: Math.max(0, scriptOf(game, o)?.additional?.xYard ? Math.min(mx, zoneList(game, 'graveyard', p.id).length) : scriptOf(game, o)?.xPlayers ? Math.min(mx, game.players.filter((q) => !q.lost).length) : mx), hasX: parseCost(withWater(game, o, f.cost)).x > 0 }), permanent: isPermanentType(f.type), ...(alts.length && { alts, normal: mx >= 0 && !(sneak && slow) }), ...(kick && { kicker: kick }), ...(help && { help }), ...(mx < 0 && !alts.some((a) => a.ok) && help?.ok && { needsHelp: true }) };
    });
  }
  // Cards exiled that I may play this turn (or until the end of my next turn) (Junk tokens, impulse draw): cast from exile.
  for (const uid of game.zones.exile || []) {
    const o = game.objects.get(uid);
    if (reboundNow(game, o, pid)) {
      const f = castFaces(game.card(o.card))[0];
      if (f) out[uid] = [{ face: 0, name: f.name, cost: '{0}', ok: true, now: true, late: null, maxX: 0, hasX: false, permanent: false, from: 'exile', free: true, via: 'rebound' }];
      continue;
    }
    if (onAdventure(game, o, pid)) { // the creature half, at its cost and timing
      const f = castFaces(game.card(o.card))[0];
      const mx = maxX(game, p, o, 0);
      const late = timingProblem(game, pid, game.card(o.card), f);
      out[uid] = [{ face: 0, name: f.name, cost: costText(reduced(game, o, parseCost(f.cost), 0), 0, 0), ok: mx >= 0, now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(f.cost).x > 0, permanent: true, from: 'exile', via: 'adventure', ...exileHelp(game, p, o, 0, mx) }];
      continue;
    }
    // Madness: a card I discarded into exile this turn, at any time for its madness cost
    if (o.madness != null && o.owner === pid) {
      const ma = altCostsFor(game, pid, game.card(o.card), o).find((x) => x.alt === 'madness');
      const f = castFaces(game.card(o.card))[0];
      if (ma && f) { const mx = maxX(game, p, o, 0, ma.cost); out[uid] = [{ face: 0, name: f.name, cost: ma.cost, ok: mx >= 0, now: true, late: null, maxX: Math.max(0, mx), hasX: parseCost(ma.cost).x > 0, permanent: isPermanentType(f.type), from: 'exile', alt: 'madness', via: 'madness', ...exileHelp(game, p, o, 0, mx, ma.cost) }]; }
      continue;
    }
    // a card I foretold on an earlier turn: its foretell cost
    if (o.foretold != null && o.owner === pid) {
      const fa = altCostsFor(game, pid, game.card(o.card), o).find((x) => x.alt === 'foretell');
      const f = castFaces(game.card(o.card))[0];
      if (fa && f) { const mx = maxX(game, p, o, 0, fa.cost); const late = !fa.ok ? 'on a later turn than you foretold it' : timingProblem(game, pid, game.card(o.card), f); out[uid] = [{ face: 0, name: f.name, cost: fa.cost, ok: mx >= 0, now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(fa.cost).x > 0, permanent: isPermanentType(f.type), from: 'exile', alt: 'foretell', via: 'foretell', ...exileHelp(game, p, o, 0, mx, fa.cost) }]; }
      continue;
    }
    if (!playableFromExile(game, o, pid)) continue;
    if (o.playableBy.plotted) { // a card I plotted on an earlier turn: free, at sorcery speed
      const late = sorceryProblem(game, pid);
      out[uid] = castFaces(game.card(o.card)).filter((f) => !isLandType(f.type)).map((f) => ({ face: f.face, name: f.name, cost: costText(reduced(game, o, parseCost('{0}'), f.face), 0, 0), ok: maxX(game, p, o, f.face, '{0}') >= 0, now: !late, late, maxX: 0, hasX: false, permanent: isPermanentType(f.type), from: 'exile', free: true, via: 'plot' })); // it can still cost more (Aven Interrupter)
      continue;
    }
    if (o.playableBy.free) { // Hideaway: free, during resolution in the rules (so not held to its timing here)
      // (`timed`: for as long as it stays exiled, so at the card's own timing: Intet, the Dreamer)
      const when = (f) => { const late = o.playableBy.timed ? timingProblem(game, pid, game.card(o.card), f) : null; return { now: !late, late }; };
      const list = castFaces(game.card(o.card)).filter((f) => !isLandType(f.type)).map((f) => ({ face: f.face, name: f.name, cost: '{0}', ok: true, ...when(f), maxX: 0, hasX: false, permanent: isPermanentType(f.type), from: 'exile', free: true, via: 'hideaway' }));
      if (list.length) out[uid] = list;
      continue;
    }
    const faces = castFaces(game.card(o.card));
    // "pay life equal to its mana value rather than pay its mana cost" (Valgavoth)
    if (o.playableBy.lifeForMv) {
      const life = manaValueOf(game, o);
      out[uid] = faces.filter((f) => !isLandType(f.type)).map((f) => { const late = timingProblem(game, pid, game.card(o.card), f); return { face: f.face, name: f.name, cost: '{0}', ok: p.life >= life, now: !late, late, maxX: 0, hasX: false, permanent: isPermanentType(f.type), from: 'exile', payLife: life }; });
      if (!out[uid].length) delete out[uid];
      continue;
    }
    const own = o.playableBy.cost || null; // airbent: "its owner may cast it for {2} rather than its mana cost"
    out[uid] = faces.filter((f) => !isLandType(f.type)).map((f) => {
      const mx = maxX(game, p, o, f.face, own);
      const late = o.playableBy.flash ? null : timingProblem(game, pid, game.card(o.card), f);
      // a card in exile can be cast for its freerunning cost too (one Edward Kenway took, Jacob Frye's copy)
      const alts = altCostsFor(game, pid, game.card(o.card), o).filter((x) => x.alt === 'freerunning').map((x) => ({ ...x, met: x.ok, ok: x.ok && maxX(game, p, o, f.face, x.cost) >= 0 }));
      return { face: f.face, name: f.name, cost: costText(reduced(game, o, parseCost(own || f.cost), f.face), 0, 0), ...(alts.length && { alts, normal: mx >= 0 }), ok: mx >= 0 || alts.some((x) => x.ok), now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(own || f.cost).x > 0, permanent: isPermanentType(f.type), from: 'exile', ...exileHelp(game, p, o, f.face, mx, own) };
    });
    if (!out[uid].length) delete out[uid];
  }
  // A prepared creature of mine: a copy of its spell half
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (!o.prepared || o.controller !== pid || o.token || game.card(o.card)?.layout !== 'prepare') continue;
    const f = castFaces(game.card(o.card))[1];
    if (!f) continue;
    const mx = maxX(game, p, o, 1);
    const late = timingProblem(game, pid, game.card(o.card), f);
    out[uid] = [{ face: 1, name: f.name, cost: costText(reduced(game, o, parseCost(f.cost), 1), 0, 0), ok: mx >= 0, now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(f.cost).x > 0, permanent: false, from: 'battlefield', via: 'prepared' }];
  }
  // The top card of my library, when a static lets me cast it (Realmwalker, Thundermane Dragon).
  const top = z.library[0] && game.objects.get(z.library[0]);
  const via = top && castFromTopBy(game, pid, top);
  const pitOk = !via?.castFromTop?.sacrificeNonland || game.zones.battlefield.some((u) => { const x = game.objects.get(u); return x.controller === pid && !/\bLand\b/.test(characteristics(game, x).type); });
  if (via && pitOk) {
    const faces = castFaces(game.card(top.card)).filter((f) => !isLandType(f.type));
    const list = faces.map((f) => {
      const life = via.castFromTop.lifeForMv ? manaValueOf(game, top) : null; // Bolas's Citadel: life instead of mana
      const mx = life != null ? (p.life >= life ? 0 : -1) : maxX(game, p, top, f.face);
      const late = timingProblem(game, pid, game.card(top.card), f);
      const alts = altCostsFor(game, pid, game.card(top.card), top).filter((x) => x.alt === 'free').map((x) => ({ ...x, met: x.ok })); // One with the Multiverse, Dracogenesis
      return { face: f.face, name: f.name, cost: life != null ? '{0}' : costText(reduced(game, top, parseCost(f.cost), f.face), 0, 0), ...(alts.length && { alts, normal: mx >= 0 }), ok: mx >= 0 || alts.length > 0, now: !late, late, maxX: Math.max(0, mx), hasX: life == null && parseCost(f.cost).x > 0, permanent: isPermanentType(f.type), from: 'library', ...(life != null && { payLife: life }), via: via.source ? game.cardName(game.objects.get(via.source)) : via.name };
    });
    if (list.length) out[top.uid] = list;
  }
  // "You may … cast permanent spells from your graveyard" (Wrenn and Realmbreaker's emblem): at their own cost
  const yardPermanents = (p.emblems || []).some((e) => (e.static || []).some((s) => s.castPermanentsFromYard));
  // Cards in my graveyard with flashback: castable from there for that cost.
  // (someone else's too, while The Great Work lets me)
  for (const uid of [...z.graveyard, ...game.players.filter((q) => q.id !== pid).flatMap((q) => (game.zones.byPlayer[q.id]?.graveyard || []).filter((u) => yardOpen(game, game.objects.get(u), pid) || yardCastNow(game, game.objects.get(u), pid)))]) { // (Locke, Treasure Hunter)
    const o = game.objects.get(uid);
    const card = game.card(o.card);
    if (yardPermanents && castFaces(card).some((f) => isPermanentType(f.type) && !isLandType(f.type))) {
      out[uid] = castFaces(card).filter((f) => isPermanentType(f.type) && !isLandType(f.type)).map((f) => {
        const mx = maxX(game, p, o, f.face);
        const late = timingProblem(game, pid, card, f);
        return { face: f.face, name: f.name, cost: costText(reduced(game, o, parseCost(f.cost), f.face), 0, 0), ok: mx >= 0, now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(f.cost).x > 0, permanent: true, from: 'graveyard', via: 'emblem' };
      });
      continue;
    }
    if ((yardCastNow(game, o, pid) && o.playableBy.paid) || yardOpen(game, o, pid)) { // "you may cast that card" (Conduit of Worlds; Jace, Telepath Unbound)
      const list = castFaces(card).filter((f) => !isLandType(f.type) && (o.playableBy?.face == null || o.playableBy.face === f.face)).map((f) => {
        const mx = maxX(game, p, o, f.face), late = o.playableBy?.flash && yardCastNow(game, o, pid) ? null : timingProblem(game, pid, card, f); // flash: "you may cast target …" as an ability resolves (Tinybones, the Pickpocket)
        return { face: f.face, name: f.name, cost: costText(reduced(game, o, parseCost(f.cost), f.face), 0, 0), ok: mx >= 0, now: !late, late, maxX: Math.max(0, mx), hasX: parseCost(f.cost).x > 0, permanent: isPermanentType(f.type), from: 'graveyard', via: 'permission', ...exileHelp(game, p, o, f.face, mx) };
      });
      if (list.length) { out[uid] = list; continue; }
    }
    const fb = altCostsFor(game, pid, card, o).filter((a) => a.from === 'graveyard');
    if (!fb.length) continue;
    const fi = fb[0].face || 0; // aftermath: the second half
    const f = castFace(card, fi);
    const late = timingProblem(game, pid, card, f);
    const alts = fb.map((a) => ({ ...a, met: a.ok !== false, ok: a.ok !== false && maxX(game, p, o, fi, a.cost) >= 0 }));
    // convoke and delve help pay its own cost from there too (Hogaak, Arisen Necropolis)
    const own = alts.find((a) => a.alt === 'graveyard'), eh = own?.met && exileHelp(game, p, o, fi, own.ok ? 0 : -1, own.cost);
    if (eh?.help) { eh.help.alt = 'graveyard'; own.ok ||= eh.help.ok; }
    out[uid] = [{ face: fi, name: f.name, cost: alts[0].cost, ok: alts.some((a) => a.ok), now: !late, ...(eh?.help && { help: eh.help, ...(eh.needsHelp && { needsHelp: true }) }), late, maxX: 0, hasX: false, permanent: isPermanentType(f.type), alts, normal: false, from: 'graveyard' }];
  }
  // "Your opponents can't cast spells from anywhere other than their hands." (Drannith Magistrate)
  for (const [uid, faces] of Object.entries(out)) { const no = handOnly(game, pid, game.objects.get(uid)?.zone); if (no) for (const f of faces) if (!f.land) { f.now = false; f.late = no; } }
  return out;
}

// Mana with a spending rider ("Spend this mana only to cast instant or sorcery spells", Jaya Ballard;
// "only on Dragon spells", Sarkhan, Fireblood): part of the pool, noted in p.manaOnly as
// [{ c, n, only: ['Instant', 'Sorcery'] }]. A cost can use it only when it is for a spell whose type
// line has one of those words; everything else sees the pool without it.
export function restrictedFits(game, o, face, only) {
  if (!o) return false;
  const card = game.card(o.card);
  const type = (card?.faces?.length > 1 ? card.faces[face || 0]?.type : null) ?? card?.type ?? card?.faces?.[0]?.type ?? '';
  // '!Creature': "spend this mana only to cast a noncreature spell" (Narset of the Ancient Way)
  const has = (w) => new RegExp(`\\b${w}\\b`, 'i').test(type);
  // '%foretell': "Spend this mana only to foretell cards or cast spells that have foretell" (Niko Defies Destiny)
  const mono = only.find((w) => w.startsWith('%mono')); // '%monoR': "only to cast monocolored spells of that color" (Throne of Eldraine)
  if (mono) { const cs = (card?.faces?.length > 1 ? card.faces[face || 0]?.colors : null) || card?.colors || []; return cs.length === 1 && cs[0] === mono.at(-1); }
  if (only.includes('%x')) return /\{X\}/.test(castFaces(card)[face || 0]?.cost || ''); // "only on costs that contain {X}" (Elementalist's Palette)
  if (only.includes('%yard')) return o.zone === 'graveyard'; // "only to cast a spell from your graveyard" (Lord of the Forsaken)
  if (only.includes('%foretell')) return (card?.keywords || []).some((k) => /^foretell$/i.test(k));
  const pos = only.filter((w) => !/^[!@%]/.test(w)), neg = only.filter((w) => w.startsWith('!'));
  return (!pos.length || pos.some(has)) && neg.every((w) => !has(w.slice(1)));
}
// `source`: whose ability is being paid for ("… or activate abilities of Dragons": '@Dragon')
export function poolFor(game, p, o = null, face = 0, source = null) {
  if (!p.manaOnly?.length) return p.manaPool;
  const pool = { ...p.manaPool };
  const type = source ? characteristics(game, source).type : '';
  for (const r of p.manaOnly) if (!restrictedFits(game, o, face, r.only) && !(source && r.only.some((w) => w === '@any' || w.startsWith('@') && new RegExp(`\\b${w.slice(1)}\\b`).test(type)))) pool[r.c] = Math.max(0, (pool[r.c] || 0) - r.n);
  return pool;
}
// After paying: restricted mana that fits the spell is spent first; what is left can't exceed the pool.
function spendRestricted(game, p, payment, o, face) {
  if (!p.manaOnly?.length) return;
  const used = { ...payment.fromPool };
  for (const r of p.manaOnly) if (o && restrictedFits(game, o, face, r.only)) { const k = Math.min(r.n, used[r.c] || 0); r.n -= k; used[r.c] = (used[r.c] || 0) - k; }
  for (const c of Object.keys(p.manaPool)) { let left = p.manaPool[c] || 0; for (const r of p.manaOnly.filter((x) => x.c === c)) { r.n = Math.min(r.n, left); left -= r.n; } }
  p.manaOnly = p.manaOnly.filter((r) => r.n > 0);
}
// Mana with a riot rider (Domri, Chaos Bringer +1: "If that mana is spent on a creature spell, it gains riot"):
// p.manaRiot [{ c, n }]. A creature spell paid from the pool spends it first and is marked (sandbox.js carries
// the mark to the stack, zones.js to the battlefield, triggers.js asks); other spends use it only once the
// rest of that colour is gone.
function spendRiot(game, p, payment, o, face) {
  if (!p.manaRiot?.length) return;
  const creature = o && restrictedFits(game, o, face, ['Creature']);
  for (const r of p.manaRiot) {
    const used = payment.fromPool[r.c] || 0;
    if (creature && used > 0) { if (o) o[r.haste ? 'hasteFromMana' : 'riotFromMana'] = true; r.n -= Math.min(r.n, used); } else r.n = Math.min(r.n, p.manaPool[r.c] || 0);
  }
  p.manaRiot = p.manaRiot.filter((r) => r.n > 0);
}
// Take the payment: mana out of the pool, sources tapped, life paid, extra mana left floating.
export function applyPayment(game, p, payment, spell = null, face = 0) {
  for (const [c, n] of Object.entries(payment.fromPool)) p.manaPool[c] -= n;
  spendRestricted(game, p, payment, spell, face);
  spendRiot(game, p, payment, spell, face);
  for (const [c, n] of Object.entries(payment.float)) p.manaPool[c] += n;
  for (const t of payment.tap) {
    const o = game.objects.get(t.uid);
    if (t.sacrifice) moveObject(game, o, 'graveyard', { by: p.id, quiet: true, sacrifice: true }); // Treasure
    else o.tapped = true;
    if (t.counter) spendCounter(p, o, t.counter); // Vivid lands
    if (!t.sacrifice) tapCounter(game, o); // Twitching Doll
    if (t.stays) o.skipNextUntap = true; // "This land doesn't untap during your next untap step."
    if (t.mill) { const top = game.zones.byPlayer[p.id]?.library?.[0]; if (top) moveObject(game, game.objects.get(top), 'graveyard', { by: p.id, quiet: true }); } // Millikin
  }
  if (payment.life) payLife(game, p, payment.life);
  for (const t of payment.tap) if (t.hurt) p.life -= t.hurt;
  for (const t of payment.tap) if (t.gain) p.life += lifeGained(game, p.id, t.gain);
  // "Whenever an opponent taps an artifact for mana" (triggers.js)
  for (const t of payment.tap) { const o = game.objects.get(t.uid); if (o?.zone === 'battlefield') (game.trig ||= []).push({ type: 'manaTap', uid: o.uid, pid: p.id, artifact: /\bArtifact\b/.test(characteristics(game, o).type) }); }
}
// Damage a pain source deals to its controller for the colours it made.
export const painOf = (pain, colors) => colors.reduce((n, c) => n + ((pain || {})[c] || 0), 0);

// Rebound: a spell cast from hand and exiled as it resolved may be cast free from exile during its
// controller's next upkeep (effects.js marks it reboundBy { pid, after: turn number }).
// A card exiled with Hideaway that its ability let this player play free this turn.
export const freeFromExile = (game, o, pid) => o?.zone === 'exile' && !!o.playableBy?.free && playableFromExile(game, o, pid);
export function reboundNow(game, o, pid) {
  const r = o?.reboundBy;
  const t = game.turn;
  return !!r && r.pid === pid && o.zone === 'exile' && t?.active === pid && t.step === 'upkeep' && t.number > r.after;
}

// May this player play this exiled card now? (impulse draw: this turn, or until the end of their next turn)
// The static that lets this player cast this card from the top of their library, or null.
export function castFromTopBy(game, pid, o) {
  if (!o || o.zone !== 'library' || game.zones.byPlayer[pid]?.library[0] !== o.uid) return null;
  const card = game.card(o.card);
  if (!card) return null;
  return castFromTopStatics(game, pid).find((s) => {
    const want = s.castFromTop;
    if (want.artifactOrColorless && !/\bArtifact\b/.test(card.type || '') && (card.colors || []).length) return false; // Mystic Forge
    if (want.type && !new RegExp(`\\b${want.type}\\b`).test(card.type || '') && !(want.subtype && (card.keywords || []).some((k) => /^changeling$/i.test(k)))) return false; // "You may cast Ally spells from the top of your library."
    if (want.creature && !/\bCreature\b/.test(card.type || '')) return false;
    if (want.noncreature && /\bCreature\b/.test(card.type || '')) return false; // Madame Web
    if (want.minPower != null && !(Number(card.pt?.[0]) >= want.minPower)) return false;
    if (want.chosenType) {
      const t = game.objects.get(s.source)?.chosenType;
      const changeling = (card.keywords || []).some((k) => /^changeling$/i.test(k));
      if (!t || !(changeling || new RegExp(`—.*\\b${t}\\b`).test(card.type || ''))) return false;
    }
    return true;
  }) || null;
}

// A card in a graveyard an effect lets this player cast this turn; `first`: only as their first spell of the turn (Conduit of Worlds)
export const yardCastNow = (game, o, pid) => { const pb = o.zone === 'graveyard' && o.playableBy; return !!pb && !!pb.fromGraveyard && pb.pid === pid && (pb.turn === game.turn?.number || (!!pb.untilNext && game.turn?.number > pb.turn && (pb.last == null || game.turn.number <= pb.last))) && !(pb.first && game.turn.spellsCast?.[pid] > 0); };
export function playableFromExile(game, o, pid) {
  const pb = o?.playableBy;
  if (pb?.shared) return sharedOpen(game, pb, pid); // Share the Spoils (effects-precon2.js)
  if (!pb || pb.pid !== pid) return false;
  if (pb.whileSource && game.objects.get(pb.whileSource)?.zone !== 'battlefield') return false;
  if (pb.whileYours && game.objects.get(pb.whileSource)?.controller !== pid) return false; // "for as long as you control this creature" (Gwen Stacy) // "for as long as Intet remains on the battlefield"
  if (pb.when && !checkIf(game, pb.when, { controller: pid, source: pb.whileSource })) return false; // Theater of Horrors: "During your turn, if an opponent lost life this turn"
  // "You may cast this card from exile as long as you control a Lukka planeswalker." (ifControl: 'Lukka')
  if (pb.ifControl && !game.zones.battlefield.some((u) => { const x = game.objects.get(u); if (x?.controller !== pid) return false; const t = characteristics(game, x).type; return /\bPlaneswalker\b/.test(t) && new RegExp(`\\b${pb.ifControl}\\b`).test(t); })) return false;
  const n = game.turn?.number;
  if (pb.commanderAttack) return !!game.turn?.commanderAttacked?.[pid]; // Neriv: "during any turn you attacked with a commander"
  if (pb.after) return n > pb.turn; // plot and warp: a later turn than this
  if (pb.whileExiled) return true; // "for as long as it remains exiled" (Hostage Taker)
  return n === pb.turn || (!!pb.untilNext && n > pb.turn && (pb.last == null || n <= pb.last));
}

// Life paid as a cost. Ashiok, Wicked Manipulator: "If you would pay life while your library has at
// least that many cards in it, exile that many cards from the top of your library instead."
export function payLife(game, p, n) {
  if (!(n > 0)) return;
  const lib = game.zones.byPlayer[p.id]?.library || [];
  if (allStatics(game).some((s) => s.payLifeExile && s.controller === p.id) && lib.length >= n) {
    for (const u of lib.slice(0, n)) moveObject(game, game.objects.get(u), 'exile', { by: p.id, quiet: true });
    game.emit('trigger', { text: `${p.name} exiled the top ${n} card${n === 1 ? '' : 's'} of their library instead of paying ${n} life (Ashiok).` }, { by: null, manual: false });
    return;
  }
  p.life -= n;
}
