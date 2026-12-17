// Buttons for what a card says that the engine doesn't run (DESIGN.md "Sandbox fallback"): "Amass
// Goblins X", "create two 1/1 Thopter tokens with flying", "put a +1/+1 counter on target creature",
// "each opponent loses 1 life", "~ deals 3 damage to any target". The table can't tell when Azog
// destroys a creature, but its controller can still amass the right amount with one button.
//
//   handActions(card, info?) -> [{ kind, label, … }]   (info: scriptInfo(card), for its manual lines)
//
// Only lines the engine leaves to the table are read: none for a card that runs in full, the drafter's
// manual lines for a partly drafted card, every line otherwise. An amount the text can't give ("X,
// where X is that creature's power", "that many") is null: the player says how many. The sandbox's
// byHand action (game/sandbox.js) looks the list up again on the server and runs the chosen one.
import { stripReminder, parseCreate, recipient, targetPhrase, handCards, digKinds } from './drafter.js';
import { TOKENS } from './tokens.js';

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twice: 2 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : WORDS[String(w).toLowerCase()] ?? null);
const COUNT = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+|X|that many|a number of)';
const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const NUMBER_WORD = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ANIM_WORDS = ['flying', 'haste', 'trample', 'lifelink', 'deathtouch', 'vigilance', 'first strike', 'double strike', 'indestructible', 'hexproof', 'menace', 'reach', 'defender'];
// What a library search looks for, as type-line words: "basic land" -> Basic Land, "Elf" -> Elf,
// "basic Forest or Island" -> Basic + one of Forest, Island, "Lesson or Noble" -> one of them. Null when
// it names a card or asks something the type line can't tell ("with mana value 3 or less" is left to you).
const TYPE_WORD = { basic: 'Basic', snow: 'Snow', legendary: 'Legendary', land: 'Land', creature: 'Creature', artifact: 'Artifact', enchantment: 'Enchantment', instant: 'Instant', sorcery: 'Sorcery', planeswalker: 'Planeswalker', equipment: 'Equipment', aura: 'Aura' };
function searchSpec(phrase) {
  const words = phrase.trim().replace(/,$/, '');
  if (!words) return { type: '' };
  if (/\bnamed\b/.test(words)) return null;
  const alts = words.split(/,? or |, /);
  const fixed = alts.length > 1 ? alts[0].split(' ').slice(0, -1) : alts[0].split(' ');
  if (alts.length > 1) alts[0] = alts[0].split(' ').at(-1);
  const norm = (w) => TYPE_WORD[w.toLowerCase()] || (/^[A-Z][a-z-]+$/.test(w) ? w : null);
  const type = fixed.map(norm);
  const anyOf = alts.length > 1 ? alts.map((a) => (a.includes(' ') ? null : norm(a))) : null;
  if (type.some((w) => !w) || anyOf?.some((w) => !w)) return null;
  return { type: type.join(' '), ...(anyOf && { anyOf }) };
}
// Where a phrase ends inside a longer sentence: "… tokens, then …", "… counters on it for each …"
const ENDS = [', then ', ' for each ', ', where ', ' where ', ' that ', ' tapped and attacking', ' under ', ' attached to ', ' equal to ', ' and ', ', '];

// The lines of a card the table carries out by hand, card name as "~", reminder text out.
function manualLines(card, info) {
  if (!card || info?.status === 'full') return [];
  const raw = info?.manual?.length ? info.manual : [card.text, ...(card.faces || []).map((f) => f.text)].filter(Boolean).join('\n').split('\n');
  const names = [card.name, ...(card.faces || []).map((f) => f.name)].filter(Boolean);
  const short = card.name.split(/,| of | the /)[0];
  return raw.map((l) => {
    let s = stripReminder(String(l));
    for (const n of names) s = s.split(n).join('~');
    if (short.length > 3 && short !== card.name) s = s.split(short).join('~');
    return s.replace(/\bthis (creature|artifact|enchantment|land|permanent|token|Saga|Vehicle|Equipment)\b/gi, '~');
  }).filter(Boolean);
}

// "a 1/1 white Soldier creature token" at the start of `rest`, longest reading first.
function cuts(rest) {
  const out = new Set([rest.replace(/\.$/, '')]);
  for (const e of ENDS) for (let i = rest.indexOf(e); i > 0; i = rest.indexOf(e, i + 1)) out.add(rest.slice(0, i));
  const dot = rest.indexOf('.');
  if (dot > 0) out.add(rest.slice(0, dot));
  return [...out].sort((a, b) => b.length - a.length);
}

