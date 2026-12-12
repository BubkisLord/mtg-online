// The oracle-text drafter (DESIGN.md "Card scripting"): reads a simple templated card's Scryfall text
// into a script, so "Draw two cards." or "deals 3 damage to any target" runs without a hand-written
// entry. Every line of the card must match a template below, or nothing is drafted and the card stays
// manual. Each template has a test (test/drafter.test.js); a drafted script carries `drafted: true`.
//
//   draftScript(card) -> script | null
import { KEYWORDS } from './keywords.js';
import { parseManaAbilities, isFilterLine } from '../game/mana.js';
import { TOKENS } from './tokens.js';

export const stripReminder = (line) => line.replace(/\s*\([^)]*\)/g, '').trim();
// "Flying, vigilance" or "Ward {2}": every word a keyword the engine runs by itself.
export const KEYWORD_LINE = (line) => stripReminder(line).split(/,\s*/).every((w) => { const k = KEYWORDS[w.replace(/\s*(\{[^}]+\})+$/, '').toLowerCase()]; return !!k && !k.alt && !k.activated && k.rules !== 'condition'; });
// A mana ability the engine taps for (mana.js), with pain damage or "only with N lands" riders.
export const MANA_LINE = (line) => {
  const l = stripReminder(line);
  if (isFilterLine(l)) return true; // signets and filter lands: mana.js
  const ab = parseManaAbilities(l);
  if (ab.length === 1 && (!ab[0].extra || /deals \d+ damage to you\.?$|^Activate only if you control \w+ or more lands\.?$/i.test(ab[0].extra))) return true;
  return /^\{T\}: Add (\{[WUBRGC]\})+( or \{[WUBRGC]\})*\.$/.test(l) || /^\{T\}: Add (\{[WUBRGC]\}, )*\{[WUBRGC]\},? or \{[WUBRGC]\}\.$/.test(l);
};

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUM[String(w).toLowerCase()]);
const N = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const KIND = { creature: 'creature', creatures: 'creature', artifact: 'artifact', artifacts: 'artifact', enchantment: 'enchantment', enchantments: 'enchantment', land: 'land', lands: 'land', permanent: 'permanent', permanents: 'permanent', planeswalker: 'planeswalker', player: 'player', opponent: 'opponent', spell: 'spell' };

