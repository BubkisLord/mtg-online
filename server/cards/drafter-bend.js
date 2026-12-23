// The words of the Avatar: The Last Airbender cards, and what the decks around them use (23 Dec 2026): bending, experience counters,
// Lessons, Vehicles that become creatures. Asked after the drafter's other rules; the effects are in game/effects-bend.js.
import { sentence, partOf, targetPhrase, countPhrase, conditionOf, massFilter, triggerOn, activatedLine } from './drafter.js';
import { preconCountPhrase, preconCondition, preconTriggerOn, preconSentence, preconBody, preconLine } from './drafter-precon.js';
import { abilityActivated } from './drafter-abilities.js';

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMW[String(w).toLowerCase()]);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const by = (count, times = 1) => ({ forEach: count, times });
const LAND = { filter: 'land.you' };

export function bendCountPhrase(p) {
  if (/^experience counters? you have$/.test(p)) return 'ability:experience';
  if (/^the amount of mana spent to cast (?:~|it|him|her|them|this creature)$/.test(p)) return 'ability:manaSpentSelf';
  if (/^\+1\/\+1 counters? on lands you control$/.test(p)) return 'ability:landCounters';
  if (/^players? who discarded a card this turn$/.test(p)) return 'ability:discardersThisTurn';
  if (/^twice the number of Foods you control$/.test(p)) return 'ability:foods2';
  return preconCountPhrase(p); // drafter-precon.js
}
export function bendCondition(s) {
  let m;
  if ((m = new RegExp(`^there are ${NUM} or more ([A-Z][a-z]+)(?: and\\/or ([A-Z][a-z]+))? cards in your graveyard$`).exec(s))) return { graveyardCount: { count: `card.yourGraveyard.${[m[2], m[3]].filter(Boolean).join('/')}${m[3] ? '' : ''}`, n: num(m[1]) } };
  if ((m = new RegExp(`^you have ${NUM} or more unspent mana$`).exec(s))) return { ability: { unspentMana: num(m[1]) } };
  if (/^a land entered the battlefield under your control this turn$/.test(s)) return { ability: { landEntered: true } };
  if (/^you control a land creature$/.test(s)) return { control: 'land.you.creature' };
  if ((m = new RegExp(`^you control ${NUM} or more permanents named (.+)$`).exec(s))) return { ability: { named: m[2], n: num(m[1]) } };
  if ((m = new RegExp(`^(?:~|this (?:Vehicle|creature|enchantment|artifact)|it) has ${NUM} or more ([a-z]+|\\+1\\/\\+1) counters on it$`).exec(s))) return { selfCounters: { kind: m[2], n: num(m[1]) } };
  if (/^you sacrificed a permanent this turn$/.test(s)) return { ability: { sacrificedThisTurn: true } };
  if (/^it had counters on it$/.test(s)) return { ability: { eventHadCounters: true } };
  if (/^an opponent has more life than you$/.test(s)) return { opponentMore: 'life' };
  if (/^an opponent controls more creatures than you$/.test(s)) return { opponentMore: 'creatures' };
  if ((m = /^creatures you control have total power (\d+) or greater$/.exec(s))) return { totalPower: Number(m[1]) };
  if ((m = /^that spell is an? ([A-Z][a-z]+)$/.exec(s))) return { ability: { eventSpellType: m[1] } };
  // two of them: "you control a land creature or a land entered …", "you cast them and there are three or more …"
  if ((m = /^(you control an? .+?) or (a land entered .+)$/.exec(s)) || (m = /^(you cast (?:it|them|him|her)) and (.+)$/.exec(s))) {
    const a = conditionOf(m[1]), b = conditionOf(m[2]);
    return a && b ? { ability: { [/^you cast/.test(s) ? 'allOf' : 'anyOf']: [a, b] } } : null;
  }
  return preconCondition(s); // drafter-precon.js
}
export function bendTriggerOn(w) {
  let m;
  // "When Lo and Li enter", "Whenever Tui and La become tapped": a card of two
  if ((m = /^(Whenever|When) ~ (enter|attack|die|become (?:un)?tapped|enter or attack)$/.exec(w))) return triggerOn(`${m[1]} ~ ${m[2].replace(/enter|attack|become/g, (x) => `${x}s`).replace(/^die$/, 'dies')}`);
  if (/^Whenever ~ becomes untapped$/.test(w)) return [{ on: 'becomesUntapped' }];
  if (/^Whenever an opponent searches their library$/.test(w)) return [{ on: 'opponentSearches' }];
  if (/^Whenever an opponent draws their second card each turn$/.test(w)) return [{ on: 'opponentDrawsSecond' }];
  if (/^Whenever you waterbend, earthbend, firebend, or airbend$/.test(w)) return [{ on: 'youBend' }];
  if (/^When you cycle this card$/.test(w)) return triggerOn('When you cycle ~');
  if ((m = /^Whenever one or more creatures you control with (flying|counters on them|power \d+ or greater) (attack|deal combat damage to a player)$/.exec(w))) {
    const q = m[1] === 'flying' ? 'flying' : /^counters/.test(m[1]) ? 'withCounter' : `power${/\d+/.exec(m[1])[0]}`;
    return [m[2] === 'attack' ? { on: 'youAttack', filter: `creature.you.${q}` } : { on: 'yoursHitPlayer', filter: `creature.you.${q}` }];
  }
  if ((m = /^Whenever you attack a player with one or more creatures with power (\d+) or greater$/.exec(w))) return [{ on: 'youAttack', filter: `creature.you.power${m[1]}` }];
  if (/^Whenever another permanent you control leaves the battlefield$/.test(w)) return [{ on: 'leaves', who: 'permanent.you.other' }];
  // "… leaves the battlefield during your turn", "… enters during combat"
  if ((m = /^(.+) during (your turn|combat)$/.exec(w))) { const r = triggerOn(m[1]); return r && r.every((o) => !o.if) ? r.map((o) => ({ ...o, if: m[2] === 'combat' ? { ability: { inCombatNow: true } } : { yourTurn: true } })) : null; }
  return preconTriggerOn(w); // drafter-precon.js
}
const it = (ctx) => ctx.it || 'self';

