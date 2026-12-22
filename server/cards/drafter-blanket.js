// The drafter, blanket abilities: statics about everything of a kind ("All creatures have haste", "White creatures get
// +1/+1", "Creatures without flying can't attack", "Islands don't untap …", "Activated abilities of artifacts can't be
// activated"), and the counts and conditions that ability words name (Domain, Descend, Corrupted, Celebration).
// Asked last: only for lines the other drafters don't read.
import { massFilter, SINGULAR, conditionOf, countPhrase, staticLine } from './drafter.js';

const N = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const num = (w) => N[w] || (/^\d+$/.test(w) ? Number(w) : null);
const MANA = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
const LAND = /^(Plains|Islands?|Swamps?|Mountains?|Forests?|Deserts?|Gates?|Caves?)$/;
const THINGS = /^(Treasure|Clue|Food|Blood|Map|Equipment|Vehicle|Aura|Saga|Shrine|Powerstone|Rune|Curse|Fortification|Case|Room)s?$/;
const KEYWORDS = new Set(['flying', 'haste', 'vigilance', 'trample', 'lifelink', 'deathtouch', 'reach', 'menace', 'first strike', 'double strike', 'indestructible', 'hexproof', 'shroud', 'defender', 'skulk',
  'fear', 'intimidate', 'shadow', 'horsemanship', 'wither', 'infect', 'prowess', 'melee', 'myriad', 'evolve', 'extort', 'plainswalk', 'islandwalk', 'swampwalk', 'mountainwalk', 'forestwalk', 'desertwalk']);
const fixWord = { Colored: 'colored' };