// "target creature an opponent controls" -> { filter: 'creature.notYou', upTo }; null if not understood.
export function targetPhrase(s) {
  let m = /^(?:(up to (one|two|three)) )?(?:another )?target (.+)$/i.exec(s.trim());
  if (/^any target$/i.test(s.trim())) return { filter: 'any' };
  if (!m) return null;
  const upTo = m[1] ? num(m[2]) : null;
  const other = /\banother target\b/i.test(s);
  let rest = m[3].toLowerCase();
  const quals = [];
  // who controls it
  if ((m = /^(.+?) (?:an opponent controls|you don't control|your opponents control)$/.exec(rest))) { rest = m[1]; quals.push('notYou'); }
  else if ((m = /^(.+?) you control$/.exec(rest))) { rest = m[1]; quals.push('you'); }
  if (/^cards? from a graveyard$/.test(rest)) return { filter: 'card', upTo };
  if ((m = /^(creature|artifact|instant or sorcery)? ?cards? (?:from|in) your graveyard$/.exec(rest))) {
    if (m[1] === 'instant or sorcery' || other) return null;
    return { filter: ['card', m[1] || null, 'yourGraveyard'].filter(Boolean).join('.'), upTo };
  }
  const words = rest.split(' ');
  // "artifact or enchantment", "creature or planeswalker"
  let kind;
  const last = words.pop();
  if (words.length >= 2 && words[words.length - 1] === 'or' && KIND[words[words.length - 2]] && KIND[last]) {
    kind = `${KIND[words[words.length - 2]]}|${KIND[last]}`; words.splice(-2);
  } else if (KIND[last]) kind = KIND[last];
  else return null;
  for (const w of words) {
    if (w === 'tapped' || w === 'untapped' || w === 'attacking') quals.push(w);
    else if (COLOR[w]) quals.push(w);
    else if (/^non(black|white|blue|red|green|land|creature|artifact|legendary)$/.test(w)) quals.push(w);
    else if (w === 'creature' && kind === 'spell') quals.push('creature');
    else if (w === 'noncreature' && kind === 'spell') quals.push('noncreature');
    else return null;
  }
  if (kind === 'spell' && quals.some((q) => q === 'you' || q === 'notYou')) return null;
  if (other) quals.push('other');
  return { filter: [kind, ...quals].join('.'), upTo };
}

const TYPES = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', planeswalkers: 'Planeswalker', 'nonland permanents': null };
const SEARCH = /^search your library for (a basic land card|a basic (Plains|Island|Swamp|Mountain|Forest) card|an? (Plains|Island|Swamp|Mountain|Forest) card|a land card), (?:reveal it, )?put (?:it|that card) (onto the battlefield( tapped)?|into your hand), then shuffle$/i;

// "a 1/1 white Soldier creature token with flying", "two tapped Treasure tokens", "a colorless
// Equipment artifact token named Axe with "Equipped creature gets +1/+0" and equip {2}" -> a
// createToken spec, or null. Quoted abilities are drafted like a card's text and must all be understood.
const TOKEN_KEYWORDS = ['flying', 'haste', 'vigilance', 'lifelink', 'deathtouch', 'trample', 'reach', 'menace', 'first strike', 'double strike', 'indestructible', 'hexproof', 'defender'];
export function parseCreate(s) {
  const quotes = [];
  const body = s.replace(/"([^"]*)"/g, (_, q) => `Q${quotes.push(q) - 1}`).trim();
  const m = new RegExp(`^${N} (tapped )?(?:(\\d+)/(\\d+) )?((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | )?)*?)((?:[A-Z][a-z]+ )*)(legendary )?(artifact )?(creature )?tokens?(?: named ([A-Z][A-Za-z' ]+?))?(?: with (.+))?$`).exec(body);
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
  const name = named || sub;
  const types = `Token ${legendary ? 'Legendary ' : ''}${artifact ? 'Artifact ' : ''}${creature ? 'Creature' : ''}${!creature && !artifact ? 'Enchantment' : ''} — ${sub}`.replace('Artifact  —', 'Artifact —');
  const keywords = [], lines = [];
  for (const part of (withText || '').split(/,? and |, /).map((x) => x.trim()).filter(Boolean)) {
    let q;
    if (TOKEN_KEYWORDS.includes(part.toLowerCase())) { keywords.push(part.toLowerCase()); lines.push(part[0].toUpperCase() + part.slice(1)); }
    else if ((q = /^equip ((?:\{[^}]+\})+)$/i.exec(part))) { keywords.push('Equip'); lines.push(`Equip ${q[1]}`); }
    else if ((q = /^Q(\d+)$/.exec(part))) lines.push(...quotes[q[1]].replace(/~/g, name).split('\n').map((l) => (/[.)]$/.test(l) || TOKEN_KEYWORDS.includes(l.toLowerCase()) ? l : `${l}.`)));
    else return null;
  }
  const spec = { ...(n > 1 && { n }), name, pt: power ? [Number(power), Number(tough)] : null, colors, types, keywords, text: lines.join('\n'), ...(tapped && { tapped: true }) };
  // abilities beyond keywords: draft them as the token's own script
  const own = lines.filter((l) => !TOKEN_KEYWORDS.includes(l.toLowerCase()));
  if (own.length) {
    const script = draftScript({ name, type: types.replace(/^Token /, ''), text: own.join('\n'), layout: 'normal' });
    if (!script || script.status !== 'full') return null;
    const { status, drafted, ...rest } = script;
    if (Object.keys(rest).length) spec.script = rest;
  }
  return spec;
}

