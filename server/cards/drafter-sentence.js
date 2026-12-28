// One sentence of an effect (sentence) and a whole effect of one or more sentences (partOf).
// Part of the oracle-text drafter (cards/drafter.js, which re-exports what other files use); split out of it on 25 Dec 2026.
import { abilitySentence } from './drafter-abilities.js';
import { moreSentence } from './drafter-triggers.js';
import { deckSentence, deckBody, deckPart } from './drafter-decks.js';
import { countPhrase, targetPhrase, num, COLOR_LETTER, digKinds, N, recipient, inBlock, massFilter, parseCreate, handCards } from './drafter-phrases.js';
import { xFromCost } from './drafter.js';
import { staticLine, TRIGGER, triggerOn } from './drafter-lines.js';

const TYPES = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', planeswalkers: 'Planeswalker', 'nonland permanents': null };
const SEARCH = /^search your library for (a basic land card|a snow land card|a basic (Plains|Island|Swamp|Mountain|Forest) card|an? (Plains|Island|Swamp|Mountain|Forest) card|a land card), (?:reveal it, )?put (?:it|that card) (onto the battlefield( tapped)?|into your hand), then shuffle$/i;
// Who an effect acts on: "~", "it" / "that creature" (what the trigger is about, or the target named
// before), "equipped creature", "creatures you control", "other Elves you control", or a target.
// -> { to } | { target } | null
const KW_RE = '(flying|haste|trample|lifelink|deathtouch|vigilance|first strike|double strike|indestructible|hexproof|shroud|menace|reach|fear|intimidate|shadow|horsemanship|wither|infect|skulk)';
const ANIMATE = /^([Uu]ntil end of turn, )?(~|[Tt]his (?:land|artifact|Equipment|Vehicle)|[Tt]arget [a-z ]+? you control|[Ee]ach [a-z ]+? you control) becomes? an? (\d+)\/(\d+) ((?:(?:white|blue|black|red|green|colorless)(?:,? and |, | ))*)((?:[A-Z][A-Za-z-]+ )*)(artifact )?creatures?(?: with ([a-z ,]+?))?( until end of turn)?(?:,? that's still an? land)?$/;
const ANIM_KW = new Set(['flying', 'haste', 'trample', 'lifelink', 'deathtouch', 'vigilance', 'first strike', 'double strike', 'indestructible', 'hexproof', 'menace', 'reach', 'defender']);
// A recipient into a sentence result: { to } goes on each effect, a target on the sentence.
const aimed = (r, effects) => (r.target ? { target: r.target, effects } : { effects: effects.map((e) => ({ ...e, to: r.to })) });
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
  if (ctx.on?.length && [].concat(ctx.on).every((o) => /Cast|^opponentDraws$/.test(o)) && (m = /^they (lose|discard|mill) (\S+) (life|cards?)$/i.exec(s))) s = `that player ${m[1]}s ${m[2]} ${m[3]}`;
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
