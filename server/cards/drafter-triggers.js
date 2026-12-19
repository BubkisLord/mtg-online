// Triggered-ability templates (card automation, lane B: Dec 2026). Fallbacks the drafter (drafter.js)
// calls when its own patterns don't read a trigger: more trigger words (triggerOn), more intervening
// "if"s (conditionOf), more sentences (sentence) and more trigger bodies (the whole text after the
// comma). Nothing here runs for a line the drafter already reads, so no card that drafts today changes.
// The engine side of these triggers is in game/triggers-more.js.
import { subjectOf, partOf } from './drafter.js';

// A line as the drafter should read it. Oxford-comma lists in a cast trigger ("Whenever you cast an
// instant, sorcery, or Wizard spell, …", Sram's "an Aura, Equipment, or Vehicle spell") become "or"
// lists, so the comma that ends the trigger words is the right one.
export function normalizeTriggerLine(line) {
  return line.replace(/^((?:[A-Z][A-Za-z' ]+ — )?Whenever (?:you cast|an opponent casts|a player casts) an? )((?:[A-Za-z]+, )+)(?:or )([A-Za-z]+) spell,/,
    (_, head, list, last) => `${head}${list.split(', ').filter(Boolean).join(' or ')} or ${last} spell,`);
}

// The step triggers the drafter's table doesn't name
const STEPS = {
  "At the beginning of each player's upkeep": 'eachUpkeep',
  "At the beginning of each player's end step": 'eachEndStep',
  'At the beginning of each of your postcombat main phases': 'yourPostcombatMain',
  'At the beginning of your postcombat main phase': 'yourPostcombatMain',
  'At the beginning of your second main phase': 'yourPostcombatMain',
};

// Trigger words -> [{ on, who?, … }] or null.
export function moreTriggerOn(words, triggerOn) {
  const w = words.replace(/^[A-Z][A-Za-z' ]+ — /, ''); // an ability word (Enrage, Pack tactics)
  if (STEPS[w]) return [{ on: STEPS[w] }];
  // Enrage: "Whenever ~ is dealt damage"; "Whenever a Dinosaur you control is dealt damage"; "Whenever
  // equipped creature is dealt damage" (the event's n is how much: "that much", "that many")
  let m = /^Whenever (.+?) is dealt damage$/.exec(w);
  if (m) { const s = subjectOf(m[1].replace(/^this creature$/, '~')); return s ? [{ on: 'dealtDamage', ...s }] : null; }
  // "Whenever you cast a spell from anywhere other than your hand" (Vega)
  if (w === 'Whenever you cast a spell from anywhere other than your hand') return [{ on: 'youCast', if: { eventNotFrom: 'hand' } }];
  if (w === 'Whenever an opponent discards a card') return [{ on: 'opponentDiscards' }];
  // "Whenever a creature you control becomes blocked", "Whenever another Goblin you control becomes blocked"
  if ((m = /^Whenever (an?|another) (.+?) becomes blocked$/.exec(w))) { const s = subjectOf(`${m[1]} ${m[2]}`); return s?.who ? [{ on: 'becomesBlocked', ...s }] : null; }
  // "Whenever a token you control leaves the battlefield" (read from how it was)
  if ((m = /^Whenever (an?|another) (.+?) leaves the battlefield$/.exec(w))) { const s = subjectOf(`${m[1]} ${m[2]}`); return s?.who ? [{ on: 'leaves', ...s }] : null; }
  // a subject with "with a +1/+1 counter on it" (Tenured Inkcaster), "without flying" (Luminous Broodmoth)
  if ((m = /^(Whenever (?:an?|another) .+?) with an? \+1\/\+1 counter on it( .+)$/.exec(w))) return withQual(triggerOn(m[1] + m[2]), 'withPlusCounter');
  if ((m = /^(Whenever (?:an?|another) .+?) without flying( .+)$/.exec(w))) return withQual(triggerOn(m[1] + m[2]), 'nonflying');
  return null;
}
function withQual(ons, q) {
  if (!ons || !ons.every((o) => o.who && !['equipped', 'enchanted'].includes(o.who))) return null;
  return ons.map((o) => ({ ...o, who: o.who.replace(/(\.other)?$/, `.${q}$1`) }));
}

// An intervening "if" -> a condition (game/triggers-more.js checkMore), or null.
export function moreCondition(s) {
  let m;
  // "When ~ dies, if it had a +1/+1 counter on it, …" (as it last was)
  if ((m = /^(?:it|that creature) had an? (\+1\/\+1|[a-z]+) counter on it$/.exec(s))) return { eventHadCounter: m[1] };
  // "When ~ dies, if its power was 3 or greater, …" (as it last was)
  if ((m = /^its power was (\d+) or greater$/.exec(s))) return { eventPowerAtLeast: Number(m[1]) };
  // "When ~ enters, if mana from a Treasure was spent to cast it, …" (Hired Hexblade)
  if (/^mana from a Treasure was spent to cast (?:it|~)$/.test(s)) return { selfTreasureMana: true };
  // Pack tactics: "if you attacked with creatures with total power 6 or greater this combat"
  if ((m = /^you attacked with creatures with total power (\d+) or greater this combat$/.exec(s))) return { attackPowerAtLeast: Number(m[1]) };
  return null;
}

// A recipient the drafter's recipient() doesn't read -> { to } or null.
export function moreRecipient(p) {
  // "Elf creatures get +2/+2 until end of turn" (Gempalm Strider): every creature of that type
  // "attacking creatures get +1/+0 until end of turn" (Targ Nar)
  let m = /^(?:all |each )?(other )?attacking creatures$/i.exec(p);
  if (m) return { to: `all:creature.attacking${m[1] ? '.other' : ''}` };
  if ((m = /^(?!(?:Attacking|Blocking|Tapped|Untapped|Other|Token|Nontoken|Legendary|White|Blue|Black|Red|Green)\b)([A-Z][a-z]+) creatures$/.exec(p))) return { to: `all:creature.${m[1]}` };
  return null;
}

// One sentence the drafter's sentence() doesn't read -> { effects, target? } or null.
export function moreSentence(s, ctx = {}) {

  // Frost Trickster: "That creature doesn't untap during its controller's next untap step."
  if (/^(?:that creature|it|that permanent) doesn't untap during its controller's next untap step$/i.test(s) && ['target', 'self', 'eventObject'].includes(ctx.it ?? 'self')) return { effects: [{ skipNextUntap: true, to: ctx.it ?? 'self' }] };
  return null;
}

// "that many" / "that much": the trigger's amount (event n: damage dealt, cards discarded), read as a
// sentinel number and turned into { forEach: 'eventN' } after the sentence is read.
const THAT = 7779;
function withEventN(v) {
  if (v === THAT) return { forEach: 'eventN', times: 1 };
  if (typeof v === 'string') { if (v.includes(String(THAT))) throw new Error('that many in text'); return v; }
  if (Array.isArray(v)) return v.map(withEventN);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withEventN(x)]));
  return v;
}

// "You may …" with no target: asked as it resolves (game/effects-triggers.js mayDo), the rest only on a yes.
// (The drafter's own untargeted "may" parts always happen; this lane's ask.)
function asked(part, what) {
  if (!part) return null;
  if (part.target) return part; // a targeted "may": its targets are chosen or not as it triggers
  if (part.do.some((e) => e.mark || e.ifMarked)) return null;
  const { may, ...rest } = part;
  return { ...rest, do: [{ mayDo: what, mark: 'may' }, ...rest.do.map((e) => ({ ...e, ifMarked: 'may' }))] };
}

// A trigger's body the drafter doesn't read -> a part { do, target?, may? } or null.
export function morePart(body, ctx = {}) {
  // a loot: "you may draw a card. If you do, discard a card." (Murder of Crows, Riddlesmith)
  if (/^You may draw a card\. If you do, discard a card\.?$/i.test(body)) return asked(partOf('Draw a card, then discard a card', ctx), 'draw a card, then discard a card');
  // "you may return it to its owner's hand" about the creature a trigger watched (Grazilaxx)
  if (ctx.it === 'eventObject' && /^You may return (?:it|that creature) to its owner's hand\.?$/i.test(body)) return asked({ do: [{ toHand: true, to: 'eventObject' }] }, "return it to its owner's hand");
  if (/\bthat (?:many|much)\b/.test(body)) {
    const p = partOf(body.replace(/\bthat (?:many|much)\b/g, String(THAT)), ctx);
    if (!p) return null;
    try { return withEventN(p); } catch { return null; }
  }
  return null;
}

// "When you cycle this card, …" -> the script's `cycled` part (game/triggers.js adds it to the cycling ability).
export function cycledLine(line) {
  const m = /^When you cycle (?:this card|~), (.+)$/.exec(line);
  if (!m || /\bX\b/.test(m[1])) return null;
  const part = partOf(m[1][0].toUpperCase() + m[1].slice(1));
  if (!part || part.may || part.target2 || part.count) return null;
  return { ...(part.target && { target: part.target, ...(part.upTo && { upTo: part.upTo }) }), text: line, do: part.do };
}

