// Mutate (rule 702.140): a creature spell cast for its mutate cost targets a non-Human creature you own and, as it resolves,
// goes over or under it. They are one creature from then on: what's on top, with the abilities of everything under it. It
// doesn't enter, so it keeps its counters, its Auras, and whether it can attack.
//   obj.mutate = { top: { card } | null (its own card is on top), below: [{ card, token, face }], parts: [the cards added] }
// layers.js reads top and below; zones.js sends parts along when it leaves. A copy of it copies what's on top.
import { removeObject } from './zones.js';
import { ask, record } from './triggers.js';

export function askMutate(game, o, host, name) {
  const onto = game.cardName(game.objects.get(host));
  ask(game, { pid: o.controller, kind: 'widen4', source: o.uid, prompt: `${name}: put it over or under ${onto}?`, options: [{ value: 'over', label: `Over (it becomes ${name})` }, { value: 'under', label: `Under (it stays ${onto})` }], min: 1, max: 1, resume: { what: 'mutate', uid: o.uid } });
}

export function mutateOnto(game, spell, host, name) {
  const o = game.objects.get(host), m = o.mutate, onto = game.cardName(o), over = spell.mutateSide === 'over';
  const own = { card: o.card, token: o.token, face: o.face || 0 };
  const shown = m?.top || o.copied || own, below = m?.below || [];
  o.mutate = {
    top: over ? { card: spell.card } : m?.top || null,
    below: over ? [shown, ...below] : [...below, { card: spell.card }],
    parts: [...(m?.parts || []), { card: spell.card, owner: spell.owner, isCommander: spell.isCommander, commanderId: spell.commanderId }],
  };
  removeObject(game, spell);
  record(game, { type: 'mutated', uid: o.uid, controller: o.controller });
  game.emit('resolve', { uid: spell.uid, newUid: o.uid, to: 'battlefield', scripted: true, text: `${name} mutated ${over ? 'over' : 'under'} ${onto}.` }, { by: null, manual: false });
}
