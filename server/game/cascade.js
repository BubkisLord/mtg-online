// Cascade (702.85): when you cast a spell with cascade, exile cards from the top of your library until
// you exile a nonland card with lesser mana value. You may cast it without paying its mana cost; then
// the exiled cards that weren't cast go on the bottom in a random order. Each instance triggers apart.
//
// Run as the spell is cast (sandbox.js cast), like storm: the cards are exiled at once and the caster
// answers a choice (which holds the stack): cast the hit (at one of its targets, when it has one) or
// not. A hit whose casting needs more than that (modes, two targets) stays free to cast from exile
// while the cascading spell is on the stack; it goes to the bottom when that spell leaves.
import { zoneList, moveObject } from './zones.js';
import { castFaces, isLandType } from './mana.js';
import { manaValueOf } from './targets-filter.js';
import { legalTargets, targetCount, targetName } from './targets.js';
import { scriptFor, targetedPart } from './effects.js';
import { ask } from './triggers.js';
import { shuffle } from './util.js';

// How many times a card cascades: "Cascade" lines, "Cascade, cascade", outside reminder text.
export function cascadeCount(card) {
  const text = String(card?.faces?.[0]?.text ?? card?.text ?? '').replace(/\([^)]*\)/g, '');
  let n = 0;
  for (const line of text.split('\n')) if (/^\s*cascade\b/i.test(line)) n += (line.match(/\bcascade\b/gi) || []).length;
  return n || ((card?.keywords || []).some((k) => /^cascade$/i.test(k)) ? 1 : 0);
}

const toBottom = (game, uids) => {
  for (const u of shuffle([...uids])) { const o = game.objects.get(u); if (o?.zone === 'exile') moveObject(game, o, 'library', { index: -1, by: null, quiet: true }); }
};

// Exile until a hit, then ask. `left`: how many more cascades after this one.
export function startCascade(game, p, spell, left) {
  if (left <= 0 || spell?.zone !== 'stack') return;
  const lib = zoneList(game, 'library', p.id);
  const mv = manaValueOf(game, spell);
  const missed = [];
  let hit = null;
  while (lib.length) {
    const { obj } = moveObject(game, game.objects.get(lib[0]), 'exile', { by: null, quiet: true });
    if (!obj) break;
    const card = game.card(obj.card);
    const front = card?.faces?.[0]?.type ?? card?.type ?? '';
    if (!isLandType(front) && manaValueOf(game, obj) < mv) { hit = obj; break; }
    missed.push(obj.uid);
  }
  const name = game.cardName(spell);
  const seen = missed.length ? `, exiling ${missed.length} card${missed.length === 1 ? '' : 's'} first` : '';
  if (!hit) {
    toBottom(game, missed);
    game.emit('cascade', { uid: spell.uid, text: `Cascade (${name}): no card with mana value less than ${mv}${seen}; they go to the bottom.` }, { by: null, manual: false });
    startCascade(game, p, spell, left - 1);
    return;
  }
  const hitName = game.cardName(hit);
  game.emit('cascade', { uid: spell.uid, text: `Cascade (${name}): ${p.name} exiled ${hitName}${seen}.` }, { by: null, manual: false });
  const face = castFaces(game.card(hit.card)).find((f) => !isLandType(f.type))?.face ?? 0;
  const script = scriptFor(game, hit, face);
  const part = targetedPart(script);
  const options = [];
  let later = false;
  if (script?.modes || script?.choose) later = true;
  else if (part) {
    const [min, max] = targetCount(part);
    if (part.target2 || min !== 1 || max !== 1) later = true;
    else {
      const legal = legalTargets(game, { ...hit, zone: 'stack', face, controller: p.id }, part, p.id);
      // their things first: what a free spell usually wants
      const theirs = (u) => (game.playerById(u) ? u !== p.id : game.objects.get(u)?.controller !== p.id);
      for (const u of [...legal].sort((a, b) => theirs(b) - theirs(a))) options.push({ value: `at:${u}`, label: `Cast ${hitName} at ${targetName(game, u)}` });
    }
  } else options.push({ value: 'cast', label: `Cast ${hitName} free`, card: hit.card });
  if (later) options.push({ value: 'later', label: `Cast ${hitName} free (choose its modes and targets from exile)`, card: hit.card });
  options.push({ value: 'no', label: `Don't cast it (to the bottom)` });
  ask(game, { pid: p.id, kind: 'cascade', private: false, prompt: `Cascade: cast ${hitName} without paying its mana cost?`, options, min: 1, max: 1, resume: { spell: spell.uid, hit: hit.uid, face, missed, left: left - 1 } });
}

// The caster's answer. cast(p, action): the cast action (sandbox.js), free because the hit is marked so.
export function cascadeChose(game, p, c, values, cast) {
  const { spell, hit, face, missed, left } = c.resume;
  const o = game.objects.get(hit);
  const v = values[0];
  toBottom(game, missed);
  if (o?.zone === 'exile' && v !== 'no') {
    o.playableBy = { pid: p.id, turn: game.turn?.number, free: true };
    if (v === 'later') {
      o.playableBy.cascade = spell;
      const s = game.objects.get(spell);
      if (s) (s.cascadeHits ||= []).push(hit);
    } else {
      try {
        cast(p, { uid: hit, face, ...(v.startsWith('at:') && { targets: [v.slice(3)] }) });
      } catch (e) {
        o.playableBy.cascade = spell; // couldn't cast it now (its target left): still free while the spell is there
        const s = game.objects.get(spell);
        if (s) (s.cascadeHits ||= []).push(hit);
        game.emit('cascade', { text: `${game.cardName(o)} couldn't be cast right away (${e.message}); it can still be cast free from exile.` }, { by: null, manual: false });
      }
    }
  } else if (o?.zone === 'exile') {
    toBottom(game, [hit]);
    game.emit('cascade', { text: `${p.name} didn't cast ${game.cardName(o)}; it went to the bottom.` }, { by: p.id });
  }
  const s = game.objects.get(spell);
  if (s?.zone === 'stack') startCascade(game, p, s, left);
}

// The cascading spell left the stack: a hit nobody cast goes to the bottom.
export function cascadeEnds(game, old) {
  if (!old?.cascadeHits?.length) return;
  const stay = old.cascadeHits.filter((u) => { const o = game.objects.get(u); return o?.zone === 'exile' && o.playableBy?.cascade === old.uid; });
  for (const u of stay) delete game.objects.get(u).playableBy;
  toBottom(game, stay);
}
