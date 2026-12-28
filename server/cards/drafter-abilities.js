// The drafter's activated abilities and static effects (lane C of the card work): lines the main
// drafter (drafter.js) doesn't read yet, written as templates that cover many cards worded slightly
// differently. drafter.js asks abilityLine() for a permanent's line before it gives up on it, and
// abilitySentence() for one sentence of an effect before its own templates.
//
// Engine pieces for what these produce are in game/abilities.js.
import { handCards, staticLine, staticBits, activatedLine, sentence, partOf, filterOf, massFilter, countPhrase, conditionOf, SINGULAR, targetPhrase } from './drafter.js';

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMW[String(w).toLowerCase()]);
const COLORS = /^(White|Blue|Black|Red|Green|Colorless|Multicolored)$/;
const NOT_TYPE = /^(Creatures|Artifacts|Enchantments|Lands|Permanents|Tokens|Other|Each|All|Nontoken|Token)$/;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// "~ is equipped", "~ is monstrous", "equipped creature is legendary": the source (or what it's
// attached to) is something, as a condition ({ ability: { selfIs | attachedIs: qual } }, abilities.js)
const SELF_IS = { equipped: 'isEquipped', enchanted: 'isEnchanted', monstrous: 'monstrous', renowned: 'renowned', attacking: 'attacking', blocking: 'blocking', untapped: 'untapped', tapped: 'tapped', legendary: 'Legendary' };

