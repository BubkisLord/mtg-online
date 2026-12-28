// The oracle-text drafter (DESIGN.md "Card scripting"): reads a simple templated card's Scryfall text
// into a script, so "Draw two cards." or "deals 3 damage to any target" runs without a hand-written
// entry. Every line of the card must match a template below, or nothing is drafted and the card stays
// manual. Each template has a test (test/drafter.test.js); a drafted script carries `drafted: true`.
//
//   draftScript(card) -> script | null
//
// This file reads whole cards (draftScript) and activated abilities; the templates for phrases, sentences and
// other whole lines are in drafter-phrases.js, drafter-sentence.js and drafter-lines.js.
import { waterbendAbility } from './drafter-bend.js';
import { backupTrigger, maxSpeedAbility } from './drafter-keywords.js';
import { blanketStatic } from './drafter-blanket.js';
import { abilityStatic, abilityActivated, draftClass } from './drafter-abilities.js';
import { KEYWORDS } from './keywords.js';
import { parseManaAbilities, isFilterLine, spendOnly } from '../game/mana.js';
import { normalizeTriggerLine, morePart, cycledLine } from './drafter-triggers.js';
import { deckLine } from './drafter-decks.js';
import { conditionOf, N, num, SINGULAR, KIND, realTypes, targetPhrase, filterOf, countPhrase, COLOR, singularPhrase } from './drafter-phrases.js';
export { targetPhrase, parseCreate, massFilter, recipient, countPhrase, subjectOf, filterOf, conditionOf, SINGULAR, handCards, digKinds } from './drafter-phrases.js';
import { partOf } from './drafter-sentence.js';
export { sentence, partOf } from './drafter-sentence.js';
import { TRIGGER, triggerOn, GRANTABLE, grantedLine, staticLine } from './drafter-lines.js';
export { triggerOn, staticLine, staticBits } from './drafter-lines.js';