export function bendSentence(s, ctx = {}) {
  let m, r;
  // --- earthbend
  if ((m = /^earthbend X, where X is (.+)$/i.exec(s))) {
    const c = /^(?:that creature's|its) power$/.test(m[1]) ? (ctx.on?.length ? 'ability:subjectPower' : null) : /^~'s power$/.test(m[1]) ? 'selfPower' : countPhrase(m[1]);
    return c ? { target: LAND, effects: [{ earthbend: by(c) }] } : null;
  }
  if ((m = /^earthbend (\d+), then (?:earthbend (\d+)|untap that land)$/i.exec(s))) return { target: LAND, effects: [{ earthbend: Number(m[1]) }, m[2] ? { earthbendPick: Number(m[2]) } : { tap: false, to: 'target' }] };
  if (ctx.it === 'target' && /^untap that land$/i.test(s)) return { effects: [{ tap: false, to: 'target' }] };
  if (ctx.it === 'target' && (m = /^that land becomes an? (Plains|Island|Swamp|Mountain|Forest) in addition to its other types$/i.exec(s))) return { effects: [{ gainLandType: cap(m[1]), to: 'target' }] };
  if (ctx.it === 'target' && (m = /^if (that spell is an? [A-Z][a-z]+), put an additional \+1\/\+1 counter on that (?:land|creature)$/i.exec(s))) { const c = conditionOf(m[1]); return c && { effects: [{ addCounter: 1, to: 'target', onlyIf: c }] }; }
  // --- airbend
  if ((m = /^airbend (all other creatures|(?:up to one other |any number of other |up to one |another )?target .+)$/i.exec(s))) {
    if (/^all/i.test(m[1])) return { effects: [{ airbend: true, to: 'all:creature.other' }] };
    const t = / or spell$/.test(m[1]) ? { filter: `${/other/.test(m[1]) ? 'creature.other' : 'creature'} or spell`, ...(/up to one/.test(m[1]) && { upTo: 1 }) } : targetPhrase(m[1].replace(/^any number of other target (.+)$/, 'any number of target other $1')) || otherTargets(m[1]);
    return t ? { target: t, effects: [{ airbend: true }] } : null;
  }
  // --- firebending for a turn
  if ((m = /^(target .+?|each creature you control|creatures you control|it|~|this creature) gains? firebending (\d+) until end of turn$/i.exec(s))) {
    const t = /^target/i.test(m[1]) ? targetPhrase(m[1]) : null;
    if (/^target/i.test(m[1]) && !t) return null;
    return { ...(t && { target: t }), effects: [{ grantKeyword: `firebending ${m[2]}`, to: t ? 'target' : /creatures? you control$/i.test(m[1]) ? 'all:creature.you' : /^it$/i.test(m[1]) ? it(ctx) : 'self' }] };
  }
  // --- counters
  if ((m = /^you get (an|two|three) experience counters?(?: for each (.+))?$/i.exec(s))) { const c = m[2] && countPhrase(m[2]); return m[2] && !c ? null : { effects: [{ playerCounters: { kind: 'experience', n: c ? by(c, num(m[1])) : num(m[1]) } }] }; }
  if ((m = /^put an? ([a-z]+(?: strike)?) counter on (?:~|this (?:Vehicle|creature|enchantment|artifact))$/i.exec(s)) && !/additional|number/.test(m[1])) return { effects: [{ addCounter: { n: 1, kind: m[1].toLowerCase() }, to: 'self' }] };
  if ((m = /^put X \+1\/\+1 counters on (?:~|him|her|them|it)$/i.exec(s)) && ctx.on?.length) return { effects: [{ addCounter: by('X'), to: 'self' }] };
  if ((m = /^put a \+1\/\+1 counter on them$/i.exec(s)) && ctx.on?.length && it(ctx) === 'self') return { effects: [{ addCounter: 1, to: 'self' }] };
  if (/^put its counters on (?:~|this creature)$/i.test(s) && ctx.on?.length) return { effects: [{ inheritCounters: true }] };
  if (/^(?:then )?draw half X cards, rounded down$/i.test(s)) return { effects: [{ draw: by('ability:halfX') }] };
  // --- lasting and one-off things
  if (/^exile this Saga, then return it to the battlefield transformed under your control$/i.test(s)) return { effects: [{ exileReturnTransformed: 'you' }] };
  if (/^it doesn't untap during its controller's untap step for as long as you control ~$/i.test(s)) return { effects: [{ lockTapped: true, to: it(ctx) }] };
  if (/^untap all lands you control$/i.test(s)) return { effects: [{ untapAll: 'land.you' }] };
  if (/^attach up to one target Equipment you control to ~$/i.test(s)) return { target: { filter: 'artifact.you.Equipment', upTo: 1 }, effects: [{ attachTargetToSelf: true }] };
  if (/^sacrifice an artifact or creature$/i.test(s)) return { effects: [{ sacrificeEach: { filter: 'artifact|creature', n: 1, label: 'artifact or creature' }, to: 'you' }] };
  if (/^create a token that's a copy of (?:~|this (?:creature|Vehicle)), except it's not legendary$/i.test(s)) return { effects: [{ copyToken: 1, notLegendary: true, to: 'self' }] };
  if (/^create a token that's a copy of this Vehicle$/i.test(s)) return { effects: [{ copyToken: 1, to: 'self' }] };
  if (/^you gain life equal to its toughness$/i.test(s) && it(ctx) === 'eventObject') return { effects: [{ gainLife: by('ability:subjectToughness') }] };
  if ((m = /^(?:~|it) deals damage equal to (\d+) plus (the number of .+?) to (target .+|any target)$/i.exec(s))) { const c = countPhrase(m[2]), t = targetPhrase(m[3]); return c && t && !t.upTo ? { target: t, effects: [{ damage: { ...by(c), plus: Number(m[1]) } }] } : null; }
  if ((m = /^(?:~|it) deals (\d+) damage to each (creature .+|other creature)$/i.exec(s))) { const f = massFilter(m[2]); if (f) return { effects: [{ damageAll: { n: Number(m[1]), filter: f } }] }; }
  if ((m = /^create (.+) that's tapped and attacking\. Sacrifice that token at the beginning of the next end step$/i.exec(s))) { r = sentence(`create ${m[1].replace(/ with ([a-z ]+) named ([A-Z][A-Za-z' ]+)$/, ' named $2 with $1')}`, ctx); return r?.effects[0]?.createToken ? { effects: [{ tokensSacrificedAtEnd: { ...r.effects[0].createToken, tapped: true, attacking: true } }] } : null; }
  if ((m = /^permanents your opponents control lose hexproof and indestructible until end of turn$/i.exec(s))) return { effects: [{ stripHexInd: true }] };
  if (/^(?:you may )?cast a noncreature spell from your hand without paying its mana cost$/i.test(s)) return { effects: [{ castFromHandFree: { mvLe: 99, kinds: ['Instant', 'Sorcery', 'Artifact(?!.*Creature)', 'Enchantment(?!.*Creature)', 'Planeswalker', 'Battle'] } }] };
  // "Creatures you control have base power and toughness X/X until end of turn"
  if ((m = /^creatures you control have base power and toughness (X|7777|\d+)\/\1 until end of turn$/i.exec(s))) { const v = /X|7777/.test(m[1]) ? by('X') : Number(m[1]); return { effects: [{ basePt: [v, v], to: 'all:creature.you' }] }; }
  if ((m = /^(?:~|this creature) has base power and toughness (\d+)\/(\d+) until end of turn$/i.exec(s))) return { effects: [{ basePt: [Number(m[1]), Number(m[2])], to: 'self' }] };
  if (/^return to your hand all cards in your graveyard that were put there from the battlefield this turn$/i.test(s)) return { effects: [{ returnFallen: true }] };
  if (/^put target nonland permanent into its owner's library just beneath the top (?:X|7777) cards of that library$/i.test(s)) return { target: { filter: 'permanent.nonland' }, effects: [{ tuckBeneath: by('X') }] };
  return preconSentence(s, ctx); // drafter-precon.js
}
// "any number of other target nonland permanents you control", "up to one other target nonland permanent"
function otherTargets(words) {
  const m = /^(any number of|up to one|up to two|up to three) other (target .+)$/i.exec(words);
  const t = m && targetPhrase(m[2].replace(/permanents/, 'permanent').replace(/creatures/, 'creature').replace(/^target /, 'another target '));
  return t && !t.upTo && !t.count ? { ...t, upTo: /^any/i.test(m[1]) ? 99 : num(m[1].split(' ')[2]) } : null;
}

const REST = '(?:Put )?the rest on the bottom of your library in (?:a random|any) order';
export function bendBody(text, ctx) {
  const body = text.trim().replace(/\.$/, '');
  let m, a, b;
  // "Look at the top X cards of your library, where X is …. You may reveal a creature or land card from among them and put it into your hand. Put the rest …"
  if ((m = new RegExp(`^Look at the top (X|${NUM}) cards of your library(?:, where X is (.+?))?\\. You may reveal an? ([a-z]+)(?: or ([a-z]+))? card(?: with power (\\d+) or less)? from among them and put it into your hand\\. ${REST}$`).exec(body))) {
    const c = m[1] === 'X' && countPhrase(m[3] || '');
    if (m[1] === 'X' && !c) return null;
    const kinds = [m[4], m[5]].filter(Boolean).flatMap((k) => (k === 'historic' ? [['Artifact'], ['Legendary'], ['Saga']] : [[cap(k)]]));
    if (kinds.some(([k]) => !/^(Artifact|Legendary|Saga|Creature|Land|Enchantment|Instant|Sorcery|Planeswalker|Permanent|White|Blue|Black|Red|Green)$/.test(k))) return null;
    return { do: [{ dig: { n: c ? by(c) : num(m[1]), kinds, to: 'hand', rest: 'bottom', ...(m[6] && { powerLe: Number(m[6]) }) } }] };
  }
  // "Look at the top three cards of your library. Put one of those cards into your hand and the rest on the bottom … . Put each of those cards into your hand instead if …"
  if ((m = new RegExp(`^Look at the top ${NUM} cards of your library\\. Put one of those cards into your hand and the rest on the bottom of your library in any order\\. Put each of those cards into your hand instead if (.+)$`).exec(body))) {
    const c = conditionOf(m[2]);
    return c && { do: [{ markIf: c }, { draw: num(m[1]), ifMarked: 'instead' }, { dig: { n: num(m[1]), kinds: [], to: 'hand', rest: 'bottom', order: 'any', must: 1 }, ifNotMarked: 'instead' }] };
  }
  // "Mill three cards. You may put a land card from among them into your hand. If you don't, put a +1/+1 counter on ~."
  if ((m = new RegExp(`^Mill ${NUM} cards\\. You may put an? ([a-z]+)(?: or ([a-z]+))? card from among (?:them|the milled cards) into your hand(?:\\. If you don't, (.+))?$`).exec(body))) {
    b = m[4] ? partOf(cap(m[4]), ctx) : { do: [] };
    return b && !b.target && !b.may ? { do: [{ millMayTake: { n: num(m[1]), types: [m[2], m[3]].filter(Boolean).map(cap) }, mark: 'took' }, ...b.do.map((e) => ({ ...e, ifNotMarked: 'took' }))] } : null;
  }
  // "Exile up to one target card from a graveyard. If a creature card is exiled this way, create a Clue token."
  if ((m = /^(Exile .*?target cards? from a graveyard)\. If an? (creature|land|artifact) card is exiled this way, (.+)$/.exec(body))) {
    a = partOf(m[1], ctx); b = partOf(cap(m[3]), ctx);
    return a?.target && b && !b.target && !b.may ? { ...a, do: [{ markIf: { targetIs: `card.${cap(m[2])}` } }, ...a.do, ...b.do.map((e) => ({ ...e, ifMarked: 'instead' }))] } : null;
  }
  // "Create a 2/1 … token … that's tapped and attacking. Sacrifice that token at the beginning of the next end step."
  if (/^Create .+ that's tapped and attacking\. Sacrifice that token at the beginning of the next end step$/.test(body)) { const r = bendSentence(body, ctx); return r && { do: r.effects }; }
  // "… . If that creature would die this turn, exile it instead"
  if ((m = /^(.+ damage .+? to target creature.*?)\. If that creature would die this turn, exile it instead$/.exec(body))) { a = partOf(m[1], ctx); return a?.target && !a.target2 && !a.may ? { ...a, do: [{ exileIfDies: true }, ...a.do] } : null; }
  // "Untap all lands you control. After this phase, there is an additional combat phase. Only land creatures can attack during that combat phase."
  if ((m = /^(.+?\. )?After this phase, there is an additional combat phase\. Only land creatures can attack during that combat phase$/.exec(body))) { a = m[1] ? partOf(m[1].trim(), ctx) : { do: [] }; return a && !a.may ? { ...a, do: [...a.do, { extraCombat: { n: 1, only: 'Land' } }] } : null; }
  // "Draw three cards. Then discard a card unless you waterbend {2}."
  if ((m = /^(.+?)\. Then discard a card unless you waterbend (\{\d+\})$/.exec(body))) { a = partOf(m[1], ctx); return a && !a.may && !a.target ? { do: [...a.do, { discardUnlessWaterbend: m[2] }] } : null; }
  // "You may draw a card for each experience counter you have. If you do, discard a card."
  if ((m = /^You may (draw a card for each .+?)\. If you do, (discard an? card)$/.exec(body))) { a = partOf(cap(m[1]), ctx); return a && !a.may && !a.target ? { may: true, do: [...a.do, { discard: 1 }] } : null; }
  if ((m = /^You may draw (a card|two cards)\. If you do, discard a card$/.exec(body))) return { do: [{ mayDo: `draw ${m[1]}, then discard a card`, mark: 'may' }, { draw: m[1] === 'a card' ? 1 : 2, ifMarked: 'may' }, { discard: 1, ifMarked: 'may' }] };
  // "you may draw cards equal to its power. If you do, discard two cards." (Champion of Wits)
  if ((m = /^You may draw cards equal to (?:its|~'s) power\. If you do, discard (a card|two cards|three cards)$/.exec(body))) return { do: [{ mayDo: `draw cards equal to its power, then discard ${m[1]}`, mark: 'may' }, { draw: { forEach: 'selfPower', times: 1 }, ifMarked: 'may' }, { discard: { 'a card': 1, 'two cards': 2, 'three cards': 3 }[m[1]], ifMarked: 'may' }] };
  // "Draw a card, then discard a card. When you discard a nonland card this way, put a +1/+1 counter on target creature you control."
  if ((m = /^Draw a card, then discard a card\. When you discard a nonland card this way, (.+)$/.exec(body))) { a = partOf(cap(m[1]), ctx); return a && !a.may ? { do: [{ draw: 1 }, { discard: 1 }, { reflex: { ...a, text: `${cap(m[1])}.` }, ifMarked: 'nonland' }] } : null; }
  // "You may tap it. When you do, destroy target creature with power 4 or less." / "Put a quest counter on ~. When you do, if it has four or more …, …"
  if ((m = /^You may tap it\. When you do, (.+)$/.exec(body)) && ctx.on?.length) { a = partOf(cap(m[1]), ctx); return a && !a.may ? { do: [{ mayDo: 'tap it', mark: 'did' }, { tap: true, to: 'self', ifMarked: 'did' }, { reflex: { ...a, text: `${cap(m[1])}.` }, ifMarked: 'did' }] } : null; }
  if ((m = /^(Put an? [a-z]+ counter on (?:~|this enchantment))\. When you do, if (it has .+? counters on it), (.+)$/.exec(body))) {
    const c = conditionOf(m[2]); a = partOf(m[1], ctx); b = partOf(cap(m[3]), {});
    return a && b && c && !b.may ? { do: [...a.do, { reflex: { ...b, text: `${cap(m[3])}.` }, onlyIf: c }] } : null;
  }
  // "You gain 1 life. If this is the second time this ability has resolved this turn, draw a card."
  if ((m = /^(.+?)\. If this is the (second|third) time this ability has resolved this turn, (.+)$/.exec(body))) {
    a = partOf(m[1], ctx); b = partOf(cap(m[3]), ctx);
    return a && b && !a.target && !b.target && !a.may && !b.may ? { do: [...a.do, { countResolves: m[2] === 'second' ? 2 : 3, mark: 'nth' }, ...b.do.map((e) => ({ ...e, ifMarked: 'nth' }))] } : null;
  }
  // "Another target creature you control gains haste and gets +X/+X until end of turn, where X is that creature's power."
  if ((m = /^((?:Another )?target creature you control) gains ([a-z ]+?) and gets \+X\/\+X until end of turn, where X is that creature's power$/i.exec(body))) { a = partOf(`${m[1]} gains ${m[2]} until end of turn`, ctx); return a?.target ? { ...a, do: [...a.do, { pump: [by('targetLivePower'), by('targetLivePower')], to: 'target' }] } : null; }
  if ((m = /^Creatures you control gain ([a-z]+) and get \+X\/\+X until end of turn, where X is the greatest power among creatures you control$/.exec(body))) { a = partOf(`Creatures you control gain ${m[1]} until end of turn`, ctx); return a && { do: [...a.do, { pump: [by('greatestPower:creature.you'), by('greatestPower:creature.you')], to: 'all:creature.you' }] }; }
  if ((m = /^It deals (\d+) damage to each creature with flying your opponents control\. Tap those creatures$/i.exec(body))) return { do: [{ damageThenTapEach: { n: Number(m[1]), filter: 'creature.notYou.flying' } }] };
  if ((m = /^You may destroy up to (two|three) target noncreature permanents\. For each permanent put into a graveyard this way, its controller (creates .+)$/.exec(body))) { a = partOf(`C${m[2].slice(1).replace(/^reates/, 'reate')}`, ctx); return a?.do[0]?.createToken ? { target: 'permanent.noncreature', upTo: num(m[1]), do: [{ destroyForTokens: a.do[0].createToken }] } : null; }
  // "Choose target creature you control and target creature an opponent controls. Put a +1/+1 counter on the creature you control if it has power 4 or greater. Then those creatures fight each other."
  if ((m = /^Choose target creature you control and target creature (?:an opponent controls|you don't control)\. Put a \+1\/\+1 counter on the creature you control if it has power (\d+) or greater\. Then those creatures fight each other$/.exec(body))) { a = partOf('Target creature you control fights target creature you don\'t control', ctx); return a?.target2 ? { ...a, do: [{ addCounter: 1, to: 'target1', onlyIf: { targetIs: `creature.power${m[1]}` } }, ...a.do] } : null; }
  // "When you cycle this card, you may search …, reveal that card, …"
  if ((m = /^You may search your library for (.+?), reveal that card, put it into your hand, then shuffle$/.exec(body))) { a = partOf(`You may search your library for ${m[1]}, reveal it, put it into your hand, then shuffle`, ctx); return a; }
  // "Return target creature card from your graveyard to your hand. If this spell was kicked, instead put that card onto the battlefield tapped."
  if (/^Return target creature card from your graveyard to your hand\. If this spell was kicked, instead put that card onto the battlefield tapped$/.test(body)) return { target: 'card.yourGraveyard.Creature', do: [{ reanimate: { tapped: true }, onlyIf: { kicked: true } }, { toHand: true, onlyIf: { notKicked: true } }] };
  return preconBody(text, ctx); // drafter-precon.js
}

// Lines that set something on the script itself
export function bendLine(line, spell, name) {
  let m;
  if (/^(?:Exhaust — )?Waterbend \{/.test(line)) { const a = waterbendAbility(line, name); return a && { activated: [a] }; }
  if (/^As an additional cost to cast (?:~|this spell), (?:you may )?waterbend \{(?:\d+|X)\}\.?$/.test(line)) return {}; // mana.js waterbendOf
  if (/^If you control a commander, you may cast (?:~|this spell) without paying its mana cost\.$/.test(line)) return {}; // mana.js altCostsFor
  if (/^Ward—Waterbend \{\d+\}\.?$/.test(line)) return {}; // effects.js ward
  // "Firebending X, where X is this creature's power."
  if ((m = /^Firebending X, where X is (.+)\.$/.exec(line))) { const c = /^(?:~|this creature)'s power$/.test(m[1]) ? 'selfPower' : countPhrase(m[1]); return c && { firebendX: c }; }
  if ((m = /^~'s power is equal to (the number of .+)\.$/.exec(line))) { const c = countPhrase(m[1]); return c && { cdaPt: { count: c, powerOnly: true } }; }
  if (spell && (m = /^As an additional cost to cast (?:~|this spell), pay (\{\d+\}) or sacrifice an artifact or creature\.$/.exec(line))) return { additional: { sacrificeMay: 'artifact|creature', orMana: m[1] } };
  if (spell) return preconLine(line, spell, name);
  // "As long as ~ has three or more fire counters on it, it's an artifact creature."
  if ((m = /^As long as (.+), (?:it's|~ is|this Vehicle is) an artifact creature\.$/.exec(line))) { const c = conditionOf(m[1]); return c && { static: [{ creatureWhile: c }] }; }
  if ((m = /^You may cast ([A-Z][a-z]+) spells from the top of your library\.$/.exec(line))) return { static: [{ castFromTop: { type: m[1] } }] };
  if (/^You may cast the first creature spell you cast each turn as though it had flash\.$/.test(line)) return { static: [{ flashFor: 'Creature', firstEachTurn: true }] };
  if ((m = /^Each creature you control with power (\d+) or greater can't be blocked by more than one creature\.$/.exec(line))) return { static: [{ maxBlockedBy: 1, filter: `creature.you.power${m[1]}` }] };
  if (/^(?:This token|This creature|~) can't block or be blocked by non-(?:~|[A-Z][a-z]+) creatures\.$/.test(line)) { const k = /non-(~|[A-Z][a-z]+)/.exec(line)[1].replace('~', name); return { static: [{ blockOnlyBy: [`creature.${k}`], filter: 'creature.self', why: `can be blocked only by ${k}s` }, { grant: [`blockOnly:${k}`], filter: 'creature.self' }] }; }
  if (/^If you would lose unspent mana, that mana becomes red instead\.$/.test(line)) return { static: [{ manaTurnsRed: true }] };
  if ((m = /^Noncreature spells you cast cost \{(\d)\} less to cast as long as (.+)\.$/.exec(line))) { const c = conditionOf(m[2]); return c && { static: [{ costLess: Number(m[1]), spells: '!Creature', if: c }] }; }
  if (/^Each land and Ally you control has "\{T\}: Add one mana of any color\."$/.test(line)) return { static: [{ grantMana: 'any', filter: 'land.you or permanent.you.Ally' }] };
  if ((m = /^As long as (?:~|this creature) is (untapped|attacking), creatures can't (attack you or planeswalkers you control|block) unless their controller pays \{(\d)\} for each of those creatures\.$/.exec(line))) return { static: [{ [m[2] === 'block' ? 'blockTax' : 'attackTax']: Number(m[3]), if: { ability: { selfIs: m[1] } } }] };
  return preconLine(line, spell, name); // drafter-precon.js
}
export function waterbendAbility(line, name) {
  const m = /^(Exhaust — )?Waterbend ((?:\{(?:\d+|X)\}).*)$/.exec(line);
  if (!m) return null;
  const least = / X can't be 0\./.test(m[2]), l = `${m[1] || ''}${m[2].replace(/ X can't be 0\./, '')}`;
  const a = activatedLine(l, name) || abilityActivated(l, name);
  return a && { ...a, waterbend: true, ...(least && { minX: 1 }), text: line.replace(/~/g, name) };
}
