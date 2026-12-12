// The oracle-text drafter (DESIGN.md "Card scripting"): reads a simple templated card's Scryfall text
// into a script, so "Draw two cards." or "deals 3 damage to any target" runs without a hand-written
// entry. Every line of the card must match a template below, or nothing is drafted and the card stays
// manual. Each template has a test (test/drafter.test.js); a drafted script carries `drafted: true`.
//
//   draftScript(card) -> script | null
import { KEYWORDS } from './keywords.js';
import { parseManaAbilities, isFilterLine } from '../game/mana.js';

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
const N = '(a|an|one|two|three|four|five|six|seven|\\d+)';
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
  if ((m = /^scry (\d+)$/i.exec(s))) return { effects: [{ scry: num(m[1]) }] };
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
  if ((m = new RegExp(`^create ${N} (\\d+)/(\\d+) ((?:(?:white|blue|black|red|green|colorless)(?:,? and |, )?)+) ([A-Z][a-z]+(?: [A-Z][a-z]+)*) (artifact )?creature tokens?(?: with (flying|haste|vigilance|lifelink|deathtouch|trample|reach|menace))?$`).exec(s.replace(/^Create/, 'create')))) {
    const colors = m[4].split(/,? and |, /).map((w) => COLOR[w.trim()]).filter(Boolean);
    return { effects: [{ createToken: { n: num(m[1]), name: m[5], pt: [Number(m[2]), Number(m[3])], colors, types: `Token ${m[6] ? 'Artifact ' : ''}Creature — ${m[5]}`, keywords: m[7] ? [m[7]] : [], text: m[7] ? m[7][0].toUpperCase() + m[7].slice(1) : '' } }] };
  }
  if ((m = SEARCH.exec(s))) {
    const type = m[1].toLowerCase() === 'a land card' ? 'Land' : m[2] ? `Basic Land.${m[2]}` : m[3] || 'Basic Land';
    if (type.includes('.')) return null; // "basic Forest": the search effect matches one type word
    return { effects: [{ search: { type, to: m[4].startsWith('onto') ? 'battlefield' : 'hand', ...(m[5] ? { tapped: true } : {}) } }] };
  }
  if ((m = /^search your library for up to two basic land cards, (?:reveal them, )?put them (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) return { effects: [{ search: { type: 'Basic Land', n: 2, to: m[1].startsWith('onto') ? 'battlefield' : 'hand', ...(m[2] ? { tapped: true } : {}) } }] };
  return null;
}

// A run of sentences -> one script part { target?, upTo?, do } (at most one target), or null.
export function partOf(text) {
  const out = { do: [] };
  let may = false;
  let body = text.trim().replace(/\.$/, '');
  if (/^you may /i.test(body)) { may = true; body = body.replace(/^you may /i, ''); body = body[0].toUpperCase() + body.slice(1); }
  // "Draw a card, then discard a card" etc are not templates; split on ". " and on ", then "
  const parts = body.split(/\.\s+/);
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
    'When ~ enters': ['etb'], 'When ~ dies': ['dies'], 'Whenever ~ attacks': ['attacks'],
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
function staticLine(line) {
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
  const m = /^((?:\{[^}]+\}|, )+(?:, )?(?:Sacrifice ~)?): (.+?)(?: Activate only as a sorcery\.)?$/.exec(line);
  if (!m || /\bAdd\b/.test(m[2])) return null;
  const cost = m[1].replace(/Sacrifice ~/, 'sacrifice').replace(/,\s*$/, '');
  if (/\{(X|Q|E)\}/.test(cost) || !/^(\{[^}]+\}(, )?)+(sacrifice)?$/.test(cost)) return null;
  const part = partOf(m[2]);
  if (!part) return null;
  return { cost, ...(/Activate only as a sorcery\.$/.test(line) ? { speed: 'sorcery' } : {}), ...part, text: line.replace(/~/g, name) };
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
  const selfWords = /\b(this (?:creature|land|artifact|enchantment|spell|Equipment)|this)\b(?= (?:deals|enters|dies|attacks|gets|gains|leaves))|(?<=Sacrifice )this (?:creature|land|artifact|enchantment)|(?<=(?:counters?|counter) on )this (?:creature|artifact)/gi;
  let did = false;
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
    if (!spell && (m = /^~ enters tapped unless you control an? (Plains|Island|Swamp|Mountain|Forest) or an? (Plains|Island|Swamp|Mountain|Forest)\.$/.exec(line))) { script.entersTapped = { unlessControl: [m[1], m[2]] }; did = true; continue; }
    if (!spell && (m = /^As ~ enters, you may reveal an? (Plains|Island|Swamp|Mountain|Forest) or (?:an? )?(Plains|Island|Swamp|Mountain|Forest) card from your hand\. If you don't, ~ enters tapped\.$/.exec(line))) { script.entersTapped = { unlessReveal: [m[1], m[2]] }; did = true; continue; }
    if (spell && /^This spell costs \{1\} less to cast for each creature on the battlefield\.$/.test(line)) { script.costLess = 'perCreature'; did = true; continue; }
    if (!spell && /^You have no maximum hand size\.$/.test(line)) { (script.static ||= []).push({ noMaxHandSize: true }); did = true; continue; }
    if (/^(Flashback|Spectacle) (\{[^}]+\})+$/.test(line)) continue; // alternative costs: keywords.js
    if (!spell && /^Evoke (\{[^}]+\})+$/.test(line)) { (script.triggers ||= []).push({ on: 'etb', if: 'evoked', text: 'Evoked: sacrifice it.', do: [{ sacrifice: 'self' }] }); continue; }
    if (!spell && /^Equip (\{[^}]+\})+$/.test(line) && /\bEquipment\b/.test(type)) continue; // keywords.js
    // Oblivion Ring's older wording: the exile on entering lasts until it leaves.
    if (!spell && /^When ~ leaves the battlefield, return the exiled (card|permanent) to the battlefield under its owner's control\.$/.test(line)) {
      const ex = script.triggers?.find((t) => t.on === 'etb' && t.do.some((e) => e.exile === true));
      if (!ex) return null;
      ex.do = ex.do.map((e) => (e.exile === true ? { ...e, exile: 'untilSourceLeaves' } : e));
      continue;
    }
    if (!spell && (m = staticLine(line))) { (script.static ||= []).push(...m); did = true; continue; }
    if (!spell && (m = activatedLine(line, name))) { (script.activated ||= []).push(m); did = true; continue; }
    if (!spell && (m = TRIGGER.exec(line))) {
      const ons = triggerOn(m[1]);
      const body = m[2][0].toUpperCase() + m[2].slice(1);
      const part = ons && partOf(body);
      if (!part) return null;
      for (const on of ons) (script.triggers ||= []).push({ on, ...part, text: body.replace(/~/g, name) });
      did = true;
      continue;
    }
    if (spell && !script.spell) {
      const part = partOf(line);
      if (!part) return null;
      script.spell = [part];
      did = true;
      continue;
    }
    return null;
  }
  return did ? script : null;
}
