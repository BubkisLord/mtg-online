// What the table's sidebar says: an attack worked out before the damage is dealt, what the spell on top of the stack
// will do, and the log in the reader's own words ("You drew a card"). No DOM, so the tests import it.
import { cardOf, cardName, effectivePT, isCreatureObj, keywordsOf } from './util.js';

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const inWords = (n) => WORDS[n] ?? String(n);
export const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const listOf = (names, last = 'and') => (names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} ${last} ${names.at(-1)}`);

const nameOf = (st, o) => (o?.faceDown ? 'The face-down creature' : o?.token?.name || cardName(cardOf(st, o), o?.face || 0));
const kw = (st, o) => keywordsOf(cardOf(st, o), o);
const power = (st, o) => { const p = effectivePT(cardOf(st, o) || {}, o)?.p; return typeof p === 'number' ? Math.max(0, p) : 0; };
const toughLeft = (st, o) => { const t = effectivePT(cardOf(st, o) || {}, o)?.t; return typeof t === 'number' ? t - (o.damage || 0) : 0; };
const strikes = (k) => (k.has('double strike') ? 2 : 1);
const hitsFirst = (k) => k.has('first strike') || k.has('double strike');
const hitsLater = (k) => !k.has('first strike') || k.has('double strike');

// An attacker and the creatures blocking it: who is left standing. Damage goes to the blockers in order, as the engine deals it.
export function fight(st, a, blockers) {
  const ak = kw(st, a), left = new Map(blockers.map((b) => [b.uid, toughLeft(st, b)]));
  let aLeft = toughLeft(st, a), through = 0;
  const tough = (o, n, deadly) => (deadly && n > 0 ? 0 : null);
  const swing = (first) => {
    const standing = blockers.filter((b) => left.get(b.uid) > 0);
    const hits = aLeft > 0 && (first ? hitsFirst(ak) : hitsLater(ak)) ? power(st, a) : 0;
    const back = standing.filter((b) => (first ? hitsFirst(kw(st, b)) : hitsLater(kw(st, b))));
    let pool = hits;
    const dealt = new Map();
    standing.forEach((b, i) => {
      const need = ak.has('deathtouch') ? Math.min(1, left.get(b.uid)) : left.get(b.uid);
      const n = i === standing.length - 1 && !ak.has('trample') ? pool : Math.min(pool, need);
      dealt.set(b.uid, n); pool -= n;
    });
    if (ak.has('trample')) through += pool;
    for (const b of back) {
      const n = power(st, b);
      const dead = tough(a, n, kw(st, b).has('deathtouch'));
      aLeft = dead ?? aLeft - n;
    }
    for (const [uid, n] of dealt) left.set(uid, tough(null, n, ak.has('deathtouch')) ?? left.get(uid) - n);
  };
  if (hitsFirst(ak) || blockers.some((b) => hitsFirst(kw(st, b)))) swing(true);
  swing(false);
  const safe = (o) => kw(st, o).has('indestructible');
  return { attackerDies: aLeft <= 0 && !safe(a), dead: blockers.filter((b) => left.get(b.uid) <= 0 && !safe(b)).map((b) => b.uid), through };
}

// The combat going on as it would end now, one entry per player under attack:
// { pid, life, after, damage, poison, attackers: [obj], blocked: [{ a, by: [obj], ... }], commander: [{ name, n, total }] }
export function combatAhead(st) {
  if (st?.phase !== 'playing' || !st.combat) return [];
  const bf = (st.zones?.battlefield || []).map((u) => st.objects[u]).filter(Boolean);
  const byA = new Map();
  for (const o of bf) if (o.blocking) for (const a of [o.blocking, ...(o.blockingToo || [])]) byA.set(a, [...(byA.get(a) || []), o]);
  const out = new Map();
  for (const a of bf) {
    if (!a.attacking) continue;
    const p = st.players.find((x) => x.id === a.attacking);
    if (!p) continue;
    const e = out.get(p.id) || { pid: p.id, life: p.life, damage: 0, poison: 0, attackers: [], blocked: [], commander: [] };
    out.set(p.id, e);
    e.attackers.push(a);
    const by = (byA.get(a.uid) || []).sort((x, y) => (x.blockOrder || 0) - (y.blockOrder || 0));
    const k = kw(st, a);
    let n;
    if (by.length) { const f = fight(st, a, by); e.blocked.push({ a, by, ...f }); n = f.through; } else n = power(st, a) * strikes(k);
    if (a.attackPerm) continue; // at a planeswalker or battle: the player isn't hurt
    if (k.has('infect')) e.poison += n; else e.damage += n;
    if (a.isCommander && a.commanderId && n) e.commander.push({ name: nameOf(st, a), n, total: (p.commanderDamage?.[a.commanderId] || 0) + n });
  }
  for (const e of out.values()) e.after = e.life - e.damage;
  return [...out.values()];
}

// The sidebar's words for an attack. mine: I am the one attacking. -> { title, life, after, text, hint, all }
export function combatWords(st, me) {
  const c = st?.combat, step = st?.turn?.step;
  if (st?.phase !== 'playing' || !c || !['attackers', 'blockers', 'damage'].includes(step) || c.damage) return null;
  const ahead = combatAhead(st);
  const mine = st.turn.active === me;
  const pName = (pid) => st.players.find((p) => p.id === pid)?.name || 'them';
  if (mine && step === 'attackers' && !c.declared && !ahead.length) return { title: 'Choose your attackers', text: 'Click a creature to send it in. Click it again to take it back.', pick: true };
  const e = mine ? ahead[0] : ahead.find((x) => x.pid === me);
  if (!e) return null;
  const out = { pid: e.pid, title: mine ? `Your attack on ${pName(e.pid)}` : `${pName(st.turn.active)} attacks you`, life: e.life, after: e.after, pick: false, text: '', hint: '', more: [] };
  if (mine) out.more = ahead.slice(1).map((x) => ({ pid: x.pid, name: pName(x.pid), life: x.life, after: x.after }));
  const said = [];
  if (mine && !c.blocked && !e.blocked.length) {
    if (step === 'attackers') said.push('If nobody blocks.');
    const fly = e.attackers.filter((o) => kw(st, o).has('flying'));
    const theirs = (st.zones?.battlefield || []).map((u) => st.objects[u]).filter((o) => o?.controller === e.pid && !o.tapped && isCreatureObj(cardOf(st, o), o));
    if (!theirs.length) said.push(`${pName(e.pid)} has nobody to block.`);
    else if (fly.length && !theirs.some((o) => kw(st, o).has('flying') || kw(st, o).has('reach'))) said.push(`${listOf([...new Set(fly.map((o) => nameOf(st, o)))])} ${fly.length === 1 ? 'flies' : 'fly'}, and ${pName(e.pid)} has no flyers.`);
  }
  for (const b of e.blocked) {
    const names = listOf(b.by.map((o) => nameOf(st, o))), many = b.by.length > 1;
    const lost = b.by.filter((o) => b.dead.includes(o.uid));
    const end = many ? (lost.length ? `, and ${lost.length === b.by.length ? (b.by.length === 2 ? 'both' : 'all') : listOf(lost.map((o) => nameOf(st, o)))} ${lost.length === 1 ? 'dies' : 'die'}` : b.attackerDies ? ' and win' : ' and survive')
      : lost.length ? (b.attackerDies ? ', and both die' : ' and dies') : b.attackerDies ? ' and kills it' : ' and survives';
    said.push(`${names} block${many ? '' : 's'} ${nameOf(st, b.a)}${end}.`);
  }
  if (e.blocked.length || (!mine && step === 'blockers')) {
    const free = e.attackers.filter((a) => !e.blocked.some((b) => b.a === a) && !a.attackPerm);
    if (free.length && e.blocked.length) said.push(`${listOf([...new Set(free.map((o) => nameOf(st, o)))])} ${free.length === 1 ? 'gets' : 'get'} through.`);
  }
  for (const x of e.commander) said.push(`${x.name} brings ${mine ? 'your' : 'their'} commander damage on ${mine ? pName(e.pid) : 'you'} to ${x.total} of 21.`);
  if (e.poison) said.push(`${capital(inWords(e.poison))} poison as well.`);
  out.text = said.join(' ');
  if (mine && step === 'attackers' && !c.declared) {
    const up = e.attackers.find((o) => kw(st, o).has('vigilance'));
    out.hint = `Click a creature to add it or take it back.${up ? ` ${nameOf(st, up)} stays untapped when attacking.` : ''}`;
  } else if (!mine && step === 'blockers' && c.defenders?.includes(me) && !c.blocksDone?.includes(me)) out.hint = 'Click your creature, then the attacker it should block.';
  return out;
}

// What the players' life would be once the attack shown lands, for the plates: Map pid -> damage.
export function damageAhead(st) {
  const out = new Map();
  if (!st?.combat || st.combat.damage || !['attackers', 'blockers', 'damage'].includes(st.turn?.step)) return out;
  for (const e of combatAhead(st)) if (e.damage > 0) out.set(e.pid, e.damage);
  return out;
}

const textOf = (st, o) => {
  if (o.ability) return o.ability.text || '';
  const c = cardOf(st, o);
  return (c?.faces?.[o.face || 0]?.text ?? c?.text) || '';
};
const typeLine = (st, o) => { const c = cardOf(st, o); return (c?.faces?.[o.face || 0]?.type ?? c?.type) || ''; };

// Damage a spell or ability will do to the players it is aimed at: { pid, n } (null: none that can be read from it).
export function spellDamage(st, o) {
  if (!o) return null;
  const m = /\bdeals? (\d+|X) damage to (any target|target player|target opponent|target player or planeswalker|target creature or player|you|each opponent)/i.exec(textOf(st, o));
  if (!m) return null;
  const n = m[1].toUpperCase() === 'X' ? o.x : Number(m[1]);
  const pid = (o.targets || []).find((t) => st.players.some((p) => p.id === t)) || (/^you$/i.test(m[2]) ? o.controller : null);
  return pid && n > 0 ? { pid, n } : null;
}

// One short line for what an object on the stack does: "3 damage to you", "Counters Serra Angel", "A 4/4 creature".
export function stackWords(st, o, me) {
  if (!o) return '';
  const who = (t) => { const p = st.players.find((x) => x.id === t); return p ? (p.id === me ? 'you' : p.name) : st.objects[t] ? nameOf(st, st.objects[t]) : null; };
  const aim = (o.targets || []).map(who).filter(Boolean);
  if (o.faceDown) return 'A face-down creature';
  const text = textOf(st, o).replace(/\([^)]*\)/g, ''), type = typeLine(st, o);
  const permanent = !o.ability && /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(type);
  const at = listOf(aim);
  const dmg = /\bdeals? (\d+|X) damage\b/i.exec(text);
  if (!permanent && dmg && aim.length) return `${dmg[1].toUpperCase() === 'X' ? o.x ?? 'X' : dmg[1]} damage to ${at}`;
  if (!permanent && aim.length) {
    for (const [re, say] of [[/\bcounter target\b/i, 'Counters'], [/\bdestroy (up to \w+ )?target\b/i, 'Destroys'], [/\bexile (up to \w+ )?target\b/i, 'Exiles'], [/\bsacrifices?\b.*target/i, 'Aimed at'], [/\btap target\b/i, 'Taps'], [/\buntap target\b/i, 'Untaps']]) if (re.test(text)) return `${say} ${at}`;
    if (/\breturn (up to \w+ )?target\b.*\bhand\b/i.test(text)) return `Returns ${at} to hand`;
    return `Aimed at ${at}`;
  }
  if (permanent) {
    const pt = effectivePT(cardOf(st, o) || {}, o);
    if (/\bCreature\b/.test(type)) return pt ? `A ${pt.p}/${pt.t} creature` : 'A creature';
    if (aim.length) return `Goes on ${at}`;
    const kind = /\b(Planeswalker|Artifact|Enchantment|Battle)\b/.exec(type)?.[1]?.toLowerCase() || 'permanent';
    return `${/^[aeiou]/.test(kind) ? 'An' : 'A'} ${kind}`;
  }
  const draw = /\bdraws? (a|one|two|three|four|five|six|seven|\d+) cards?\b/i.exec(text);
  if (draw) return `Draws ${/^(a|one)$/i.test(draw[1]) ? 'a card' : `${draw[1].toLowerCase()} cards`}`;
  const first = text.split('\n')[0].trim();
  return first.length && first.length <= 60 ? first.replace(/\.$/, '') : o.controller === me ? 'Yours' : `Cast by ${st.players.find((p) => p.id === o.controller)?.name || 'them'}`;
}

// The log as the reader sees it: their own name becomes "You", with the verbs to match. -> { who, mine, rest } ("You", "drew a card.")
const BE = { is: 'are', was: 'were', has: 'have', does: 'do', "isn't": "aren't", "isn’t": 'aren’t', "doesn't": "don't", "doesn’t": 'don’t', loses: 'lose', gains: 'gain', takes: 'take', skips: 'skip', wins: 'win', draws: 'draw', gets: 'get', goes: 'go', chooses: 'choose', keeps: 'keep', becomes: 'become' };
const plain = (w) => BE[w] || w.replace(/([^aeious])ies$/, '$1y').replace(/(ch|sh|ss|x|o)es$/, '$1').replace(/([^s'’])s$/, '$1');
export function logWords(st, e, me) {
  const text = (st.players || []).reduce((t, { name }) => t.replaceAll(`${name}: ${name} `, `${name}: `), String(e.text || e.type || '')).replace(/(^|\s)-(?=\d)/g, '$1−'); // "Ann: Ann -1 life" is about her own
  const p = [...(st.players || [])].sort((a, b) => b.name.length - a.name.length).find((x) => text.startsWith(x.name) && /^(\s|['’]s\b)/.test(text.slice(x.name.length)));
  const my = st.players?.find((x) => x.id === me)?.name;
  const mineAt = (s) => (my ? s.replace(new RegExp(`(^|[\\s(“])${my.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(['’]s)?(?=[\\s.,:;)]|$)`, 'g'), (m, a, poss) => `${a}${poss ? 'your' : 'you'}`).replace(/\byou (?:plays|pays|[\w’']+)(?=[\s.,;)])/g, (m) => (/ (plays|pays)$/.test(m) ? m.slice(0, -1) : BE[m.slice(4)] ? `you ${BE[m.slice(4)]}` : m)) : s);
  if (!p) return { who: '', pid: null, mine: false, rest: capital(mineAt(text)) };
  const mine = p.id === me;
  let rest = text.slice(p.name.length);
  const poss = /^['’]s\b/.exec(rest);
  if (poss) { rest = rest.slice(poss[0].length); return { who: mine ? 'Your' : `${p.name}’s`, pid: p.id, mine, rest: mineAt(rest.trim()) }; }
  rest = rest.trim();
  if (mine) rest = rest.replace(/^([\w’']+)/, plain).replace(/\btheir\b/g, 'your').replace(/\bthemselves\b/g, 'yourself');
  return { who: mine ? 'You' : p.name, pid: p.id, mine, rest: mineAt(rest) };
}

// "Three lands, four spells": an opening hand in a line.
export function handWords(cards) {
  const lands = cards.filter((c) => /\bLand\b/.test(c?.faces?.[0]?.type || c?.type || '')).length, spells = cards.length - lands;
  const n = (k, one) => `${inWords(k)} ${one}${k === 1 ? '' : 's'}`;
  return capital([n(lands, 'land'), n(spells, 'spell')].join(', '));
}
