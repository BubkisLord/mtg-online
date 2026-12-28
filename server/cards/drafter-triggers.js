// Triggered-ability templates (card automation, lane B: Dec 2026). Fallbacks the drafter (drafter.js)
// calls when its own patterns don't read a trigger: more trigger words (triggerOn), more intervening
// "if"s (conditionOf), more sentences (sentence) and more trigger bodies (the whole text after the
// comma). Nothing here runs for a line the drafter already reads, so no card that drafts today changes.
// The engine side of these triggers is in game/triggers-more.js.
import { subjectOf, partOf, filterOf, sentence, countPhrase, withXCost, targetPhrase } from './drafter.js';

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
  const both = (x) => triggerOn(x) || moreTriggerOn(x, triggerOn); // the drafter's words, then these
  const w = words.replace(/^[A-Z][A-Za-z' ]+ — /, ''); // an ability word (Enrage, Pack tactics)
  if (STEPS[w]) return [{ on: STEPS[w] }];
  // Enrage: "Whenever ~ is dealt damage"; "Whenever a Dinosaur you control is dealt damage"; "Whenever
  // equipped creature is dealt damage" (the event's n is how much: "that much", "that many")
  let m = /^Whenever (.+?) is dealt damage$/.exec(w);
  if (m) { const s = subjectOf(m[1].replace(/^this creature$/, '~')); return s ? [{ on: 'dealtDamage', ...s }] : null; }
  // "Whenever you cast a spell from anywhere other than your hand" (Vega)
  if (w === 'Whenever you cast a spell from anywhere other than your hand') return [{ on: 'youCast', if: { eventNotFrom: 'hand' } }];
  if (w === 'Whenever an opponent discards a card') return [{ on: 'opponentDiscards' }];
  if (/^When(?:ever)? (?:~|this (?:artifact|creature|enchantment|permanent)) is put into a graveyard from the battlefield$/.test(w)) return [{ on: 'putIntoGraveyard' }];
  if (w === 'Whenever you sacrifice another permanent') return [{ on: 'youSacrifice' }];
  // "Whenever ~ becomes tapped" (game/triggers-more.js: a tap seen since the last look)
  if (/^Whenever (?:~|this (?:creature|artifact|permanent)) becomes tapped$/.test(w)) return [{ on: 'becomesTapped' }];
  // "Whenever you cast a red spell"
  if ((m = /^Whenever you cast an? (white|blue|black|red|green) spell$/.exec(w))) return [{ on: 'youCastSpell', spell: `spell.${m[1]}` }];
  if (w === "Whenever you cast a spell during an opponent's turn") return [{ on: 'youCastOnOpponentsTurn' }];
  if (w === 'Whenever you cast a spell from exile') return [{ on: 'youCastFromExile' }];
  if (w === 'Whenever a player sacrifices a permanent') return [{ on: 'anyoneSacrifices' }];
  // "Whenever another creature is put into your graveyard from the battlefield" (one you own)
  if (w === 'Whenever another creature is put into your graveyard from the battlefield') return [{ on: 'dies', who: 'creature.youOwn.other' }];
  // "When you cast this spell" (the spell on the stack: triggers.js castSelf)
  if (w === 'When you cast this spell' || w === 'When you cast ~') return [{ on: 'castSelf' }];
  // "Whenever another Goblin you control is put into a graveyard from the battlefield" (a creature: dies;
  // "an artifact you control": the same event, read from what it was)
  if ((m = /^Whenever ((?:an?|another) .+?) is put into a graveyard from the battlefield$/.exec(w))) { const s = subjectOf(m[1]); return s?.who ? [{ on: 'dies', ...s }] : null; }
  // "Whenever a creature you control becomes the target of a spell (or ability) an opponent controls"
  if ((m = /^Whenever ((?:an?|another) .+?) becomes the target of a spell( or ability)? an opponent controls$/.exec(w))) {
    const subj = m[1].replace(/^a creature or planeswalker you control$/, 'a creature or planeswalker you control');
    const s = subjectOf(subj) || (/^a creature or planeswalker you control$/.test(subj) ? { who: 'creature|planeswalker.you' } : null);
    if (s?.who) return [{ on: 'becomesTargetOfOpponent', ...s, ...(!m[2] && { if: { eventBySpell: true } }) }];
  }
  // Curses ("Enchant player"): game/triggers-more.js. `who` only tells the drafter that "it" is the attacker.
  if (w === 'Whenever enchanted player is attacked') return [{ on: 'enchantedPlayerAttacked' }];
  if (w === 'Whenever a player attacks enchanted player with one or more creatures') return [{ on: 'playerAttacksEnchanted' }];
  if (w === 'Whenever a creature attacks enchanted player') return [{ on: 'creatureAttacksEnchanted', who: 'creature' }];
  if (w === 'Whenever a land enchanted player controls enters') return [{ on: 'enchantedLandEnters' }];
  // "Whenever a creature you control becomes blocked", "Whenever another Goblin you control becomes blocked"
  if ((m = /^Whenever (an?|another) (.+?) becomes blocked$/.exec(w))) { const s = subjectOf(`${m[1]} ${m[2]}`); return s?.who ? [{ on: 'becomesBlocked', ...s }] : null; }
  // "Whenever a token you control leaves the battlefield" (read from how it was)
  if ((m = /^Whenever (an?|another) (.+?) leaves the battlefield$/.exec(w))) { const s = subjectOf(`${m[1]} ${m[2]}`); return s?.who ? [{ on: 'leaves', ...s }] : null; }
  if ((m = /^Whenever an? (land|creature|artifact|enchantment|instant|sorcery) card is put into your graveyard from anywhere$/.exec(w))) return [{ on: 'cardToYourGraveyard', filter: `card.${m[1]}` }]; // Skola Grovedancer
  if ((m = /^Whenever ((?:an?|another) .+?) is exiled from the battlefield$/.exec(w))) { const s = subjectOf(m[1]); return s?.who ? [{ on: 'exiledFromBattlefield', ...s }] : null; } // Soulherder
  if ((m = /^Whenever (~ or another .+?) leaves the battlefield$/.exec(w))) { const s = subjectOf(m[1]); return s?.who ? [{ on: 'leaves', ...s }] : null; } // Vela the Night-Clad
  // a subject with "with a +1/+1 counter on it" (Tenured Inkcaster), "without flying" (Luminous Broodmoth)
  if ((m = /^(Whenever (?:an?|another) .+?) with an? \+1\/\+1 counter on it( .+)$/.exec(w))) return withQual(both(m[1] + m[2]), 'withPlusCounter');
  if ((m = /^(Whenever (?:an?|another) .+?) without flying( .+)$/.exec(w))) return withQual(both(m[1] + m[2]), 'nonflying');
  if ((m = /^(Whenever (?:an?|another) .+?) with power equal to its toughness( .+)$/.exec(w))) return withQual(both(m[1] + m[2]), 'powerEqTough'); // Master Symmetrist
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
  // Kozilek: "if you have fewer than seven cards in hand" (then "draw cards equal to the difference")
  if ((m = /^you have fewer than (seven|\d+) cards in hand$/.exec(s))) return { handFewerThan: m[1] === 'seven' ? 7 : Number(m[1]) };
  return null;
}

// A recipient the drafter's recipient() doesn't read -> { to } or null.
export function moreRecipient(p) {
  // "Elf creatures get +2/+2 until end of turn" (Gempalm Strider): every creature of that type
  // "attacking creatures get +1/+0 until end of turn" (Targ Nar)
  let m = /^(?:all |each )?(other )?attacking creatures$/i.exec(p);
  if (m) return { to: `all:creature.attacking${m[1] ? '.other' : ''}` };
  // "each attacking creature with a +1/+1 counter on it" (Oran-Rief Ooze)
  if ((m = /^each (other )?attacking creature with an? \+1\/\+1 counter on it$/i.exec(p))) return { to: `all:creature.attacking.withPlusCounter${m[1] ? '.other' : ''}` };
  if ((m = /^(?!(?:Attacking|Blocking|Tapped|Untapped|Other|Token|Nontoken|Legendary|White|Blue|Black|Red|Green)\b)([A-Z][a-z]+) creatures$/.exec(p))) return { to: `all:creature.${m[1]}` };
  return null;
}

// One sentence the drafter's sentence() doesn't read -> { effects, target? } or null.
export function moreSentence(s, ctx = {}) {
  let m;
  // "up to two target creatures each get +1/+0 and gain indestructible until end of turn": the same as "get"
  if (/ each get /.test(s)) return sentence(s.replace(/ each get /, ' get '), ctx);
  // "destroy target artifact or enchantment that player controls" (after combat damage to a player: Trygon Predator)
  if ((m = /^(destroy|exile) target (.+?) that player controls$/i.exec(s)) && ctx.on?.some((o) => ['combatDamagePlayer', 'attacks'].includes(o))) {
    const r = sentence(`${m[1]} target ${m[2]}`, ctx);
    if (r?.target && !r.target.upTo && r.effects.length === 1) return { ...r, target: { ...r.target, filter: `${r.target.filter}.defending` } };
  }
  // "untap all lands you control", "untap all nonland permanents you control" (Wilderness Reclamation)
  if ((m = /^untap all (.+?) you control$/i.exec(s))) {
    const f = m[1] === 'permanents' ? 'permanent' : m[1] === 'nonland permanents' ? 'permanent.nonland' : filterOf(`${m[1].replace(/s$/, '')} you control`);
    if (f) return { effects: [{ untapAll: f.endsWith('.you') ? f : `${f}.you` }] };
  }
  // "search your library for an Elf card, reveal it, then shuffle and put that card on top" (Elvish Harbinger)
  // "search your library for a basic land card, reveal it, then shuffle and put that card on top" (Campus Guide); "a card" (Vampiric Tutor)
  if ((m = /^search your library for (a basic land card, reveal it|a card),? then shuffle and put that card on top$/i.exec(s))) return { effects: [{ search: { type: /basic/.test(m[1]) ? 'Basic Land' : '', to: 'top' } }] };
  if ((m = /^search your library for an? ([A-Z][a-z]+|land|creature|artifact|enchantment|instant|sorcery) card, reveal it, then shuffle and put that card on top$/i.exec(s))) return { effects: [{ search: { type: m[1][0].toUpperCase() + m[1].slice(1), to: 'top' } }] };
  // "… an instant or sorcery card, reveal it, then shuffle and put that card on top" (Mystical Tutor), "put the card on top" (Worldly Tutor)
  if ((m = /^search your library for an? ([a-z]+)(?: or ([a-z]+))? card, reveal it, then shuffle and put (?:that|the) card on top$/i.exec(s)) && [m[1], m[2] || 'land'].every((w) => /^(?:land|creature|artifact|enchantment|instant|sorcery|planeswalker)$/.test(w))) { const w = [m[1], m[2]].filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1)); return { effects: [{ search: { type: w[1] ? '' : w[0], ...(w[1] && { anyOf: w }), to: 'top' } }] }; }
  // "search your library for a card, put that card into your graveyard, then shuffle" (Entomb), "for up to three creature cards, put them …" (Buried Alive)
  if ((m = /^search your library for (?:an?|up to (two|three)) (?:(creature|land|artifact|enchantment|instant|sorcery) )?cards?, put (?:that card|it|them) into your graveyard, then shuffle$/i.exec(s))) return { effects: [{ search: { type: m[2] ? m[2][0].toUpperCase() + m[2].slice(1) : '', ...(m[1] && { n: m[1] === 'two' ? 2 : 3 }), to: 'graveyard' } }] };
  // "draw cards equal to the difference" after "if you have fewer than seven cards in hand" (Kozilek)
  if (/^draw cards equal to the difference$/i.test(s)) return { effects: [{ drawUpTo: 7 }] };
  // "put a land card from your hand onto the battlefield tapped" (Arboreal Grazer), "a creature card", "an Elf card"
  if ((m = /^put an? ((?:[A-Z][a-z]+ )?)(land|creature|artifact|enchantment|permanent|[A-Z][a-z]+) card from your hand onto the battlefield( tapped)?$/i.exec(s))) {
    const word = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
    const kind = m[2].toLowerCase() === 'permanent' ? null : word(m[2]);
    const cards = m[1].trim() ? { allTypes: [m[1].trim(), kind].filter(Boolean) } : kind ? { types: [kind] } : { types: ['Artifact', 'Creature', 'Enchantment', 'Land', 'Planeswalker', 'Battle'] };
    return { effects: [{ putFromHand: { cards, ...(m[3] && { tapped: true }) } }] };
  }
  // "return target Vampire or Wizard creature card from your graveyard to the battlefield" (Bloodline Necromancer)
  if ((m = /^return target ([A-Z][a-z]+)(?: or ([A-Z][a-z]+))? creature card from your graveyard to the battlefield( tapped)?$/i.exec(s))) return { target: { filter: `card.creature.yourGraveyard.${[m[1], m[2]].filter(Boolean).join('/')}` }, effects: [{ reanimate: m[3] ? 'tapped' : true }] };
  // "~ can attack this turn as though it didn't have defender" (Prismari Pledgemage; combat.js reads the keyword)
  // "Target creature with defender can attack this turn as though it didn't have defender." (Assault Formation)
  if ((m = /^(target creature(?: with defender)?(?: you control)?) can attack this turn as though it didn't have defender$/i.exec(s)) && targetPhrase(m[1])) return { target: targetPhrase(m[1]), effects: [{ grantKeyword: 'ignoreDefender', to: 'target' }] };
  if (/^(?:~|it|this creature) can attack this turn as though it didn't have defender$/i.test(s)) return { effects: [{ grantKeyword: 'ignoreDefender', to: ctx.it === 'target' ? 'target' : 'self' }] };

  // Frost Trickster: "That creature doesn't untap during its controller's next untap step."
  if (/^that creature doesn't untap during its controller's next untap step$/i.test(s) && ctx.it !== 'target' && ctx.on?.length && ctx.on.every((o) => o === 'blocks' || o === 'blockedBy')) return { effects: [{ skipNextUntap: true, to: 'eventOpponentCreature' }] }; // Wall of Frost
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

// "a land card", "a Goblin permanent card", "a permanent card with mana value 3 or less" -> a revealTop fit, or null
function fitsOf(phrase) {
  const m = /^an? ((?:[A-Za-z]+ )*?)(permanent )?card(?: with mana value (\d+) or less)?$/.exec(phrase.trim());
  if (!m) return null;
  const types = m[1].trim().split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1));
  if (types.some((t) => !/^[A-Z][a-z]+$/.test(t))) return null;
  return { ...(types.length && { types }), ...(m[2] && { permanent: true }), ...(m[3] && { mvLe: Number(m[3]) }) };
}
const WHERE = (s) => (/^into your hand$/.test(s) ? 'hand' : /^into your graveyard$/.test(s) ? 'graveyard' : /^onto the battlefield tapped$/.test(s) ? 'battlefieldTapped' : /^onto the battlefield$/.test(s) ? 'battlefield' : null);

// A trigger's body the drafter doesn't read -> a part { do, target?, may? } or null.
export function morePart(body, ctx = {}) {
  let m;
  // The top card of your library, sorted by what it is (Coiling Oracle, Matter Reshaper, Explorer's Scope)
  if ((m = /^(Reveal|Look at) the top card of your library\. (?:If it's (.+?), (you may )?put (?:it|that card) (into your hand|onto the battlefield(?: tapped)?)|(You may )?put (?:it|that card) (into your hand|onto the battlefield(?: tapped)?) if it's (.+?))(?:\. Otherwise, put (?:it|that card) (into your hand|into your graveyard))?\.?$/i.exec(body))) {
    const fits = fitsOf(m[2] || m[7]);
    const yes = WHERE(m[4] || m[6]);
    if (!fits || !yes) return null;
    return { do: [{ revealTop: { reveal: /^reveal/i.test(m[1]), fits, ...((m[3] || m[5]) && { may: true }), yes, no: m[8] ? WHERE(m[8]) : null } }] };
  }
  // "you may pay {2}{B}. If you do, …" (any mana cost; the drafter reads only {N}): asked as it resolves
  // (mayPay), the rest only when paid. "When you do, …" (a reflexive trigger) reads the same here.
  if ((m = /^You may pay ((?:\{[^}]+\})+)\. (?:If|When) you do, (.+?)\.?$/i.exec(body)) && !/\{X\}/.test(m[1])) {
    const inner = partOf(m[2][0].toUpperCase() + m[2].slice(1), ctx) || morePart(m[2][0].toUpperCase() + m[2].slice(1), ctx);
    if (!inner || inner.may || inner.do.some((e) => e.mark || e.ifMarked)) return null;
    return { ...inner, do: [{ mayPay: m[1], mark: 'paid' }, ...inner.do.map((e) => ({ ...e, ifMarked: 'paid' }))] };
  }
  // "you may sacrifice another artifact or creature. If you do, …" (kinds the drafter's own pattern doesn't read)
  if ((m = /^You may sacrifice (an?|another) (.+?)\. (?:If|When) you do, (.+?)\.?$/i.exec(body))) {
    const f = filterOf(`${m[2]} you control`);
    const inner = f && (partOf(m[3][0].toUpperCase() + m[3].slice(1), ctx) || morePart(m[3][0].toUpperCase() + m[3].slice(1), ctx));
    if (!inner || inner.may || inner.do.some((e) => e.mark || e.ifMarked)) return null;
    const filter = `${f.replace('.you', '')}${m[1].toLowerCase() === 'another' ? '.other' : ''}`;
    return { ...inner, do: [{ sacrificeEach: { filter, n: 1, label: m[2] }, to: 'you', mark: 'paid' }, ...inner.do.map((e) => ({ ...e, ifMarked: 'paid' }))] };
  }
  // Curses: "<what you get>. Each opponent attacking that player does the same." (the event's player is that
  // opponent, if any: game/triggers-more.js); "that attacking player may …"
  if ((m = /^(.+?)\. Each opponent attacking that player does the same\.?$/.exec(body)) && ctx.on?.includes('enchantedPlayerAttacked')) {
    const p = partOf(m[1], ctx);
    if (!p || p.target || p.may || p.do.some((e) => e.to && e.to !== 'you')) return null;
    return { do: [...p.do, { forEachPlayer: { to: 'eventPlayer', do: p.do } }] };
  }
  if ((m = /^That attacking player (may )?(.+?)\.?$/i.exec(body)) && ctx.on?.includes('playerAttacksEnchanted')) {
    const rest = m[2].replace(/^discard a card\. If the player does, they draw a card$/, 'discard a card. If you do, draw a card');
    const p = m[1] && /^discard a card\. If you do/.test(rest) ? partOf(`You may ${rest}`) : asked(partOf(rest[0].toUpperCase() + rest.slice(1)), rest);
    if (!p || p.target) return null;
    return { do: [{ forEachPlayer: { to: 'eventPlayer', do: p.do } }] };
  }
  // a loot: "you may draw a card. If you do, discard a card." (Murder of Crows, Riddlesmith)
  if (/^You may draw a card\. If you do, discard a card\.?$/i.test(body)) return asked(partOf('Draw a card, then discard a card', ctx), 'draw a card, then discard a card');
  // "you may return it to its owner's hand" about the creature a trigger watched (Grazilaxx)
  if (ctx.it === 'eventObject' && /^You may return (?:it|that creature) to its owner's hand\.?$/i.test(body)) return asked({ do: [{ toHand: true, to: 'eventObject' }] }, "return it to its owner's hand");
  // Gray Merchant: "each opponent loses X life, where X is your devotion to black. You gain life equal to the
  // life lost this way." (drainOpponents: what each opponent actually lost, added up)
  if ((m = /^Each opponent loses (?:X life, where X is your devotion to (white|blue|black|red|green)|life equal to (?:the number of )?(.+?)|(\d+) life)\. You gain life equal to the life lost this way\.?$/i.exec(body))) {
    const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    const count = m[2] && countPhrase(m[2]);
    if (m[2] && !count) return null;
    return { do: [{ drainOpponents: m[1] ? { devotion: [COLOR[m[1].toLowerCase()]] } : m[3] ? { n: Number(m[3]) } : { count } }] };
  }
  // "you may have this enchantment deal 1 damage to target player or planeswalker" (Boggart Shenanigans)
  if ((m = /^You may have (?:~|this \w+|it) deal (.+?)\.?$/i.exec(body))) { const p = partOf(`~ deals ${m[1]}`, ctx); return p && (p.target ? { ...p, may: true } : asked(p, `deal ${m[1]}`)); }
  // "this Vehicle", "this creature" where the drafter only reads "~" ("put a +1/+1 counter on this Vehicle and it gains menace")
  if (/\bthis (?:creature|Vehicle|artifact|enchantment|permanent)\b/.test(body)) {
    const b = body.replace(/\bthis (?:creature|Vehicle|artifact|enchantment|permanent)\b/g, '~');
    return partOf(b, ctx) || morePart(b, ctx);
  }
  // "put a +1/+1 counter on ~ and it gains menace until end of turn": two sentences
  if ((m = /^(Put an? [^.]+? counter on ~) and it (gains .+?)\.?$/i.exec(body))) return partOf(`${m[1]}. ~ ${m[2]}`, { ...ctx, it: 'self' });
  if (/\bthat (?:many|much)\b/.test(body)) {
    const p = partOf(body.replace(/\bthat (?:many|much)\b/g, String(THAT)), ctx);
    if (!p) return null;
    try { return withEventN(p); } catch { return null; }
  }
  return null;
}

// "When you cycle this card, …" -> the script's `cycled` part (game/triggers.js adds it to the cycling ability).
export function cycledLine(line, paysX = false) {
  const m = /^When you cycle (?:this card|~), (.+)$/.exec(line);
  if (!m) return null;
  const part = withXCost(paysX, () => partOf(m[1][0].toUpperCase() + m[1].slice(1).replace('reveal that card,', 'reveal it,'))); // "Cycling {X}{1}{U}": X is what was paid (Shark Typhoon)
  if (part?.may && !part.target && part.do.length === 1 && part.do[0].search) delete part.may; // finding nothing is the "no" (Krosan Tusker)
  if (!part || part.target2 || part.count || (part.may && !part.target)) return null;
  if (part.may) part.upTo = 1; // "you may have it deal …" (Gempalm Incinerator): with no target it does nothing
  return { ...(part.target && { target: part.target, ...(part.upTo && { upTo: part.upTo }) }), text: line, do: part.do };
}