// "All creatures", "Other white creatures you control", "Slivers", "Nonbasic lands", "Each creature with power 4 or
// greater your opponents control" -> a filter over the battlefield, or null
export function blanketSubject(phrase) {
  let p = phrase.trim(), other = false, singular = false, m;
  if (/^Commander creatures you own$/.test(p)) return 'creature.commander.youOwn'; // Backgrounds
  if ((m = /^(All|Each) (?=.)/i.exec(p))) { singular = /each/i.test(m[1]); p = p.slice(m[0].length); }
  if (/^other /i.test(p)) { other = true; p = p.slice(6); }
  if (/^(?:you|they|it|players?|opponents?|creatures? blocking .*)$/i.test(p) || /^the /i.test(p) || /\b(target|token named|named|that|enchanted|equipped|chosen color|owns?)\b/i.test(p) || / and\/or |,/.test(p)) return null;
  p = p.replace(/^(.+?) (with(?:out)? .+?) (you control|you don't control|your opponents control)$/, '$1 $3 $2');
  let quals = [];
  if ((m = /^(.+?) with an? \+1\/\+1 counters? on (?:it|them)$/.exec(p))) { p = m[1]; quals.push('withPlusCounter'); }
  if ((m = /^(.+?) with \+1\/\+1 counters on them$/.exec(p))) { p = m[1]; quals.push('withPlusCounter'); }
  if (singular) p = p.replace(/^(.*?)\b([A-Za-z]+)( you control| you don't control| your opponents control| of the chosen type| with.*|)$/, (x, a, w, z) => (/s$/.test(w) && w !== 'Plains' ? x : `${a}${w}s${z}`));
  // a lone subtype: "Slivers", "Islands your opponents control", "Treasures you control"
  if ((m = /^((?:[a-z]+ )*)([A-Z][a-z]+)( .+|)$/.exec(p)) && !/^(Creature|Artifact|Enchantment|Land|Permanent|Planeswalker|Token)s?$/.test(m[2]) && !/^ [a-z]*(?:creatures|artifacts|lands|tokens|permanents)\b/.test(m[3]) && /^( you control| you don't control| your opponents control| of the chosen type| with.*|)*$/.test(m[3])) {
    const t = SINGULAR(m[2]);
    const kind = LAND.test(m[2]) ? 'lands' : THINGS.test(m[2]) ? 'permanents' : 'creatures';
    p = `${m[1]}${t} ${kind}${m[3]}`;
  }
  let f = massFilter(p) || massFilter(p[0].toLowerCase() + p.slice(1));
  if (!f) return null;
  f = f.split('.').map((w) => fixWord[w] || w).join('.');
  if (!/^(creature|artifact|enchantment|land|permanent|planeswalker)\b/.test(f)) return null;
  return [f, ...quals, ...(other ? ['other'] : [])].join('.');
}
// What such a line says of them -> [statics]: "get +1/+1 and have flying", "can't block", "attack each combat if able"
export function blanketBits(pred, filter) {
  const out = [];
  for (const bit of pred.replace(/,? and (?=(?:gets?|ha(?:ve|s)|can't|attacks?|are|is|don't|doesn't) )/g, '\u0001').split('\u0001')) {
    let k;
    if ((k = /^gets? ([+-]\d+)\/([+-]\d+)$/.exec(bit))) out.push({ anthem: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^gets? ([+-]\d+)\/([+-]\d+) for each (.+)$/.exec(bit)) && countPhrase(k[3]) && !/\b(it|its|them|they)\b/.test(k[3])) out.push({ anthem: [{ forEach: countPhrase(k[3]), times: Number(k[1]) }, { forEach: countPhrase(k[3]), times: Number(k[2]) }], filter });
    else if ((k = /^ha(?:ve|s) base power and toughness (\d+)\/(\d+)$/.exec(bit))) out.push({ basePt: [Number(k[1]), Number(k[2])], filter });
    else if ((k = /^ha(?:ve|s) (.+)$/.exec(bit))) {
      const from = /^protection from (white|blue|black|red|green|creatures|artifacts|everything)$/.exec(k[1]);
      const kws = from ? [k[1]] : k[1].split(/, and |, | and /);
      if (!from && !kws.every((w) => KEYWORDS.has(w) || /^ward \{\d+\}$/.test(w))) return null;
      out.push({ grant: kws, filter });
    }
    else if (/^can't attack or block$/.test(bit)) out.push({ grant: ['cantAttack', 'cantBlock'], filter });
    else if (/^can't attack$/.test(bit)) out.push({ grant: ['cantAttack'], filter });
    else if (/^can't block$/.test(bit)) out.push({ grant: ['cantBlock'], filter });
    else if (/^can't be blocked$/.test(bit)) out.push({ grant: ['unblockable'], filter });
    else if (/^attacks? each combat if able$/.test(bit)) out.push({ grant: ['attacksEachCombat'], filter });
    else if (/^(?:are|is) goaded$/.test(bit)) out.push({ goad: true, filter });
    else if (/^(?:don't|doesn't) untap during (?:their controllers'|their controller's|its controller's|your) untap steps?$/.test(bit)) out.push({ grant: ['doesntUntap'], filter });
    else return null;
  }
  return out.length ? out : null;
}
const VERB = '(?:gets? [+-]|ha(?:ve|s) (?!")|can\'t (?:attack|block|be blocked$)|attacks? each|(?:are|is) goaded|do(?:n\'t|esn\'t) untap)';

// A blanket static line -> [statics] or null
export function blanketStatic(line) {
  let m;
  const s = line.replace(/\.$/, '');
  if (/["“]/.test(s)) return null;
  if ((m = /^As long as (.+?), (.+)$/.exec(s))) { const c = conditionOf(m[1]), b = c && blanketStatic(`${m[2][0].toUpperCase()}${m[2].slice(1)}.`); return b && b.every((x) => !x.if) ? b.map((x) => ({ ...x, if: c })) : null; }
  if ((m = /^During (?:your turn|turns other than yours), (.+)$/.exec(s))) { const b = blanketStatic(`${m[1][0].toUpperCase()}${m[1].slice(1)}.`); return b && b.every((x) => !x.if) ? b.map((x) => ({ ...x, if: /^During your/.test(s) ? { yourTurn: true } : { ability: { notYourTurn: true } } })) : null; }
  if ((m = /^(.+) as long as (.+)$/.exec(s))) { const c = conditionOf(m[2]), b = c && blanketStatic(`${m[1]}.`); return b && b.every((x) => !x.if) ? b.map((x) => ({ ...x, if: c })) : null; }
  if ((m = /^Activated abilities of (.+?) can't be activated$/.exec(s))) {
    const kinds = m[1].replace(/, and |, | and /g, '|').split('|');
    const fs = kinds.map((k) => blanketSubject(k[0].toUpperCase() + k.slice(1)));
    return fs.every(Boolean) ? fs.map((filter) => ({ grant: ['noActivate'], filter })) : null;
  }
  // "Each land is a Swamp in addition to its other land types" (Urborg): the type, and its mana
  if ((m = /^(?:Each land|All lands|Lands)( you control)? (?:is|are) (?:an? )?(Plains|Island|Swamp|Mountain|Forest)s? in addition to (?:its|their) other (?:land )?types$/.exec(s))) {
    const filter = m[1] ? 'land.you' : 'land';
    return [{ addSubtype: m[2], filter }, { grantMana: MANA[m[2]], filter }];
  }
  // "Nonbasic lands are Mountains" (Blood Moon), "Enchanted land is an Island" (Spreading Seas): that and nothing else (layers.js)
  if ((m = /^(Nonbasic lands|All (?:Plains|Islands|Swamps|Mountains|Forests)|Enchanted land) (?:is|are) (?:an? )?(Plains|Island|Swamp|Mountain|Forest)s?$/.exec(s))) {
    const filter = m[1] === 'Enchanted land' ? 'land.enchanted' : blanketSubject(m[1]);
    // by its printed type, or the Mountain that became a Plains would no longer be one of "All Mountains"
    const was = filter?.replace(/^land\.(Plains|Island|Swamp|Mountain|Forest)$/, 'land.was$1');
    return filter && [{ landBecomes: m[2], filter: was }, { grantMana: MANA[m[2]], filter: was }];
  }
  // the Archetypes: "Creatures your opponents control lose flying and can't have or gain flying"
  if ((m = /^(.+?) loses? (.+?) and can't have or gain (.+)$/.exec(s)) && m[2] === m[3] && KEYWORDS.has(m[2])) { const f = blanketSubject(m[1]); return f && [{ strip: [m[2]], filter: f }]; }
  if (s === 'You have shroud') return [{ playerShroud: true }];
  if (/^Spells you control can't be countered$/.test(s)) return [{ uncounterableSpells: { all: true } }];
  if (/^Spells can't be countered$/.test(s)) return [{ uncounterableSpells: { all: true, anyone: true } }];
  if ((m = /^(Creature|Artifact|Enchantment|Instant|Sorcery|Planeswalker|Legendary) spells can't be countered$/.exec(s))) return [{ uncounterableSpells: { types: [m[1]], anyone: true } }];
  if ((m = /^(White|Blue|Black|Red|Green) spells can't be countered$/.exec(s))) return [{ uncounterableSpells: { color: { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' }[m[1]], anyone: true } }];
  // "Artifacts, creatures, and lands your opponents control enter tapped" (Frozen Aether, Imposing Sovereign's kin)
  if ((m = /^(.+?) your opponents control enter tapped$/.exec(s))) {
    const fs = m[1].replace(/, and |, | and /g, '|').split('|').map((k) => blanketSubject(k[0].toUpperCase() + k.slice(1)));
    return fs.every(Boolean) ? fs.map((f) => ({ opponentsEnterTapped: f })) : null;
  }
  if ((m = new RegExp(`^(.+?) (${VERB}.*)$`).exec(s))) {
    const f = blanketSubject(m[1]), bits = f && blanketBits(m[2], f);
    if (bits) return bits;
  }
  // two subjects: "~ gets +2/+2 and creatures you control have vigilance" (Angelic Field Marshal)
  if ((m = /^(.+?) and ((?:other |each other )?(?:creatures|artifacts|permanents|lands|[A-Z][a-z]+s)\b.*)$/.exec(s))) {
    const read = (x) => staticLine(`${x[0].toUpperCase()}${x.slice(1)}.`) || blanketStatic(`${x[0].toUpperCase()}${x.slice(1)}.`);
    const a = !/ (?:with|of|target)$/.test(m[1]) && read(m[1].replace(/^~/, '~')), b = a && read(m[2]);
    if (a && b) return [...a, ...b];
  }
  return null;
}

// "for each basic land type among lands you control", "permanent cards in your graveyard" -> a count, or null
export function blanketCount(p) {
  if (/^basic land types? among lands you control$/.test(p)) return 'ability:domain';
  if (/^permanent cards? in your graveyard$/.test(p)) return 'card.yourGraveyard.permanentCard';
  return null;
}
// Corrupted, Celebration -> a condition (abilities.js abilityIf), or null
export function blanketCondition(s) {
  let m;
  if ((m = /^an opponent has (\w+) or more poison counters$/.exec(s)) && num(m[1])) return { ability: { opponentPoison: num(m[1]) } };
  if ((m = /^(\w+) or more nonland permanents entered (?:the battlefield )?under your control this turn$/.exec(s)) && num(m[1])) return { ability: { nonlandEntered: num(m[1]) } };
  if (/^you control no creatures$/.test(s)) return { controlNone: 'creature.you' };
  return null;
}
