// The oracle-text drafter (DESIGN.md "Card scripting"): reads a simple templated card's Scryfall text
// into a script, so "Draw two cards." or "deals 3 damage to any target" runs without a hand-written
// entry. Every line of the card must match a template below, or nothing is drafted and the card stays
// manual. Each template has a test (test/drafter.test.js); a drafted script carries `drafted: true`.
//
//   draftScript(card) -> script | null
import { preconGranted } from './drafter-precon.js';
import { bendCondition, bendCountPhrase, waterbendAbility } from './drafter-bend.js';
import { backupTrigger, maxSpeedAbility } from './drafter-keywords.js';
import { TYPE_WORDS } from './subtypes.js';
import { blanketStatic, blanketCount, blanketCondition, blanketSubject } from './drafter-blanket.js';
import { abilityStatic, abilityActivated, abilitySentence, draftClass, abilityCondition } from './drafter-abilities.js';
import { KEYWORDS } from './keywords.js';
import { parseManaAbilities, isFilterLine, spendOnly } from '../game/mana.js';
import { TOKENS } from './tokens.js';
import { normalizeTriggerLine, moreTriggerOn, moreCondition, moreSentence, morePart, cycledLine, moreRecipient } from './drafter-triggers.js';
import { deckSentence, deckPart, deckBody, deckTriggerOn, deckLine } from './drafter-decks.js';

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
  if (ab.length === 1 && (!ab[0].extra || spendOnly(ab[0].extra) || /^If you control a creature with power \d+ or greater, add (?:\{[WUBRGC]\})+ instead\.$|^If you control an? [A-Z][^.]+? and an? [A-Z][^.]+?, add (?:\{[WUBRGC]\})+ instead\.$|deals \d+ damage to you\.?$|^Activate only if you control \w+ or more lands\.?$|^Activate only if you control an? (?:artifact|creature|enchantment|[A-Z][a-z]+)\.?$|^Activate only if this land entered this turn or if you control a basic land\.?$|^This land doesn't untap during your next untap step\.$|^If that mana is spent to cast a non-Human creature spell, that creature enters with an additional \+1\/\+1 counter on it\.$/i.test(ab[0].extra))) return true; // Animal Attendant: sandbox.js
  return /^\{T\}: Add (\{[WUBRGC]\})+( or \{[WUBRGC]\})*\.$/.test(l) || /^\{T\}: Add (\{[WUBRGC]\}, )*\{[WUBRGC]\},? or \{[WUBRGC]\}\.$/.test(l);
};

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, twenty: 20 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUM[String(w).toLowerCase()]);
const N = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|twenty|\\d+)';
const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const KIND = { creature: 'creature', creatures: 'creature', artifact: 'artifact', artifacts: 'artifact', enchantment: 'enchantment', enchantments: 'enchantment', land: 'land', lands: 'land', permanent: 'permanent', permanents: 'permanent', planeswalker: 'planeswalker', player: 'player', opponent: 'opponent', spell: 'spell' };

