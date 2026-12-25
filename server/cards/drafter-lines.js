// Whole lines that are not spells: triggered abilities (triggerOn), static abilities (staticLine), and abilities
// a permanent grants ("Creatures you control have …").
// Part of the oracle-text drafter (cards/drafter.js, which re-exports what other files use); split out of it on 25 Dec 2026.
import { preconGranted } from './drafter-precon.js';
import { blanketSubject } from './drafter-blanket.js';
import { KEYWORDS } from './keywords.js';
import { moreTriggerOn } from './drafter-triggers.js';
import { deckTriggerOn } from './drafter-decks.js';
import { num, filterOf, subjectOf, singularPhrase, COLOR, massFilter, conditionOf, SINGULAR, countPhrase } from './drafter-phrases.js';
import { partOf } from './drafter-sentence.js';
import { activatedLine } from './drafter.js';

// Triggered abilities: the trigger words -> engine events (triggers.js).
export const TRIGGER = /^((?:[A-Z][A-Za-z' ]+ — )?(?:When|Whenever|At) [^,]+), (.+)$/;
const FIXED = {
  'At the beginning of your upkeep': 'yourUpkeep', 'At the beginning of each upkeep': 'eachUpkeep',
  "At the beginning of each opponent's upkeep": 'opponentUpkeep', 'At the beginning of your draw step': 'yourDrawStep', 'Whenever you discard a card': 'youDiscardEach', 'Whenever you cycle or discard a card': 'youDiscardEach', 'Whenever you cycle or discard another card': 'youDiscardEach', "At the beginning of each player's draw step": 'eachDrawStep',
  'At the beginning of your precombat main phase': 'yourPrecombatMain', 'At the beginning of your first main phase': 'yourPrecombatMain',
  'At the beginning of combat on your turn': 'yourCombat', 'At the beginning of each combat': 'eachCombat',
  'At the beginning of your end step': 'yourEndStep', 'At the beginning of each end step': 'eachEndStep', 'At the beginning of the end step': 'eachEndStep',
  'Whenever a land you control enters': 'landYouControlEnters', 'Whenever a land enters the battlefield under your control': 'landYouControlEnters',
  'Whenever you cast a noncreature spell': 'youCastNoncreature', 'Whenever you cast a spell': 'youCast',
  'Whenever an opponent casts a spell': 'opponentCasts',
  'Whenever another creature you control dies': 'creatureYouControlDies',
  'Whenever a player draws a card': 'anyoneDraws', 'Whenever you draw a card': 'youDraw', 'Whenever an opponent draws a card': 'opponentDraws',
  'Whenever you draw your second card each turn': 'youDrawSecond',
  'Whenever you attack': 'youAttack', 'Whenever you gain life': 'youGainLife', 'Whenever you discard one or more cards': 'youDiscard',
  'Whenever one or more creatures you control attack': 'youAttack', 'Whenever you attack with one or more creatures': 'youAttack',
};
const EVENT = { 'leaves the battlefield': 'leaves', enters: 'etb', 'enters the battlefield': 'etb', dies: 'dies', attacks: 'attacks', blocks: 'blocks', 'deals combat damage to a player': 'combatDamagePlayer', 'deals combat damage to a player or planeswalker': 'selfCombatHits', 'deals combat damage to an opponent': 'combatDamagePlayer', 'becomes blocked by a creature': 'blockedBy' }; // you never attack yourself, so an opponent is any player
export function triggerOn(words) { return triggerOn0(words) || moreTriggerOn(words, triggerOn0) || deckTriggerOn(words); }
function triggerOn0(words) {
  const w = words.replace(/^[A-Z][A-Za-z' ]+ — /, '');
  if (FIXED[w]) return [{ on: FIXED[w] }];
  // "Whenever ~ becomes blocked", "Whenever ~ blocks or becomes blocked" (once, at its first blocker: triggers.js)
  // "Whenever this creature deals damage, …" (Exalted Angel), "Whenever enchanted (equipped) creature deals damage, …" (Spirit Link)
  if (/^Whenever (?:~|this (?:creature|land)) deals combat damage to a creature$/.test(w)) return [{ on: 'combatDamageCreature' }];
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) is turned face up$/.test(w)) return [{ on: 'turnedFaceUp' }];
  if (/^Whenever (?:~|this creature) enters or is turned face up$|^When (?:~|this creature) enters or is turned face up$/.test(w)) return [{ on: 'etb' }, { on: 'turnedFaceUp' }];
  if (/^Whenever (?:~|this creature) deals damage$/.test(w)) return [{ on: 'dealsDamage' }];
  if (/^Whenever (?:enchanted|equipped) creature deals damage$/.test(w)) return [{ on: 'attachedDealsDamage' }];
  // "When this creature becomes the target of a spell or ability, sacrifice it." (Gossamer Phantasm, the Illusions)
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) becomes the target of a spell or ability$/.test(w)) return [{ on: 'becomesTarget' }];
  if (/^Whenever you cast a spell that targets (?:~|this (?:creature|permanent))$/.test(w)) return [{ on: 'youCastTargetingSelf' }]; // heroic
  if (/^Whenever a creature dealt damage by (?:~|this creature) this turn dies$/.test(w)) return [{ on: 'damagedBySelfDies' }]; // Sengir Vampire
  { const dp = /^Whenever (?:~|this creature) deals damage to (a player|an opponent)$/.exec(w); if (dp) return [{ on: 'selfHitsPlayer', ...(dp[1] === 'an opponent' && { opponent: true }) }]; } // Abyssal Specter
  { const ap = /^Whenever (?:enchanted|equipped) creature deals damage to (a player|an opponent)$/.exec(w); if (ap) return [{ on: 'attachedHitsPlayer', ...(ap[1] === 'an opponent' && { opponent: true }) }]; } // Curiosity
  { const wa = /^Whenever you attack with (two|three|four|five|\d+) or more creatures$/.exec(w); if (wa) return [{ on: 'youAttack', atLeast: num(wa[1]), filter: 'creature' }]; } // Chivalric Alliance
  { const bb = /^When(?:ever)? (?:~|this creature) (blocks or )?becomes blocked by an? (.+)$/.exec(w); if (bb && bb[2] !== 'creature') { const f = blockFilter(bb[2]); if (f) return [...(bb[1] ? [{ on: 'blocks', blocked: f }] : []), { on: 'blockedBy', blocked: f }]; } } // Cockatrice: "by a non-Wall creature"
  { const bl = /^When(?:ever)? (?:~|this creature) blocks an? (.+)$/.exec(w); if (bl) { const f = filterOf(bl[1]); if (f && /^creature/.test(f)) return [{ on: 'blocks', blocked: f }]; } } // "blocks a creature with flying"
  if (/^When(?:ever)? (?:~|this (?:creature|permanent)) becomes the target of a spell$/.test(w)) return [{ on: 'becomesTargetOfSpell' }];
  // the back face's own trigger: "When this creature transforms into Avacyn, the Purifier"; "enters or transforms into"
  { const tf = /^When(?:ever)? (?:~|this (?:creature|permanent|artifact|enchantment|land|Vehicle)) (enters or )?(?:transforms|converts) into (?:~|[A-Z].*?)( or dies)?$/.exec(w); if (tf && !/ and at the | or at the /.test(w)) return [...(tf[1] ? [{ on: 'etb' }] : []), { on: 'transformsInto' }, ...(tf[2] ? [{ on: 'dies' }] : [])]; }
  { const bt = /^Whenever (?:~|this creature) and at least (one|two|three) other creatures? attack$/.exec(w); if (bt) return [{ on: 'attacks', if: { attackedWith: num(bt[1]) + 1 } }]; } // Battalion
  if (/^Whenever (?:~|this creature) becomes blocked$/.test(w)) return [{ on: 'becomesBlocked' }];
  if (/^Whenever (?:~|this creature) blocks$/.test(w)) return [{ on: 'blocks' }]; // Giant Badger
  if (/^Whenever (?:~|this creature) blocks or becomes blocked$/.test(w)) return [{ on: 'blocks' }, { on: 'becomesBlocked' }];
  if (/^Whenever (?:~|this creature) attacks and isn't blocked$/.test(w)) return [{ on: 'attacksUnblocked' }]; // Crypt Cobra
  if (/^Whenever (?:enchanted|equipped) creature attacks and isn't blocked$/.test(w)) return [{ on: 'attachedAttacksUnblocked' }];
  // "Whenever ~ becomes blocked by a creature" (once per blocker), "Whenever ~ blocks or becomes blocked by a creature" (Ashmouth Hound)
  if (/^Whenever (?:~|this creature) becomes blocked by a creature$/.test(w)) return [{ on: 'blockedBy' }];
  if (/^Whenever (?:~|this creature) blocks or becomes blocked by a creature$/.test(w)) return [{ on: 'blocks' }, { on: 'blockedBy' }];
  // Exalted's own words: "Whenever a creature you control attacks alone"
  if (w === 'Whenever a creature you control attacks alone') return [{ on: 'creatureYouControlAttacks', if: { attackedAlone: true } }];
  // Eerie: "Whenever an enchantment you control enters and whenever you fully unlock a Room": the enchantment
  // half; Rooms are unlocked by hand, so that half is left to the players
  if (/ and whenever you fully unlock a Room$/.test(w)) return triggerOn(w.replace(/ and whenever you fully unlock a Room$/, ''));
  // Counters: "Whenever you put one or more +1/+1 counters on ~", "Whenever one or more -1/-1 counters
  // are put on a creature", "Whenever a +1/+1 counter is put on ~" (once for each batch put together)
  const ct = /^Whenever (?:(you) put one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters on|one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters are put on|an? ((?:[+-]\d\/[+-]\d|[a-z]+) )?counter is put on) (.+)$/.exec(w);
  if (ct) {
    const kind = (ct[2] || ct[3] || ct[4] || '').trim() || null;
    const base = { on: 'countersPut', ...(kind && { kind }), ...(ct[1] && { byYou: true }) };
    if (ct[5] === '~' || ct[5] === 'this creature') return [base];
    const subj = /^(an?|another) /.test(ct[5]) ? subjectOf(ct[5]) : null;
    return subj && subj.who ? [{ ...base, ...subj }] : null;
  }
  // Tokens and sacrifices: "Whenever you create a token", "Whenever you sacrifice a Food",
  // "Whenever you create or sacrifice a token" (Mirkwood Bats)
  if (w === 'Whenever the Ring tempts you') return [{ on: 'ringTempts' }];
  if (w === 'Whenever you complete a dungeon') return [{ on: 'youCompleteDungeon' }];
  if (/^When (?:~|this creature) becomes monstrous$/.test(w)) return [{ on: 'monstrous' }];
  if (w === 'Whenever you create a token' || w === 'Whenever you create one or more tokens') return [{ on: 'youCreateToken' }];
  if (w === 'Whenever you create or sacrifice a token') return [{ on: 'youCreateToken' }, { on: 'youSacrifice', filter: 'permanent.token' }];
  let sx = /^Whenever you sacrifice (?:an?|another) (.+)$/.exec(w);
  if (sx) {
    const f = sx[1] === 'token' ? 'permanent.token' : /^[A-Z][a-z]+$/.test(sx[1]) ? `permanent.${sx[1]}` : filterOf(sx[1]);
    return f ? [{ on: 'youSacrifice', filter: f }] : null;
  }
  // "Whenever ~ attacks for the first time each turn" (Aurelia)
  if (w === 'Whenever ~ attacks for the first time each turn') return [{ on: 'attacks', first: true }];
  // "Whenever one or more other creatures you control enter / die / deal combat damage to a player":
  // once for all of them together (batch)
  let b = /^Whenever one or more (other )?(.+?) (enter|die|deal combat damage to a player|attack)$/.exec(w);
  if (b) {
    const subj = subjectOf(`${b[1] ? 'another' : 'a'} ${singularPhrase(b[2])}`);
    const on = { enter: 'etb', die: 'dies', 'deal combat damage to a player': 'combatDamagePlayer', attack: 'attacks' }[b[3]];
    return subj ? [{ on, ...subj, batch: true, ...(!b[1] && subj.who && !subj.orSelf && { orSelf: 'fits' }) }] : null;
  }
  // "Whenever you cast a creature spell of the chosen type", "Whenever you cast an instant or sorcery spell"
  // Magecraft: "Whenever you cast or copy an instant or sorcery spell" (a copy counts too: Demonstrate, storm)
  // "Whenever one or more cards are put into exile during your turn" (Stonebinder's Familiar): a batch, once per event
  if (w === 'Whenever one or more cards are put into exile during your turn') return [{ on: 'cardsExiledYourTurn', batch: true }];
  if (w === 'Whenever you cast a historic spell') return [{ on: 'youCastSpell', spell: ['spell.historic'] }]; // Teshar
  if (w === 'Whenever you cast or copy an instant or sorcery spell') return [{ on: 'youCastSpell', spell: ['spell.Instant', 'spell.Sorcery'] }, { on: 'youCopySpell', spell: ['spell.Instant', 'spell.Sorcery'] }];
  // "Whenever you cast a spell with mana value 5 or greater" (Radagast), "… a creature spell with mana value 4 or less"
  const mvc = /^Whenever (you cast|an opponent casts|a player casts) an? (?:(creature|noncreature|artifact|enchantment|instant|sorcery) )?spell with mana value (\d+) or (greater|less)$/.exec(w);
  if (mvc) return [{ on: { 'you cast': 'youCastSpell', 'an opponent casts': 'opponentCastSpell', 'a player casts': 'anyoneCastSpell' }[mvc[1]], spell: ['spell', mvc[2] && (mvc[2] === 'noncreature' ? mvc[2] : mvc[2][0].toUpperCase() + mvc[2].slice(1)), `mv${mvc[4] === 'less' ? 'Le' : ''}${mvc[3]}`].filter(Boolean).join('.') }];
  if (w === 'Whenever a player casts a spell') return [{ on: 'anyoneCastSpell', spell: 'spell' }]; // Forgotten Ancient
  // "Whenever an opponent casts their second spell each turn" (Monologue Tax, Mangara)
  const nth = /^Whenever (you cast your|an opponent casts their|a player casts their) (first|second|third) spell each turn$/.exec(w);
  if (nth) return [{ on: { 'you cast your': 'youCastSpell', 'an opponent casts their': 'opponentCastSpell', 'a player casts their': 'anyoneCastSpell' }[nth[1]], spell: 'spell', if: { eventNthSpell: { first: 1, second: 2, third: 3 }[nth[2]] } }];
  const c = /^Whenever (you cast|an opponent casts|a player casts) (?:an? )?(.+?) spell( of the chosen type)?$/.exec(w);
  if (c) {
    const alts = c[2].split(' or ').map((a) => a.split(' '));
    if (!alts.every((ws) => ws.every((x) => /^(artifact|creature|enchantment|instant|sorcery|planeswalker|legendary|noncreature|white|blue|black|red|green|multicolored|monocolored|colorless|[A-Z][a-z]+)$/.test(x)))) return null;
    const on = { 'you cast': 'youCastSpell', 'an opponent casts': 'opponentCastSpell', 'a player casts': 'anyoneCastSpell' }[c[1]];
    const low = /^(noncreature|white|blue|black|red|green|multicolored|monocolored|colorless)$/; // "a multicolored spell" (the Eidolons), "a white spell"
    return [{ on, spell: alts.map((ws) => ['spell', ...ws.map((x) => (low.test(x) ? x : x[0].toUpperCase() + x.slice(1))), ...(c[3] ? ['chosenType'] : [])].join('.')) }];
  }
  if (w === 'When ~ leaves the battlefield') return [{ on: 'leaves' }];
  // Ichor Wellspring: "When ~ enters or is put into a graveyard from the battlefield"
  if (/^When(?:ever)? ~ enters or is put into a graveyard from the battlefield$/.test(w)) return [{ on: 'etb' }, { on: 'putIntoGraveyard' }];
  if (/^When this Aura is put into a graveyard from the battlefield$/.test(w)) return [{ on: 'putIntoGraveyard' }];
  const m = /^When(?:ever)? (.+?) ((?:enters(?: the battlefield)?|dies|attacks|blocks|deals combat damage to (?:a player(?: or planeswalker)?|an opponent)|becomes blocked by a creature)(?: or (?:enters|dies|attacks|blocks))?)$/.exec(w);
  if (!m) return null;
  const ons = m[2].replace('player or planeswalker', 'player§').split(' or ').map((e) => EVENT[e.replace('player§', 'player or planeswalker')]);
  if (ons.some((o) => !o)) return null;
  const subj = subjectOf(m[1]);
  if (!subj) return null;
  return ons.map((on) => ({ on, ...subj }));
}
// The subject of a trigger -> {} (this permanent), { who: 'equipped' }, { who: filter, orSelf? }, or null.
// "green or white creature", "non-Wall creature", "creature with flying" -> a creature filter, or null
function blockFilter(p) {
  const two = /^(white|blue|black|red|green) or (white|blue|black|red|green) creature$/.exec(p);
  const f = two ? `creature.colors${COLOR[two[1]]}${COLOR[two[2]]}` : filterOf(p);
  return f && /^creature\b/.test(f) ? f : null;
}
// Static abilities: anthems and granted keywords, for your creatures or the equipped one.
export const GRANTABLE = '((?:plains|island|swamp|mountain|forest|desert)walk|skulk|fear|intimidate|shadow|horsemanship|wither|infect|cantBlock|attacksEachCombat|unblockable|flying|haste|vigilance|trample|lifelink|deathtouch|reach|menace|first strike|double strike|indestructible|hexproof|shroud|melee|myriad|evolve|prowess|extort|ward \\{\\d+\\})';
// A granted ability in quotes: "Enchanted land has "{T}: Add one mana of any color."", "Sliver creatures you
// control have "Whenever this creature …"", "Equipped creature gets +1/+1 and has "{T}: …"", "All Slivers have
// "{2}: Regenerate this permanent."". A mana ability (grantMana), an activated ability (grantActivated) or a
// triggered one (grantTriggers), on what the subject names; an optional "As long as …" holds it.
const GRANT_SUBJECT = (s) => {
  let m;
  if (s === '~') return 'creature.self';
  if ((m = /^(Enchanted|Equipped) (creature|land|permanent|artifact)$/.exec(s))) return `${m[2]}.${m[1].toLowerCase()}`;
  if ((m = /^All ([A-Z][a-z]+?)s$/.exec(s))) return `permanent.${m[1]}`;
  if ((m = /^([A-Z][a-z]+?)s you control$/.exec(s)) && !/^(Creature|Artifact|Land|Enchantment|Permanent|Token)$/.test(m[1])) return `permanent.you.${m[1]}`;
  const f = massFilter(s) || massFilter(s.replace(/^[a-z]/, (c) => c.toUpperCase()));
  return f && /^(creature|land|artifact|permanent|enchantment)\b/.test(f) ? f : f ? null : blanketSubject(s);
};
function grantedAbility(inner, name) {
  const said = inner.replace(/~/g, 'this creature');
  if (/ This ability triggers only once each turn\.$/.test(inner)) { const g = grantedAbility(inner.replace(/ This ability triggers only once each turn\.$/, ''), name); return g?.grantTriggers ? { grantTriggers: g.grantTriggers.map((t) => ({ ...t, oncePerTurn: true, text: said })) } : null; } // Well Rested
  inner = inner.replace(/\bthis (?:creature|permanent|artifact|land|token|Equipment)\b/g, '~');
  let m;
  if ((m = /^\{T\}: Add (one mana of any colou?r|(?:\{[WUBRGC]\})+)\.$/.exec(inner))) return { grantMana: /^one/.test(m[1]) ? 'any' : m[1].replace(/[{}]/g, '') };
  if ((m = TRIGGER.exec(inner))) {
    const ons = triggerOn(m[1]);
    if (!ons) return null;
    let rest = m[2], cond = null;
    const iff = /^if ([^,]+), (.+)$/.exec(rest);
    if (iff) { cond = conditionOf(iff[1]); if (!cond) return null; rest = iff[2]; }
    const body = rest[0].toUpperCase() + rest.slice(1);
    const part = partOf(body, { it: ons.every((o) => !o.who) ? 'self' : 'eventObject', on: ons.map((o) => o.on) });
    if (!part || (cond && part.if)) return null;
    return { grantTriggers: ons.map((o) => ({ ...o, ...part, ...(cond && { if: cond }), text: said })) };
  }
  const act = activatedLine(inner, name);
  return act ? { grantActivated: { ...act, text: said } } : null;
}
export function grantedLine(line, name) {
  const m = /^(?:[A-Z][a-z]+ — )?(?:As long as ([^,]+), )?(.+?) (?:(gets? [+-]\d+\/[+-]\d+),? and )?(?:has|have) "([^"]+)"$/.exec(line);
  const more = preconGranted(line); // "gets +5/+5 and has first strike, trample, haste, and "Whenever …"" (drafter-precon.js)
  if (more) { const q = grantedLine(more.quoted, name); return q && [...more.base, ...q]; }
  if (!m) return null;
  const filter = GRANT_SUBJECT(m[2]);
  const cond = m[1] ? conditionOf(m[1]) : null;
  if (!filter || (m[1] && !cond)) return null;
  const g = grantedAbility(m[4], name);
  if (!g) return null;
  const out = [{ ...g, filter }];
  const pt = m[3] && /([+-]\d+)\/([+-]\d+)/.exec(m[3]);
  if (pt) out.unshift({ anthem: [Number(pt[1]), Number(pt[2])], filter });
  return cond ? out.map((b) => ({ ...b, if: cond })) : out;
}
export function staticLine(line) {
  // "Each creature assigns combat damage equal to its toughness rather than its power." (Doran), "Each creature you control …"
  // (Belligerent Brontodon), "… with toughness greater than its power …" (Bedrock Tortoise), "… with defender …" (Arcades),
  // "During your turn, each creature …" (Baldin): { assignToughness: { everyone?, yourTurn?, filter? } } (combat.js)
  { const m = /^(During your turn, )?[Ee]ach creature( you control)?( with toughness greater than its power| with defender)? assigns combat damage equal to its toughness rather than its power( and can attack as though it didn't have defender)?\.$/.exec(line);
    if (m) { const filter = m[3] ? (/defender/.test(m[3]) ? 'creature.defender' : 'creature.tougherThanPower') : null;
      return [{ assignToughness: { ...(!m[2] && { everyone: true }), ...(m[1] && { yourTurn: true }), ...(filter && { filter }) } }, ...(m[4] ? [{ grant: ['ignoredefender'], filter: 'creature.you.defender' }] : [])]; } }
  // "… can attack as though it didn't have defender" (Ogre Jailbreaker, Ghalta the Immovable): a grant of ignoreDefender (combat.js),
  // drafted as if it were a keyword the line gives
  if (/can attack as though (?:it|they) didn't have defender/.test(line) && !/\bflying\b/.test(line)) {
    const r = staticLine(line.replace(/can attack as though it didn't have defender/, 'has flying').replace(/can attack as though they didn't have defender/, 'have flying'));
    return r && r.some((b) => (b.grant || []).includes('flying')) ? r.map((b) => (b.grant ? { ...b, grant: b.grant.map((k) => (k === 'flying' ? 'ignoredefender' : k)) } : b)) : null;
  }
  // "Equipped creature gets +10/+10 and loses flying." (Colossus Hammer; layers.js loseKeyword)
  { const m = /^(Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+) and loses ([a-z ]+)\.$/.exec(line); if (m && KEYWORDS[m[4]]) { const filter = `creature.${m[1].toLowerCase()}`; return [{ anthem: [Number(m[2]), Number(m[3])], filter }, { loseKeyword: m[4], filter }]; } }
  // "During your turn, ~ has first strike.": the same as "As long as it's your turn"
  if (/^During your turn, /.test(line)) return staticLine(line.replace(/^During your turn, /, "As long as it's your turn, "));
  // Player hexproof: "You have hexproof." (Metropolis Reformer); Shalai: "You, planeswalkers you control,
  // and other creatures you control have hexproof." (targets.js reads playerHexproof)
  if (line === 'You have hexproof.') return [{ playerHexproof: true }];
  if (line === 'You, planeswalkers you control, and other creatures you control have hexproof.') return [{ playerHexproof: true }, { grant: ['hexproof'], filter: 'planeswalker.you' }, { grant: ['hexproof'], filter: 'creature.you.other' }];
  // Mana auras: "Whenever enchanted land is tapped for mana, its controller adds an additional one mana of
  // any color" (Fertile Ground) / "{G}" (Wild Growth); "Whenever you tap a land for mana, add one mana of any
  // type that land produced." (Mirari's Wake). The auto-payer counts the extra mana (mana.js).
  { const mm = /^Whenever enchanted (?:land|Forest|Plains|Island|Swamp|Mountain) is tapped for mana, its controller adds an additional (one mana of any color|one mana of the chosen color|((?:\{[WUBRGC]\})+))\.$/.exec(line);
    if (mm) return [{ landManaExtra: mm[2] ? mm[2].replace(/[{}]/g, '') : /chosen/.test(mm[1]) ? 'chosen' : 'any', onEnchanted: true }]; }
  if (line === 'Whenever enchanted land is tapped for mana, its controller adds an additional two mana in any combination of colors.') return [{ landManaExtra: 'any2', onEnchanted: true }]; // Market Festival // 'chosen': Utopia Sprawl
  if (line === 'Whenever you tap a land for mana, add one mana of any type that land produced.') return [{ landManaExtra: 'same' }];
  // "Whenever a player taps a land for mana, that player adds one mana of any type that land produced." (Mana Flare),
  // "Whenever you tap a Swamp for mana, add an additional {B}." (Crypt Ghast), "Whenever a Mountain is tapped for mana,
  // its controller adds an additional {R}." (Gauntlet of Might), "Whenever you tap a creature for mana, add an
  // additional {G}." (Badgermole Cub)
  { const LT = '(land|basic land|land creature|creature|(?:Plains|Island|Swamp|Mountain|Forest)(?:, (?:Plains|Island|Swamp|Mountain|Forest))*,? (?:or (?:Plains|Island|Swamp|Mountain|Forest))?|Plains|Island|Swamp|Mountain|Forest)';
    const ADD = '(one mana of any type that (?:land|creature) produced|an additional ((?:\\{[WUBRGC]\\})+)|an additional one mana of any color)';
    const mt = new RegExp(`^Whenever (you tap an?|a player taps an?|an?) ${LT}(?: is tapped)? for mana, (?:add|that player adds|its controller adds) ${ADD}\\.$`).exec(line);
    if (mt && (mt[1] !== 'a' && mt[1] !== 'an' || /is tapped/.test(line))) {
      const kind = mt[2];
      const landType = /^(land|creature|land creature)$/.test(kind) ? null : kind === 'basic land' ? 'basic' : kind.replace(/,? or /g, ', ').split(', ').filter(Boolean).join('|');
      const extra = mt[4] ? mt[4].replace(/[{}]/g, '') : /any color/.test(mt[3]) ? 'any' : 'same';
      return [{ landManaExtra: extra, ...(/creature/.test(kind) && { creatures: true }), ...(kind === 'land creature' && { landCreature: true }), ...(landType && { landType }), ...(!/^you/.test(mt[1]) && { allPlayers: true }) }];
    } }
  // "If you would gain life, you gain twice that much life instead." (Boon Reflection, Rhox Faithmender)
  if (line === 'If you would gain life, you gain twice that much life instead.') return [{ lifeGainDouble: true }];
  let lg;
  if ((lg = /^If you would gain life, you gain that much life plus (\d+) instead\.$/.exec(line))) return [{ lifeGainPlus: Number(lg[1]) }];
  // "~ attacks each combat if able", "Juggernauts you control attack each combat if able"
  let ae = /^~ attacks each (?:combat|turn) if able\.$/.exec(line);
  if (ae) return [{ grant: ['attacksEachCombat'], filter: 'creature.self' }];
  if ((ae = /^(Other )?([A-Z][a-z]+)(?: creatures)? you control attack each combat if able\.$/.exec(line)) && !/^(Creatures|Artifacts|Tokens)$/.test(ae[2])) return [{ grant: ['attacksEachCombat'], filter: ['creature', 'you', ae[1] ? 'other' : null, SINGULAR(ae[2])].filter(Boolean).join('.') }];
  // "As long as you have an enduring story, creatures you control get +1/+1.": any static below, with a condition
  const al = /^As long as ([^,]+), (?!~ )(.+)$/.exec(line);
  if (al) {
    const cond = conditionOf(al[1]);
    const inner = cond && staticLine(al[2][0].toUpperCase() + al[2].slice(1));
    if (inner) return inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond }));
  }
  // Bruenor, Kíli: "You may pay {0} rather than pay the equip cost of the first equip ability you activate each turn."
  if (/^You may pay \{0\} rather than pay the equip cost of the first equip ability you activate each turn\.$/.test(line)) return [{ freeEquip: 'first' }];
  // "Artifacts and creatures you control have ward {1}." (Thorin), "Beasts and Birds you control have ward {1}."
  // (Radagast: either type), "Commanders you control have ward {2}." (Codsworth)
  const two = /^(Other )?(Artifacts|Creatures|Enchantments|Lands|Planeswalkers|[A-Z][a-z]+) and (artifacts|creatures|enchantments|lands|planeswalkers|[A-Z][a-z]+) you control (have .+?)\.$/.exec(line);
  if (two) {
    const KINDS = { Artifacts: 'artifact', Creatures: 'creature', Enchantments: 'enchantment', Lands: 'land', Planeswalkers: 'planeswalker' };
    const other = two[1] ? '.other' : '';
    if (/^[a-z]/.test(two[3])) two[3] = two[3][0].toUpperCase() + two[3].slice(1);
    if (KINDS[two[2]] && KINDS[two[3]]) return staticBits([two[4]], `${KINDS[two[2]]}|${KINDS[two[3]]}.you${other}`);
    if (!KINDS[two[2]] && !KINDS[two[3]]) return staticBits([two[4]], `permanent.you${other}.${SINGULAR(two[2])}/${SINGULAR(two[3])}`);
    return null;
  }
  const cmd = /^Commanders you control (have .+?)\.$/.exec(line);
  if (cmd) return staticBits([cmd[1]], 'permanent.you.commander');
  // Hardened Scales, Branching Evolution: "If one or more +1/+1 counters would be put on a creature you
  // control, that many plus one (twice that many) +1/+1 counters are put on it instead."
  const hs = /^If one or more ((?:[+-]\d\/[+-]\d|[a-z]+) )?counters would be put on (an? |another )(.+?), (that many plus one|twice that many) (?:[+-]\d\/[+-]\d |[a-z]+ )?counters are put on (?:it|that permanent|that creature) instead\.$/.exec(line);
  if (hs) {
    const alts = hs[3].replace(/ you control$/, '').split(' or ');
    const f = alts.map((a) => (a === 'permanent' ? 'permanent.you' : filterOf(`${a} you control`))).filter(Boolean);
    if (f.length !== alts.length) return null;
    const filter = (f.length > 1 ? `${f.map((x) => x.split('.')[0]).join('|')}.you` : f[0]) + (hs[2] === 'another ' ? '.other' : '');
    return [{ counterMore: { ...(hs[1] && { kind: hs[1].trim() }), ...(hs[4] === 'twice that many' ? { double: true } : { plus: 1 }) }, filter }];
  }
  // Pacifism and friends: "Enchanted creature can't attack or block", "… doesn't untap during its controller's untap step"
  const pac = /^Enchanted (creature|permanent|land|artifact) (can't attack or block|can't attack|can't block|doesn't untap during its controller's untap step)(?:, and (?:it )?(can't block|doesn't untap during its controller's untap step|its activated abilities can't be activated))?\.$/.exec(line);
  if (pac) {
    const G = { "can't attack or block": ['cantAttack', 'cantBlock'], "can't attack": ['cantAttack'], "can't block": ['cantBlock'], "doesn't untap during its controller's untap step": ['doesntUntap'], "its activated abilities can't be activated": ['noActivate'] };
    return [{ grant: [...G[pac[2]], ...(pac[3] ? G[pac[3]] : [])], filter: `${pac[1]}.enchanted` }];
  }
  // "~ gets +1/+0 for each other creature you control", "Equipped creature gets +1/+1 for each artifact you control"
  // "Each creature you control gets +2/+0 for each Equipment attached to it." (Bruenor: counted per creature)
  const fe = /^(~|Equipped creature|Enchanted creature|(?:Other )?[Cc]reatures you control|Each (?:other )?creature you control) gets? ([+-]\d+)\/([+-]\d+) for each (.+)\.$/.exec(line);
  if (fe && countPhrase(fe[4])) {
    const c = countPhrase(fe[4]);
    const filter = fe[1] === '~' ? 'creature.self' : /^Equipped/.test(fe[1]) ? 'creature.equipped' : /^Enchanted/.test(fe[1]) ? 'creature.enchanted' : /^(Other|Each other)/.test(fe[1]) ? 'creature.you.other' : 'creature.you';
    return [{ anthem: [{ forEach: c, times: Number(fe[2]) }, { forEach: c, times: Number(fe[3]) }], filter }];
  }
  // "~ gets +2/+2 as long as you control a Dragon", "As long as it's your turn, ~ has first strike", "~ can't block"
  let q = /^(?:As long as ([^,]+), )?~ (gets [+-]\d+\/[+-]\d+|has .+?|can't block|can't be blocked)(?: and (has .+?|can't block|can't be blocked))?(?: as long as (.+?))?\.$/.exec(line);
  if (q && !(q[1] && q[4])) {
    const cond = q[1] || q[4] ? conditionOf(q[1] || q[4]) : null;
    if ((q[1] || q[4]) && !cond) return null;
    const bits = staticBits([q[2], q[3]].map((b) => b && (b === "can't block" ? 'has cantBlock' : b === "can't be blocked" ? 'has unblockable' : b.replace(/^gets/, 'get'))), 'creature.self');
    return bits && bits.map((b) => (cond ? { ...b, if: cond } : b));
  }
  // An Aura's or Equipment's creature, several things at once: "Enchanted creature gets +2/+2, has flying
  // and first strike, and is an Angel in addition to its other types", "… gets +1/+1 and is goaded",
  // "… gets +1/+1 for each enchantment you control and has first strike"
  const at = /^(Equipped|Enchanted) creature (.+)\.$/.exec(line);
  if (at) { const r = attachedBits(at[2], `creature.${at[1].toLowerCase()}`); if (r) return r; }
  // "Creatures you control of the chosen type get +1/+1", "Each other creature you control of the chosen type gets +1/+1"
  let ct = /^(Other |Each other )?[Cc]reatures? you control of the chosen type (gets? [+-]\d+\/[+-]\d+|ha(?:ve|s) .+?)(?: and (ha(?:ve|s) .+?))?\.$/.exec(line);
  if (ct) return staticBits([ct[2], ct[3]], ['creature', 'you', ct[1] ? 'other' : null, 'chosenType'].filter(Boolean).join('.'));
  // "Other Elves you control get +1/+1", "Goblins you control have haste"
  let p = /^(Other )?([A-Z][a-z]+) you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (p && !/^(Creatures|Artifacts|Lands|Enchantments|Permanents|Tokens)$/.test(p[2])) return staticBits([p[3], p[4]], ['creature', 'you', p[1] ? 'other' : null, SINGULAR(p[2])].filter(Boolean).join('.'));
  let m = /^All ([A-Z][a-z]+) creatures (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m && !COLOR[m[1].toLowerCase()]) return staticBits([m[2], m[3]], `creature.${m[1]}`);
  m = /^(Other )?[Cc]reatures you control with (flying|haste|vigilance|trample|lifelink|deathtouch|reach|menace|first strike|defender) (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m) return staticBits([m[3], m[4]], ['creature', 'you', m[1] ? 'other' : null, m[2]].filter(Boolean).join('.'));
  m = /^(Other )?(?:([A-Z][a-z]+|enchanted|equipped|artifact|enchantment|legendary|nontoken|token|attacking|blocking|tapped|untapped|white|blue|black|red|green) )?[Cc]reatures you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line);
  if (m?.[2]) m[2] = m[2][0].toUpperCase() + m[2].slice(1);
  let filter;
  // "Attacking creatures you control get +1/+0" (Goblin Oriflamme), "Tapped creatures you control …", "Creature tokens …"
  if (m && m[2] && /^(Nontoken|Token|Attacking|Blocking|Tapped|Untapped)$/.test(m[2])) m[2] = m[2].toLowerCase();
  else if (m && m[2] && /^(Commander|Nonlegendary)$/.test(m[2])) return null;
  if (m && m[2] && /^(Enchanted|Equipped)$/.test(m[2])) m[2] = m[2] === 'Enchanted' ? 'isEnchanted' : 'isEquipped'; // Syr Armont
  if (m) filter = ['creature', 'you', m[1] ? 'other' : null, m[2] && !COLOR[m[2].toLowerCase()] ? m[2] : m[2] ? m[2].toLowerCase() : null].filter(Boolean).join('.');
  else if ((m = /^()()(Equipped|Enchanted) creature (gets [+-]\d+\/[+-]\d+|has .+?)(?: and (has .+?))?\.$/.exec(line))) { filter = `creature.${m[3].toLowerCase()}`; m = [m[0], m[1], m[2], m[4], m[5]]; }
  else return null;
  return staticBits([m[3], m[4]], filter);
}
function attachedBits(pred, filter) {
  const bits = pred.split(/,? (?:and )?(?=(?:gets|has|is|can't|attacks) )/);
  const out = [];
  for (const bit of bits) {
    let k;
    if ((k = /^gets ([+-]\d+)\/([+-]\d+)$/.exec(bit))) out.push({ anthem: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^gets ([+-]\d+)\/([+-]\d+) for each (.+)$/.exec(bit)) && countPhrase(k[3])) out.push({ anthem: [{ forEach: countPhrase(k[3]), times: Number(k[1]) }, { forEach: countPhrase(k[3]), times: Number(k[2]) }], filter });
    else if ((k = /^has base power and toughness (\d+)\/(\d+)$/.exec(bit))) out.push({ basePt: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^has (.+)$/.exec(bit))) {
      const kws = k[1].split(/, and |, | and /);
      if (!kws.every((w) => new RegExp(`^${GRANTABLE}$`).test(w) || /^ward \{\d+\}$/.test(w))) return null;
      out.push({ grant: kws, filter });
    }
    else if (bit === "can't block") out.push({ grant: ['cantBlock'], filter });
    else if (bit === "can't be blocked") out.push({ grant: ['unblockable'], filter });
    else if (bit === 'attacks each combat if able') out.push({ grant: ['attacksEachCombat'], filter });
    else if (bit === 'is goaded') out.push({ goad: true, filter });
    else if ((k = /^is an? ([A-Z][a-z]+) in addition to its other types$/.exec(bit))) out.push({ addSubtype: k[1], filter });
    else return null;
  }
  return out.length ? out : null;
}
export function staticBits(bits, filter) {
  const out = [];
  for (const bit of bits.filter(Boolean)) {
    let k;
    if ((k = /^gets? ([+-]\d+)\/([+-]\d+)$/.exec(bit))) out.push({ anthem: [Number(k[1]), Number(k[2])], filter });
    else if ((k = new RegExp(`^(?:have|has) ${GRANTABLE}(?:(?:,| and|, and) ${GRANTABLE})?$`).exec(bit))) out.push({ grant: [k[1], k[2]].filter(Boolean), filter });
    else return null;
  }
  return out;
}