export const stripReminder = (line) => line.replace(/\s*\([^)]*\)/g, '').trim();
// "Flying, vigilance" or "Ward {2}": every word a keyword the engine runs by itself.
// Commander deckbuilding keywords (Partner, Partner—Character select, Partner with X, Friends forever,
// Choose a Background, Doctor's companion): checked when the deck is built (decks/format.js), nothing in play
const DECKBUILDING = /^(?:If this card is in your opening hand, you may begin the game with it on the battlefield\.|Partner(?:—[A-Za-z' -]+| with [^(]+?)?|Friends forever|Choose a Background|Doctor's companion|A deck can have any number of cards named [^.]+\.|A deck can have up to (?:seven|nine) cards named [^.]+\.)$/;
// the older werewolves' transform lines (turns.js dayNight)
export const OLD_WEREWOLF = /^At the beginning of each upkeep, if (no spells were cast|a player cast two or more spells) last turn, transform [^.]+\.$/;
export const KEYWORD_LINE = (line) => DECKBUILDING.test(stripReminder(line).trim()) || stripReminder(line).replace(/^Affinity for (?:[A-Z][a-z]+s|tokens|creatures|enchantments|snow lands)$/, 'Affinity for artifacts').replace(/^Ward—(?:(?:\{[^}]+\})*(?:,? ?Pay \d+ life)?|Discard (?:a|two|three) cards?|Sacrifice (?:an?|two|three) (?:creature|permanent|artifact|land|enchantment)s?)\.?$/, 'Ward').replace(/^Cumulative upkeep—Pay \d+ life\.?$/, 'Cumulative upkeep').replace(/^Suspend \d+—(?:\{[^}]+\})+$/, 'Suspend').replace(/^Reinforce \d+—(?:\{[^}]+\})+$/, 'Reinforce').replace(/\b[Pp]rotection from (?:the )?[A-Za-z]+(?: and from (?:the )?[A-Za-z]+)*(?: and [A-Za-z]+)?/g, 'Protection').split(/,\s*/).every((w) => { const k = KEYWORDS[w.replace(/\s*(\{[^}]+\})+$/, '').replace(/ \d+$/, '').toLowerCase()]; return !!k && (!k.alt || ['foretell', 'flashback', 'retrace', 'madness', 'dash', 'morph', 'disguise', 'freerunning', 'spectacle', 'harmonize', 'web-slinging', 'blitz', 'warp', 'surge', 'mayhem', 'jump-start', 'disturb', 'more than meets the eye', 'bestow'].includes(k.glossary)) && (!k.activated || k.glossary === 'outlast') && !['condition', 'drafted'].includes(k.rules); }); // foretell and flashback: wholly the engine's (keywords.js)
// A mana ability the engine taps for (mana.js), with pain damage or "only with N lands" riders.
export const MANA_LINE = (line) => {
  const l = stripReminder(line);
  if (isFilterLine(l)) return true; // signets and filter lands: mana.js
  const ab = parseManaAbilities(l);
  if (ab.length === 1 && (!ab[0].extra || spendOnly(ab[0].extra) || /^If you control a creature with power \d+ or greater, add (?:\{[WUBRGC]\})+ instead\.$|^If you control an? [A-Z][^.]+? and an? [A-Z][^.]+?, add (?:\{[WUBRGC]\})+ instead\.$|deals \d+ damage to you\.?$|^Activate only if you control (?:\w+ or more lands|three or more artifacts)\.?$|^Activate only if you control an? (?:artifact|creature|enchantment|[A-Z][a-z]+)\.?$|^Activate only if this land entered this turn or if you control a basic land\.?$|^This land doesn't untap during your next untap step\.$|^If that mana is spent to cast a non-Human creature spell, that creature enters with an additional \+1\/\+1 counter on it\.$/i.test(ab[0].extra))) return true; // Animal Attendant: sandbox.js
  return /^\{T\}: Add (\{[WUBRGC]\})+( or \{[WUBRGC]\})*\.$/.test(l) || /^\{T\}: Add (\{[WUBRGC]\}, )*\{[WUBRGC]\},? or \{[WUBRGC]\}\.$/.test(l);
};

// "creatures with mana value 3 or less", "artifacts and enchantments", "non-Dragon creatures",
// "tapped creatures", "nonland permanents", "creatures your opponents control" -> a filter, or null.
// A filter whose capitalized words are all real type words (subtypes.js), or the drafted card's own (a custom
// card's new creature type): else null, as a misread phrase ("the greatest mana value among …") is no filter.
let DRAFT_TYPE = '';
// A drafted sentence whose one amount is 1, scaled by a count: { forEach, times } in place of the 1
// (pump: both numbers). null if it has no single amount to scale.
export function withXCost(on, fn) { const was = xFromCost; xFromCost = on; try { return fn(); } finally { xFromCost = was; } }

// The card being drafted, for a token named after it ("Kobolds of ~", Kher Keep)
let DRAFT_NAME = '';

// One sentence (no final period, card name as "~") -> { effects, target? } or null.
// While drafting a card whose cost has {X} (or an ability whose cost has {X}): "Draw X cards", "~ deals
// X damage to any target", "Put X +1/+1 counters on target creature" read X as the value chosen.
let xFromCost = false;

const SKIP_TYPES = /\b(Saga|Class|Case|Room)\b/;
// "When ~ enters", "Whenever another Dragon you control enters or attacks", "Whenever equipped
// creature dies" -> [{ on, who?, orSelf? }] or null.
// "Whenever ~ deals combat damage to a creature, … that creature": the creature it hit
const hitsCreature = (ons, line) => ons.every((o) => o.on === 'combatDamageCreature') && /\bthat creature\b/.test(line) && !/\b(?:it|its)\b/.test(line.replace(/tap that creature and it doesn't untap during its/, ''));

// Activated abilities: "{2}, {T}, Sacrifice ~: Draw a card." (mana, tap and sacrificing itself only).
export function activatedLine(line, name) {
  if (/^(?:Exhaust — )?Waterbend \{/.test(line)) return waterbendAbility(line, name); // drafter-bend.js
  // "{1}{B}: Return this card from your graveyard to the battlefield tapped." (Reassembling Skeleton): from the graveyard
  const gy = /^((?:\{[^}]+\})+): Return (?:this card|~) from your graveyard to (the battlefield( tapped)?|your hand)\.( Activate only as a sorcery\.)?$/.exec(line);
  // "{2}{G}: Put this card from your graveyard into your library third from the top." (Bookwurm)
  const gl = /^((?:\{[^}]+\})+): Put (?:this card|~) from your graveyard (?:into your library (second|third|fourth) from the top|on top of your library)\.$/.exec(line);
  if (gl) return { cost: gl[1], from: 'graveyard', text: line.replace(/~/g, name), do: [{ selfFromGraveyard: gl[2] || 'top' }] };
  // "Sacrifice two Eldrazi: Return this card from your graveyard to your hand." (Eldrazi Ravager): any other cost
  const gyc = !gy && !gl && /^([^:]+): (Return (?:this card|~) from your graveyard to (the battlefield( tapped)?|your hand)\.)$/.exec(line);
  if (gyc && !/\{T\}|~|Sacrifice this/.test(gyc[1])) { const a = activatedLine(`${gyc[1]}: Draw a card.`, name); if (a && a.do?.length === 1 && a.do[0].draw === 1) return { ...a, from: 'graveyard', text: line.replace(/~/g, name), do: [{ selfFromGraveyard: gyc[3] === 'your hand' ? 'hand' : gyc[4] ? 'tapped' : true }] }; }
  if (gy) return { cost: gy[1], from: 'graveyard', ...(gy[4] && { speed: 'sorcery' }), text: line.replace(/~/g, name), do: [{ selfFromGraveyard: gy[2] === 'your hand' ? 'hand' : gy[3] ? 'tapped' : true }] };
  const once = / Activate only once each turn\.$/.test(line);
  if (once) line = line.replace(/ Activate only once each turn\.$/, '');
  // "Activate only during your turn, before attackers are declared." (Alaborn Veteran, Apprentice Sorcerer)
  const preAtk = / Activate only during your turn, before attackers are declared\.$/.test(line);
  if (preAtk) line = line.replace(/ Activate only during your turn, before attackers are declared\.$/, '');
  const yourTurn = !preAtk && / Activate only during your turn\.$/.test(line);
  if (yourTurn) line = line.replace(/ Activate only during your turn\.$/, '');
  const times = / Activate no more than (twice|three times) each turn\.$/.exec(line); // Pit Imp
  if (times) line = line.replace(times[0], '');
  // "Activate only if you control a creature with power 4 or greater." (Bonders' Enclave)
  let onlyIf = null;
  const oi = / Activate only if ([^.]+)\.$/.exec(line);
  if (oi) { onlyIf = conditionOf(oi[1]); if (!onlyIf) return null; line = line.slice(0, oi.index); }
  // "{1}, {T}, Remove a page counter from ~: Draw a card." (Tome of Legends): counters off it as a cost
  let removeCounters = null;
  const shown = line;
  // "Pay 2 life" or "Pay life equal to the number of colors in your commanders' color identity" (War Room) as a cost
  let lifeCost = null;
  const lc = /^([^:]*?),? Pay (?:(\d+) life|life equal to the number of colors in your commanders' color identity)(?=[,:])/.exec(line);
  if (lc) { lifeCost = lc[2] ? Number(lc[2]) : 'commanderColors'; line = lc[1] + line.slice(lc[0].length); }
  // "Put a -1/-1 counter on this creature: Untap this creature." (Devoted Druid): counters on itself as the cost
  let counterCost = null;
  const pc = /^((?:[^:]*?, )?)Put an? (-1\/-1|\+1\/\+1) counter on (?:~|this creature)(?=[,:])/.exec(line);
  if (pc) { counterCost = pc[2]; line = pc[1].replace(/, $/, '') + line.slice(pc[0].length); }
  // "Pay {E}{E}:" / "{T}, Pay {E}:" / "Pay eight {E}:": energy from your own counters
  let energyCost = 0;
  const ec = new RegExp(`^((?:[^:]*?, )?)Pay (?:((?:\\{E\\})+)|${N} \\{E\\})(?=[,:])`).exec(line);
  if (ec) { energyCost = ec[2] ? ec[2].length / 3 : num(ec[3]); line = ec[1].replace(/, $/, '') + line.slice(ec[0].length); }
  const rc = new RegExp(`^(?:([^:]*?),? )?Remove ${N} ((?:[+-]\\d\\/[+-]\\d)|[a-z]+) counters? from ~(?=:)`).exec(line);
  if (rc) { removeCounters = { n: num(rc[2]), kind: rc[3] }; line = (rc[1] || '') + line.slice(rc[0].length).replace(/^: It deals /, ': ~ deals '); }
  // "Tap two untapped artifacts you control:" (Whirler Rogue), "Tap an untapped creature you control,":
  // that many of your untapped permanents tapped as the cost (chosen for you when not named)
  let tapCost = null;
  const tc = new RegExp(`^((?:[^:]*?, )?)Tap ${N} untapped ([a-z]+?)s? you control(?=[,:])`).exec(line);
  if (tc && ['artifact', 'creature', 'land', 'permanent', 'enchantment'].includes(tc[3])) { tapCost = { filter: `${tc[3]}.you.untapped`, n: /^an?$/.test(tc[2]) ? 1 : num(tc[2]) }; line = (tc[1].replace(/, $/, '') || '') + line.slice(tc[0].length); }
  // "Sacrifice two Foods", "Sacrifice three artifacts": that many, as the cost
  let sacrificeN = 0;
  const sn = /(Sacrifice) (two|three|four|five) (other )?([A-Za-z]+)(?=:)/.exec(line);
  if (sn && (/s$/.test(sn[4]) || /^(Eldrazi|Djinn|Sheep|Fish)$/.test(sn[4]))) { sacrificeN = num(sn[2]); line = line.replace(sn[0], `${sn[1]} ${sn[3] ? 'another' : 'a'} ${/^[A-Z]/.test(sn[4]) ? SINGULAR(sn[4]) : sn[4].replace(/s$/, '')}`); }
  // "{1}{B}, {T}, Discard a card: …" (Cryptbreaker): a card from your hand as the cost
  let discardCost = false;
  const dc = /^(?:([^:]*?),? )?Discard a card(?=:)/.exec(line);
  if (dc) { discardCost = true; line = (dc[1] || '') + line.slice(dc[0].length); }
  // "Tap three untapped Zombies you control:" (Cryptbreaker): a creature type
  const tz = !tapCost && new RegExp(`^((?:[^:]*?, )?)Tap ${N} untapped ([A-Z][a-z]+) you control(?=[,:])`).exec(line);
  if (tz && !KIND[tz[3].toLowerCase()] && !KIND[SINGULAR(tz[3]).toLowerCase()]) { tapCost = { filter: `creature.${SINGULAR(tz[3])}.you.untapped`, n: /^an?$/.test(tz[2]) ? 1 : num(tz[2]) }; line = (tz[1].replace(/, $/, '') || '') + line.slice(tz[0].length); }
  const m = /^((?:\{[^}]+\}|, )*(?:, )?(?:Sacrifice ~|Sacrifice (?:a|an|another) [A-Za-z]+)?): (.+?)(?: Activate only as a sorcery\.)?$/.exec(line);
  if (!m || (!m[1] && !tapCost && !discardCost && !removeCounters && !energyCost && !counterCost) || /\bAdd\b/.test(m[2])) return null;
  // "Sacrifice a Goblin", "Sacrifice another creature": a cost paid with one of your permanents
  let sacrificeCost = null;
  const sm = /Sacrifice (a|an|another) ([A-Za-z]+)$/.exec(m[1]);
  if (sm) {
    const w = sm[2];
    const kind = { creature: 'creature', artifact: 'artifact', land: 'land', enchantment: 'enchantment', permanent: 'permanent' }[w];
    if (!kind && !/^[A-Z][a-z]+$/.test(w)) return null;
    sacrificeCost = [kind || 'permanent', 'you', sm[1] === 'another' ? 'other' : null, kind ? null : w].filter(Boolean).join('.');
  }
  const cost = m[1].replace(/Sacrifice ~/, 'sacrifice').replace(/,?\s*Sacrifice (a|an|another) [A-Za-z]+$/, '').replace(/,\s*$/, '');
  if (/\{(Q|E)\}/.test(cost) || !/^(\{[^}]+\}(, )?)*(sacrifice)?$/.test(cost)) return null;
  // {X} in the cost: X in the text is the value paid
  const hasX = /\{X\}/.test(cost);
  if (hasX && !/\bX\b/.test(m[2])) return null;
  const was = xFromCost;
  xFromCost = hasX;
  let part;
  try { part = partOf(m[2]); } finally { xFromCost = was; }
  if (!part) return null;
  return { cost, ...(sacrificeCost && { sacrificeCost }), ...(discardCost && { discardCost: true }), ...(tapCost && { tapCost }), ...(sacrificeN > 1 && { sacrificeN }), ...(removeCounters && { removeCounters }), ...(lifeCost != null && { lifeCost }), ...(energyCost && { energyCost }), ...(counterCost && { counterCost }), ...(/Activate only as a sorcery\.$/.test(line) ? { speed: 'sorcery' } : {}), ...(times && { timesPerTurn: times[1] === 'twice' ? 2 : 3 }), ...(once && { oncePerTurn: true }), ...(preAtk && { speed: 'beforeAttackers' }), ...(yourTurn && { speed: 'yourTurn' }), ...part, ...(onlyIf && { if: part.if ? [part.if, onlyIf] : onlyIf }), text: `${oi ? `${shown}${oi[0]}` : shown}${preAtk ? ' Activate only during your turn, before attackers are declared.' : yourTurn ? ' Activate only during your turn.' : ''}`.replace(/~/g, name) };
}

// What a Clone may copy and its exceptions ("it's an artifact in addition to its other types", "it
// enters with X additional +1/+1 counters on it", "it isn't legendary", "his name is …"); null when
// any part isn't understood.
const CLONE_WHAT = {
  'any creature on the battlefield': 'creature', 'a creature an opponent controls': 'creature.notYou', 'any artifact or creature on the battlefield': 'artifact|creature',
  'a creature you control': 'creature.you', 'a creature or planeswalker you control': 'creature|planeswalker.you',
  'a permanent you control': 'permanent.you', 'any artifact on the battlefield': 'artifact', 'any enchantment on the battlefield': 'enchantment',
  'any Equipment on the battlefield': 'artifact.Equipment', // Masterwork of Ingenuity
};
// "creature", "Zombie creature", "Aura or Equipment", "permanent spell with mana value 2 or less" -> a handCardFits spec, or null
const PERMANENT_TYPES = ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'];
function yardCastSpec(w) {
  let m;
  if ((m = /^permanent(?: spell)? with mana value (\d+) or less$/.exec(w))) return { types: PERMANENT_TYPES, mvLe: Number(m[1]) };
  if (/^(creature|artifact|enchantment|instant|sorcery|permanent)$/.test(w)) return { types: w === 'permanent' ? PERMANENT_TYPES : [w[0].toUpperCase() + w.slice(1)] };
  if ((m = /^([A-Z][a-z]+) creature$/.exec(w))) return { allTypes: [m[1], 'Creature'] };
  if ((m = /^([A-Z][a-z]+) or ([A-Z][a-z]+)$/.exec(w))) return { types: [m[1], m[2]] };
  if ((m = /^(instant|sorcery|artifact|enchantment|creature) or (instant|sorcery|artifact|enchantment|creature)$/.exec(w))) return { types: [m[1], m[2]].map((t) => t[0].toUpperCase() + t.slice(1)) };
  return null;
}
function cloneOf(what, except) {
  if (what === 'any creature card in a graveyard' && !except) return { filter: 'card.creature', graveyards: true }; // Body Double
  let filter = CLONE_WHAT[what];
  const pw = /^a creature you control with power (\d+) or greater$/.exec(what);
  if (pw) filter = `creature.you.power${pw[1]}`;
  if (!filter) return null;
  const c = { filter };
  let rest = (except || '').trim();
  const WORD = { an: 1, a: 1, one: 1, two: 2, three: 3, X: 'X' };
  const take = (re, fn) => { const mm = re.exec(rest); if (!mm) return false; fn(mm); rest = rest.slice(mm[0].length).replace(/^(?:,? and,? |, )/, ''); return true; };
  for (let guard = 0; rest && guard < 8; guard++) {
    const ok = take(/^(?:it|he|she) (?:is|isn't|'s|’s) (?:not )?legendary(?=,|$| and)/, () => { c.notLegendary = true; })
      || take(/^it isn't legendary/, () => { c.notLegendary = true; })
      || take(/^it's a Vehicle artifact with crew (\d+) and it loses all other card types/, (mm) => { c.vehicle = Number(mm[1]); }) // Imposter Mech
      || take(/^(?:it's|it is) an? (artifact|enchantment) in addition to its other types/, (mm) => { c.front = [...(c.front || []), mm[1][0].toUpperCase() + mm[1].slice(1)]; })
      || take(/^(?:it's|it is) legendary and snow in addition to its other types/, () => { c.front = [...(c.front || []), 'Legendary', 'Snow']; })
      || take(/^(?:it's|it is) an? ([A-Z][a-z]+) in addition to its other types/, (mm) => { c.sub = [...(c.sub || []), mm[1]]; })
      || take(/^(?:his|her|its|their) name is ([^,]+?)(?=,|$)/, (mm) => { c.name = mm[1] === '~' ? true : mm[1]; })
      || take(/^(?:it|he|she) has (flying|haste|changeling|menace|trample|vigilance)/, (mm) => { (c.keywords ||= []).push({ word: mm[1] }); })
      // "it has "When this creature becomes the target of a spell or ability, sacrifice it."" (Phantasmal Image; zones.js)
      || take(/^(?:it|he|she) has "When (?:this creature|~) becomes the target of a spell or ability, sacrifice it\."/, () => { (c.triggers ||= []).push({ on: 'becomesTarget', text: 'When this creature becomes the target of a spell or ability, sacrifice it.', do: [{ sacrifice: 'self' }] }); })
      || take(/^(?:it )?enters with (an|a|one|two|three|X) additional (\+1\/\+1|loyalty) counters? on it(?: if it's an? (creature|planeswalker))?/, (mm) => { (c.counters ||= []).push({ kind: mm[2], n: WORD[mm[1]], ...(mm[3] && { if: mm[3][0].toUpperCase() + mm[3].slice(1) }) }); })
      || take(/^if it's a creature, it enters with (an|a|one|two|three|X) additional \+1\/\+1 counters? on it and has (changeling|flying|haste)/, (mm) => { (c.counters ||= []).push({ kind: '+1/+1', n: WORD[mm[1]], if: 'Creature' }); (c.keywords ||= []).push({ word: mm[2], if: 'Creature' }); });
    if (!ok) return null;
  }
  return c;
}
// Overload's text: "target" becomes "each" ("each creature"), or reads as "all creatures" where
// the drafter knows the mass form ("Destroy all artifacts you don't control").
const PLURAL = (w) => (/(ch|sh|s|x)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
function overloaded(text, how) {
  const kinds = '(creature|artifact|enchantment|permanent|land|planeswalker|player|opponent)';
  let out = text.replace(new RegExp(`\\btarget ((?:[a-z'-]+ )*?)${kinds}\\b`, 'gi'), (w, q, k) => { const t = how === 'each' ? `each ${q}${k}` : `all ${q}${PLURAL(k)}`; return w[0] === 'T' ? t[0].toUpperCase() + t.slice(1) : t; });
  if (how === 'all') out = out.replace(/to its owner's hand/g, "to their owners' hands");
  return out;
}
// A Spacecraft: "Station" and its "N+ | …" sections, each section's abilities counting once it has N
// charge counters. The lines before the first section draft as usual.
function draftStation(card) {
  const lines = String(card.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const si = lines.findIndex((l) => /^Station\b/.test(l));
  const creatureAt = Number(/artifact creature at (\d+)\+/.exec(lines[si])?.[1]) || null;
  const base = lines.filter((l, i) => i !== si && !lines.slice(0, i + 1).some((x) => /^\d+\+ \|/.test(x)));
  const sections = [];
  for (const l of lines) {
    const m = /^(\d+)\+ \| (.*)$/.exec(l);
    if (m) sections.push({ n: Number(m[1]), lines: [m[2]] });
    else if (sections.length) sections.at(-1).lines.push(l);
  }
  const at = creatureAt ?? (card.pt && sections.length ? Math.max(...sections.map((x) => x.n)) : null);
  const script = { status: 'full', drafted: true, station: { creatureAt: at } };
  const manual = [];
  const merge = (s, cond) => {
    for (const k of ['static', 'triggers', 'activated']) for (const ab of s[k] || []) (script[k] ||= []).push(cond ? { ...ab, if: ab.if ? [].concat(ab.if, cond) : cond } : ab);
    for (const k of ['entersWith', 'entersTapped']) if (s[k]) script[k] = s[k];
    if (s.manual) manual.push(...s.manual);
    if (s.status === 'partial' && !s.manual) manual.push('(part of this card)');
  };
  if (base.length) { const s = draftScript({ ...card, text: base.join('\n') }); if (s) merge(s); else manual.push(...base); }
  for (const sec of sections) {
    const cond = { selfCounters: { kind: 'charge', n: sec.n } };
    const rest = [];
    for (const l of sec.lines) {
      if (KEYWORD_LINE(l)) (script.static ||= []).push({ grant: stripReminder(l).split(/,\s*/).map((w) => w.toLowerCase()), filter: 'permanent.self', if: cond });
      else rest.push(l);
    }
    if (rest.length) { const s = draftScript({ ...card, type: card.type, text: rest.join('\n') }); if (s) merge(s, cond); else manual.push(...rest.map((l) => `${sec.n}+ | ${l}`)); }
  }
  if (manual.length) { script.status = 'partial'; script.manual = manual; }
  return script;
}

// A Saga: "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)"
// then "I — …", "II, III — …" lines. Each chapter is a trigger on the lore counter reaching it
// (triggers.js); it enters with one lore counter, gets one more as its controller's precombat main
// phase begins (turns.js), and is sacrificed once its last chapter has left the stack (sba). Other
// lines (an Enchantment Creature Saga's keywords) draft as usual. Read ahead: a chapter chosen as it enters.
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
function draftSaga(card) {
  const lines = String(card.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  // Read ahead: it enters with as many lore counters as the chapter chosen; lower chapters don't trigger
  const readAhead = lines.some((l) => /^Read ahead\b/.test(l));
  const name = card.name;
  const script = { status: 'full', drafted: true, entersWith: { lore: readAhead ? 'chapter' : 1 }, ...(readAhead && { readAhead: true }) };
  const manual = [];
  const rest = [];
  let last = 0;
  for (const l of lines) {
    if (/^\(As this Saga enters/.test(l) || /^Read ahead\b/.test(l)) continue;
    const m = /^((?:I|II|III|IV|V|VI)(?:, (?:I|II|III|IV|V|VI))*) — (.+)$/.exec(l);
    if (!m) { if (!KEYWORD_LINE(l)) rest.push(l); continue; } // keywords work from the card itself
    const ns = m[1].split(', ').map((r) => ROMAN[r]);
    last = Math.max(last, ...ns);
    const body0 = m[2].replace(/^[A-Z][^—.]{0,40} — /, ''); // a named chapter: "Aerospark — …"
    let line = stripReminder(body0).split(name).join('~').replace(/\bthis (?:Saga|creature|enchantment)\b/gi, '~');
    line = line[0].toUpperCase() + line.slice(1);
    const part = partOf(line, { it: 'self', on: ['chapter'] });
    if (!part) { manual.push(l); continue; }
    for (const n of ns) (script.triggers ||= []).push({ on: 'chapter', chapter: n, ...part, text: `${m[1]} — ${stripReminder(body0).replace(/~/g, name)}` });
  }
  if (!last) return null;
  script.saga = { last };
  if (rest.length) {
    const s = draftScript({ ...card, type: String(card.type).replace(/\s*\bSaga\b/, ''), text: rest.join('\n') });
    if (s) {
      for (const k of ['static', 'triggers', 'activated']) for (const ab of s[k] || []) (script[k] ||= []).push(ab);
      if (s.manual) manual.push(...s.manual);
    } else manual.push(...rest);
  }
  if (manual.length) { script.status = manual.length === lines.length ? 'manual' : 'partial'; script.manual = manual; }
  if (!script.triggers?.length && !script.static?.length) return null;
  return script;
}

// A card's short name as "~"; one of three letters (Mai, Yue, Koh) only as a word of its own
function shorten(line, short, name) {
  if (short === name || (short.length < 4 && !/^\p{L}{3}$/u.test(short))) return line;
  return short.length > 3 ? line.split(short).join('~') : line.replace(new RegExp(`(?<![\\p{L}'])${short}(?![\\p{L}])(?! (?:\\w+ )?(?:artifact|creature|token|card)\\b)`, 'gu'), '~');
}
export function draftScript(card) {
  const was = xFromCost;
  xFromCost = /\{X\}/.test(card?.cost || '') || /^As an additional cost to cast (?:~|this spell), pay X life\.$/m.test(card?.text || '');
  if (/\{D\}/.test(card?.text || '')) return null; // land drops as a cost (Boulder Jockey)
  try { return diceText(typesChecked(draftScriptX(card))); } finally { xFromCost = was; }
}
// A d20 table's ability text back as printed ("Roll a d20. 1—9 | Draw two cards. 10—19 | …")
function diceText(v) {
  if (!v || typeof v !== 'object') return v;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'text' && typeof x === 'string' && x.includes(' DICEROWS ')) v[k] = x.replace(/([Rr]oll a d\d+) DICEROWS (.+?)\.?$/, (_, r, rows) => `${r}. ${rows.split(' || ').map((row) => { const [, lo, hi, t] = /^(\d+)-(\d+)=(.+)$/.exec(row) || []; return lo ? `${lo}${hi !== lo ? `—${hi}` : ''} | ${t.replace(/§/g, '.')}` : row; }).join(' ')}`);
    else if (typeof x === 'object') diceText(x);
  }
  return v;
}
// After drafting: an ability whose filter names a made-up type (a phrase misread as "Those", "Nonblack" …) goes back
// to the manual lines; anything else with one, a spell's text included, leaves the card undrafted.
const FILTER_KEYS = /^(filter|target|target2|who|control|controlNone|forEach|to|sacrificeCost|selfIs|blockerCant)$/;
function badFilter(v) {
  if (!v || typeof v !== 'object') return false;
  return Object.entries(v).some(([k, x]) => (typeof x === 'string' && FILTER_KEYS.test(k) && /^(all:)?(creature|artifact|enchantment|land|permanent|card|spell|planeswalker)\b/.test(x) && realTypes(x.replace(/^all:/, '')) == null) || (typeof x === 'object' && badFilter(x)));
}
function typesChecked(script) {
  if (!script || !badFilter(script)) return script;
  const out = { ...script }, manual = [...(script.manual || [])];
  for (const k of Object.keys(out)) {
    if (k === 'manual') continue;
    if (Array.isArray(out[k]) && out[k].every((e) => typeof e?.text === 'string')) {
      const keep = out[k].filter((e) => !badFilter(e));
      for (const e of out[k]) if (badFilter(e)) manual.push(e.text);
      if (keep.length) out[k] = keep; else delete out[k];
    } else if (badFilter({ [k]: out[k] }) || (out[k] && typeof out[k] === 'object' && badFilter(out[k]))) return null;
  }
  if (!['static', 'activated', 'triggers', 'spell', 'replacements'].some((k) => out[k])) return null;
  return { ...out, status: 'partial', manual };
}
// A d20 table: "Roll a d20." followed by "1—9 | Draw two cards." rows, joined into the rolling line as one sentence
// ("Roll a d20 DICEROWS 1-9=Draw two cards§ || …", periods kept as §) that abilitySentence reads row by row.
function diceRows(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const roll = /([Rr]oll a d(\d+))\.$/.exec(lines[i]);
    const rows = [];
    let j = i + 1;
    for (; roll && j < lines.length; j++) { const r = /^(\d+)(?:—(\d+))? \| (.+)$/.exec(lines[j]); if (!r) break; rows.push(`${r[1]}-${r[2] || r[1]}=${stripReminder(r[3]).replace(/\./g, '§')}`); }
    if (roll && rows.length) { out.push(`${lines[i].slice(0, roll.index)}${roll[1]} DICEROWS ${rows.join(' || ')}.`); i = j - 1; } else out.push(lines[i]);
  }
  return out;
}
function draftScriptX(card) {
  // a Class (layout 'class', or a custom card typed so): its levels (drafter-abilities.js)
  if (card && !card.faces?.length && (card.layout === 'class' || card.layout === 'normal') && /\bClass\b/.test(String(card.type || '')) && /: Level \d$/m.test(card.text || '')) return draftClass({ ...card, layout: 'normal' }, draftScriptX);
  // a meld card's halves read as normal cards; the melded card itself isn't drafted (melding isn't played)
  if (!card || !(['normal', 'saga'].includes(card.layout) || (card.layout === 'meld' && /\(Melds with |meld them into /.test(card.text || ''))) || card.faces?.length > 1) return null;
  if (/\bSpacecraft\b/.test(card.type || '') && /^Station\b/m.test(card.text || '')) return draftStation(card);
  if (/\bSaga\b/.test(card.type || '') && /^I — /m.test(card.text || '')) return draftSaga(card);
  const type = String(card.type || '');
  if (SKIP_TYPES.test(type)) return null;
  const name = card.name;
  DRAFT_NAME = name;
  DRAFT_TYPE = type;
  const short = name.split(/,| of | the /)[0];
  const first0 = /\bLegendary\b/.test(String(card.type || '')) && !/,/.test(name) ? name.split(' ')[0] : null;
  const first = first0 && first0.length > 3 && first0 !== short && /^[A-Z][\p{L}'-]+$/u.test(first0) && !new RegExp(`\\b${first0}\\b`).test(type.split('—')[1] || '') ? first0 : null; // not a subtype on its own type line (Sliver Hivelord: "Sliver creatures")
  // Ability words carry no rules ("Ferocious — You gain 4 life …", rule 207.2c): read the line without one
  const lines = diceRows(String(card.text || '').split('\n').map((l) => l.trim().replace(/^(Ferocious|Morbid|Raid|Revolt|Spell mastery|Delirium|Threshold|Metalcraft|Hellbent|Formidable|Fateful hour|Coven|Domain|Kinship|Lieutenant|Parley|Radiance|Undergrowth|Corrupted|Celebration|Valiant) — (?=[A-Z])/, '')).filter(Boolean));
  if (!lines.length) return null;
  const script = { status: 'full', drafted: true };
  const spell = /\b(Instant|Sorcery)\b/.test(type);
  const selfWords = /\b(this (?:creature|land|artifact|enchantment|spell|Equipment|Aura|Vehicle|Spacecraft|Siege|Saga|token)|this)\b(?= (?:deals|enters|dies|attacks|gets|gains|leaves|has|can't|can attack as though|is the chosen type|enter as a copy|or another))|(?<=Sacrifice )this (?:creature|land|artifact|enchantment|Vehicle|Spacecraft|token)|(?<=[Ss]witch )this creature(?='s)|(?<=(?:counters?|counter) (?:on|from) )this (?:creature|artifact|enchantment|land|Spacecraft)|(?<=: (?:Untap|Tap) )this (?:creature|artifact|land)(?=\.)/gi;
  let did = false, manual = false, spellLines = null, overload = false;
  // "Choose one —" then "• …" lines: a modal spell, each mode a part
  const HEAD = /^Choose (one|two|one or more|one or both)(?: —|\. If you control a commander as you cast (?:this spell|~|[^,]+), you may choose both instead\.)$|^Choose (three)\. You may choose the same mode more than once\.$/;
  const ci = lines.findIndex((l) => HEAD.test(l));
  if (ci >= 0) {
    if (!spell || script.spell) return null;
    const bullets = [];
    let j = ci + 1;
    for (; j < lines.length && lines[j].startsWith('•'); j++) bullets.push(lines[j].replace(/^•\s*/, ''));
    if (bullets.length < 2) return null;
    const modes = [];
    for (const b0 of bullets) {
      const b = b0.replace(/^[A-Z][^—.]{0,40} — /, ''); // a named mode: "Fight! — …"
      let line = stripReminder(b).split(name).join('~');
      line = shorten(line, short, name);
      const part = partOf(line.replace(selfWords, '~'));
      if (!part || part.may) return null;
      modes.push({ ...part, text: b.replace(/\.$/, '') });
    }
    script.modes = modes;
    const kind = HEAD.exec(lines[ci])[1] || HEAD.exec(lines[ci])[2];
    if (kind === 'three') { script.choose = 3; script.repeatModes = true; } // Fiery Confluence
    // how many: exactly two; one or more (any number, at least one); one or both; both with a commander
    if (kind === 'two') script.choose = 2;
    else if (kind === 'one or more') { script.choose = modes.length; script.chooseMin = 1; }
    else if (kind === 'one or both') { script.choose = 2; script.chooseMin = 1; }
    else if (/commander/.test(lines[ci])) script.commanderBoth = true;
    lines.splice(ci, j - ci);
    did = true;
  }
  // A modal trigger: "Whenever ~ attacks or blocks, choose one —" then "• …" lines. Its controller
  // picks the mode as it triggers (triggers.js); a line the drafter can't read leaves it manual.
  for (let ti = lines.findIndex((l) => !spell && / choose (?:one|one or both) —$/.test(l)); ti >= 0; ti = lines.findIndex((l, i) => i > ti && !spell && / choose (?:one|one or both) —$/.test(l))) {
    const both = / choose one or both —$/.test(lines[ti]);
    let j = ti + 1;
    const bullets = [];
    for (; j < lines.length && lines[j].startsWith('•'); j++) bullets.push(lines[j].replace(/^•\s*/, ''));
    let head = stripReminder(lines[ti]).split(name).join('~');
    head = shorten(head, short, name); // "When Atsushi dies, choose one —"
    head = head.replace(selfWords, '~');
    const m = TRIGGER.exec(head.replace(/, choose (?:one|one or both) —$/, ', X'));
    const ons = m && triggerOn(m[1]);
    if (!ons || bullets.length < 2 || !/^X$/.test(m[2])) continue; // words before "choose one" would be lost (Gerrard and Hanna)
    const self = ons.every((o) => !o.who) ? 'self' : 'eventObject';
    const modes = bullets.map((b0) => {
      const b = b0.replace(/^[A-Z][^—.]{0,40} — /, '');
      let line = stripReminder(b).split(name).join('~');
      line = shorten(line, short, name);
      const part = partOf(line.replace(selfWords, '~'), { it: self, on: ons.map((o) => o.on) });
      return part && { ...part, text: b.replace(/\.$/, '') };
    });
    if (modes.some((x) => !x)) continue;
    for (const o of ons) (script.triggers ||= []).push({ ...o, modes, ...(both && { choose: 2 }), text: `${m[1].replace(/~/g, name)}, choose ${both ? 'one or both' : 'one'}` });
    lines.splice(ti, j - ti);
    did = true;
    ti -= 1;
  }
  // An Aura: "Enchant creature" is the target it's cast with (stack.js attaches it as it resolves).
  if (/\bAura\b/.test(type)) {
    const ei = lines.findIndex((l) => /^Enchant /.test(l));
    const tp = ei >= 0 && targetPhrase(`target ${stripReminder(lines[ei]).replace(/^Enchant /, '')}`);
    if (!tp || tp.upTo || tp.count) return null;
    script.aura = tp.filter;
    lines.splice(ei, 1);
    did = true;
  }
  for (const raw of lines) {
    // Living weapon: as it enters, a 0/0 black Phyrexian Germ token carries it
    if (/^Living weapon$/i.test(stripReminder(raw)) && /\bEquipment\b/.test(type)) {
      (script.triggers ||= []).push({ on: 'etb', do: [{ createToken: { name: 'Phyrexian Germ', pt: [0, 0], colors: ['B'], types: 'Token Creature — Phyrexian Germ', keywords: [], text: '' } }, { attachSelf: 'created' }], text: 'Living weapon: create a 0/0 black Phyrexian Germ token, then attach this to it.' });
      did = true;
      continue;
    }
    // Job select: as it enters, a 1/1 colorless Hero token carries it
    if (/^Job select$/i.test(stripReminder(raw)) && /\bEquipment\b/.test(type)) {
      (script.triggers ||= []).push({ on: 'etb', do: [{ createToken: { name: 'Hero', pt: [1, 1], colors: [], types: 'Token Creature — Hero', keywords: [], text: '' } }, { attachSelf: 'created' }], text: 'Job select: create a 1/1 colorless Hero token, then attach this to it.' });
      did = true;
      continue;
    }
    // a named equip ability ("Diana — Equip {2}"): the equip keyword (keywords.js)
    if (/^[^—\n]{1,40} — Equip ((?:\{[^}]+\})+)$/.test(stripReminder(raw).trim()) && /\bEquipment\b/.test(type)) continue;
    // a restricted equip ability ("Equip Hero {3}", "Equip legendary creature {3}"): also the equip keyword
    if (/^Equip (?:[A-Z][a-z]+|legendary creature) ((?:\{[^}]+\})+)$/.test(stripReminder(raw).trim()) && /\bEquipment\b/.test(type)) continue;
    if (isFilterLine(stripReminder(raw)) && lines.filter((l) => isFilterLine(stripReminder(l))).indexOf(raw) > 0) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; } // a second filter ability (mana.js reads one)
    if (KEYWORD_LINE(raw) || MANA_LINE(raw)) continue;
    // "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead." (zones.js);
    // "When ~ is put into a graveyard from anywhere, shuffle it into its owner's library." (Guile: handled the same way)
    if (/^(?:If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead|When ~ is put into a graveyard from anywhere, shuffle it into its owner's library)\.$/.test(stripReminder(raw).trim().split(name).join('~'))) { script.shuffleIntoLibrary = true; did = true; continue; }
    if (!spell && /^If ~ would be put into a graveyard from anywhere, exile it instead\.$/.test(stripReminder(raw).trim().split(name).join('~').replace(/\bthis (?:creature|artifact|enchantment|Aura|permanent)\b/, '~'))) { script.exileFromAnywhere = true; did = true; continue; } // disturb
    if (OLD_WEREWOLF.test(stripReminder(raw))) continue; // turns.js dayNight flips them
    // Living metal: "During your turn, this Vehicle is also a creature."
    if (/^Living metal$/i.test(stripReminder(raw).trim())) { (script.static ||= []).push({ animateSelf: {}, when: 'yourTurn' }); did = true; continue; }
    // "If this creature would die, exile it instead." (zones.js reads script.exileIfDies)
    if (!spell && /^If (?:~|this creature) would die, exile it instead\.$/.test(stripReminder(raw).trim().split(name).join('~'))) { script.exileIfDies = true; did = true; continue; }
    // combat requirements (combat.js combatRules): "All creatures able to block ~ do so.", "~ must be blocked if able.",
    // "~ can't attack alone.", "~ can't block alone.", "~ can't attack or block alone."
    { const cr = !spell && stripReminder(raw).trim().split(name).join('~').replace(/\b[Tt]his creature\b/g, '~');
      const RULES = { 'Prevent all combat damage that would be dealt to ~.': ['preventCombatToSelf'], 'If damage would be dealt to ~, prevent that damage. Remove a +1/+1 counter from ~.': ['phantom'], 'All creatures able to block ~ do so.': ['lure'], '~ must be blocked if able.': ['mustBeBlocked'], "~ can't attack alone.": ['cantAttackAlone'], "~ can't block alone.": ['cantBlockAlone'], "~ can't attack or block alone.": ['cantAttackAlone', 'cantBlockAlone'] };
      if (cr && RULES[cr]) { for (const k of RULES[cr]) script[k] = true; did = true; continue; } }
    { const cbl = !spell && /^(?:This creature|~) can't block (creatures with (?:power|toughness) \d+ or (?:greater|less)|creatures with flying|artifact creatures|[A-Z][a-z]+s)\.$/.exec(stripReminder(raw).trim().split(name).join('~'));
      const f = cbl && (/^[A-Z][a-z]+s$/.test(cbl[1]) ? `creature.${SINGULAR(cbl[1])}` : filterOf(cbl[1].replace(/^creatures/, 'creature').replace(/^artifact creatures$/, 'artifact creature')));
      if (f && /^creature/.test(f)) { script.cantBlockFilter = { filter: f, label: cbl[1] }; did = true; continue; } } // Brassclaw Orcs
    // "You may cast this card from your graveyard (as long as you control a Zombie)." (mana.js altCostsFor)
    { const cg = !spell && /^You may cast this card from your graveyard(?: as long as you control an? ([A-Z][a-z]+|artifact|creature|enchantment))?\.$/.exec(stripReminder(raw).trim());
      if (cg) { script.castFromGraveyard = cg[1] ? { ifControl: /^[a-z]/.test(cg[1]) ? `${cg[1]}.you` : `permanent.you.${cg[1]}` } : {}; did = true; continue; } }
    let line = stripReminder(raw).replace(/^(?:Converge|Threshold|Delirium|Hellbent|Morbid|Metalcraft|Ferocious|Spell mastery|Formidable|Revolt|Fateful hour|Coven|Corrupted|Domain|Adamant|Undergrowth|Lieutenant|Celebration|Descend \d+|Fathomless descent|Vivid|Chroma) — /, '').split(name).join('~');
    line = shorten(line, short, name);
    // a legendary card goes by its first name ("Legolas Greenleaf": "Legolas can't be blocked…")
    if (first) line = line.replace(new RegExp(`\\b${first}\\b`, 'g'), '~');
    line = line.replace(selfWords, '~').replace(/\bput (?:it|that card) onto\b/, 'put it onto');
    // a legendary character goes by "he" or "she" ("When Momo enters, he deals 4 damage …", "put a +1/+1 counter on him")
    if (/\bLegendary\b.*\bCreature\b/.test(type) && /~/.test(line)) line = line.replace(/\b(?:he|she) (deals|gets|gains|can't|has|fights|explores)\b/g, 'it $1').replace(/\b(on|from|untap|tap|exile|return) (?:him|her)\b/g, '$1 ~').replace(/\b(?:his|her) (power|toughness)\b/g, "~'s $1");
    if (!line) continue;
    let m;
    // Kicker and multikicker: paid as it's cast (mana.js kickerOf); what it does is in the other lines.
    if (/^(?:Multi)?[Kk]icker (?:\{[^}]+\})+$/.test(line)) { script.kicker = true; continue; }
    if (/^Buyback (?:\{[^}]+\})+$/.test(line)) continue;
    // Offspring {cost}: paid like kicker (mana.js kickerOf); then a 1/1 token copy as it enters
    // Squad {cost}: any number of times, then that many token copies as it enters. Replicate: copies as it's cast (sandbox.js)
    if (!spell && /^Squad (?:\{[^}]+\})+$/.test(line)) { (script.triggers ||= []).push({ on: 'etb', if: { kicked: true }, text: 'Squad — When this enters, create a token copy of it for each time its squad cost was paid.', do: [{ copyToken: { forEach: 'kicked', times: 1 }, to: 'self' }] }); did = true; continue; }
    if (spell && /^Replicate (?:\{[^}]+\})+$/.test(line)) { script.kicker = true; continue; }
    if (spell && (m = /^Casualty (\d+)$/.exec(line))) { (script.triggers ||= []).push({ on: 'castSelf', text: `Casualty ${m[1]}: you may sacrifice a creature with power ${m[1]} or greater to copy it.`, do: [{ casualtyCopy: { min: Number(m[1]) } }] }); continue; }
    if (spell && /^Conspire$/.test(line)) { (script.triggers ||= []).push({ on: 'castSelf', text: 'Conspire: you may tap two untapped creatures you control that share a color with it to copy it.', do: [{ conspire: true }] }); continue; }
    if (/^Split second$/.test(line)) continue;
    if (!spell && /^Backup (\d+)$/.test(line)) { const b = backupTrigger(card, draftScript); if (b) { (script.triggers ||= []).push(b); did = true; continue; } }
    if (/^Max speed — /.test(line)) { const x = maxSpeedAbility(line, card, draftScript); if (x) { for (const [k, v] of Object.entries(x)) script[k] = [...(script[k] || []), ...v]; did = true; continue; } }
    if (!spell && /^Offspring (?:\{[^}]+\})+$/.test(line)) { (script.triggers ||= []).push({ on: 'etb', if: { kicked: true }, text: 'Offspring — When this creature enters, if its offspring cost was paid, create a 1/1 token copy of it.', do: [{ copyToken: 1, to: 'self', pt: [1, 1] }] }); did = true; continue; } // Buyback: paid like kicker (mana.js kickerOf); it returns to hand as it resolves
    // Escalate: paid for each mode chosen beyond the first (sandbox.js): mana, tapping a creature, a discard or life
    if (script.modes && (m = /^Escalate(?: ((?:\{[^}]+\})+)|—(Tap an untapped creature you control|Discard a card|Pay (\d+) life))\.?$/.exec(line))) {
      script.escalate = m[1] ? { mana: m[1] } : m[3] ? { life: Number(m[3]) } : /^Tap/.test(m[2]) ? { tap: 'creature' } : { discard: 1 };
      did = true;
      continue;
    }
    // Storied: an enduring story once you control three artifacts, legendaries and/or Sagas (checkIf 'storied')
    if (/^Storied$/.test(line)) continue;
    if (/^(?:This spell|~) can't be countered\.$/.test(line)) { script.uncounterable = true; did = true; continue; }
    // blocking rules read from the text in combat (combat.js evasion, cantBlock, declareBlockers)
    if (!spell && /^(?:~ can't be blocked by creatures with power \d+ or (?:less|greater)|Creatures with power less than (?:~|this creature)'s power can't block it|~ can't be blocked except by three or more creatures|~ can't block unless you control an? [A-Z][a-z]+(?: or (?:an? )?[A-Z][a-z]+)?)\.$/.test(line)) { did = true; continue; }
    // Raid: "This creature enters with a +1/+1 counter on it if you attacked this turn." (zones.js)
    if (!spell && (m = /^(?:Raid — |Morbid — )?~ enters with (an?|two|three|four|five) \+1\/\+1 counters? on it if (you attacked|an opponent lost life|a creature died) this turn\.$/.exec(line))) { (script.entersWith ||= {})['+1/+1'] = { [{ 'you attacked': 'ifAttacked', 'an opponent lost life': 'ifOppLostLife', 'a creature died': 'ifDied' }[m[2]]]: num(m[1]) }; did = true; continue; }
    if (!spell && (m = /^~ enters with an? (charge|\+1\/\+1) counter on (?:it|him|her|them|~) for each time (?:it|he|she|they) (?:was|were) kicked\.$/.exec(line))) { (script.entersWith ||= {})[m[1]] = 'kicked'; did = true; continue; }
    // "If this creature was kicked, it enters with two +1/+1 counters on it and with first strike." (Academy Drake, Benalish Lancer)
    if (!spell && (m = new RegExp(`^If (?:~|this creature) was kicked, (?:it|~) enters with ${N} ((?:[+-]\\d\\/[+-]\\d)|[a-z]+) counters? on it(?: and with ([a-z ,]+))?\\.$`).exec(line))) {
      const kws = m[3] ? m[3].split(/,? and |, /).filter(Boolean) : [];
      if (kws.every((k) => new RegExp(`^${GRANTABLE}$`).test(k))) {
        (script.entersWith ||= {})[m[2]] = { ifKicked: num(m[1]) };
        if (kws.length) script.kickedKeywords = kws;
        did = true; continue;
      }
    }
    // Champion of Lambholt (combat.js cantBlock reads smallerCantBlock)
    if (!spell && /^Creatures with power less than (?:~|this creature)'s power can't block creatures you control\.$/.test(line)) { (script.static ||= []).push({ smallerCantBlock: true }); did = true; continue; }
    // Kalonian Hydra: only the +1/+1 counters double
    if (!spell && (m = /^Whenever ~ attacks, double the number of \+1\/\+1 counters on (each creature you control)\.$/.exec(line))) { (script.triggers ||= []).push({ on: 'attacks', text: raw, do: [{ doubleCounters: 'creature.you', kind: '+1/+1' }] }); did = true; continue; }
    if (!spell && /^~ enters (?:the battlefield )?tapped\.$/.test(line)) { script.entersTapped = true; did = true; continue; }
    // Rancor: "When this Aura is put into a graveyard from the battlefield, return it to its owner's hand."
    if (!spell && /^When (?:~|this (?:Aura|enchantment|artifact|permanent)) is put into a graveyard from the battlefield, return (?:it|~|that card) to its owner['’]s hand\.$/.test(line)) { (script.triggers ||= []).push({ on: 'putIntoGraveyard', text: raw, do: [{ toHand: true, to: 'diedCard' }] }); did = true; continue; }
    if (!spell && /^~ enters tapped unless you control two or more basic lands\.$/.test(line)) { script.entersTapped = { unlessBasics: 2 }; did = true; continue; }
    if (!spell && /^(?:~|This land) enters tapped unless you control a basic land\.$/.test(line)) { script.entersTapped = { unlessBasics: 1 }; did = true; continue; }
    if (!spell && /^~ enters tapped unless you control two or more other lands\.$/.test(line)) { script.entersTapped = { unlessLands: 2 }; did = true; continue; }
    if (!spell && (m = /^(?:~|This land) enters tapped unless a player has (\d+) or less life\.$/.exec(line))) { script.entersTapped = { unlessLifeAtMost: Number(m[1]) }; did = true; continue; } // Abandoned Campground
    // "When you control no Islands, sacrifice this creature." (Dandân): checked with the state-based actions (triggers.js)
    if (!spell && (m = /^(?:This token|This creature|~) crews Vehicles as though its power were (\d+) greater\.$/.exec(line))) { (script.static ||= []).push({ crewBonus: Number(m[1]) }); did = true; continue; } // the Pilot token (Shorikai)
    if (!spell && (m = /^When you control (two|three|four|five|six|seven|eight|nine|ten) or more ([A-Z][a-z]+)s, sacrifice (?:~|this creature|this permanent|it)\.$/.exec(line))) { script.sacrificeWhenNone = { filter: `permanent.${m[2]}`, label: `${m[2]}s`, atLeast: num(m[1]) }; did = true; continue; } // Endrek Sahr
    if (!spell && (m = /^When you control no ([A-Z][a-z]+)s, sacrifice (?:~|this creature|this permanent|this enchantment|it)\.$/.exec(line))) { script.sacrificeWhenNone = { filter: `permanent.${m[1]}`, label: `${m[1]}s` }; did = true; continue; }
    if (!spell && /^(?:~|This land) enters tapped unless you control a legendary creature\.$/.test(line)) { script.entersTapped = { unlessControl: ['Legendary Creature'] }; did = true; continue; } // Minas Tirith
    if (!spell && /^(?:~|This land) enters tapped unless you control a planeswalker\.$/.test(line)) { script.entersTapped = { unlessControl: ['Planeswalker'] }; did = true; continue; } // Dedicated Commons
    if (!spell && /^~ enters tapped unless you have two or more opponents\.$/.test(line)) { script.entersTapped = { unlessOpponents: 2 }; did = true; continue; }
    if (!spell && (m = /^~ enters tapped unless you control an? ([A-Z][a-z]+)(?: or an? ([A-Z][a-z]+))?\.$/.exec(line))) { script.entersTapped = { unlessControl: [m[1], m[2]].filter(Boolean) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may reveal an? ([A-Z][a-z]+)(?: or (?:an? )?([A-Z][a-z]+))? card from your hand\. If you don't, ~ enters tapped\.$/.exec(line))) { script.entersTapped = { unlessReveal: [m[1], m[2]].filter(Boolean) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may reveal an? ([A-Z][a-z]+) card from your hand\. ~ enters tapped unless you revealed an? \1 card this way or you control an? \1\.$/.exec(line))) { script.entersTapped = { unlessReveal: [m[1]], orControl: [m[1]] }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless you control ${N} or fewer other lands\\.$`).exec(line))) { script.entersTapped = { maxLands: num(m[1]) }; did = true; continue; }
    if (!spell && (m = new RegExp(`^If you control ${N} or more other lands, ~ enters tapped\\.$`).exec(line))) { script.entersTapped = { maxLands: num(m[1]) - 1 }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless you control ${N} or more other ([A-Z][a-z]+?)s\\.$`).exec(line))) { script.entersTapped = { unlessCount: { type: m[2], n: num(m[1]) } }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless your opponents control ${N} or more lands\\.$`).exec(line))) { script.entersTapped = { unlessOppLands: num(m[1]) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may pay (\d+) life\. If you don't, it enters tapped\.$/.exec(line))) { script.entersTapped = { payLife: Number(m[1]) }; did = true; continue; }
    if (!spell && (m = /^(~ enters tapped\. )?As (?:it|~|this (?:Aura|enchantment|artifact|land|creature)) enters, choose a colou?r(?: other than (white|blue|black|red|green))?\.$/.exec(line))) {
      if (m[1]) script.entersTapped = true;
      script.chooseColor = m[2] ? { not: { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[m[2]] } : true;
      did = true; continue;
    }
    if (!spell && (m = new RegExp(`^~ enters tapped with ${N} (charge|\\+1/\\+1|oil|stun) counters? on it\\.$`).exec(line))) { script.entersTapped = true; (script.entersWith ||= {})[m[2]] = num(m[1]); did = true; continue; }
    // "~'s power and toughness are each equal to the number of artifacts you control." (a CDA, layers.js); "… equal to 1
    // plus the number of lands you control" (Allosaurus Rider)
    if (!spell && (m = /^~'s (power and toughness are each|power is) equal to (?:(\d+) plus )?(?:the number of (.+)|(your life total))\.$/.exec(line))) {
      const count = m[4] ? 'life' : countPhrase(m[3]);
      if (count) { script.cdaPt = { count, ...(/^power is/.test(m[1]) && { powerOnly: true }), ...(m[2] && { plus: Number(m[2]) }) }; did = true; continue; }
    }
    // "Forests you control are 1/1 green Elf creatures that are still lands." (Ambush Commander; layers.js)
    if (!spell && (m = /^(Forests|Plains|Islands|Swamps|Mountains) you control are (\d+)\/(\d+) (white|blue|black|red|green) ([A-Z][a-z]+) creatures that are still lands\.$/.exec(line))) {
      (script.static ||= []).push({ animateLands: { type: SINGULAR(m[1]), as: { pt: [Number(m[2]), Number(m[3])], colors: [COLOR[m[4]]], types: [m[5]] } } }); did = true; continue;
    }
    if (spell && /^This spell costs \{1\} less to cast for each creature on the battlefield\.$/.test(line)) { script.costLess = 'perCreature'; did = true; continue; }
    if (spell && (m = /^This spell costs \{(\d)\} less to cast for each (.+)\.$/.exec(line)) && !/^creature on the battlefield$/.test(m[2]) && countPhrase(m[2])) { script.costLess = { forEach: countPhrase(m[2]), times: Number(m[1]) }; did = true; continue; } // Rolling Thunder kin
    // "This spell costs {1} less to cast if you control a creature with a +1/+1 counter on it." (Prehistoric Turtlesaurus)
    if ((m = /^This spell costs \{(\d)\} less to cast if ((?:you|a creature|an opponent|there are) .+)\.$/.exec(line)) && conditionOf(m[2]) && !/targets/.test(m[2])) { script.costLessIf = { n: Number(m[1]), if: conditionOf(m[2]) }; did = true; continue; }
    if ((m = /^This spell costs \{(\d)\} less to cast during your end step\.$/.exec(line))) { script.costLessIf = { n: Number(m[1]), if: { ability: { yourStep: 'end' } } }; did = true; continue; } // Closing Statement
    // "This spell costs {2} less to cast if it targets a tapped creature." (Fate of the Sun-Cryst, Ride's End)
    if (spell && (m = /^This spell costs \{(\d)\} less to cast if it targets a tapped (creature|permanent)\.$/.exec(line))) { script.costLessTapped = Number(m[1]); if (m[2] === 'creature') script.costLessTappedCreature = true; did = true; continue; }
    // "As an additional cost to cast this spell, sacrifice a land" (Harrow, Deadly Dispute)
    const sacCost = (m = /^As an additional cost to cast (?:~|this spell), sacrifice an? ([a-z ]+?)\.$/.exec(line)) && targetPhrase(`target ${m[1]} you control`);
    if (sacCost && !sacCost.upTo && !sacCost.count) { script.additional = { ...script.additional, sacrifice: sacCost.filter }; did = true; continue; }
    // "As an additional cost to cast this spell, you may sacrifice an artifact." (Voltage Surge): read by "If this spell's additional cost was paid"
    const sacMay = spell && (m = /^As an additional cost to cast (?:~|this spell), you may sacrifice an? ([a-z ]+?)\.$/.exec(line)) && targetPhrase(`target ${m[1]} you control`);
    if (sacMay && !sacMay.upTo && !sacMay.count) { script.additional = { ...script.additional, sacrificeMay: sacMay.filter }; did = true; continue; }
    if (spell && /^As an additional cost to cast (?:~|this spell), pay X life\.$/.test(line)) { script.additional = { ...script.additional, xLife: true }; did = true; continue; }
    if (/^As an additional cost to cast (?:~|this spell), discard a card\.$/.test(line)) { script.additional = { ...script.additional, discard: 1 }; did = true; continue; }
    if (spell && (m = /^As an additional cost to cast (?:~|this spell), discard a card or pay (\{\d+\})\.$/.exec(line))) { script.additional = { ...script.additional, discardOrMana: m[1] }; did = true; continue; } // Lightning Axe
    // "As an additional cost to cast this spell, reveal an Elf card from your hand or pay {3}." (Wren's Run Vanquisher; sandbox.js)
    if ((m = /^As an additional cost to cast (?:~|this spell), reveal an? ([A-Z][a-z]+) card from your hand or pay ((?:\{[^}]+\})+)\.$/.exec(line))) { script.additional = { ...script.additional, reveal: { type: m[1], label: `a${/^[AEIOU]/.test(m[1]) ? 'n' : ''} ${m[1]} card`, orMana: m[2] } }; did = true; continue; }
    // "sacrifice a creature or pay {3}{B}" (Eaten Alive), "exile a creature card from your graveyard" (the Skaabs), "discard a card at random"
    if ((m = /^As an additional cost to cast (?:~|this spell), sacrifice (an? [a-z ]+?) or pay ((?:\{[^}]+\})+)\.$/.exec(line))) { const t = targetPhrase(`target ${m[1].replace(/^an? /, '')} you control`); if (t && !t.upTo && !t.count) { script.additional = { ...script.additional, sacrificeOrMana: { filter: t.filter, mana: m[2] } }; did = true; continue; } }
    if (/^As an additional cost to cast (?:~|this spell), exile a creature card from your graveyard\.$/.test(line)) { script.additional = { ...script.additional, exileCreatureCard: true }; did = true; continue; }
    if (/^As an additional cost to cast (?:~|this spell), discard a card at random\.$/.test(line)) { script.additional = { ...script.additional, discardRandom: true }; did = true; continue; }
    if ((m = /^You may cast (?:~|this spell) as though it had flash if you pay ((?:\{[^}]+\})+) more to cast it\.$/.exec(line))) { script.flashCost = m[1]; did = true; continue; } // Rout
    // Undaunted; Ravenous (X +1/+1 counters, and a card when X is 5 or more)
    if (/^Undaunted$/.test(stripReminder(raw).trim())) { script.costLess = 'perOpponent'; did = true; continue; }
    // Graft N: "This permanent enters with N +1/+1 counters on it. Whenever another creature enters, you may move a +1/+1 counter from this
    // permanent onto it." (Llanowar Reborn)
    if ((m = /^Graft (\d+)$/.exec(stripReminder(raw).trim()))) { (script.entersWith ||= {})['+1/+1'] = Number(m[1]); (script.triggers ||= []).push({ on: 'etb', who: 'creature.other', may: true, if: { ability: { selfCountersAtLeast: { kind: '+1/+1', n: 1 } } }, text: 'Graft: you may move a +1/+1 counter from this permanent onto the creature that entered.', do: [{ graftMove: true }] }); did = true; continue; }
    if (/^Ravenous$/.test(stripReminder(raw).trim())) { (script.entersWith ||= {})['+1/+1'] = 'X'; (script.triggers ||= []).push({ on: 'etb', if: { xAtLeast: 5 }, text: 'Ravenous: draw a card when it enters if X is 5 or more.', do: [{ draw: 1 }] }); did = true; continue; }
    // "Cast this spell only during the declare attackers step and only if you've been attacked this step."
    if (spell && /^Cast (?:~|this spell) only during the declare attackers step and only if you've been attacked this step\.$/.test(line)) { script.castWhenAttacked = true; did = true; continue; }
    // "Cast this spell only during the declare blockers step." (Mirror Match), "Cast this spell only during combat." (Cauldron Dance)
    if (spell && (m = /^Cast (?:~|this spell) only during (the declare blockers step|the declare attackers step|combat)\.$/.exec(line))) { script.castDuring = { 'the declare blockers step': ['blockers'], 'the declare attackers step': ['attackers'], combat: ['beginCombat', 'attackers', 'blockers', 'damage', 'endCombat'] }[m[1]]; did = true; continue; }
    // the Duskmourn Enduring creatures: back as an enchantment that isn't a creature
    if (!spell && /^When ~ dies, if it was a creature, return it to the battlefield under its owner's control\. It's an enchantment\.$/.test(stripReminder(raw).trim().split(name).join('~'))) { (script.triggers ||= []).push({ on: 'dies', text: raw, do: [{ returnAsEnchantment: true }] }); did = true; continue; }
    // "{T}, Sacrifice this artifact: Add three mana of any one color." (Black Lotus)
    if (!spell && (m = /^\{T\}, Sacrifice (?:~|this artifact|this creature|this land): Add (two|three) mana of any one colou?r\.$/.exec(line))) { script.manaSac = { n: num(m[1]) }; did = true; continue; }
    // "This creature has trample as long as it has a +1/+1 counter on it."
    if (!spell && (m = /^(?:~|This creature) has ([a-z ]+?) as long as it has a \+1\/\+1 counter on it\.$/.exec(line)) && KEYWORDS[m[1]]) { (script.static ||= []).push({ grant: [m[1]], filter: 'creature.self.withPlusCounter' }); did = true; continue; }
    // Giada: "Each other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control."
    if (!spell && (m = /^Each other ([A-Z][a-z]+) you control enters with an additional \+1\/\+1 counter on it for each \1 you already control\.$/.exec(line))) { (script.static ||= []).push({ entersWith: { '+1/+1': { forEach: `creature.${m[1]}.you`, less: 1 } }, filter: `creature.${m[1]}.you.other` }); did = true; continue; }
    // "Each other creature you control of the chosen type enters with an additional +1/+1 counter on it"
    if (!spell && (m = /^(?:Each (other )?)?(.+?) enters? with an additional ([+-]1\/[+-]1) counter on it\.$/.exec(line))) {
      const phrase = /^[A-Z][a-z]+ (?:creatures? )?you control/.test(m[2]) && !/^(Nontoken|Token|Creatures?)\b/.test(m[2]) ? m[2] : m[2][0].toLowerCase() + m[2].slice(1);
      const f = filterOf(phrase) || filterOf(singularPhrase(phrase));
      if (f && /\.you\b/.test(f)) { (script.static ||= []).push({ entersWith: { [m[3]]: 1 }, filter: m[1] ? `${f}.other` : f }); did = true; continue; }
    }
    // Clone: "You may have ~ enter as a copy of any creature on the battlefield[, except …]."
    if (!spell && (m = /^(?:Strange new worlds — )?You may have ~ enter as a copy of (.+?)(?:, except (.+?))?(?:\.|(?<=\."))$/.exec(line))) {
      const c = cloneOf(m[1], m[2]);
      if (c) { script.clone = c; did = true; continue; }
    }
    // Choosing a creature type as it enters, and what the choice does
    if (!spell && /^As ~ enters, choose a creature type\.$/.test(line)) { script.chooseType = true; did = true; continue; }
    if (!spell && /^~ is the chosen type in addition to its other types\.$/.test(line)) { script.isChosenType = true; did = true; continue; }
    if (!spell && (m = /^Creature spells you cast of the chosen type cost \{(\d)\} less to cast\.$/.exec(line))) { (script.static ||= []).push({ costLess: Number(m[1]), spells: 'Creature', chosen: true }); did = true; continue; }
    // "You may play an additional land on each of your turns." (Exploration, Azusa: two)
    if (!spell && (m = new RegExp(`^You may play (an|${N}) additional lands? on each of your turns\\.$`).exec(line))) { (script.static ||= []).push({ extraLands: m[1] === 'an' ? 1 : num(m[2]) }); did = true; continue; }
    if (!spell && (m = /^([A-Z][a-z]+) spells you cast cost \{(\d)\} less to cast\.$/.exec(line)) && !/^(Noncreature|Multicolored|Colorless|White|Blue|Black|Red|Green)$/.test(m[1])) { (script.static ||= []).push({ costLess: Number(m[2]), spells: m[1] }); did = true; continue; }
    if (!spell && (m = /^(White|Blue|Black|Red|Green) (creature |noncreature )?spells you cast cost \{(\d)\} less to cast\.$/.exec(line))) { (script.static ||= []).push({ costLess: Number(m[3]), color: { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' }[m[1]], ...(m[2] && { spells: m[2] === 'creature ' ? 'Creature' : '!Creature' }) }); did = true; continue; }
    // "Instant and sorcery spells you cast cost {1} less to cast." (spells: 'Instant|Sorcery')
    if (!spell && (m = /^(Instant|Artifact|Enchantment|Creature) and (sorcery|enchantment|artifact|instant) spells you cast cost \{(\d)\} less to cast\.$/.exec(line))) { (script.static ||= []).push({ costLess: Number(m[3]), spells: `${m[1]}|${m[2][0].toUpperCase()}${m[2].slice(1)}` }); did = true; continue; }
    if (!spell && (m = /^Noncreature spells you cast cost \{(\d)\} less to cast\.$/.exec(line))) { (script.static ||= []).push({ costLess: Number(m[1]), spells: '!Creature' }); did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters with ${N} (\\+1/\\+1|-1/-1|[a-z]+) counters? on it\\.$`).exec(line))) { (script.entersWith ||= {})[m[2]] = num(m[1]); did = true; continue; }
    if (!spell && /^(?:~|This creature) enters prepared\.$/.test(line)) { script.entersPrepared = true; did = true; continue; }
    // Converge: "This creature enters with a +1/+1 counter on it for each color of mana spent to cast it."
    if (!spell && (m = /^~ enters with an? (\+1\/\+1|[a-z]+) counter on it for each color of mana spent to cast it\.$/.exec(line))) { (script.entersWith ||= {})[m[1]] = 'colorsSpent'; did = true; continue; }
    if (!spell && (m = /^~ enters with X (\+1\/\+1|[a-z]+) counters on it\.$/.exec(line))) { (script.entersWith ||= {})[m[1]] = 'X'; did = true; continue; }
    if (!spell && (m = /^~ enters with X (\+1\/\+1|[a-z]+) counters on it, where X is (.+)\.$/.exec(line)) && countPhrase(m[2])) { (script.entersWith ||= {})[m[1]] = { forEach: countPhrase(m[2]), times: 1 }; did = true; continue; } // Prime Speaker Zegana
    if (!spell && (m = /^Creatures can't attack you(?: or planeswalkers you control)? unless their controller pays \{(\d+)\} for each (?:creature they control that's attacking you|of those creatures)\.$/.exec(line))) { (script.static ||= []).push({ attackTax: Number(m[1]) }); did = true; continue; }
    if (!spell && /^You have no maximum hand size\.$/.test(line)) { (script.static ||= []).push({ noMaxHandSize: true }); did = true; continue; }
    if (spell && /^Overload (\{[^}]+\})+$/.test(line)) { overload = true; continue; }
    if (/^(Flashback|Spectacle|Web-slinging|Morph|Disguise|Freerunning|Foretell)(?: |—)(\{[^}]+\})+(?:, [Pp]ay \d+ life)?\.?$/.test(line)) continue; // alternative costs: keywords.js
    if (/^Escape—(\{[^}]+\})+, [Ee]xile (\w+) other cards? from your graveyard\.$/.test(line)) continue; // keywords.js escape
    if (!spell && /^(?:~|This (?:creature|permanent|artifact|enchantment)) escapes with (an?|one|two|three|four|five|\d+) (\+1\/\+1|[a-z]+) counters? on it\.$/.test(line)) continue; // zones.js
    // Theros gods: "As long as your devotion to red is less than five, ~ isn't a creature." (layers.js)
    if (!spell && (m = /^As long as your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))? is less than (\w+), (?:~|[A-Z][a-z]+) isn't a creature\.$/.exec(line))) {
      (script.static ||= []).push({ devotionCreature: { colors: [m[1], m[2]].filter(Boolean).map((c) => COLOR[c]), n: num(m[3]) }, filter: 'self' }); did = true; continue;
    }
    if (!spell && /^Evoke (\{[^}]+\})+$/.test(line)) { (script.triggers ||= []).push({ on: 'etb', if: 'evoked', text: 'Evoked: sacrifice it.', do: [{ sacrifice: 'self' }] }); continue; }
    if (!spell && /^Equip (\{[^}]+\})+$/.test(line) && /\bEquipment\b/.test(type)) continue; // keywords.js
    if (!spell && /^Crew \d+$/.test(line) && /\bVehicle\b/.test(type)) { did = true; continue; } // keywords.js
    // Oblivion Ring's older wording: the exile on entering lasts until it leaves.
    if (!spell && /^When ~ leaves the battlefield, return the exiled (card|permanent) to the battlefield under its owner's control\.$/.test(line)) {
      const ex = script.triggers?.find((t) => t.on === 'etb' && t.do.some((e) => e.exile === true));
      if (!ex) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; }
      ex.do = ex.do.map((e) => (e.exile === true ? { ...e, exile: 'untilSourceLeaves' } : e));
      continue;
    }
    // Tidehollow Sculler: "… Exile that card." then "When ~ leaves the battlefield, return the exiled card to its owner's hand."
    if (!spell && /^When ~ leaves the battlefield, return the exiled card to its owner's hand\.$/.test(line)) {
      const ex = script.triggers?.find((t) => t.on === 'etb' && t.do.some((e) => e.handPick?.then === 'exile'));
      if (ex) { ex.do = ex.do.map((e) => (e.handPick?.then === 'exile' ? { ...e, handPick: { ...e.handPick, then: 'exileUntil' } } : e)); continue; }
    }
    // Hideaway N: as it enters, look at the top N, exile one face down, the rest on the bottom; its ability
    // later lets you play that card free if a condition holds.
    if (!spell && (m = /^Hideaway (\d+)$/.exec(stripReminder(raw).replace(/~/g, '')))) {
      (script.triggers ||= []).push({ on: 'etb', do: [{ dig: { n: Number(m[1]), to: 'hideaway', rest: 'bottom' } }], text: `Hideaway ${m[1]}: look at the top ${m[1]} cards of your library, exile one face down, then put the rest on the bottom in a random order.` });
      did = true; continue;
    }
    if (!spell && (m = /^((?:\{[^}]+\}, )*\{T\}): You may play the exiled card without paying its mana cost if (.+)\.$/.exec(line))) {
      const HIDE_IF = {
        'creatures you control have total power 10 or greater': { totalPower: 10 },
        'an opponent was dealt 7 or more damage this turn': { opponentDealt: 7 },
        'you attacked with three or more creatures this turn': { attackedWith: 3 },
      };
      const cond = HIDE_IF[m[2]];
      if (cond) { (script.activated ||= []).push({ cost: m[1], do: [{ playHidden: { if: cond } }], text: raw }); did = true; continue; }
    }
    // The top of your library: look at it any time, play lands from it, cast creature spells from it
    if (!spell && /^You may look at the top card of your library any time\.$/.test(line)) { (script.static ||= []).push({ seeTop: true }); did = true; continue; }
    if (!spell && /^You may play lands from the top of your library\.$/.test(line)) { (script.static ||= []).push({ playLandsFrom: 'libraryTop' }); did = true; continue; }
    // "You may pay {0} rather than pay the mana cost for Zombie creature spells you cast." (Rooftop Storm; mana.js altCostsFor)
    { const pz = !spell && /^You may pay \{0\} rather than pay the mana cost for (.+?) spells you cast\.$/.exec(line); const spec = pz && yardCastSpec(pz[1]);
      if (spec) { (script.static ||= []).push({ payZeroFor: spec }); did = true; continue; } }
    // "Once during each of your turns, you may cast a Zombie creature spell from your graveyard." (mana.js altCostsFor)
    { const yo = !spell && /^Once during each of your turns, you may cast an? (.+?)(?: spells?)? from your graveyard\.( If a spell cast this way would be put into your graveyard, exile it instead\.)?$/.exec(line); const spec = yo && yardCastSpec(yo[1]);
      if (spec) { (script.static ||= []).push({ castFromYardOnce: { ...spec, ...(yo[2] && { exileAfter: true }) } }); did = true; continue; } }
    if (!spell && /^You may play lands from your graveyard\.$/.test(line)) { (script.static ||= []).push({ playLandsFrom: 'graveyard' }); did = true; continue; }
    if (!spell && (m = /^You may play (Forest|Plains|Island|Swamp|Mountain)s? from your graveyard\.$/.exec(line))) { (script.static ||= []).push({ playLandsFrom: 'graveyard', landType: m[1] }); did = true; continue; } // Titania, Nature's Force
    if (!spell && /^Play with the top card of your library revealed\.$/.test(line)) { (script.static ||= []).push({ revealTop: true }); did = true; continue; }
    if (!spell && /^Coven — As long as you control three or more creatures with different powers, you may cast creature spells from the top of your library\.$/.test(line)) { (script.static ||= []).push({ castFromTop: { creature: true }, if: 'coven' }); did = true; continue; }
    if (!spell && (m = /^You may cast creature spells( of the chosen type| with power (\d+) or greater)? from the top of your library\.( If you cast a creature spell this way, it gains haste until end of turn\.)?$/.exec(line))) {
      (script.static ||= []).push({ castFromTop: { creature: true, ...(m[1] === ' of the chosen type' && { chosenType: true }), ...(m[2] && { minPower: Number(m[2]) }) } });
      if (m[3]) { manual = true; (script.manual ||= []).push(m[3].trim()); } else did = true;
      continue;
    }
    // A planeswalker's loyalty ability: "+1: …", "−3: …", "0: …" (sorcery speed, one each turn)
    // "−X: …": X is chosen as it's activated (that many loyalty counters come off; X in the effect)
    if (!spell && /\bPlaneswalker\b/.test(type) && (m = /^([+−-]?)(\d+|X): (.+)$/.exec(line))) {
      const isX = m[2] === 'X';
      const wasX = xFromCost;
      xFromCost = isX;
      let part;
      try { part = (!isX || (m[1] && m[1] !== '+')) && partOf(m[3]); } finally { xFromCost = wasX; }
      if (part) { (script.activated ||= []).push({ cost: '', loyalty: isX ? 0 : (m[1] && m[1] !== '+' ? -1 : 1) * Number(m[2]), ...(isX && { loyaltyX: true }), speed: 'sorcery', ...part, text: raw.replace(/\.$/, '') }); did = true; } else { manual = true; (script.manual ||= []).push(stripReminder(raw)); }
      continue;
    }
    if (!spell && /\bPlaneswalker\b/.test(type) && /^~ can be your commander\.$/.test(line)) continue;
    if (!spell && (m = grantedLine(line, name))) { (script.static ||= []).push(...m); did = true; continue; }
    if (!spell && (m = staticLine(line))) { (script.static ||= []).push(...m); did = true; continue; }
    if (!spell && (m = activatedLine(line, name))) { (script.activated ||= []).push(m); did = true; continue; }
    // an instant's or sorcery's ability from the hand: "{U/R}{U/R}, Discard this card: Create a Treasure token." (Creative Outburst)
    if (spell && /^(?:\{[^}]+\})+, Discard (?:this card|~): /.test(line) && (m = abilityActivated(line, name))?.from === 'hand') { (script.activated ||= []).push(m); did = true; continue; }
    if (!spell && !TRIGGER.test(line) && (m = abilityStatic(line))) { if (m.script) Object.assign(script, m.script); else if (m.triggers) (script.triggers ||= []).push(...m.triggers); else (script.static ||= []).push(...m); did = true; continue; } // drafter-abilities.js
    if (!spell && !TRIGGER.test(line) && (m = blanketStatic(line))) { (script.static ||= []).push(...m); did = true; continue; } // drafter-blanket.js
    if (!spell && !TRIGGER.test(line) && (m = abilityActivated(line, name))) { (script.activated ||= []).push(m); did = true; continue; }
    // lane B (drafter-triggers.js): "When you cycle this card, …" (added to the cycling ability)
    if ((m = deckLine(line, spell, name))) { for (const [k, v] of Object.entries(m)) script[k] = Array.isArray(v) ? [...(script[k] || []), ...v] : v; did = true; continue; } // drafter-decks.js
    if (!script.cycled && /^When you cycle (?:this card|~), /.test(line) && (m = cycledLine(line, /^Cycling \{X\}/m.test(card.text || '')))) { script.cycled = m; did = true; continue; } // an instant's or sorcery's too (Decree of Savagery)
    if (!spell) line = normalizeTriggerLine(line);
    if (!spell && (m = TRIGGER.exec(line))) {
      const untapped = / enters untapped$/.test(m[1]);
      const ons = triggerOn(untapped ? m[1].replace(/ untapped$/, '') : m[1]);
      let rest = m[2], cond = untapped ? 'selfUntapped' : null;
      // "This ability triggers only once each turn." / "Do this only once each turn." (the second is
      // read the same way: once it has triggered this turn, it doesn't again)
      const once = / (?:This ability triggers|Do this) only once each turn\.$/.test(rest);
      if (once) rest = rest.replace(/ (?:This ability triggers|Do this) only once each turn\.$/, '');
      // an intervening "if": "At the beginning of your upkeep, if you control an artifact, create …"
      const iff = /^if ([^,]+), (.+)$/.exec(rest);
      if (iff && !untapped) { cond = conditionOf(iff[1]); rest = iff[2]; }
      const body = rest[0].toUpperCase() + rest.slice(1);
      const self = ons && ons.every((o) => !o.who) && !hitsCreature(ons, line) ? 'self' : 'eventObject';
      const part = ons && (!iff || cond) && (partOf(body, { it: self, on: ons.map((o) => o.on) }) || morePart(body, { it: self, on: ons.map((o) => o.on) }));
      if (!part || (cond && part.if)) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; }
      // a "you may" from the graveyard (Bloodghast, the Eidolons, Moss-Pit Skeleton) is asked as it resolves
      const fromGrave = part.do?.some((e) => e.selfFromGraveyard) || cond?.ability?.selfInGraveyard;
      if (fromGrave && part.may && !part.target && !part.do.some((e) => e.mark || e.ifMarked)) { delete part.may; part.do = [{ mayDo: body.replace(/^You may /i, '').replace(/\.$/, '').replace(/~/g, name), mark: 'may' }, ...part.do.map((e) => ({ ...e, ifMarked: 'may' }))]; }
      for (const o of ons) (script.triggers ||= []).push({ ...o, ...part, ...(fromGrave && { fromGraveyard: true }), ...(cond && { if: cond }), ...(once && { oncePerTurn: true }), text: body.replace(/~/g, name) + (once ? ' (Once each turn.)' : '') });
      did = true;
      continue;
    }
    // A spell's lines run in order as one part ("Target player mills two cards." then "Draw a card.")
    if (spell && !script.modes) { (spellLines ||= []).push(line); did = true; continue; }
    // A permanent's line the drafter doesn't understand stays manual; the rest still runs
    // (status partial). A spell is all or nothing.
    if (spell) return null;
    manual = true;
    (script.manual ||= []).push(stripReminder(raw));
  }
  if (spellLines) {
    // one line whose last sentence is the condition: "Create X 1/1 white Soldier creature tokens. If X is
    // 5 or more, destroy all other creatures." -> two lines
    if (spellLines.length === 1) { const sp = /^(.+?[."]) (If [^,.]+, [^.]+\.)$/.exec(spellLines[0].replace(/\s*\([^)]*\)$/, '')); if (sp && conditionOf(/^If ([^,]+),/.exec(sp[2])[1])) spellLines = [sp[1], sp[2]]; }
    // a last line that runs only if something holds: "Metalcraft — If you control three or more
    // artifacts, exile that creature." It is a part of its own, on the same target.
    let extra = null;
    const iff = spellLines.length > 1 && /^(?:[A-Z][a-z]+(?: [a-z]+)? — )?If ([^,]+), (.+?)\.?$/.exec(spellLines.at(-1));
    const cond = iff && conditionOf(iff[1]);
    if (cond && (cond.kicked || cond.additionalPaid || !/^instead |,? instead$/.test(iff[2]))) { // other "… instead" lines: partOf reads the whole text (drafter-decks.js)
      // "If this spell was kicked, instead …" / "… instead": the first part runs only when it wasn't
      let body = iff[2];
      const instead = /^instead |,? instead$/.test(body);
      body = body.replace(/^instead /, '').replace(/,? instead$/, '');
      const first = partOf(spellLines.slice(0, -1).map((l) => l.replace(/\.$/, '')).join('. '));
      const then = first && partOf(body[0].toUpperCase() + body.slice(1), first.target ? { it: 'target' } : {});
      if (!first || !then || then.target || (instead && first.if)) { if (!cond.kicked && !cond.additionalPaid) return null; } // a kicked line the whole-text readers below may still know ("deals 4 damage instead")
      else extra = [instead ? { ...first, if: cond.additionalPaid ? { not: cond } : { notKicked: true } } : first, { if: cond, ...(first.target && { target: first.target, ...(first.upTo && { upTo: first.upTo }), ...(first.count && { count: first.count }) }), do: then.do }];
    }
    const part = !extra && partOf(spellLines.map((l) => l.replace(/\.$/, '')).join('. '));
    if (!extra && !part) return null;
    script.spell = extra || [part];
    // Overload: the same text with "target" changed to "each" ("Destroy each artifact you don't control")
    if (overload) {
      const text = spellLines.map((l) => l.replace(/\.$/, '')).join('. ');
      const each = !extra && (partOf(overloaded(text, 'each')) || partOf(overloaded(text, 'all')));
      if (!each || each.target) return null;
      script.overload = [each];
    }
  } else if (overload) return null;
  if (!did) return null;
  if (manual) script.status = 'partial';
  return script;
}

// read by drafter-phrases.js, drafter-sentence.js and drafter-lines.js (the lets are set only here)
export { DRAFT_NAME, DRAFT_TYPE, xFromCost };
