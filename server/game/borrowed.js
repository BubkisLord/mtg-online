// "Has all activated abilities of all creature cards exiled with it" (Dark Impostor), "Foods you control have all activated
// abilities of all creature cards exiled with this creature" (Hazel's Brewmaster), "Mairsil has all activated abilities of all
// cards you own in exile with cage counters on them" and "Koh has all activated and triggered abilities of the last chosen card".
// A permanent's script says what it borrows from: { borrowActivated: { filter, cage?, onceEach?, chosen? } } or
// { grantBorrowed: { filter (what gets them), from (cards exiled with this permanent) } }. Cards exiled by a permanent's ability
// carry `exiledWith` (effects.js exile).
import { oncePerView, scriptOf, scriptPart, faceOf, characteristics } from './layers.js';
import { matches } from './targets-filter.js';
import { KEYWORDS } from '../cards/keywords.js';
import { mimicked } from './effects-widen5.js';

export const exiledWithSource = (game, src) => [...game.objects.values()].filter((x) => x.zone === 'exile' && src && (x.exiledWith === src || x.exiledUntil === src));

// the activated abilities a card shows (its script's and its keywords'), not mana or loyalty abilities
function printedActivated(game, x) {
  const out = [];
  for (const def of scriptOf(game, x)?.activated || []) if (!def.from && def.loyalty == null && !def.manual) out.push(def);
  const f = faceOf(game, x);
  for (const k of (f.keywords || []).map((w) => w.toLowerCase())) {
    const make = KEYWORDS[k]?.activated;
    if (make) for (const def of [].concat(make(f.text) || [])) out.push(def);
  }
  return out;
}

function sourcesFor(game, holder, spec) {
  if (spec.chosen) { const x = game.objects.get(holder.borrowChosen); return x?.zone === 'exile' ? [x] : []; }
  if (spec.top) { const x = game.objects.get(game.zones.byPlayer[holder.controller]?.library?.[0]); return x && matches(game, spec.top, { ...x, zone: 'graveyard' }, { controller: holder.controller, source: holder.uid }) ? [x] : []; } // Conspicuous Snoop
  if (spec.foes) return game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => !x.faceDown && matches(game, spec.foes, x, { controller: holder.controller, source: holder.uid })); // Drana and Linvala
  if (spec.allies) return mimicked(game, holder); // Marvin, Murderous Mimic: "all activated abilities of creatures you control that don't have the same name"
  const pool = spec.cage
    ? [...game.objects.values()].filter((x) => x.zone === 'exile' && x.owner === holder.controller && x.counters?.cage > 0)
    : exiledWithSource(game, holder.uid);
  return pool.filter((x) => !spec.filter || matches(game, spec.filter, x, { controller: holder.controller, source: holder.uid }));
}

const tagged = (game, x, def, spec) => ({ ...def, text: `${def.text || def.cost} (${game.cardName(x)}'s)`, borrowedFrom: x.uid, ...(spec.onceEach && { timesPerTurn: 1 }), ...(spec.anyMana && { anyMana: true }) }); // anyMana: "mana of any color to activate those abilities"

// the permanents that lend abilities to others: [[object, its grantBorrowed]]
const lenders = (game) => game.zones.battlefield.map((u) => { const b = game.objects.get(u); return [b, b && scriptOf(game, b)?.grantBorrowed]; }).filter(([, g]) => g);

// what `o` (a permanent) borrows
export function borrowedActivated(game, o) {
  if (o.zone !== 'battlefield') return [];
  const out = [];
  const spec = scriptOf(game, o)?.borrowActivated;
  if (spec) for (const x of sourcesFor(game, o, spec)) for (const def of printedActivated(game, x)) out.push(tagged(game, x, def, spec));
  for (const card of o.temp?.borrowCards || []) { const x = { uid: `borrowed-${card}`, card, face: 0, zone: 'exile', owner: o.owner, controller: o.controller }; for (const def of printedActivated(game, x)) out.push(tagged(game, x, def, {})); } // Havengul Lich
  for (const [b, g] of oncePerView(game, 'grantBorrowed', () => lenders(game))) {
    if (!matches(game, g.filter, o, { controller: b.controller, source: b.uid })) continue;
    for (const x of sourcesFor(game, b, { ...g, filter: g.only })) for (const def of printedActivated(game, x)) out.push(tagged(game, x, def, g));
  }
  return out;
}

// the cards whose mana abilities `o` borrows (Agatha's Soul Cauldron: { grantBorrowed: { …, mana: true } })
export function borrowedMana(game, o) {
  if (o.zone !== 'battlefield') return [];
  // Drana and Linvala: the mana abilities of creatures opponents control too (not those of another Drana, which would go round for ever)
  const own = scriptPart(game, o, 'borrowActivated');
  const foes = own?.foes ? sourcesFor(game, o, own).filter((x) => !scriptPart(game, x, 'borrowActivated')?.foes) : [];
  return [...foes, ...oncePerView(game, 'grantBorrowed', () => lenders(game)).filter(([b, g]) => g.mana && matches(game, g.filter, o, { controller: b.controller, source: b.uid })).flatMap(([b, g]) => sourcesFor(game, b, { ...g, filter: g.only }))];
}

// Koh: "and triggered abilities of the last chosen card"
export function borrowedTriggers(game, o) {
  const spec = o.zone === 'battlefield' && scriptOf(game, o)?.borrowActivated;
  if (!spec?.triggers) return [];
  return sourcesFor(game, o, spec).flatMap((x) => (scriptOf(game, x)?.triggers || []).map((t) => ({ ...t, from: 'card' })));
}
export const borrowedName = (game, o) => characteristics(game, o).name;