// "target creature an opponent controls" -> { filter: 'creature.notYou', upTo }; null if not understood.
export function targetPhrase(s) {
  // "target creature or Vehicle card …" (Imperial Recovery Unit): either type
  if (/\btarget creature or Vehicle card\b/i.test(s)) { const r = targetPhrase(s.replace(/creature or Vehicle card/i, 'creature card')); return r && /^card\.creature\b/.test(r.filter || '') ? { ...r, filter: r.filter.replace(/^card\.creature/, 'card.Creature/Vehicle') } : null; }
  // "target nonartifact, nonblack creature" (Shriekmaw): the comma between the non- words reads as a space
  if (/\bnon[a-z]+, non[a-z]+ /i.test(s)) return targetPhrase(s.replace(/\b(non[a-z]+), (?=non[a-z]+ )/gi, '$1 '));
  // "target creature you control other than ~": another target creature you control
  if (/^target .+ other than ~$/i.test(s.trim())) return targetPhrase(s.trim().replace(/^target /i, 'another target ').replace(/ other than ~$/, ''));
  // "up to two target …", "two target …", "X target …" / "up to X target …" (X: the sentinel, while drafting)
  // "up to one other target creature": up to one, another
  { const o = /^up to (one|two|three) other target (.+)$/i.exec(s.trim()); if (o) { const r = targetPhrase(`another target ${o[2]}`); return r && r.upTo == null ? { ...r, upTo: num(o[1]) } : null; } }
  if (/^any number of (?:other )?target /i.test(s.trim())) { const r = targetPhrase(s.trim().replace(/^any number of/i, 'up to five')); return r?.upTo === 5 ? { ...r, upTo: 20 } : null; }
  let m = /^(?:(up to (one|two|three|four|five|7777)) |(two|three|four|five|six|7777) )?(?:another )?target (.+)$/i.exec(s.trim());
  if (/^any target$/i.test(s.trim())) return { filter: 'any' };
  if (!m) return null;
  const cnt = (w) => (w === '7777' ? 'X' : num(w));
  const upTo = m[1] ? cnt(m[2]) : null;
  const count = m[3] ? cnt(m[3]) : null;
  if (count != null) { const r = targetPhrase(s.trim().replace(/^\S+ /, '')); return r && !r.upTo ? { ...r, filter: r.filter.replace(/(^|\|)(creature|artifact|enchantment|land|permanent|planeswalker|player)s\b/g, '$1$2'), count } : null; }
  m = [m[0], m[1], m[2], m[4]];
  const other = /\banother target\b/i.test(s);
  // "target Dwarf you control", "target Goblin or Orc you control", "target Elf": a creature type
  const sub = /^([A-Z][a-z]+(?:-[A-Z][a-z]+)?)(?: creature)?(?: or ([A-Z][a-z]+))?( you control| an opponent controls| you don't control)?$/.exec(m[3]);
  const NOT_CREATURE_TYPE = /^(Plains|Island|Swamp|Mountain|Forest|Desert|Gate|Locus|Lair|Cave|Sphere|Town|Equipment|Aura|Vehicle|Treasure|Clue|Food|Blood|Map|Powerstone|Incubator|Saga|Shrine|Curse|Room|Class|Case|Role|Spacecraft|Planet|Cartouche|Fortification|Contraption|Attraction|Lesson|Adventure|Trap|Arcane|Battle|Siege)$/;
  // "target Vehicle you control", "target Equipment": an artifact subtype (Peacewalker Colossus)
  if (sub && !sub[2] && /^(Plains|Island|Swamp|Mountain|Forest)$/.test(sub[1])) return { filter: ['land', sub[1], sub[3] ? (/ you control/.test(sub[3]) ? 'you' : 'notYou') : null, other ? 'other' : null].filter(Boolean).join('.'), upTo }; // "Enchant Forest" (Utopia Sprawl)
  if (sub && !sub[2] && /^(Vehicle|Equipment|Treasure|Clue|Food)$/.test(sub[1])) return { filter: ['artifact', sub[1], sub[3] ? (/ you control/.test(sub[3]) ? 'you' : 'notYou') : null, other ? 'other' : null].filter(Boolean).join('.'), upTo };
  if (sub && ![sub[1], sub[2]].some((w) => w && (KIND[w.toLowerCase()] || NOT_CREATURE_TYPE.test(w)))) {
    return { filter: ['creature', sub[2] ? `${sub[1]}/${sub[2]}` : sub[1], sub[3] ? (/ you control/.test(sub[3]) ? 'you' : 'notYou') : null, other ? 'other' : null].filter(Boolean).join('.'), upTo };
  }
  let rest = m[3].toLowerCase();
  const quals = [];
  // "with power 4 or greater", "with mana value 3 or less", "with no counters on it"
  let q;
  if ((q = /^(.+?) (with (?:flying|trample|deathtouch|lifelink|haste|vigilance|menace|reach|defender)) (an opponent controls|you control|you don't control)$/.exec(rest))) rest = `${q[1]} ${q[3]} ${q[2]}`; // "creature with flying an opponent controls" (Arbor Colossus)
  if ((q = /^(.+?) that entered (?:the battlefield )?this turn$/.exec(rest))) { rest = q[1]; quals.push('enteredThisTurn'); } // Ruins of Oran-Rief
  if ((q = /^(.+?) that was dealt damage this turn$/.exec(rest))) { rest = q[1]; quals.push('dealtDamageThisTurn'); } // Rooftop Assassin
  if ((q = /^(.+?) with mana value less than or equal to the number of ([A-Z][a-z]+?)s you control$/.exec(m[3])) && TYPE_WORDS.has(q[2])) { rest = q[1].toLowerCase(); quals.push(`mvLeYour${q[2]}`); } // Dominating Vampire
  if ((q = /^(.+?) with (power|toughness|mana value) (\d+) or (greater|less)$/.exec(rest))) { rest = q[1]; quals.push(`${{ power: 'power', toughness: 'tough', 'mana value': 'mv' }[q[2]]}${q[4] === 'less' ? 'Le' : ''}${q[3]}`); }
  else if ((q = /^(.+?) with mana value (\d+)$/.exec(rest))) { rest = q[1]; quals.push(`mvEq${q[2]}`); } // Spell Snare
  else if ((q = /^(.+?) with no counters on it$/.exec(rest))) { rest = q[1]; quals.push('noCounters'); }
  else if ((q = /^(.+?) with (flying|trample|deathtouch|lifelink|haste|vigilance|menace|reach|defender|first strike|double strike)$/.exec(rest))) { rest = q[1]; quals.push(q[2]); } // "target creature with flying"
  else if ((q = /^(.+?) without (flying|trample|deathtouch|lifelink|haste|vigilance|menace|reach|defender|first strike|double strike)$/.exec(rest))) { rest = q[1]; quals.push(`non${q[2]}`); } // "target creature without flying" (Cephalid Retainer)
  rest = rest.replace(/^(non[a-z]+) ([a-z]+) or \1 ([a-z]+)$/, '$1 $2 or $3'); // "noncreature artifact or noncreature enchantment"
  { const C2 = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }; const cc = /^(white|blue|black|red|green) or (white|blue|black|red|green) (.+)$/.exec(rest); if (cc) { rest = cc[3]; quals.push(`colors${C2[cc[1]]}${C2[cc[2]]}`); } } // "a red or green creature" (Horned Kavu)
  // who controls it
  if ((m = /^(.+?) defending player controls$/.exec(rest))) { rest = m[1]; quals.push('defending'); } // Master of Diversion
  else if ((m = /^(.+?) (?:an opponent controls|you don't control|your opponents control)$/.exec(rest))) { rest = m[1]; quals.push('notYou'); }
  else if ((m = /^(.+?) you control$/.exec(rest))) { rest = m[1]; quals.push('you'); }
  else if ((m = /^(.+?) you own$/.exec(rest))) { rest = m[1]; quals.push('youOwn'); } // "target permanent you own" (Staff of Compleation)
  if (/^cards? from a graveyard$/.test(rest)) return { filter: 'card', upTo };
  if ((m = /^(creature|artifact|enchantment|land|instant or sorcery) cards? from a graveyard$/.exec(rest))) return { filter: `card.${m[1] === 'instant or sorcery' ? 'instantOrSorcery' : m[1]}`, upTo };
  if ((m = /^(creature|artifact|enchantment|land|permanent|instant or sorcery)? ?cards? (?:with (power|mana value) (\d+) or (greater|less) )?(?:from|in) your graveyard$/.exec(rest))) {
    const kindQ = m[1] === 'instant or sorcery' ? 'instantOrSorcery' : m[1] === 'permanent' ? 'permanentCard' : m[1] || null;
    const st = m[2] && `${m[2] === 'power' ? 'power' : 'mv'}${m[4] === 'less' ? 'Le' : ''}${m[3]}`;
    return { filter: ['card', kindQ, 'yourGraveyard', st, ...quals, other ? 'other' : null].filter(Boolean).join('.'), upTo };
  }
  // "target artifact, creature, or enchantment card from your graveyard", "target artifact or enchantment card in your graveyard"
  if ((m = /^((?:(?:artifact|creature|enchantment|land|instant|sorcery|planeswalker|battle),? )+or (?:artifact|creature|enchantment|land|instant|sorcery|planeswalker|battle)) cards? (?:from|in) your graveyard$/.exec(rest)) && !/^instant or sorcery$/.test(m[1])) {
    const kinds = m[1].replace(/,? or /, ' ').replace(/,/g, '').split(' ').filter(Boolean);
    return { filter: ['card', 'yourGraveyard', `any${kinds.map((w) => w[0].toUpperCase() + w.slice(1)).join('-')}`, ...quals, other ? 'other' : null].filter(Boolean).join('.'), upTo };
  }
  // "target creature or planeswalker spell", "target artifact or enchantment spell"
  if ((m = /^(creature|artifact|enchantment|planeswalker|instant|sorcery) or (creature|artifact|enchantment|planeswalker|instant|sorcery) spell$/.exec(rest)) && !other) {
    const cap = (w) => w[0].toUpperCase() + w.slice(1);
    return { filter: `spell.any${cap(m[1])}-${cap(m[2])}`, upTo };
  }
  if (/\battacking or blocking\b/.test(rest)) { rest = rest.replace(/\battacking or blocking /, ''); quals.push('attackingOrBlocking'); } // "target attacking or blocking creature"
  const words = rest.split(' ');
  // "artifact or enchantment", "creature or planeswalker"
  let kind;
  if (words.length > 1 && /^tokens?$/.test(words[words.length - 1])) { words.pop(); quals.push('token'); } // "target artifact token"
  // "target artifact, creature, or planeswalker" (Bedevil), "… artifact, creature, enchantment, or land"
  // (Mirage Mirror): any of three or more kinds
  const list = /^((?:[a-z]+, )+[a-z]+),? or ([a-z]+)$/.exec(rest);
  const kinds = list && [...list[1].split(', '), list[2]];
  if (kinds && kinds.every((w) => KIND[w] && KIND[w] !== 'spell')) return { filter: [kinds.map((w) => KIND[w]).join('|'), ...quals, ...(other ? ['other'] : [])].join('.'), upTo };
  const last = words.pop();
  if (words.length >= 2 && (words[words.length - 1] === 'or' || words[words.length - 1] === 'and/or') && KIND[words[words.length - 2]] && (KIND[last] || last === 'vehicle')) {
    kind = `${KIND[words[words.length - 2]]}|${KIND[last] || 'Vehicle'}`; words.splice(-2); // "target creature or Vehicle"
  } else if (KIND[last]) kind = KIND[last];
  else return null;
  for (const w of words) {
    if (w === 'tapped' || w === 'untapped' || w === 'attacking') quals.push(w);
    else if (w === 'snow') quals.push('Snow'); // "target snow land"
    else if (w === 'monocolored' || w === 'multicolored' || w === 'colorless') quals.push(w);
    else if (w === 'legendary') quals.push('Legendary'); // "target legendary creature" (Tyrite Sanctum) // "target monocolored permanent" (Vanishing Verse)
    else if (w === 'equipped' || w === 'enchanted') quals.push(w === 'equipped' ? 'isEquipped' : 'isEnchanted'); // "target attacking equipped creature"
    else if (COLOR[w]) quals.push(w);
    else if (/^non(black|white|blue|red|green|land|creature|artifact|legendary)$/.test(w)) quals.push(w);
    else if (/^non-[a-z]+,?$/.test(w) && !KIND[w.slice(4).replace(',', '')]) quals.push(`non${w[4].toUpperCase()}${w.slice(5).replace(',', '')}`); // "non-Angel, non-Demon creature" (Power Word Kill)
    else if (w === 'creature' && kind === 'spell') quals.push('creature');
    else if (w === 'noncreature' && kind === 'spell') quals.push('noncreature');
    else if (/^(instant|sorcery|artifact|enchantment|planeswalker)$/.test(w) && kind === 'spell') quals.push(w[0].toUpperCase() + w.slice(1)); // "target instant spell" (Bant Charm)
    else if (['artifact', 'enchantment', 'creature', 'land'].includes(KIND[w]) && kind !== 'spell' && KIND[w] !== kind) quals.push(KIND[w]); // "target artifact creature" (Argivian Blacksmith)
    else return null;
  }
  if (kind === 'spell' && quals.some((q) => q === 'you' || q === 'notYou')) return null;
  if (other) quals.push('other');
  return { filter: [kind, ...quals].join('.'), upTo };
}

const TYPES = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', planeswalkers: 'Planeswalker', 'nonland permanents': null };
const SEARCH = /^search your library for (a basic land card|a snow land card|a basic (Plains|Island|Swamp|Mountain|Forest) card|an? (Plains|Island|Swamp|Mountain|Forest) card|a land card), (?:reveal it, )?put (?:it|that card) (onto the battlefield( tapped)?|into your hand), then shuffle$/i;

// "a 1/1 white Soldier creature token with flying", "two tapped Treasure tokens", "a colorless
// Equipment artifact token named Axe with "Equipped creature gets +1/+0" and equip {2}" -> a
// createToken spec, or null. Quoted abilities are drafted like a card's text and must all be understood.
const TOKEN_KEYWORDS = ['changeling', 'flying', 'haste', 'vigilance', 'lifelink', 'deathtouch', 'trample', 'reach', 'menace', 'first strike', 'double strike', 'indestructible', 'hexproof', 'defender', 'decayed'];
export function parseCreate(s) {
  // "… tokens that are tapped and attacking" (Hero of Bladehold)
  const ta = /,? (?:that are|that's|which are) tapped and attacking$/.exec(s.trim());
  if (ta) { const r = parseCreate(s.trim().slice(0, ta.index)); return r ? { ...r, tapped: true, attacking: true } : null; }
  const at = /,? (?:that are|that's|which are) attacking$/.exec(s.trim()); // Parhelion II
  if (at) { const r = parseCreate(s.trim().slice(0, at.index)); return r ? { ...r, attacking: true, notTapped: true } : null; }
  const quotes = [];
  const body = s.replace(/"([^"]*)"/g, (_, q) => `Q${quotes.push(q) - 1}`).trim();
  const m = new RegExp(`^${N} (tapped )?(?:(\\d+)/(\\d+) )?((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | )?)*?)((?:[A-Z][a-z]+ )*)(legendary )?(artifact )?(creature )?tokens?(?: named ([A-Z][A-Za-z' ~]+?))?(?: with (.+))?$`).exec(body);
  if (!m) return null;
  const [, count, tapped, power, tough, colorWords, subWords, legendary, artifact, creature, named, withText] = m;
  const n = num(count);
  const sub = subWords.trim();
  const colors = colorWords.split(/,? and |, | /).map((w) => COLOR[w.trim()]).filter(Boolean);
  if (!n || !sub) return null;
  // predefined: "a Treasure token", "two Food tokens"
  if (!power && !creature && !named && !withText && TOKENS[sub]) return { kind: sub, ...(n > 1 && { n }), ...(tapped && { tapped: true }) };
  if (!!power !== !!creature) return null;
  if (!creature && !(artifact && named && withText)) return null; // Map, Blood, Junk…: not defined here
  const name = named?.replace(/~/g, DRAFT_NAME) || sub;
  const types = `Token ${legendary ? 'Legendary ' : ''}${artifact ? 'Artifact ' : ''}${creature ? 'Creature' : ''}${!creature && !artifact ? 'Enchantment' : ''} — ${sub}`.replace('Artifact  —', 'Artifact —');
  const keywords = [], lines = [];
  for (const part of (withText || '').split(/,? and |, /).map((x) => x.trim()).filter(Boolean)) {
    let q;
    if (TOKEN_KEYWORDS.includes(part.toLowerCase())) { keywords.push(part.toLowerCase()); lines.push(part[0].toUpperCase() + part.slice(1)); }
    else if ((q = /^firebending (\d+)$/i.exec(part))) { keywords.push('firebending'); lines.push(`Firebending ${q[1]}`); }
    else if ((q = /^equip ((?:\{[^}]+\})+)$/i.exec(part))) { keywords.push('Equip'); lines.push(`Equip ${q[1]}`); }
    else if ((q = /^Q(\d+)$/.exec(part))) lines.push(...quotes[q[1]].replace(/~/g, name).split('\n').map((l) => (/[.)]$/.test(l) || TOKEN_KEYWORDS.includes(l.toLowerCase()) ? l : `${l}.`)));
    else return null;
  }
  const spec = { ...(n > 1 && { n }), name, pt: power ? [Number(power), Number(tough)] : null, colors, types, keywords, text: lines.join('\n'), ...(tapped && { tapped: true }) };
  // abilities beyond keywords: draft them as the token's own script
  const own = lines.filter((l) => !TOKEN_KEYWORDS.includes(l.toLowerCase()) && !/^Firebending \d+$/.test(l));
  if (own.length) {
    // a token named for its creature type ("Illusion") would read "each other Illusion you control" as itself: draft it under another name
    const typed = new RegExp(`\\b${name}\\b`).test(types.split('—')[1] || '') && own.some((l) => new RegExp(`\\b(?:other|another|each) ${name}\\b`).test(l));
    const script = draftScript({ name: typed ? `${name} token` : name, type: types.replace(/^Token /, ''), text: own.join('\n'), layout: 'normal' });
    if (!script || script.status !== 'full') return null;
    const { status, drafted, ...rest } = script;
    if (Object.keys(rest).length) spec.script = rest;
  }
  return spec;
}

// "creatures with mana value 3 or less", "artifacts and enchantments", "non-Dragon creatures",
// "tapped creatures", "nonland permanents", "creatures your opponents control" -> a filter, or null.
// A filter whose capitalized words are all real type words (subtypes.js), or the drafted card's own (a custom
// card's new creature type): else null, as a misread phrase ("the greatest mana value among …") is no filter.
let DRAFT_TYPE = '';
function realTypes(f) {
  if (typeof f !== 'string') return f;
  const own = new Set(DRAFT_TYPE.split(/[\s—\/]+/));
  return f.split(/[.|\/]/).every((w) => !/^[A-Z]/.test(w) || TYPE_WORDS.has(w) || own.has(w)) ? f : null;
}
export function massFilter(phrase) { return realTypes(massFilter0(phrase)); }
function massFilter0(phrase) {
  let rest = phrase.trim().toLowerCase().replace(/^other /, '');
  const quals = [];
  if (/^other /i.test(phrase)) quals.push('other');
  let m;
  if ((m = /^(.+?) with (power|toughness|mana value) (\d+) or (greater|less)$/.exec(rest))) { rest = m[1]; quals.push(`${{ power: 'power', toughness: 'tough', 'mana value': 'mv' }[m[2]]}${m[4] === 'less' ? 'Le' : ''}${m[3]}`); }
  // "all creatures with flying" (Whiptongue Hydra), "each creature without flying" (Hurricane's kin)
  if ((m = /^(.+?) (with|without) (flying|reach|trample|haste|deathtouch|lifelink|vigilance|menace|defender|indestructible|hexproof)$/.exec(rest))) { rest = m[1]; quals.push(m[2] === 'with' ? m[3] : `non${m[3]}`); }
  if ((m = /^(.+?) that (?:aren't|are not) of the chosen type$/.exec(rest))) { rest = m[1]; quals.push('notChosenType'); }
  if ((m = /^(.+?) of the chosen type$/.exec(rest))) { rest = m[1]; quals.push('chosenType'); }
  if ((m = /^(.+?) (?:your opponents control|you don't control)$/.exec(rest))) { rest = m[1]; quals.push('notYou'); }
  else if ((m = /^(.+?) you control$/.exec(rest))) { rest = m[1]; quals.push('you'); }
  const KINDS = { creatures: 'creature', artifacts: 'artifact', enchantments: 'enchantment', lands: 'land', planeswalkers: 'planeswalker', permanents: 'permanent', battles: 'battle' };
  // "creature tokens", "artifact tokens": tokens of that kind
  if ((m = /^(.*?)(creature|artifact|enchantment) tokens$/.exec(rest))) { rest = `${m[1]}token ${m[2]}s`; }
  if ((m = /^(artifacts|creatures|enchantments) and (artifacts|creatures|enchantments)$/.exec(rest))) return [`${KINDS[m[1]]}|${KINDS[m[2]]}`, ...quals].join('.');
  const words = rest.split(' ');
  const kind = KINDS[words.pop()];
  if (!kind) return null;
  for (const w of words) {
    if (w === 'tapped' || w === 'untapped' || w === 'token' || w === 'nontoken' || w === 'attacking') quals.push(w);
    else if (w === 'equipped' || w === 'enchanted') quals.push(w === 'equipped' ? 'isEquipped' : 'isEnchanted'); // "each equipped attacking creature" (Dáin Ironfoot)
    else if (['monocolored', 'multicolored', 'blocking', 'colorless', 'historic', 'goaded', 'commander', 'renowned', 'monstrous'].includes(w)) quals.push(w);
    else if (COLOR[w]) quals.push(w);
    else if ((m = /^non-?([a-z]+)$/.exec(w))) quals.push(`non${m[1][0].toUpperCase()}${m[1].slice(1)}`.replace(/^non(Land|Creature|Artifact|Enchantment|Black|White|Blue|Red|Green|Token)$/, (x, y) => `non${y.toLowerCase()}`));
    else if (/^[a-z]+$/.test(w) && !KIND[w]) quals.push(w[0].toUpperCase() + w.slice(1));
    else return null;
  }
  return [kind, ...quals].join('.');
}

// Who an effect acts on: "~", "it" / "that creature" (what the trigger is about, or the target named
// before), "equipped creature", "creatures you control", "other Elves you control", or a target.
// -> { to } | { target } | null
const KW_RE = '(flying|haste|trample|lifelink|deathtouch|vigilance|first strike|double strike|indestructible|hexproof|shroud|menace|reach|fear|intimidate|shadow|horsemanship|wither|infect|skulk)';
const ANIMATE = /^([Uu]ntil end of turn, )?(~|[Tt]his (?:land|artifact|Equipment|Vehicle)|[Tt]arget [a-z ]+? you control|[Ee]ach [a-z ]+? you control) becomes? an? (\d+)\/(\d+) ((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | ))*)((?:[A-Z][A-Za-z-]+ )*)(artifact )?creatures?(?: with ([a-z ,]+?))?( until end of turn)?(?:,? that's still an? land)?$/;
const COLOR_LETTER = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: false };
const ANIM_KW = new Set(['flying', 'haste', 'trample', 'lifelink', 'deathtouch', 'vigilance', 'first strike', 'double strike', 'indestructible', 'hexproof', 'menace', 'reach', 'defender']);
// in a "Whenever ~ blocks or becomes blocked by a creature" trigger of its own, "that creature" is the other one
const inBlock = (ctx) => !!ctx.on?.length && ctx.it !== 'target' && ctx.it !== 'eventObject' && ctx.on.every((o) => o === 'blocks' || o === 'blockedBy');
export function recipient(phrase, ctx = {}) {
  const p = phrase.trim();
  if (p === '~') return { to: 'self' };
  if (ctx.they && /^(?:they|those creatures|those permanents)$/i.test(p)) return { to: ctx.they };
  if (/^that creature$/i.test(p) && inBlock(ctx)) return { to: 'eventOpponentCreature' }; // Wall of Frost: the creature it blocked, not itself
  if (/^(it|that creature|they)$/i.test(p)) return ctx.it === 'target' ? { to: 'target' } : { to: ctx.it || 'self' };
  if (/^(equipped|enchanted) creature$/i.test(p)) return { to: 'attached' };
  let m = /^(each|all)? ?(other )?(attacking )?(.+?) you control$/i.exec(p);
  if (m && !/\btarget\b/.test(p) && (m[1] || /s$/.test(m[4]))) {
    const words = m[4].split(' ').map((w) => (KIND[w.toLowerCase()] || /^(non|token)/i.test(w) || COLOR[w.toLowerCase()] ? w.toLowerCase() : w));
    const head = [...words.slice(0, -1), words.at(-1) === 'creatures' ? 'creature' : SINGULAR(words.at(-1))].join(' ');
    const f = head === 'permanent' ? 'permanent.you' : filterOf(`${head} you control`); // "Permanents you control gain hexproof" (Heroic Intervention)
    if (f) return { to: `all:${f}${m[2] ? '.other' : ''}${m[3] ? '.attacking' : ''}` };
  }
  // "All Zombies", "each other Elf": creatures of a type, everyone's (Lord of the Accursed)
  if ((m = /^([Ee]ach|[Aa]ll) (other )?([A-Z][a-z]+)$/.exec(p)) && !KIND[m[3].toLowerCase()] && !KIND[SINGULAR(m[3]).toLowerCase()]) return { to: `all:creature.${SINGULAR(m[3])}${m[2] ? '.other' : ''}` };
  if ((m = /^(each|all) (other )?(attacking )?creatures?$/i.exec(p))) return { to: `all:creature${m[2] ? '.other' : ''}${m[3] ? '.attacking' : ''}` };
  // "Creatures without flying can't block this turn" (Falter), "Creatures with power 2 or less …": everyone's, a mass filter
  if (/^creatures (?:with|without) /i.test(p)) { const f = massFilter(p); if (f && /^creature/.test(f)) return { to: `all:${f}` }; }
  // "each nonblack creature", "each creature your opponents control", "each other non-Vampire creature"
  if ((m = /^(each|all) (other )?(.+)$/i.exec(p)) && !/\b(target|you control)\b/.test(m[3])) {
    const f = massFilter(/s$/.test(m[3]) ? m[3] : `${m[3]}s`) || massFilter(m[3]);
    if (f && /^(creature|artifact|enchantment|land|permanent|planeswalker)\b/.test(f)) return { to: `all:${f}${m[2] ? '.other' : ''}` };
  }
  // "creatures your opponents control get -2/-2" (Massacre Wurm): a plural with no "each"/"all"
  if (/^(?:\w+ )*creatures (?:your opponents control|you don't control)$/i.test(p)) {
    const f = massFilter(p);
    if (f && /^creature\b/.test(f)) return { to: `all:${f}` };
  }
  const tp = targetPhrase(p);
  if (tp) return { target: tp };
  const more = moreRecipient(p, ctx);
  if (more) return more;
  // "Blocking creatures", "White creatures", "All Slivers" (drafter-blanket.js)
  const all = !(ctx.it === 'target' && /^(?:all |each )?other /i.test(p)) && blanketSubject(p); // "Other creatures can't attack" after a target: other than that one
  return all ? { to: `all:${all}` } : null;
}
// A recipient into a sentence result: { to } goes on each effect, a target on the sentence.
const aimed = (r, effects) => (r.target ? { target: r.target, effects } : { effects: effects.map((e) => ({ ...e, to: r.to })) });

// What "for each …" / "equal to the number of …" counts -> a count spec (targets-filter.js countOf):
// a filter, 'hand' or 'opponents'; null if not understood.
export function countPhrase(phrase) {
  let p = phrase.trim().replace(/^the number of /, '').replace(/ of that type$/, ' of the chosen type');
  if (/^cards? in your hand$/.test(p)) return 'hand';
  if (/^(?:its|~'s|this creature's) power$/.test(p)) return 'selfPower';
  if (/^creatures? (?:you control )?with defender(?: you control)?$/.test(p)) return 'creature.you.defender'; // Wingmantle Chaplain
  if (/^the total toughness of other creatures you control$/.test(p)) return 'otherToughnessTotal'; // Towering Titan
  if (/^Auras? you control that(?:'s| are) attached to (?:a )?creatures?$/.test(p)) return 'enchantment.you.Aura.onCreature'; // Sage's Reverie // "draw cards equal to its power" (Champion of Wits)
  { const b = blanketCount(p) || bendCountPhrase(p); if (b) return b; } // Domain, Fathomless descent (drafter-blanket.js)
  if (/^the amount of \{S\} spent to cast (?:this spell|~|it)$/.test(p)) return 'snowSpent'; // Graven Lore
  if (/^the greatest number of creatures you control that have a creature type in common$/.test(p)) return 'mostSharedType'; // Skemfar Shadowsage
  if (/^other creature on the battlefield that shares (?:at least one|a) creature type with it$/.test(p)) return 'sharesTypeWithIt'; // Coat of Arms
  { const bl = /^(basic|snow|nonbasic) lands? you control$/.exec(p); if (bl) return `land.you.${{ basic: 'basic', snow: 'Snow', nonbasic: 'nonBasic' }[bl[1]]}`; } // Phylath
  { const ao = /^other ([A-Z][a-z]+?)s? and\/or ([A-Z][a-z]+?)s? you control$/.exec(p); if (ao) return `permanent.you.other.${ao[1]}/${ao[2]}`; } // Honored Dreyleader: "other Squirrel and/or Food you control"
  if (/^(?:nontoken )?creatures? (?:cards? )?(?:that (?:was|were) )?put into your graveyard from the battlefield this turn$/.test(p)) return 'yourFallenThisTurn'; // Caller of the Claw
  { const dp = /^(lands?|creatures?|artifacts?|enchantments?|permanents?) defending player controls$/.exec(p); if (dp) return `${dp[1].replace(/s$/, '')}.defending`; } // Terra Ravager
  { const dv = /^your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))?$/.exec(p); if (dv) return `devotion:${COLOR_LETTER[dv[1]]}${dv[2] ? COLOR_LETTER[dv[2]] : ''}`; } // Evangel of Heliod
  if (/^spells? you've cast this turn$/.test(p)) return 'spellsYouCastThisTurn'; // Murmuration
  if (/^creatures? that attacked this turn$/.test(p)) return 'attackedThisTurn'; // Rowdy Research
  if (/^your life total$/.test(p)) return 'life'; // Storm Herd
  if (/^instant (?:and|or) sorcery cards? in your graveyard$/.test(p)) return 'card.yourGraveyard.instantOrSorcery'; // Bedlam Reveler
  if (/^(?:permanent|creature|artifact|enchantment|land)s? destroyed this way$/.test(p)) return 'destroyedThisWay'; // Bane of Progress, Fracturing Gust
  if (/^creatures in your party$/.test(p)) return 'party'; // up to one each of Cleric, Rogue, Warrior and Wizard
  { const sn = /^(other )?snow permanents? you control$/.exec(p); if (sn) return `permanent.you.Snow${sn[1] ? '.other' : ''}`; } // Spirit of the Aldergard
  if (/^the discarded card's mana value$/.test(p)) return 'discardedMv'; // Mercurial Chemister
  if (/^creatures? attacking you$/.test(p)) return 'creature.attackingYou'; // Arachnogenesis
  { const at = /^(other )?attacking (creatures?|[A-Z][a-z]+) you control$/.exec(p); if (at) return ['creature', 'you', 'attacking', /^creature/.test(at[2]) ? null : SINGULAR(at[2]), at[1] ? 'other' : null].filter(Boolean).join('.'); } // Dwynen: "each attacking Elf you control"
  { const ca = /^colou?rs? among (.+)$/.exec(p); if (ca) { const f = ca[1] === 'permanents you control' ? 'permanent.you' : massFilter(ca[1]); return f ? `colorsAmong:${f}` : null; } } // Faeburrow Elder, Shinestriker
  if (/^the greatest power among creature cards in your graveyard$/.test(p)) return 'greatestPowerGrave'; // Carrion Grub
  { const g = /^the greatest power among (creatures you control|other creatures you control|creatures your opponents control)$/.exec(p); if (g) return `greatestPower:${{ 'creatures you control': 'creature.you', 'other creatures you control': 'creature.you.other', 'creatures your opponents control': 'creature.notYou' }[g[1]]}`; }
  if (/^(?:creature|permanent|artifact|land) sacrificed this way$/.test(p)) return 'sacrificedCount'; // Syphon Flesh
  if (/^the amount of life you gained this turn$/.test(p)) return 'lifeGainedThisTurn'; // Fortifying Draught
  { const cm = /^(colorless|monocolored|multicolored) creatures? you control$/.exec(p); if (cm) return `creature.you.${cm[1]}`; } // Tomb of the Spirit Dragon
  if (/^instant and(?:\/or)? sorcery cards in your graveyard$/.test(p)) return 'card.yourGraveyard.instantOrSorcery';
  if (/^opponents? you have$/.test(p)) return 'opponents';
  if (/^cards you've drawn this turn$/.test(p)) return 'cardsDrawnThisTurn';
  if (/^instant and sorcery cards you own in exile and in your graveyard$/.test(p)) return 'ability:spellsExileGrave';
  if (/^card types among cards in your graveyard$/.test(p)) return 'ability:graveyardTypes'; // Deluge of Doom (abilities.js) // Crackling Drake (abilities.js)
  // "for each +1/+1 counter on ~" (Hangarback Walker; as it last existed when it has died)
  let sc = /^((?:[+-]\d\/[+-]\d)|[a-z]+) counters? on (?:~|this (?:artifact|creature|enchantment|land|permanent))$/.exec(p);
  if (sc) return `selfCounters:${sc[1]}`;
  if (/^colors? of mana spent to cast (?:this spell|it|~|this creature)$/.test(p)) return 'colorsSpent'; // Converge
  // "for each Equipment attached to it", "for each Aura and Equipment attached to it": on the creature it pumps (layers.js)
  if ((sc = /^(Equipment|Aura|Aura and Equipment) attached to it$/.exec(p))) return `attachedToIt:${sc[1].split(' and ').join('/')}`;
  let m = /^((?:[a-z]+ )*?)cards? in your graveyard$/.exec(p);
  if (m) {
    const quals = [];
    for (const w of m[1].trim().split(' ').filter(Boolean)) {
      if (COLOR[w]) quals.push(w);
      else if (/^(creature|artifact|enchantment|land|instant|sorcery|planeswalker)$/.test(w)) quals.push(w[0].toUpperCase() + w.slice(1));
      else return null;
    }
    return ['card', 'yourGraveyard', ...quals].join('.');
  }
  if ((m = /^([A-Z][a-z]+) cards? in your graveyard$/.exec(p))) return `card.yourGraveyard.${SINGULAR(m[1])}`;
  if ((m = /^((?:[a-z]+ )*?)cards? in (?:your opponents'|an opponent's) graveyards?$/.exec(p))) { const k = m[1].trim(); return /^(creature|artifact|enchantment|land|instant|sorcery)?$/.test(k) ? ['card', 'opponentsGraveyard', k && k[0].toUpperCase() + k.slice(1)].filter(Boolean).join('.') : null; } // Wight of Precinct Six
  const other = /^other /.test(p);
  p = p.replace(/^other /, '');
  // "Elves on the battlefield", "Aura on the battlefield": everyone's (Timberwatch Elf, Aura Gnarlid)
  if (/ on the battlefield$/.test(p)) { const q = p.replace(/ on the battlefield$/, ''); const f = filterOf(q) || filterOf(singularPhrase(q)); return f && !/\.(you|notYou)\b/.test(f) ? (other ? `${f}.other` : f) : null; }
  // "artifact and/or enchantment you control" (All That Glitters)
  if ((m = /^(artifact|creature|enchantment|land) and\/or (artifact|creature|enchantment|land) you control$/.exec(p))) return `${m[1]}|${m[2]}.you${other ? '.other' : ''}`;
  const f = filterOf(p) || filterOf(singularPhrase(p)) || massFilter(p) || massFilter(`${p}s`);
  return f ? (other ? `${f}.other` : f) : null;
}
// A drafted sentence whose one amount is 1, scaled by a count: { forEach, times } in place of the 1
// (pump: both numbers). null if it has no single amount to scale.
export function withXCost(on, fn) { const was = xFromCost; xFromCost = on; try { return fn(); } finally { xFromCost = was; } }
function xAmount(words, ctx) {
  if (/^that (?:spell|creature|card|permanent)'s mana value$/.test(words) && ctx.on?.length) return 'eventMv';
  if (/^(?:that creature|its|~)'?s? power$/.test(words) && ctx.on?.length && ctx.on.every((o) => ['dies', 'leaves'].includes(o))) return 'eventPower';
  return countPhrase(words);
}
function scaled(res, count, many = 1) {
  if (!res || (res.effects.length !== 1 && res.effects.length !== many)) return null;
  if (res.effects.length > 1) { // "You draw X cards and lose X life, where X is …": each amount scaled
    const each = res.effects.map((e) => scaled({ ...res, effects: [e] }, count));
    return each.every(Boolean) ? { ...res, effects: each.map((r) => r.effects[0]) } : null;
  }
  const e = { ...res.effects[0] };
  const by = (v) => ({ forEach: count, times: v });
  const k = Object.keys(e).find((x) => x !== 'to');
  const v = e[k];
  if (k === 'pump') e.pump = v.map(by);
  // "You gain 4 life for each creature …" (Shamanic Revelation): N times the count
  else if (['draw', 'damage', 'loseLife', 'mill', 'addCounter', 'scry', 'surveil', 'discard', 'impulse'].includes(k) && Number.isInteger(v) && v > 0 && v < SENTINEL) e[k] = by(v);
  else if (k === 'gainLife' && ((Number.isInteger(v) && v > 0 && v < SENTINEL) || Number.isInteger(v?.amount))) e.gainLife = typeof v === 'number' ? by(v) : { ...v, amount: by(v.amount) };
  else if (k === 'createToken' && typeof v === 'object' && !v.n) e.createToken = { ...v, n: by(1) };
  else return null;
  return { ...res, effects: [e] };
}

// The card being drafted, for a token named after it ("Kobolds of ~", Kher Keep)
let DRAFT_NAME = '';

// One sentence (no final period, card name as "~") -> { effects, target? } or null.
// While drafting a card whose cost has {X} (or an ability whose cost has {X}): "Draw X cards", "~ deals
// X damage to any target", "Put X +1/+1 counters on target creature" read X as the value chosen.
let xFromCost = false;
const SENTINEL = 7777;
function withX(v) {
  if (v === SENTINEL) return { forEach: 'X' };
  if (v === -SENTINEL) return { forEach: 'X', times: -1 };
  if (v === SENTINEL + 1) return { forEach: 'X', times: 2 }; // twice X
  if (typeof v === 'string') { if (v.includes(String(SENTINEL))) throw new Error('X in text'); return v; }
  if (Array.isArray(v)) return v.map(withX);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withX(x)]));
  return v;
}
// (lane B's sentences, drafter-triggers.js, when none of these read it)
export function sentence(s, ctx = {}) { if (/ if (?:\{[WUBRG]\})+ was spent to cast this spell$/i.test(s)) return abilitySentence(s, ctx); return sentence0(s, ctx) || moreSentence(s, ctx) || deckSentence(s, ctx); } // "… if {U} was spent to cast this spell" first: drafter-abilities.js
function sentence0(s, ctx = {}) {
  // "When this Aura enters, enchanted creature fights up to one target creature you don't control." (Warbriar Blessing)
  { const ef = /^enchanted creature fights (.+)$/i.exec(s); if (ef) { const r = sentence0(`~ fights ${ef[1]}`, ctx); if (r?.effects?.length === 1 && r.effects[0].fight === 'self') return { ...r, effects: [{ fight: 'attached' }] }; } }
  { let m;
  // "create a Monster Role token attached to target creature you control" / "… attached to that creature" / "… to it" (effects-lanec.js role)
  if ((m = /^create an? (Cursed|Monster|Royal|Sorcerer|Virtuous|Wicked|Young Hero) Role token attached to (.+)$/i.exec(s))) {
    const kind = m[1].replace(/^\w/, (c) => c.toUpperCase());
    if (/\btarget\b/.test(m[2])) { const tp = targetPhrase(m[2]); if (tp?.filter && /^(creature|permanent)/.test(tp.filter)) return { target: tp, effects: [{ role: kind }] }; }
    else if (/^(?:that creature|it|that permanent)$/i.test(m[2]) && ctx.it === 'target') return { effects: [{ role: kind, to: 'target' }] }; // after a targeted sentence (Monstrous Rage)
    else if (/^(?:that creature|it|that permanent)$/i.test(m[2]) && ctx.on?.length) return { effects: [{ role: kind, to: ctx.on.includes('etb') && (ctx.it ?? 'self') === 'self' ? 'self' : 'eventObject' }] };
    else if (/^(?:~|this creature)$/i.test(m[2])) return { effects: [{ role: kind, to: 'self' }] };
  }
  }
  let m;
  // "… among X target creatures and/or planeswalkers" (Meteor Swarm): exactly X targets
  if ((m = /^(?:~|it) deals (\d+) damage divided as you choose among X (targets|target creatures(?: and\/or planeswalkers)?)$/i.exec(s)) && xFromCost) return { target: { filter: m[2] === 'targets' ? 'any' : /planeswalkers/.test(m[2]) ? 'creature|planeswalker' : 'creature', count: 'X' }, effects: [{ damageSplit: Number(m[1]) }] };
  // "Put a +1/+1 counter on each of up to two target creatures", "deals 3 damage to each of up to two
  // target creatures": the same as "… up to two target creatures" (each target gets it)
  // Support N: "Put a +1/+1 counter on each of up to N other target creatures."
  // "remove all -1/-1 counters from it" (Ammit Eternal): its own counters of that kind
  if ((m = /^remove all ((?:[+-]\d\/[+-]\d)|[a-z]+) counters from (?:it|~|this creature)$/i.exec(s)) && (ctx.it ?? 'self') === 'self') return { effects: [{ clearCounters: m[1] }] };
  if ((m = /^support (one|two|three|four|five|\d+|7777)$/i.exec(s))) return { target: { filter: 'creature.other', upTo: m[1] === '7777' ? 'X' : num(m[1]) }, effects: [{ addCounter: 1 }] };
  if (/\beach of (?:up to )?(?:one|two|three|four|five|X|7777) targets?\b/.test(s)) return sentence(s.replace(/\beach of ((?:up to )?(?:one|two|three|four|five|X|7777) targets?)\b/, '$1'), ctx);
  // prepare cards: "this creature becomes prepared" (its spell can then be cast as a copy)
  if (/^(?:~|[Tt]his creature) becomes prepared$/.test(s)) return { effects: [{ prepare: true, to: 'self' }] };
  // "twice X" (Drown in Dreams: "Target player mills twice X cards")
  if (xFromCost && /\btwice X\b/.test(s) && !/^Create twice X /.test(s) && !/\bwhere X is\b|\bX\/X\b/.test(s)) {
    const r = sentence(s.replace(/\btwice X\b/g, String(SENTINEL + 1)).replace(/\bX\b/g, String(SENTINEL)), ctx);
    if (!r) return null;
    try { return withX(r); } catch { return null; }
  }
  // a bare X from the cost (not "where X is …", not an X/X token)
  if (xFromCost && /\bX\b/.test(s) && !/\bwhere X is\b|\bX\/X\b|\btwice X\b|\bX or (?:less|greater|more)\b/.test(s)) {
    const r = sentence(s.replace(/\bX\b/g, String(SENTINEL)), ctx);
    if (!r) return null;
    try { return withX(r); } catch { return null; }
  }
  // "Create twice X 1/1 … tokens"
  if (xFromCost && /^Create twice X /.test(s)) {
    const r = sentence(s.replace(/^Create twice X /, `Create ${SENTINEL + 1} `), ctx);
    if (!r) return null;
    try { return withX(r); } catch { return null; }
  }
  // An emblem: 'You get an emblem with "Creatures you control get +2/+2 and have flying."' (static only)
  // …or a triggered ability: 'Target opponent gets an emblem with "Whenever a player draws a card, you lose 2 life."'
  if ((m = /^(You get|Target (?:player|opponent) gets) an emblem with "(.+)"$/.exec(s))) {
    const t = m[2].endsWith('.') ? m[2] : `${m[2]}.`;
    const st = staticLine(t);
    let tr = null;
    const tm = !st && TRIGGER.exec(t);
    const ons = tm && triggerOn(tm[1]);
    if (ons && ons.every((o) => !o.who)) {
      const part = partOf(tm[2][0].toUpperCase() + tm[2].slice(1).replace(/\.$/, ''));
      if (part && !part.target && !part.may) tr = ons.map((o) => ({ ...o, ...part, text: t }));
    }
    if (!st && !tr) return null;
    const emblem = { ...(st && { static: st }), ...(tr && { triggers: tr }), text: t };
    return /^Target/.test(m[1]) ? { target: { filter: /opponent/.test(m[1]) ? 'opponent' : 'player' }, effects: [{ emblem, to: 'target' }] } : { effects: [{ emblem }] };
  }
  // Counted amounts: "Draw a card for each creature you control", "~ deals damage equal to the number
  // of Goblins you control to any target", "Target creature gets +X/+X until end of turn, where X is …"
  if ((m = /^(.+?) for each (.+)$/i.exec(s)) && countPhrase(m[2])) { const r = scaled(sentence(m[1], ctx), countPhrase(m[2])); if (r) return r; }
  // "create an X/X green Spirit creature token, where X is the number of lands you control" (Kura): the size is the count, not how many
  if ((m = /^(create (?:an?|two|three) (?:tapped )?)X\/X ([^"]+?)(?:, where X is (.+))?$/i.exec(s))) {
    const amount = m[3] ? xAmount(m[3], ctx) : xFromCost ? 'X' : null;
    const r = amount && sentence(`${m[1].replace(/ an /i, ' a ')}1/1 ${m[2]}`, ctx);
    if (r?.effects.length === 1 && r.effects[0].createToken?.pt) return { ...r, effects: [{ ...r.effects[0], createToken: { ...r.effects[0].createToken, pt: [{ forEach: amount, times: 1 }, { forEach: amount, times: 1 }] } }] };
    return null;
  }
  // "scry X, where X is the number of …, then draw three cards"
  if ((m = /^([^.,"]+), (where X is [^.,"]+), then ([^."]+)$/i.exec(s)) && /\bX\b/.test(m[1])) { const x = sentence(`${m[1]}, ${m[2]}`, ctx), y = x && sentence(/\bX\b/.test(m[3]) ? `${m[3]}, ${m[2]}` : m[3], ctx); if (y && !y.target && !x.may && !y.may) return { ...x, effects: [...x.effects, ...y.effects] }; }
  if ((m = /^(.+?), where X is the number of (.+)$/i.exec(s)) && countPhrase(m[2]) && /\bX\b/.test(m[1])) { const r = scaled(sentence(m[1].replace(/\bX\b/g, '1'), ctx), countPhrase(m[2]), m[1].match(/\bX\b/g).length); if (r) return r; }
  // "…, where X is the number of creature cards in target player's graveyard" (Corpse Augur): the target named in the count
  if ((m = /^(.+?), where X is the number of (creature |land |instant and sorcery )?cards in target player's graveyard$/i.exec(s)) && /\bX\b/.test(m[1])) { const r = scaled(sentence(m[1].replace(/\bX\b/g, '1'), ctx), `targetGrave:${(m[2] || '').trim()}`, m[1].match(/\bX\b/g).length); if (r && !r.target) return { ...r, target: { filter: 'player' } }; }
  // "Until end of turn, target creature loses all abilities and becomes a green Snake with base power and toughness 1/1" (Snakeform),
  // "… each creature target player controls …" (Polymorphist's Jest)
  if ((m = /^until end of turn, (target creature|each creature target player controls) loses? all abilities and becomes? an? (white|blue|black|red|green) ([A-Z][a-z]+) with base power and toughness (\d+)\/(\d+)$/i.exec(s))) {
    const each = /^each/i.test(m[1]);
    return { target: { filter: each ? 'player' : 'creature' }, effects: [{ loseAllBecome: { types: [m[3]], colors: [COLOR_LETTER[m[2].toLowerCase()]], pt: [Number(m[4]), Number(m[5])] }, to: each ? 'creaturesOfTarget' : 'target' }] };
  }
  // "destroy that creature at end of combat" (Ohran Viper)
  if (ctx.on?.length && ctx.on.every((o) => o === 'combatDamageCreature') && /^destroy that creature at end of combat$/i.test(s)) return { effects: [{ destroyAtEndCombat: true, to: 'eventObject' }] };
  // "that player loses half their life, rounded up" (Scytheclaw)
  if (ctx.on?.length && (m = /^(that player|defending player|target player|each opponent) loses half (?:their|his or her) life, rounded (up|down)$/i.exec(s))) return { ...(/^target/i.test(m[1]) && { target: { filter: 'player' } }), effects: [{ loseHalfLife: m[2].toLowerCase(), to: { 'that player': 'eventPlayer', 'defending player': 'defendingPlayer', 'target player': 'target', 'each opponent': 'eachOpponent' }[m[1].toLowerCase()] }] };
  if (/^return to your hand all creature cards (?:in your graveyard )?that were put into your graveyard from the battlefield this turn$/i.test(s)) return { effects: [{ fallenToHand: 'hand' }] }; // Fell Shepherd
  // "exile this card from your graveyard" after it died (Skyfisher Spider)
  if (ctx.on?.length && ctx.on.every((o) => o === 'dies') && /^exile (?:this card|it|~) from your graveyard$/i.test(s)) return { effects: [{ exileEventCard: true }] };
  // "create X tapped 1/1 … tokens, where X is this creature's power" in a dies trigger (Nested Shambler): its power as it last was
  if (ctx.on?.length && ctx.on.every((o) => ['dies', 'leaves'].includes(o)) && (m = /^(.+?), where X is (?:this creature's|its|~'s) power$/i.exec(s)) && /\bX\b/.test(m[1])) { const r = scaled(sentence(m[1].replace(/\bX\b/g, '1').replace(/^create 1 /i, 'create a ').replace(/ tokens\b/, ' token'), ctx), 'eventPower', m[1].match(/\bX\b/g).length); if (r) return r; }
  if (ctx.on?.length && (m = /^(.+?), where X is that spell's mana value$/i.exec(s)) && /\bX\b/.test(m[1])) { const r = scaled(sentence(m[1].replace(/\bX\b/g, '1').replace(/^create 1 /i, 'create a ').replace(/ tokens\b/, ' token'), ctx), 'eventMv', m[1].match(/\bX\b/g).length); if (r) return r; } // Endrek Sahr
  if ((m = /^(.+?), where X is (your life total|the amount of life you gained this turn|the greatest number of creatures you control that have a creature type in common|the amount of \{S\} spent to cast (?:this spell|~))$/i.exec(s)) && /\bX\b/.test(m[1])) { const r = scaled(sentence(m[1].replace(/\bX\b/g, '1'), ctx), countPhrase(m[2]), m[1].match(/\bX\b/g).length); if (r) return r; } // Storm Herd
  if ((m = /^(.+?) deals damage equal to (twice )?the number of (.+?) to (.+)$/i.exec(s)) && countPhrase(m[3])) { const r = scaled(sentence(`${m[1]} deals ${m[2] ? 2 : 1} damage to ${m[4]}`, ctx), countPhrase(m[3])); if (r) return r; } // "twice the number of Vehicles you control" (Surgehacker Mech)
  if ((m = /^(.+?) gains? life equal to the number of (.+)$/i.exec(s)) && countPhrase(m[2])) { const r = scaled(sentence(`${m[1]} gain 1 life`, ctx), countPhrase(m[2])); if (r) return r; }
  if ((m = /^(?:then )?you lose life equal to the number of (.+)$/i.exec(s)) && countPhrase(m[1])) { const r = scaled(sentence('you lose 1 life', ctx), countPhrase(m[1])); if (r) return r; }
  if ((m = /^(you )?draw cards equal to the number of (.+)$/i.exec(s)) && countPhrase(m[2])) { const r = scaled(sentence('draw a card', ctx), countPhrase(m[2])); if (r) return r; }
  if ((m = /^(you )?draw cards equal to ((?:its|~'s|this creature's) power)$/i.exec(s)) && (ctx.it ?? 'self') === 'self') { const r = scaled(sentence('draw a card', ctx), 'selfPower'); if (r) return r; } // Champion of Wits
  if (ctx.on?.length && (m = /^attach (?:this Equipment|this|~) to (it|that token|the amassed Army)$/i.exec(s))) return { effects: [{ attachSelf: /amassed/i.test(m[1]) ? 'amassed' : 'created' }] };
  if ((m = /^DIG (\d+) (hand|battlefield|battlefieldTapped) (graveyard|bottom|anyOrder)(?: (ONE|UPTO\d|ANY|ALL|EXACT\d))? ::(?: (.*))?$/.exec(s))) {
    const kinds = m[5]?.trim() ? digKinds(m[5].trim()) : [];
    if (!kinds) return null;
    const how = /^EXACT/.test(m[4] || '') ? { min: Number(m[4].slice(5)), max: Number(m[4].slice(5)) } : /^UPTO/.test(m[4] || '') ? { max: Number(m[4].slice(4)) } : { ONE: { must: 1 }, ANY: { max: 99 }, ALL: { all: true } }[m[4]] || {};
    return { effects: [{ dig: { n: Number(m[1]), kinds, to: m[2] === 'hand' ? 'hand' : 'battlefield', ...(m[2] === 'battlefieldTapped' && { tapped: true }), rest: m[3] === 'graveyard' ? 'graveyard' : 'bottom', ...(m[3] === 'anyOrder' && { order: 'any' }), ...how } }] };
  }
  // "Target player draws a card and loses 1 life"
  if ((m = new RegExp(`^target (player|opponent) draws (a card|${N} cards) and loses ${N} life$`, 'i').exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ draw: m[2] === 'a card' ? 1 : num(m[3]), to: 'target' }, { loseLife: num(m[4]), to: 'target' }] };
  // "Put a +1/+1 counter on each creature target player controls", "Target player puts a +1/+1 counter
  // on each creature they control", "Destroy each creature target player controls": the permanents of
  // the player targeted
  if ((m = new RegExp(`^(?:put ${N} \\+1/\\+1 counters? on each (creature|artifact|permanent) target (player|opponent) controls|target (player|opponent) puts ${N} \\+1/\\+1 counters? on each (creature|artifact|permanent) they control)$`, 'i').exec(s))) {
    return { target: { filter: (m[3] || m[4]).toLowerCase() }, effects: [{ addCounter: num(m[1] || m[5]), to: `theirs:${m[2] || m[6]}` }] };
  }
  if ((m = /^destroy (?:each|all) (creatures?|artifacts?|enchantments?|nonland permanents?) target (player|opponent) controls$/i.exec(s))) {
    const kind = m[1].toLowerCase().replace(/s$/, '');
    return { target: { filter: m[2].toLowerCase() }, effects: [{ destroy: true, to: kind === 'nonland permanent' ? 'theirs:permanent.nonland' : `theirs:${kind}` }] };
  }
  // "Target player draws two cards, then discards two cards": the rest is about the player targeted
  if (ctx.it === 'target' && (m = new RegExp(`^(?:that player |they )?(draws|discards) (a card|${N} cards)$`, 'i').exec(s))) return { effects: [{ [m[1].toLowerCase() === 'draws' ? 'draw' : 'discard']: m[2] === 'a card' ? 1 : num(m[3]), to: 'target' }] };
  // "you lose 1 life and amass Zombies 1"
  if ((m = /^(.+?) and (amass [A-Z][a-z]+ \S+)$/i.exec(s))) { const x = sentence(m[1], ctx), y = sentence(m[2], ctx); if (x && y && !x.target && !y.target) return { effects: [...x.effects, ...y.effects] }; }
  // Amass Orcs 2 (an Army token with +1/+1 counters)
  if ((m = new RegExp(`^amass ([A-Z][a-z]+?)s ${N}$`, 'i').exec(s))) return { effects: [{ amass: { type: m[1][0].toUpperCase() + m[1].slice(1), n: num(m[2]) } }] };
  if ((m = /^amass ([A-Z][a-z]+?)s X$/i.exec(s))) return { effects: [{ amass: { type: m[1][0].toUpperCase() + m[1].slice(1), n: 'X' } }] };
  // Connive: draw a card, then discard a card; a nonland discarded puts a +1/+1 counter on it
  if (/^(?:~|it|he|she|they) connives?$/i.test(s)) return { effects: [{ draw: 1 }, { discard: 1, connive: 'self' }] };
  if ((m = /^ARRANGE (\d+)( SHUFFLE)?$/.exec(s))) return { effects: [{ arrange: Number(m[1]), ...(m[2] && { mayShuffle: true }) }] };
  // "At the beginning of your first main phase, add {G}{G}" (a trigger only: mana abilities are elsewhere)
  if ((m = /^add ((?:\{[WUBRGC]\})+)$/i.exec(s))) return { effects: [{ addMana: m[1] }] };
  // "Add {R} for each tapped land your opponents control" (Mana Geyser)
  if ((m = /^add ((?:\{[WUBRGC]\})+) for each (.+)$/i.exec(s)) && countPhrase(m[2])) return { effects: [{ addMana: m[1], times: { forEach: countPhrase(m[2]), times: 1 } }] };
  const t = (phrase) => targetPhrase(phrase);
  const r = (phrase) => recipient(phrase, ctx);
  // Fights and bites. "Target creature you control fights target creature you don't control" (two
  // targets); "Target creature you control deals damage equal to its power to target creature …";
  // "~ fights up to one target creature …"; "It fights target creature …" after a targeted sentence
  // (the second target, { second }).
  const anyT = (p) => (/^any target$/i.test(p) ? { filter: 'any' } : t(p));
  if ((m = /^(target .+?) (fights|deals damage equal to its power to) ((?:up to one |another )?target .+|any target)$/i.exec(s)) && t(m[1]) && anyT(m[3]) && (m[2] !== 'fights' || anyT(m[3]).filter !== 'any')) {
    return { target: t(m[1]), target2: anyT(m[3]), effects: [m[2] === 'fights' ? { fight: 'targets' } : { bite: 'targets' }] };
  }
  if ((m = /^(~|it|that creature) (fights|deals damage equal to its power to) ((?:up to one |another )?target .+|any target)$/i.exec(s)) && anyT(m[3]) && r(m[1])) {
    const who = r(m[1]).to;
    const fight = m[2] === 'fights';
    if (fight && anyT(m[3]).filter === 'any') return null;
    if (who === 'target') return { second: anyT(m[3]), effects: [fight ? { fight: 'targets' } : { bite: 'targets' }] };
    return { target: anyT(m[3]), effects: [fight ? { fight: who } : { bite: who, to: 'target' }] };
  }
  // "Double target creature's power and toughness until end of turn", "double the power of each creature
  // you control until end of turn", "until end of turn, double target creature's power X times"
  if ((m = /^(until end of turn, )?double (?:the (power(?: and toughness)?) of (.+?)|(.+?)['’]s? (power(?: and toughness)?)|(its|their) (power(?: and toughness)?))( until end of turn)?$/i.exec(s)) && (m[1] || m[8])) {
    const who = m[3] || m[4] || (m[6] && 'it');
    const what = m[2] || m[5] || m[7];
    if (r(who)) return aimed(r(who), [{ doublePT: { ...(/toughness/.test(what) && { toughness: true }) } }]);
  }
  // "Double the number of +1/+1 counters on target creature", "… of each kind of counter on it"
  if ((m = /^double the number of (\+1\/\+1|each kind of|[a-z]+) counters? on (.+)$/i.exec(s)) && r(m[2])) {
    const kind = /^each kind/i.test(m[1]) ? null : m[1].toLowerCase();
    return aimed(r(m[2]), [{ doubleCounters: true, ...(kind && { kind }) }]);
  }
  // "R gets +1/+1 and gains trample until end of turn", "R gain flying and haste until end of turn"
  if ((m = new RegExp(`^(.+?) (?:gets?|get) ([+-]\\d+)/([+-]\\d+)(?: and gains? ${KW_RE}(?:,? and ${KW_RE})?)? until end of turn$`, 'i').exec(s)) && r(m[1])) {
    return aimed(r(m[1]), [{ pump: [Number(m[2]), Number(m[3])] }, ...[m[4], m[5]].filter(Boolean).map((k) => ({ grantKeyword: k.toLowerCase() }))]);
  }
  if ((m = new RegExp(`^(.+?) gains? ${KW_RE}(?:,? (?:and )?${KW_RE})?(?:,? and ${KW_RE})? until end of turn$`, 'i').exec(s)) && r(m[1])) {
    return aimed(r(m[1]), [m[2], m[3], m[4]].filter(Boolean).map((k) => ({ grantKeyword: k.toLowerCase() })));
  }
  if ((m = /^(.+?) can't be blocked this turn$/i.exec(s)) && r(m[1])) return aimed(r(m[1]), [{ grantKeyword: 'unblockable' }]);
  if ((m = /^(.+?) can't (attack or block|block|attack) this turn$/i.exec(s)) && r(m[1])) return aimed(r(m[1]), [...(/attack/i.test(m[2]) ? [{ grantKeyword: 'cantAttack' }] : []), ...(/block/i.test(m[2]) ? [{ grantKeyword: 'cantBlock' }] : [])]);
  // Goad: "goad target creature", "goad all creatures you don't control" (combat.js goadProblem)
  if ((m = /^goad (.+)$/i.exec(s))) {
    const rec = /^(?:all|each) creatures? (?:you don't control|your opponents control)$/i.test(m[1]) ? { to: 'all:creature.notYou' } : r(m[1]);
    if (rec && (rec.target || rec.to === 'all:creature.notYou' || rec.to === 'target')) return aimed(rec, [{ goad: true }]);
  }
  if ((m = new RegExp(`^put ${N} ((?:[+-]\\d+/[+-]\\d+|shield|stun|flying|first strike|deathtouch|lifelink|vigilance|trample|hexproof|menace|reach|indestructible|haste)) counters? on (.+)$`, 'i').exec(s)) && r(m[3])) {
    const n = num(m[1]);
    return aimed(r(m[3]), [{ addCounter: m[2] === '+1/+1' ? n : { n, kind: m[2] } }]);
  }
  // "Untap all creatures that attacked this turn. After this main phase, there is an additional combat
  // phase followed by an additional main phase." (Relentless Assault); "… and there is an additional
  // combat phase after this phase" (Hellkite Charger)
  const UNTAP = { 'all creatures you control': 'creature.you', 'all attacking creatures': 'creature.attacking', 'all attacking creatures you control': 'creature.you.attacking', 'all creatures that attacked this turn': 'creature.attackedThisTurn', 'all creatures you control that attacked this turn': 'creature.you.attackedThisTurn', 'those creatures': 'creature.you.attacking' };
  const EXTRA = '(?:after this (?:main |combat )?phase, )?there is an additional combat phase( followed by an additional main phase)?(?: after this (?:main |combat )?phase)?';
  const extra = (x) => ({ extraCombat: x ? { n: 1, main: true } : 1 });
  if ((m = /^untap (all creatures you control|all attacking creatures(?: you control)?|all creatures(?: you control)? that attacked this turn|those creatures)$/i.exec(s))) return { effects: [{ untapAll: UNTAP[m[1].toLowerCase()] }] };
  if ((m = new RegExp(`^${EXTRA}$`, 'i').exec(s)) && /additional combat/i.test(s)) return { effects: [extra(m[1])] };
  if ((m = new RegExp(`^untap (all creatures you control|all attacking creatures(?: you control)?|all creatures(?: you control)? that attacked this turn)(?:,)? and ${EXTRA}$`, 'i').exec(s))) return { effects: [{ untapAll: UNTAP[m[1].toLowerCase()] }, extra(m[2])] };
  if (/^you become the monarch$/i.test(s)) return { effects: [{ monarch: true }] };
  if (/^the Ring tempts you$/i.test(s)) return { effects: [{ ringTempts: true }] };
  // "Venture into the dungeon." (dungeons.js)
  // "This artifact becomes a copy of target artifact, creature, enchantment, or land until end of turn"
  // (Mirage Mirror), "until end of turn, ~ becomes a copy of up to one target creature you control, except
  // he has hexproof" (Oko, the Ringleader), "… until your next turn", or for good
  if ((m = /^(until end of turn, |until your next turn, )?(?:~|this (?:creature|artifact|land|permanent|vehicle|enchantment)|it(?= becomes a copy of (?:another )?target)) becomes a copy of (.+?)( until end of turn| until your next turn)?(?:, except (?:it|he|she|they) (?:has|have|gains) (flying|hexproof|haste|vigilance|trample|deathtouch|lifelink))?$/i.exec(s))) {
    const tp = /\btarget\b/i.test(m[2]) && targetPhrase(m[2]);
    const when = `${m[1] || ''}${m[3] || ''}`.toLowerCase();
    const until = /end of turn/.test(when) ? 'eot' : /your next turn/.test(when) ? 'yourTurn' : null;
    if (tp?.filter && !/^(player|opponent|spell)/.test(tp.filter) && (!/^it /i.test(s.replace(/^until [^,]+, /i, '')) || (ctx.it || 'self') === 'self')) return { target: tp, effects: [{ becomeCopy: { until, ...(m[4] && { keywords: [m[4].toLowerCase()] }) }, to: 'self' }] };
  }
  if (/^venture into the dungeon$/i.test(s)) return { effects: [{ venture: true }] };
  // "You take the initiative." (dungeons.js: you venture into Undercity)
  if (/^you take the initiative$/i.test(s)) return { effects: [{ initiative: true }] };
  // "Monstrosity 3." (If this creature isn't monstrous, put three +1/+1 counters on it and it becomes monstrous.)
  if ((m = /^adapt (\d+|X)$/i.exec(s))) return { effects: [{ adapt: m[1] === 'X' ? 'X' : Number(m[1]) }] };
  if ((m = /^monstrosity (\d+|X)$/i.exec(s))) return { effects: [{ monstrosity: m[1] === 'X' ? 'X' : Number(m[1]) }] };
  if (/^proliferate$/i.test(s)) return { effects: [{ proliferate: 1 }] };
  if ((m = /^proliferate (twice|three times)$/i.exec(s))) return { effects: [{ proliferate: m[1] === 'twice' ? 2 : 3 }] };
  if (/^(?:~|it) becomes an artifact creature until end of turn$/i.test(s)) return { effects: [{ becomeCreature: 'self' }] };
  // manlands and Keyrunes: "Until end of turn, this land becomes a 3/3 red and green Elemental creature
  // with hexproof" + "It's still a land."; earthbend N (a land you control becomes a lasting 0/0 haste creature)
  if ((m = ANIMATE.exec(s)) && (m[1] || m[9])) {
    const rec = /^(?:~|this )/i.test(m[2]) ? { to: 'self' } : r(m[2]);
    const colors = m[5].trim() ? m[5].split(/,? and |, | /).filter(Boolean).map((w) => COLOR_LETTER[w.toLowerCase()]) : null;
    const keywords = m[8] ? m[8].split(/,? and |, /).map((k) => k.trim().toLowerCase()) : [];
    if (!rec || colors?.some((x) => x === undefined) || keywords.some((k) => !ANIM_KW.has(k))) return null;
    ctx.animated = true;
    const spec = { pt: [Number(m[3]), Number(m[4])], ...(m[6].trim() && { types: m[6].trim().split(' ') }), ...(colors && { colors: colors.filter(Boolean) }), ...(keywords.length && { keywords }), ...(m[7] && { artifact: true }) };
    return aimed(rec, [{ animate: spec }]);
  }
  if (/^it's still an? (?:land|artifact)$/i.test(s) && ctx.animated) return { effects: [] };
  if ((m = /^earthbend (\d+)$/i.exec(s))) return { target: { filter: targetPhrase('target land you control').filter }, effects: [{ earthbend: Number(m[1]) }] };
  if (ctx.on?.length && /^sacrifice ~$/i.test(s)) return { effects: [{ sacrifice: 'self' }] };
  if (ctx.on?.length && ctx.on.every((o) => o === 'attacks' || o === 'blocks') && /^sacrifice (?:it|~) at end of combat$/i.test(s)) return { effects: [{ sacrificeAtEndCombat: 'self' }] }; // Mardu Blazebringer
  if ((m = new RegExp(`^mill ${N} cards?$`, 'i').exec(s))) return { effects: [{ mill: num(m[1]) }] };
  if ((m = new RegExp(`^(target player|target opponent|each opponent|each player) mills ${N} cards?$`, 'i').exec(s))) {
    const who = { 'target player': null, 'target opponent': null, 'each opponent': 'eachOpponent', 'each player': 'eachPlayer' }[m[1].toLowerCase()];
    return who ? { effects: [{ mill: num(m[2]), to: who }] } : { target: { filter: m[1].split(' ')[1].toLowerCase() }, effects: [{ mill: num(m[2]), to: 'target' }] };
  }
  if ((m = new RegExp(`^you and target (opponent|player) each draw ${N} cards?$`, 'i').exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ draw: num(m[2]), to: 'you' }, { draw: num(m[2]), to: 'target' }] };
  if ((m = new RegExp(`^each (player|opponent) draws ${N} cards?$`, 'i').exec(s))) return { effects: [{ draw: num(m[2]), to: m[1] === 'player' ? 'eachPlayer' : 'eachOpponent' }] };
  if ((m = /^(it|that creature) deals (\d+) damage to (.+)$/i.exec(s))) return sentence(`~ deals ${m[2]} damage to ${m[3]}`, ctx);
  if ((m = /^you lose (\d+) life and you gain (\d+) life$/i.exec(s))) return null;
  if ((m = /^target (opponent|player) loses (\d+) life and you gain (\d+) life$/i.exec(s))) return { target: { filter: m[1] }, effects: [{ loseLife: num(m[2]) }, { gainLife: num(m[3]) }] };
  if ((m = new RegExp(`^draw ${N} cards?$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }] };
  if ((m = new RegExp(`^target (player|opponent) draws ${N} cards?$`, 'i').exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ draw: num(m[2]), to: 'target' }] };
  if ((m = new RegExp(`^(?:you )?draw ${N} cards? and (?:you )?lose (\\d+) life$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }, { loseLife: num(m[2]), to: 'you' }] };
  if ((m = new RegExp(`^(?:you )?draw ${N} cards? and (?:you )?gain (\\d+) life$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }, { gainLife: num(m[2]) }] };
  if ((m = new RegExp(`^you draw ${N} cards?$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }] };
  if ((m = /^(?:you )?gain (\d+) life$/i.exec(s))) return { effects: [{ gainLife: num(m[1]) }] };
  // "Target player gains 5 life"
  if ((m = /^target (player|opponent) gains (\d+) life$/i.exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ gainLife: num(m[2]), to: 'target' }] };
  // "Exile target player's graveyard"
  if ((m = /^exile target (player|opponent)'s graveyard$/i.exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ exileGraveyard: true, to: 'target' }] };
  // "Discard your hand, then draw four cards" (wheel for one)
  if ((m = new RegExp(`^discard your hand(?:,)? then draw ${N} cards?$`, 'i').exec(s))) return { effects: [{ discard: 'hand' }, { draw: num(m[1]) }] };
  if (/^discard your hand$/i.test(s)) return { effects: [{ discard: 'hand' }] };
  if ((m = /^you lose (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'you' }] };
  if ((m = /^each opponent loses (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'eachOpponent' }] };
  if ((m = /^each opponent loses (\d+) life and you gain (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'eachOpponent' }, { gainLife: num(m[2]) }] };
  if ((m = /^target (player|opponent) loses (\d+) life$/i.exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ loseLife: num(m[2]) }] };
  if (/^prevent all combat damage that would be dealt this turn$/i.test(s)) return { effects: [{ preventCombatDamage: true }] };
  if ((m = /^(scry|surveil) (\d+)$/i.exec(s))) return { effects: [{ [m[1].toLowerCase()]: num(m[2]) }] };
  // "~ deals 3 damage divided as you choose among one, two, or three targets" (Inferno Titan): the order
  // the targets are chosen in says how it's divided, which covers every split when it's one per target at most
  if ((m = /^(?:~|it) deals (\d+) damage divided as you choose among one, two, or three targets$/i.exec(s)) && num(m[1]) === 3) return { target: { filter: 'any', upTo: 3 }, effects: [{ damageDivided: 3 }] };
  if ((m = /^~ deals (\d+) damage to each opponent$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eachOpponent' }] };
  if ((m = /^~ deals (\d+) damage to each player$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eachPlayer' }] };
  // "~ gets +1/+0 until end of turn and deals 1 damage to you" (Firedrinker Satyr's kin: Electric Eel)
  if ((m = /^~ gets ([+-]\d+)\/([+-]\d+) until end of turn and deals (\d+) damage to you$/i.exec(s))) return { effects: [{ pump: [Number(m[1]), Number(m[2])], to: 'self' }, { damage: num(m[3]), to: 'you' }] };
  // "~ deals 2 damage to any target and 3 damage to you" (Goblin Artillery, Fireslinger)
  if ((m = /^~ deals (\d+) damage to (any target|target creature|target player|target creature or player) and (\d+) damage to you$/i.exec(s))) { const tp = m[2] === 'any target' ? { filter: 'any' } : targetPhrase(m[2]); if (tp) return { target: tp, effects: [{ damage: num(m[1]) }, { damage: num(m[3]), to: 'you' }] }; }
  // "~ deals 1 damage to that creature" after "blocks or becomes blocked by a creature" (Ashmouth Hound), "destroy that creature"
  if ((m = /^you gain (hexproof|shroud) until end of turn$/i.exec(s))) return { effects: [{ playerShield: m[1] }] };
  if (inBlock(ctx) && /^destroy that creature at end of combat$/i.test(s)) return { effects: [{ destroyAtEndCombat: true, to: 'eventOpponentCreature' }] }; // Cockatrice
  if (inBlock(ctx) && (m = /^(destroy|exile|tap) that creature$/i.exec(s))) return { effects: [{ [m[1].toLowerCase()]: true, to: 'eventOpponentCreature' }] };
  if (inBlock(ctx) && /^return that creature to its owner's hand$/i.test(s)) return { effects: [{ toHand: true, to: 'eventOpponentCreature' }] };
  if (inBlock(ctx) && /^(?:that creature can't be regenerated this turn|you gain life equal to that creature's .+)$/i.test(s)) return null;
  if (ctx.on?.length && ctx.on.every((o) => o === 'blocks' || o === 'blockedBy') && (m = /^(?:~|it) deals (\d+) damage to that creature$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eventOpponentCreature' }] };
  // Midnight Reaper: "~ deals 1 damage to you and you draw a card"
  if ((m = /^~ deals (\d+) damage to you(?: and you draw (a|\d+) cards?)?$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'you' }, ...(m[2] ? [{ draw: m[2] === 'a' ? 1 : num(m[2]) }] : [])] };
  if ((m = /^~ deals (\d+) damage to each creature$/i.exec(s))) return { effects: [{ damageAll: num(m[1]) }] };
  if ((m = /^(?:~|it) deals (\d+) damage to each other creature$/i.exec(s))) return { effects: [{ damageAll: num(m[1]), filter: 'creature.other' }] }; // Chaos Maw
  if ((m = /^~ deals (\d+) damage to each creature (?:your opponents control|you don't control)$/i.exec(s))) return { effects: [{ damageAll: num(m[1]), filter: 'creature.notYou' }] };
  if ((m = /^~ deals (\d+) damage to (.+)$/i.exec(s)) && t(m[2])) return { target: t(m[2]), effects: [{ damage: num(m[1]) }] };
  if ((m = /^destroy all (creatures|artifacts|enchantments)$/i.exec(s))) return { effects: [{ destroyAll: TYPES[m[1].toLowerCase()] }] };
  if ((m = /^tap all (.+)$/i.exec(s)) && massFilter(m[1])) return { effects: [{ tap: true, to: `all:${massFilter(m[1])}` }] };
  if ((m = /^(destroy|exile) all (.+)$/i.exec(s)) && massFilter(m[2])) return { effects: [m[1].toLowerCase() === 'destroy' ? { destroyAll: { filter: massFilter(m[2]) } } : { exileAll: { filter: massFilter(m[2]) } }] };
  if (/^exile all graveyards$/i.test(s)) return { effects: [{ exileGraveyard: true, to: 'eachPlayer' }] };
  if (/^exile each opponent's graveyard$/i.test(s)) return { effects: [{ exileGraveyard: true, to: 'eachOpponent' }] };
  if ((m = new RegExp(`^discard ${N} cards?$`, 'i').exec(s))) return { effects: [{ discard: num(m[1]) }] };
  // "discard two cards unless you discard an artifact card" (Thirst for Knowledge)
  if ((m = new RegExp(`^(?:then )?discard ${N} cards? unless you discard an? (artifact|creature|land|enchantment|instant|sorcery) card$`, 'i').exec(s))) return { effects: [{ discard: num(m[1]), unless: m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() }] };
  if ((m = new RegExp(`^untap up to ${N} lands$`, 'i').exec(s))) return { effects: [{ untapLands: num(m[1]) }] }; // Peregrine Drake
  if ((m = /^look at (target opponent|target player)'s hand$/i.exec(s))) return { target: { filter: m[1].split(' ')[1].toLowerCase() }, effects: [{ lookAtHand: true }] }; // Telepathic Spies
  if ((m = new RegExp(`^each player discards ${N} cards?$`, 'i').exec(s))) return { effects: [{ discard: num(m[1]), to: 'eachPlayer' }] }; // Mind Twist's cousins: Earsplitting Rats
  if ((m = new RegExp(`^(each opponent|target opponent|target player) discards ${N} cards?$`, 'i').exec(s))) return /^each/i.test(m[1]) ? { effects: [{ discard: num(m[2]), to: 'eachOpponent' }] } : { target: { filter: m[1].split(' ')[1].toLowerCase() }, effects: [{ discard: num(m[2]), to: 'target' }] };
  if ((m = new RegExp(`^target (player|opponent) draws ${N} cards?$`, 'i').exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ draw: num(m[2]), to: 'target' }] };
  if ((m = /^target (player|opponent) creates (.+)$/i.exec(s))) { const tok = parseCreate(m[2]); return tok ? { target: { filter: m[1].toLowerCase() }, effects: [{ createToken: tok, to: 'target' }] } : null; }
  // "draw two cards, then discard a card"
  if ((m = /^(.+?), then ((?:discards?|draws?|scry|surveil|mills?|you gain|you lose|create|put|proliferate|attach) .+)$/i.exec(s)) && !/shuffle$/i.test(s)) {
    const x = sentence(m[1], ctx), y = x && sentence(m[2], x.target ? { ...ctx, it: 'target' } : ctx);
    if (x && y && !(x.target && y.target)) return { target: x.target || y.target, effects: [...x.effects, ...y.effects] };
  }
  // after a targeted sentence: "Tap target creature. … exile that creature."
  if (ctx.it === 'target' && (m = /^(destroy|exile|tap|untap|return) (?:it|that creature|that permanent)( to its owner's hand)?$/i.exec(s)) && (m[1].toLowerCase() === 'return') === !!m[2]) return { effects: [m[1].toLowerCase() === 'untap' ? { tap: false } : { [{ destroy: 'destroy', exile: 'exile', tap: 'tap', return: 'toHand' }[m[1].toLowerCase()]]: true }] };
  if ((m = /^destroy (.+)$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ destroy: true }] };
  if ((m = /^exile (.+) until ~ leaves the battlefield$/i.exec(s)) && t(m[1]) && !t(m[1]).filter.startsWith('spell')) return { target: t(m[1]), effects: [{ exile: 'untilSourceLeaves' }] };
  if ((m = /^exile (.+)$/i.exec(s)) && t(m[1]) && !t(m[1]).filter.startsWith('spell')) return { target: t(m[1]), effects: [{ exile: true }] };
  if (/^choose a creature type$/i.test(s)) return { effects: [{ chooseType: true }] };
  if ((m = /^return all (.+?) to their owners?'s? hands?$/i.exec(s)) && massFilter(m[1])) return { effects: [{ bounceAll: massFilter(m[1]) }] };
  // "Look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand."
  if ((m = /^look at the top card of your library; if it's an? ((?:[a-z]+ )*?)card( of the chosen type)?, (?:you may )?(?:reveal it and )?put it into your hand$/i.exec(s))) {
    const words = m[1].trim().split(' ').filter(Boolean);
    if (words.every((w) => /^(creature|artifact|enchantment|land|instant|sorcery|planeswalker|legendary)$/.test(w))) return { effects: [{ topToHandIf: [...words.map((w) => w[0].toUpperCase() + w.slice(1)), ...(m[2] ? ['chosenType'] : [])] }] };
  }
  // "You lose life equal to that permanent's mana value." after a destroy (Feed the Swarm)
  if (/^you lose life equal to (?:that permanent's|that creature's|its) mana value$/i.test(s)) return { effects: [{ loseLife: { forEach: 'targetMv', times: 1 }, to: 'you' }] };
  // "Draw cards equal to the greatest power among creatures you control" (Rishkar's Expertise, Return of the Wildspeaker)
  if ((m = /^draw cards equal to the greatest power among (.+)$/i.exec(s))) {
    const r0 = recipient(m[1]);
    if (r0?.to?.startsWith('all:')) return { effects: [{ draw: { forEach: `greatestPower:${r0.to.slice(4)}`, times: 1 } }] };
  }
  // "Draw cards equal to the sacrificed creature's power" (Greater Good: the creature sacrificed to pay for it)
  if ((m = /^draw cards equal to the sacrificed creature's (power|toughness)$/i.exec(s))) return { effects: [{ draw: { forEach: `sacrificed:${m[1].toLowerCase()}`, times: 1 } }] };
  // "You may cast a spell with mana value 5 or less from your hand without paying its mana cost." (Rishkar's Expertise)
  if ((m = /^you may cast a spell with mana value (\d+) or less from your hand without paying its mana cost$/i.exec(s))) return { effects: [{ castFromHandFree: { mvLe: Number(m[1]) } }] };
  // "Each player who can't discards a card." after an edict (Plaguecrafter)
  if (/^each player who can't discards a card$/i.test(s)) return { effects: [{ discardIfNoSacrifice: 1 }] };
  // "When this Equipment enters, attach it to target Dwarf you control." (Dwarven Mattock)
  if ((m = /^attach (?:it|~) to (target .+)$/i.exec(s)) && t(m[1]) && !t(m[1]).upTo && !t(m[1]).count) return { target: t(m[1]), effects: [{ attach: true }] };
  // "Attach target Aura or Equipment you control to target creature you control." (Codsworth)
  if ((m = /^attach target (Aura|Equipment|Aura or Equipment) you control to target creature you control$/i.exec(s))) return { target: { filter: `permanent.you.${m[1].split(' or ').join('/')}` }, target2: { filter: 'creature.you' }, effects: [{ attachTargets: true }] };
  // after an edict: "You gain life equal to that creature's toughness." (Consuming Vapors: the sacrificed one)
  if ((m = /^you gain life equal to (?:that creature's|the sacrificed creature's) (toughness|power)$/i.exec(s))) return { effects: [{ gainLife: { amount: m[1].toLowerCase() === 'power' ? 'sacrificedPower' : 'sacrificedToughness' } }] };
  // Bounce lands: "return a land you control to its owner's hand" (chosen as a target here)
  // "return ~ to its owner's hand" (Encroaching Dragonstorm, when a Dragon you control enters)
  // Command Beacon: "Put your commander into your hand from the command zone."
  if (/^put your commander into your hand from the command zone$/i.test(s)) return { effects: [{ commanderToHand: true }] };
  if (/^return (?:~|this (?:enchantment|creature|artifact|permanent|Aura|Equipment|land|Vehicle)) to its owner's hand$/i.test(s)) return { effects: [{ toHand: true, to: 'self' }] };
  if (/^return a land you control to its owner's hand$/i.test(s)) return { target: { filter: 'land.you' }, effects: [{ toHand: true }] };
  if (/^return (?:a|another) creature you control to its owner's hand$/i.test(s)) return { target: { filter: /another/i.test(s) ? 'creature.you.other' : 'creature.you' }, effects: [{ toHand: true }] }; // Shrieking Drake (chosen as a target here too)
  // "return a permanent you control", "return a red or green creature you control", "return another permanent you control" (Kor Skyfisher, Horned Kavu)
  if ((m = /^return (a|an|another) (.+?) you control to its owner's hand$/i.exec(s))) { const f = t(`target ${m[2]} you control`); if (f && !f.upTo) return { target: { filter: `${f.filter}${/another/i.test(m[1]) && !/\.other/.test(f.filter) ? '.other' : ''}` }, effects: [{ toHand: true }] }; }
  if (/^(?:it|they|(?:a )?creatures? destroyed this way) can't be regenerated$/i.test(s)) return { effects: [] };
  if ((m = /^return (.+?) to (?:its owner's|their owners'|your) hand$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ toHand: true }] };
  // "When ~ dies, return it to its owner's hand / to the battlefield (tapped) under its owner's control"
  if (ctx.on?.length && ctx.on.every((o) => o === 'dies') && ctx.it === 'self' && (m = /^return (?:it|~|that card) to (its owner's hand|the battlefield( tapped)?(?: under (?:its owner's|your) control)?)$/i.exec(s))) return { effects: [{ returnDied: /hand/.test(m[1]) ? 'hand' : m[2] ? 'battlefieldTapped' : 'battlefield' }] };
  // reanimation: "Return target creature card from your graveyard to the battlefield (tapped)"
  if ((m = /^return (.+?) to the battlefield( tapped)?(?: under your control)?$/i.exec(s)) && t(m[1])?.filter.startsWith('card') && /yourGraveyard|^card$/.test(t(m[1]).filter)) return { target: t(m[1]), effects: [{ reanimate: m[2] ? 'tapped' : true }] };
  // Brainstorm: "Draw three cards, then put two cards from your hand on top of your library in any order"
  if ((m = new RegExp(`^draw ${N} cards?, then put ${N} cards? from your hand on top of your library in any order$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }, { putBack: num(m[2]) }] };
  if ((m = new RegExp(`^put ${N} cards? from your hand on top of your library in any order$`, 'i').exec(s))) return { effects: [{ putBack: num(m[1]) }] };
  // "Sacrifice two lands." (Lotus Field): you sacrifice them
  if ((m = new RegExp(`^sacrifice (?:a|an|${N}) (creature|artifact|enchantment|land|permanent|nonland permanent)s?$`, 'i').exec(s))) {
    const k = m[2].toLowerCase();
    return { effects: [{ sacrificeEach: { filter: k === 'nonland permanent' ? 'permanent.nonland' : k, n: m[1] ? num(m[1]) : 1, label: k }, to: 'you' }] };
  }
  // edicts: "Each opponent sacrifices a creature (of their choice)", "Target player sacrifices an artifact"
  // "each opponent sacrifices a nontoken enchantment of their choice, then sacrifices a nontoken creature of their choice" (Vile Mutilator)
  if ((m = /^(each opponent|each player|target opponent|target player) sacrifices (.+?), then sacrifices (.+)$/i.exec(s))) {
    const a = sentence(`${m[1]} sacrifices ${m[2]}`, ctx), b = a && sentence(`${m[1]} sacrifices ${m[3]}`, ctx);
    if (a && b && JSON.stringify(a.target || null) === JSON.stringify(b.target || null)) return { ...(a.target && { target: a.target }), effects: [...a.effects, ...b.effects] };
  }
  if ((m = new RegExp(`^(each opponent|each player|target opponent|target player) sacrifices (?:a|an|${N}) nontoken (creature|artifact|enchantment|land|permanent)s?(?: of their choice)?$`, 'i').exec(s))) {
    const r = sentence(`${m[1]} sacrifices ${m[2] ? `${m[2]} ` : 'a '}${m[3]}${m[2] && !/^(a|an)$/i.test(m[2]) ? 's' : ''}`.replace(/sacrifices a (artifact|enchantment)/i, 'sacrifices an $1'), ctx);
    if (r) return { ...r, effects: r.effects.map((e) => (e.sacrificeEach ? { ...e, sacrificeEach: { ...e.sacrificeEach, filter: `${e.sacrificeEach.filter}.nontoken`, label: `nontoken ${e.sacrificeEach.label}` } } : e)) };
  }
  if ((m = new RegExp(`^(each opponent|each player|target opponent|target player) sacrifices (?:a|an|${N}) (creature|artifact|enchantment|land|planeswalker|permanent|nonland permanent|creature or planeswalker|artifact or creature)s?(?: of their choice)?$`, 'i').exec(s))) {
    const filter = { 'nonland permanent': 'permanent.nonland', 'creature or planeswalker': 'creature|planeswalker', 'artifact or creature': 'artifact|creature' }[m[3].toLowerCase()] || m[3].toLowerCase();
    const n = /^(a|an)$/i.test(m[2] || 'a') ? 1 : num(m[2]);
    const eff = { sacrificeEach: { filter, n, label: m[3].toLowerCase() } };
    if (/^each/i.test(m[1])) return { effects: [{ ...eff, to: /player/i.test(m[1]) ? 'eachPlayer' : 'eachOpponent' }] };
    return { target: { filter: m[1].split(' ')[1].toLowerCase() }, effects: [{ ...eff, to: 'target' }] };
  }
  // a delayed trigger: "Its controller may draw up to two cards at the beginning of the next turn's
  // upkeep", "You draw a card at the beginning of the next turn's upkeep" (Arcane Denial)
  if ((m = new RegExp(`^(you|its controller|)(?: may)? ?draws? (?:up to )?${N} cards? at the beginning of the next (turn's upkeep|end step)$`, 'i').exec(s))) { // "Draw a card at the beginning of the next turn's upkeep" (Carrier Pigeons): you
    if (/^its/i.test(m[1]) && ctx.it !== 'target') return null;
    return { effects: [{ delayed: { step: /upkeep/.test(m[3]) ? 'upkeep' : 'end', nextTurn: /upkeep/.test(m[3]), do: [{ draw: num(m[2]) }] }, to: /^(?:you)?$/i.test(m[1]) ? 'you' : 'targetController' }] };
  }
  // Path to Exile, Assassin's Trophy: "Its controller may search their library for a basic land card, put
  // it onto the battlefield (tapped), then shuffle." (they pick, or find nothing)
  if (ctx.it === 'target' && (m = /^(?:its|that (?:creature|permanent)'s) controller may search their library for a basic land card, put (?:it|that card) onto the battlefield( tapped)?, then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic Land', to: 'battlefield', ...(m[1] && { tapped: true }), who: 'targetController' } }] };
  // The Scarab God: "When ~ dies, return it to its owner's hand at the beginning of the next end step"
  if (ctx.on?.includes('dies') && (m = /^return (?:it|~) to (its owner's hand|the battlefield(?: under its owner's control)?) at the beginning of the next end step$/i.exec(s))) return { effects: [{ returnAtEndStep: /hand/.test(m[1]) ? 'hand' : true }] };
  // "When ~ dies, put its counters on target creature you control." (Essence Channeler): the counters it had
  if (ctx.on?.includes('dies') && (m = /^put (?:its|~'s) counters on (target .+)$/i.exec(s)) && targetPhrase(m[1])) return { target: targetPhrase(m[1]), effects: [{ countersFromEvent: true }] };
  // Reality Shift: "Its controller manifests the top card of their library." (a face-down 2/2)
  if (ctx.it === 'target' && /^(?:its|that (?:creature|permanent)'s) controller manifests the top card of their library$/i.test(s)) return { effects: [{ manifest: 'targetController' }] };
  if (/^manifest the top card of your library$/i.test(s)) return { effects: [{ manifest: 'you' }] };
  // the controller of what was targeted: "Its controller creates a 3/3 green Ape creature token",
  // "Its controller loses 2 life", "Its controller gains life equal to its power"
  if (ctx.it === 'target' && (m = /^(?:its|that (?:creature|permanent)'s) controller (creates (.+)|loses (\d+) life|gains life equal to its power|gains (\d+) life)$/i.exec(s))) {
    if (m[2]) { const tok = parseCreate(m[2]); return tok ? { effects: [{ createToken: tok, to: 'targetController' }] } : null; }
    if (m[3]) return { effects: [{ loseLife: num(m[3]), to: 'targetController' }] };
    return { effects: [{ gainLife: { amount: m[4] ? num(m[4]) : 'targetPower', who: 'targetController' } }] };
  }
  // the player in the event: "defending player loses 1 life", "that player discards a card"
  // "defending player gets a poison counter" (Crypt Cobra), "target player gets two poison counters"
  if (ctx.on?.length && (m = new RegExp(`^defending player gets ${N} poison counters?$`, 'i').exec(s))) return { effects: [{ addPoison: num(m[1]), to: 'defendingPlayer' }] };
  // "At the beginning of each player's draw step, that player draws an additional card." (Kami of the Crescent Moon)
  if (ctx.on?.includes('eachDrawStep') && (m = new RegExp(`^that player draws (?:an additional card|${N} additional cards)$`, 'i').exec(s))) return { effects: [{ draw: m[1] ? num(m[1]) : 1, to: 'activePlayer' }] };
  // "Whenever a player casts a noncreature spell, they lose 1 life." (Mai, Scornful Striker): "they" is the caster
  if (ctx.on?.length && [].concat(ctx.on).every((o) => /Cast/.test(o)) && (m = /^they (lose|discard|mill) (\S+) (life|cards?)$/i.exec(s))) s = `that player ${m[1]}s ${m[2]} ${m[3]}`;
  if (ctx.on?.length && (m = /^(?:defending player|that player) (loses (\d+) life|discards (a|\d+) cards?|mills (\d+) cards?)$/i.exec(s))) {
    if (m[2]) return { effects: [{ loseLife: num(m[2]), to: 'eventPlayer' }] };
    if (m[3]) return { effects: [{ discard: m[3] === 'a' ? 1 : num(m[3]), to: 'eventPlayer' }] };
    return { effects: [{ mill: num(m[4]), to: 'eventPlayer' }] };
  }
  if (ctx.on?.length && (m = /^~ deals (\d+) damage to (?:that player|defending player)$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eventPlayer' }] };
  // Hellrider: "~ deals 1 damage to the player or planeswalker it's attacking" (or battle): what was attacked
  if (ctx.on?.length && (m = /^~ deals (\d+) damage to the player(?:,? or planeswalker|, planeswalker,? or battle) (?:it|that creature)['’]s attacking$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eventDefender' }] };
  if ((m = /^counter target (activated or triggered ability|spell, activated ability, or triggered ability)$/i.exec(s))) return { target: { filter: /^spell/i.test(m[1]) ? 'spell.orAbility' : 'spell.ability' }, effects: [{ counter: 'target' }] };
  if ((m = /^counter (.+) unless its controller pays ((?:\{[0-9WUBRGC]\})+)$/i.exec(s)) && t(m[1])?.filter.startsWith('spell')) return { target: t(m[1]), effects: [{ counterUnless: m[2] }] };
  if ((m = /^counter (.+)$/i.exec(s)) && t(m[1])?.filter.startsWith('spell')) return { target: t(m[1]), effects: [{ counter: 'target' }] };
  if ((m = /^switch (.+?)['’]s power and toughness until end of turn$/i.exec(s))) { const r = recipient(m[1], ctx); if (r?.to) return { effects: [{ switchPt: true, to: r.to }] }; if (t(m[1])) return { target: t(m[1]), effects: [{ switchPt: true, to: 'target' }] }; return null; }
  // "~ deals 5 damage divided as you choose among any number of targets" / "one or two target creatures"
  if ((m = /^(?:~|it) deals (\d+) damage divided as you choose among (one or two|one, two, or three|any number of) (targets|target creatures(?: and\/or planeswalkers)?)$/i.exec(s))) return { target: { filter: m[3] === 'targets' ? 'any' : /planeswalkers/.test(m[3]) ? 'creature|planeswalker' : 'creature', upTo: Math.min(Number(m[1]), { 'one or two': 2, 'one, two, or three': 3 }[m[2].toLowerCase()] || 20) }, effects: [{ damageSplit: Number(m[1]) }] };
  // Threaten: "gain control of target creature until end of turn"; Mind Flayer: "… for as long as you control ~"
  if ((m = /^(?:until end of turn, )?gain control of (.+?)(?: (until end of turn)| for as long as you control ~)?$/i.exec(s)) && t(m[1]) && !/\b(?:each|all|up to)\b/i.test(m[1])) {
    const eot = m[2] || /^until end of turn, /i.test(s);
    return { target: t(m[1]), effects: [{ gainControl: eot ? 'eot' : / for as long as /i.test(s) ? 'source' : true }] };
  }
  // "Regenerate ~", "Regenerate target creature", "Regenerate each creature you control": a shield until end of turn
  if ((m = /^regenerate (it|that creature|this creature|this permanent)$/i.exec(s))) return { effects: [ctx.it === 'target' && /^(it|that creature)$/i.test(m[1]) ? { regenerate: true } : { regenerate: true, to: 'self' }] };
  if ((m = /^regenerate (.+)$/i.exec(s)) && r(m[1])) return aimed(r(m[1]), [{ regenerate: true }]);
  if ((m = /^(tap|untap) ~$/i.exec(s))) return { effects: [{ tap: m[1].toLowerCase() === 'tap', to: 'self' }] }; // Retrofitter Foundry
  // "Put target artifact card from your graveyard on top of your library" (Academy Ruins), "… on the bottom of its owner's library"
  if ((m = /^put (.+?) on (top|the bottom) of (?:your|its owner's) library$/i.exec(s)) && /^this (?:creature|permanent|artifact|enchantment)$/i.test(m[1])) m[1] = '~';
  if (m && /^put /i.test(s) && (m[1] === '~' || t(m[1]))) return m[1] === '~' ? { effects: [{ tuck: m[2] === 'top' ? 'top' : 'bottom', to: 'self' }] } : { target: t(m[1]), effects: [{ tuck: m[2] === 'top' ? 'top' : 'bottom', to: 'target' }] };
  if ((m = /^(tap|untap) (.+)$/i.exec(s)) && (t(m[2]) || /^(enchanted|equipped) creature$/i.test(m[2]))) return aimed(r(m[2]), [{ tap: m[1].toLowerCase() === 'tap' }]);
  if ((m = /^(.+?) (?:has|have) base power and toughness (\d+)\/(\d+) until end of turn$/i.exec(s)) && r(m[1])) return aimed(r(m[1]), [{ basePt: [Number(m[2]), Number(m[3])] }]);
  if ((m = /^(.+?) gets? ([+-]\d+)\/([+-]\d+) until end of turn$/i.exec(s))) {
    if (m[1] === '~') return { effects: [{ pump: [Number(m[2]), Number(m[3])], to: 'self' }] };
    if (t(m[1])) return { target: t(m[1]), effects: [{ pump: [Number(m[2]), Number(m[3])] }] };
  }
  if ((m = /^(.+?) gains? (flying|haste|trample|lifelink|deathtouch|vigilance|first strike|indestructible|hexproof|shroud|menace) until end of turn$/i.exec(s))) {
    if (m[1] === '~') return { effects: [{ grantKeyword: m[2].toLowerCase(), to: 'self' }] };
    if (t(m[1])) return { target: t(m[1]), effects: [{ grantKeyword: m[2].toLowerCase() }] };
  }
  if ((m = new RegExp(`^put ${N} ((?:[+-]\\d+/[+-]\\d+|shield|stun|flying|first strike|deathtouch|lifelink|vigilance|trample|hexproof|menace|reach|indestructible|haste)) counters? on (.+)$`, 'i').exec(s))) {
    const add = m[2] === '+1/+1' ? num(m[1]) : { n: num(m[1]), kind: m[2] };
    if (m[3] === '~') return { effects: [{ addCounter: add, to: 'self' }] };
    if (t(m[3])) return { target: t(m[3]), effects: [{ addCounter: add }] };
  }
  // any other named counter on itself: "put a page counter on ~", "put a charge counter on ~"
  if ((m = new RegExp(`^put ${N} ([a-z]+) counters? on ~$`, 'i').exec(s)) && !/^(each|that|those|the|another)$/.test(m[2])) return { effects: [{ addCounter: { n: num(m[1]), kind: m[2] }, to: 'self' }] };
  if ((m = new RegExp(`^create ${N} tokens? that's a copy of (.+?)(, except it isn't legendary)?$`, 'i').exec(s))) {
    const n = num(m[1]);
    if (m[3]) { const tp = t(m[2]); return tp && /^creature(\.you)?$/.test(tp.filter) && !tp.upTo && !tp.count ? { target: tp, effects: [{ copyToken: n, notLegendary: true }] } : null; }
    if (m[2] === '~' || /^this (?:creature|artifact|enchantment|permanent)$/i.test(m[2])) return { effects: [{ copyToken: n, to: 'self' }] };
    const tp = t(m[2]);
    if (tp && /^(creature|artifact|permanent|artifact\|creature|creature\|artifact)(\.(you|other|nonlegendary))*$/.test(tp.filter) && !tp.upTo && !tp.count) return { target: tp, effects: [{ copyToken: n }] };
    return null;
  }
  if ((m = /^create (.+)$/i.exec(s))) { const tok = parseCreate(m[1]); return tok ? { effects: [{ createToken: tok }] } : null; }
  if ((m = /^bolster (\d+|X)$/i.exec(s)) && m[1] !== 'X') return { effects: [{ bolster: Number(m[1]) }] };
  if (/^(?:~|it|this creature) explores$/i.test(s)) return { effects: [{ explore: true, to: 'self' }] };
  if ((m = /^(target creature you control) explores$/i.exec(s))) return { target: t(m[1]), effects: [{ explore: true }] };
  // "You may play an additional land this turn" (Explore, Escape to the Wilds)
  if ((m = new RegExp(`^you may play (an|${N}) additional lands? this turn$`, 'i').exec(s))) return { effects: [{ extraLand: /^an$/i.test(m[1]) ? 1 : num(m[2] || m[1]) }] };
  if ((m = /^HANDPICK (target-opponent|target-player|each-opponent|that-player|defending-player) (look|reveal) (\d+) (\d+)( exile| exileUntil)? :: (.+)$/.exec(s))) {
    const pick = { handPick: { cards: JSON.parse(m[6]), min: Number(m[3]), max: Number(m[4]), ...(m[2] === 'look' && { look: true }), ...(m[5] && { then: m[5].trim() }) } };
    if (m[1] === 'each-opponent') return { effects: [{ ...pick, to: 'eachOpponent' }] };
    if (m[1] === 'that-player' || m[1] === 'defending-player') return ctx.on?.length ? { effects: [{ ...pick, to: 'eventPlayer' }] } : null;
    return { target: { filter: m[1] === 'target-opponent' ? 'opponent' : 'player' }, effects: [{ ...pick, to: 'target' }] };
  }
  if ((m = /^IMPULSE (\d+)( NEXT| ENDSTEP)?$/.exec(s))) return { effects: [{ impulse: Number(m[1]), ...(m[2] === ' NEXT' && { untilNext: true }), ...(m[2] === ' ENDSTEP' && { untilEndStep: true }) }] };
  // "Put that many +1/+1 counters on ~" (the number from the trigger's event: cards discarded)
  if (/^put that many \+1\/\+1 counters on ~$/i.test(s)) return { effects: [{ addCounter: { forEach: 'eventN', times: 1 }, to: 'self' }] };
  // the trigger's amount ("Whenever you gain life, …"): "that many", "that much"
  const tm = /^put that many (\+1\/\+1|[a-z]+) counters on (target .+|~)$/i.exec(s);
  if (tm) {
    const n = { forEach: 'eventN', times: 1 };
    if (tm[2] === '~') return { effects: [{ addCounter: { n, kind: tm[1] }, to: 'self' }] };
    const tp = targetPhrase(tm[2]);
    if (tp && !tp.upTo && !tp.count) return { target: tp, effects: [{ addCounter: { n, kind: tm[1] } }] };
  }
  // "When ~ leaves the battlefield, target opponent loses life equal to its power." (as it last was)
  if (ctx.on?.includes('leaves') && (m = /^(target opponent|target player|each opponent) loses life equal to (?:its|~'s) power$/i.exec(s))) return /^each/i.test(m[1]) ? { effects: [{ loseLife: { forEach: 'eventPower', times: 1 }, to: 'eachOpponent' }] } : { target: { filter: m[1].replace(/^target /i, '').toLowerCase() }, effects: [{ loseLife: { forEach: 'eventPower', times: 1 } }] };
  // "When ~ dies, you gain life equal to its power." (Bottle Golems: as it last was)
  if (ctx.on?.some((o) => o === 'dies' || o === 'leaves') && (ctx.it ?? 'self') === 'self' && (m = /^you gain life equal to (?:its|~'s) (power|toughness)$/i.exec(s))) return { effects: [{ gainLife: { forEach: m[1] === 'power' ? 'eventPower' : 'eventToughness', times: 1 } }] };
  // energy: "you get {E}{E}", "you get that many {E}" (combat damage: the damage dealt)
  if ((m = /^you get ((?:\{E\})+)$/i.exec(s))) return { effects: [{ getEnergy: m[1].length / 3 }] };
  if (ctx.on?.length && /^you get that many \{E\}$/i.test(s)) return { effects: [{ getEnergy: { forEach: 'eventN', times: 1 } }] };
  // "each opponent loses 1 life and you gain that much life" (extort, Syndic of Tithes): what they actually lost, added up
  if ((m = /^each opponent loses (\d+|one|two|three) life and you gain that much life$/i.exec(s))) return { effects: [{ drainOpponents: { n: num(m[1]) } }] };
  if ((m = /^(target opponent|target player|each opponent) loses that much life$/i.exec(s))) return /^each/i.test(m[1]) ? { effects: [{ loseLife: { forEach: 'eventN', times: 1 }, to: 'eachOpponent' }] } : { target: { filter: m[1].replace(/^target /i, '').toLowerCase() }, effects: [{ loseLife: { forEach: 'eventN', times: 1 } }] };
  if (/^you gain that much life$/i.test(s)) return { effects: [{ gainLife: { forEach: 'eventN', times: 1 } }] };
  if ((m = /^investigate( twice)?$/i.exec(s))) return { effects: [{ createToken: { kind: 'Clue', n: m[1] ? 2 : 1 } }] };
  // "you lose 1 life and create a 1/1 …" (Bitterblossom): both halves templates, one target at most
  if ((m = /^(.+?) and ((?:create|draw|scry|surveil|investigate|you gain|you lose|mill|put|untap|after this) .+)$/i.exec(s))) {
    const x = sentence(m[1], ctx), y = sentence(m[2][0].toUpperCase() + m[2].slice(1), x?.target ? { ...ctx, it: 'target' } : ctx);
    if (x && y && !(x.target && y.target)) return { target: x.target || y.target, effects: [...x.effects, ...y.effects] };
  }
  if ((m = SEARCH.exec(s))) {
    const type = m[1].toLowerCase() === 'a land card' ? 'Land' : m[1].toLowerCase() === 'a snow land card' ? 'Snow Land' : m[2] ? `Basic Land.${m[2]}` : m[3] || 'Basic Land';
    if (type.includes('.')) return { effects: [{ search: { type: `Basic ${m[2]}`, to: m[4].startsWith('onto') ? 'battlefield' : 'hand', ...(m[5] ? { tapped: true } : {}) } }] }; // "basic Forest": both words on the type line
    return { effects: [{ search: { type, to: m[4].startsWith('onto') ? 'battlefield' : 'hand', ...(m[5] ? { tapped: true } : {}) } }] };
  }
  // "a basic Plains, Island, or Swamp card" (the Landscapes): one of those basic types
  if ((m = /^search your library for a basic ((?:Plains|Island|Swamp|Mountain|Forest)(?:, (?:Plains|Island|Swamp|Mountain|Forest))*,? or (?:Plains|Island|Swamp|Mountain|Forest)) card, (?:reveal it, )?put it (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic', anyOf: m[1].split(/,? or |, /), to: m[2].startsWith('onto') ? 'battlefield' : 'hand', ...(m[3] ? { tapped: true } : {}) } }] };
  if ((m = /^search your library for up to two basic land cards that share a land type, put them onto the battlefield( tapped)?, then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic Land', n: 2, to: 'battlefield', shareType: true, ...(m[1] ? { tapped: true } : {}) } }] };
  if ((m = /^search your library for up to two basic land cards, (?:reveal them, )?put them (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic Land', n: 2, to: m[1].startsWith('onto') ? 'battlefield' : 'hand', ...(m[2] ? { tapped: true } : {}) } }] };
  // "you create a Treasure token" (a trigger about another creature says who does it)
  if ((m = /^you (create|draw|scry|surveil|investigate|mill|proliferate) (.+)$/i.exec(s))) return sentence(`${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}`, ctx);
  // Angelic Destiny: "When enchanted creature dies, return this card to its owner's hand"
  if (ctx.on?.length && ctx.on.every((o) => o === 'dies') && ctx.it === 'eventObject' && /^return (?:this card|~) to its owner's hand$/i.test(s)) return { effects: [{ returnSource: 'hand' }] };
  return abilitySentence(s, ctx); // more templates (drafter-abilities.js)
}

// Split on ". " outside quotes (a token's quoted abilities keep their own sentences).
function splitSentences(text) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQ = !inQ;
    if (!inQ && ch === '.' && /\s/.test(text[i + 1] || '')) { out.push(cur); cur = ''; i++; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// A run of sentences -> one script part { target?, upTo?, do } (at most one target), or null.
// Two targeted sentences in one ability (partOf0): 'T' for a step on the target, 'S' for one only on you, null otherwise
const TWO_STD = /^(destroy|exile|damage|tap|pump|addCounter|grantKeyword|toHand|untap|counter)$/, TWO_TO = /^(gainLife|draw)$/, TWO_SELF = /^(draw|mill|scry|gainLife|surveil|createToken)$/;
function twoTargetKind(e) {
  const ks = Object.keys(e).filter((k) => k !== 'to');
  if (ks.every((k) => TWO_STD.test(k)) && (!('to' in e) || e.to === 'target') && (!('counter' in e) || e.counter === 'target')) return 'T';
  if (ks.every((k) => TWO_TO.test(k)) && e.to === 'target') return 'T';
  if (ks.every((k) => TWO_SELF.test(k)) && (!('to' in e) || e.to === 'you')) return 'S';
  return null;
}
const aimAt = (e, slot) => (twoTargetKind(e) !== 'T' ? e : 'counter' in e ? { ...e, counter: slot } : { ...e, to: slot });
export function partOf(text, ctx0 = {}) { return partOf0(text, ctx0) || deckBody(text, ctx0); } // deckBody: drafter-decks.js
function partOf0(text, ctx0) {
  // A wheel of your own hand: "Discard all the cards in your hand, then draw that many cards." / "You may
  // discard all the cards in your hand. If you do, draw that many cards." (Forgotten Creation)
  const wh = /^(You may discard all the cards in your hand\. If you do,|Discard (?:all the cards in your hand|your hand), then) draw that many cards\.?$/i.exec(text.trim());
  if (wh) return { ...(/^You may/i.test(wh[1]) && { may: true }), do: [{ wheelHand: true }] };
  // "You may sacrifice a land. If you do, search …" / "You may discard a card. If you do, draw two cards.":
  // a choice that is paid as it resolves; the rest happens only if it was (resolving marks 'paid')
  const pd = /^You may (sacrifice (a|an|another) ([a-z]+)|discard a card)\. If you do, (.+)$/i.exec(text.trim());
  if (pd) {
    const inner = partOf(pd[4][0].toUpperCase() + pd[4].slice(1), ctx0);
    const kind = pd[3] && { creature: 'creature', land: 'land', artifact: 'artifact', enchantment: 'enchantment', permanent: 'permanent' }[pd[3].toLowerCase()];
    if (!inner || inner.may || (pd[1] && !/^discard/i.test(pd[1]) && !kind)) return null;
    const cost = /^discard/i.test(pd[1]) ? { discard: 1, mark: 'paid' } : { sacrificeEach: { filter: `${kind}${pd[2].toLowerCase() === 'another' ? '.other' : ''}`, n: 1, label: kind }, to: 'you', mark: 'paid' };
    return { ...inner, may: true, do: [cost, ...inner.do.map((e) => ({ ...e, ifMarked: 'paid' }))] };
  }
  // "You may pay {X}. When you do, put X +1/+1 counters on this creature." (Wildborn Preserver)
  if (/^You may pay \{X\}\. When you do, put X \+1\/\+1 counters on (?:~|this creature)\.?$/i.test(text.trim())) return { do: [{ mayPay: { xUpTo: 20 }, mark: 'paid' }, { addCounter: { forEach: 'paidX', times: 1 }, to: 'self', ifMarked: 'paid' }] };
  // "You may pay {2}. If you do, draw a card." (Dawn of Hope, Mentor of the Meek): asked as it resolves
  const pp = /^You may pay (\{\d+\}|\{X\}, where X is less than or equal to the amount of life you gained)\. If you do, (.+)$/i.exec(text.trim());
  if (pp) {
    const x = /^\{X\}/.test(pp[1]);
    const rest = pp[2].replace(/^draw X cards\b/, 'draw 7777 cards');
    const inner = partOf(rest[0].toUpperCase() + rest.slice(1), ctx0);
    if (!inner || inner.may || inner.target) return null;
    const effs = inner.do.map((e) => (x && e.draw === 7777 ? { draw: { forEach: 'paidX', times: 1 } } : e));
    if (x && !inner.do.some((e) => e.draw === 7777)) return null;
    return { ...inner, do: [{ mayPay: x ? { xUpTo: { forEach: 'eventN', times: 1 } } : pp[1], mark: 'paid' }, ...effs.map((e) => ({ ...e, ifMarked: 'paid' }))] };
  }
  const ctx = { ...ctx0 };
  const out = { do: [] };
  let may = false;
  let body = text.trim().replace(/\.$/, '').replace(/\."$/, '"');
  if (/^you may /i.test(body)) { may = true; body = body.replace(/^you may /i, ''); body = body[0].toUpperCase() + body.slice(1); }
  // Threaten's older wordings, as Act of Treason has it
  body = body.replace(/^Untap (target [^.]+?) and gain control of it until end of turn\. (?:That creature|It) gains haste until end of turn/, 'Gain control of $1 until end of turn. Untap that creature. It gains haste until end of turn');
  body = body.replace(/^Until end of turn, you gain control of (target [^.]+?) and it gains haste\. Untap (?:that creature|it)/, 'Gain control of $1 until end of turn. Untap that creature. It gains haste until end of turn');
  // "create a 1/1 colorless Eldrazi Scion creature token. It has "Sacrifice this token: Add {C}."": as if printed "with …"
  body = body.replace(/(\bcreate [^".]+? creature tokens?)\. (?:It has|They have) ("[^"]+")/i, '$1 with $2').replace(/\."$/, '"');
  // "Draw a card, then discard a card" etc are not templates; split on ". " and on ", then "
  // impulse draw: "Exile the top card of your library. You may play that card this turn."
  body = body.replace(new RegExp(`Exile the top (card|${N} cards|X cards) of your library\\. (?:You may play (?:that card|them|those cards|it|cards exiled this way) (this turn|until the end of your next turn|until your next end step)|(Until end of turn|Until the end of your next turn), you may play (?:that card|them|those cards|it|cards exiled this way))(?=\\.|$)`, 'i'), (_, w, k, a, b) => `IMPULSE ${w === 'card' ? 1 : w === 'X cards' ? 'X' : num(k)}${/next turn/i.test(a || b || '') ? ' NEXT' : /next end step/i.test(a || '') ? ' ENDSTEP' : ''}`);
  // Ponder: "Look at the top three cards of your library, then put them back in any order. You may shuffle."
  body = body.replace(new RegExp(`^Look at the top ${N} cards of your library, then put them back in any order(\\. You may shuffle(?: your library)?)?(?=\\.|$)`, 'i'), (_, k, sh) => `ARRANGE ${num(k)}${sh ? ' SHUFFLE' : ''}`);
  // Digging: "Look at the top four cards of your library. You may reveal an artifact card from among
  // them and put it into your hand. Put the rest on the bottom of your library in a random order."
  body = body.replace(new RegExp(`(?:Look at|Reveal) the top ${N} cards of your library\\. You may (?:reveal|put) an? ([A-Za-z ,'-]+?) card from among them (?:and put (?:it|that card) )?(into your hand|onto the battlefield(?: tapped)?)\\. Put the rest (on the bottom of your library in (?:any|a random) order|into your graveyard)(?=\\.|$)`, 'i'),
    (all, k, kinds, to, rest) => (digKinds(kinds) ? `DIG ${num(k)} ${to.startsWith('into') ? 'hand' : /tapped/.test(to) ? 'battlefieldTapped' : 'battlefield'} ${/graveyard/.test(rest) ? 'graveyard' : /any order/.test(rest) ? 'anyOrder' : 'bottom'} :: ${kinds}` : all));
  // "Look at the top two cards of your library. Put one of them into your hand and the other on the bottom
  // of your library." (Sea Gate Oracle, Forbidden Alchemy): one of them, not optional
  body = body.replace(new RegExp(`(?:Look at|Reveal) the top ${N} cards of your library\\. Put (one|two|three|up to two) of them into your hand and the (?:other|rest) (on the bottom of your library(?: in (?:any|a random) order)?|into your graveyard)(?=\\.|$)`, 'i'),
    (all, k, one, rest) => `DIG ${num(k)} hand ${/graveyard/.test(rest) ? 'graveyard' : /any order/.test(rest) ? 'anyOrder' : 'bottom'} ${/^one$/i.test(one) ? 'ONE' : /^up to/i.test(one) ? 'UPTO2' : `EXACT${num(one)}`} :: `);
  // Ram Through: the trample rider joins the bite (drafter-abilities.js); Skull Raid: the "difference" draw joins the discard
  body = body.replace(/^(Target creature you control deals damage equal to its power to target (?:creature|creature or planeswalker) you don't control)\. If the creature you control has trample, excess damage is dealt to (?:that creature's|that permanent's|its) controller instead$/, '$1 TRAMPLEEXCESS');
  body = body.replace(/^Copy (target instant or sorcery spell(?: you control)?)\. You may choose new targets for the copy$/, 'COPYSPELL $1'); // Nivix Guildmage, Mirrorpool
  body = body.replace(/^Return target creature card from your graveyard to the battlefield\. You gain life equal to (?:that creature's|its) toughness$/, 'REANIMATEGAINTOUGH'); // Cleric Class level 3
  body = body.replace(/^Reveal the top card of your library and put that card into your hand\. You lose life equal to its mana value$/, 'BOBREVEAL'); // Dark Confidant
  body = body.replace(/^(Return target [^.]+? to its owner's hand)\. If you controlled that permanent, draw a card$/, '$1 BOUNCEDRAWIFMINE'); // Boomerang Basics
  body = body.replace(/^Choose target creature you control and target creature you don't control\. If ([^,]+), the creature you control gets ([+-]\d+)\/([+-]\d+)(?: and gains ([a-z ]+))? until end of turn\. Then those creatures fight each other$/, (_, c, p, t, k) => `BRAWL ${p}/${t} ${k || ''} IF ${c}`); // Blizzard Brawl
  body = body.replace(/^Exile (any number of target [^.]+|(?:another )?target [^.]+)\. Return (?:those cards|that card|it) to the battlefield under (?:their|its) owners?'s? control at the beginning of the next end step$/, 'EXILEUNTILEND $1'); // Eerie Interlude
  body = body.replace(/^(Exile target opponent's graveyard)\. For each creature card exiled this way, create (.+)$/, 'GRAVESPIRITS $2'); // Release to Memory
  body = body.replace(/^Counter target spell\. Create X (.+), where X is that spell's mana value$/, 'COUNTERTOKENS $1'); // Access Denied
  body = body.replace(/^Destroy target creature\. Its controller loses life equal to its power plus its toughness$/, 'Destroy target creature LOSEPT'); // Phthisis
  body = body.replace(/^(~ deals \d+ damage to target creature)\. Excess damage is dealt to that creature's controller instead$/, '$1 EXCESSCONTROLLER'); // Pigment Storm
  body = body.replace(/^(~ deals \d+ damage to target [^.]+)\. You gain life equal to the excess damage dealt this way$/, '$1 EXCESSLIFE'); // Razor Rings
  body = body.replace(/^Exile target ([^.]+)\. If it was dealt damage this turn, (create [^.]+)$/, 'EXILEIFDAMAGED $1 :: $2'); // Sold Out
  body = body.replace(/^(?:[Yy]ou may p|P)ay ((?:\{[^}]+\})+) and sacrifice an? ([a-z]+)\. If you do, (.+)$/, 'MAYPAYSAC $1 :: $2 :: $3'); // Sokenzan Smelter
  body = body.replace(/^[Ii]t gains flying until end of turn if you control a creature with flying\. The same is true for (.+)$/, 'ORATOR flying, $1'); // Thunderous Orator
  body = body.replace(/^Destroy target (creature|artifact|creature or planeswalker) if it has mana value (\d+) or less\. (?:Revolt — )?Destroy that (?:creature|permanent) if it has mana value (\d+) or less instead if a permanent left the battlefield under your control this turn$/, 'FATALPUSH $1 :: $2 :: $3'); // Fatal Push
  body = body.replace(/^Choose (two|three) target creature cards in your graveyard\. Sacrifice a creature\. If you do, return the chosen cards to the battlefield( tapped)?$/, 'VICTIMIZE $1$2'); // Victimize
  body = body.replace(/^Destroy all creatures, then return a creature card put into a graveyard this way to the battlefield under your control\. It's a black Zombie in addition to its other colors and types/, 'WRATHRETURNONE'); // Necromantic Selection
  body = body.replace(/^Until end of turn, target creature gets ([+-]\d+\/[+-]\d+) and gains "When (?:this creature|~) dies, return it to the battlefield under its owner's control\.?"$/, 'DIESRETURN $1'); // Demonic Gifts
  body = body.replace(/^(Return (?:up to (?:one|two|three) )?target [^.]+ to the battlefield)\. Put a \+1\/\+1 counter on (?:each of those creatures|it|that creature)$/, '$1 WITHCOUNTER'); // Smile at Death
  body = body.replace(/^Exile (X|two|three|7777) target creatures\. For each creature exiled this way, its controller creates ([^.]+)$/, 'EXILEEACHTOKEN $1 :: $2'); // Curse of the Swine
  body = body.replace(/^(Each (?:other player|opponent) discards a card)\. You draw a card for each card discarded this way$/, '$1 SYPHON'); // Syphon Mind
  body = body.replace(/^(Search your library for an? [^.]+? card) and put (?:that card|it) onto the battlefield\. Then shuffle$/, '$1, put it onto the battlefield, then shuffle'); // Spoils of Victory
  body = body.replace(/^(Counter target [^.]+)\. If that spell is countered this way, exile it instead of putting it into its owner's graveyard$/, '$1 EXILEINSTEAD');
  body = body.replace(/^Choose odd or even\. (Destroy|Exile) each (other )?creature with mana value of the chosen quality$/, 'ODDEVEN $1 $2');
  body = body.replace(/^(Target opponent discards (two|three) cards)\. If fewer than \2 cards were discarded this way, you draw cards equal to the difference$/, '$1 DRAWDIFF');
  // "Reveal the top five cards of your library. Put up to two instant and/or sorcery cards from among them into
  // your hand and the rest into your graveyard." (Pieces of the Puzzle)
  body = body.replace(new RegExp(`(?:Look at|Reveal) the top ${N} cards of your library\\. Put up to (two|three) ([A-Za-z ,'/-]+?) cards from among them into your hand and the rest (on the bottom of your library in (?:any|a random) order|into your graveyard)(?=\\.|$)`, 'i'),
    (all, k, n, kinds, rest) => (digKinds(kinds.replace(/ and\/or /g, ' or ')) ? `DIG ${num(k)} hand ${/graveyard/.test(rest) ? 'graveyard' : /any order/.test(rest) ? 'anyOrder' : 'bottom'} UPTO${num(n)} :: ${kinds.replace(/ and\/or /g, ' or ')}` : all));
  // "You may reveal any number of creature cards from among them and put them into your hand"
  body = body.replace(new RegExp(`(?:Look at|Reveal) the top ${N} cards of your library\\. You may reveal any number of ([A-Za-z ,'-]+?) cards from among them and put them into your hand\\. Put the rest (on the bottom of your library in (?:any|a random) order|into your graveyard)(?=\\.|$)`, 'i'),
    (all, k, kinds, rest) => (digKinds(kinds) ? `DIG ${num(k)} hand ${/graveyard/.test(rest) ? 'graveyard' : /any order/.test(rest) ? 'anyOrder' : 'bottom'} ANY :: ${kinds}` : all));
  // Mulch, Sylvan Messenger: "Reveal the top four cards of your library. Put all land cards revealed this
  // way into your hand and the rest into your graveyard."
  body = body.replace(new RegExp(`Reveal the top ${N} cards of your library\\. Put all ([A-Za-z ,'-]+?) cards revealed this way into your hand and the rest (on the bottom of your library in (?:any|a random) order|into your graveyard)(?=\\.|$)`, 'i'),
    (all, k, kinds, rest) => (digKinds(kinds) ? `DIG ${num(k)} hand ${/graveyard/.test(rest) ? 'graveyard' : /any order/.test(rest) ? 'anyOrder' : 'bottom'} ALL :: ${kinds}` : all));
  // Thoughtseize / Duress: "Target opponent reveals their hand. You choose a nonland card from it. That
  // player discards that card." (or "Look at target opponent's hand. You may choose …")
  body = body.replace(/(?:^|(?<=\. ))(?:(target opponent|target player|each opponent|that player|defending player) reveals (?:their|his or her) hand|look at (target opponent|target player)'s hand)(?:\. You|,? and you) (may )?choose (a|an|one|two|three|up to (?:one|two|three)) ((?:[a-z-]+(?:,| or)? )*?)cards?(?: with mana value (\d+) or (less|greater))? from (?:it|among them)(?: with mana value (\d+) or (less|greater))?(\. (?:That player|They|That opponent) discards? (?:that card|those cards|it|them)|(?: and exile|\. Exile) (?:that card|it) until ~ leaves the battlefield| and exile (?:that card|it|them|those cards)|\. Exile (?:that card|it|them|those cards)|\. If you do, (?:that player |they )?(?:discards? (?:that card|it)|exiles? (?:that card|it)))(?=\.|$)/i,
    (all, who1, who2, may, n, kinds, mv1, lg1, mv2, lg2, then) => {
      const cards = handCards(kinds);
      if (!cards) return all;
      const mv = mv1 || mv2, lg = lg1 || lg2;
      if (mv) cards[lg.toLowerCase() === 'less' ? 'mvLe' : 'mvGe'] = Number(mv);
      const up = /^up to /i.test(n);
      const k = num(n.replace(/^up to /i, '').replace(/^an?$/i, 'one'));
      return `HANDPICK ${(who1 || who2).toLowerCase().replace(' ', '-')} ${who2 ? 'look' : 'reveal'} ${may || up ? 0 : k} ${k}${/until/i.test(then) ? ' exileUntil' : /exile/i.test(then) ? ' exile' : ''} :: ${JSON.stringify(cards)}`;
    });
  // Herald's Horn: "Look at the top card of your library. If it's a … card, you may reveal it and put it into your hand."
  body = body.replace(/^(Look at the top card of your library)\. (If it's an? [^.]+? card(?: of the chosen type)?, (?:you may )?(?:reveal it and )?put it into your hand)$/i, (_, a, b) => `${a}; ${b}`);
  // Kicker's "instead": "~ deals 2 damage to any target. If this spell was kicked, it deals 4 damage
  // instead." -> 2 + 2 for each time it was kicked; "… create five of those tokens instead".
  let ki = /^(.+?)\. If this spell was kicked, (?:it deals (\w+) damage(?: to that (?:permanent|creature|player|permanent or player))?|create (\w+) of those tokens) instead$/i.exec(body);
  if (ki) {
    const base = partOf(ki[1], ctx0);
    const key = ki[2] ? 'damage' : 'copyToken';
    const was = base?.do.filter((e) => typeof e[key] === 'number');
    if (!base || was.length !== 1) return null;
    const n = num(ki[2] || ki[3]);
    return { ...base, do: base.do.map((e) => (e === was[0] ? { ...e, [key]: { forEach: 'kicked', times: n - e[key], plus: e[key] } } : e)) };
  }
  // "~ deals 2 damage to target creature or planeswalker. If this spell's additional cost was paid, ~ deals 4 damage instead." (Voltage Surge)
  const ap = /^(.+?)\. If this spell's additional cost was paid, (?:~|it) deals (\w+) damage instead$/i.exec(body);
  if (ap) {
    const base = partOf(ap[1], ctx0);
    const was = base?.do.filter((e) => typeof e.damage === 'number');
    if (!base || was.length !== 1) return null;
    return { ...base, do: base.do.map((e) => (e === was[0] ? { ...e, damage: { forEach: 'additionalPaid', times: num(ap[2]) - e.damage, plus: e.damage } } : e)) };
  }
  body = body.replace(/, then return (two|three|a) creature cards? at random from your graveyard/i, (x) => `. ${x.slice(7, 8).toUpperCase()}${x.slice(8)}`); // Moldgraf Monstrosity
  // "~ deals 3 damage to target creature. If that creature would die this turn, exile it instead."
  const exi = /^(.+?)\. If (?:(?:that|the) (?:creature|permanent|creature or planeswalker)|a creature dealt damage this way) would die this turn, exile it instead$/i.exec(body); // Pillar of Flame
  if (exi) {
    const base = partOf(exi[1], ctx0);
    if (!base?.target || base.target2 || base.may) return null;
    return { ...base, do: [{ exileIfDies: true }, ...base.do] };
  }
  { const dp = !may && deckPart(body, ctx0); if (dp) return dp; } // "If …, it deals 3 damage instead" (drafter-decks.js)
  const parts = splitSentences(body);
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    const r = sentence(p.trim().replace(/^then,? (?=\S)/i, ''), ctx);
    // "Draw a card, then transform this creature": two steps no rule reads as one
    if (!r) {
      const cut = /["“]/.test(p) ? -1 : p.lastIndexOf(', then ');
      if (cut < 1 || (/, then that player /.test(p) && !/\btarget (?:player|opponent)\b/.test(p))) return null; // "that player": whose permanent it was (Dinrova Horror)
      const next = p.slice(cut + 7);
      parts.splice(pi, 1, p.slice(0, cut), next[0].toUpperCase() + next.slice(1));
      pi--;
      continue;
    }
    // two targeted sentences: "Destroy target creature you don't control. Put a +1/+1 counter on up to one target creature you
    // control." (Closing Statement): the first acts on the first target, the second on the second (standard effects only)
    // Also "Counter target spell. … Untap target land." (Sokka's Haiku) and "… deals 3 damage to any target. Target player
    // gains 3 life." (Lorehold Command); steps that act only on you ("draw a card, then mill three cards") stay as they are.
    if (r.target && out.target && !out.target2 && !out.upTo && !out.count && !r.target.count && (r.target.upTo == null || r.target.upTo === 1) && !r.target2 && !r.second
      && [...out.do, ...r.effects].every((e) => twoTargetKind(e))) {
      out.do = out.do.map((e) => aimAt(e, 'target1'));
      out.target2 = r.target.filter;
      if (r.target.upTo) out.upTo2 = true;
      out.do.push(...r.effects.map((e) => aimAt(e, 'target2')));
      continue;
    }
    if (r.target) {
      if (out.target) return null;
      out.target = r.target.filter;
      if (r.target.upTo) out.upTo = r.target.upTo;
      if (r.target.count) out.count = r.target.count; // "two target creatures", "X target creatures"
      ctx.it = 'target'; // "Put a +1/+1 counter on target creature. It gains trample…"
    } else if (r.effects.length && r.effects.every((e) => e.to === 'self')) ctx.it = 'self'; // "Put a +1/+1 counter on ~. It can't be blocked this turn."
    // "Untap all creatures you control. They gain …" (Flying Crane Technique): all of those
    { const e = !r.target && r.effects.at(-1), all = e && (typeof e.untapAll === 'string' ? `all:${e.untapAll}` : /^all:/.test(e.to || '') ? e.to : null); ctx.they = r.target ? null : all || (e && ctx.they) || null; }
    // a second target: "Target creature you control fights target creature …", or "It fights target
    // creature …" after a targeted sentence (what came before acts on the first)
    const second = r.target2 || r.second;
    if (second) {
      if (!out.target || out.target2 || out.upTo || out.count || second.count) return null;
      if (r.second) out.do = out.do.map((e) => (!('to' in e) || e.to === 'target' ? { ...e, to: 'target1' } : e));
      out.target2 = second.filter;
      if (second.upTo) out.upTo2 = true;
    }
    out.do.push(...r.effects);
  }
  if (may) out.may = true;
  return out.do.length ? out : null;
}

const SKIP_TYPES = /\b(Saga|Class|Case|Room)\b/;

// Triggered abilities: the trigger words -> engine events (triggers.js).
const TRIGGER = /^((?:[A-Z][A-Za-z' ]+ — )?(?:When|Whenever|At) [^,]+), (.+)$/;
const FIXED = {
  'At the beginning of your upkeep': 'yourUpkeep', 'At the beginning of each upkeep': 'eachUpkeep',
  "At the beginning of each opponent's upkeep": 'opponentUpkeep', 'At the beginning of your draw step': 'yourDrawStep', 'Whenever you discard a card': 'youDiscardEach', 'Whenever you cycle or discard a card': 'youDiscardEach', 'Whenever you cycle or discard another card': 'youDiscardEach', "At the beginning of each player's draw step": 'eachDrawStep',
  'At the beginning of your precombat main phase': 'yourPrecombatMain', 'At the beginning of your first main phase': 'yourPrecombatMain',
  'At the beginning of combat on your turn': 'yourCombat', 'At the beginning of each combat': 'eachCombat',
  'At the beginning of your end step': 'yourEndStep', 'At the beginning of each end step': 'eachEndStep', 'At the beginning of the end step': 'eachEndStep',
  'Whenever a land you control enters': 'landYouControlEnters', 'Whenever a land enters the battlefield under your control': 'landYouControlEnters',
  'Whenever you cast a noncreature spell': 'youCastNoncreature', 'Whenever you cast a spell': 'youCast',
  'Whenever an opponent casts a spell': 'opponentCasts',
  'Whenever another creature you control dies': 'creatureYouControlDies',
  'Whenever a player draws a card': 'anyoneDraws', 'Whenever you draw a card': 'youDraw', 'Whenever an opponent draws a card': 'opponentDraws',
  'Whenever you draw your second card each turn': 'youDrawSecond',
  'Whenever you attack': 'youAttack', 'Whenever you gain life': 'youGainLife', 'Whenever you discard one or more cards': 'youDiscard',
  'Whenever one or more creatures you control attack': 'youAttack', 'Whenever you attack with one or more creatures': 'youAttack',
};
const EVENT = { 'leaves the battlefield': 'leaves', enters: 'etb', 'enters the battlefield': 'etb', dies: 'dies', attacks: 'attacks', blocks: 'blocks', 'deals combat damage to a player': 'combatDamagePlayer', 'deals combat damage to a player or planeswalker': 'selfCombatHits', 'deals combat damage to an opponent': 'combatDamagePlayer', 'becomes blocked by a creature': 'blockedBy' }; // you never attack yourself, so an opponent is any player
// "creatures you control" -> "creature you control", "nontoken Elves you control" -> "nontoken Elf you control"
function singularPhrase(p) {
  const wi = /^(.+?)( with .+)$/.exec(p);
  if (wi) return singularPhrase(wi[1]) + wi[2];
  const m = /^(.*?)([A-Za-z]+)( you control| an opponent controls| your opponents control)?$/.exec(p);
  if (!m) return p;
  const w = m[2];
  const one = KIND[w.toLowerCase()] && w === w.toLowerCase() ? w.replace(/s$/, '') : SINGULAR(w);
  return `${m[1]}${one}${(m[3] || '').replace('your opponents control', 'an opponent controls')}`;
}
// "When ~ enters", "Whenever another Dragon you control enters or attacks", "Whenever equipped
// creature dies" -> [{ on, who?, orSelf? }] or null.
// "Whenever ~ deals combat damage to a creature, … that creature": the creature it hit
const hitsCreature = (ons, line) => ons.every((o) => o.on === 'combatDamageCreature') && /\bthat creature\b/.test(line) && !/\b(?:it|its)\b/.test(line.replace(/tap that creature and it doesn't untap during its/, ''));
export function triggerOn(words) { return triggerOn0(words) || moreTriggerOn(words, triggerOn0) || deckTriggerOn(words); }
function triggerOn0(words) {
  const w = words.replace(/^[A-Z][A-Za-z' ]+ — /, '');
  if (FIXED[w]) return [{ on: FIXED[w] }];
  // "Whenever ~ becomes blocked", "Whenever ~ blocks or becomes blocked" (once, at its first blocker: triggers.js)
  // "Whenever this creature deals damage, …" (Exalted Angel), "Whenever enchanted (equipped) creature deals damage, …" (Spirit Link)
  if (/^Whenever (?:~|this (?:creature|land)) deals combat damage to a creature$/.test(w)) return [{ on: 'combatDamageCreature' }];
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) is turned face up$/.test(w)) return [{ on: 'turnedFaceUp' }];
  if (/^Whenever (?:~|this creature) enters or is turned face up$|^When (?:~|this creature) enters or is turned face up$/.test(w)) return [{ on: 'etb' }, { on: 'turnedFaceUp' }];
  if (/^Whenever (?:~|this creature) deals damage$/.test(w)) return [{ on: 'dealsDamage' }];
  if (/^Whenever (?:enchanted|equipped) creature deals damage$/.test(w)) return [{ on: 'attachedDealsDamage' }];
  // "When this creature becomes the target of a spell or ability, sacrifice it." (Gossamer Phantasm, the Illusions)
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) becomes the target of a spell or ability$/.test(w)) return [{ on: 'becomesTarget' }];
  if (/^Whenever you cast a spell that targets (?:~|this (?:creature|permanent))$/.test(w)) return [{ on: 'youCastTargetingSelf' }]; // heroic
  if (/^Whenever a creature dealt damage by (?:~|this creature) this turn dies$/.test(w)) return [{ on: 'damagedBySelfDies' }]; // Sengir Vampire
  { const dp = /^Whenever (?:~|this creature) deals damage to (a player|an opponent)$/.exec(w); if (dp) return [{ on: 'selfHitsPlayer', ...(dp[1] === 'an opponent' && { opponent: true }) }]; } // Abyssal Specter
  { const ap = /^Whenever (?:enchanted|equipped) creature deals damage to (a player|an opponent)$/.exec(w); if (ap) return [{ on: 'attachedHitsPlayer', ...(ap[1] === 'an opponent' && { opponent: true }) }]; } // Curiosity
  { const wa = /^Whenever you attack with (two|three|four|five|\d+) or more creatures$/.exec(w); if (wa) return [{ on: 'youAttack', atLeast: num(wa[1]), filter: 'creature' }]; } // Chivalric Alliance
  { const bb = /^When(?:ever)? (?:~|this creature) (blocks or )?becomes blocked by an? (.+)$/.exec(w); if (bb && bb[2] !== 'creature') { const f = blockFilter(bb[2]); if (f) return [...(bb[1] ? [{ on: 'blocks', blocked: f }] : []), { on: 'blockedBy', blocked: f }]; } } // Cockatrice: "by a non-Wall creature"
  { const bl = /^When(?:ever)? (?:~|this creature) blocks an? (.+)$/.exec(w); if (bl) { const f = filterOf(bl[1]); if (f && /^creature/.test(f)) return [{ on: 'blocks', blocked: f }]; } } // "blocks a creature with flying"
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) becomes the target of a spell$/.test(w)) return [{ on: 'becomesTargetOfSpell' }];
  // the back face's own trigger: "When this creature transforms into Avacyn, the Purifier"; "enters or transforms into"
  { const tf = /^When(?:ever)? (?:~|this (?:creature|permanent|artifact|enchantment|land|Vehicle)) (enters or )?(?:transforms|converts) into (?:~|[A-Z].*?)( or dies)?$/.exec(w); if (tf && !/ and at the | or at the /.test(w)) return [...(tf[1] ? [{ on: 'etb' }] : []), { on: 'transformsInto' }, ...(tf[2] ? [{ on: 'dies' }] : [])]; }
  { const bt = /^Whenever (?:~|this creature) and at least (one|two|three) other creatures? attack$/.exec(w); if (bt) return [{ on: 'attacks', if: { attackedWith: num(bt[1]) + 1 } }]; } // Battalion
  if (/^Whenever (?:~|this creature) becomes blocked$/.test(w)) return [{ on: 'becomesBlocked' }];
  if (/^Whenever (?:~|this creature) blocks$/.test(w)) return [{ on: 'blocks' }]; // Giant Badger
  if (/^Whenever (?:~|this creature) blocks or becomes blocked$/.test(w)) return [{ on: 'blocks' }, { on: 'becomesBlocked' }];
  if (/^Whenever (?:~|this creature) attacks and isn't blocked$/.test(w)) return [{ on: 'attacksUnblocked' }]; // Crypt Cobra
  if (/^Whenever (?:enchanted|equipped) creature attacks and isn't blocked$/.test(w)) return [{ on: 'attachedAttacksUnblocked' }];
  // "Whenever ~ becomes blocked by a creature" (once per blocker), "Whenever ~ blocks or becomes blocked by a creature" (Ashmouth Hound)
  if (/^Whenever (?:~|this creature) becomes blocked by a creature$/.test(w)) return [{ on: 'blockedBy' }];
  if (/^Whenever (?:~|this creature) blocks or becomes blocked by a creature$/.test(w)) return [{ on: 'blocks' }, { on: 'blockedBy' }];
  // Exalted's own words: "Whenever a creature you control attacks alone"
  if (w === 'Whenever a creature you control attacks alone') return [{ on: 'creatureYouControlAttacks', if: { attackedAlone: true } }];
  // Eerie: "Whenever an enchantment you control enters and whenever you fully unlock a Room": the enchantment
  // half; Rooms are unlocked by hand, so that half is left to the players
  if (/ and whenever you fully unlock a Room$/.test(w)) return triggerOn(w.replace(/ and whenever you fully unlock a Room$/, ''));
  // Counters: "Whenever you put one or more +1/+1 counters on ~", "Whenever one or more -1/-1 counters
  // are put on a creature", "Whenever a +1/+1 counter is put on ~" (once for each batch put together)
  const ct = /^Whenever (?:(you) put one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters on|one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters are put on|an? ((?:[+-]\d\/[+-]\d|[a-z]+) )?counter is put on) (.+)$/.exec(w);
  if (ct) {
    const kind = (ct[2] || ct[3] || ct[4] || '').trim() || null;
    const base = { on: 'countersPut', ...(kind && { kind }), ...(ct[1] && { byYou: true }) };
    if (ct[5] === '~' || ct[5] === 'this creature') return [base];
    const subj = /^(an?|another) /.test(ct[5]) ? subjectOf(ct[5]) : null;
    return subj && subj.who ? [{ ...base, ...subj }] : null;
  }
  // Tokens and sacrifices: "Whenever you create a token", "Whenever you sacrifice a Food",
  // "Whenever you create or sacrifice a token" (Mirkwood Bats)
  if (w === 'Whenever the Ring tempts you') return [{ on: 'ringTempts' }];
  if (w === 'Whenever you complete a dungeon') return [{ on: 'youCompleteDungeon' }];
  if (/^When (?:~|this creature) becomes monstrous$/.test(w)) return [{ on: 'monstrous' }];
  if (w === 'Whenever you create a token' || w === 'Whenever you create one or more tokens') return [{ on: 'youCreateToken' }];
  if (w === 'Whenever you create or sacrifice a token') return [{ on: 'youCreateToken' }, { on: 'youSacrifice', filter: 'permanent.token' }];
  let sx = /^Whenever you sacrifice (?:an?|another) (.+)$/.exec(w);
  if (sx) {
    const f = sx[1] === 'token' ? 'permanent.token' : /^[A-Z][a-z]+$/.test(sx[1]) ? `permanent.${sx[1]}` : filterOf(sx[1]);
    return f ? [{ on: 'youSacrifice', filter: f }] : null;
  }
  // "Whenever ~ attacks for the first time each turn" (Aurelia)
  if (w === 'Whenever ~ attacks for the first time each turn') return [{ on: 'attacks', first: true }];
  // "Whenever one or more other creatures you control enter / die / deal combat damage to a player":
  // once for all of them together (batch)
  let b = /^Whenever one or more (other )?(.+?) (enter|die|deal combat damage to a player|attack)$/.exec(w);
  if (b) {
    const subj = subjectOf(`${b[1] ? 'another' : 'a'} ${singularPhrase(b[2])}`);
    const on = { enter: 'etb', die: 'dies', 'deal combat damage to a player': 'combatDamagePlayer', attack: 'attacks' }[b[3]];
    return subj ? [{ on, ...subj, batch: true, ...(!b[1] && subj.who && !subj.orSelf && { orSelf: 'fits' }) }] : null;
  }
  // "Whenever you cast a creature spell of the chosen type", "Whenever you cast an instant or sorcery spell"
  // Magecraft: "Whenever you cast or copy an instant or sorcery spell" (a copy counts too: Demonstrate, storm)
  // "Whenever one or more cards are put into exile during your turn" (Stonebinder's Familiar): a batch, once per event
  if (w === 'Whenever one or more cards are put into exile during your turn') return [{ on: 'cardsExiledYourTurn', batch: true }];
  if (w === 'Whenever you cast a historic spell') return [{ on: 'youCastSpell', spell: ['spell.historic'] }]; // Teshar
  if (w === 'Whenever you cast or copy an instant or sorcery spell') return [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'] }, { on: 'youCopySpell', spell: ['spell.Instant', 'spell.Sorcery'] }];
  // "Whenever you cast a spell with mana value 5 or greater" (Radagast), "… a creature spell with mana value 4 or less"
  const mvc = /^Whenever (you cast|an opponent casts|a player casts) an? (?:(creature|noncreature|artifact|enchantment|instant|sorcery) )?spell with mana value (\d+) or (greater|less)$/.exec(w);
  if (mvc) return [{ on: { 'you cast': 'youCastSpell', 'an opponent casts': 'opponentCastSpell', 'a player casts': 'anyoneCastSpell' }[mvc[1]], spell: ['spell', mvc[2] && (mvc[2] === 'noncreature' ? mvc[2] : mvc[2][0].toUpperCase() + mvc[2].slice(1)), `mv${mvc[4] === 'less' ? 'Le' : ''}${mvc[3]}`].filter(Boolean).join('.') }];
  if (w === 'Whenever a player casts a spell') return [{ on: 'anyoneCastSpell', spell: 'spell' }]; // Forgotten Ancient
  // "Whenever an opponent casts their second spell each turn" (Monologue Tax, Mangara)
  const nth = /^Whenever (you cast your|an opponent casts their|a player casts their) (first|second|third) spell each turn$/.exec(w);
  if (nth) return [{ on: { 'you cast your': 'youCastSpell', 'an opponent casts their': 'opponentCastSpell', 'a player casts their': 'anyoneCastSpell' }[nth[1]], spell: 'spell', if: { eventNthSpell: { first: 1, second: 2, third: 3 }[nth[2]] } }];
  const c = /^Whenever (you cast|an opponent casts|a player casts) (?:an? )?(.+?) spell( of the chosen type)?$/.exec(w);
  if (c) {
    const alts = c[2].split(' or ').map((a) => a.split(' '));
    if (!alts.every((ws) => ws.every((x) => /^(artifact|creature|enchantment|instant|sorcery|planeswalker|legendary|noncreature|white|blue|black|red|green|multicolored|monocolored|colorless|[A-Z][a-z]+)$/.test(x)))) return null;
    const on = { 'you cast': 'youCastSpell', 'an opponent casts': 'opponentCastSpell', 'a player casts': 'anyoneCastSpell' }[c[1]];
    const low = /^(noncreature|white|blue|black|red|green|multicolored|monocolored|colorless)$/; // "a multicolored spell" (the Eidolons), "a white spell"
    return [{ on, spell: alts.map((ws) => ['spell', ...ws.map((x) => (low.test(x) ? x : x[0].toUpperCase() + x.slice(1))), ...(c[3] ? ['chosenType'] : [])].join('.')) }];
  }
  if (w === 'When ~ leaves the battlefield') return [{ on: 'leaves' }];
  // Ichor Wellspring: "When ~ enters or is put into a graveyard from the battlefield"
  if (/^When(?:ever)? ~ enters or is put into a graveyard from the battlefield$/.test(w)) return [{ on: 'etb' }, { on: 'putIntoGraveyard' }];
  if (/^When this Aura is put into a graveyard from the battlefield$/.test(w)) return [{ on: 'putIntoGraveyard' }];
  const m = /^When(?:ever)? (.+?) ((?:enters(?: the battlefield)?|dies|attacks|blocks|deals combat damage to (?:a player(?: or planeswalker)?|an opponent)|becomes blocked by a creature)(?: or (?:enters|dies|attacks|blocks))?)$/.exec(w);
  if (!m) return null;
  const ons = m[2].replace('player or planeswalker', 'player§').split(' or ').map((e) => EVENT[e.replace('player§', 'player or planeswalker')]);
  if (ons.some((o) => !o)) return null;
  const subj = subjectOf(m[1]);
  if (!subj) return null;
  return ons.map((on) => ({ on, ...subj }));
}
// The subject of a trigger -> {} (this permanent), { who: 'equipped' }, { who: filter, orSelf? }, or null.
// "green or white creature", "non-Wall creature", "creature with flying" -> a creature filter, or null
function blockFilter(p) {
  const two = /^(white|blue|black|red|green) or (white|blue|black|red|green) creature$/.exec(p);
  const f = two ? `creature.colors${COLOR[two[1]]}${COLOR[two[2]]}` : filterOf(p);
  return f && /^creature\b/.test(f) ? f : null;
}
export function subjectOf(phrase) {
  if (phrase === '~') return {};
  if (/^(equipped|enchanted) creature$/.test(phrase)) return { who: phrase.split(' ')[0] };
  let m = /^~ or another (.+)$/.exec(phrase);
  if (m) { const f = filterOf(m[1]); return f ? { who: `${f}.other`, orSelf: true } : null; }
  m = /^(another|an?) (.+)$/.exec(phrase);
  if (m) { const f = filterOf(m[2]); return f ? { who: m[1] === 'another' ? `${f}.other` : f } : null; }
  if (phrase === 'your commander') return { who: 'permanent.you.commander', orSelf: 'commander' };
  return null;
}
// "creature you control with flying", "nontoken Zombie you control", "Dragon", "creature an opponent
// controls", "artifact creature you control with power 3 or greater" -> a filter, or null.
export function filterOf(phrase) { return realTypes(filterOf0(phrase)); }
function filterOf0(phrase) {
  let rest = phrase.trim();
  const quals = [];
  let m;
  // "creature with flying an opponent controls" (Arbor Colossus): read as "creature an opponent controls with flying"
  if ((m = /^(.+?) (with [a-z]+) (an opponent controls|you control|you don't control)$/.exec(rest))) return filterOf0(`${m[1]} ${m[3]} ${m[2]}`);
  // "creature or artifact you control": either kind, the rest the same
  if ((m = /^(creature|artifact|enchantment|land|planeswalker) or (creature|artifact|enchantment|land|planeswalker|Vehicle|Spacecraft)( .+)?$/.exec(rest))) {
    const f = filterOf(`${m[1]}${m[3] || ''}`);
    return f && f.startsWith(`${m[1]}`) && !f.startsWith(`${m[1]}|`) ? `${m[1]}|${m[2]}${f.slice(m[1].length)}` : null;
  }
  if ((m = /^(.+?) of the chosen type$/.exec(rest))) { rest = m[1]; quals.push('chosenType'); }
  if ((m = /^(.+?) with power (\d+) or greater$/.exec(rest))) { rest = m[1]; quals.push(`power${m[2]}`); }
  else if ((m = /^(.+?) with (power|toughness|mana value) (\d+) or (less|greater)$/.exec(rest))) {
    rest = m[1]; quals.push(`${{ power: 'power', toughness: 'tough', 'mana value': 'mv' }[m[2]]}${m[4] === 'less' ? 'Le' : ''}${m[3]}`);
  }
  if ((m = /^(.+?) with (flying|deathtouch|lifelink|trample|haste|vigilance|menace|reach|first strike|double strike|defender)$/.exec(rest))) { rest = m[1]; if (m[2].includes(' ')) return null; quals.push(m[2]); }
  if ((m = /^(.+?) (?:an opponent controls|your opponents control|you don't control)$/.exec(rest))) { rest = m[1]; quals.push('notYou'); }
  else if ((m = /^(.+?) you control$/.exec(rest))) { rest = m[1]; quals.push('you'); }
  // "Dwarf or Equipment you control": either type (the 'Dwarf/Equipment' qualifier)
  rest = rest.replace(/\b([A-Z][a-z]+) or ([A-Z][a-z]+)$/, (_, a, b) => `${SINGULAR(a)}/${SINGULAR(b)}`);
  const words = rest.split(' ');
  let kind = 'permanent';
  const last = words[words.length - 1];
  if (KIND[last] && !['player', 'opponent', 'spell'].includes(KIND[last])) { kind = KIND[last]; words.pop(); }
  for (const w of words) {
    if (w === 'token' || w === 'nontoken' || w === 'tapped' || w === 'untapped') quals.push(w);
    else if (w === 'legendary' || w === 'nonlegendary') quals.push(w === 'legendary' ? 'Legendary' : 'nonLegendary');
    else if (COLOR[w]) quals.push(w);
    else if (/^non[a-z]+$/.test(w)) quals.push(w);
    else if (/^non-[a-z]+$/i.test(w)) quals.push(`non${w[4].toUpperCase()}${w.slice(5).toLowerCase()}`); // "non-Human
    else if (KIND[w] && !['player', 'opponent', 'spell', 'permanent'].includes(KIND[w])) quals.push(KIND[w]);
    else if (/^[A-Z][a-z]+$/.test(w)) quals.push(SINGULAR(w));
    else if (/^[A-Z][a-z]+\/[A-Z][a-z]+$/.test(w)) quals.push(w);
    else return null;
  }
  if (kind === 'permanent' && !quals.some((q) => /^[A-Z]/.test(q) || ['creature', 'artifact', 'enchantment', 'land', 'chosenType', 'token'].includes(q))) return null;
  return [kind, ...quals].join('.');
}
// "if you control an artifact", "if you gained life this turn" -> a condition (triggers.js checkIf), or null.
export function conditionOf(s) { return conditionOf0(s) ?? moreCondition(s) ?? abilityCondition(s) ?? blanketCondition(s) ?? bendCondition(s); } // abilityCondition: drafter-abilities.js
function conditionOf0(s) {
  let m;
  if ((m = /^you control (a|another) creature with a \+1\/\+1 counter on it$/.exec(s))) return { control: `creature.you${m[1] === 'another' ? '.other' : ''}.withPlusCounter` };
  if ((m = new RegExp(`^you control ${N} or more (other )?(.+)$`).exec(s))) { const f = filterOf(`${m[3].replace(/s$/, '')} you control`) || filterOf(`${SINGULAR(m[3])} you control`); return f ? { control: m[2] ? `${f}.other` : f, n: num(m[1]) } : null; }
  if ((m = /^you control no (.+)$/.exec(s))) { const f = filterOf(`${SINGULAR(m[1])} you control`) || filterOf(`${m[1].replace(/s$/, '')} you control`); return f ? { controlNone: f } : null; }
  const other = /^you control another /.test(s) ? '.other' : ''; // not itself: Dwynen's Elite, Ballynock Cohort
  if ((m = /^you control (?:an?|another) (.+?) with (power|toughness|mana value) (\d+) or (greater|less)$/.exec(s))) {
    const f = filterOf(`${m[1]} you control`);
    return f ? { control: `${f}${other}.${{ power: 'power', toughness: 'tough', 'mana value': 'mv' }[m[2]]}${m[4] === 'less' ? 'Le' : ''}${m[3]}` } : null;
  }
  if ((m = /^you control (?:an?|another) (.+)$/.exec(s))) { const f = filterOf(`${m[1]} you control`); return f ? { control: `${f}${other}` } : null; }
  if (/^you have an enduring story$/.test(s)) return 'storied'; // Storied (triggers.js checkIf)
  if (/^you gained life this turn$/.test(s)) return { gainedLife: 1 };
  // Threshold: "there are seven or more cards in your graveyard" (or "seven or more cards are in your graveyard")
  if ((m = new RegExp(`^(?:there are ${N} or more cards in your graveyard|${N} or more cards are in your graveyard)$`).exec(s))) return { graveyardSize: num(m[1] || m[2]) };
  // Delirium: "there are four or more card types among cards in your graveyard"
  if ((m = new RegExp(`^there are ${N} or more card types among cards in your graveyard$`).exec(s))) return { delirium: num(m[1]) };
  // Spell mastery and its kin: "there are two or more instant and/or sorcery cards in your graveyard"
  if ((m = new RegExp(`^there are ${N} or more (.+? cards?) in your graveyard$`).exec(s))) { const f = countPhrase(`${m[2]} in your graveyard`); return f ? { graveyardCount: { count: f, n: num(m[1]) } } : null; }
  // Hellbent: "you have no cards in hand", "you have one or fewer cards in hand"
  if (/^you have no cards in (?:your )?hand$/.test(s)) return { handAtMost: 0 };
  if ((m = new RegExp(`^you have ${N} or fewer cards in (?:your )?hand$`).exec(s))) return { handAtMost: num(m[1]) };
  if ((m = new RegExp(`^you have ${N} or more cards in (?:your )?hand$`).exec(s))) return { handAtLeast: num(m[1]) };
  // Morbid: "a creature died this turn"
  if (/^a creature died this turn$/.test(s)) return 'morbid';
  if (/^you attacked (?:with a creature )?this turn$/.test(s)) return { attackedWith: 1 }; // Raid
  if ((m = new RegExp(`^you attacked with ${N} or more creatures this turn$`).exec(s))) return { attackedWith: num(m[1]) };
  if (/^a permanent left the battlefield under your control this turn$/.test(s)) return { revolt: true }; // Revolt
  if (/^a Food entered the battlefield under your control this turn$/.test(s)) return { foodEntered: true };
  if (/^you created a token this turn$/.test(s)) return { tokenMade: true }; // Idol of Oblivion
  if (/^you've lost life this turn$/.test(s)) return { lostLife: true }; // Essence Channeler
  if ((m = /^you(?:'ve)? gained (\d+) or more life this turn$/.exec(s))) return { gainedLife: Number(m[1]) };
  if (/^you've cast a noncreature spell this turn$/.test(s)) return { castNoncreature: true };
  if (/^it's your (?:main phase|precombat main phase)$/.test(s)) return { mainPhase: true };
  if (/^it's your turn$/.test(s)) return { yourTurn: true };
  if (/^(?:it's|this is) the first combat phase (?:of|this) (?:the )?turn$/.test(s)) return { firstCombat: true };
  if (/^you're the monarch$/.test(s)) return { monarch: true };
  if (/^you've completed a dungeon$/.test(s)) return { completedDungeon: true };
  if (/^you have the initiative$/.test(s)) return { haveInitiative: true };
  if ((m = /^you haven't completed (Tomb of Annihilation|Lost Mine of Phandelver|Dungeon of the Mad Mage)$/.exec(s))) return { notCompletedDungeon: m[1] };
  if (/^(?:it|he|she|they|~|this (?:spell|creature|permanent|artifact|enchantment)) (?:was|were) kicked$/.test(s)) return { kicked: true };
  if (/^the (?:\{[^}]+\})+ cost was paid$/.test(s)) return { ability: { altPaid: true } }; // Baleful Mastery
  if (/^(?:you cast (?:it|him|her|them|~) from your hand|(?:it was|this spell was|~ was) cast from your hand)$/.test(s)) return { castFrom: 'hand' };
  if (/^(?:you cast (?:it|him|her|them|~)|(?:it was|he was|she was|~ was) cast)$/.test(s)) return { ability: { wasCast: true } }; // "When ~ enters, if you cast it, …"
  if (/^it doesn't have the same name as another creature you control or a creature card in your graveyard$/.test(s)) return { ability: { eventNewName: true } }; // Guardian Project
  if (/^(?:this spell's|~'s) additional cost was paid$/.test(s)) return { additionalPaid: true }; // Voltage Surge
  if (/^(?:it's|~ is|this creature is) (attacking|blocking)$/.test(s)) return { ability: { selfIs: /attacking/.test(s) ? 'attacking' : 'blocking' } }; // Soltari Lancer
  { const cs = /^you've cast (two|three|four|five) or more (instant and sorcery )?spells this turn$/.exec(s); if (cs) return { ability: { castAtLeast: { two: 2, three: 3, four: 4, five: 5 }[cs[1]], ...(cs[2] && { instSorc: true }) } }; } // Arclight Phoenix
  if (/^this card is in your graveyard$/.test(s)) return { ability: { selfInGraveyard: true } }; // Moss-Pit Skeleton (the trigger then works from the graveyard)
  if (/^an opponent lost life this turn$/.test(s)) return 'opponentLostLife'; // Vampire Socialite
  { const cp = /^((?:\{[WUBRG]\})+) was spent to cast (?:this spell|it|~)$/.exec(s); if (cp) return { ability: { colorsPaid: cp[1].replace(/[{}]/g, '') } }; } // Gruul Scrapper, Ribbons of Night
  if (/^\{S\} was spent to cast (?:this spell|it|~)$/.test(s)) return { ability: { snowSpent: true } }; // Berg Strider
  if ((m = /^X is (\d+) or (?:more|greater)$/.exec(s))) return { xAtLeast: Number(m[1]) }; // Martial Coup
  return null;
}

// Static abilities: anthems and granted keywords, for your creatures or the equipped one.
const GRANTABLE = '((?:plains|island|swamp|mountain|forest|desert)walk|skulk|fear|intimidate|shadow|horsemanship|wither|infect|cantBlock|attacksEachCombat|unblockable|flying|haste|vigilance|trample|lifelink|deathtouch|reach|menace|first strike|double strike|indestructible|hexproof|shroud|melee|myriad|evolve|prowess|extort|ward \\{\\d+\\})';
export const SINGULAR = (w) => ({ Plains: 'Plains', Heroes: 'Hero', Armies: 'Army', Octopuses: 'Octopus', Oxen: 'Ox', Loci: 'Locus', Mummies: 'Mummy', Spies: 'Spy', Ponies: 'Pony', Fishes: 'Fish', Elves: 'Elf', Dwarves: 'Dwarf', Wolves: 'Wolf', Werewolves: 'Werewolf', Thieves: 'Thief', Mice: 'Mouse', Octopi: 'Octopus', Harpies: 'Harpy', Allies: 'Ally', Fungi: 'Fungus', Sphinxes: 'Sphinx', Foxes: 'Fox', Lynxes: 'Lynx', Mercenaries: 'Mercenary', Homunculi: 'Homunculus', Djinn: 'Djinn', Phoenixes: 'Phoenix' }[w] || w.replace(/s$/, ''));
// A granted ability in quotes: "Enchanted land has "{T}: Add one mana of any color."", "Sliver creatures you
// control have "Whenever this creature …"", "Equipped creature gets +1/+1 and has "{T}: …"", "All Slivers have
// "{2}: Regenerate this permanent."". A mana ability (grantMana), an activated ability (grantActivated) or a
// triggered one (grantTriggers), on what the subject names; an optional "As long as …" holds it.
const GRANT_SUBJECT = (s) => {
  let m;
  if (s === '~') return 'creature.self';
  if ((m = /^(Enchanted|Equipped) (creature|land|permanent|artifact)$/.exec(s))) return `${m[2]}.${m[1].toLowerCase()}`;
  if ((m = /^All ([A-Z][a-z]+?)s$/.exec(s))) return `permanent.${m[1]}`;
  if ((m = /^([A-Z][a-z]+?)s you control$/.exec(s)) && !/^(Creature|Artifact|Land|Enchantment|Permanent|Token)$/.test(m[1])) return `permanent.you.${m[1]}`;
  const f = massFilter(s) || massFilter(s.replace(/^[a-z]/, (c) => c.toUpperCase()));
  return f && /^(creature|land|artifact|permanent|enchantment)\b/.test(f) ? f : f ? null : blanketSubject(s);
};
function grantedAbility(inner, name) {
  const said = inner.replace(/~/g, 'this creature');
  if (/ This ability triggers only once each turn\.$/.test(inner)) { const g = grantedAbility(inner.replace(/ This ability triggers only once each turn\.$/, ''), name); return g?.grantTriggers ? { grantTriggers: g.grantTriggers.map((t) => ({ ...t, oncePerTurn: true, text: said })) } : null; } // Well Rested
  inner = inner.replace(/\bthis (?:creature|permanent|artifact|land|token|Equipment)\b/g, '~');
  let m;
  if ((m = /^\{T\}: Add (one mana of any colou?r|(?:\{[WUBRGC]\})+)\.$/.exec(inner))) return { grantMana: /^one/.test(m[1]) ? 'any' : m[1].replace(/[{}]/g, '') };
  if ((m = TRIGGER.exec(inner))) {
    const ons = triggerOn(m[1]);
    if (!ons) return null;
    let rest = m[2], cond = null;
    const iff = /^if ([^,]+), (.+)$/.exec(rest);
    if (iff) { cond = conditionOf(iff[1]); if (!cond) return null; rest = iff[2]; }
    const body = rest[0].toUpperCase() + rest.slice(1);
    const part = partOf(body, { it: ons.every((o) => !o.who) ? 'self' : 'eventObject', on: ons.map((o) => o.on) });
    if (!part || (cond && part.if)) return null;
    return { grantTriggers: ons.map((o) => ({ ...o, ...part, ...(cond && { if: cond }), text: said })) };
  }
  const act = activatedLine(inner, name);
  return act ? { grantActivated: { ...act, text: said } } : null;
}
function grantedLine(line, name) {
  const m = /^(?:[A-Z][a-z]+ — )?(?:As long as ([^,]+), )?(.+?) (?:(gets? [+-]\d+\/[+-]\d+),? and )?(?:has|have) "([^"]+)"$/.exec(line);
  const more = preconGranted(line); // "gets +5/+5 and has first strike, trample, haste, and "Whenever …"" (drafter-precon.js)
  if (more) { const q = grantedLine(more.quoted, name); return q && [...more.base, ...q]; }
  if (!m) return null;
  const filter = GRANT_SUBJECT(m[2]);
  const cond = m[1] ? conditionOf(m[1]) : null;
  if (!filter || (m[1] && !cond)) return null;
  const g = grantedAbility(m[4], name);
  if (!g) return null;
  const out = [{ ...g, filter }];
  const pt = m[3] && /([+-]\d+)\/([+-]\d+)/.exec(m[3]);
  if (pt) out.unshift({ anthem: [Number(pt[1]), Number(pt[2])], filter });
  return cond ? out.map((b) => ({ ...b, if: cond })) : out;
}
export function staticLine(line) {
  // "Each creature assigns combat damage equal to its toughness rather than its power." (Doran), "Each creature you control …"
  // (Belligerent Brontodon), "… with toughness greater than its power …" (Bedrock Tortoise), "… with defender …" (Arcades),
  // "During your turn, each creature …" (Baldin): { assignToughness: { everyone?, yourTurn?, filter? } } (combat.js)
  { const m = /^(During your turn, )?[Ee]ach creature( you control)?( with toughness greater than its power| with defender)? assigns combat damage equal to its toughness rather than its power( and can attack as though it didn't have defender)?\.$/.exec(line);
    if (m) { const filter = m[3] ? (/defender/.test(m[3]) ? 'creature.defender' : 'creature.tougherThanPower') : null;
      return [{ assignToughness: { ...(!m[2] && { everyone: true }), ...(m[1] && { yourTurn: true }), ...(filter && { filter }) } }, ...(m[4] ? [{ grant: ['ignoredefender'], filter: 'creature.you.defender' }] : [])]; } }
  // "… can attack as though it didn't have defender" (Ogre Jailbreaker, Ghalta the Immovable): a grant of ignoreDefender (combat.js),
  // drafted as if it were a keyword the line gives
  if (/can attack as though (?:it|they) didn't have defender/.test(line) && !/\bflying\b/.test(line)) {
    const r = staticLine(line.replace(/can attack as though it didn't have defender/, 'has flying').replace(/can attack as though they didn't have defender/, 'have flying'));
    return r && r.some((b) => (b.grant || []).includes('flying')) ? r.map((b) => (b.grant ? { ...b, grant: b.grant.map((k) => (k === 'flying' ? 'ignoredefender' : k)) } : b)) : null;
  }
  // "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer; layers.js loseKeyword)
  { const m = /^(Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+) and loses ([a-z ]+)\.$/.exec(line); if (m && KEYWORDS[m[4]]) { const filter = `creature.${m[1].toLowerCase()}`; return [{ anthem: [Number(m[2]), Number(m[3])], filter }, { loseKeyword: m[4], filter }]; } }
  // "During your turn, ~ has first strike.": the same as "As long as it's your turn"
  if (/^During your turn, /.test(line)) return staticLine(line.replace(/^During your turn, /, "As long as it's your turn, "));
  // Player hexproof: "You have hexproof." (Metropolis Reformer); Shalai: "You, planeswalkers you control,
  // and other creatures you control have hexproof." (targets.js reads playerHexproof)
  if (line === 'You have hexproof.') return [{ playerHexproof: true }];
  if (line === 'You, planeswalkers you control, and other creatures you control have hexproof.') return [{ playerHexproof: true }, { grant: ['hexproof'], filter: 'planeswalker.you' }, { grant: ['hexproof'], filter: 'creature.you.other' }];
  // Mana auras: "Whenever enchanted land is tapped for mana, its controller adds an additional one mana of
  // any color" (Fertile Ground) / "{G}" (Wild Growth); "Whenever you tap a land for mana, add one mana of any
  // type that land produced." (Mirari's Wake). The auto-payer counts the extra mana (mana.js).
  { const mm = /^Whenever enchanted (?:land|Forest|Plains|Island|Swamp|Mountain) is tapped for mana, its controller adds an additional (one mana of any color|one mana of the chosen color|((?:\{[WUBRGC]\})+))\.$/.exec(line);
    if (mm) return [{ landManaExtra: mm[2] ? mm[2].replace(/[{}]/g, '') : /chosen/.test(mm[1]) ? 'chosen' : 'any', onEnchanted: true }]; }
  if (line === 'Whenever enchanted land is tapped for mana, its controller adds an additional two mana in any combination of colors.') return [{ landManaExtra: 'any2', onEnchanted: true }]; // Market Festival // 'chosen': Utopia Sprawl
  if (line === 'Whenever you tap a land for mana, add one mana of any type that land produced.') return [{ landManaExtra: 'same' }];
  // "Whenever a player taps a land for mana, that player adds one mana of any type that land produced." (Mana Flare),
  // "Whenever you tap a Swamp for mana, add an additional {B}." (Crypt Ghast), "Whenever a Mountain is tapped for mana,
  // its controller adds an additional {R}." (Gauntlet of Might), "Whenever you tap a creature for mana, add an
  // additional {G}." (Badgermole Cub)
  { const LT = '(land|basic land|land creature|creature|(?:Plains|Island|Swamp|Mountain|Forest)(?:, (?:Plains|Island|Swamp|Mountain|Forest))*,? (?:or (?:Plains|Island|Swamp|Mountain|Forest))?|Plains|Island|Swamp|Mountain|Forest)';
    const ADD = '(one mana of any type that (?:land|creature) produced|an additional ((?:\\{[WUBRGC]\\})+)|an additional one mana of any color)';
    const mt = new RegExp(`^Whenever (you tap an?|a player taps an?|an?) ${LT}(?: is tapped)? for mana, (?:add|that player adds|its controller adds) ${ADD}\\.$`).exec(line);
    if (mt && (mt[1] !== 'a' && mt[1] !== 'an' || /is tapped/.test(line))) {
      const kind = mt[2];
      const landType = /^(land|creature|land creature)$/.test(kind) ? null : kind === 'basic land' ? 'basic' : kind.replace(/,? or /g, ', ').split(', ').filter(Boolean).join('|');
      const extra = mt[4] ? mt[4].replace(/[{}]/g, '') : /any color/.test(mt[3]) ? 'any' : 'same';
      return [{ landManaExtra: extra, ...(/creature/.test(kind) && { creatures: true }), ...(kind === 'land creature' && { landCreature: true }), ...(landType && { landType }), ...(!/^you/.test(mt[1]) && { allPlayers: true }) }];
    } }
  // "If you would gain life, you gain twice that much life instead." (Boon Reflection, Rhox Faithmender)
  if (line === 'If you would gain life, you gain twice that much life instead.') return [{ lifeGainDouble: true }];
  let lg;
  if ((lg = /^If you would gain life, you gain that much life plus (\d+) instead\.$/.exec(line))) return [{ lifeGainPlus: Number(lg[1]) }];
  // "~ attacks each combat if able", "Juggernauts you control attack each combat if able"
  let ae = /^~ attacks each (?:combat|turn) if able\.$/.exec(line);
  if (ae) return [{ grant: ['attacksEachCombat'], filter: 'creature.self' }];
  if ((ae = /^(Other )?([A-Z][a-z]+)(?: creatures)? you control attack each combat if able\.$/.exec(line)) && !/^(Creatures|Artifacts|Tokens)$/.test(ae[2])) return [{ grant: ['attacksEachCombat'], filter: ['creature', 'you', ae[1] ? 'other' : null, SINGULAR(ae[2])].filter(Boolean).join('.') }];
  // "As long as you have an enduring story, creatures you control get +1/+1.": any static below, with a condition
  const al = /^As long as ([^,]+), (?!~ )(.+)$/.exec(line);
  if (al) {
    const cond = conditionOf(al[1]);
    const inner = cond && staticLine(al[2][0].toUpperCase() + al[2].slice(1));
    if (inner) return inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond }));
  }
  // Bruenor, Kíli: "You may pay {0} rather than pay the equip cost of the first equip ability you activate each turn."
  if (/^You may pay \{0\} rather than pay the equip cost of the first equip ability you activate each turn\.$/.test(line)) return [{ freeEquip: 'first' }];
  // "Artifacts and creatures you control have ward {1}." (Thorin), "Beasts and Birds you control have ward {1}."
  // (Radagast: either type), "Commanders you control have ward {2}." (Codsworth)
  const two = /^(Other )?(Artifacts|Creatures|Enchantments|Lands|Planeswalkers|[A-Z][a-z]+) and (artifacts|creatures|enchantments|lands|planeswalkers|[A-Z][a-z]+) you control (have .+?)\.$/.exec(line);
  if (two) {
    const KINDS = { Artifacts: 'artifact', Creatures: 'creature', Enchantments: 'enchantment', Lands: 'land', Planeswalkers: 'planeswalker' };
    const other = two[1] ? '.other' : '';
    if (/^[a-z]/.test(two[3])) two[3] = two[3][0].toUpperCase() + two[3].slice(1);
    if (KINDS[two[2]] && KINDS[two[3]]) return staticBits([two[4]], `${KINDS[two[2]]}|${KINDS[two[3]]}.you${other}`);
    if (!KINDS[two[2]] && !KINDS[two[3]]) return staticBits([two[4]], `permanent.you${other}.${SINGULAR(two[2])}/${SINGULAR(two[3])}`);
    return null;
  }
  const cmd = /^Commanders you control (have .+?)\.$/.exec(line);
  if (cmd) return staticBits([cmd[1]], 'permanent.you.commander');
  // Hardened Scales, Branching Evolution: "If one or more +1/+1 counters would be put on a creature you
  // control, that many plus one (twice that many) +1/+1 counters are put on it instead."
  const hs = /^If one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters would be put on (an? |another )(.+?), (that many plus one|twice that many) (?:[+-]\d\/[+-]\d |[a-z]+ )?counters are put on (?:it|that permanent|that creature) instead\.$/.exec(line);
  if (hs) {
    const alts = hs[3].replace(/ you control$/, '').split(' or ');
    const f = alts.map((a) => (a === 'permanent' ? 'permanent.you' : filterOf(`${a} you control`))).filter(Boolean);
    if (f.length !== alts.length) return null;
    const filter = (f.length > 1 ? `${f.map((x) => x.split('.')[0]).join('|')}.you` : f[0]) + (hs[2] === 'another ' ? '.other' : '');
    return [{ counterMore: { ...(hs[1] && { kind: hs[1].trim() }), ...(hs[4] === 'twice that many' ? { double: true } : { plus: 1 }) }, filter }];
  }
  // Pacifism and friends: "Enchanted creature can't attack or block", "… doesn't untap during its controller's untap step"
  const pac = /^Enchanted (creature|permanent|land|artifact) (can't attack or block|can't attack|can't block|doesn't untap during its controller's untap step)(?:, and (?:it )?(can't block|doesn't untap during its controller's untap step|its activated abilities can't be activated))?\.$/.exec(line);
  if (pac) {
    const G = { "can't attack or block": ['cantAttack', 'cantBlock'], "can't attack": ['cantAttack'], "can't block": ['cantBlock'], "doesn't untap during its controller's untap step": ['doesntUntap'], "its activated abilities can't be activated": ['noActivate'] };
    return [{ grant: [...G[pac[2]], ...(pac[3] ? G[pac[3]] : [])], filter: `${pac[1]}.enchanted` }];
  }
  // "~ gets +1/+0 for each other creature you control", "Equipped creature gets +1/+1 for each artifact you control"
  // "Each creature you control gets +2/+0 for each Equipment attached to it." (Bruenor: counted per creature)
  const fe = /^(~|Equipped creature|Enchanted creature|(?:Other )?[Cc]reatures you control|Each (?:other )?creature you control) gets? ([+-]\d+)\/([+-]\d+) for each (.+)\.$/.exec(line);
  if (fe && countPhrase(fe[4])) {
    const c = countPhrase(fe[4]);
    const filter = fe[1] === '~' ? 'creature.self' : /^Equipped/.test(fe[1]) ? 'creature.equipped' : /^Enchanted/.test(fe[1]) ? 'creature.enchanted' : /^(Other|Each other)/.test(fe[1]) ? 'creature.you.other' : 'creature.you';
    return [{ anthem: [{ forEach: c, times: Number(fe[2]) }, { forEach: c, times: Number(fe[3]) }], filter }];
  }
  // "~ gets +2/+2 as long as you control a Dragon", "As long as it's your turn, ~ has first strike", "~ can't block"
  let q = /^(?:As long as ([^,]+), )?~ (gets [+-]\d+\/[+-]\d+|has .+?|can't block|can't be blocked)(?: and (has .+?|can't block|can't be blocked))?(?: as long as (.+?))?\.$/.exec(line);
  if (q && !(q[1] && q[4])) {
    const cond = q[1] || q[4] ? conditionOf(q[1] || q[4]) : null;
    if ((q[1] || q[4]) && !cond) return null;
    const bits = staticBits([q[2], q[3]].map((b) => b && (b === "can't block" ? 'has cantBlock' : b === "can't be blocked" ? 'has unblockable' : b.replace(/^gets/, 'get'))), 'creature.self');
    return bits && bits.map((b) => (cond ? { ...b, if: cond } : b));
  }
  // An Aura's or Equipment's creature, several things at once: "Enchanted creature gets +2/+2, has flying
  // and first strike, and is an Angel in addition to its other types", "… gets +1/+1 and is goaded",
  // "… gets +1/+1 for each enchantment you control and has first strike"
  const at = /^(Equipped|Enchanted) creature (.+)\.$/.exec(line);
  if (at) { const r = attachedBits(at[2], `creature.${at[1].toLowerCase()}`); if (r) return r; }
  // "Creatures you control of the chosen type get +1/+1", "Each other creature you control of the chosen type gets +1/+1"
  let ct = /^(Other |Each other )?[Cc]reatures? you control of the chosen type (gets? [+-]\d+\/[+-]\d+|ha(?:ve|s) .+?)(?: and (ha(?:ve|s) .+?))?\.$/.exec(line);
  if (ct) return staticBits([ct[2], ct[3]], ['creature', 'you', ct[1] ? 'other' : null, 'chosenType'].filter(Boolean).join('.'));
  // "Other Elves you control get +1/+1", "Goblins you control have haste"
  let p = /^(Other )?([A-Z][a-z]+) you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (p && !/^(Creatures|Artifacts|Lands|Enchantments|Permanents|Tokens)$/.test(p[2])) return staticBits([p[3], p[4]], ['creature', 'you', p[1] ? 'other' : null, SINGULAR(p[2])].filter(Boolean).join('.'));
  let m = /^All ([A-Z][a-z]+) creatures (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m && !COLOR[m[1].toLowerCase()]) return staticBits([m[2], m[3]], `creature.${m[1]}`);
  m = /^(Other )?[Cc]reatures you control with (flying|haste|vigilance|trample|lifelink|deathtouch|reach|menace|first strike|defender) (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m) return staticBits([m[3], m[4]], ['creature', 'you', m[1] ? 'other' : null, m[2]].filter(Boolean).join('.'));
  m = /^(Other )?(?:([A-Z][a-z]+|enchanted|equipped|artifact|enchantment|legendary|nontoken|token|attacking|blocking|tapped|untapped|white|blue|black|red|green) )?[Cc]reatures you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m?.[2]) m[2] = m[2][0].toUpperCase() + m[2].slice(1);
  let filter;
  // "Attacking creatures you control get +1/+0" (Goblin Oriflamme), "Tapped creatures you control …", "Creature tokens …"
  if (m && m[2] && /^(Nontoken|Token|Attacking|Blocking|Tapped|Untapped)$/.test(m[2])) m[2] = m[2].toLowerCase();
  else if (m && m[2] && /^(Commander|Nonlegendary)$/.test(m[2])) return null;
  if (m && m[2] && /^(Enchanted|Equipped)$/.test(m[2])) m[2] = m[2] === 'Enchanted' ? 'isEnchanted' : 'isEquipped'; // Syr Armont
  if (m) filter = ['creature', 'you', m[1] ? 'other' : null, m[2] && !COLOR[m[2].toLowerCase()] ? m[2] : m[2] ? m[2].toLowerCase() : null].filter(Boolean).join('.');
  else if ((m = /^()()(Equipped|Enchanted) creature (gets [+-]\d+\/[+-]\d+|has .+?)(?: and (has .+?))?\.$/.exec(line))) { filter = `creature.${m[3].toLowerCase()}`; m = [m[0], m[1], m[2], m[4], m[5]]; }
  else return null;
  return staticBits([m[3], m[4]], filter);
}
function attachedBits(pred, filter) {
  const bits = pred.split(/,? (?:and )?(?=(?:gets|has|is|can't|attacks) )/);
  const out = [];
  for (const bit of bits) {
    let k;
    if ((k = /^gets ([+-]\d+)\/([+-]\d+)$/.exec(bit))) out.push({ anthem: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^gets ([+-]\d+)\/([+-]\d+) for each (.+)$/.exec(bit)) && countPhrase(k[3])) out.push({ anthem: [{ forEach: countPhrase(k[3]), times: Number(k[1]) }, { forEach: countPhrase(k[3]), times: Number(k[2]) }], filter });
    else if ((k = /^has base power and toughness (\d+)\/(\d+)$/.exec(bit))) out.push({ basePt: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^has (.+)$/.exec(bit))) {
      const kws = k[1].split(/, and |, | and /);
      if (!kws.every((w) => new RegExp(`^${GRANTABLE}$`).test(w) || /^ward \{\d+\}$/.test(w))) return null;
      out.push({ grant: kws, filter });
    }
    else if (bit === "can't block") out.push({ grant: ['cantBlock'], filter });
    else if (bit === "can't be blocked") out.push({ grant: ['unblockable'], filter });
    else if (bit === 'attacks each combat if able') out.push({ grant: ['attacksEachCombat'], filter });
    else if (bit === 'is goaded') out.push({ goad: true, filter });
    else if ((k = /^is an? ([A-Z][a-z]+) in addition to its other types$/.exec(bit))) out.push({ addSubtype: k[1], filter });
    else return null;
  }
  return out.length ? out : null;
}
export function staticBits(bits, filter) {
  const out = [];
  for (const bit of bits.filter(Boolean)) {
    let k;
    if ((k = /^gets? ([+-]\d+)\/([+-]\d+)$/.exec(bit))) out.push({ anthem: [Number(k[1]), Number(k[2])], filter });
    else if ((k = new RegExp(`^(?:have|has) ${GRANTABLE}(?:(?:,| and|, and) ${GRANTABLE})?$`).exec(bit))) out.push({ grant: [k[1], k[2]].filter(Boolean), filter });
    else return null;
  }
  return out;
}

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

// "artifact or Pirate", "Elemental, Island, or Mountain", "land or legendary Turtle" -> [['Artifact'],
// ['Pirate']] (each alternative: type-line words it must all have), or null.
// "noncreature, nonland ", "artifact or creature ", "" -> { types, non, colors } for a card in a hand
const HAND_TYPES = ['creature', 'land', 'artifact', 'enchantment', 'planeswalker', 'instant', 'sorcery', 'battle', 'basic', 'legendary', 'snow'];
const HAND_COLORS = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const PERMANENT = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'];
export function handCards(phrase) {
  const out = {};
  const words = String(phrase || '').trim().split(/,?\s+(?:or\s+)?|,/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i], lw = w.toLowerCase();
    const non = /^non-?([a-z]+)$/i.exec(w);
    // "nonland permanent", "nonbasic land": the last word is the kind, the "non" words narrow it
    const kind = (k) => (k === 'permanent' ? PERMANENT : [HAND_TYPES.includes(k) ? k : null]);
    if (non && (HAND_TYPES.includes(non[1].toLowerCase()) || /^[A-Z]/.test(non[1]))) (out.non ||= []).push(non[1].toLowerCase());
    else if (lw === 'permanent' || HAND_TYPES.includes(lw)) (out.types ||= []).push(...kind(lw));
    else if (HAND_COLORS[lw]) (out.colors ||= []).push(HAND_COLORS[lw]);
    else if (/^[A-Z][a-z]+$/.test(w)) (out.types ||= []).push(w); // a subtype: Spirit, Arcane
    else return null;
  }
  // "green or white creature card": colours and a kind together
  return out;
}
const DIG_WORD = /^(artifact|creature|enchantment|land|instant|sorcery|planeswalker|permanent|legendary|basic|snow|[A-Z][a-z]+)$/;
export function digKinds(phrase) {
  // "noncreature, nonland": one kind, none of those words ('!Creature', '!Land')
  if (/^non-?[a-z]+(?:,? (?:and )?non-?[a-z]+)*$/i.test(phrase.trim())) return [phrase.trim().split(/,? (?:and )?/).map((w) => { const k = w.replace(/^non-?/i, ''); return `!${k[0].toUpperCase()}${k.slice(1)}`; })];
  const alts = phrase.split(/,? or |, /).map((a) => a.trim().split(/\s+/));
  if (!alts.every((ws) => ws.length && ws.every((w) => DIG_WORD.test(w)))) return null;
  return alts.map((ws) => ws.map((w) => w[0].toUpperCase() + w.slice(1)));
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
