// Phrases inside a sentence: targets ("target creature an opponent controls"), filters, counts ("the number of …"),
// recipients, conditions ("if you control …"), tokens to create, cards in hand and cards dug for.
// Part of the oracle-text drafter (cards/drafter.js, which re-exports what other files use); split out of it on 25 Dec 2026.
import { bendCountPhrase, bendCondition } from './drafter-bend.js';
import { TYPE_WORDS } from './subtypes.js';
import { blanketSubject, blanketCount, blanketCondition } from './drafter-blanket.js';
import { abilityCondition } from './drafter-abilities.js';
import { TOKENS } from './tokens.js';
import { moreRecipient, moreCondition } from './drafter-triggers.js';
import { DRAFT_NAME, draftScript, DRAFT_TYPE } from './drafter.js';

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, twenty: 20 };
export const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUM[String(w).toLowerCase()]);
export const N = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|twenty|\\d+)';
export const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
export const KIND = { creature: 'creature', creatures: 'creature', artifact: 'artifact', artifacts: 'artifact', enchantment: 'enchantment', enchantments: 'enchantment', land: 'land', lands: 'land', permanent: 'permanent', permanents: 'permanent', planeswalker: 'planeswalker', player: 'player', opponent: 'opponent', spell: 'spell' };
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
export function realTypes(f) {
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
export const COLOR_LETTER = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: false };
// in a "Whenever ~ blocks or becomes blocked by a creature" trigger of its own, "that creature" is the other one
export const inBlock = (ctx) => !!ctx.on?.length && ctx.it !== 'target' && ctx.it !== 'eventObject' && ctx.on.every((o) => o === 'blocks' || o === 'blockedBy');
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
// "creatures you control" -> "creature you control", "nontoken Elves you control" -> "nontoken Elf you control"
export function singularPhrase(p) {
  const wi = /^(.+?)( with .+)$/.exec(p);
  if (wi) return singularPhrase(wi[1]) + wi[2];
  const m = /^(.*?)([A-Za-z]+)( you control| an opponent controls| your opponents control)?$/.exec(p);
  if (!m) return p;
  const w = m[2];
  const one = KIND[w.toLowerCase()] && w === w.toLowerCase() ? w.replace(/s$/, '') : SINGULAR(w);
  return `${m[1]}${one}${(m[3] || '').replace('your opponents control', 'an opponent controls')}`;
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
export const SINGULAR = (w) => ({ Plains: 'Plains', Heroes: 'Hero', Armies: 'Army', Octopuses: 'Octopus', Oxen: 'Ox', Loci: 'Locus', Mummies: 'Mummy', Spies: 'Spy', Ponies: 'Pony', Fishes: 'Fish', Elves: 'Elf', Dwarves: 'Dwarf', Wolves: 'Wolf', Werewolves: 'Werewolf', Thieves: 'Thief', Mice: 'Mouse', Octopi: 'Octopus', Harpies: 'Harpy', Allies: 'Ally', Fungi: 'Fungus', Sphinxes: 'Sphinx', Foxes: 'Fox', Lynxes: 'Lynx', Mercenaries: 'Mercenary', Homunculi: 'Homunculus', Djinn: 'Djinn', Phoenixes: 'Phoenix' }[w] || w.replace(/s$/, ''));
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
