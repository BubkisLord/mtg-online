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
import { stripReminder, parseCreate, recipient } from './drafter.js';
import { TOKENS } from './tokens.js';

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twice: 2 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : WORDS[String(w).toLowerCase()] ?? null);
const COUNT = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+|X|that many|a number of)';
const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const NUMBER_WORD = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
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
    if (/\byou become the monarch\b/i.test(text)) found.push([text.search(/\byou become the monarch\b/i), { kind: 'monarch', label: 'Become the monarch' }]);
    for (const [, a] of found.sort((x, y) => x[0] - y[0])) add(a);
  }
  return out;
}