// More conditions than drafter.js conditionOf knows: "you have 30 or more life", "you've cast a
// creature spell this turn", "you have at least 7 life more than your starting life total".
// (conditionOf in drafter.js asks this too; `inside` stops it asking back.)
let inside = 0;
export function abilityCondition(s) {
  if (inside) return null;
  inside++;
  try { return abilityCondition0(s); } finally { inside--; }
}
function abilityCondition0(s) {
  let m;
  if ((m = /^you have (\d+) or more life$/.exec(s))) return { lifeAtLeast: Number(m[1]) };
  if ((m = /^you control (\w+) or more lands with the same name$/.exec(s)) && num(m[1])) return { ability: { sameNameLands: num(m[1]) } }; // Endless Atlas
  if ((m = /^you control (\w+) or more (snow|legendary|basic|colorless|multicolored|tapped|untapped) permanents$/.exec(s)) && num(m[1])) return { ability: { controlCount: { filter: `permanent.you.${{ snow: 'Snow', legendary: 'Legendary', basic: 'basic' }[m[2]] || m[2]}`, n: num(m[1]) } } }; // Blizzard Brawl
  if (/^an opponent controls more lands than you$/.test(s)) return { ability: { opponentMoreLands: true } }; // Gift of Estates
  if (/^defending player controls more lands than you$/.test(s)) return { ability: { defenderMoreLands: true } }; // Aerial Surveyor
  if (/^you've cast a creature spell this turn$/.test(s)) return { ability: { castCreature: true } };
  if ((m = /^(?:~|it|this (?:creature|artifact|enchantment|land|permanent|Vehicle)) is (equipped|enchanted|monstrous|renowned|attacking|blocking|untapped|tapped)$/.exec(s))) return { ability: { selfIs: SELF_IS[m[1]] } };
  if ((m = /^(?:it|~|this [a-z]+) has no ([a-z]+|[+-]\d\/[+-]\d) counters on it$/i.exec(s))) return { selfCounters: { kind: m[1], atMost: 0 } }; // Thing in the Ice
  if ((m = /^(?:there are (\w+) or more ([a-z]+|[+-]\d\/[+-]\d) counters on (?:it|~|this [a-z]+)|(?:it|this [a-z]+) has (\w+) or more ([a-z]+|[+-]\d\/[+-]\d) counters on it)$/i.exec(s)) && num(m[1] || m[3])) return { selfCounters: { kind: m[2] || m[4], n: num(m[1] || m[3]) } };
  if ((m = /^you have at least (\d+) life more than your starting life total$/.exec(s))) return { ability: { lifeAboveStart: Number(m[1]) } };
  if ((m = /^you have (\d+) or less life$/.exec(s))) return { ability: { yourLifeAtMost: Number(m[1]) } }; // Arguel's Blood Fast
  if ((m = /^~ has (\w+) or more ([a-z]+) counters on it$/.exec(s)) && num(m[1])) return { selfCounters: { kind: m[2], n: num(m[1]) } };
  if (/^you control three or more creatures with different powers$/.test(s)) return 'coven';
  if ((m = /^there are (\w+) or more card types among cards in your graveyard$/.exec(s)) && num(m[1])) return { ability: { graveyardTypes: num(m[1]) } };
  if (/^it's your upkeep$/.test(s)) return { ability: { yourStep: 'upkeep' } };
  if (/^you have the city's blessing$/.test(s)) return { cityBlessing: true }; // ascend
  if ((m = /^there's an? ([A-Z][a-z]+) card in your graveyard$/.exec(s))) return { ability: { graveyardHas: m[1] } }; // First-Time Flyer
  if ((m = /^you've drawn (\w+) or more cards this turn$/.exec(s)) && num(m[1])) return { ability: { drawnAtLeast: num(m[1]) } }; // June
  if ((m = /^an opponent has (\d+) or less life$/.exec(s))) return { ability: { opponentLifeAtMost: Number(m[1]) } };
  const plain = conditionOf(s); // (`inside` keeps conditionOf from asking here again)
  if (plain) return plain;
  // "you have 30 or more life and an opponent has 10 or less life" (Blood Baron of Vizkopa): both
  const both = / and /.test(s) && s.split(' and ');
  if (both && both.length === 2) { const a = abilityCondition0(both[0]), b = abilityCondition0(both[1]); if (a && b) return [a, b]; }
  return null;
}

// A static line -> [static abilities] or null.
export function abilityStatic(line) {
  // "Each other Vampire you control enters with an additional +1/+1 counter on it." (also under "As long as …": Vampire Socialite)
  { const ew = /^Each other ([A-Z][a-z]+) you control enters with an additional \+1\/\+1 counter on it\.$/.exec(line); if (ew) return [{ entersWith: { '+1/+1': 1 }, filter: `creature.you.${ew[1]}.other` }]; }
  // "You may have this creature assign its combat damage as though it weren't blocked." (Thorn Elemental), "Enchanted
  // creature's controller may have it assign …" (Indomitable Might): combat.js deals it all to the player
  if (/^You may have (?:~|this creature) assign its combat damage as though it weren't blocked\.$/.test(line)) return [{ assignUnblocked: true, filter: 'creature.self' }];
  if (/^Creatures you control with trample have "You may have this creature assign its combat damage as though it weren't blocked\."$/.test(line)) return [{ assignUnblocked: true, filter: 'creature.you.trample' }]; // Proud Wildbonder
  if (/^Enchanted creature's controller may have it assign its combat damage as though it weren't blocked\.$/.test(line)) return [{ assignUnblocked: true, filter: 'creature.enchanted' }];
  let m;
  // "This creature doesn't untap during your untap step." (Lurking Roper, Goblin Sharpshooter)
  if (/^(?:~|This (?:creature|artifact|land|permanent)) doesn't untap during your untap step\.$/.test(line)) return [{ grant: ['doesntUntap'], filter: 'permanent.self' }];
  // "Creatures you control can't be blocked except by legendary creatures." (Midnight Pathlighter), "Slivers can't be
  // blocked except by Slivers." (Shifting Sliver), "This creature can't be blocked except by artifact creatures and/or
  // red creatures." (Skirk Shaman): combat.js asks abilities.js blockRestriction
  if ((m = /^(Creatures you control|Other creatures you control|([A-Z][a-z]+)s(?: you control)?|~|This creature) can't be blocked except by (.+)\.$/.exec(line))) {
    const who = /^Creatures you control$/.test(m[1]) ? 'creature.you' : /^Other creatures/.test(m[1]) ? 'creature.you.other' : m[2] ? `creature.${SINGULAR(m[2]) === m[2] ? m[2] : m[2]}${/ you control$/.test(m[1]) ? '.you' : ''}` : 'creature.self';
    const by = blockerList(m[3]);
    if (!by || (m[2] && /^(Creature|Other)$/.test(m[2]))) return null;
    return [{ blockOnlyBy: by, filter: who, why: `can be blocked only by ${m[3]}` }];
  }
  // "This creature can't be blocked as long as defending player controls the most creatures or is tied for the most." (Hooded Horror)
  if (/^(?:This creature|~) can't be blocked as long as defending player controls the most creatures or is tied for the most\.$/.test(line)) return [{ blockerCant: 'creature', filter: 'creature.self', ifDefenderMost: true, why: "can't be blocked while its defender has the most creatures" }];
  if (line === "Players can't gain life.") return [{ playersCantGainLife: true }]; // Everlasting Torment, Erebos's Titan's kin
  if (line === "You can't gain life.") return [{ youCantGainLife: true }];
  if (line === "Your opponents can't gain life.") return [{ opponentsCantGainLife: true }];
  // "As long as equipped creature is a Human, it gets an additional +1/+1." (Silver-Inlaid Dagger)
  if ((m = /^As long as (equipped|enchanted) creature is an? ([A-Z][a-z]+), it gets an additional ([+-]\d+)\/([+-]\d+)\.$/.exec(line))) return [{ anthem: [Number(m[3]), Number(m[4])], filter: `creature.${m[1]}.${m[2]}` }];
  // "This creature can't be blocked as long as defending player controls an artifact." (Neurok Spy, Bouncing Beebles)
  if ((m = /^(?:This creature|~) can't be blocked as long as defending player controls an? (.+?)\.$/.exec(line))) { const f = /^[A-Z][a-z]+$/.test(m[1]) ? `permanent.${m[1]}` : filterOf(m[1]); if (f) return [{ blockerCant: 'creature', filter: 'creature.self', ifDefenderControls: f, why: `can't be blocked while its defender controls ${/^[aeiou]/i.test(m[1]) ? 'an' : 'a'} ${m[1]}` }]; }
  // "This creature can't be blocked by artifact creatures." (Argothian Pixies), "… by Walls." (Juggernaut), "… by creatures
  // with flying.": a blocker of that kind can't block it
  if ((m = /^(?:This creature|~) can't be blocked by (.+?)\.$/.exec(line)) && !/power|more than|except/.test(m[1])) {
    const f = m[1] === 'Oxen' ? 'creature.Ox' : /^[A-Z][a-z]+s$/.test(m[1]) ? `creature.${SINGULAR(m[1])}` : filterOf(m[1].replace(/s\b(?= with|$)/, '').replace(/^creatures$/, 'creature'));
    if (f && /^creature/.test(f)) return [{ blockerCant: f, filter: 'creature.self', why: `can't be blocked by ${m[1]}` }];
  }
  // "Creatures your opponents control without flying or reach can't block creatures with power 2 or less." (Sidar Kondo)
  if ((m = /^Creatures your opponents control without flying or reach can't block creatures with power (\d+) or less\.$/.exec(line))) return [{ blockerCant: 'creature.notYou.nonflying.nonreach', filter: `creature.powerLe${m[1]}`, why: `can't be blocked by creatures without flying or reach (power ${m[1]} or less)` }];
  // "Nontoken creatures you control have riot." (Rhythm of the Wild): the choice as each enters (triggers.js)
  if ((m = /^(Nontoken creatures|Creatures|Other creatures) you control have riot\.$/.exec(line))) return [{ grantRiot: m[1] === 'Nontoken creatures' ? 'creature.you.nontoken' : m[1] === 'Other creatures' ? 'creature.you.other' : 'creature.you' }];
  // "This creature enters with a +1/+1 counter on it for each Zombie card in your graveyard." (Diregraf Colossus)
  if ((m = /^(?:~|This (?:creature|artifact|enchantment)) enters with an? (\+1\/\+1|[a-z]+) counter on it for each (.+)\.$/.exec(line))) { const c = countPhrase(m[2]); return c ? { script: { entersWith: { [m[1]]: { forEach: c } } } } : null; }
  // "Enchanted permanent is a Treasure artifact with "{T}, Sacrifice this artifact: Add one mana of any color," and it
  // loses all other abilities." (Minimus Containment); "Enchanted permanent is a colorless land with "{T}: Add {C}"
  // and loses all other card types and abilities." (Imprisoned in the Moon)
  if (/^Enchanted permanent is a Treasure artifact with "\{T\}, Sacrifice (?:this artifact|~): Add one mana of any color," and it loses all other abilities\.$/.test(line)) return [{ loseAbilities: true, filter: 'permanent.enchanted' }, { setType: 'Artifact', filter: 'permanent.enchanted' }, { setSubtype: 'Treasure', filter: 'permanent.enchanted' }, { grantManaSac: 'any', filter: 'permanent.enchanted' }];
  if (/^Enchanted permanent is a colorless land with "\{T\}: Add \{C\}" and loses all other card types and abilities\.$/.test(line)) return [{ loseAbilities: true, filter: 'permanent.enchanted' }, { setType: 'Land', filter: 'permanent.enchanted' }, { setColors: [], filter: 'permanent.enchanted' }, { grantMana: 'C', filter: 'permanent.enchanted' }];
  // "Other creatures you control enter with an additional +1/+1 counter on them for each mana from a Treasure spent to cast them." (Kalain; zones.js)
  if (/^Other creatures you control enter with an additional \+1\/\+1 counter on them for each mana from a Treasure spent to cast them\.$/.test(line)) return [{ entersWith: { '+1/+1': 'treasureMana' }, filter: 'creature.you.other' }];
  // "Angel spells and Human spells you cast cost {1} less to cast for each +1/+1 counter on ~." (Herald of War)
  if ((m = /^([A-Z][a-z]+) spells(?: and ([A-Z][a-z]+) spells)? you cast cost \{(\d)\} less to cast for each (.+)\.$/.exec(line))) { const c = countPhrase(m[4]); return c ? [{ costLess: { forEach: c, times: Number(m[3]) }, spells: m[2] ? `${m[1]}|${m[2]}` : m[1] }] : null; }
  // Ascend: the engine gives the city's blessing itself (triggers.js cityBlessing); the line needs nothing more
  if (line === 'Ascend') return [];
  // "Other Elf creatures get +1/+1", "Sliver creatures have shroud", "All Slivers have shroud": everyone's
  if ((m = /^(Other |All )?([A-Z][a-z]+)(?: creatures|s) (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line)) && !COLORS.test(m[2]) && !/^Non(?:white|blue|black|red|green)$/.test(m[2]) && !NOT_TYPE.test(m[2]) && !/^(Creature|Artifact|Enchantment|Land|Commander)$/.test(m[2]) && !/ you control /.test(line)) {
    if (m[1] === 'All ' && / creatures /.test(line)) return null;
    return staticBits([m[3], m[4]], ['creature', SINGULAR(m[2]), m[1] === 'Other ' ? 'other' : null].filter(Boolean).join('.'));
  }
  // "Equipped Warriors you control have double strike." (Kor Blademaster)
  if ((m = /^(Equipped|Enchanted) ([A-Z][a-z]+) you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line))) return staticBits([m[3], m[4]], `creature.you.${SINGULAR(m[2])}.${m[1] === 'Equipped' ? 'isEquipped' : 'isEnchanted'}`);
  // "Each creature you control with a +1/+1 counter on it has menace", "Creatures you control with +1/+1
  // counters on them have trample", "… with counters on them …"
  if ((m = /^(?:Each (other )?creature you control with an? (\+1\/\+1 )?counter on it (has|gets [+-]\d+\/[+-]\d+) ?(.*?)|(Other )?[Cc]reatures you control with (\+1\/\+1 )?counters on them (have|get [+-]\d+\/[+-]\d+) ?(.*?))\.$/.exec(line))) {
    const other = m[1] || m[5], plus = m[2] || m[6];
    const verb = (m[3] || m[7]).replace(/^has$/, 'have').replace(/^gets/, 'get');
    const rest = m[4] ?? m[8];
    const bits = /^(have|get)/.test(verb) && verb === 'have' ? [`have ${rest}`] : [verb, ...(rest ? [rest.replace(/^and /, '')] : [])];
    return staticBits(bits.map((b) => b.replace(/^has /, 'have ')), ['creature', 'you', other ? 'other' : null, plus ? 'withPlusCounter' : 'withCounter'].filter(Boolean).join('.'));
  }
  // "Commander creatures you control get +1/+1 and have haste." (Bloodsworn Steward)
  if ((m = /^Commander creatures you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line))) return staticBits([m[1], m[2]], 'creature.you.commander');
  // "Zombie tokens you control have flying", "Clues you control have …": tokens of a type
  if ((m = /^([A-Z][a-z]+) tokens you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line))) return staticBits([m[2], m[3]], `creature.you.token.${SINGULAR(m[1])}`);
  // "Skeletons you control and other Zombies you control get +1/+1 and have deathtouch." (Death Baron)
  if ((m = /^([A-Z][a-z]+) you control and (other )?([A-Z][a-z]+) you control (get [+-]\d+\/[+-]\d+|have .+?)(?: and (have .+?))?\.$/.exec(line))) {
    const a = staticBits([m[4], m[5]], `creature.you.${SINGULAR(m[1])}`);
    const b = staticBits([m[4], m[5]], `creature.you.${SINGULAR(m[3])}.non${SINGULAR(m[1])}${m[2] ? '.other' : ''}`);
    return a && b ? [...a, ...b] : null;
  }
  // "As long as ~ is equipped, it has haste", "As long as ~ is monstrous, it has hexproof and indestructible",
  // "This creature gets +2/+2 as long as you have 30 or more life"
  if ((m = /^As long as ([^,]+), (?:it|~) (gets [+-]\d+\/[+-]\d+|has .+?)(?: and (has .+?))?\.$/.exec(line))) {
    const cond = abilityCondition(m[1]);
    const inner = cond && staticLine(`~ ${m[2]}${m[3] ? ` and ${m[3]}` : ''}.`);
    if (inner) return inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond }));
  }
  if ((m = /^~ (gets [+-]\d+\/[+-]\d+|has [^.]+?|can't be blocked|can't block)(?: and (has .+?))? as long as (.+)\.$/.exec(line))) {
    const cond = abilityCondition(m[3]);
    const inner = cond && staticLine(`~ ${m[1]}${m[2] ? ` and ${m[2]}` : ''}.`);
    return inner ? inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond })) : null;
  }
  // "As long as you have at least 7 life more than your starting life total, creatures you control get +2/+2."
  if ((m = /^As long as ([^,]+), (.+)$/.exec(line)) && !/^(it|~) /.test(m[2])) {
    const cond = abilityCondition(m[1]);
    const inner = cond && (staticLine(cap(m[2])) || abilityStatic(cap(m[2])));
    if (inner && !inner.script) return inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond }));
  }
  // "As long as equipped creature is legendary, it has hexproof." (Champion's Helm)
  if ((m = /^As long as (equipped|enchanted) creature is (legendary|attacking|tapped|untapped), it (has .+?|gets [+-]\d+\/[+-]\d+)\.$/.exec(line))) return staticBits([m[3].replace(/^has/, 'have').replace(/^gets/, 'get')], `creature.${m[1]}.${SELF_IS[m[2]]}`);
  // "Equipped creature can't be blocked as long as its power is 2 or less." (Thieves' Tools)
  if ((m = /^(Equipped|Enchanted) creature can't be blocked as long as its power is (\d+) or less\.$/.exec(line))) return [{ grant: ['unblockable'], filter: `creature.${m[1].toLowerCase()}.powerLe${m[2]}` }];
  // "Aura and Equipment spells you cast cost {1} less to cast", "Klingon spells and Warrior spells you cast …"
  if ((m = /^([A-Z][a-z]+)(?: spells)? and ([A-Z][a-z]+) spells you cast cost \{(\d)\} less to cast\.$/.exec(line))) return [{ costLess: Number(m[3]), spells: `${m[1]}|${m[2]}` }];
  // "You may cast Aura and Equipment spells as though they had flash", "… historic spells …", "… creature spells …"
  if ((m = /^You may cast ([A-Za-z]+)(?: and ([A-Za-z]+))? spells as though they had flash\.$/.exec(line))) {
    const w = [m[1], m[2]].filter(Boolean).map((x) => (x === 'historic' ? 'Legendary|Artifact|Saga' : cap(x)));
    if (!w.every((x) => /^[A-Z][A-Za-z|]+$/.test(x))) return null;
    return [{ flashFor: w.join('|') }];
  }
  // "Untap all permanents you control during each other player's untap step." (Seedborn Muse),
  // "Untap all creatures you control …" (Drumbellower), "Untap ~ during each other player's untap step." (Endbringer)
  if ((m = /^Untap (all (permanents|creatures|artifacts|lands) you control|~|this (?:creature|artifact|permanent)) during each other player's untap step\.$/.exec(line))) return [{ untapOthersSteps: !m[2] ? 'self' : `${{ permanents: 'permanent', creatures: 'creature', artifacts: 'artifact', lands: 'land' }[m[2]]}.you` }];
  // "Creatures your opponents control enter tapped." (Kinjalli's Sunwing), "Artifacts and creatures your opponents control enter tapped."
  if ((m = /^(Creatures|Artifacts|Lands|Permanents|Nonland permanents|Artifacts and creatures|Creatures and nonbasic lands) your opponents control enter tapped\.$/.exec(line))) {
    const f = { Creatures: 'creature', Artifacts: 'artifact', Lands: 'land', Permanents: 'permanent', 'Nonland permanents': 'permanent.nonland', 'Artifacts and creatures': 'artifact|creature', 'Creatures and nonbasic lands': null }[m[1]];
    return f ? [{ opponentsEnterTapped: f }] : null;
  }
  // "Activated abilities of creatures your opponents control can't be activated." (Linvala, Keeper of Silence)
  if ((m = /^Activated abilities of (creatures|artifacts|artifacts and creatures|nonland permanents) your opponents control can't be activated\.$/.exec(line))) return [{ grant: ['noActivate'], filter: `${{ creatures: 'creature', artifacts: 'artifact', 'artifacts and creatures': 'artifact|creature', 'nonland permanents': 'permanent.nonland' }[m[1]]}.notYou` }];
  // "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to
  // activate unless they're mana abilities." (Tithe Taker; mana.js, triggers.js abilityManaCost)
  if ((m = /^During your turn, spells your opponents cast cost \{(\d)\} more to cast and abilities your opponents activate cost \{(\d)\} more to activate unless they're mana abilities\.$/.exec(line))) return [{ taxOpponentSpells: { spells: '', n: Number(m[1]), yourTurn: true } }, { taxOpponentAbilities: Number(m[2]), yourTurn: true }];
  // "Your opponents can't cast spells during your turn." (Dragonlord Dromoka)
  if (line === "Your opponents can't cast spells during your turn.") return [{ opponentsNoCastYourTurn: true }];
  // "Each player can't cast more than one spell each turn." (Arcane Laboratory): mana.js asks abilities.js castBlocked
  if ((m = /^Each player can't cast more than (one|two) spells? each turn\.$/.exec(line))) return [{ spellsPerTurn: m[1] === 'one' ? 1 : 2 }];
  // "Skip your draw step." (Damia, Sage of Stone): turns.js
  if (line === 'Skip your draw step.') return [{ skipDraw: true }];
  // "Creatures your opponents control get -1/-0." (Cumber Stone)
  // "Noncreature spells cost {1} more to cast." (Thalia), "Artifact and enchantment spells your opponents cast cost {2} more
  // to cast." (Aura of Silence), "Spells your opponents cast cost {1} more", "Red spells cost {2} more" is by colour: not here
  if ((m = /^(noncreature |(?:(?:artifact|creature|enchantment|instant|sorcery|planeswalker)(?:,? (?:and|or) (?:artifact|creature|enchantment|instant|sorcery|planeswalker))* )?)spells (your opponents cast )?cost \{(\d)\} more to cast\.$/i.exec(line))) {
    const kinds = /^noncreature$/i.test(m[1].trim()) ? '!Creature' : m[1].trim().split(/,? (?:and|or) /).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('|');
    return [m[2] ? { taxOpponentSpells: { spells: kinds, n: Number(m[3]) } } : { taxAllSpells: { spells: kinds, n: Number(m[3]) } }];
  }
  if ((m = /^Spells your opponents cast that target (?:this creature|~) cost \{(\d)\} more to cast\.$/.exec(line))) return [{ taxTargetingSelf: Number(m[1]) }]; // Icefall Regent
  // "Red creatures get +1/+1." (Gauntlet of Might), "Nonblack creatures get -1/-1." (Ascendant Evincar): everyone's
  if ((m = /^(Other )?((?:Non)?(?:white|blue|black|red|green)) creatures get ([+-]\d+)\/([+-]\d+)\.$/i.exec(line))) return [{ anthem: [Number(m[3]), Number(m[4])], filter: `creature.${m[2].toLowerCase()}${m[1] ? '.other' : ''}` }];
  if ((m = /^Creatures your opponents control get ([+-]\d+)\/([+-]\d+)\.$/.exec(line))) return [{ anthem: [Number(m[1]), Number(m[2])], filter: 'creature.notYou' }];
  // "You control enchanted creature." (Mind Control, Control Magic): as the Aura enters, its controller takes the creature
  // for as long as they control the Aura (zones.js setController's link: it goes back when the Aura leaves or changes hands)
  if (/^You control enchanted (creature|permanent|artifact|land)\.$/.test(line)) return { triggers: [{ on: 'etb', do: [{ gainControl: 'source', to: 'attached' }], text: 'You control enchanted creature.' }] };
  // "This creature can block only creatures with flying." (Ascending Aven): combat.js cantBlock
  if (/^(?:~|This creature) can block only creatures with flying\.$/.test(line)) return [{ grant: ['blockOnlyFlyers'], filter: 'creature.self' }];
  // "This creature can't be blocked by more than one creature." (Charging Rhino): combat.js declareBlockers
  if ((m = /^~ can't be blocked by more than (one|two) creatures?\.$/.exec(line))) return [{ maxBlockedBy: m[1] === 'one' ? 1 : 2, filter: 'creature.self' }];
  // "This creature can't attack unless defending player controls an Island." (Dandân): combat.js cantAttack
  if ((m = /^~ can't attack unless defending player controls an? ([A-Z][a-z]+)\.$/.exec(line))) return { script: { attackUnlessDefender: { filter: `permanent.${m[1]}`, label: `${/^[AEIOU]/.test(m[1]) ? 'an' : 'a'} ${m[1]}` } } };
  // "This creature can't attack unless you've cast a creature spell this turn." (Goblin Cohort)
  if ((m = /^~ can't (attack|block|attack or block) unless (.+)\.$/.exec(line))) {
    const cond = abilityCondition(m[2]) || (/^you control (\w+) or more lands$/.test(m[2]) && conditionOf(m[2]));
    if (!cond) return null;
    return [{ grant: m[1] === 'attack or block' ? ['cantAttack', 'cantBlock'] : [m[1] === 'attack' ? 'cantAttack' : 'cantBlock'], filter: 'creature.self', if: { ability: { not: cond } } }];
  }
  // "Enchanted creature can't be the target of spells or abilities your opponents control." (Shielding Plax)
  if ((m = /^(Equipped|Enchanted) creature can't be the target of spells or abilities your opponents control\.$/.exec(line))) return [{ grant: ['hexproof'], filter: `creature.${m[1].toLowerCase()}` }];
  // "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard." (Crackling Drake)
  if ((m = /^~'s (power and toughness are each|power is) equal to the total number of (.+)\.$/.exec(line)) && countPhrase(m[2])) return { script: { cdaPt: { count: countPhrase(m[2]), ...(/^power is/.test(m[1]) && { powerOnly: true }) } } };
  // "Artifacts you control have shroud", "Lands you control have hexproof": a kind other than creatures
  if ((m = /^(Artifacts|Enchantments|Lands|Permanents|Artifact creatures) you control (have .+?)\.$/.exec(line)) && !/ as long as /.test(line)) return staticBits([m[2]], `${{ Artifacts: 'artifact', Enchantments: 'enchantment', Lands: 'land', Permanents: 'permanent', 'Artifact creatures': 'creature.artifact' }[m[1]]}.you`);
  // "Equipment you control have equip {0}" (Puresteel Paladin, with metalcraft's "as long as" read below)
  if (line === 'Equipment you control have equip {0}.') return [{ equipFree: true }];
  // "Enchanted creature gets -2/-2. It gets -5/-5 instead as long as you've completed a dungeon." (Precipitous Drop)
  if ((m = /^(Enchanted|Equipped) creature gets ([+-]\d+)\/([+-]\d+)\. It gets ([+-]\d+)\/([+-]\d+) instead as long as (.+)\.$/.exec(line))) {
    const cond = abilityCondition(m[6]);
    if (!cond) return null;
    const filter = `creature.${m[1].toLowerCase()}`;
    return [{ anthem: [Number(m[2]), Number(m[3])], filter, if: { ability: { not: cond } } }, { anthem: [Number(m[4]), Number(m[5])], filter, if: cond }];
  }
  // "Other Elf creatures you control get +1/+1 for each +1/+1 counter on ~" (Joraga Warcaller)
  if ((m = /^(Other )?([A-Z][a-z]+)(?: creatures|s) you control get ([+-]\d+)\/([+-]\d+) for each (.+)\.$/.exec(line)) && countPhrase(m[5]) && !/^(Creature|Artifact|Land|Enchantment|Token|Permanent)$/.test(m[2])) {
    const c = countPhrase(m[5]);
    return [{ anthem: [{ forEach: c, times: Number(m[3]) }, { forEach: c, times: Number(m[4]) }], filter: ['creature', 'you', m[1] ? 'other' : null, SINGULAR(m[2])].filter(Boolean).join('.') }];
  }
  // "Creatures you control get +X/+X, where X is the number of cards you've drawn this turn." (Knowledge Is Power)
  if ((m = /^(.+?) (gets?) \+X\/\+(X|0), where X is (?:the number of )?(.+)\.$/.exec(line)) && countPhrase(m[4])) {
    const c = countPhrase(m[4]);
    const inner = staticLine(`${m[1]} ${m[2]} +1/+1.`);
    if (!inner || inner.length !== 1 || !inner[0].anthem) return null;
    return [{ ...inner[0], anthem: [{ forEach: c, times: 1 }, m[3] === 'X' ? { forEach: c, times: 1 } : 0] }];
  }
  // "Enchanted creature loses all abilities and is a green Elk creature with base power and toughness 3/3." (Kenrith's Transformation)
  if ((m = /^Enchanted creature loses all abilities and is an? ((?:white|blue|black|red|green|colorless)(?: and (?:white|blue|black|red|green))?) ([A-Z][a-z]+) creature with base power and toughness (\d+)\/(\d+)\.$/.exec(line))) {
    const C = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    const colors = m[1] === 'colorless' ? [] : m[1].split(' and ').map((c) => C[c]);
    return [{ loseAbilities: true }, { basePt: [Number(m[3]), Number(m[4])], filter: 'creature.enchanted' }, { setSubtype: m[2], filter: 'creature.enchanted' }, { setColors: colors, filter: 'creature.enchanted' }];
  }
  // "Creatures you control with power or toughness 1 or less can't be blocked." (Tetsuko Umezawa)
  if ((m = /^Creatures you control with power or toughness (\d+) or less can't be blocked\.$/.exec(line))) return [{ grant: ['unblockable'], filter: `creature.you.ptLe${m[1]}` }];
  // "This spell costs {1} less to cast for each attacking creature you control" (Embercleave), "… for each
  // attacking creature" (Ancient Stone Idol), "… for each creature in your party" (Journey to Oblivion)
  if ((m = /^This spell costs \{1\} less to cast for each (attacking creature you control|attacking creature|creature in your party)\.$/.exec(line))) return { script: { costLess: { 'attacking creature you control': 'perAttackingYou', 'attacking creature': 'perAttacking', 'creature in your party': 'perParty' }[m[1]] } };
  // "This spell costs {1} less to cast for each creature card in your graveyard." (Ghoultree, Hollow Marauder): any count
  if ((m = /^This spell costs \{(\d)\} less to cast for each (.+)\.$/.exec(line)) && countPhrase(m[2])) return { script: { costLess: { forEach: countPhrase(m[2]), times: Number(m[1]) } } };
  // "Creature spells you control can't be countered" (Rhythm of the Wild), "Green spells …", "Creature and enchantment spells …"
  if ((m = /^([A-Z][a-z]+)(?: and ([a-z]+))? spells you control can't be countered\.$/.exec(line))) {
    const C = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' };
    if (C[m[1]] && !m[2]) return [{ uncounterableSpells: { color: C[m[1]] } }];
    if (C[m[1]]) return null;
    return [{ uncounterableSpells: { types: [m[1], ...(m[2] ? [cap(m[2])] : [])] } }];
  }
  // "You can't lose the game and your opponents can't win the game." (Platinum Angel)
  if (line === "You can't lose the game and your opponents can't win the game.") return [{ cantLoseGame: true }];
  // Token replacements: "If one or more tokens would be created, twice that many …" (Primal Vigor: everyone's),
  // "If two or more tokens would be created under your control, twice that many …" (Adrix and Nev),
  // "… instead create those tokens plus an additional Treasure token." (Xorn), "… instead create one of each." (Academy Manufactor)
  if (line === 'If one or more tokens would be created, twice that many of those tokens are created instead.') return [{ tokensTwiceAll: true }];
  // Doubling Season, Anointed Procession, Parallel Lives: "If an effect would create one or more tokens under your control, it creates twice that many …"
  if (/^If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead\.$/.test(line)) return [{ doubleTokens: true }];
  if (/^If an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead\.$/.test(line)) return [{ counterMore: { double: true }, filter: 'permanent.you' }];
  if (line === 'If two or more tokens would be created under your control, twice that many of those tokens are created instead.') return [{ tokensTwiceMin: 2 }];
  if (line === 'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.') return [{ treasurePlusOne: true }];
  if (line === 'If you would create a Clue, Food, or Treasure token, instead create one of each.') return [{ clueFoodTreasure: true }];
  // "<anything a static reads> as long as <condition>." (Indomitable Archangel, Puresteel Paladin)
  if ((m = /^(.+?) as long as (.+)\.$/.exec(line)) && !/^(As long as|~ )/.test(line)) {
    const cond = abilityCondition(m[2]);
    const inner = cond && (staticLine(`${m[1]}.`) || abilityStatic(`${m[1]}.`));
    if (inner && !inner.script) return inner.map((b) => ({ ...b, if: b.if ? [b.if, cond] : cond }));
  }
  return null;
}

// "{T}, Sacrifice another creature or a Treasure", "Sacrifice an artifact or creature": a sacrifice
// cost of either kind -> the filter, or null.
function sacrificeEither(a, b, another) {
  const one = (w) => { const k = { creature: 'Creature', artifact: 'Artifact', enchantment: 'Enchantment', land: 'Land', planeswalker: 'Planeswalker' }[w]; return k || (/^[A-Z][a-z]+$/.test(w) ? w : null); };
  const x = one(a), y = one(b);
  return x && y ? `permanent.you.${x}/${y}${another ? '.other' : ''}` : null;
}

// An activated ability line drafter.js doesn't read -> the ability def, or null.
export function abilityActivated(line, name) {
  let m, extra = {};
  let l = line.replace(/Sacrifice this (Aura|Equipment|Saga|Fortification)(?=[,:])/, 'Sacrifice ~'); // Wolfwillow Haven
  // A named ability word before a cost: "Astral Projection — {1}{W}: …" (Robe of Stars); exhaust and boast are read below
  if ((m = /^([A-Z][A-Za-z' ]+) — (?=\{)/.exec(l)) && !/^(Exhaust|Boast|Channel|Forecast)$/.test(m[1])) l = l.slice(m[0].length);
  // "{6}, Roll a d8: Monstrosity X, where X is the result." (Clay Golem): the roll is part of paying, then the effect
  if ((m = /^((?:\{[^}]+\})+), Roll a d(\d+): Monstrosity X, where X is the result\.$/.exec(l))) return { cost: m[1], text: line.replace(/~/g, name), do: [{ rollDie: Number(m[2]) }, { monstrosity: 'lastRoll' }] };
  // "Pay 10 life: Untap all lands you control." (Beledros Witherbloom): life alone as the cost
  const pl = /^Pay (\d+) life: (.+?)( Activate only once each turn\.)?$/.exec(l);
  if (pl) {
    const part = partOf(pl[2].replace(/\bthis creature\b/gi, '~'));
    return part && !part.may ? { cost: '', lifeCost: Number(pl[1]), ...part, ...(pl[3] && { oncePerTurn: true }), ...extra, text: line.replace(/~/g, name) } : null;
  }
  // "Activate only during your turn", "… during your upkeep", "… only during combat"
  const dur = / Activate only during (your turn|your upkeep|combat|each opponent's turn|an opponent's turn|the end of combat step)(?:, before attackers are declared)?\.$/.exec(l);
  if (dur) {
    if (/before attackers/.test(dur[0])) return null;
    extra.activeIf = { 'your turn': { yourTurn: true }, 'your upkeep': { ability: { yourStep: 'upkeep' } }, combat: { ability: { inCombat: true } }, "each opponent's turn": { ability: { notYourTurn: true } }, "an opponent's turn": { ability: { notYourTurn: true } }, 'the end of combat step': { ability: { step: 'endCombat' } } }[dur[1]];
    extra.activeIfText = `only during ${dur[1]}`;
    l = l.slice(0, dur.index) + l.slice(dur.index + dur[0].length - 1);
    l = l.replace(/\.\.$/, '.');
  }
  // "Sacrifice another creature or a Treasure", "Sacrifice an artifact or creature"
  const se = /Sacrifice (a|an|another) ([A-Za-z]+) or (?:an? )?([A-Za-z]+)(?=:)/.exec(l);
  if (se) {
    const f = sacrificeEither(se[2], se[3], se[1] === 'another');
    if (!f) return null;
    extra.sacrificeCost = f;
    l = l.replace(se[0], 'Sacrifice a Zzfodder');
  }
  // "Tap another untapped creature you control" as a cost (Ranger's Hawk)
  let tapOther = false;
  if (/, Tap another untapped (creature|artifact) you control(?=:)/.test(l)) { tapOther = true; l = l.replace(/, Tap another untapped (creature|artifact) you control(?=:)/, ', Tap an untapped $1 you control'); }
  // "{3}{W}, Exile ~: …": exiling it is the cost
  let exileSelf = false;
  if (/, Exile (?:~|this (?:creature|artifact|enchantment|land))(?=:)/.test(l)) { exileSelf = true; l = l.replace(/, Exile (?:~|this (?:creature|artifact|enchantment|land))(?=:)/, ''); }
  // "This ability costs {1} less to activate for each Vampire you control." (Voldaren Estate)
  const less = / This ability costs \{(\d)\} less to activate for each (.+?)\.$/.exec(l);
  if (less) {
    const c = countPhrase(less[2]);
    if (!c) return null;
    extra.less = { forEach: c, times: Number(less[1]) };
    l = l.slice(0, less.index);
  }
  // "Bloodrush — {R}, Discard this card: Target attacking creature gets +3/+3 until end of turn."
  const br = /^(?:Bloodrush — )?((?:\{[^}]+\})+), Discard (?:this card|~): (.+)$/.exec(l);
  if (br) { const part = partOf(br[2]); return part && !part.may ? { cost: `${br[1]}, discard`, from: 'hand', ...part, ...extra, text: line.replace(/~/g, name) } : null; }
  // "{2}{B}, Exile this card from your graveyard: You draw a card and you lose 1 life." (Unwilling Ingredient)
  const eg = /^((?:\{[^}]+\})+), Exile this card from your graveyard: (.+)$/.exec(l);
  if (eg) { const part = partOf(eg[2]); return part && !part.may ? { cost: `${eg[1]}, exile`, from: 'graveyard', ...part, ...extra, text: line.replace(/~/g, name) } : null; }
  // "{1}{G}, Exile a creature card from your graveyard: Investigate. You gain 2 life." (Ongoing Investigation): cards
  // from your graveyard as the cost
  const xg = /, Exile (a|an|two|three|X) ((?:[a-z]+ )?)cards? from your graveyard(?=:)/.exec(l);
  if (xg) {
    const n = xg[1] === 'X' ? 'X' : /^an?$/.test(xg[1]) ? 1 : num(xg[1]);
    const k = xg[2].trim();
    if (k && !/^(creature|artifact|land|instant|sorcery|enchantment)$/.test(k)) return null;
    if (n === 'X' && !/\{X\}/.test(l) && /\bX\b/.test(l.split(':').slice(1).join(':'))) { // "Exile X cards from your graveyard" (Taigam): X is how many
      const r = l.replace(xg[0], '').replace(/^([^:]+):/, '$1, {X}:'); // read with X as if paid, then the {X} taken back out of the cost
      const rest = activatedLine(r, name);
      return rest && /, \{X\}$/.test(rest.cost) && { ...rest, cost: rest.cost.replace(/, \{X\}$/, ''), exileGraveCost: { filter: `card${k ? `.${k}` : ''}`, n, label: `${k ? `${k} ` : ''}cards` }, text: line.replace(/~/g, name) };
    }
    extra.exileGraveCost = { filter: `card${k ? `.${k}` : ''}`, n, label: `${k ? `${k} ` : ''}card${n === 'X' || n > 1 ? 's' : ''}` };
    l = l.replace(xg[0], '');
  }
  // "{2}, {T}, Discard your hand: Draw a card for each creature you control." (Slate of Ancestry): the whole hand as the cost
  if (/, Discard your hand(?=:)/.test(l)) { extra.discardHandCost = true; l = l.replace(/, Discard your hand(?=:)/, ''); }
  // "Discard a card: This creature gains hexproof until end of turn. Tap it." (Prognostic Sphinx): the discard is the whole cost
  const dc = /^Discard a card: (.+)$/.exec(l);
  if (dc) { const part = partOf(dc[1].replace(/\bthis creature\b/gi, '~')); return part && !part.may ? { cost: '', discardCost: true, ...part, ...extra, text: line.replace(/~/g, name) } : null; }
  // "Activate only if you have the city's blessing." and other conditions drafter.js doesn't know
  const oi = / Activate only if ([^.]+)\.$/.exec(l);
  if (oi && !conditionOf(oi[1]) && abilityCondition(oi[1])) { extra.if = abilityCondition(oi[1]); l = l.slice(0, oi.index); }
  // "{4}, {T}: Draw a card. If you control eight or more lands, draw two cards instead." (Zimone): one or the other
  const inst = /^([^:]+): (.+?)\. If ([^,]+), (.+?) instead\.$/.exec(l);
  if (inst) {
    const cond = abilityCondition(inst[3]);
    const a = cond && activatedLine(`${inst[1]}: ${inst[2]}.`, name);
    const b = a && partOf(`${cap(inst[4])}.`);
    if (!a || !b || a.target || b.target || a.may || b.may || a.if) return null;
    return { ...a, ...extra, do: [...a.do.map((e) => ({ ...e, onlyIf: { ability: { not: cond } } })), ...b.do.map((e) => ({ ...e, onlyIf: cond }))], text: line.replace(/~/g, name) };
  }
  // "Exhaust — {6}: …": each exhaust ability only once (triggers.js)
  const ex = /^Exhaust — (.+)$/.exec(l);
  if (ex) { extra.exhaust = true; l = ex[1]; }
  // "{G}: Exile target card from a graveyard. If it was a creature card, put a +1/+1 counter on ~ and you gain 1 life." (Scavenging Ooze)
  const oz = /^([^:]+): Exile target card from a graveyard\. If it was a creature card, put a \+1\/\+1 counter on ~ and you gain (\d+) life\.$/.exec(l);
  if (oz) {
    const def = activatedLine(`${oz[1]}: Exile target card from a graveyard.`, name);
    return def && { ...def, ...extra, do: [{ exileGraveCardIfCreature: { counter: 1, life: Number(oz[2]) } }], text: line.replace(/~/g, name) };
  }
  // Mana for a cost other than {T} alone: "Sacrifice a creature: Add {C}{C}." (Ashnod's Altar), "{T}, Sacrifice
  // another Goblin: Add {B}{R}." (Bolg's Company), "{T}, Tap an untapped creature you control: Add one mana of
  // any color." (Jaspera Sentinel). Read like any activated ability; the mana goes to the pool as it resolves.
  // … or for mana alone, at any time: "{2}: Add one mana of any color.", "{1}: Add {W}, {B}, or {G}. Activate only once each turn."
  const mana = /^([^:]+): Add ((?:\{[WUBRGC]\})+|one mana of any colou?r|\{[WUBRG]\}(?:, \{[WUBRG]\})*,? or \{[WUBRG]\})\.( Draw a card\.)?( Activate only once each turn\.)?$/.exec(l);
  if (mana && !/^\{T\}$/.test(mana[1]) && /^(?:\{(?:\d|[WUBRG])\})+$|Sacrifice|Tap an untapped|Tap another untapped|Discard|Pay \d+ life/.test(mana[1])) {
    const tapAnother = /, Tap another untapped creature you control$/.test(mana[1]);
    const def = activatedLine(`${mana[1].replace(/, Tap another untapped creature you control$/, ', Tap an untapped creature you control')}: You gain 1 life.${mana[4] || ''}`, name);
    if (!def || def.target) return null;
    if (tapAnother) { if (!def.tapCost) return null; def.tapCost = { ...def.tapCost, filter: `${def.tapCost.filter}.other` }; }
    const add = /^one/.test(mana[2]) ? { addManaCombo: { n: 1 } } : / or /.test(mana[2]) ? { addManaCombo: { n: 1, among: mana[2].replace(/[^WUBRG]/g, '') } } : { addMana: mana[2] };
    return { ...def, ...extra, do: [add, ...(mana[3] ? [{ draw: 1 }] : [])], text: line.replace(/~/g, name) };
  }
  // "Return target creature card from your graveyard to the battlefield. That creature gains haste. At the
  // beginning of the next end step, sacrifice it." (Apprentice Necromancer); "… It gains haste. Exile it at the
  // beginning of the next end step. If it would leave the battlefield, exile it instead …" (Whip of Erebos)
  const rt = /^([^:]+): Return target creature card from your graveyard to the battlefield\. (?:That creature|It) gains haste\. (At the beginning of the next end step, sacrifice it|Exile it at the beginning of the next end step\. If it would leave the battlefield, exile it instead of putting it anywhere else)\.( Activate only as a sorcery\.)?$/.exec(l);
  if (rt) {
    const def = activatedLine(`${rt[1]}: Return target creature card from your graveyard to the battlefield.${rt[3] || ''}`, name);
    return def && def.target ? { ...def, ...extra, do: [{ reanimateUntilEnd: { haste: true, atEnd: /^Exile/.test(rt[2]) ? 'exile' : 'sacrifice', ...(/^Exile/.test(rt[2]) && { exileIfLeaves: true }) } }], text: line.replace(/~/g, name) } : null;
  }
  // "Exile target attacking creature an opponent controls. At the beginning of the next end step, return it to
  // the battlefield tapped under its owner's control." (Mystifying Maze)
  const mz = /^([^:]+): Exile (target [^.]+)\. (?:At the beginning of the next end step, return it to the battlefield( tapped)? under its owner's control|Return that card to the battlefield under its owner's control at the beginning of the next end step)\.$/.exec(l);
  if (mz) {
    const def = activatedLine(`${mz[1]}: Exile ${mz[2]}.`, name);
    return def && def.target ? { ...def, ...extra, do: [{ exileUntilEnd: { ...(mz[3] && { tapped: true }) } }], text: line.replace(/~/g, name) } : null;
  }
  // "Return an Elf you control to its owner's hand: Untap target creature." (Wirewood Symbiote): the bounce is the cost
  const bc = /^Return an? ([A-Z][a-z]+|creature|land|artifact) you control to its owner's hand: (.+?)( Activate only once each turn\.)?$/.exec(l);
  if (bc) {
    const part = partOf(bc[2].replace(/\bthis creature\b/gi, '~'));
    return part && !part.may ? { cost: '', sacrificeCost: `permanent.you.${bc[1]}`, bounceCost: true, ...part, ...(bc[3] && { oncePerTurn: true }), ...extra, text: line.replace(/~/g, name) } : null;
  }
  // "Until end of turn, this creature has base power and toughness 5/3, gains trample, and is a Werewolf." (Werewolf Pack Leader)
  const bp = /^([^:]+): Until end of turn, (?:~|this creature) has base power and toughness (\d+)\/(\d+), gains ([a-z ]+), and is an? ([A-Z][a-z]+)(?: in addition to its other (?:creature )?types)?\.$/.exec(l);
  if (bp) {
    const def = activatedLine(`${bp[1]}: ~ gets +0/+0 until end of turn.`, name);
    return def && !def.target ? { ...def, ...extra, do: [{ basePt: [Number(bp[2]), Number(bp[3])], to: 'self' }, { grantKeyword: bp[4], to: 'self' }, { addTypeEot: bp[5], to: 'self' }], text: line.replace(/~/g, name) } : null;
  }
  if (l === line && !exileSelf) return null; // nothing here drafter.js didn't already try
  const def = activatedLine(l, name);
  if (!def) return null;
  if (tapOther) { if (!def.tapCost) return null; def.tapCost = { ...def.tapCost, filter: `${def.tapCost.filter}.other` }; }
  if (extra.sacrificeCost && def.sacrificeCost !== 'permanent.you.Zzfodder') return null;
  const out = { ...def, ...extra, text: line.replace(/~/g, name) };
  if (exileSelf) out.cost = out.cost ? `${out.cost}, exile` : 'exile';
  if (extra.activeIf && def.if) return null;
  if (extra.if && def.if) return null;
  return out;
}

// One sentence of an effect drafter.js's sentence() doesn't read -> { effects, target? } or null.
export function abilitySentence(s, ctx = {}) {
  let m;
  // "Draw a card if {U} was spent to cast this spell", "~ deals 3 damage to each creature without flying if {R} was spent
  // to cast this spell and 3 damage to each creature with flying if {G} was spent …" (Firespout, Moonhold, Dawnglow
  // Infusion): each half's effects run only if that color paid for it; a half with no subject borrows the first's
  if ((m = /^(.+?) if ((?:\{[WUBRG]\})+) was spent to cast this spell(?:,? and (.+?) if ((?:\{[WUBRG]\})+) was spent to cast this spell)?$/i.exec(s))) {
    const gate = (r, c) => (r?.effects?.length && r.effects.every((e) => !e.onlyIf) ? r.effects.map((e) => ({ ...e, onlyIf: { ability: { colorsPaid: c.replace(/[{}]/g, '') } } })) : null);
    const r1 = sentence(m[1], ctx), e1 = gate(r1, m[2]);
    if (!e1) return null;
    if (!m[3]) return { ...r1, effects: e1 };
    const words = m[1].split(' ');
    let r2 = sentence(m[3], ctx);
    for (let k = 1; !r2?.effects?.length && k <= 3 && k < words.length; k++) r2 = sentence(`${words.slice(0, k).join(' ')} ${m[3]}`, ctx);
    const e2 = gate(r2, m[4]);
    if (!e2 || (r1.target && r2.target && r1.target !== r2.target) || (!r1.target && r2.target)) return null;
    return { ...r1, effects: [...e1, ...e2] };
  }
  // "For each creature destroyed this way, its controller creates a 1/1 white Spirit creature token with flying." (March of
  // Souls, Rampage of the Clans): after a destroyAll in the same ability
  if ((m = /^For each (?:creature|permanent|artifact|enchantment|land) destroyed this way, its controller creates (.+)$/i.exec(s))) {
    const r = sentence(`Create ${m[1]}`, ctx), e = r?.effects?.[0]?.createToken;
    return e && r.effects.length === 1 && !r.target && (e.n ?? 1) === 1 ? { effects: [{ tokenEachDestroyed: { token: e } }] } : null;
  }
  // "Prevent the next 2 damage that would be dealt to any target this turn" (Healing Salve, Alabaster Wall), "… to
  // target creature …, where X is …", "… to you …", "… to it …": effects.js preventNext shields
  if ((m = /^prevent the next (\d+|X) damage that would be dealt to (.+?) this turn(?:, where X is (.+))?$/i.exec(s))) {
    const n = m[1] === 'X' ? (m[3] ? (countPhrase(m[3]) ? { forEach: countPhrase(m[3]), times: 1 } : null) : { forEach: 'X', times: 1 }) : Number(m[1]);
    if (n == null) return null;
    if (/^(?:~|this creature)$/i.test(m[2])) return { effects: [{ preventNext: n, to: 'self' }] };
    if (/^you$/i.test(m[2])) return { effects: [{ preventNext: n, to: 'you' }] };
    { const each = /^each (.+)$/i.exec(m[2]); const f = each && massFilter(each[1].replace(/^creature\b/, 'creatures')); if (f) return { effects: [{ preventNext: n, to: `all:${f}` }] }; } // Samite Censer-Bearer
    if (/^(?:it|that creature)$/i.test(m[2])) return ctx.it === 'target' ? { effects: [{ preventNext: n, to: 'target' }] } : { effects: [{ preventNext: n, to: 'self' }] };
    const t = /^(?:any target|target .+)$/i.test(m[2]) ? targetPhrase(m[2]) : null;
    return t ? { target: t, effects: [{ preventNext: n, to: 'target' }] } : null;
  }
  // "Search your library for a Rebel permanent card with mana value 3 or less, put it onto the battlefield, then shuffle."
  // (the Rebel and Mercenary searchers), "… for a Goblin creature card, reveal it, put it into your hand …"
  if ((m = /^search your library for an? (?:([A-Z][a-z]+) )?(creature|artifact|enchantment|permanent|land|instant|sorcery) card(?: with mana value (\d+) or less)?, (?:reveal it, )?put (?:it|that card) (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s)) && (m[1] || m[2] !== 'permanent')) {
    const type = [m[1], m[2] !== 'permanent' ? m[2][0].toUpperCase() + m[2].slice(1) : null].filter(Boolean).join(' ');
    return { effects: [{ search: { type, ...(m[3] && { mvLe: Number(m[3]) }), to: /battlefield/.test(m[4]) ? 'battlefield' : 'hand', ...(m[5] && { tapped: true }) } }] };
  }
  // "Tap up to two target creatures. Those creatures don't untap during their controller's next untap step." (Frost Breath)
  if (/^(?:those creatures|those permanents|they) don't untap during their controllers?'s? next untap steps?$/i.test(s) && ctx.it === 'target') return { effects: [{ skipNextUntap: true, to: 'target' }] };
  // "Attach this Aura to target creature you control." (Felidar Umbra), "Attach this Equipment to target creature you control."
  if ((m = /^attach (?:~|this (?:Aura|Equipment)) to target creature( you control)?$/i.exec(s))) return { target: { filter: m[1] ? 'creature.you' : 'creature' }, effects: [{ attachSelfTo: true }] };
  // "Until end of turn, you don't lose this mana as steps and phases end." (Savage Ventmaw, after "add …")
  if (/^until end of turn, you don't lose this mana as steps and phases end$/i.test(s)) return { effects: [{ keepManaEot: true }] };
  // "At the beginning of your draw step, draw an additional card." (Grafted Skullcap, Gerrard)
  if (/^draw an additional card$/i.test(s) && ctx.on?.includes('yourDrawStep')) return { effects: [{ draw: 1 }] };
  // "Whenever you cast a multicolored spell, you may return this card from your graveyard to your hand." (the Eidolons):
  // the trigger then works from the graveyard (drafter.js marks it fromGraveyard)
  if (ctx.on?.length && (m = /^return (?:this card|~) from your graveyard to (your hand|the battlefield( tapped)?)$/i.exec(s))) return { effects: [{ selfFromGraveyard: /hand/.test(m[1]) ? 'hand' : m[2] ? 'tapped' : true }] };
  if (ctx.on?.length && /^put (?:this card|~) on top of your library$/i.test(s)) return { effects: [{ selfFromGraveyard: 'top' }] };
  // "return up to one creature card with mana value 3 or less from your graveyard to the battlefield if you've completed a
  // dungeon" (Barrowin of Clan Undurr): chosen as a target here (like the bounce lands), done only if the condition holds
  if ((m = /^return up to one (.+? card(?: with [^,]+?)?) from your graveyard to the battlefield(?: if (.+))?$/i.exec(s))) {
    const t = targetPhrase(`up to one target ${m[1]} from your graveyard`), cond = m[2] ? conditionOf(m[2]) : null;
    if (!t || (m[2] && !cond)) return null;
    return { target: t, effects: [{ reanimate: true, ...(cond && { onlyIf: cond }) }] };
  }
  // "remove an ice counter from this creature" (as an effect, not a cost)
  if ((m = /^remove (an?|one|two|three|all) ([a-z]+|[+-]\d\/[+-]\d) counters? from (?:~|it|this [a-z]+)$/i.exec(s)) && (ctx.it ?? 'self') === 'self' && !/^all$/i.test(m[1])) return { effects: [{ takeCounters: { kind: m[2], n: num(m[1]) } }] };
  if (/^remove them and transform (?:it|~)$/i.test(s)) return { effects: [{ takeCounters: { all: true } }, { transformSelf: true }] };
  if (/^transform (?:him|her)$/i.test(s)) return { effects: [{ transformSelf: true }] };
  if ((m = /^(?:return this card|then return this card|return ~) to the battlefield( tapped and)? transformed under (your|its owner's) control$/i.exec(s))) return { effects: [{ returnSourceTransformed: m[2] === 'your' ? 'you' : true, ...(m[1] && { tapped: true }) }] };
  // two-faced cards: "transform this creature", "convert it", "exile this Saga, then return it to the battlefield transformed
  // under your control", "return it to the battlefield transformed under its owner's control" (as it dies)
  if (/^(?:transform|convert) it$/i.test(s) && (ctx.it ?? 'self') === 'self') return { effects: [{ transformSelf: true }] };
  if (/^(?:transform|convert) (?:~|this (?:creature|artifact|enchantment|land|Saga|Vehicle|Equipment|Aura|permanent))$/i.test(s)) return { effects: [{ transformSelf: true }] };
  if ((m = /^exile (?:~|this (?:creature|artifact|enchantment|land|Saga|Vehicle|Equipment|Aura|permanent)), then return (?:it|him|her|them) to the battlefield transformed under (your|its owner's|his owner's|her owner's|their owner's) control$/i.exec(s))) return { effects: [{ exileReturnTransformed: m[1] === 'your' ? 'you' : true }] };
  if (ctx.on?.length && ctx.on.every((o) => o === 'dies') && (ctx.it ?? 'self') === 'self' && (m = /^return (?:it|him|her|~) to the battlefield( tapped and)? transformed under (your|(?:its|his|her) owner's) control$/i.exec(s))) return { effects: [{ returnDiedTransformed: true, ...(m[1] && { tapped: true }), ...(m[2] === 'your' && { yours: true }) }] };
  // "When this creature dies, exile it, then return two creature cards at random from your graveyard to the battlefield." (Moldgraf Monstrosity)
  if (/^exile it$/i.test(s) && ctx.on?.length && ctx.on.every((o) => o === 'dies') && (ctx.it ?? 'self') === 'self') return { effects: [{ returnDied: 'exile' }] };
  if ((m = /^(?:then )?return (two|three|a) creature cards? at random from your graveyard to the battlefield$/i.exec(s))) return { effects: [{ reanimateRandom: { n: { a: 1, two: 2, three: 3 }[m[1].toLowerCase()], type: 'Creature' } }] };
  // dice results (after "Roll a dN"): "Put target … into its owner's library just beneath the top X cards of that library,
  // where X is the result" (Underdark Rift), "Until end of turn, you may have ~ become an X/X Insect artifact creature with
  // flying, where X is the result" (Ebony Fly), "Roll a d4 and create a number of Treasure tokens equal to the result" (Bucknard's)
  if ((m = /^roll a d(\d+)$/i.exec(s)) && ctx.dice !== false) return { effects: [{ rollDie: Number(m[1]) }] }; // Ebony Fly, Underdark Rift
  if ((m = /^put (target .+?) into its owner's library just beneath the top X cards of that library, where X is the result$/i.exec(s)) && targetPhrase(m[1])) return { target: targetPhrase(m[1]), effects: [{ tuck: 'lastRoll', to: 'target' }] };
  if ((m = /^until end of turn, (?:you may have )?(?:~|this (?:artifact|creature|land)) becomes? an X\/X ([A-Z][a-z]+) (artifact )?creature( with flying)?, where X is the result$/i.exec(s))) return { effects: [{ animate: { pt: ['lastRoll', 'lastRoll'], types: [m[1]], ...(m[2] && { artifact: true }), ...(m[3] && { keywords: ['flying'] }) }, to: 'self' }] };
  if ((m = /^roll a d(\d+) and create a number of (Treasure|Clue|Food) tokens equal to the result$/i.exec(s))) return { effects: [{ rollDie: Number(m[1]) }, { createToken: { kind: m[2], n: { forEach: 'lastRoll', times: 1 } } }] };
  if (/^the player to your right gains control of (?:~|this (?:artifact|creature|permanent))$/i.test(s)) return { effects: [{ giveRight: true }] };
  // "Each player loses 1 life." (Blood-Toll Harpy), "Each player gains 2 life."
  if ((m = /^each player (loses|gains) (\d+) life$/i.exec(s))) return { effects: [{ [m[1].toLowerCase() === 'loses' ? 'loseLife' : 'gainLife']: Number(m[2]), to: 'eachPlayer' }] };
  // "Search your library for a card, put that card into your hand, then shuffle." (Demonic Tutor)
  if (/^search your library for a card,(?: reveal it,)? put (?:it|that card) into your hand, then shuffle$/i.test(s)) return { effects: [{ search: { type: '', to: 'hand' } }] };
  // "Target creature deals damage to itself equal to its power." (Justice Strike)
  if (/^target creature deals damage to itself equal to its power$/i.test(s)) return { target: { filter: 'creature' }, effects: [{ damageSelfPower: true }] };
  // "When this creature becomes the target of a spell or ability, sacrifice it." (Illusions)
  if (/^sacrifice it$/i.test(s) && (ctx.it ?? 'self') === 'self' && ctx.on?.some((o) => /^becomesTarget/.test(o))) return { effects: [{ sacrifice: 'self' }] };
  // "At the beginning of your upkeep, sacrifice this creature unless you pay {G}{G}." (Darba, Child of Gaea), "When this
  // land enters, sacrifice it unless you pay {1}." (Archway Commons): asked as it resolves (effects.js mayPay)
  if ((m = /^sacrifice (?:~|it|this (?:creature|enchantment|artifact|land|Aura|permanent)) unless you discard a card( at random)?$/i.exec(s))) return { effects: [{ mayDiscard: m[1] ? { random: true } : true, mark: 'kept' }, { sacrifice: 'self', ifNotMarked: 'kept' }] }; // Masticore, Balduvian Horde
  if ((m = /^sacrifice (?:~|it|this (?:creature|enchantment|artifact|land|Aura|permanent)) unless you pay ((?:\{[0-9WUBRGCS]\})+)$/i.exec(s))) return { effects: [{ mayPay: m[1], mark: 'kept' }, { sacrifice: 'self', ifNotMarked: 'kept' }] };
  // "When this creature enters, sacrifice it unless {U} was spent to cast it." (Azorius Herald, Patagia Viper)
  if ((m = /^sacrifice (?:it|~|this creature) unless ((?:\{[WUBRG]\})+) was spent to cast it$/i.exec(s))) return { effects: [{ sacrifice: 'self', onlyIf: { ability: { not: { ability: { colorsPaid: m[1].replace(/[{}]/g, '') } } } } }] };
  // "If it's a Warrior, you may attach an Equipment you control to it." (Resolute Strike), "You may attach an Equipment you
  // control to that creature." (Unexpected Request): effects.js mayAttach on the spell's target
  if ((m = /^(?:If it's an? ([A-Z][a-z]+), )?(?:you may )?attach an Equipment you control to (?:it|that creature)$/i.exec(s)) && ctx.it === 'target') return { effects: [{ mayAttach: m[1] || '' }] };
  // "Then discard a card unless you attacked this turn." (Chart a Course)
  if ((m = /^(?:Then )?discard (a card|two cards) unless you attacked this turn$/i.exec(s))) return { effects: [{ discard: /^a/.test(m[1]) ? 1 : 2, onlyIf: { ability: { not: { attackedWith: 1 } } } }] };
  // Ram Through: "… deals damage equal to its power to target creature you don't control. If the creature you
  // control has trample, excess damage is dealt to that creature's controller instead." (joined in drafter.js)
  if ((m = /^(.+) TRAMPLEEXCESS$/.exec(s))) { const r = sentence(m[1], ctx); return r?.effects?.length === 1 && r.effects[0].bite === 'targets' ? { ...r, effects: [{ biteTrample: true }] } : null; }
  // Reject: "Counter target … spell unless its controller pays {2}. If that spell is countered this way, exile it instead …"
  if ((m = /^(.+) EXILEINSTEAD$/.exec(s))) { const r = sentence(m[1], ctx); const e = r?.effects; return e?.length === 1 && (e[0].counterUnless || e[0].counter) ? { ...r, effects: [{ ...e[0], exile: true }] } : null; }
  // Extinction Event: "Choose odd or even. Exile each creature with mana value of the chosen quality."
  if ((m = /^ODDEVEN (Destroy|Exile) ?(other ?)?$/.exec(s))) {
    const k = m[1] === 'Destroy' ? 'destroyAll' : 'exileAll', o = m[2] ? '.other' : '';
    return { effects: [{ oneOf: { prompt: `${m[1].toLowerCase()} each ${o ? 'other ' : ''}creature with odd or even mana value?`, options: ['Odd', 'Even'].map((q) => ({ label: q, do: [{ [k]: { filter: `creature${o}.mv${q}` } }] })) } }] };
  }
  if (s === 'BOBREVEAL') return { effects: [{ revealTopLoseMv: true }] }; // Dark Confidant
  if (s === 'REANIMATEGAINTOUGH') return { target: { filter: 'card.creature.yourGraveyard' }, effects: [{ reanimateGainToughness: true }] };
  // "Destroy target creature. Its controller loses life equal to its power plus its toughness." (Phthisis; joined in drafter.js)
  if (/^Destroy target creature LOSEPT$/.test(s)) return { target: { filter: 'creature' }, effects: [{ destroyLosePT: true }] };
  // "~ deals 5 damage to target creature. Excess damage is dealt to that creature's controller instead." (Pigment Storm)
  if ((m = /^~ deals (\d+) damage to (target [^.]+) EXCESSLIFE$/.exec(s))) { const t = targetPhrase(m[2]); return t && !t.upTo && !t.count && /^creature/.test(t.filter) ? { target: t, effects: [{ damageExcess: Number(m[1]), gain: true }] } : null; }
  if ((m = /^EXILEIFDAMAGED (.+) :: (.+)$/.exec(s))) { const t = targetPhrase(`target ${m[1]}`), r = sentence(cap(m[2]), ctx); return t && !t.upTo && !t.count && r && !r.target && r.effects.length === 1 ? { target: t, effects: [{ exileIfDamaged: { then: r.effects } }] } : null; }
  if ((m = /^~ deals (\d+) damage to target creature EXCESSCONTROLLER$/.exec(s))) return { target: { filter: 'creature' }, effects: [{ damageExcess: Number(m[1]) }] };
  // "Destroy target nonland permanent and all other permanents with the same name as that permanent." (Maelstrom Pulse)
  if ((m = /^Destroy (target [^.]+?) and all other permanents with the same name as that permanent$/.exec(s))) { const t = targetPhrase(m[1]); return t && !t.upTo ? { target: t, effects: [{ destroySameName: true }] } : null; }
  // "Each other player discards a card. You draw a card for each card discarded this way." (Syphon Mind; joined in drafter.js)
  if (/^Each (?:other player|opponent) discards a card SYPHON$/.test(s)) return { effects: [{ syphonMind: true }] };
  // "Return a creature you control to its owner's hand, then destroy all creatures." (Time Wipe)
  if (/^Return a creature you control to its owner's hand, then destroy all creatures$/.test(s)) return { effects: [{ bounceOwnThenWipe: true }] };
  // "Put target land card from a graveyard onto the battlefield under your control." (Restore)
  if ((m = /^(?:Put|Return) target (land|creature|artifact|enchantment) card from a graveyard (?:onto|to) the battlefield under your control$/.exec(s))) return { target: { filter: `card.${m[1]}` }, effects: [{ reanimate: true, to: 'target' }] };
  // "~ deals 2 damage to each untapped creature" (Calamity of Cinders), "… to each tapped creature"
  if ((m = /^~ deals (\d+) damage to each (untapped|tapped|attacking|blocking|nonartifact|artifact) creature$/.exec(s))) return { effects: [{ damageAll: Number(m[1]), filter: `creature.${m[2] === 'artifact' ? 'Artifact' : m[2]}` }] };
  // "Each opponent sacrifices a creature with the greatest power among creatures that player controls." (Crackling Doom),
  // "… a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control." (Soul Shatter)
  if (/^Each opponent sacrifices a creature with the greatest power among creatures (?:that player|they) controls?$/.test(s)) return { effects: [{ sacrificeEach: { filter: 'creature.greatestPower', label: 'creature' }, to: 'eachOpponent' }] };
  if (/^Each opponent sacrifices a creature or planeswalker with the greatest mana value among creatures and planeswalkers (?:that player|they) controls?$/.test(s)) return { effects: [{ sacrificeEach: { filter: 'creature|planeswalker.greatestMvCP', label: 'creature or planeswalker' }, to: 'eachOpponent' }] };
  // "Creatures that aren't of the chosen type get -3/-3 until end of turn." (Crippling Fear; after "Choose a creature type")
  if ((m = /^(?:Creatures|Each creature) that (?:aren't|isn't) of the chosen type gets? ([+-]\d+)\/([+-]\d+) until end of turn$/.exec(s))) return { effects: [{ pump: [Number(m[1]), Number(m[2])], to: 'all:creature.notChosenType' }] };
  // "~ deals 10 damage to each creature and each player." (Skirk Fire Marshal)
  if ((m = /^~ deals (\d+) damage to each creature and each player$/.exec(s))) return { effects: [{ damageAll: Number(m[1]) }, { damage: Number(m[1]), to: 'eachPlayer' }] };
  // "It becomes a Vampire in addition to its other types." (Captivating Vampire), for good
  if ((m = /^(?:It|That creature) becomes an? ([A-Z][a-z]+) in addition to its other types$/.exec(s)) && ctx.it === 'target') return { effects: [{ addTypesTarget: [m[1]] }] };
  // "Return target artifact or enchantment card from your graveyard to your hand." (Hanna, Ship's Navigator)
  if ((m = /^Return target (artifact|creature|enchantment|land|instant|sorcery) or (artifact|creature|enchantment|land|instant|sorcery) card from your graveyard to your hand$/.exec(s))) return { target: { filter: `card.yourGraveyard.any${cap(m[1])}-${cap(m[2])}` }, effects: [{ toHand: true }] };
  // "Draw a card if you control an artifact." (Roadside Reliquary): one condition on one effect
  if ((m = /^(Draw a card|You gain \d+ life|Scry \d+) if (you control an? [a-z]+)$/.exec(s)) && conditionOf(m[2])) { const r = sentence(m[1], ctx); return r && !r.target ? { effects: r.effects.map((e) => ({ ...e, onlyIf: conditionOf(m[2]) })) } : null; }
  // "Each opponent loses X life, where X is the number of creatures with defender you control." (Blight Pile)
  if ((m = /^(.+), where X is the number of creatures with ([a-z]+) you control$/.exec(s))) return sentence(`${m[1]}, where X is the number of creatures you control with ${m[2]}`, ctx);
  // "Copy target instant or sorcery spell you control. You may choose new targets for the copy." (joined in drafter.js)
  if ((m = /^COPYSPELL target instant or sorcery spell( you control)?$/.exec(s))) return { target: { filter: `spell.instantOrSorcery${m[1] ? '.you' : ''}` }, effects: [{ copyTargetSpell: true }] };
  // "Return target Dinosaur card from your graveyard to your hand." (Atzocan Seer)
  if ((m = /^Return target ([A-Z][a-z]+) card from your graveyard to your hand$/.exec(s))) return { target: { filter: `card.${m[1]}.yourGraveyard` }, effects: [{ toHand: true }] };
  // "This creature gains your choice of reach, trample, or haste until end of turn." (Shifting Ceratops)
  if ((m = /^(?:~|This creature) gains your choice of ([a-z ]+?), ([a-z ]+?),? or ([a-z ]+) until end of turn$/.exec(s))) return { effects: [{ oneOf: { prompt: 'which ability does it gain until end of turn?', options: [m[1], m[2], m[3]].map((k) => ({ label: cap(k), do: [{ grantKeyword: k, to: 'self' }] })) } }] };
  // "Target legendary creature becomes a God in addition to its other types." (Tyrite Sanctum)
  if ((m = /^(target [^.]+?) becomes an? ([A-Z][a-z]+) in addition to its other types$/i.exec(s))) { const t = targetPhrase(m[1]); return t && !t.upTo && !t.count ? { target: t, effects: [{ addTypesTarget: [m[2]] }] } : null; }
  // "Creatures you control have base power and toughness X/X until end of turn, where X is the number of cards in your hand." (Jolrael)
  if ((m = /^([Cc]reatures you control|~) (?:has|have) base power and toughness X\/X(?: until end of turn)?, where X is (?:the number of )?(.+?)(?: until end of turn)?$/.exec(s))) { const c = countPhrase(m[2]); return c ? { effects: [{ basePt: [{ forEach: c, times: 1 }, { forEach: c, times: 1 }], to: m[1] === '~' ? 'self' : 'all:creature.you' }] } : null; }
  // "Each Elf creature you control has base power and toughness 5/5 and becomes a Dinosaur in addition to its other creature types until end of turn." (Allosaurus Shepherd)
  if ((m = /^(?:Until end of turn, )?[Ee]ach ([A-Z][a-z]+) creature you control has base power and toughness (\d+)\/(\d+) and becomes an? ([A-Z][a-z]+) in addition to its other creature types(?: until end of turn)?$/.exec(s))) return { effects: [{ basePt: [Number(m[2]), Number(m[3])], to: `all:creature.you.${m[1]}` }, { addTypeEot: m[4], to: `all:creature.you.${m[1]}` }] };
  // "That creature's controller draws X cards." (Nin, the Pain Artist), "… gains 3 life", "… loses 2 life"
  if ((m = /^(?:That creature's|Its) controller (draws (?:a card|\w+ cards)|gains \d+ life|loses \d+ life)$/.exec(s)) && ctx.it === 'target') {
    const r = sentence(cap(m[1].replace(/^draws/, 'draw').replace(/^gains/, 'gain').replace(/^loses (\d+) life/, 'lose $1 life').replace(/^draw (\w+) cards/, 'draw $1 cards')).replace(/^Gain/, 'You gain').replace(/^Lose/, 'You lose'), ctx);
    return r && !r.target && r.effects.length === 1 ? { effects: [{ ...r.effects[0], to: 'targetController' }] } : null;
  }
  // "For each token you control, create a token that's a copy of that permanent." (Second Harvest)
  if (/^For each token you control, create a token that's a copy of that permanent$/.test(s)) return { effects: [{ copyEach: { filter: 'permanent.you.token' } }] };
  // "For each creature target player controls, create a token that's a copy of that creature." (Clone Legion)
  if (/^For each creature target player controls, create a token that's a copy of that creature$/.test(s)) return { target: { filter: 'player' }, effects: [{ copyEach: { filter: 'creature', ofTarget: true } }] };
  // "Non-Elf creatures get -2/-2 until end of turn." (Eyeblight Massacre)
  if ((m = /^Non-([A-Z][a-z]+) creatures get ([+-]\d+)\/([+-]\d+) until end of turn$/.exec(s))) return { effects: [{ pump: [Number(m[2]), Number(m[3])], to: `all:creature.non${m[1]}` }] };
  // "Its controller investigates." (Fateful Absence): the Clue goes to the target's controller
  if (/^(?:Its|That creature's|That permanent's) controller investigates$/.test(s) && ctx.it === 'target') return { effects: [{ createToken: { kind: 'Clue', n: 1 }, to: 'targetController' }] };
  // "Return target nonland permanent to its owner's hand. If you controlled that permanent, draw a card." (Boomerang Basics; joined in drafter.js)
  if ((m = /^Return (target [^.]+?) to its owner's hand BOUNCEDRAWIFMINE$/.exec(s))) { const t = targetPhrase(m[1]); return t && !t.upTo && !t.count ? { target: t, effects: [{ bounceDrawIfMine: true }] } : null; }
  // Flunk: "Target creature gets -X/-X until end of turn, where X is 7 minus the number of cards in that creature's controller's hand."
  if ((m = /^Target creature gets -X\/-X until end of turn, where X is (\d+) minus the number of cards in that creature's controller's hand$/.exec(s))) return { target: { filter: 'creature' }, effects: [{ pump: [{ forEach: `ability:handShort${m[1]}`, times: -1 }, { forEach: `ability:handShort${m[1]}`, times: -1 }] }] };
  // Blizzard Brawl (joined in drafter.js): two targets, a bonus for the first if a condition holds, then they fight
  if ((m = /^BRAWL ([+-]\d+)\/([+-]\d+) ([a-z ]+?) IF (.+)$/.exec(s))) {
    const cond = abilityCondition(m[4]) || conditionOf(m[4]);
    return cond ? { target: { filter: 'creature.you' }, target2: { filter: 'creature.notYou' }, effects: [{ pump: [Number(m[1]), Number(m[2])], to: 'target1', onlyIf: cond }, ...(m[3] ? [{ grantKeyword: m[3], to: 'target1', onlyIf: cond }] : []), { fight: 'targets' }] } : null;
  }
  // "Search your library for up to three Plains cards, reveal them, put them into your hand, then shuffle." (Gift of Estates)
  if ((m = /^Search your library for up to (two|three|four) (Plains|Island|Swamp|Mountain|Forest) cards, reveal them, put them into your hand, then shuffle$/.exec(s))) return { effects: [{ search: { type: m[2], n: SINGULAR_NUM[m[1]], to: 'hand' } }] };
  // A sentence with its own condition: "If an opponent controls more lands than you, search your library for …" (Gift of Estates)
  if ((m = /^[Ii]f ([^,]+), (.+)$/.exec(s))) {
    const cond = conditionOf(m[1]);
    const r = cond && sentence(cap(m[2]), ctx);
    if (r && r.effects?.length && !r.effects.some((e) => e.onlyIf)) return { ...r, effects: r.effects.map((e) => ({ ...e, onlyIf: cond })) };
  }
  // "Exile target creature you control, then return it to the battlefield under its owner's control." (Momentary
  // Blink); "Exile two target artifacts, creatures, and/or lands you control, then return those cards …" (Ghostly Flicker)
  if ((m = /^Exile (target creature you control|another target creature you control|any number of target nonland permanents you control|two target artifacts, creatures, and\/or lands you control|two target creatures you control), then return (?:it|that card|those cards) to the battlefield under (?:its owner's|their owners'|their owner's|your) control$/.exec(s))) {
    const t = /^two target artifacts/.test(m[1]) ? { filter: 'artifact|creature|land.you', count: 2 } : /^two/.test(m[1]) ? { filter: 'creature.you', count: 2 } : /^any number/.test(m[1]) ? { filter: 'permanent.you.nonland', upTo: 99 } : /^another/.test(m[1]) ? { filter: 'creature.you.other' } : { filter: 'creature.you' }; // Brago; Soulherder
    return { target: t, effects: [{ blink: true }] };
  }
  // "Exile any number of target creatures you control. Return those cards … at the beginning of the next end step." (Eerie Interlude)
  if ((m = /^EXILEUNTILEND (any number of target|another target|target) (.+)$/.exec(s))) { const t = targetPhrase(`${m[1] === 'another target' ? 'another ' : ''}target ${m[2].replace(/creatures/, 'creature')}`); return t && !t.upTo && !t.count ? { target: { ...t, ...(/^any/.test(m[1]) && { upTo: 99 }) }, effects: [{ exileUntilEnd: {} }] } : null; }
  // "This creature deals damage to target creature equal to the discarded card's mana value." (Mercurial Chemister)
  if ((m = /^(?:~|This creature) deals damage to (target [^.]+?) equal to (the discarded card's mana value)$/.exec(s))) { const t = targetPhrase(m[1]); return t && !t.upTo && !t.count ? { target: t, effects: [{ damage: { forEach: countPhrase(m[2]), times: 1 } }] } : null; }
  // "~ deals damage to target creature equal to the number of Mountains you control." (Spitting Earth)
  if ((m = /^~ deals damage to (target [^.]+?) equal to the number of (.+)$/.exec(s))) { const t = targetPhrase(m[1]), c = countPhrase(m[2]); return t && c && !t.upTo && !t.count ? { target: t, effects: [{ damage: { forEach: c, times: 1 } }] } : null; }
  // "Target creature you control deals damage equal to its power to each other creature and each opponent." (Chandra's Ignition)
  if (/^Target creature you control deals damage equal to its power to each other creature and each opponent$/.test(s)) return { target: { filter: 'creature.you' }, effects: [{ biteAll: { opponents: true } }] };
  // "Return all Zombie creature cards from your graveyard to the battlefield tapped, then destroy all Humans." (Zombie Apocalypse)
  if ((m = /^Return all ([A-Z][a-z]+) creature cards from your graveyard to the battlefield tapped, then destroy all ([A-Z][a-z]+)s$/.exec(s))) return { effects: [{ reanimateAllTapped: `${m[1]} Creature` }, { destroyAll: SINGULAR(m[2]) }] };
  // Release to Memory (joined in drafter.js): exile target opponent's graveyard, a token for each creature card
  if ((m = /^GRAVESPIRITS (.+)$/.exec(s))) { const r = sentence(`Create ${m[1]}`, ctx); const e = r?.effects?.[0]?.createToken; return e && r.effects.length === 1 ? { target: { filter: 'opponent' }, effects: [{ exileGraveTokens: { token: e } }] } : null; }
  // Access Denied (joined in drafter.js): counter it, then tokens equal to its mana value
  if ((m = /^COUNTERTOKENS (.+)$/.exec(s))) { const r = sentence(`Create ${m[1].replace(/^(\d+\/\d+)/, 'a $1').replace(/ tokens\b/, ' token')}`, ctx); const e = r?.effects?.[0]?.createToken; return e && r.effects.length === 1 ? { target: { filter: 'spell' }, effects: [{ counterThenTokens: { token: e } }] } : null; }
  // "Mill three cards, then you may return a creature or land card from your graveyard to your hand." (Grapple with the Past)
  if ((m = /^Mill (two|three|four|five) cards, then you may return an? ([a-z]+) or ([a-z]+) card from your graveyard to your hand$/.exec(s))) return { effects: [{ millThenReturn: { n: SINGULAR_NUM[m[1]], types: [cap(m[2]), cap(m[3])] } }] };
  // "Mill four cards, then return a creature card from your graveyard to the battlefield tapped." (Port of Karfell)
  if ((m = /^Mill (two|three|four|five) cards, then return an? (creature|land|artifact) card from your graveyard to the battlefield( tapped)?$/.exec(s))) return { effects: [{ millThenReturn: { n: SINGULAR_NUM[m[1]], types: [cap(m[2])], to: 'battlefield', ...(m[3] && { tapped: true }), must: true } }] };
  // "Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference." (Tales of the Ancestors)
  if (/^Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference$/.test(s)) return { effects: [{ drawUpToMost: true }] };
  // "~ deals X damage to each creature without flying and each planeswalker." (Magmaquake), "… and each player." (Hurricane-likes)
  if ((m = /^~ deals (\d+) damage to each (creature .+?|creature) and each (planeswalker|player|opponent)$/.exec(s))) {
    const r = sentence(`~ deals ${m[1]} damage to each ${m[2]}`, ctx), e = r?.effects?.[0];
    if (!e || r.effects.length !== 1 || r.target || !('damageAll' in e)) return null;
    return m[3] === 'planeswalker' ? { effects: [{ ...e, filter: `planeswalker|${e.filter || 'creature'}` }] } : { effects: [e, { damage: Number(m[1]), to: m[3] === 'player' ? 'eachPlayer' : 'eachOpponent' }] };
  }
  // "Then that player discards two cards unless they discard a land card." (Compulsive Research, after "Target player draws …")
  if ((m = /^(?:Then )?that player discards (two|three) cards unless they discard an? (land|artifact|creature) card$/i.exec(s)) && ctx.it === 'target') return { effects: [{ discard: SINGULAR_NUM[m[1]], unless: cap(m[2]), to: 'target' }] };
  // Curse of the Swine (joined in drafter.js): "Exile X target creatures. For each creature exiled this way, its controller creates a 2/2 …"
  if ((m = /^EXILEEACHTOKEN (\S+) :: (.+)$/.exec(s))) {
    const t = targetPhrase(`${m[1]} target creatures`), r = sentence(`Create ${m[2]}`, ctx), e = r?.effects?.[0]?.createToken;
    return t && t.count && e && r.effects.length === 1 ? { target: t, effects: [{ exile: true }, { tokenEachTargetController: { token: e } }] } : null;
  }
  // "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control." (Spectral Deluge)
  if ((m = /^Return each (creature (?:your opponents control|you don't control)|creature) with (toughness|power|mana value) X or less to its owner's hand, where X is the number of (.+)$/.exec(s)) && countPhrase(m[3])) {
    return { effects: [{ bounceAllCounted: { filter: /^creature$/.test(m[1]) ? 'creature' : 'creature.notYou', stat: { toughness: 'toughLe', power: 'powerLe', 'mana value': 'mvLe' }[m[2]], count: countPhrase(m[3]) } }] };
  }
  // "When the permanent you don't control dies this turn, you gain 2 life." (Devouring Tendrils), "When that creature dies this turn, …"
  if ((m = /^When (the (?:permanent|creature) you don't control|that creature|the creature an opponent controls) dies this turn, (.+)$/.exec(s))) {
    const r = sentence(cap(m[2]), ctx);
    return r && !r.target && r.effects.every((e) => !e.to || /^(you|eachOpponent)$/.test(e.to)) ? { effects: [{ watchDies: { which: /^that/.test(m[1]) ? 0 : 1, text: s, do: r.effects } }] } : null;
  }
  // "Return up to two target creature cards … to the battlefield. Put a +1/+1 counter on each of those creatures." (Smile at Death)
  if ((m = /^(.+) WITHCOUNTER$/.exec(s))) { const r = sentence(m[1], ctx); const e = r?.effects?.[0]; return r && r.effects.length === 1 && e && 'reanimate' in e ? { ...r, effects: [{ ...e, reanimate: { ...(typeof e.reanimate === 'object' ? e.reanimate : e.reanimate === 'tapped' ? { tapped: true } : {}), counter: 1 } }] } : null; }
  // "Prevent all combat damage that would be dealt this turn by non-Spider creatures." (Arachnogenesis, Elvish Promenade-likes)
  if ((m = /^Prevent all combat damage that would be dealt this turn by non-([A-Z][a-z]+) creatures$/.exec(s))) return { effects: [{ preventCombatExcept: m[1] }] };
  // Demonic Gifts (joined in drafter.js): a pump, and if it dies this turn it comes back
  if ((m = /^DIESRETURN (.+)$/.exec(s))) { const r = sentence(`Target creature gets ${m[1]} until end of turn`, ctx); return r?.target && r.effects.length === 1 ? { ...r, effects: [...r.effects, { watchDies: { which: 0, text: "When this creature dies, return it to the battlefield under its owner's control", do: [{ returnDied: 'battlefield' }] } }] } : null; }
  if ((m = /^VICTIMIZE (two|three)( tapped)?$/.exec(s))) return { target: { filter: 'card.creature.yourGraveyard', count: SINGULAR_NUM[m[1]] }, effects: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'you', mark: 'paid', must: true }, { reanimate: m[2] ? 'tapped' : true, ifMarked: 'paid' }] };
  if ((m = /^FATALPUSH (.+) :: (\d+) :: (\d+)$/.exec(s))) { const t = targetPhrase(`target ${m[1]}`); return t ? { target: t, effects: [{ destroyIfMv: { le: Number(m[2]), revoltLe: Number(m[3]) } }] } : null; }
  if ((m = /^ORATOR (.+)$/.exec(s))) { const kws = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map((k) => k.trim()).filter(Boolean); return kws.every((k) => /^(flying|first strike|double strike|deathtouch|indestructible|lifelink|menace|trample|vigilance|reach|haste|hexproof)$/.test(k)) ? { effects: [{ keywordsIfYouHave: kws }] } : null; }
  if ((m = /^~ deals (\d+) damage to (?:that creature|it)$/.exec(s)) && ctx.it === 'target') return { effects: [{ damage: Number(m[1]), to: 'target' }] };
  // "Choose target creature, then roll a d20." (Spiked Pit Trap, Power of Persuasion): the target the table's rows act on
  if ((m = /^Choose (target [^,]+), then (roll a d\d+ DICEROWS .+)$/.exec(s))) { const t = targetPhrase(m[1]); const r = t && !t.upTo && !t.count && sentence(cap(m[2]), { ...ctx, it: 'target' }); return r && !r.target ? { target: t, effects: r.effects } : null; }
  // a d20 table (joined in drafter.js): roll, then each row's effects only when the roll is in its range
  if ((m = /^[Rr]oll a d(\d+) DICEROWS (.+)$/.exec(s))) {
    const effects = [{ rollDie: Number(m[1]) }];
    let lastToken = null;
    for (const row of m[2].split(' || ')) {
      const rr = /^(\d+)-(\d+)=(.+)$/.exec(row);
      const text = rr && rr[3].replace(/§/g, '.').replace(/\.$/, '');
      const those = text && /^Create (two|three|four|five) of those tokens$/.exec(text); // Swarming Goblins: the row above's token
      const p = those ? (lastToken ? { do: [{ createToken: { ...lastToken, n: SINGULAR_NUM[those[1]] } }] } : null) : text && partOf(text, ctx);
      const made = p?.do?.find((e) => e.createToken)?.createToken;
      if (made) lastToken = made;
      if (!p || p.target || p.target2 || p.may || p.if || p.do.some((e) => e.onlyIf)) return null;
      effects.push(...p.do.map((e) => ({ ...e, onlyIf: { ability: { rollIn: [Number(rr[1]), Number(rr[2])] } } })));
    }
    return { effects };
  }
  if (s === 'WRATHRETURNONE') return { effects: [{ wrathReturnOne: true }] };
  // "Exile ~." closing a spell (Storm of Souls, Necromantic Selection): it goes to exile as it resolves
  if (/^Exile ~$/.test(s)) return { effects: [{ exileSelfSpell: true }] };
  // "Another target Vehicle you control becomes an artifact creature until end of turn." (Peacewalker Colossus)
  if ((m = /^((?:Another )?target [^.]+?) becomes an artifact creature until end of turn$/i.exec(s))) { const t = targetPhrase(m[1].replace(/^Another/, 'another').replace(/^Target/, 'target')); return t && !t.upTo && !t.count ? { target: t, effects: [{ becomeCreature: 'target' }] } : null; }
  // "Creatures you control with defender can attack this turn as though they didn't have defender." (Wakestone Gargoyle)
  if (/^Creatures you control with defender can attack this turn as though they didn't have defender$/.test(s)) return { effects: [{ grantKeyword: 'ignoreDefender', to: 'all:creature.you.defender' }] };
  // "Each creature deals 1 damage to its controller." (Rakdos Charm)
  if ((m = /^Each creature deals (\d+) damage to its controller$/.exec(s))) return { effects: [{ creaturesHitControllers: Number(m[1]) }] };
  // "You may pay {1} and sacrifice an artifact. If you do, create …" (Sokenzan Smelter)
  if ((m = /^MAYPAYSAC (\S+) :: ([a-z]+) :: (.+)$/.exec(s))) { const f = targetPhrase(`target ${m[2]} you control`); const r = f && sentence(cap(m[3]), ctx); return r && !r.target && !f.upTo ? { effects: [{ mayPayAndSacrifice: { cost: m[1], filter: f.filter, label: `an ${m[2]}`.replace(/^an ([^aeiou])/, 'a $1') }, mark: 'paid' }, ...r.effects.map((e) => ({ ...e, ifMarked: 'paid' }))] } : null; }
  // "Destroy all creatures that aren't enchanted." (Winds of Rath)
  if (/^Destroy all creatures that aren't enchanted$/.test(s)) return { effects: [{ destroyAll: { filter: 'creature.notEnchanted' } }] };
  // "Draw a card if that creature has a +1/+1 counter on it." (Oblivion's Hunger)
  if ((m = /^(Draw a card|You gain \d+ life|Scry \d+) if (?:that creature|it) has a \+1\/\+1 counter on it$/.exec(s)) && ctx.it === 'target') { const r = sentence(m[1], ctx); return r && !r.target ? { effects: r.effects.map((e) => ({ ...e, onlyIf: { targetIs: 'creature.plusCounter' } })) } : null; }
  // "Each player discards their hand, then draws seven cards." (Wheel of Fortune); "… then draws cards equal to
  // the greatest number of cards a player discarded this way." (Windfall)
  if ((m = /^Each player discards their hand, then draws (seven|three|four|five|six|\d+) cards$/.exec(s))) return { effects: [{ discardHandsDraw: Number(m[1]) || SINGULAR_NUM[m[1]] }] };
  if (/^Each player discards their hand, then draws cards equal to the greatest number of cards a player discarded this way$/.test(s)) return { effects: [{ windfall: true }] };
  // "Target opponent discards two cards. If fewer than two cards were discarded this way, you draw cards equal
  // to the difference." (Skull Raid; joined in drafter.js)
  if ((m = /^Target opponent discards (two|three) cards DRAWDIFF$/.exec(s))) return { target: { filter: 'opponent' }, effects: [{ discardDrawShort: SINGULAR_NUM[m[1]] }] };
  // "Until end of turn, ~ gets +2/+0 and gains lifelink." -> "~ gets +2/+0 and gains lifelink until end of turn"
  if ((m = /^Until end of turn, (.+)$/.exec(s)) && !/ until end of turn$/.test(m[1]) && !/\bbecomes?\b/.test(m[1])) return sentence(`${m[1]} until end of turn`, ctx);
  // "Each player draws a card, then discards a card." (Geier Reach Sanitarium)
  if ((m = /^Each player draws (a|two|three) cards?, then discards (a|two|three) cards?$/i.exec(s))) return { effects: [{ draw: num(m[1]), to: 'eachPlayer' }, { discard: num(m[2]), to: 'eachPlayer' }] };
  // "Search your library for a Plains or Island card, put it onto the battlefield, then shuffle." (Flood Plain)
  if ((m = /^Search your library for an? ((?:(?:Plains|Island|Swamp|Mountain|Forest|Desert|Gate),? )*?(?:Plains|Island|Swamp|Mountain|Forest|Desert|Gate),? or (?:Plains|Island|Swamp|Mountain|Forest|Desert|Gate)) card, (?:reveal it, )?put it (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) return { effects: [{ search: { type: '', anyOf: m[1].split(/,? or |, /), to: m[2].startsWith('onto') ? 'battlefield' : 'hand', ...(m[3] && { tapped: true }) } }] };
  // "Search your library for a Forest card and a Plains card, put them onto the battlefield tapped, then shuffle." (Krosan Verge)
  if ((m = /^Search your library for an? (Plains|Island|Swamp|Mountain|Forest) card and an? (Plains|Island|Swamp|Mountain|Forest) card, (?:reveal them, )?put them (onto the battlefield( tapped)?|into your hand), then shuffle$/i.exec(s))) {
    const to = m[3].startsWith('onto') ? 'battlefield' : 'hand';
    return { effects: [{ search: { type: m[1], to, ...(m[4] && { tapped: true }) } }, { search: { type: m[2], to, ...(m[4] && { tapped: true }) } }] };
  }
  // "Target creature gets -X/-X until end of turn, where X is twice the number of Blood tokens you control."
  if ((m = /^(.+), where X is twice the number of (.+)$/.exec(s))) {
    const r = sentence(`${m[1]}, where X is the number of ${m[2]}`, ctx);
    if (!r) return null;
    const twice = (v) => (v && typeof v === 'object' && !Array.isArray(v) && v.forEach ? { ...v, times: (v.times || 1) * 2 } : Array.isArray(v) ? v.map(twice) : v);
    return { ...r, effects: r.effects.map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, twice(v)]))) };
  }
  // "Put a +1/+1 counter on each green creature that entered this turn." (Oran-Rief), "… each creature that entered this turn" (Novijen)
  if ((m = /^Put (a|an|one|two|three) ([+-]\d\/[+-]\d) counters? on each (.+?) that entered (?:the battlefield )?this turn$/.exec(s))) {
    const f = massFilter(/s$/.test(m[3]) ? m[3] : `${m[3]}s`);
    if (!f) return null;
    return { effects: [{ addCounter: { n: num(m[1]), kind: m[2] }, to: `all:${f}.enteredThisTurn` }] };
  }
  // "+X/+X until end of turn, where X is its power" (Chameleon Colossus)
  if ((m = /^(.+), where X is (?:its|~'s) (power|toughness)$/.exec(s)) && /\bX\b/.test(m[1])) {
    const r = sentence(m[1].replace(/\bX\b/g, '1'), ctx);
    const spec = m[2] === 'power' ? 'selfPower' : 'selfToughness';
    const one = (v) => (v === 1 ? { forEach: spec, times: 1 } : Array.isArray(v) ? v.map(one) : v);
    if (!r || r.effects.length !== 1) return null;
    const [k] = Object.keys(r.effects[0]).filter((x) => x !== 'to');
    if (!['pump', 'damage', 'draw', 'gainLife'].includes(k)) return null;
    return { ...r, effects: [{ ...r.effects[0], [k]: one(r.effects[0][k]) }] };
  }
  // "Equipped creature phases out." (Robe of Stars)
  if (/^(Equipped|Enchanted) creature phases out$/.test(s)) return { effects: [{ phaseOut: true, to: 'attached' }] };
  // "~ deals X damage to each creature with flying" (Silklash Spider)
  if ((m = /^(~|This creature) deals (\d+|7777) damage to each creature (with|without) (flying|reach)$/.exec(s))) return { effects: [{ damageAll: Number(m[2]), filter: `creature.${m[3] === 'with' ? '' : 'non'}${m[4]}` }] };
  // "Create a 0/1 red Kobold creature token named Kobolds of Kher Keep."
  if ((m = /^(Create .+ creature tokens?) named (.+)$/.exec(s))) { const r = sentence(m[1], ctx); const e = r?.effects?.[0]?.createToken; return e && r.effects.length === 1 ? { ...r, effects: [{ ...r.effects[0], createToken: { ...e, name: m[2] } }] } : null; }
  // "Regenerate target Insect, Rat, Spider, or Squirrel." (Swarmyard): creature types
  if ((m = /^(Regenerate|Destroy|Exile|Tap|Untap) target ((?:[A-Z][a-z]+, )+)or ([A-Z][a-z]+)$/.exec(s))) {
    const types = [...m[2].split(', ').filter(Boolean), m[3]];
    const r = sentence(`${m[1]} target creature`, ctx);
    return r?.target ? { ...r, target: { ...r.target, filter: `creature.${types.join('/')}` } } : null;
  }
  // "Target creature can't be blocked this turn. If that creature is a Snake, …" is two sentences: the second here (Kaseto)
  if ((m = /^If (?:that creature|it) is an? ([A-Z][a-z]+), (.+)$/.exec(s)) && ctx.it === 'target') { const r = sentence(m[2], ctx); return r && !r.target ? { effects: r.effects.map((e) => ({ ...e, onlyIf: { targetIs: `creature.${m[1]}` } })) } : null; }
  // "Each other player sacrifices a creature." (Shattergang Brothers): each opponent
  if (/^Each other player /.test(s)) return sentence(s.replace(/^Each other player /, 'Each opponent '), ctx);
  // "You may put a land card from your hand onto the battlefield tapped." (Zimone; "you may" is read by partOf)
  if ((m = /^(?:[Yy]ou may )?[Pp]ut an? ([a-z ,]+?) card from your hand onto the battlefield( tapped)?$/.exec(s)) && handCards(m[1])) return { effects: [{ putFromHand: { cards: handCards(m[1]), ...(m[2] && { tapped: true }) } }] };
  // "Creatures your opponents control attack this turn if able." (Bident of Thassa)
  if (/^Creatures your opponents control attack this turn if able$/.test(s)) return { effects: [{ grantKeyword: 'attacksEachCombat', to: 'all:creature.notYou' }] };
  // "Tap it." / "Untap it." after an effect on this creature (Prognostic Sphinx)
  if ((m = /^(Tap|Untap) (it|~)$/.exec(s)) && (m[2] === '~' || (ctx.it ?? 'self') === 'self')) return { effects: [{ tap: m[1] === 'Tap', to: 'self' }] };
  // "Search your library for a card named ~, put it onto the battlefield, then shuffle." (Elvish Clancaller)
  if ((m = /^Search your library for a card named ~, (?:reveal it, )?put it (onto the battlefield( tapped)?|into your hand), then shuffle$/.exec(s))) return { effects: [{ searchNamedSelf: { to: m[1].startsWith('onto') ? 'battlefield' : 'hand', ...(m[2] && { tapped: true }) } }] };
  // "Search your library for an Aura card and/or an Equipment card, reveal them, put them into your hand, then shuffle." (Axgard Armory)
  if ((m = /^Search your library for an? ([A-Z][a-z]+) card and\/or an? ([A-Z][a-z]+) card, reveal them, put them into your hand, then shuffle$/.exec(s))) return { effects: [{ search: { type: m[1], to: 'hand' } }, { search: { type: m[2], to: 'hand' } }] };
  // "Put a double strike counter on ~": a counter whose kind is two words
  if ((m = /^Put (a|an|one|two|three) (double strike|first strike) counters? on (~|it)$/.exec(s)) && (m[3] === '~' || (ctx.it ?? 'self') === 'self')) return { effects: [{ addCounter: { n: num(m[1]), kind: m[2] }, to: 'self' }] };
  // "Prevent all combat damage that would be dealt by target attacking creature this turn." (Kor Haven)
  if ((m = /^Prevent all combat damage that would be dealt by target (attacking |blocking |attacking or blocking )?creature this turn$/.exec(s))) return { target: { filter: `creature${m[1] ? `.${m[1].trim() === 'attacking or blocking' ? 'attackingOrBlocking' : m[1].trim()}` : ''}` }, effects: [{ preventCombatFrom: true }] };
  return null;
}

export { filterOf };

const SINGULAR_NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

// "legendary creatures", "Slivers", "artifact creatures and/or red creatures" -> filters (any of them may block)
function blockerList(p) {
  const parts = p.split(/ and\/or | or /);
  const out = [];
  for (const x of parts) {
    let m;
    if ((m = /^(legendary|artifact|white|blue|black|red|green) creatures$/.exec(x))) out.push(m[1] === 'legendary' ? 'creature.Legendary' : m[1] === 'artifact' ? 'creature.Artifact' : `creature.${m[1]}`);
    else if ((m = /^([A-Z][a-z]+)s$/.exec(x))) out.push(`creature.${m[1]}`);
    else return null;
  }
  return out.length ? out : null;
}

// A Class (rule 716): "{1}{R}: Level 2" lines split the text into levels. Each level's lines are drafted on their
// own and run only from that level on (`if: { level: n }`, read by triggers.js); each "Level N" is a sorcery-speed
// ability usable at level N−1 (effects-decks.js levelUp), and a level's "When this Class becomes level N, …" runs
// as part of it. `draft` is drafter.js's draftScript. -> a script, or null when no Level line is found.
export function draftClass(card, draft) {
  const raw = String(card.text || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^\(Gain the next level/.test(l));
  if (!raw.some((l) => /^(?:\{[^}]+\})+: Level \d$/.test(l))) return null;
  const levels = [{ n: 1, cost: null, lines: [], on: [] }];
  for (const l of raw) {
    const lv = /^((?:\{[^}]+\})+): Level (\d)$/.exec(l);
    if (lv) { levels.push({ n: Number(lv[2]), cost: lv[1], lines: [], on: [] }); continue; }
    const cur = levels.at(-1);
    const be = /^When (?:this Class|~) becomes level (\d), (.+)$/.exec(l);
    if (be && Number(be[1]) === cur.n) cur.on.push(be[2]); else cur.lines.push(l);
  }
  const script = { status: 'full', drafted: true };
  const manual = [];
  const gate = (x, n) => (n > 1 ? { ...x, if: x.if ? [].concat(x.if, { level: n }) : { level: n } } : x);
  for (const lv of levels) {
    if (lv.lines.length) {
      const d = draft({ ...card, type: String(card.type || '').replace(/\s*—\s*Class$/, '').replace(/\bClass\b/, ''), text: lv.lines.join('\n').replace(/\bthis Class\b/g, 'this enchantment') });
      if (!d) manual.push(...lv.lines);
      else {
        for (const k of Object.keys(d)) {
          if (['status', 'drafted', 'manual'].includes(k)) continue;
          if (k === 'static' || k === 'triggers' || k === 'activated') (script[k] ||= []).push(...d[k].map((x) => gate(x, lv.n)));
          else if (lv.n === 1 && !(k in script)) script[k] = d[k];
          else { manual.push(...lv.lines); break; }
        }
        if (d.manual) manual.push(...d.manual);
      }
    }
    if (lv.n === 1) continue;
    let extra = { do: [] };
    if (lv.on.length) {
      const part = partOf(`${cap(lv.on.join(' '))}`.replace(/\bthis Class\b/g, '~'));
      if (!part || part.may) { manual.push(...lv.on.map((x) => `When this Class becomes level ${lv.n}, ${x}`)); extra = null; }
      else extra = part;
    }
    const { do: more = [], ...rest } = extra || { do: [] };
    if (rest.target && rest.upTo == null) rest.upTo = 1; // the level is gained even with nothing to target
    (script.activated ||= []).push({ cost: lv.cost, speed: 'sorcery', activeIf: { levelIs: lv.n - 1 }, activeIfText: lv.n === 2 ? 'it is already level 2 or higher' : `it needs to be level ${lv.n - 1}`, ...rest, text: `${lv.cost}: Level ${lv.n}${lv.on.length && extra ? ` (when it becomes level ${lv.n}: ${lv.on.join(' ')})` : ''}`, do: [{ levelUp: lv.n }, ...more] });
  }
  if (manual.length) { script.status = 'partial'; script.manual = manual; }
  return script;
}
