// The words of the Scrappy Survivors, Eldrazi Unbound and Klingon Fury precons (23 Dec 2026): "the number of opponents you attacked
// this turn" (Battlefront), rad counters, "if it was enchanted", abilities granted along with keywords. Asked after the
// drafter's other rules (from drafter-bend.js); the effects are in game/effects-precon.js.
import { sentence, partOf, countPhrase, conditionOf, triggerOn, staticLine } from './drafter.js';

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMW[String(w).toLowerCase()]);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const by = (count, times = 1) => ({ forEach: count, times });
const SELF = '(?:~|this (?:creature|Vehicle|Spacecraft|artifact|Equipment|enchantment|Aura|token|land))';

export function preconCountPhrase(p) {
  if (/^(?:the number of )?opponents? you attacked this turn$/.test(p)) return 'ability:opponentsAttacked';
  if (/^(?:the number of )?quest counters? among permanents you control$/.test(p)) return 'ability:questCounters';
  if (/^the greatest number of creatures a player controls$/.test(p)) return 'ability:mostCreatures';
  if (/^the total mana value of noncreature artifacts you control$/.test(p)) return 'ability:noncreatureArtifactMv';
  if (/^the greatest toughness among other creatures you control$/.test(p)) return 'ability:greatestOtherToughness';
  if (/^that spell's mana value$/.test(p)) return 'ability:eventMv';
  return null;
}
export function preconCondition(s) {
  let m;
  if ((m = /^(?:it|~|this creature) was (enchanted|equipped)( or equipped)?$/.exec(s))) return { ability: { wasAttached: m[2] ? 'Aura|Equipment' : m[1] === 'enchanted' ? 'Aura' : 'Equipment' } };
  if (/^(?:it's|it is|~ is|this creature is) modified$/.test(s)) return { ability: { selfIs: 'modified' } };
  if (/^it's your main phase$/.test(s)) return { ability: { yourMain: true } };
  return null;
}
export function preconTriggerOn(w) {
  if (/^Whenever you discard one or more nonland cards for the first time each turn$/.test(w)) return [{ on: 'youDiscardNonlandFirst' }];
  if (/^Whenever (?:~|this creature) attacks alone$/.test(w)) return [{ on: 'attacks', if: { attackedAlone: true } }];
  if (/^Whenever an opponent sacrifices a nontoken permanent$/.test(w)) return [{ on: 'opponentSacrificesNontoken' }];
  if (/^Whenever one or more goaded creatures attack$/.test(w)) return [{ on: 'goadedAttack' }];
  if (/^Whenever a creature deals combat damage to you$/.test(w)) return [{ on: 'creatureHitsYou' }];
  if (/^Whenever this creature becomes untapped$/.test(w)) return [{ on: 'becomesUntapped' }];
  return null;
}
// "Klingons and Warriors you control"
const KINDS2 = /^([A-Z][a-z]+?)s (?:and|and\/or) ([A-Z][a-z]+?)s you control$/;

export function preconSentence(s, ctx = {}) {
  let m, r;
  if ((m = /^(each player|each opponent|target player|target opponent|defending player|that player|you) gets? (a|an|one|two|three|four|five|six|\d+|X) rad counters?$/i.exec(s))) {
    const w = m[1].toLowerCase(), to = { 'each player': 'eachPlayer', 'each opponent': 'eachOpponent', 'defending player': 'defendingPlayer', 'that player': 'eventPlayer', you: 'you' }[w];
    if (m[2] === 'X' || (w === 'that player' && !ctx.on?.length)) return null;
    return to ? { effects: [{ radCounters: num(m[2]), to }] } : { target: { filter: w.slice(7) }, effects: [{ radCounters: num(m[2]), to: 'target' }] };
  }
  if (/^untap each creature you control$/i.test(s)) return { effects: [{ untapAll: 'creature.you' }] };
  if (/^untap all creatures that attacked this turn$/i.test(s)) return { effects: [{ untapAll: 'creature.attackedThisTurn' }] };
  if (/^if it's your main phase, there is an additional combat phase after this phase$/i.test(s)) return { effects: [{ extraCombat: 1, onlyIf: { ability: { yourMain: true } } }] };
  if (/^create a token that's a copy of this (?:Equipment|artifact|enchantment)$/i.test(s)) return { effects: [{ copyToken: 1, to: 'self' }] };
  if ((m = /^return (up to one )?target Aura or Equipment card(?: with mana value (\d+) or less)? from your graveyard to (your hand|the battlefield)$/i.exec(s))) {
    const f = ['Aura', 'Equipment'].map((k) => `card.yourGraveyard.${k}${m[2] ? `.mvLe${m[2]}` : ''}`).join(' or ');
    return { target: { filter: f, ...(m[1] && { upTo: 1 }) }, effects: [/hand/.test(m[3]) ? { toHand: true } : { reanimate: true }] };
  }
  if ((m = /^exile target creature with power or toughness (\d+) or less$/i.exec(s))) return { target: { filter: `creature.ptLe${m[1]}` }, effects: [{ exile: true }] };
  if (/^exile that creature$/i.test(s) && ctx.on?.includes('combatDamageCreature')) return { effects: [{ exile: true, to: 'eventObject' }] }; // Kaldra Compleat
  if (/^counter target sorcery spell$/i.test(s)) return { target: { filter: 'spell.Sorcery' }, effects: [{ counter: true }] };
  if ((m = /^you gain life equal to (.+)$/i.exec(s)) && preconCountPhrase(m[1])) return { effects: [{ gainLife: by(preconCountPhrase(m[1])) }] };
  if (/^put a shield counter on target creature$/i.test(s)) return { target: { filter: 'creature' }, effects: [{ addCounter: { n: 1, kind: 'shield' } }] };
  if (/^exile the top card of your library$/i.test(s)) return { effects: [{ exileTopCard: true }] };
  // "you draw X cards and lose X life, where X is …"
  if ((m = /^you draw X cards and (?:you )?lose X life, where X is (.+)$/i.exec(s))) { const c = countPhrase(m[1]); return c && { effects: [{ draw: by(c) }, { loseLife: by(c), to: 'you' }] }; }
  // "Klingons and Warriors you control get +2/+0 and gain trample until end of turn": as the drafter reads "creatures you control"
  if ((m = /^([A-Z][a-z]+s (?:and|and\/or) [A-Z][a-z]+s you control) (.+)$/i.exec(s)) && (r = KINDS2.exec(cap(m[1])))) {
    const all = sentence(`creatures you control ${m[2]}`, ctx), to = `all:creature.you.${r[1]}/${r[2]}`;
    return all && !all.target && all.effects.every((e) => e.to === 'all:creature.you') ? { effects: all.effects.map((e) => ({ ...e, to })) } : null;
  }
  // "create a number of 2/1 red Klingon Warrior creature tokens with haste equal to the number of opponents you have"
  if ((m = /^create a number of (.+? tokens?(?: with .+?)?) equal to (.+)$/i.exec(s))) { const c = countPhrase(m[2]), t = c && sentence(`create two ${m[1]}`, ctx)?.effects; return t?.length === 1 && t[0].createToken ? { effects: [{ createToken: { ...t[0].createToken, n: by(c) } }] } : null; }
  // "for each opponent, you create a …" (one each: as many as there are opponents)
  if ((m = /^for each opponent, (?:you )?create (an? .+)$/i.exec(s))) { const t = sentence(`create ${m[1]}`, ctx)?.effects; return t?.length === 1 && t[0].createToken ? { effects: [{ createToken: { ...t[0].createToken, n: by('opponents') } }] } : null; }
  if ((m = /^each player creates (.+)$/i.exec(s))) { const t = sentence(`create ${m[1]}`, ctx)?.effects; return t?.length === 1 && t[0].createToken ? { effects: [{ eachPlayerCreates: t[0].createToken }] } : null; }
  return null;
}

export function preconBody(text, ctx = {}) {
  const body = text.trim().replace(/\.$/, '');
  let m, a, b;
  // "Whenever this creature attacks, goad up to X target creatures, where X is …" / "put a +1/+1 counter on each of up to X target creatures you control, …"
  if ((m = /^(.*?up to )X( target .+?), where X is (.+)$/i.exec(body))) {
    const c = countPhrase(m[3]);
    a = c && partOf(`${m[1]}two${m[2]}`, ctx);
    return a?.target && a.upTo === 2 ? { ...a, upTo: by(c) } : null;
  }
  // "Exile the top X cards of your library, where X is …. Until the end of your next turn, you may play those cards."
  if ((m = /^Exile the top X cards of your library, where X is (.+?)\. Until the end of your next turn, you may play those cards$/.exec(body))) { const c = countPhrase(m[1]); return c && { do: [{ impulse: by(c), untilNext: true }] }; }
  // "you may discard a card. If you do, draw a card" is the drafter's; "Discard a card, then draw a card" for a Saga's chapters
  if (/^Discard a card, then draw a card$/i.test(body)) return { do: [{ discard: 1 }, { draw: 1 }] };
  // "you gain 3 life and you may return up to one target creature card from your graveyard to your hand"
  if ((m = /^(You gain \d+ life) and you may (return up to one target .+)$/i.exec(body))) { a = partOf(m[1], ctx); b = partOf(cap(m[2]), ctx); return a && b?.target && !a.target ? { ...b, do: [...a.do, ...b.do] } : null; }
  // "put two +1/+1 counters on it, then you gain 2 life and draw a card"
  if ((m = /^(Put .+? counters? on (?:it|~|this creature)), then you gain (\d+) life and draw a card$/i.exec(body))) { a = partOf(cap(m[1]), ctx); return a && !a.target && { ...a, do: [...a.do, { gainLife: Number(m[2]) }, { draw: 1 }] }; }
  // "When this creature dies, create X Junk tokens, where X is the number of +1/+1 counters on it"
  if (ctx.on?.includes('dies') && (m = /^(Create X .+?), where X is the number of (\+1\/\+1|[a-z]+) counters on (?:it|~)$/i.exec(body))) {
    a = partOf(m[1].replace(/ X /, ' two '), ctx);
    return a?.do.length === 1 && a.do[0].createToken?.n === 2 ? { ...a, do: [{ createToken: { ...a.do[0].createToken, n: by(`selfCounters:${m[2]}`) } }] } : null;
  }
  // "you may put a creature card with mana value 3 or less from your hand onto the battlefield"
  if ((m = /^You may put an? (creature|artifact|enchantment|permanent|land) card with mana value (\d+|less than or equal to that creature's power)(?: or less)? from your hand onto the battlefield$/i.exec(body)) && (/^\d/.test(m[2]) ? /or less from/.test(body) : ctx.on?.length && ctx.on.every((o) => o === 'dies'))) {
    const types = m[1].toLowerCase() === 'permanent' ? ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'] : [cap(m[1])];
    return { do: [{ putFromHand: { cards: { types, mvLe: /^\d/.test(m[2]) ? Number(m[2]) : 'eventPower' } } }] }; // Minn: "… less than or equal to that creature's power" (the one that died)
  }
  // "one or two target Klingons and/or Warriors you control gain flying until end of turn"
  if ((m = /^One or two target (creatures|[A-Z][a-z]+s and\/or [A-Z][a-z]+s) you control (gain .+ until end of turn)$/i.exec(body))) {
    const k = KINDS2.exec(`${m[1]} you control`);
    a = partOf(`Up to two target creatures you control ${m[2]}`, ctx);
    return a?.target === 'creature.you' ? { ...a, target: k ? `creature.you.${k[1]}/${k[2]}` : a.target } : null;
  }
  // "you may have it deal damage equal to its power to you and any target" (Ian the Reckless)
  if (ctx.it === 'self' && /^(?:You may )?have it deal damage equal to its power to you and any target$/i.test(body)) return { target: 'any', may: true, do: [{ damage: by('selfPower'), to: 'target' }, { damage: by('selfPower'), to: 'you' }] };
  // "it gets +X/+X until end of turn, where X is …" on what attacked
  if ((m = /^It gets \+X\/\+X until end of turn, where X is (.+)$/i.exec(body))) { const c = countPhrase(m[1]); return c && { do: [{ pump: [by(c), by(c)], to: ctx.it || 'self' }] }; }
  // "Untap all creatures that attacked this turn. After this main phase, there is an additional combat phase followed by an additional main phase"
  if ((m = /^(.+?)\. After this main phase, there is an additional combat phase followed by an additional main phase$/.exec(body))) { a = partOf(m[1], ctx); return a && !a.target && !a.may ? { do: [...a.do, { extraCombat: { n: 1, main: true } }] } : null; }
  return null;
}

// "has menace and "Whenever …"", "gets +5/+5 and has first strike, trample, haste, and "Whenever …"": the numbers and keywords are read
// as a line of their own and the quoted ability as another
export function preconGranted(line) {
  const m = /^((?:Enchanted|Equipped) creature) ((?:gets [+-]\d+\/[+-]\d+ and )?has )(.+?),? and "([^"]+)"\.?$/.exec(line);
  if (!m) return null;
  const base = staticLine(`${m[1]} ${m[2]}${m[3].replace(/, ([^,]+)$/, ', and $1')}.`);
  return base && { base, quoted: `${m[1]} has "${m[4]}"` };
}
export function preconLine(line, spell) {
  let m;
  // "Battlefront — This spell costs {1} less to cast for each opponent you attacked this turn."
  if ((m = /^(?:[A-Z][a-z]+ — )?(?:~|This spell) costs \{1\} less to cast for each (.+)\.$/.exec(line)) && preconCountPhrase(m[1])) return { costLess: by(preconCountPhrase(m[1])) };
  if ((m = /^(?:~|This spell) costs \{X\} less to cast, where X is (.+)\.$/.exec(line)) && preconCountPhrase(m[1])) return { costLess: by(preconCountPhrase(m[1])) };
  if (spell) return null;
  // "Equipped creature gets +2/+2 and has protection from white and from black."
  if ((m = /^((?:Enchanted|Equipped) creature|[A-Z].+? you control|~) (?:(gets? [+-]\d+\/[+-]\d+) and )?(ha(?:s|ve)) protection from (white|blue|black|red|green)(?: and from (white|blue|black|red|green))?\.$/.exec(line))) {
    const base = staticLine(m[2] ? `${m[1]} ${m[2]}.` : `${m[1]} ${m[3]} flying.`), f = base?.[0]?.filter;
    return f ? { static: [...(m[2] ? base : []), { grant: [m[4], m[5]].filter(Boolean).map((c) => `protection from ${c}`), filter: f }] } : null;
  }
  // "All Tribbles get +1/+0 and are goaded."
  if ((m = /^All ([A-Z][a-z]+?)s get ([+-]\d+)\/([+-]\d+) and are goaded\.$/.exec(line))) return { static: [{ anthem: [Number(m[2]), Number(m[3])], filter: `creature.${m[1]}` }, { goad: true, filter: `creature.${m[1]}` }] };
  // "During your turn, this Spacecraft and creatures you control have hexproof."
  if ((m = new RegExp(`^During your turn, ${SELF} and creatures you control have ([a-z ]+)\\.$`).exec(line))) { const b = staticLine(`Creatures you control have ${m[1]}.`); return b && { static: [{ ...b[0], if: { yourTurn: true } }, { ...b[0], filter: 'permanent.self', if: { yourTurn: true } }] }; }
  if ((m = new RegExp(`^${SELF} enters with a number of ([a-z]+) counters on it equal to (.+)\\.$`).exec(line))) { const c = countPhrase(m[2]); return c && { entersWith: { [m[1]]: by(c) } }; }
  return null;
}
