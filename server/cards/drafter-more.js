// Still more sentences the drafter reads (23 Dec 2026): asked after everything else, so no card that drafts without these changes.
// Most give words to effects the hand-written cards already had; the rest are in game/effects-more.js.
import { bendSentence, bendBody } from './drafter-bend.js';
import { sentence, partOf, filterOf, massFilter, countPhrase, targetPhrase } from './drafter.js';

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMW[String(w).toLowerCase()]);
const cap = (w) => w[0].toUpperCase() + w.slice(1);
const PEOPLE = { you: 'you', 'each player': 'eachPlayer', 'each opponent': 'eachOpponent', 'that player': 'eventPlayer' };
// "target opponent", "each player", "you" -> { target?, to }
const people = (w) => (/^target (player|opponent)$/i.test(w) ? { target: { filter: w.slice(7).toLowerCase() }, to: 'target' } : PEOPLE[w.toLowerCase()] ? { to: PEOPLE[w.toLowerCase()] } : null);
const it = (ctx) => ctx.it || 'self';

export function sentenceMore(s, ctx = {}) {
  let m, r;
  if (/^untap that (?:creature|permanent|artifact)$/i.test(s) && ctx.it && ctx.it !== 'self') return { effects: [{ tap: false, to: it(ctx) }] };
  if ((m = /^(target .+?) can't block (?:~|this creature) this turn$/i.exec(s))) { const t = targetPhrase(m[1]); if (t && !t.upTo && !t.count) return { target: t, effects: [{ cantBlockMe: true }] }; }
  if ((m = /^all creatures able to block (target .+?|~|this creature) this turn do so$/i.exec(s))) { const t = /^target/i.test(m[1]) ? targetPhrase(m[1]) : null; if (t || !/^target/i.test(m[1])) return { ...(t && { target: t }), effects: [{ combatRule: 'lure', to: t ? 'target' : 'self' }] }; }
  if ((m = /^(target .+?|~|this creature|it) must be blocked this turn if able$/i.exec(s))) { const t = /^target/i.test(m[1]) ? targetPhrase(m[1]) : null; if (t || !/^target/i.test(m[1])) return { ...(t && { target: t }), effects: [{ combatRule: 'mustBeBlocked', to: t ? 'target' : /^it$/i.test(m[1]) ? it(ctx) : 'self' }] }; }
  if ((m = /^(target .+?) loses (flying|reach|defender|trample|first strike|deathtouch|lifelink|vigilance|haste|indestructible|hexproof|menace) until end of turn$/i.exec(s))) { const t = targetPhrase(m[1]); if (t) return { target: t, effects: [{ loseKeyword: m[2].toLowerCase(), to: 'target' }] }; }
  if ((m = /^(?:you may )?tap or untap (target .+)$/i.exec(s))) { const t = targetPhrase(m[1]); if (t && !t.upTo && !t.count) return { target: t, effects: [{ tapOrUntap: true }] }; }
  if ((m = /^target blocking creature (gets .+)$/i.exec(s))) { r = sentence(`Target creature ${m[1]}`, ctx); if (r?.target?.filter === 'creature') return { ...r, target: { ...r.target, filter: 'creature.blocking' } }; }
  // "tap that creature and it doesn't untap during its controller's next untap step" (Kashi-Tribe Reaver)
  if (/^tap that creature and it doesn't untap during its controller's next untap step$/i.test(s) && ctx.on?.includes('combatDamageCreature')) return { effects: [{ tap: true, to: 'eventObject' }, { skipNextUntap: true, to: 'eventObject' }] };
  if (/^destroy that creature$/i.test(s) && ctx.on?.includes('combatDamageCreature')) return { effects: [{ destroy: true, to: 'eventObject' }] };
  // "Destroy all Islands"
  if ((m = /^destroy all (Plains|Islands|Swamps|Mountains|Forests)$/i.exec(s))) return { effects: [{ destroyAll: cap(m[1].toLowerCase()).replace(/([^n])s$|(ain)s$/, (w, x, y) => (/^Plains$/i.test(m[1]) ? w : x || y)) }] };
  // "Detain target creature an opponent controls"
  if ((m = /^detain (target .+)$/i.exec(s))) { const t = targetPhrase(m[1]); if (t) return { target: t, effects: [{ detain: true, to: 'target' }] }; }
  // "Target creature and all other creatures with the same name as that creature get -3/-3 until end of turn"
  if ((m = /^(target .+?) and all other creatures with the same name as that creature get ([+-]\d+)\/([+-]\d+) until end of turn$/i.exec(s))) { const t = targetPhrase(m[1]); if (t && !t.upTo && !t.count) return { target: t, effects: [{ pumpSameName: [Number(m[2]), Number(m[3])] }] }; }
  // "Put target creature into its owner's library second from the top"
  if ((m = /^put (target .+?) into its owner's library (second|third|fourth|fifth) from the top$/i.exec(s))) { const t = targetPhrase(m[1]); if (t && !t.upTo && !t.count) return { target: t, effects: [{ tuck: m[2].toLowerCase(), to: 'target' }] }; }
  if ((m = /^put any number of target (.+? cards) from your graveyard on top of your library$/i.exec(s))) { const t = targetPhrase(`any number of target ${m[1]} from your graveyard`); if (t) return { target: t, effects: [{ tuck: 'top', to: 'target' }] }; }
  if ((m = /^discover (\d+)$/i.exec(s))) return { effects: [{ discover: Number(m[1]) }] };
  if (/^take an extra turn after this one$/i.test(s)) return { effects: [{ extraTurn: true }] };
  if (/^you win the game$/i.test(s)) return { effects: [{ winGame: true }] };
  if ((m = /^(you|target player|target opponent|each opponent) loses? the game$/i.exec(s))) { const p = people(m[1]); return { ...(p.target && { target: p.target }), effects: [{ loseGame: true, to: p.to }] }; }
  if (/^each player searches their library for a basic land card, puts (?:it|that card) onto the battlefield( tapped)?, then shuffles$/i.test(s)) return { effects: [{ searchEach: { type: 'Basic Land', ...(/ tapped/.test(s) && { tapped: true }) } }] };
  if ((m = /^(target player|each player|each opponent) shuffles their graveyard into their library$/i.exec(s))) { const p = people(m[1]); return { ...(p.target && { target: p.target }), effects: [{ shuffleGraveyardIn: true, to: p.to }] }; }
  if (/^shuffle your graveyard into your library$/i.test(s)) return { effects: [{ shuffleGraveyardIn: true, to: 'you' }] };
  if ((m = new RegExp(`^each player shuffles their hand and graveyard into their library, then draws ${NUM} cards$`, 'i').exec(s))) return { effects: [{ everyoneReshufflesDraws: num(m[1]) }] };
  if (/^prevent all damage that would be dealt to you this turn$/i.test(s)) return { effects: [{ preventAllToYou: true }] };
  if ((m = /^prevent all damage that would be dealt to (target creature(?: you control)?|~|this creature|it) this turn$/i.exec(s))) {
    const t = /^target/i.test(m[1]) && targetPhrase(m[1]);
    return { ...(t && { target: t }), effects: [{ shieldSelf: true, to: t ? 'target' : /^it$/i.test(m[1]) ? it(ctx) : 'self' }] };
  }
  if ((m = new RegExp(`^each opponent loses ${NUM} life and you gain life equal to the life lost this way$`, 'i').exec(s))) return { effects: [{ drainEachOpponent: num(m[1]) }] };
  // "Exchange control of target creature you control and target creature an opponent controls"
  if ((m = /^exchange control of (target .+? you control) and (target .+? an opponent controls)$/i.exec(s))) {
    const a = targetPhrase(m[1]), b = targetPhrase(m[2]);
    if (a && b && !a.upTo && !b.upTo) return { target: a, target2: b, effects: [{ exchangeControl: true }] };
  }
  if ((m = new RegExp(`^(target player|target opponent|each player|each opponent) exiles ${NUM} cards? from their hand$`, 'i').exec(s))) { const p = people(m[1]); return { ...(p.target && { target: p.target }), effects: [{ exileFromHand: num(m[2]), to: p.to }] }; }
  if ((m = /^(target player|target opponent|your|each player|each opponent)(?:'s)? life total becomes (\d+)$/i.exec(s))) { const p = people(m[1].replace(/^your$/i, 'you')); return { ...(p.target && { target: p.target }), effects: [{ lifeBecomes: Number(m[2]), to: p.to }] }; }
  // "Target creature you control gains protection from the color of your choice until end of turn", "Creatures you control gain …"
  if ((m = /^(target .+?|~|this creature|it|.+? you control) gains? protection from the color of your choice until end of turn$/i.exec(s))) {
    const t = /^target /i.test(m[1]) ? targetPhrase(m[1]) : null, all = !t && / you control$/i.test(m[1]) ? massFilter(m[1].toLowerCase()) : null;
    if (t || all || /^(?:~|this creature|it)$/i.test(m[1])) return { ...(t && { target: t }), effects: [{ protectColor: true, to: t ? 'target' : all ? `all:${all}` : /^it$/i.test(m[1]) ? it(ctx) : 'self' }] };
  }
  // "Target creature gains your choice of flying or haste until end of turn"
  if ((m = /^(target .+?|~|this creature|it) gains your choice of ([a-z ,]+) until end of turn$/i.exec(s))) {
    const t = /^target /i.test(m[1]) ? targetPhrase(m[1]) : null, words = m[2].split(/,? or |, /).filter(Boolean);
    if ((t || !/^target/i.test(m[1])) && words.length > 1 && words.every((w) => sentence(`~ gains ${w} until end of turn`))) return { ...(t && { target: t }), effects: [{ grantOneOf: words, to: t ? 'target' : /^it$/i.test(m[1]) ? it(ctx) : 'self' }] };
  }
  if (/^manifest dread$/i.test(s)) return { effects: [{ manifestDread: true }] };
  // "Return up to three target creatures to their owners' hands", "Return two target creatures to their owners' hands"
  if ((m = new RegExp(`^(return|put) ((?:up to )?(?:${NUM}|any number of) target .+?) (?:to their owners' hands|on top of (your|their owners') librar(?:y|ies)(?: in any order)?)$`, 'i').exec(s))) {
    const t = targetPhrase(m[2].replace(/cards from your graveyard/, 'cards from your graveyard'));
    if (t && /^return/i.test(m[1]) === / hands$/.test(s)) return { target: t, effects: [/^return/i.test(m[1]) ? { toHand: true } : { tuck: 'top', to: 'target' }] };
  }
  // "Counter target spell unless its controller pays {X}" (this spell's X), "… {1} for each artifact you control"
  if ((m = /^counter (target .+?) unless its controller pays \{(X|1|2|3)\}(?: for each (.+))?$/i.exec(s))) {
    const t = targetPhrase(m[1]), n = m[2] === 'X' ? (m[3] ? null : { forEach: 'X' }) : m[3] ? ((c) => c && { forEach: c, times: Number(m[2]) })(countPhrase(m[3])) : null;
    if (t?.filter.startsWith('spell') && n) return { target: t, effects: [{ counterUnless: n }] };
  }
  if ((m = new RegExp(`^(?:its|that spell's) controller mills ${NUM} cards?$`, 'i').exec(s)) && ctx.it === 'target') return { effects: [{ mill: num(m[1]), to: 'targetController' }] };
  // "~ deals 2 damage to target creature and 2 damage to target player or planeswalker"
  if ((m = /^(?:~|it|this (?:creature|spell)) deals (\d+) damage to (target [^,]+?) and (\d+) damage to (target .+|you|each opponent)$/i.exec(s))) {
    const a = targetPhrase(m[2]), b = /^target/i.test(m[4]) ? targetPhrase(m[4]) : null, p = PEOPLE[m[4].toLowerCase()];
    if (a && !a.upTo && !a.count && ((b && !b.upTo && !b.count) || p)) return { target: a, ...(b && { target2: b }), effects: [{ damage: Number(m[1]), to: b ? 'target1' : 'target' }, { damage: Number(m[3]), to: b ? 'target2' : p }] };
  }
  if ((m = /^(?:it|~|this creature) endures (\d+)$/i.exec(s))) return { effects: [{ endure: Number(m[1]), to: /^it$/i.test(s.slice(0, 2)) ? it(ctx) : 'self' }] };
  if ((m = /^incubate (\d+)$/i.exec(s))) return { effects: [{ incubate: Number(m[1]) }] };
  // "sacrifice it unless you return a non-Lair land you control to its owner's hand" (the Lairs)
  if ((m = /^sacrifice (?:it|~|this (?:land|creature|artifact|enchantment)) unless you return (an?|another|two) (.+?) you control to (?:its|their) owner's hand$/i.exec(s)) && ctx.on?.length) {
    const lair = /^non-Lair land$/.test(m[2]), f = lair ? 'land.you' : filterOf(`${m[2].replace(/s$/, '')} you control`);
    if (f) return { effects: [{ bounceOwn: { filter: `${f}${/another/i.test(m[1]) ? '.other' : ''}`, n: /two/i.test(m[1]) ? 2 : 1, ...(lair && { not: 'Lair' }), what: m[2] }, mark: 'kept' }, { sacrifice: 'self', ifNotMarked: 'kept' }] };
  }
  // "search your library for any number of cards named ~, reveal them, put them into your hand, then shuffle"
  if ((m = new RegExp(`^search your library for (an?|any number of|up to ${NUM}) cards? named ~, reveal (?:it|them|that card|those cards), put (?:it|them|that card|those cards) into your hand, then shuffle$`, 'i').exec(s))) return { effects: [{ searchNamedSelf: { n: /^any/i.test(m[1]) ? 60 : m[2] ? num(m[2]) : 1, to: 'hand' } }] };
  if (/^(?:untap (?:it|~) and remove it|remove (?:it|~|this creature)) from combat$/i.test(s)) return { effects: [{ leaveCombat: { untap: /^untap/i.test(s) }, to: /\bit\b/i.test(s) ? it(ctx) : 'self' }] };
  // "remove a +1/+1 counter from it at end of combat" (the Clockworks)
  if (/^(?:at end of combat, )?remove a \+1\/\+1 counter from (?:it|~|this creature)(?: at end of combat)?$/i.test(s) && /at end of combat/i.test(s) && it(ctx) === 'self') return { effects: [{ windDown: true }] };
  // "Creatures you control of the chosen type get +2/+2 …"
  if ((m = /^(.+?) you control of the chosen type (.+)$/i.exec(s))) return sentence(`${m[1]} of the chosen type you control ${m[2]}`, ctx);
  // "it gets +1/+1 until end of turn for each creature blocking it" (rampage's older cousins)
  if ((m = /^(?:it|~) gets \+(\d)\/\+(\d) until end of turn for each creature blocking it$/i.exec(s))) return { effects: [{ perBlocker: [Number(m[1]), Number(m[2])], to: /^it/i.test(s) ? it(ctx) : 'self' }] };
  // "~ becomes the creature type of your choice until end of turn" (the Mistforms)
  if ((m = /^(target creature|~|this creature) becomes the creature type of your choice until end of turn$/i.exec(s))) return { ...(/^target/i.test(m[1]) && { target: targetPhrase(m[1]) }), effects: [{ typeOfChoice: true, to: /^target/i.test(m[1]) ? 'target' : 'self' }] };
  // "Distribute three +1/+1 counters among one, two, or three target creatures you control"
  if ((m = new RegExp(`^distribute ${NUM} \\+1/\\+1 counters among (?:one or two|one, two, or three|up to ${NUM}|any number of) target creatures( you control)?$`, 'i').exec(s))) {
    const n = num(m[1]), k = /one, two, or three/.test(s) ? 3 : /one or two/.test(s) ? 2 : m[2] ? num(m[2]) : n;
    return { target: { filter: `creature${m[3] ? '.you' : ''}`, upTo: typeof n === 'number' ? Math.min(n, k) : 'X' }, effects: [{ spreadCounters: n }] };
  }
  return bendSentence(s, ctx); // drafter-bend.js
}

const REST = /^(?: and|\.) (?:put )?(?:the rest|all other cards revealed this way) (?:on the bottom of your library(?: in (?:a random|any) order)?|into your graveyard)$/i;
export function bodyMore(text, ctx) {
  const body = text.trim().replace(/\.$/, '');
  let m;
  // "Reveal cards from the top of your library until you reveal a creature card. Put that card into your hand and the rest on the bottom of your library in a random order."
  if ((m = /^Reveal cards from the top of your library until you reveal an? ([A-Za-z]+(?: or [A-Za-z]+)?) card\. Put (?:that card|it) into your hand(.+)$/.exec(body)) && REST.test(m[2]) && !/graveyard/.test(m[2])) {
    const kinds = m[1].split(' or ').map(cap);
    if (kinds.every((k) => /^(Creature|Artifact|Enchantment|Land|Planeswalker|Instant|Sorcery)$/.test(k))) return { do: [{ revealUntilToHand: kinds }] };
  }
  if ((m = new RegExp(`^Each opponent loses ${NUM} life\\. You gain life equal to the life lost this way$`).exec(body))) return { do: [{ drainEachOpponent: num(m[1]) }] };
  if ((m = new RegExp(`^Exile (up to )?${NUM} target cards from a single graveyard$`).exec(body))) return { target: 'card', ...(m[1] ? { upTo: num(m[2]) } : { count: num(m[2]) }), sameOwner: true, do: [{ exile: true }] };
  // the Pacts
  if ((m = /^(.+\.) At the beginning of your next upkeep, pay ((?:\{[^}]+\})+)\. If you don't, you lose the game$/.exec(body)) || (m = /^()At the beginning of your next upkeep, pay ((?:\{[^}]+\})+)\. If you don't, you lose the game$/.exec(body))) {
    const a = m[1] ? partOf(m[1], ctx) : { do: [] };
    return a ? { ...a, do: [...a.do, { nextUpkeepPay: m[2] }] } : null;
  }
  // "~ deals 3 damage to each creature. If a creature dealt damage this way would die this turn, exile it instead." (Anger of the Gods)
  if ((m = /^(.+ damage to each creature)\. If a creature dealt damage this way would die this turn, exile it instead$/.exec(body))) {
    const a = partOf(`${m[1]}.`, ctx);
    if (a && !a.target) return { ...a, do: [{ exileIfDies: true, to: 'all:creature' }, ...a.do] };
  }
  // "Flip a coin. If you win the flip, draw a card. If you lose the flip, …"
  if ((m = /^Flip a coin\. If you (win|lose) the flip, ([^."]+)(?:\. If you (win|lose) the flip, ([^."]+))?$/.exec(body)) && m[1] !== m[3]) {
    const a = partOf(cap(m[2]), ctx), b = m[4] ? partOf(cap(m[4]), a?.target ? { ...ctx, it: 'target' } : ctx) : { do: [] }; // "it": the target (Orcish Captain)
    if (!a || !b) return null;
    const plain = (p) => !p.may && !p.if && !p.target2 && !p.count && p.do.every((e) => !e.mark && !e.ifMarked && !e.ifNotMarked);
    if (!plain(a) || !plain(b) || (a.target && b.target && (a.target !== b.target || a.upTo !== b.upTo))) return null;
    const when = (list, won) => list.map((e) => ({ ...e, ...(won ? { ifMarked: 'won' } : { ifNotMarked: 'won' }) }));
    const { do: _a, ...ta } = a, { do: _b, ...tb } = b;
    return { ...ta, ...tb, do: [{ flipCoin: 'won' }, ...when(a.do, m[1] === 'win'), ...when(b.do, m[3] === 'win')] };
  }
  return bendBody(text, ctx);
}