// A token the drafter can't fully read ("a Map token", "a 2/2 Zombie with decayed") still gets made
// by hand: its name, size, colours and types, without abilities.
function plainToken(s) {
  const m = /^(?:a|an|\w+) (tapped )?(?:(\d+)\/(\d+) )?((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | )?)*?)((?:[A-Z][a-z]+ )+)(legendary )?(artifact )?(enchantment )?(creature )?tokens?\b/.exec(s);
  if (!m) return null;
  const [, tapped, p, t, colorWords, subWords, legendary, artifact, enchantment, creature] = m;
  const sub = subWords.trim();
  if (TOKENS[sub]) return { kind: sub, ...(tapped && { tapped: true }) };
  const colors = colorWords.split(/,? and |, | /).map((w) => COLOR[w.trim()]).filter(Boolean);
  const named = /\btokens? named ([A-Z][A-Za-z' ]+?)(?= attached| with| that|,|\.|$)/.exec(s)?.[1];
  const kinds = [legendary && 'Legendary', artifact && 'Artifact', enchantment && 'Enchantment', (creature || p) && 'Creature'].filter(Boolean);
  return { name: named || sub, pt: p ? [Number(p), Number(t)] : null, colors, types: `Token ${kinds.join(' ') || 'Artifact'} — ${sub}`, keywords: [], text: '', ...(tapped && { tapped: true }) };
}

function tokenFrom(rest) {
  let n = 1;
  let body = rest;
  const c = new RegExp(`^${COUNT} `, 'i').exec(body);
  if (!c) return null;
  if (/^(X|that many|a number of)$/i.test(c[1])) { n = null; body = `a ${body.slice(c[0].length)}`; }
  else n = num(c[1]);
  if (/^a token that's a copy|^a copy|tokens? that are copies/i.test(body)) return null;
  for (const s of cuts(body)) {
    // parseCreate counts the tokens itself; ask it for one and keep our count
    const spec = parseCreate(s.replace(new RegExp(`^${COUNT} `, 'i'), 'a '));
    if (spec) { delete spec.n; return { n, spec }; }
  }
  const spec = plainToken(body);
  return spec ? { n, spec } : null;
}

const tokenName = (spec) => spec.kind || spec.name;
function tokenLabel(n, spec) {
  const pt = spec.pt ? `${spec.pt.join('/')} ` : '';
  const kw = spec.keywords?.length ? ` with ${spec.keywords.join(', ')}` : '';
  if (n == null) return `Create ${pt}${tokenName(spec)} tokens${kw}…`;
  return `Create ${n === 1 ? (/^[AEIOU]/.test(tokenName(spec)) && !pt ? 'an' : 'a') : NUMBER_WORD[n] || n} ${pt}${tokenName(spec)} token${n === 1 ? '' : 's'}${kw}`;
}

// What "put … counters on X" puts them on: the card itself, every match, or something to click.
// `phrases` are the readings of the words after "on", longest first.
function counterTarget(phrases) {
  for (const p of phrases.map((x) => x.trim())) {
    if (/^(~|it|him|her|them|itself)$/i.test(p)) return { on: 'self', what: '~' };
    const r = /^(each|all) /i.test(p) && recipient(p);
    if (r?.to?.startsWith('all:')) return { on: r.to, what: p };
  }
  const t = phrases.map((x) => x.trim()).find((p) => /^(?:up to (?:one|two|three) |another )?target [a-z -]+$/i.test(p));
  return t ? { on: 'pick', what: t.replace(/^(?:up to (?:one|two|three) |another )?target /i, 'a ') } : null;
}

// Who a life gain or loss is for.
function lifeWho(subject) {
  const s = (subject || 'you').toLowerCase();
  if (s === 'you') return 'you';
  if (s === 'each opponent') return 'opponents';
  if (s === 'each player') return 'all';
  return 'pick'; // target player, target opponent, that player, its controller…
}
const LIFE_SUBJECT = { you: '', opponents: 'Each opponent ', all: 'Each player ', pick: 'A player ' };

// What "~ deals N damage to …" can hit.
function damageTo(phrase) {
  const p = phrase.trim().toLowerCase();
  if (p === 'any target' || /^target (creature|player|planeswalker)(,| or) /.test(p)) return 'pick';
  if (/^(up to one |another )?target (player|opponent)$/.test(p)) return 'pickPlayer';
  if (/^(up to one |another )?target .*(creature|planeswalker)/.test(p)) return 'pickCreature';
  if (p === 'each opponent') return 'opponents';
  if (p === 'each player') return 'all';
  const r = recipient(phrase.trim());
  if (r?.to?.startsWith('all:')) return r.to;
  return null;
}

// A permanent to click ("target creature an opponent controls") or every match ("each creature"),
// from the readings of a phrase, longest first: { on: 'pick', filter, what } or { on: 'all:…', what }.
function permanentsOf(phrases, { self = false } = {}) {
  for (const p of phrases.map((x) => x.trim())) {
    if (self && /^(~|it|itself)$/i.test(p)) return { on: 'self', what: '~' };
    if (/^permanents you control$/i.test(p)) return { on: 'all:permanent.you', what: p };
    const opp = /^(?:each |all )?(creatures?|nonland permanents?|permanents?|artifacts?) (?:your opponents control|an opponent controls)$/i.exec(p);
    if (opp) return { on: `all:${opp[1].toLowerCase().replace(/s$/, '').replace('nonland permanent', 'permanent.nonland')}.notYou`, what: p };
    const r = !/\btarget\b/i.test(p) && recipient(p);
    if (r?.to?.startsWith('all:')) return { on: r.to, what: p };
    if (/graveyard|spell|target (player|opponent)|any target/i.test(p)) continue;
    const q = p.replace(/^(?:up to (?:one|two|three) )?other target /i, 'another target ');
    const t = /^(?:up to (?:one|two|three) |another )?target /i.test(q) && targetPhrase(q);
    if (t?.filter) return { on: 'pick', filter: t.filter, what: q.replace(/^another target /i, 'another ').replace(/^(?:up to (?:one|two|three) )?target /i, 'a ').replace(/\b(permanent|creature|artifact|enchantment|land|planeswalker)s\b/g, '$1').replace(/^a ([aeiou])/i, 'an $1') };
  }
  return null;
}
// "Vampire or Wizard creature" -> { any: ['Vampire', 'Wizard'], all: ['creature'] }; "instant or sorcery" ->
// { any: ['instant', 'sorcery'] }; "nonland permanent" -> { any: [the permanent types], non: ['land'] }
const CARD_TYPES = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle', 'instant', 'sorcery'];
function graveyardCards(phrase) {
  const out = { any: [], all: [], non: [] };
  const subs = [], kinds = [];
  for (const w of phrase.split(/,? or |, | /).filter(Boolean)) {
    const lw = w.toLowerCase(), non = /^non-?([a-z]+)$/i.exec(w);
    if (non) out.non.push(non[1].toLowerCase());
    else if (lw === 'permanent') kinds.push(...CARD_TYPES.slice(0, 6));
    else if (CARD_TYPES.includes(lw) || lw === 'legendary' || lw === 'basic') kinds.push(lw);
    else if (/^[A-Z][a-z-]+$/.test(w)) subs.push(w);
    else return null;
  }
  if (subs.length) { out.any = subs; out.all = kinds.filter((k) => k !== 'legendary' && k !== 'basic').length === 1 ? kinds : []; if (kinds.includes('legendary')) out.all.push('legendary'); }
  else { out.any = kinds.filter((k) => k !== 'legendary' && k !== 'basic'); out.all = kinds.filter((k) => k === 'legendary' || k === 'basic'); }
  return out;
}
const KW = '(flying|haste|trample|lifelink|deathtouch|vigilance|first strike|double strike|indestructible|hexproof|menace|reach)';
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const ask = (where) => (where.on === 'pick' ? '…' : '');
// "~ gets" / "Creatures you control get"
const verbFor = (where, v) => (where.on.startsWith('all:') ? v : `${v}s`);
const subj = (where) => (where.on === 'self' ? '~' : cap(where.what));

// Is the words at `i` a condition ("Whenever you draw a card", "if you would discard") rather than
// something to do? Looks at the start of the clause it sits in.
function isCondition(text, i) {
  const before = text.slice(0, i);
  const start = Math.max(before.lastIndexOf('. '), before.lastIndexOf(', '), before.lastIndexOf(': '), before.lastIndexOf('\n'));
  const clause = before.slice(start + 1).trim();
  return /^(whenever|when|if|as long as|each time|unless|the first|for each|at the beginning|as)\b/i.test(clause) || /\bwould\s*$/i.test(clause) || /\b(cards? (you|they)|you've|they've|each card)\s*$/i.test(clause);
}
// The subject of draws / mills / discards / sacrifices.
const SUBJECT = '(?:(each player|each opponent|target player|target opponent|that player|its controller|defending player|you|they) )?';
function playerWho(subject) {
  const s = (subject || 'you').toLowerCase();
  if (s === 'you') return 'you';
  if (s === 'each opponent') return 'opponents';
  if (s === 'each player') return 'all';
  return 'pick';
}
const WHO_SUBJECT = { you: '', opponents: 'Each opponent ', all: 'Each player ', pick: 'A player ' };
const the = (w) => (w ? `${w[0].toUpperCase()}${w.slice(1)}` : w);

export function handActions(card, info = null) {
  const out = [];
  const seen = new Set();
  const add = (a) => {
    const k = JSON.stringify(a);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(a);
  };
  for (const line of manualLines(card, info)) {
    const text = line.replace(/^[IVX]+(?:, [IVX]+)* — /, ''); // Saga chapters
    const found = [];
    let m;
    // Amass Goblins 2 / X; "its controller amasses …" (Azog): the player says whose Army
    for (m of text.matchAll(/\b(?:((?:[Ii]ts|[Tt]hat|[Tt]arget|[Ee]ach) (?:controller|player|opponent)|[Tt]hey) )?amass(?:es)? ([A-Z][a-z]+?)s (\w+)/g)) {
      const n = num(m[3]);
      const type = m[2];
      const who = m[1] && !/^they$/i.test(m[1]) ? 'choose' : 'you';
      found.push([m.index, { kind: 'amass', type, n, who, label: n == null ? `Amass ${type}s…` : `Amass ${type}s ${n}` }]);
    }
    // Create tokens; investigate (a Clue)
    for (m of text.matchAll(/\bcreates? (.+)$/gi)) {
      const t = tokenFrom(m[1]);
      if (t) found.push([m.index, { kind: 'token', n: t.n, spec: t.spec, label: tokenLabel(t.n, t.spec) }]);
    }
    for (m of text.matchAll(/\binvestigate(?: (twice|three times))?\b/gi)) {
      const n = m[1] ? (m[1] === 'twice' ? 2 : 3) : 1;
      found.push([m.index, { kind: 'token', n, spec: { kind: 'Clue' }, label: `Investigate${n > 1 ? ` ${m[1]}` : ''} (${n === 1 ? 'a Clue token' : `${n} Clue tokens`})` }]);
    }
    // Counters: "put a +1/+1 counter on target creature", "put X oil counters on ~"
    for (m of text.matchAll(new RegExp(`\\bput ${COUNT} ([+-]\\d+/[+-]\\d+|[a-z]+) counters? on (.+)$`, 'gi'))) {
      const n = num(m[1]);
      const kind = m[2].toLowerCase();
      if (kind === 'additional') continue;
      const where = counterTarget(cuts(m[3]));
      if (!where) continue;
      const many = n == null || n > 1;
      found.push([m.index, { kind: 'counters', counter: kind, n, on: where.on, label: `${n == null ? 'Some' : n === 1 ? 'A' : NUMBER_WORD[n] ? NUMBER_WORD[n][0].toUpperCase() + NUMBER_WORD[n].slice(1) : n} ${kind} counter${many ? 's' : ''} on ${where.what}${n == null || where.on === 'pick' ? '…' : ''}` }]);
    }
    // Life: "you gain 3 life", "each opponent loses 1 life", "target player loses X life"
    for (m of text.matchAll(/\b(you|each opponent|each player|target opponent|target player|that player|its controller|defending player) (gain|gains|lose|loses) (\w+|that much) life\b/gi)) {
      const n = /that much/i.test(m[3]) ? null : num(m[3]);
      if (n === undefined) continue;
      const who = lifeWho(m[1]);
      const gain = /^gain/i.test(m[2]);
      const verb = who === 'you' ? (gain ? 'Gain' : 'Lose') : (gain ? 'gains' : 'loses');
      found.push([m.index, { kind: 'life', gain, n, who, label: `${LIFE_SUBJECT[who]}${verb} ${n ?? 'X'} life${n == null || who === 'pick' ? '…' : ''}` }]);
    }
    for (m of text.matchAll(/\b(you|each opponent|each player|target opponent|target player|that player|its controller) (gain|gains|lose|loses) life equal to\b/gi)) {
      const who = lifeWho(m[1]);
      const gain = /^gain/i.test(m[2]);
      const verb = who === 'you' ? (gain ? 'Gain' : 'Lose') : (gain ? 'gains' : 'loses');
      found.push([m.index, { kind: 'life', gain, n: null, who, label: `${LIFE_SUBJECT[who]}${verb} X life…` }]);
    }
    // Damage from the card itself: "~ deals 3 damage to any target", "deals X damage to each opponent"
    for (m of text.matchAll(/(?<![\w'])(~|it) deals (\w+) damage to (.+)$/g)) {
      const n = num(m[2]);
      if (n === undefined) continue;
      const to = cuts(m[3]).map(damageTo).find(Boolean);
      if (!to) continue;
      const what = { pick: 'any target', pickPlayer: 'a player', pickCreature: 'a creature', opponents: 'each opponent', all: 'each player' }[to] || cuts(m[3]).find((s) => damageTo(s));
      found.push([m.index, { kind: 'damage', n, to, label: `${n ?? 'X'} damage to ${what}${n == null || to.startsWith('pick') ? '…' : ''}` }]);
    }
    for (m of text.matchAll(/(?<![\w'])(~|it) deals damage equal to .+? to (.+)$/g)) {
      const to = cuts(m[2]).map(damageTo).find(Boolean);
      if (!to) continue;
      const what = { pick: 'any target', pickPlayer: 'a player', pickCreature: 'a creature', opponents: 'each opponent', all: 'each player' }[to] || cuts(m[2]).find((s) => damageTo(s));
      found.push([m.index, { kind: 'damage', n: null, to, label: `X damage to ${what}…` }]);
    }
    // Removal and the like: "destroy target creature", "exile target nonland permanent", "return
    // target creature to its owner's hand", "tap up to one target creature", "destroy all creatures"
    for (m of text.matchAll(/\b(destroy|exile|tap|untap) (.+)$/gi)) {
      const verb = m[1].toLowerCase();
      if (/^(the top|cards?|your|it|that|them|those|all cards)\b/i.test(m[2])) continue;
      const where = permanentsOf(cuts(m[2]));
      if (where) found.push([m.index, { kind: verb, ...where, label: `${cap(verb)} ${where.what}${ask(where)}` }]);
    }
    for (m of text.matchAll(/\breturn (.+?) to (?:its|their) owners?'s? hands?\b/gi)) {
      const where = permanentsOf([m[1]]);
      if (where) found.push([m.index, { kind: 'bounce', ...where, label: `Return ${where.what} to its owner's hand${ask(where)}` }]);
    }
    // "target creature gets +2/+2 and gains trample until end of turn", "creatures you control get +1/+0"
    for (m of text.matchAll(new RegExp(`(?:^|[,.] |\\bthen |\\band )([^,.]*?) (?:gets?|get) ([+-](?:\\d+|X))/([+-](?:\\d+|X))(?: and gains? ${KW}(?:,? and ${KW})?)? until end of turn`, 'gi'))) {
      const where = permanentsOf([m[1].replace(/^.*: /, '').replace(/^(?:then |and |you may have )/i, '')], { self: true });
      if (!where) continue;
      const keywords = [m[4], m[5]].filter(Boolean).map((k) => k.toLowerCase());
      const x = /X/.test(m[2] + m[3]);
      const ptOf = (v) => (/X/.test(v) ? (v[0] === '-' ? '-X' : 'X') : Number(v));
      found.push([m.index, { kind: 'pump', ...where, pt: [ptOf(m[2]), ptOf(m[3])], keywords, ...(x && { n: null }), label: `${subj(where)} ${verbFor(where, 'get')} ${m[2]}/${m[3]}${keywords.length ? ` and ${keywords.join(', ')}` : ''} this turn${x ? '…' : ask(where)}` }]);
    }
    for (m of text.matchAll(new RegExp(`(?:^|[,.] |\\bthen |\\band )([^,.]*?) gains? ${KW}(?:,? (?:and )?${KW})?(?:,? and ${KW})? until end of turn`, 'gi'))) {
      if (/ gets? [+-]/.test(m[1])) continue;
      const where = permanentsOf([m[1].replace(/^.*: /, '').replace(/^(?:then |and |you may have )/i, '')], { self: true });
      if (!where) continue;
      const keywords = [m[2], m[3], m[4]].filter(Boolean).map((k) => k.toLowerCase());
      found.push([m.index, { kind: 'pump', ...where, pt: null, keywords, label: `${subj(where)} ${verbFor(where, 'gain')} ${keywords.join(', ')} this turn${ask(where)}` }]);
    }
    // "target creature can't block this turn", "~ can't attack or block this turn"
    for (m of text.matchAll(/(?:^|[,.] |\bthen |\band |: )([^,.]*?) can't (attack or block|block|attack) this turn/gi)) {
      const where = permanentsOf([m[1].replace(/^(?:then |and |you may have )/i, '')], { self: true });
      if (!where) continue;
      const keywords = [/attack/i.test(m[2]) && 'cantAttack', /block/i.test(m[2]) && 'cantBlock'].filter(Boolean);
      found.push([m.index, { kind: 'pump', ...where, pt: null, keywords, label: `${subj(where)} can't ${m[2].toLowerCase()} this turn${ask(where)}` }]);
    }
    // "creatures you control gain trample and get +X/+X until end of turn" (Craterhoof)
    for (m of text.matchAll(new RegExp(`(?:^|[,.:] |\\bthen |\\band )([^,.:]*?) gains? ${KW} and gets? ([+-](?:\\d+|X))/([+-](?:\\d+|X)) until end of turn`, 'gi'))) {
      const where = permanentsOf([m[1].replace(/^(?:then |and |you may have )/i, '')], { self: true });
      if (!where) continue;
      const x = /X/.test(m[3] + m[4]);
      const ptOf = (v) => (/X/.test(v) ? (v[0] === '-' ? '-X' : 'X') : Number(v));
      found.push([m.index, { kind: 'pump', ...where, pt: [ptOf(m[3]), ptOf(m[4])], keywords: [m[2].toLowerCase()], ...(x && { n: null }), label: `${subj(where)} ${verbFor(where, 'get')} ${m[3]}/${m[4]} and ${m[2].toLowerCase()} this turn${x ? '…' : ask(where)}` }]);
    }
    // Draw and mill an amount the text can't give ("draw cards equal to …", "mill X cards"); fixed
    // amounts already have the library shortcuts (public/table/cardtext.js).
    for (m of text.matchAll(new RegExp(`\\b${SUBJECT}(draws?|mills?) (X|that many) cards?\\b|\\b${SUBJECT}(draws?|mills?) cards equal to\\b`, 'gi'))) {
      if (isCondition(text, m.index)) continue;
      const verb = (m[2] || m[5]).toLowerCase().replace(/s$/, '');
      const who = playerWho(m[1] ?? m[4]);
      found.push([m.index, { kind: verb, n: null, who, label: who === 'you' ? `${the(verb)} X cards…` : `${WHO_SUBJECT[who]}${verb}s X cards…` }]);
    }
    for (m of text.matchAll(/\b(scry|surveil) X\b/gi)) found.push([m.index, { kind: m[1].toLowerCase(), n: null, label: `${the(m[1].toLowerCase())} X…` }]);
    // Discard: you pick from your own hand; anyone else is asked to (their hand is hidden)
    for (m of text.matchAll(new RegExp(`\\b${SUBJECT}discards? (${COUNT.slice(1, -1)}|their hand|your hand)( cards?)?( at random)?\\b`, 'gi'))) {
      if (isCondition(text, m.index)) continue;
      if (/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|X|that many|a number of)$/i.test(m[2]) && !m[3]) continue;
      const who = playerWho(m[1]);
      const hand = /hand$/i.test(m[2]);
      const n = hand ? 'hand' : num(m[2]);
      if (n === undefined) continue;
      const amount = hand ? (who === 'you' ? 'your hand' : 'their hand') : (n === 1 ? 'a card' : `${NUMBER_WORD[n] && n > 1 ? NUMBER_WORD[n] : n ?? 'X'} cards`);
      found.push([m.index, { kind: 'discard', n: hand ? 'hand' : n, who, random: !!m[4], label: who === 'you' ? `Discard ${amount}${m[4] ? ' at random' : ''}${n == null ? '…' : ''}` : `${WHO_SUBJECT[who]}discards ${amount}${m[4] ? ' at random' : ''}${m[4] ? '' : ' (they choose)'}${n == null || who === 'pick' ? '…' : ''}` }]);
    }
    // Sacrifice: the card itself, or one of your permanents to click; another player is asked to
    for (m of text.matchAll(new RegExp(`\\b${SUBJECT}sacrifices? (~|it|(?:a|an|another|one|two|three) [a-z ]+?)(?=[,.:]|$| and | then | unless | with | of )`, 'gi'))) {
      if (isCondition(text, m.index)) continue;
      const who = playerWho(m[1]);
      const what = m[2];
      if (/^(~|it)$/i.test(what)) {
        if (who !== 'you' || /^it$/i.test(what) && !/^sacrifice it/i.test(m[0])) continue;
        found.push([m.index, { kind: 'sacrifice', on: 'self', label: 'Sacrifice ~' }]);
        continue;
      }
      const n = num(what.split(' ')[0]) || 1;
      const rest = what.replace(/^(a|an|one|two|three) /i, '').replace(/^another /i, 'another ');
      const t = targetPhrase(`${/^another /i.test(rest) ? 'another target' : 'target'} ${rest.replace(/^another /i, '')}`);
      if (!t?.filter) continue;
      const one = what.replace(/^(one|two|three) /i, 'a ').replace(/s$/, '').replace(/^a ([aeiou])/i, 'an $1');
      if (who === 'you') found.push([m.index, { kind: 'sacrifice', on: 'pick', filter: `${t.filter}.you`, n, what: one, label: `Sacrifice ${n > 1 ? what : one}…` }]);
      else found.push([m.index, { kind: 'sacrifice', on: 'ask', filter: t.filter, who, n, what, label: `${WHO_SUBJECT[who]}sacrifices ${what} (they choose)${who === 'pick' ? '…' : ''}` }]);
    }
    // Back from a graveyard: "return target creature card from your graveyard to your hand", "return
    // ~ from your graveyard to the battlefield tapped", "put target creature card from a graveyard
    // onto the battlefield under your control"
    for (m of text.matchAll(/\b(?:return|put) (~|this card|it|(?:up to one )?target [a-z ,]+?card|an? [a-z ,]+?card) from (your|a|their|an opponent's) graveyard (?:to|onto|into) (your hand|its owner's hand|their owner's hand|the battlefield|your library)( tapped)?( under your control)?/gi)) {
      const self = /^(~|this card|it)$/i.test(m[1]);
      if (/^it$/i.test(m[1]) && !/\b~|this card\b/.test(text.slice(0, m.index))) continue;
      const to = /hand/i.test(m[3]) ? 'hand' : /library/i.test(m[3]) ? 'library' : 'battlefield';
      if (to === 'library') continue;
      const where = to === 'hand' ? 'hand' : `battlefield${m[4] ? ' tapped' : ''}`;
      if (self) { found.push([m.index, { kind: 'fromGraveyard', self: true, to, tapped: !!m[4], label: `Return ~ from your graveyard to the ${where === 'hand' ? 'your hand' : where}`.replace('the your hand', 'your hand') }]); continue; }
      const kind = m[1].replace(/^(?:up to one )?target |^an? /i, '');
      const t = targetPhrase(`target ${kind} from your graveyard`);
      if (!t?.filter) continue;
      const filter = m[2].toLowerCase() === 'your' ? t.filter : t.filter.replace('.yourGraveyard', '');
      const whose = m[2].toLowerCase() === 'your' ? 'your graveyard' : 'a graveyard';
      found.push([m.index, { kind: 'fromGraveyard', to, tapped: !!m[4], filter, what: `${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind}`, label: `Return ${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind} from ${whose} to ${to === 'hand' ? 'your hand' : `the ${where}`}…` }]);
    }
    // What the click-a-card version above can't read ("target permanent card with mana value 3 or less",
    // "target Vampire or Wizard creature card", "up to two target cards", "all artifact cards", "on top
    // of your library"): the graveyard's cards that fit come up in the table's choice prompt
    const gyDone = new Set(found.filter(([, x]) => x.kind === 'fromGraveyard').map(([i]) => i));
    for (m of text.matchAll(/\b(?:return|put) (all |up to (?:one|two|three|four|five) |any number of |one |two |three )?(?:target )?((?:[A-Za-z-]+(?:,? and\/or |,? or |, | ))*?)cards?( with mana value (\d+) or less)? from (your|a|their|an opponent's) graveyard (?:to|onto|into|on) (your hand|its owner's hand|their owner's hand|the battlefield|top of your library)( tapped)?( under your control)?/gi)) {
      if (gyDone.has(m.index) || isCondition(text, m.index) && !/^(?:when|whenever|at the beginning)\b/i.test(text.slice(0, m.index).split(/\. |\n/).pop())) continue;
      const kinds = m[2].replace(/\band\/or\b/g, 'or').trim();
      const cards = graveyardCards(kinds);
      if (!cards) continue;
      if (m[4]) cards.mvLe = Number(m[4]);
      const all = /^all /i.test(m[1] || '');
      const n = all ? 99 : /^any number/i.test(m[1] || '') ? 99 : num((m[1] || 'one').replace(/^up to /i, '').trim()) || 1;
      const to = /hand/i.test(m[6]) ? 'hand' : /library/i.test(m[6]) ? 'top' : 'battlefield';
      const whose = m[5].toLowerCase() === 'your' ? 'you' : 'any';
      const words = `${kinds ? `${kinds} ` : ''}card${m[4] ? ` with mana value ${m[4]} or less` : ''}`;
      const where = to === 'hand' ? 'your hand' : to === 'top' ? 'top of your library' : `the battlefield${m[7] ? ' tapped' : ''}`;
      found.push([m.index, { kind: 'graveyard', cards, n, all, to, tapped: !!m[7], whose,
        label: `${to === 'top' ? 'Put' : 'Return'} ${all ? `all ${words}s` : n === 99 ? `any number of ${words}s` : n > 1 ? `up to ${NUMBER_WORD[n]} ${words}s` : `${/^[aeiou]/i.test(words) ? 'an' : 'a'} ${words}`} from ${whose === 'you' ? 'your graveyard' : 'a graveyard'} ${to === 'top' ? 'on' : 'to'} ${where}${all ? '' : '…'}` }]);
    }
    // Digging by hand where the engine can't ("look at the top X cards, where X is …", Pieces of the Puzzle's
    // "up to two instant and/or sorcery cards"): the top cards come up in the table's choice prompt
    for (m of text.matchAll(/\b(?:look at|reveal) the top (one|two|three|four|five|six|seven|eight|nine|ten|X|\d+) cards? of your library(?:, where X is [^.]+)?\. ([^\n]*)/gi)) {
      const n = /^X$/i.test(m[1]) ? null : num(m[1]);
      const next = m[2].replace(/\band\/or\b/g, 'or');
      const rest = /put the rest into your graveyard|the (?:rest|other) into your graveyard/i.test(next) ? 'graveyard' : 'bottom';
      let d = null;
      let k;
      if ((k = /^Put (one|up to two) of them into your hand and the (?:other|rest)/i.exec(next))) d = { kinds: [], ...(/^one$/i.test(k[1]) ? { must: 1 } : { max: 2 }), words: /^one$/i.test(k[1]) ? 'one of them' : 'up to two of them' };
      else if ((k = /^(?:You may )?(?:reveal|put) (a|an|any number of|up to (?:one|two|three)) ([A-Za-z ,'-]+?) cards? (?:from among them|revealed this way) (?:and put (?:it|them|that card|those cards) )?(into your hand|onto the battlefield( tapped)?)/i.exec(next))) {
        const kinds = digKinds(k[2]);
        if (!kinds) continue;
        const max = /any number/i.test(k[1]) ? 99 : /up to/i.test(k[1]) ? num(k[1].replace(/^up to /i, '')) : 1;
        d = { kinds, max, to: /battlefield/i.test(k[3]) ? 'battlefield' : 'hand', ...(k[4] && { tapped: true }), words: `${max >= 99 ? 'any number of' : max > 1 ? `up to ${NUMBER_WORD[max]}` : /^[aeiou]/i.test(k[2]) ? 'an' : 'a'} ${k[2]} card${max > 1 ? 's' : ''}` };
      } else if ((k = /^Put all ([A-Za-z ,'-]+?) cards revealed this way into your hand/i.exec(next))) {
        const kinds = digKinds(k[1]);
        if (!kinds) continue;
        d = { kinds, all: true, words: `all ${k[1]} cards` };
      }
      if (!d) continue;
      const { words, ...spec } = d;
      found.push([m.index, { kind: 'dig', n, spec: { to: 'hand', rest, ...spec },
        label: `Look at the top ${n ?? 'X'} cards: ${words} ${spec.to === 'battlefield' ? `onto the battlefield${spec.tapped ? ' tapped' : ''}` : 'into your hand'}, the rest ${rest === 'graveyard' ? 'into your graveyard' : 'on the bottom'}…` }]);
    }
    // "~ deals 5 damage divided as you choose among any number of targets"
    for (m of text.matchAll(/(?<![\w'])(~|it) deals (\w+) damage divided as you choose among (.+?)(?:\.|$)/g)) {
      const n = num(m[2]);
      if (n === undefined) continue;
      const creatures = !/\btargets\b/.test(m[3]);
      found.push([m.index, { kind: 'divided', n, creatures, label: `${n ?? 'X'} damage divided among ${creatures ? 'creatures and planeswalkers' : 'any targets'}…` }]);
    }
    if ((m = /\bproliferate\b/i.exec(text))) found.push([m.index, { kind: 'proliferate', label: 'Proliferate…' }]);
    // "Double target creature's power and toughness until end of turn", "double the power of each creature
    // you control", "double the number of +1/+1 counters on it" ("it" or "that creature" is clicked)
    const dblWhere = (ph) => (/^(?:~|this creature|this permanent)$/i.test(ph.trim()) ? { on: 'self', what: '~' }
      : /^(?:it|that creature|them|those creatures)$|\b(?:those|this way|of them)\b/i.test(ph.trim()) ? { on: 'pick', filter: 'creature', what: 'a creature' } : permanentsOf(cuts(ph), { self: true }));
    for (m of text.matchAll(/\bdouble (?:the (power(?: and toughness)?) of (.+?)|((?:up to one )?(?:another )?target [^,.']+?|~|it|that creature)['’]s? (power(?: and toughness)?)|(its|their) (power(?: and toughness)?))(?=\.|,| until| and | X times|$)/gi)) {
      const where = dblWhere(m[2] || m[3] || 'it');
      if (!where) continue;
      const tough = /toughness/i.test(m[1] || m[4] || m[6]);
      found.push([m.index, { kind: 'double', what2: 'pt', toughness: tough, ...where, label: `Double the ${tough ? 'power and toughness' : 'power'} of ${where.what} until end of turn${ask(where)}` }]);
    }
    for (m of text.matchAll(/\bdouble the number of (\+1\/\+1|each kind of|[a-z]+) counters? on (.+?)(?= if |\.|,|$)/gi)) {
      const where = dblWhere(m[2]);
      if (!where) continue;
      const kind = /^each kind/i.test(m[1]) ? null : m[1].toLowerCase();
      found.push([m.index, { kind: 'double', what2: 'counters', ...(kind && { counter: kind }), ...where, label: `Double the ${kind ? `${kind} counters` : 'counters of each kind'} on ${where.what}${ask(where)}` }]);
    }
    // "Regenerate ~ / target creature / each creature you control": a shield until end of turn
    for (m of text.matchAll(/\bregenerate (.+?)(?=\.|$)/gi)) {
      if (isCondition(text, m.index)) continue;
      const list = /^target ((?:[A-Z][a-z]+, )+(?:or )?[A-Z][a-z]+)$/.exec(m[1].trim()); // "target Insect, Rat, Spider, or Squirrel"
      const where = /^(?:it|this creature|this permanent)$/i.test(m[1].trim()) ? { on: 'self', what: '~' }
        : list ? { on: 'pick', filter: 'creature', what: `${/^[AEIOU]/.test(list[1]) ? 'an' : 'a'} ${list[1]}` } : permanentsOf(cuts(m[1]), { self: true });
      if (where) found.push([m.index, { kind: 'regenerate', ...where, label: `Regenerate ${where.what}${ask(where)}` }]);
    }
    // "Venture into the dungeon": choose a dungeon or the next room; the room's ability triggers
    if ((m = /\bventure into the dungeon\b/i.exec(text))) found.push([m.index, { kind: 'venture', label: 'Venture into the dungeon…' }]);
    // "~ becomes a copy of target creature until end of turn" (Mirage Mirror), "target creature becomes a
    // copy of that creature" (Cytoshape), "enchanted creature becomes a copy of …", "… a creature card exiled
    // with ~" (Mimeoplasm): what changes (~, the permanent ~ is attached to, or one you click), what it
    // copies (a permanent you click, or a card in a graveyard or exile) and for how long; "each other
    // creature you control becomes a copy of that creature" (Sakashima's Will): every match
    const first = String(card.name || '').split(/[ ,]/)[0];
    const copyText = first.length > 2 ? text.replace(new RegExp(`\\b${first.replace(/[^\w'-]/g, '')}\\b(?= becomes a copy)`, 'g'), '~') : text;
    for (m of copyText.matchAll(/(?:^|\. |, |: |— |• | and )((?:until end of turn|until your next turn), )?(~|it|he|she|that (?:creature|permanent|land|artifact)|(?:up to one )?(?:another )?target [^,.:]+?|(?:enchanted|equipped) (?:creature|land|permanent)|each [^,.:]+?) becomes? a copy of (.+?)(?: (until end of turn|until your next turn|for as long as [^,.]+))?(?:, except ([^.]+))?(?=\.|$)/gi)) {
      const subj = m[2].toLowerCase();
      let on = /^(~|it|he|she)$/.test(subj) ? 'self' : /^(enchanted|equipped)/.test(subj) ? 'attached' : 'pick';
      const who = on !== 'pick' ? null : /^that /.test(subj) ? { on: 'pick', filter: subj.split(' ')[1], what: `${/^[aeiou]/.test(subj.split(' ')[1]) ? 'an' : 'a'} ${subj.split(' ')[1]}` } : permanentsOf([m[2]]);
      if (on === 'pick' && who?.on?.startsWith('all:')) on = who.on;
      else if (on === 'pick' && who?.on !== 'pick') continue;
      const of = m[3].replace(/^(?:up to one )?/i, '');
      const fromCard = /\bcards?\b/i.test(of) && !/\bspell\b/i.test(of);
      if (/\bspell\b|\bLightning Bolt\b/i.test(of)) continue;
      const field = !fromCard && (permanentsOf([of]) || null);
      const filter = fromCard ? null : field?.on === 'pick' ? field.filter : /\bartifact\b/i.test(of) ? 'artifact' : /\bland\b/i.test(of) ? 'land' : /\bcreature\b/i.test(of) ? 'creature' : 'permanent';
      const what = fromCard ? 'a card in a graveyard or exile' : field?.on === 'pick' ? field.what : `${/^[aeiou]/.test(filter) ? 'an' : 'a'} ${filter}`;
      const when = `${m[1] || ''}${m[4] || ''}`.toLowerCase();
      const until = /end of turn/.test(when) ? 'eot' : /your next turn/.test(when) ? 'yourTurn' : null;
      const ex = m[5] || '';
      const pt = /\bit's (\d+)\/(\d+)/i.exec(ex);
      const keywords = [...ex.matchAll(/\b(flying|hexproof|haste|vigilance|trample|deathtouch|lifelink|first strike|menace|reach)\b/gi)].map((k) => k[1].toLowerCase());
      const notLegendary = /isn't legendary/i.test(ex);
      found.push([m.index, { kind: 'becomeCopy', on, ...(who?.on === 'pick' && { subjectFilter: who.filter, subjectWhat: who.what }), from: fromCard ? 'card' : 'field', ...(filter && { filter }), what, until,
        ...(pt && { pt: [Number(pt[1]), Number(pt[2])] }), ...(keywords.length && { keywords }), ...(notLegendary && { notLegendary }),
        label: `${on === 'self' ? 'Become' : on.startsWith('all:') ? `Make ${subj.replace(/^each /, 'each ')}` : on === 'attached' ? `Make the ${subj.split(' ')[0] === 'enchanted' ? 'enchanted' : 'equipped'} ${subj.split(' ')[1]}` : `Make ${who.what}`} a copy of ${what}${until === 'eot' ? ' until end of turn' : until === 'yourTurn' ? ' until your next turn' : ''}…`.replace(/^Make (.+?) a copy/, (x, w) => `Make ${w} a copy`) }]);
    }
    // "You take the initiative": you have it, and you venture into Undercity
    if ((m = /\byou take the initiative\b/i.exec(text))) found.push([m.index, { kind: 'initiative', label: 'Take the initiative' }]);
    // Monstrosity N: put N +1/+1 counters on ~ and it becomes monstrous (once)
    if ((m = /\bMonstrosity (\d+|X)\b/.exec(text))) found.push([m.index, { kind: 'monstrosity', n: m[1] === 'X' ? null : Number(m[1]), label: `Monstrosity ${m[1]}${m[1] === 'X' ? '…' : ''}` }]);
    // Fights and bites: "Target creature you control fights target creature you don't control", "~ fights
    // up to one target creature", "you may have it fight target creature …", "Choose target creature you
    // control and target creature an opponent controls. … those creatures fight each other"
    {
      const two = /\b[Cc]hoose (target creature you control) and (target creature (?:you don't control|an opponent controls))\b/.exec(text);
      const fm = two && /\bthose creatures fight each other\b/.test(text) ? null : /\b(?:(?:you may )?have )?(target creature you control|~|it|this creature|enchanted creature|equipped creature) (fights?|deals damage equal to its power to) (?:up to one |another )?(target (?:creature|creature or planeswalker)\b[^.,]*?|any target)(?=\.|,|$)/i.exec(text);
      const first = two ? two[1] : fm?.[1];
      const second = two ? two[2] : fm?.[3];
      if (first && second && !(fm && isCondition(text, fm.index) && !/^(?:when|whenever|at the beginning)\b/i.test(text.slice(0, fm.index).split(/\. |\n/).pop()))) {
        // "it": ~ itself when the sentence is about ~ ("Whenever this creature is dealt damage, it fights …"),
        // else the creature the trigger is about ("you may have it fight …"), which you click
        const itSelf = /^it$/i.test(first) && !/^(?:you may )?have /i.test(fm[0]) && /\bthis creature\b|~/i.test(text.slice(0, fm.index).split(/\. |\n/).pop());
        const one = /^target/i.test(first) ? permanentsOf([first]) : /^(enchanted|equipped)/i.test(first) ? { on: 'attached', what: first.toLowerCase() } : /^(~|this creature)$/i.test(first) || itSelf ? { on: 'self', what: '~' } : { on: 'pick', filter: 'creature', what: 'a creature' };
        const other = /^any target$/i.test(second) ? { on: 'pick', filter: 'creature|planeswalker', what: 'a creature or planeswalker' } : permanentsOf([second]);
        const bite = !!fm && /deals damage/i.test(fm[2]);
        if (one && other) found.push([two ? two.index : fm.index, { kind: 'fight', bite, first: one.on, ...(one.filter && { firstFilter: one.filter }), firstWhat: one.what, filter: other.filter, what: other.what,
          label: `${one.on === 'self' ? '~' : cap(one.what)} ${bite ? 'deals damage equal to its power to' : 'fights'} ${other.what}…` }]);
      }
    }
    for (m of text.matchAll(/\bgoad (.+)$/gi)) {
      const where = permanentsOf(cuts(m[1]));
      if (where) found.push([m.index, { kind: 'goad', ...where, label: `Goad ${where.what}${ask(where)}` }]);
    }
    // Token copies: "create a token that's a copy of this creature", "… of target creature you control",
    // "… of equipped creature, except the token isn't legendary. That token gains haste.", "create a
    // tapped and attacking token that's a copy of another target attacking creature"; one you click
    // when the card names what to copy some other way ("that creature", "the sacrificed creature")
    for (m of text.matchAll(/\bcreate (a|an|one|two|three|four|five|that many|X) (tapped and attacking )?tokens? (?:that's|that are) (?:a copy|copies) of ([^.,;]+?)(?:,? (?:and )?that's tapped and attacking(?: that player[^.)]*)?)?(?=[.,;)]|$| except| at the beginning)/gi)) {
      if (isCondition(text, m.index) && !/^(?:when|whenever|at the beginning)\b/i.test(text.slice(0, m.index).split(/\. |\n/).pop())) continue;
      const of = m[3].trim();
      let where = null;
      if (/^(~|this (?:creature|artifact|Vehicle|Equipment|enchantment|land|permanent))$/i.test(of)) where = { on: 'self', what: '~' };
      else if (/^(equipped|enchanted) (creature|artifact|permanent)$/i.test(of)) where = { on: 'attached', what: of.toLowerCase() };
      else if (/\b(card|graveyard|exiled|from your hand)\b/i.test(of)) continue; // a card, not a permanent on the table
      else {
        const t = /\btarget\b/i.test(of) && permanentsOf([of.replace(/^another target attacking creature$/i, 'another target creature')]);
        where = t?.on === 'pick' ? t : { on: 'pick', filter: /creature/i.test(of) ? 'creature' : 'permanent', what: /creature/i.test(of) ? 'a creature' : 'a permanent' };
      }
      const n = /^that many|X$/i.test(m[1]) ? null : num(m[1]) || 1;
      const rest = text.slice(m.index + m[0].length).split(/\n/)[0];
      const attacking = !!m[2] || /that's tapped and attacking/i.test(m[0]);
      const notLegendary = /^,? except (?:it|the tokens?|they) (?:isn't|aren't) legendary/i.test(rest);
      const haste = /^[^.]*?\. (?:That token|It|They|Those tokens) gains? haste\b/i.test(rest) || /^[^.]*?\. (?:That token|It|They|Those tokens) gains? haste\b/i.test(rest.replace(/^,? except [^.]*/, ''));
      const extras = [notLegendary && 'not legendary', attacking && 'tapped and attacking', haste && 'with haste'].filter(Boolean);
      const what = where.on === 'self' ? '~' : where.on === 'attached' ? where.what : where.what;
      found.push([m.index, { kind: 'copy', ...where, n, attacking, notLegendary, haste,
        label: `Create ${n === 1 ? 'a token' : n == null ? 'X tokens' : `${NUMBER_WORD[n] || n} tokens`} that ${n === 1 ? "'s a copy" : 'are copies'} of ${what}${extras.length ? ` (${extras.join(', ')})` : ''}${where.on === 'pick' || n == null ? '…' : ''}`.replace("that 's", "that's") }]);
    }
    // Threaten and friends: "gain control of target creature until end of turn. Untap that creature. It
    // gains haste until end of turn."; "… for as long as you control ~"; for good
    for (m of text.matchAll(/\bgain control of ((?:up to one )?target [^.;]+?|all [a-z ]+? (?:that player|target opponent|target player|your opponents) controls?)(?: (until end of turn|for as long as (?:you control ~|~ remains on the battlefield)))?(?=[.;]|$|, (?:untap|it|they|and)\b| and )/gi)) {
      if (isCondition(text, m.index) && !/^(?:when|whenever)\b/i.test(text.slice(0, m.index).split(/\. |\n/).pop())) continue;
      // "all creatures target opponent controls": every one that player controls (the player is picked)
      const each = /^all (.+?) (that player|target opponent|target player|your opponents) controls?$/i.exec(m[1]);
      let where;
      if (each && !/your opponents/i.test(each[2])) {
        const w = permanentsOf([`all ${each[1]} your opponents control`]);
        if (!w?.on.startsWith('all:')) continue;
        where = { on: 'player', filter: w.on.slice(4).replace(/\.notYou$/, ''), what: `all ${each[1]} a player controls` };
      } else {
        // "with mana value 3 or less", "with power less than or equal to …": the player checks that
        const phrase = m[1].replace(/ with (?:mana value|power|toughness) .+$/i, '').replace(/ (?:that player|target opponent) controls$/i, ' an opponent controls');
        where = permanentsOf([phrase]);
      }
      if (!where || where.on === 'self') continue;
      const many = where.on !== 'pick';
      const before = text.slice(0, m.index).split(/\. |\n/).pop();
      const until = m[2] ? (/^until/i.test(m[2]) ? 'eot' : 'source') : /\buntil end of turn, $/i.test(before) ? 'eot' : null;
      const after = text.slice(m.index + m[0].length).split(/\n/)[0].replace(/^[.,]\s*/, '').split(/\. (?=[A-Z])/).slice(0, 2).join('. ');
      const untap = /^(?:and )?untap (?:that creature|that permanent|it|those creatures|them)\b/i.test(after);
      const haste = /\b(?:gains?|have|has) (?:[a-z0-9 ,]*?)\bhaste\b/i.test(after);
      const extras = [untap && (many ? 'untap them' : 'untap it'), haste && (many ? 'they gain haste' : 'it gains haste')].filter(Boolean);
      found.push([m.index, { kind: 'control', ...where, until, untap, haste,
        label: `Gain control of ${where.what}${until === 'eot' ? ' until end of turn' : until === 'source' ? ' while you control ~' : ''}${extras.length ? ` (${extras.join(', ')})` : ''}${where.on === 'pick' || where.on === 'player' ? '…' : ''}` }]);
    }
    // Thoughtseize-style: "target opponent reveals their hand. You choose a nonland card from it. That
    // player discards that card" (or exile it): pick the player, see the hand, choose what fits
    for (m of text.matchAll(/\b(?:(target opponent|target player|each opponent|that player|defending player) reveals (?:their|his or her) hand|look at (target opponent|target player|that player)'s hand)(?:\. You|,? and you) (may )?choose (a|an|one|two|three|up to one|up to two) ((?:[a-z-]+(?:,| or)? )*?)cards?(?: with mana value (\d+) or (less|greater))? from (?:it|among them)(?: with mana value (\d+) or (less|greater))?([^]*)/gi)) {
      const cards = handCards(m[5]);
      if (!cards) continue;
      const mv = m[6] || m[8], lg = m[7] || m[9];
      if (mv) cards[lg.toLowerCase() === 'less' ? 'mvLe' : 'mvGe'] = Number(mv);
      const rest = m[10].split(/\. (?=[A-Z])/).slice(0, 2).join('. ');
      const exile = /^(?: and exile|\.? ?(?:If you do, )?(?:that player |they )?exiles?)\b/i.test(rest.replace(/^\.\s*/, '. ').replace(/^\. /, ''));
      if (!exile && !/discards? (?:that card|those cards|it|them)/i.test(rest)) continue;
      const k = num(m[4].replace(/^up to /i, ''));
      const each = /^each/i.test(m[1] || '');
      const kinds = m[5].trim().replace(/\s+$/, '');
      const what = `${k === 1 ? (/^[aeiou]/i.test(kinds || 'card') ? 'an' : 'a') : k} ${kinds ? `${kinds} ` : ''}card${k > 1 ? 's' : ''}${mv ? ` with mana value ${mv} or ${lg.toLowerCase()}` : ''}`;
      found.push([m.index, { kind: 'handPick', who: each ? 'opponents' : 'pick', cards, min: m[3] || /^up to/i.test(m[4]) ? 0 : k, max: k, look: !!m[2], then: exile ? 'exile' : 'discard',
        label: `${m[2] ? 'Look at' : 'Reveal'} ${each ? "each opponent's hand" : "a player's hand"} and choose ${what} to ${exile ? 'exile' : 'discard'}…` }]);
    }
    // Dice: "roll a d20", "roll two d8 and choose one result", "roll a d20 and add the number of …"
    for (m of text.matchAll(/\b(?:you )?rolls? (a|two) d(\d+)( and add [^.]+)?/gi)) {
      if (isCondition(text, m.index)) continue;
      const dice = m[1].toLowerCase() === 'two' ? 2 : 1;
      found.push([m.index, { kind: 'roll', sides: Number(m[2]), dice, ...(m[3] && { add: m[3].replace(/^ and add /i, '') }), label: `Roll ${dice === 2 ? 'two' : 'a'} d${m[2]}${m[3] ? '…' : ''}` }]);
    }
    // Manlands, Keyrunes, earthbend: "~ becomes a 3/3 red Elemental creature with haste until end of
    // turn", "target land you control becomes an X/X Elemental creature …", "earthbend 2"
    for (m of text.matchAll(/(?<![\w'])(?:have )?(~|[Tt]arget [a-z ]+? you control|[Ee]ach [a-z ]+? you control) becomes? an? (\d+|X)\/(\d+|X) ((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | ))*)((?:[A-Z][A-Za-z-]+ )*)(artifact )?creatures?(?: with ((?:[a-z]+(?: strike)?(?:,? and |, )?)+))?([^.]*)/g)) {
      if (isCondition(text, m.index)) continue;
      const where = permanentsOf([m[1].replace(/^T/, 't').replace(/^E/, 'e').replace(/\bsnow /, '')], { self: true });
      if (!where) continue;
      const x = m[2] === 'X' || m[3] === 'X';
      const pt = [m[2] === 'X' ? 'X' : Number(m[2]), m[3] === 'X' ? 'X' : Number(m[3])];
      const colors = m[4].trim() ? m[4].split(/,? and |, | /).filter(Boolean).map((w) => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' })[w.toLowerCase()]).filter(Boolean) : null;
      const keywords = (m[7] || '').split(/,? and |, /).map((k) => k.trim().toLowerCase()).filter((k) => ANIM_WORDS.includes(k));
      const lasting = !/until end of turn/i.test(m[8] + text.slice(0, m.index).split(/\. |: |\n/).pop());
      const types = m[5].trim() ? m[5].trim().split(' ') : null;
      found.push([m.index, { kind: 'animate', ...where, pt, ...(x && { n: null }), ...(types && { types }), ...(colors && { colors }), ...(keywords.length && { keywords }), ...(m[6] && { artifact: true }), ...(lasting && { lasting: true }),
        label: `Make ${where.on === 'self' ? '~' : where.what} a ${pt.join('/')} ${types ? `${types.join(' ')} ` : ''}creature${lasting ? '' : ' until end of turn'}${ask(where)}` }]);
    }
    for (m of text.matchAll(/\bearthbend (\d+|X)\b/gi)) {
      if (isCondition(text, m.index)) continue;
      const n = m[1] === 'X' ? null : Number(m[1]);
      found.push([m.index, { kind: 'earthbend', n, filter: 'land.you', label: `Earthbend ${m[1]}: a land you control becomes a creature with haste and ${m[1]} +1/+1 counters…` }]);
    }
    // "search your library for a basic land card, put it onto the battlefield tapped, then shuffle",
    // "… for an Elf card, reveal it, then shuffle and put that card on top"
    for (m of text.matchAll(/\bsearch your library for (up to (?:one|two|three|four|five) |an? )?((?:[A-Za-z-]+(?:,? or |, | ))*?)cards?(?: with [^,]+?)?(?: and reveal (?:it|them))?(?:, | and )(?:reveal (?:it|them|that card|those cards), )?(?:(then shuffle and put (?:that card|it|them|those cards) on top)|put (?:it|them|that card|those cards) (into your hand|onto the battlefield( tapped)?))/gi)) {
      if (isCondition(text, m.index)) continue;
      const spec = searchSpec(m[2]);
      if (!spec) continue;
      const n = /^up to /i.test(m[1] || '') ? num(m[1].replace(/^up to /i, '').trim()) : 1;
      const to = m[3] ? 'top' : /hand/i.test(m[4]) ? 'hand' : 'battlefield';
      const where = `put ${n > 1 ? 'them' : 'it'} ${to === 'top' ? 'on top of your library' : to === 'hand' ? 'into your hand' : `onto the battlefield${m[5] ? ' tapped' : ''}`}`;
      found.push([m.index, { kind: 'search', spec: { ...spec, ...(n > 1 && { n }), to, ...(m[5] && { tapped: true }) }, label: `Search your library for ${n > 1 ? `up to ${n} ` : `${/^[aeiou]/i.test(m[2].trim() || 'card') ? 'an' : 'a'} `}${m[2].trim() ? `${m[2].trim()} ` : ''}card${n > 1 ? 's' : ''}, ${where}…` }]);
    }
    // "Counter target spell.", "Counter target creature or planeswalker spell unless its controller pays
    // {3}. If that spell is countered this way, exile it instead …" (Reject): you click the spell
    for (m of text.matchAll(/\bcounter target ((?:[a-z-]+(?:,? or | ))*?)?spell( or ability)?(?: [^.]*?)?(?=\.|$)/gi)) {
      if (isCondition(text, m.index)) continue;
      const kinds = m[1] ? graveyardCards(m[1].trim()) : { any: [], all: [], non: [] };
      const exile = /countered this way, exile it instead/i.test(text);
      const unless = /\bunless its controller pays (\{\d+\})/i.exec(m[0])?.[1];
      const an = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
      found.push([m.index, { kind: 'counterSpell', kinds: kinds || { any: [], all: [], non: [] }, ...(m[2] && { abilities: true }), ...(unless && { unless }), ...(exile && { exile: true }),
        label: `Counter ${m[1] ? `${an(m[1])} ${m[1].trim()} spell` : 'a spell'}${m[2] ? ' or ability' : ''}${unless ? ` unless its controller pays ${unless}` : ''}${exile ? ' (exile it)' : ''}…` }]);
    }
    // "You may put a land card from your hand onto the battlefield (tapped)." (Eureka Moment, Arboreal Grazer)
    for (m of text.matchAll(/\b(?:you may )?put (a|up to two) land cards? from your hand onto the battlefield( tapped)?/gi)) {
      if (isCondition(text, m.index) && !/^(?:when|whenever|at the beginning)\b/i.test(text.slice(0, m.index).split(/\. |\n/).pop())) continue;
      const n = /two/i.test(m[1]) ? 2 : 1;
      found.push([m.index, { kind: 'landFromHand', max: n, ...(m[2] && { tapped: true }), label: `Put ${n > 1 ? 'up to two land cards' : 'a land card'} from your hand onto the battlefield${m[2] ? ' tapped' : ''}…` }]);
    }
    if (/\bthe Ring tempts you\b/i.test(text)) found.push([text.search(/\bthe Ring tempts you\b/i), { kind: 'ring', label: 'The Ring tempts you' }]);
    if (/\byou become the monarch\b/i.test(text)) found.push([text.search(/\byou become the monarch\b/i), { kind: 'monarch', label: 'Become the monarch' }]);
    for (const [, a] of found.sort((x, y) => x[0] - y[0])) add(a);
  }
  return out;
}
