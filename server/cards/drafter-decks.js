// More sentences the drafter reads (22 Dec 2026), found while finishing the ready-made decks: asked last, after
// drafter.js, drafter-abilities.js and drafter-triggers.js, so no card that drafts without these changes.
// Engine side: game/effects-decks2.js.
import { sentence, partOf, filterOf, massFilter, countPhrase, conditionOf, targetPhrase, triggerOn, activatedLine, staticLine, SINGULAR } from './drafter.js';
import { TYPE_WORDS } from './subtypes.js';
import { sentenceMore, bodyMore } from './drafter-more.js';
import { bendTriggerOn, bendLine } from './drafter-bend.js';

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMW[String(w).toLowerCase()]);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const CARD_TYPES = new Set(['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'instant', 'sorcery', 'battle', 'legendary', 'basic', 'snow']);

// "Goblin", "legendary creature", "Aura or Equipment", "instant, sorcery, or Dragon", "red creature", "" -> what a
// search looks for ({ type, anyOf?, colorsAny?, permanent? }), or null when a word isn't a card's type
export function searchKind(words) {
  let rest = words.trim();
  if (!rest) return { type: '' };
  const out = {};
  const colors = /^((?:white|blue|black|red|green)(?: or (?:white|blue|black|red|green))?) /.exec(`${rest} `);
  if (colors) { out.colorsAny = colors[1].split(' or ').map((c) => COLOR[c]); rest = rest.slice(colors[1].length).trim(); }
  if (rest === 'permanent') return { ...out, type: '', permanent: true };
  const known = (w) => CARD_TYPES.has(w) || TYPE_WORDS.has(w);
  const list = rest.split(/,? or |, /).filter(Boolean);
  if (list.length > 1) {
    // "Elf or Goblin creature": the last word goes with both
    const tail = / (creature|artifact|enchantment|land|permanent)$/.exec(list.at(-1));
    const kinds = tail ? [...list.slice(0, -1), list.at(-1).slice(0, tail.index)] : list;
    if (!kinds.every((k) => !k.includes(' ') && known(k))) return null;
    if (tail && kinds.some((k) => CARD_TYPES.has(k))) return null;
    return { ...out, type: tail ? cap(tail[1]) : '', anyOf: kinds.map(cap) };
  }
  const ws = rest.split(' ').filter(Boolean);
  return ws.every(known) ? { ...out, type: ws.map(cap).join(' ') } : null;
}

export function deckSentence(s, ctx = {}) {
  let m, r;
  // "search your library for a Goblin card, reveal that card, put it into your hand, then shuffle", "for up to two Elf cards", "for
  // a creature card with power or toughness 6 or greater"
  if ((m = new RegExp(`^search your library for (an?|up to ${NUM}) (?:([A-Za-z ,]+?) )?cards?(?: with (?:(power or toughness|power|toughness|mana value) (\\d+) or (greater|less)|mana value (\\d+)))?(?:,| and) (?:reveal (?:it|that card|them|those cards), )?put (?:it|that card|them|those cards) (onto the battlefield( tapped)?|into your hand), then shuffle$`, 'i').exec(s))) {
    const k = searchKind(m[3] || '');
    if (k) {
      const n = m[2] ? num(m[2]) : 1;
      const stat = m[4] ? { power: 'power', toughness: 'tough', 'power or toughness': 'pt', 'mana value': 'mv' }[m[4].toLowerCase()] + (m[6] === 'less' ? 'Le' : 'Ge') : m[7] ? 'mvEq' : null;
      return { effects: [{ search: { ...k, ...(n > 1 && { n }), ...(stat && { [stat]: Number(m[5] || m[7]) }), to: /^onto/i.test(m[8]) ? 'battlefield' : 'hand', ...(m[9] && { tapped: true }) } }] };
    }
  }
  // "target opponent discards a card at random", "each opponent discards two cards at random"
  if ((m = new RegExp(`^(?:(target (?:player|opponent)|each opponent|each player) discards|discard) ${NUM} cards? at random$`, 'i').exec(s))) {
    const w = m[1]?.toLowerCase();
    const e = { discardRandom: num(m[2]), to: !w ? 'you' : w === 'each opponent' ? 'eachOpponent' : w === 'each player' ? 'eachPlayer' : 'target' };
    return w?.startsWith('target') ? { target: { filter: w.slice(7) }, effects: [e] } : { effects: [e] };
  }
  // "return an instant or sorcery card at random from your graveyard to your hand"
  if ((m = new RegExp(`^return ${NUM} (?:([A-Za-z ,]+?) )?cards? at random from your graveyard to your hand$`, 'i').exec(s))) {
    const k = searchKind(m[2] || '');
    if (k) return { effects: [{ returnRandom: { ...k, n: num(m[1]) } }] };
  }
  // "return another target Elf card from your graveyard to your hand": the same, not the card itself
  if (/^return another target .+ from your graveyard /i.test(s) && (r = sentence(s.replace(/ another target /i, ' target '), ctx)) && r.target?.filter.startsWith('card')) return { ...r, target: { ...r.target, filter: `${r.target.filter}.other` } };
  // "target opponent loses life equal to the number of Elves you control": "loses X life, where X is …"
  if ((m = /^(target (?:opponent|player)|each opponent|each player|you|~) (loses|lose|gains|gain) life equal to (the number of .+|the greatest .+)$/i.exec(s))) return sentence(`${m[1]} ${m[2]} X life, where X is ${m[3]}`, ctx);
  if ((m = /^(.+?) deals damage (to .+?) equal to (the number of .+)$/i.exec(s)) || (m = /^(.+?) deals damage equal to (the number of .+?) (to (?:any target|target .+|each .+|that .+))$/i.exec(s))) {
    const [amount, to] = /^to /i.test(m[2]) ? [m[3], m[2]] : [m[2], m[3]];
    return sentence(`${m[1]} deals X damage ${to}, where X is ${amount}`, ctx);
  }
  // "put it on the bottom of its owner's library" when it has died
  if ((m = /^put (?:it|~|this card) on the (bottom|top) of its owner's library$/i.exec(s)) && ctx.on?.length && ctx.on.every((o) => o === 'dies')) return { effects: [{ tuck: m[1].toLowerCase(), to: 'diedCard' }] };
  // "put that many +1/+1 counters on it" (after damage, life gained…)
  if ((m = /^put that many (\+1\/\+1|[a-z]+) counters on (~|it|this creature|that creature)$/i.exec(s)) && ctx.on?.length) return { effects: [{ addCounter: { forEach: 'eventN', times: 1 }, ...(m[1] !== '+1/+1' && { kind: m[1] }), to: /^(?:~|this)/i.test(m[2]) ? 'self' : ctx.it || 'self' }] };
  // "artifacts and creatures target opponent controls don't untap during that player's next untap step"
  if ((m = /^(.+?) target (opponent|player) controls don't untap during (?:that player's|their|their controller's) next untap step$/i.exec(s))) {
    const f = massFilter(m[1].toLowerCase());
    if (f) return { target: { filter: m[2].toLowerCase() }, effects: [{ skipNextUntap: true, to: `theirs:${f}` }] };
  }
  // "tap all creatures your opponents control, then put a stun counter on each of those creatures"
  if ((m = /^tap (?:all|each) (.+?)(?:,| and)? then put a stun counter on each of (?:those (?:creatures|permanents)|them)$/i.exec(s)) || (m = /^tap (?:all|each) (.+?) and put a stun counter on each of (?:those (?:creatures|permanents)|them)$/i.exec(s))) {
    const f = massFilter(m[1].replace(/,$/, ''));
    if (f) return { effects: [{ tap: true, to: `all:${f}` }, { addCounter: { n: 1, kind: 'stun' }, to: `all:${f}` }] };
  }
  // "remove up to three counters from target creature", "remove a +1/+1 counter from target creature"
  if ((m = new RegExp(`^remove (?:up to )?(?:${NUM}|all) (?:(\\+1/\\+1|-1/-1|[a-z]+) )?counters? from (target .+)$`, 'i').exec(s))) {
    const t = targetPhrase(m[3]);
    if (t) return { target: t, effects: [{ removeCountersFrom: { n: m[1] ? num(m[1]) : 99, ...(m[2] && { kind: m[2] }), ...(/^remove up to/i.test(s) && { upTo: true }) } }] };
  }
  // "target creature gets -3/-0 until your next turn"
  if ((m = /^(?:until your next turn, )?(target .+?) gets ([+-]\d+)\/([+-]\d+)( until your next turn)?$/i.exec(s)) && (m[4] || /^until your next turn/i.test(s))) {
    const t = targetPhrase(m[1]);
    if (t) return { target: t, effects: [{ untilYourTurn: { pump: [Number(m[2]), Number(m[3])] } }] };
  }
  // "create Guenhwyvar, a legendary 4/1 green Cat creature token with trample"
  if ((m = /^create ([A-Z][^,"]+), (an?) (legendary )(.+? token)( with .+)?$/i.exec(s))) {
    const x = sentence(`Create ${m[2]} ${m[4]}${m[5] || ''}`, ctx), t = x?.effects.length === 1 && x.effects[0].createToken;
    if (t?.types) return { effects: [{ createToken: { ...t, name: m[1], types: t.types.replace(/^Token /, 'Token Legendary ') } }] };
  }
  if (/^learn$/i.test(s)) return { effects: [{ learn: true }] };
  // "that card gains flashback until end of turn. The flashback cost is equal to its mana cost." (Snapcaster Mage)
  if ((m = /^(target .+? card in your graveyard) gains flashback until end of turn$/i.exec(s))) { const t = targetPhrase(m[1].replace(/ in your graveyard$/, ' from your graveyard')); if (t) return { target: t, effects: [{ gainFlashback: true }] }; }
  if (/^the flashback cost is equal to (?:its|that card's) mana cost$/i.test(s)) return { effects: [] };
  // "target player shuffles up to three target cards from their graveyard into their library" (Quandrix Command)
  if ((m = new RegExp(`^target player shuffles (up to ${NUM}|any number of) target cards from their graveyard into their library$`, 'i').exec(s))) return { target: { filter: 'card', upTo: m[2] ? num(m[2]) : 99 }, effects: [{ yardToLibrary: true }] };
  // "return ~ to its owner's hand and venture into the dungeon" (Acererak)
  if (/^return ~ to its owner's hand and venture into the dungeon$/i.test(s)) return { effects: [{ toHand: true, to: 'self' }, { venture: true }] };
  // "return all nonland permanents to their owners' hands except for Giants" and the like
  if ((m = /^return all (.+?) to their owners' hands except for (.+)$/i.exec(s))) {
    const f = massFilter(m[1]), but = m[2].split(/,? and |, /).filter(Boolean).map((w) => (/^[a-z]/.test(w) ? w.replace(/s$/, '') : `non${SINGULAR(w)}`));
    if (f && but.every((w) => w.startsWith('non') || CARD_TYPES.has(w))) return { effects: [{ bounceAll: [f, ...but.map((w) => (w.startsWith('non') ? w : `non${w}`))].join('.') }] };
  }
  return sentenceMore(s, ctx); // drafter-more.js
}

// A whole body whose last sentence takes another's place when something holds (Fiery Impulse, Galvanize): "~ deals 2 damage to
// target creature. If <condition>, it deals 3 damage instead.", "Draw two cards. If <condition>, draw three cards instead."
// The condition is read once, first ({ markIf }), so neither half can change which one happens.
export function deckPart(body, ctx) {
  const to = '(?: to (?:that|the) (?:permanent|creature|player|permanent or player|creature or planeswalker))?';
  let m = new RegExp(`^(.+?)\\. (?:[A-Z][a-z]+(?: [a-z]+)? — )?If (.+?), (?:~|it|this spell) deals ${NUM} damage${to} instead(?: of \\d+)?$`, 'i').exec(body)
    || new RegExp(`^(.+?)\\. (?:~|It|This spell) deals ${NUM} damage${to} instead if (.+)$`, 'i').exec(body);
  const either = (cond, base, then, was) => ({ ...base, do: [{ markIf: cond }, ...base.do.flatMap((e) => (was.includes(e) ? [...(e === was[0] ? then : []), { ...e, ifNotMarked: 'instead' }] : [e]))] });
  if (m) {
    const [n, words] = /damage(?: to [a-z ]+)? instead if/i.test(body) ? [num(m[2]), m[3]] : [num(m[3]), m[2]];
    const cond = conditionOf(words), base = cond && partOf(m[1], ctx);
    const was = base?.do.filter((e) => typeof e.damage === 'number' && !e.onlyIf && !e.ifMarked);
    if (!base || was?.length !== 1 || n == null || n <= was[0].damage) return null;
    return either(cond, base, [{ ...was[0], damage: n, ifMarked: 'instead' }], was);
  }
  if ((m = /^([^."]+)\. (?:[A-Z][a-z]+(?: [a-z]+)? — )?If ([^,."]+), (?:instead ([^."]+)|([^."]+?),? instead)$/i.exec(body))) {
    const cond = conditionOf(m[2]), base = cond && partOf(m[1], ctx), other = m[3] || m[4];
    if (base?.target && /^(?:it's|it is|it has|that |the )/i.test(m[2])) return null; // about the target (Will of the All-Hunter), which conditions don't read
    if (!base || base.may || base.if || base.do.some((e) => e.mark || e.ifMarked || e.ifNotMarked)) return null;
    const then = partOf(cap(other), base.target ? { ...ctx, it: 'target' } : ctx);
    if (!then || then.may || then.if || then.target2 || then.do.some((e) => e.mark || e.ifMarked || e.ifNotMarked)) return null;
    if (then.target && (then.target !== base.target || then.count !== base.count || then.upTo !== base.upTo)) return null; // one set of targets, chosen as it's cast
    return either(cond, base, then.do.map((e) => ({ ...e, ifMarked: 'instead' })), base.do);
  }
  return null;
}

// Two sentences with a target each: "~ deals 3 damage to any target. Target player gains 3 life." (Lorehold Command), "Destroy
// target creature. Target player loses 2 life." -> { target, target2 }. Only effects that read `to`.
const AIMED = new Set(['damage', 'gainLife', 'loseLife', 'draw', 'discard', 'mill', 'pump', 'grantKeyword', 'destroy', 'exile', 'tap', 'addCounter', 'toHand', 'discardRandom']);
function twoTargets(body, ctx) {
  const at = body.search(/\. (?=[A-Z~])/);
  if (at < 0 || !/\btarget /i.test(body.slice(0, at)) || !/\btarget /i.test(body.slice(at)) || body.indexOf('. ', at + 2) >= 0) return null;
  const [a, b] = [partOf(body.slice(0, at), ctx), partOf(body.slice(at + 2), ctx)];
  const plain = (p) => p?.target && !p.target2 && !p.may && !p.if && !p.count && (!p.upTo || p.upTo === 1) && !p.text && Object.keys(p).every((k) => ['target', 'do', 'upTo'].includes(k));
  if (!plain(a) || !plain(b) || a.upTo) return null;
  const aim = (list, to) => list.map((e) => {
    const k = Object.keys(e).find((x) => x !== 'to');
    if (e.to && e.to !== 'target') return /^(?:theirs:|targetController)/.test(e.to) ? null : e;
    return AIMED.has(k) && e[k] !== 'untilSourceLeaves' && typeof e[k] !== 'object' || (AIMED.has(k) && ['pump', 'damage', 'addCounter'].includes(k)) ? { ...e, to } : null;
  });
  const steps = [...aim(a.do, 'target1'), ...aim(b.do, 'target2')];
  return steps.every(Boolean) ? { target: a.target, target2: b.target, ...((b.upTo || b.do.some((e) => e.onlyIf || e.ifMarked)) && { upTo2: true }), do: steps } : null;
}

const VERBS = { deal: 'deals', discard: 'discards', lose: 'loses', gain: 'gains', get: 'gets', mill: 'mills', sacrifice: 'sacrifices', draw: 'draws', fight: 'fights' };
// Read when nothing else could: a whole body
export function deckBody(text, ctx) {
  const body = text.trim().replace(/\.$/, '');
  let m, r;
  // "You may have target opponent discard a card at random" (Nath), "you may have it deal X damage to target creature, where …"
  if ((m = new RegExp(`^You may have (it|~|this creature|that creature|target [a-z ]+?|each [a-z ]+?) (${Object.keys(VERBS).join('|')}) (.+)$`, 'i').exec(body))) {
    r = partOf(`${m[1] === '~' ? '~' : cap(m[1])} ${VERBS[m[2].toLowerCase()]} ${m[3]}`, ctx);
    if (r) return r.may ? null : { ...r, may: true };
  }
  // "Whenever you cast a spell this turn, put a +1/+1 counter on target creature you control" (Showdown of the Skalds): a watch that
  // lasts the turn, on the player ({ emblemThisTurn })
  if ((m = /^(?:Until end of turn, )?(whenever (?:you|a creature you control|an opponent) [^,]+?)(?: this turn)?, ([^"]+)$/i.exec(body)) && (/ this turn,/.test(body) || /^Until end of turn/i.test(body))) {
    const ons = triggerOn(cap(m[1]));
    if (!ons?.length || ons.some((o) => o.who && ['equipped', 'enchanted'].includes(o.who))) return null;
    const watching = { on: ons.map((o) => o.on), it: 'eventObject' };
    r = partOf(cap(m[2]), watching);
    if (!r || JSON.stringify(r).includes('"self"')) return null; // the source may be gone
    return { do: [{ emblemThisTurn: { text: `${body}.`, triggers: ons.map((o) => ({ ...o, ...r, text: `${cap(m[2])}.` })) } }] };
  }
  return bodyMore(text, ctx) || twoTargets(body, ctx);
}

export function deckTriggerOn(words) {
  if (/^Whenever a spell or ability you control counters a spell$/.test(words)) return [{ on: 'youCounterSpell' }]; // Baral
  // "Whenever this creature attacks or becomes the target of a spell" (Goldspan Dragon)
  const m = /^(Whenever (?:~|this creature)) (.+?) or (becomes the target of a spell(?: or ability)?)$/.exec(words);
  const a = m && triggerOn(`${m[1]} ${m[2]}`), b = a && triggerOn(`${m[1]} ${m[3]}`);
  return a && b ? [...a, ...b] : bendTriggerOn(words);
}

// Lines that set something on the script itself
export function deckLine(line, spell, name) {
  let m;
  // "This creature can't attack unless you control a 1/1 creature." (Lovestruck Beast), "… seven or more lands."
  if (!spell && (m = new RegExp(`^(?:~|This creature) can't attack unless you control ((?:${NUM} (?:or more )?)(?:(\\d+)/(\\d+) )?(.+))\\.$`).exec(line))) {
    const f = massFilter(/s$/.test(m[5]) ? m[5] : `${m[5]}s`);
    if (f) return { cantAttackUnless: { filter: [f, 'you', ...(m[3] ? [`powerEq${m[3]}`, `toughEq${m[4]}`] : [])].join('.'), n: num(m[2]), what: `you control ${m[1]}` } };
  }
  // "This spell costs {2} less to cast if it targets a blue spell." (Mystical Dispute)
  if ((m = /^This spell costs \{(\d)\} less to cast if it targets (an? .+)\.$/.exec(line))) {
    const t = targetPhrase(m[2].replace(/^an? /, 'target '));
    if (t && !t.count) return { costLessTarget: { n: Number(m[1]), filter: t.filter } };
  }
  // "You may pay {1}{B} rather than pay this spell's mana cost." (Baleful Mastery): an alternative cost (mana.js altCostsFor)
  if ((m = /^You may pay ((?:\{[^}]+\})+) rather than pay this spell's mana cost\.$/.exec(line))) return { payInstead: m[1] };
  // "You may exile two green cards from your hand rather than pay this spell's mana cost." (Allosaurus Rider; mana.js, sandbox.js)
  if ((m = /^You may exile (a|one|two|three) (white|blue|black|red|green) cards? from your hand rather than pay this spell's mana cost\.$/.exec(line))) return { exileInstead: { n: { a: 1, one: 1, two: 2, three: 3 }[m[1]], color: { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[m[2]], label: `${m[1]} ${m[2]} card${m[1] === 'a' || m[1] === 'one' ? '' : 's'}` } };
  // "You may pay 1 life and exile a blue card from your hand rather than pay …" (Force of Will); "If it's not your turn, you may exile a green card …" (Force of Vigor)
  if ((m = /^(?:(If it's not your turn), you|You) may (?:pay (\d+) life and )?exile a (white|blue|black|red|green) card from your hand rather than pay this spell's mana cost\.$/.exec(line))) return { exileInstead: { n: 1, color: { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[m[3]], label: `a ${m[3]} card${m[2] ? ` and pay ${m[2]} life` : ""}`, ...(m[2] && { life: Number(m[2]) }), ...(m[1] && { notYourTurn: true }) } };
  // "Boast — {1}: Draw a card." (activate only if this creature attacked this turn, and only once each turn)
  if (!spell && (m = /^Boast — (.+)$/.exec(line.replace(/\s*\(Activate only if this creature attacked.*\)$/, '')))) {
    const a = activatedLine(m[1], name);
    return a && !a.if ? { activated: [{ ...a, if: { ability: { selfIs: 'attackedThisTurn' } }, oncePerTurn: true, text: `Boast — ${a.text}` }] } : null;
  }
  // The Runes: "As long as enchanted permanent is a creature, it gets +1/+0 and has haste.", "As long as enchanted permanent is an
  // Equipment, it has "Equipped creature gets +1/+0 and has haste.""
  if (!spell && (m = /^As long as enchanted permanent is a creature, it ((?:gets|has) .+)$/.exec(line))) { const st = staticLine(`Enchanted creature ${m[1]}`); return st && { static: st }; }
  if (!spell && (m = /^As long as enchanted permanent is an Equipment, it has "(Equipped creature .+)"$/.exec(line))) { const st = staticLine(m[1]); return st && { static: st.map((x) => ({ ...x, filter: 'creature.equippedByHost' })) }; }
  return bendLine(line, spell, name);
}