// One sentence (no final period, card name as "~") -> { effects, target? } or null.
export function sentence(s) {
  let m;
  const t = (phrase) => targetPhrase(phrase);
  if ((m = new RegExp(`^draw ${N} cards?$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }] };
  if ((m = new RegExp(`^target (player|opponent) draws ${N} cards?$`, 'i').exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ draw: num(m[2]), to: 'target' }] };
  if ((m = new RegExp(`^(?:you )?draw ${N} cards? and (?:you )?lose (\\d+) life$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }, { loseLife: num(m[2]), to: 'you' }] };
  if ((m = new RegExp(`^(?:you )?draw ${N} cards? and (?:you )?gain (\\d+) life$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }, { gainLife: num(m[2]) }] };
  if ((m = new RegExp(`^you draw ${N} cards?$`, 'i').exec(s))) return { effects: [{ draw: num(m[1]) }] };
  if ((m = /^you gain (\d+) life$/i.exec(s))) return { effects: [{ gainLife: num(m[1]) }] };
  if ((m = /^you lose (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'you' }] };
  if ((m = /^each opponent loses (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'eachOpponent' }] };
  if ((m = /^each opponent loses (\d+) life and you gain (\d+) life$/i.exec(s))) return { effects: [{ loseLife: num(m[1]), to: 'eachOpponent' }, { gainLife: num(m[2]) }] };
  if ((m = /^target (player|opponent) loses (\d+) life$/i.exec(s))) return { target: { filter: m[1].toLowerCase() }, effects: [{ loseLife: num(m[2]) }] };
  if (/^prevent all combat damage that would be dealt this turn$/i.test(s)) return { effects: [{ preventCombatDamage: true }] };
  if ((m = /^(scry|surveil) (\d+)$/i.exec(s))) return { effects: [{ [m[1].toLowerCase()]: num(m[2]) }] };
  if ((m = /^~ deals (\d+) damage to each opponent$/i.exec(s))) return { effects: [{ damage: num(m[1]), to: 'eachOpponent' }] };
  if ((m = /^~ deals (\d+) damage to each creature$/i.exec(s))) return { effects: [{ damageAll: num(m[1]) }] };
  if ((m = /^~ deals (\d+) damage to each creature (?:your opponents control|you don't control)$/i.exec(s))) return { effects: [{ damageAll: num(m[1]), filter: 'creature.notYou' }] };
  if ((m = /^~ deals (\d+) damage to (.+)$/i.exec(s)) && t(m[2])) return { target: t(m[2]), effects: [{ damage: num(m[1]) }] };
  if ((m = /^destroy all (creatures|artifacts|enchantments)$/i.exec(s))) return { effects: [{ destroyAll: TYPES[m[1].toLowerCase()] }] };
  if ((m = /^destroy (.+)$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ destroy: true }] };
  if ((m = /^exile (.+) until ~ leaves the battlefield$/i.exec(s)) && t(m[1]) && !t(m[1]).filter.startsWith('spell')) return { target: t(m[1]), effects: [{ exile: 'untilSourceLeaves' }] };
  if ((m = /^exile (.+)$/i.exec(s)) && t(m[1]) && !t(m[1]).filter.startsWith('spell')) return { target: t(m[1]), effects: [{ exile: true }] };
  // Bounce lands: "return a land you control to its owner's hand" (chosen as a target here)
  if (/^return a land you control to its owner's hand$/i.test(s)) return { target: { filter: 'land.you' }, effects: [{ toHand: true }] };
  if (/^(it|they) can't be regenerated$/i.test(s)) return { effects: [] };
  if ((m = /^return (.+?) to (?:its owner's|their owners'|your) hand$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ toHand: true }] };
  if ((m = /^counter (.+)$/i.exec(s)) && t(m[1])?.filter.startsWith('spell')) return { target: t(m[1]), effects: [{ counter: 'target' }] };
  if ((m = /^tap (.+)$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ tap: true }] };
  if ((m = /^untap (.+)$/i.exec(s)) && t(m[1])) return { target: t(m[1]), effects: [{ tap: false }] };
  if ((m = /^(.+?) gets? ([+-]\d+)\/([+-]\d+) until end of turn$/i.exec(s))) {
    if (m[1] === '~') return { effects: [{ pump: [Number(m[2]), Number(m[3])], to: 'self' }] };
    if (t(m[1])) return { target: t(m[1]), effects: [{ pump: [Number(m[2]), Number(m[3])] }] };
  }
  if ((m = /^(.+?) gains? (flying|haste|trample|lifelink|deathtouch|vigilance|first strike|indestructible|hexproof|menace) until end of turn$/i.exec(s))) {
    if (m[1] === '~') return { effects: [{ grantKeyword: m[2].toLowerCase(), to: 'self' }] };
    if (t(m[1])) return { target: t(m[1]), effects: [{ grantKeyword: m[2].toLowerCase() }] };
  }
  if ((m = new RegExp(`^put ${N} \\+1/\\+1 counters? on (.+)$`, 'i').exec(s))) {
    if (m[2] === '~') return { effects: [{ addCounter: num(m[1]), to: 'self' }] };
    if (t(m[2])) return { target: t(m[2]), effects: [{ addCounter: num(m[1]) }] };
  }
  if ((m = new RegExp(`^create ${N} tokens? that's a copy of (.+)$`, 'i').exec(s))) {
    const n = num(m[1]);
    if (m[2] === '~') return { effects: [{ copyToken: n, to: 'self' }] };
    const tp = t(m[2]);
    if (tp && /^(creature|artifact|permanent|artifact\|creature|creature\|artifact)(\.(you|other|nonlegendary))*$/.test(tp.filter) && !tp.upTo) return { target: tp, effects: [{ copyToken: n }] };
    return null;
  }
  if ((m = /^create (.+)$/i.exec(s))) { const tok = parseCreate(m[1]); return tok ? { effects: [{ createToken: tok }] } : null; }
  if (/^~ explores$/i.test(s)) return { effects: [{ explore: true, to: 'self' }] };
  if ((m = /^(target creature you control) explores$/i.exec(s))) return { target: t(m[1]), effects: [{ explore: true }] };
  if ((m = /^IMPULSE (\d+)$/.exec(s))) return { effects: [{ impulse: Number(m[1]) }] };
  if ((m = /^investigate( twice)?$/i.exec(s))) return { effects: [{ createToken: { kind: 'Clue', n: m[1] ? 2 : 1 } }] };
  // "you lose 1 life and create a 1/1 …" (Bitterblossom): both halves templates, one target at most
  if ((m = /^(.+?) and ((?:create|draw|scry|investigate|you gain|you lose) .+)$/i.exec(s))) {
    const x = sentence(m[1]), y = sentence(m[2][0].toUpperCase() + m[2].slice(1));
    if (x && y && !(x.target && y.target)) return { target: x.target || y.target, effects: [...x.effects, ...y.effects] };
  }
  if ((m = SEARCH.exec(s))) {
    const type = m[1].toLowerCase() === 'a land card' ? 'Land' : m[2] ? `Basic Land.${m[2]}` : m[3] || 'Basic Land';
    if (type.includes('.')) return null; // "basic Forest": the search effect matches one type word
    return { effects: [{ search: { type, to: m[4].startsWith('onto') ? 'battlefield' : 'hand', ...(m[5] ? { tapped: true } : {}) } }] };
  }
  if ((m = /^search your library for up to two basic land cards, (?:reveal them, )?put them (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic Land', n: 2, to: m[1].startsWith('onto') ? 'battlefield' : 'hand', ...(m[2] ? { tapped: true } : {}) } }] };
  return null;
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
export function partOf(text) {
  const out = { do: [] };
  let may = false;
  let body = text.trim().replace(/\.$/, '').replace(/\."$/, '"');
  if (/^you may /i.test(body)) { may = true; body = body.replace(/^you may /i, ''); body = body[0].toUpperCase() + body.slice(1); }
  // "Draw a card, then discard a card" etc are not templates; split on ". " and on ", then "
  // impulse draw: "Exile the top card of your library. You may play that card this turn."
  body = body.replace(new RegExp(`Exile the top (card|${N} cards) of your library\\. (?:You may play (?:that card|them|those cards) this turn|Until end of turn, you may play (?:that card|them|those cards))(?=\\.|$)`, 'i'), (_, w, k) => `IMPULSE ${w === 'card' ? 1 : num(k)}`);
  const parts = splitSentences(body);
  for (const p of parts) {
    const r = sentence(p.trim());
    if (!r) return null;
    if (r.target) {
      if (out.target) return null;
      out.target = r.target.filter;
      if (r.target.upTo) out.upTo = r.target.upTo;
    }
    out.do.push(...r.effects);
  }
  if (may) out.may = true;
  return out.do.length ? out : null;
}

const SKIP_TYPES = /\b(Planeswalker|Saga|Aura|Class|Case|Room|Battle|Vehicle)\b/;

// Triggered abilities: the trigger words -> engine events (triggers.js).
const TRIGGER = /^((?:Landfall — )?(?:When|Whenever|At) [^,]+), (.+)$/;
function triggerOn(words) {
  const w = words.replace(/^Landfall — /, '');
  const map = {
    'When ~ enters': ['etb'], 'When ~ enters untapped': ['etb'], 'When ~ dies': ['dies'], 'Whenever ~ attacks': ['attacks'],
    'Whenever ~ enters or attacks': ['etb', 'attacks'], 'When ~ enters or dies': ['etb', 'dies'],
    'At the beginning of your upkeep': ['yourUpkeep'], 'At the beginning of each upkeep': ['eachUpkeep'],
    'At the beginning of your end step': ['yourEndStep'],
    'Whenever a land you control enters': ['landYouControlEnters'], 'Whenever a land enters the battlefield under your control': ['landYouControlEnters'],
    'Whenever you cast a noncreature spell': ['youCastNoncreature'], 'Whenever you cast a spell': ['youCast'],
    'Whenever another creature you control dies': ['creatureYouControlDies'],
  };
  return map[w] || null;
}

// Static abilities: anthems and granted keywords, for your creatures or the equipped one.
const GRANTABLE = '(flying|haste|vigilance|trample|lifelink|deathtouch|reach|menace|first strike|double strike|indestructible|hexproof|shroud)';
const SINGULAR = (w) => ({ Elves: 'Elf', Dwarves: 'Dwarf', Wolves: 'Wolf', Werewolves: 'Werewolf', Thieves: 'Thief', Mice: 'Mouse', Octopi: 'Octopus', Harpies: 'Harpy', Allies: 'Ally', Fungi: 'Fungus', Sphinxes: 'Sphinx', Foxes: 'Fox', Lynxes: 'Lynx', Mercenaries: 'Mercenary', Homunculi: 'Homunculus', Djinn: 'Djinn', Phoenixes: 'Phoenix' }[w] || w.replace(/s$/, ''));
function staticLine(line) {
  // "Other Elves you control get +1/+1", "Goblins you control have haste"
  let p = /^(Other )?([A-Z][a-z]+) you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (p && !/^(Creatures|Artifacts|Lands|Enchantments|Permanents|Tokens)$/.test(p[2])) return staticBits([p[3], p[4]], ['creature', 'you', p[1] ? 'other' : null, SINGULAR(p[2])].filter(Boolean).join('.'));
  let m = /^All ([A-Z][a-z]+) creatures (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m && !COLOR[m[1].toLowerCase()]) return staticBits([m[2], m[3]], `creature.${m[1]}`);
  m = /^(Other )?(?:([A-Z][a-z]+) )?[Cc]reatures you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  let filter;
  if (m && m[2] && /^(Nontoken|Token|Commander|Legendary|Nonlegendary|Attacking|Tapped|Untapped)$/.test(m[2])) return null;
  if (m) filter = ['creature', 'you', m[1] ? 'other' : null, m[2] && !COLOR[m[2].toLowerCase()] ? m[2] : m[2] ? m[2].toLowerCase() : null].filter(Boolean).join('.');
  else if ((m = /^()()Equipped creature (gets [+-]\d+\/[+-]\d+|has .+?)(?: and (has .+?))?\.$/.exec(line))) filter = 'creature.equipped';
  else return null;
  return staticBits([m[3], m[4]], filter);
}
function staticBits(bits, filter) {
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
function activatedLine(line, name) {
  const m = /^((?:\{[^}]+\}|, )*(?:, )?(?:Sacrifice ~|Sacrifice (?:a|an|another) [A-Za-z]+)?): (.+?)(?: Activate only as a sorcery\.)?$/.exec(line);
  if (!m || !m[1] || /\bAdd\b/.test(m[2])) return null;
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
  if (/\{(X|Q|E)\}/.test(cost) || !/^((\{[^}]+\}(, )?)+(sacrifice)?|)$/.test(cost)) return null;
  const part = partOf(m[2]);
  if (!part) return null;
  return { cost, ...(sacrificeCost && { sacrificeCost }), ...(/Activate only as a sorcery\.$/.test(line) ? { speed: 'sorcery' } : {}), ...part, text: line.replace(/~/g, name) };
}

export function draftScript(card) {
  if (!card || card.layout !== 'normal' || card.faces?.length > 1) return null;
  const type = String(card.type || '');
  if (SKIP_TYPES.test(type)) return null;
  const name = card.name;
  const short = name.split(/,| of | the /)[0];
  const lines = String(card.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const script = { status: 'full', drafted: true };
  const spell = /\b(Instant|Sorcery)\b/.test(type);
  const selfWords = /\b(this (?:creature|land|artifact|enchantment|spell|Equipment|token)|this)\b(?= (?:deals|enters|dies|attacks|gets|gains|leaves))|(?<=Sacrifice )this (?:creature|land|artifact|enchantment)|(?<=(?:counters?|counter) on )this (?:creature|artifact)/gi;
  let did = false, manual = false;
  // "Choose one —" then "• …" lines: a modal spell, each mode a part
  const ci = lines.findIndex((l) => /^Choose (one|two) —$/.test(l));
  if (ci >= 0) {
    if (!spell || script.spell) return null;
    const bullets = [];
    let j = ci + 1;
    for (; j < lines.length && lines[j].startsWith('•'); j++) bullets.push(lines[j].replace(/^•\s*/, ''));
    if (bullets.length < 2) return null;
    const modes = [];
    for (const b of bullets) {
      let line = stripReminder(b).split(name).join('~');
      if (short.length > 3 && short !== name) line = line.split(short).join('~');
      const part = partOf(line.replace(selfWords, '~'));
      if (!part || part.may) return null;
      modes.push({ ...part, text: b.replace(/\.$/, '') });
    }
    script.modes = modes;
    if (/two/.test(lines[ci])) { if (modes.filter((m) => m.target).length > 1) return null; script.choose = 2; }
    lines.splice(ci, j - ci);
    did = true;
  }
  for (const raw of lines) {
    if (KEYWORD_LINE(raw) || MANA_LINE(raw)) continue;
    let line = stripReminder(raw).split(name).join('~');
    if (short.length > 3 && short !== name) line = line.split(short).join('~');
    line = line.replace(selfWords, '~').replace(/\bput (?:it|that card) onto\b/, 'put it onto');
    if (!line) continue;
    let m;
    if (!spell && /^~ enters tapped\.$/.test(line)) { script.entersTapped = true; did = true; continue; }
    if (!spell && /^~ enters tapped unless you control two or more basic lands\.$/.test(line)) { script.entersTapped = { unlessBasics: 2 }; did = true; continue; }
    if (!spell && /^~ enters tapped unless you control two or more other lands\.$/.test(line)) { script.entersTapped = { unlessLands: 2 }; did = true; continue; }
    if (!spell && /^~ enters tapped unless you have two or more opponents\.$/.test(line)) { script.entersTapped = { unlessOpponents: 2 }; did = true; continue; }
    if (!spell && (m = /^~ enters tapped unless you control an? ([A-Z][a-z]+)(?: or an? ([A-Z][a-z]+))?\.$/.exec(line))) { script.entersTapped = { unlessControl: [m[1], m[2]].filter(Boolean) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may reveal an? ([A-Z][a-z]+)(?: or (?:an? )?([A-Z][a-z]+))? card from your hand\. If you don't, ~ enters tapped\.$/.exec(line))) { script.entersTapped = { unlessReveal: [m[1], m[2]].filter(Boolean) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may reveal an? ([A-Z][a-z]+) card from your hand\. ~ enters tapped unless you revealed an? \1 card this way or you control an? \1\.$/.exec(line))) { script.entersTapped = { unlessReveal: [m[1]], orControl: [m[1]] }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless you control ${N} or fewer other lands\\.$`).exec(line))) { script.entersTapped = { maxLands: num(m[1]) }; did = true; continue; }
    if (!spell && (m = new RegExp(`^If you control ${N} or more other lands, ~ enters tapped\\.$`).exec(line))) { script.entersTapped = { maxLands: num(m[1]) - 1 }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless you control ${N} or more other ([A-Z][a-z]+?)s\\.$`).exec(line))) { script.entersTapped = { unlessCount: { type: m[2], n: num(m[1]) } }; did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters tapped unless your opponents control ${N} or more lands\\.$`).exec(line))) { script.entersTapped = { unlessOppLands: num(m[1]) }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may pay (\d+) life\. If you don't, it enters tapped\.$/.exec(line))) { script.entersTapped = { payLife: Number(m[1]) }; did = true; continue; }
    if (!spell && (m = /^(~ enters tapped\. )?As (?:it|~) enters, choose a colou?r(?: other than (white|blue|black|red|green))?\.$/.exec(line))) {
      if (m[1]) script.entersTapped = true;
      script.chooseColor = m[2] ? { not: { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[m[2]] } : true;
      did = true; continue;
    }
    if (!spell && (m = new RegExp(`^~ enters tapped with ${N} (charge|\\+1/\\+1|oil|stun) counters? on it\\.$`).exec(line))) { script.entersTapped = true; (script.entersWith ||= {})[m[2]] = num(m[1]); did = true; continue; }
    if (spell && /^This spell costs \{1\} less to cast for each creature on the battlefield\.$/.test(line)) { script.costLess = 'perCreature'; did = true; continue; }
    if (!spell && (m = /^([A-Z][a-z]+) spells you cast cost \{(\d)\} less to cast\.$/.exec(line)) && !/^(Noncreature|Multicolored|Colorless|White|Blue|Black|Red|Green)$/.test(m[1])) { (script.static ||= []).push({ costLess: Number(m[2]), spells: m[1] }); did = true; continue; }
    if (!spell && (m = new RegExp(`^~ enters with ${N} (\\+1/\\+1|-1/-1|loyalty|charge|oil|shield|stun) counters? on it\\.$`).exec(line))) { (script.entersWith ||= {})[m[2]] = num(m[1]); did = true; continue; }
    if (!spell && (m = /^~ enters with X \+1\/\+1 counters on it\.$/.exec(line))) { (script.entersWith ||= {})['+1/+1'] = 'X'; did = true; continue; }
    if (!spell && (m = /^Creatures can't attack you unless their controller pays \{(\d+)\} for each creature they control that's attacking you\.$/.exec(line))) { (script.static ||= []).push({ attackTax: Number(m[1]) }); did = true; continue; }
    if (!spell && /^You have no maximum hand size\.$/.test(line)) { (script.static ||= []).push({ noMaxHandSize: true }); did = true; continue; }
    if (/^(Flashback|Spectacle) (\{[^}]+\})+$/.test(line)) continue; // alternative costs: keywords.js
    if (!spell && /^Evoke (\{[^}]+\})+$/.test(line)) { (script.triggers ||= []).push({ on: 'etb', if: 'evoked', text: 'Evoked: sacrifice it.', do: [{ sacrifice: 'self' }] }); continue; }
    if (!spell && /^Equip (\{[^}]+\})+$/.test(line) && /\bEquipment\b/.test(type)) continue; // keywords.js
    // Oblivion Ring's older wording: the exile on entering lasts until it leaves.
    if (!spell && /^When ~ leaves the battlefield, return the exiled (card|permanent) to the battlefield under its owner's control\.$/.test(line)) {
      const ex = script.triggers?.find((t) => t.on === 'etb' && t.do.some((e) => e.exile === true));
      if (!ex) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; }
      ex.do = ex.do.map((e) => (e.exile === true ? { ...e, exile: 'untilSourceLeaves' } : e));
      continue;
    }
    if (!spell && (m = staticLine(line))) { (script.static ||= []).push(...m); did = true; continue; }
    if (!spell && (m = activatedLine(line, name))) { (script.activated ||= []).push(m); did = true; continue; }
    if (!spell && (m = TRIGGER.exec(line))) {
      const ons = triggerOn(m[1]);
      const body = m[2][0].toUpperCase() + m[2].slice(1);
      const part = ons && partOf(body);
      if (!part) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; }
      if (/ enters untapped$/.test(m[1]) && part.if) { manual = true; (script.manual ||= []).push(stripReminder(raw)); continue; }
      for (const on of ons) (script.triggers ||= []).push({ on, ...part, ...(/ enters untapped$/.test(m[1]) && { if: 'selfUntapped' }), text: body.replace(/~/g, name) });
      did = true;
      continue;
    }
    if (spell && !script.spell && !script.modes) {
      const part = partOf(line);
      if (!part) return null;
      script.spell = [part];
      did = true;
      continue;
    }
    // A permanent's line the drafter doesn't understand stays manual; the rest still runs
    // (status partial). A spell is all or nothing.
    if (spell) return null;
    manual = true;
    (script.manual ||= []).push(stripReminder(raw));
  }
  if (!did) return null;
  if (manual) script.status = 'partial';
  return script;
}
