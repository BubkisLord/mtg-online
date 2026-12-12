// Filters: which objects or players a script's words mean. A filter is a dot-separated string, read
// left to right: a kind, then qualifiers that must all hold.
//
//   kinds:      either of two: artifact|enchantment, creature|planeswalker ·
//               any (creature, player or planeswalker) · player · opponent · creature · permanent ·
//               planeswalker · land · artifact · enchantment · spell · card (in a graveyard)
//   qualifiers: you / notYou (controlled by the source's controller, or not) · other (not the source) ·
//               attacking · tapped · untapped · withCounter · basic · yourGraveyard ·
//               equipped / enchanted (what the source is attached to) ·
//               a colour word (black, white…) · nonX (nonblack, nonland, noncreature, nonAngel) ·
//               a capitalised word is a type or subtype (Knight, Angel, Land)
//
//   matches(game, filter, target, ctx) -> boolean
//     target: an object, or a player id; ctx: { source: uid, controller: pid }
import { faceOf } from './layers.js';

const COLOR = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const TYPE_WORDS = ['creature', 'land', 'artifact', 'enchantment', 'planeswalker', 'instant', 'sorcery', 'battle'];

function typeLine(game, o) {
  if (o.faceDown) return 'Creature';
  return String(faceOf(game, o).type || '');
}
const hasType = (line, word) => new RegExp(`\\b${word}\\b`, 'i').test(line);
const colorsOf = (game, o) => (o.faceDown ? [] : faceOf(game, o).colors || []);

export function matches(game, filter, target, ctx = {}) {
  const [kind, ...quals] = String(filter).split('.');
  // "artifact|enchantment.notYou": either kind, with the same qualifiers
  if (kind.includes('|')) return kind.split('|').some((k) => matches(game, [k, ...quals].join('.'), target, ctx));
  const isPlayer = typeof target === 'string';
  if (isPlayer) {
    const p = game.playerById(target);
    if (!p || p.lost) return false;
    if (!['any', 'player', 'opponent'].includes(kind)) return false;
    if (kind === 'opponent' && target === ctx.controller) return false;
    for (const q of quals) {
      if (q === 'you' && target !== ctx.controller) return false;
      if (q === 'notYou' && target === ctx.controller) return false;
    }
    return true;
  }
  const o = target;
  if (!o) return false;
  const line = typeLine(game, o);
  switch (kind) {
    case 'any': if (o.zone !== 'battlefield' || !(hasType(line, 'Creature') || hasType(line, 'Planeswalker'))) return false; break;
    case 'player': case 'opponent': return false;
    case 'permanent': if (o.zone !== 'battlefield') return false; break;
    case 'spell': if (o.zone !== 'stack' || o.ability) return false; break;
    case 'card': if (o.zone !== 'graveyard') return false; break;
    default:
      if (!TYPE_WORDS.includes(kind)) return false;
      if (o.zone !== 'battlefield' || !hasType(line, kind)) return false;
  }
  for (const q of quals) {
    if (q === 'you') { if (o.controller !== ctx.controller) return false; continue; }
    if (q === 'notYou') { if (o.controller === ctx.controller) return false; continue; }
    if (q === 'other') { if (o.uid === ctx.source) return false; continue; }
    if (q === 'attacking') { if (!o.attacking) return false; continue; }
    if (q === 'tapped') { if (!o.tapped) return false; continue; }
    if (q === 'untapped') { if (o.tapped) return false; continue; }
    if (q === 'equipped' || q === 'enchanted') { if (game.objects.get(ctx.source)?.attachedTo !== o.uid) return false; continue; }
    if (q === 'withCounter') { if (!Object.values(o.counters || {}).some((n) => n > 0)) return false; continue; }
    if (q === 'basic') { if (!hasType(line, 'Basic')) return false; continue; }
    if (q === 'yourGraveyard') { if (o.zone !== 'graveyard' || o.owner !== ctx.controller) return false; continue; }
    if (COLOR[q]) { if (!colorsOf(game, o).includes(COLOR[q])) return false; continue; }
    const non = /^non(.+)$/.exec(q);
    if (non) {
      const w = non[1];
      if (COLOR[w.toLowerCase()]) { if (colorsOf(game, o).includes(COLOR[w.toLowerCase()])) return false; continue; }
      if (hasType(line, w)) return false;
      continue;
    }
    if (/^[A-Z]/.test(q)) { if (!hasType(line, q)) return false; continue; }
    if (TYPE_WORDS.includes(q)) { if (!hasType(line, q)) return false; continue; }
    throw new Error(`Unknown filter word "${q}" in ${filter}`);
  }
  return true;
}
