// "Add a rule" in the card editor: pick when, what, how much and at what, and it writes the sentence, worded the way real
// cards are, so the table reads it (test/rule-builder.test.js checks every combination plays by itself).
//   whenFor(type), WHAT: the menus · ruleText({ when, what, n, at, cost, tap, token, keyword }, { type, name }) -> one line of rules text
const NUM = ['zero', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n, noun) => `${NUM[n]} ${noun}${n === 1 ? '' : 's'}`;
export const isSpell = (type) => /\b(Instant|Sorcery)\b/.test(type);
const isCreature = (type) => /\bCreature\b/.test(type);
export const selfName = (type) => `this ${/\b(creature|artifact|enchantment|land)\b/i.exec(isCreature(type) ? 'creature' : type)?.[1].toLowerCase() || 'permanent'}`;

const WHEN = [
  { id: 'cast', label: 'When it resolves', spell: true, text: () => '' },
  { id: 'enters', label: 'When it enters', text: (me) => `When ${me} enters, ` },
  { id: 'attacks', label: 'Whenever it attacks', creature: true, text: (me) => `Whenever ${me} attacks, ` },
  { id: 'hits', label: 'Whenever it deals combat damage to a player', creature: true, text: (me) => `Whenever ${me} deals combat damage to a player, ` },
  { id: 'dies', label: 'When it dies', creature: true, text: (me) => `When ${me} dies, ` },
  { id: 'upkeep', label: 'At the start of your turn (upkeep)', text: () => 'At the beginning of your upkeep, ' },
  { id: 'end', label: 'At the end of your turn', text: () => 'At the beginning of your end step, ' },
  { id: 'land', label: 'Whenever you play a land', text: () => 'Whenever a land you control enters, ' },
  { id: 'friend', label: 'Whenever another creature joins you', text: () => 'Whenever another creature you control enters, ' },
  { id: 'spell', label: 'Whenever you cast an instant or sorcery', text: () => 'Whenever you cast an instant or sorcery spell, ' },
  { id: 'pay', label: 'When you pay a cost', cost: true, text: (me, r) => `${[r.cost, r.tap && '{T}'].filter(Boolean).join(', ') || '{1}'}: ` },
];
export const whenFor = (type) => WHEN.filter((w) => (isSpell(type) ? w.spell : !w.spell && (!w.creature || isCreature(type))));

const ANY = [['any', 'Anything'], ['creature', 'A creature'], ['player', 'A player'], ['opponents', 'Each opponent']];
const THINGS = [['creature', 'A creature'], ['artifact', 'An artifact'], ['enchantment', 'An enchantment'], ['nonland permanent', 'Anything but a land']];
export const WHAT = [
  { id: 'draw', label: 'Draw cards', n: 'Cards', text: (r) => `draw ${count(r.n, 'card')}` },
  { id: 'damage', label: 'Deal damage', n: 'Damage', at: ANY, text: (r, c) => `${isSpell(c.type) ? c.name : c.pays || c.other ? c.me : 'it'} deals ${r.n} damage to ${{ any: 'any target', creature: 'target creature', player: 'target player', opponents: 'each opponent' }[r.at]}` },
  { id: 'gain', label: 'Gain life', n: 'Life', text: (r) => `you gain ${r.n} life` },
  { id: 'lose', label: 'Opponents lose life', n: 'Life', text: (r) => `each opponent loses ${r.n} life` },
  { id: 'destroy', label: 'Destroy', at: THINGS, text: (r) => `destroy target ${r.at}` },
  { id: 'exile', label: 'Exile', at: THINGS, text: (r) => `exile target ${r.at}` },
  { id: 'bounce', label: 'Return to its owner’s hand', at: THINGS, text: (r) => `return target ${r.at} to its owner's hand` },
  { id: 'token', label: 'Create creatures', n: 'How many', token: true, text: ({ n, token: t }) => `create ${n === 1 ? 'a' : NUM[n]} ${t.p}/${t.t} ${t.color} ${t.kind} creature token${n === 1 ? '' : 's'}` },
  { id: 'counter', label: 'Put +1/+1 counters', n: 'Counters', at: [['self', 'On itself', 'creature'], ['creature', 'On a creature'], ['each', 'On each creature you control']], text: (r, c) => `put ${count(r.n, '+1/+1 counter')} on ${{ self: c.me, creature: 'target creature', each: 'each creature you control' }[r.at]}` },
  { id: 'pump', label: 'Make a creature bigger this turn', n: 'By', at: [['creature', 'Any creature'], ['self', 'Itself', 'creature'], ['yours', 'All your creatures']], text: (r, c) => `${{ self: c.me, creature: 'target creature', yours: 'creatures you control' }[r.at]} get${r.at === 'yours' ? '' : 's'} +${r.n}/+${r.n} until end of turn` },
  { id: 'discard', label: 'Make a player discard', n: 'Cards', at: [['player', 'A player you choose'], ['opponents', 'Each opponent']], text: (r) => `${r.at === 'player' ? 'target player' : 'each opponent'} discards ${count(r.n, 'card')}` },
  { id: 'scry', label: 'Scry (look at your next cards)', n: 'Cards', text: (r) => `scry ${r.n}` },
  { id: 'negate', label: 'Counter a spell', spell: true, text: () => 'counter target spell' },
  { id: 'keyword', label: 'Give it a keyword', creature: true, keyword: true, text: (r) => r.keyword },
];
export const whatFor = (type) => WHAT.filter((w) => (!w.spell || /\bInstant\b/.test(type)) && (!w.creature || isCreature(type)));
export const atFor = (what, type) => (what.at || []).filter(([, , only]) => !only || isCreature(type));
export const KEYWORDS = ['Flying', 'Vigilance', 'Trample', 'Haste', 'Lifelink', 'Deathtouch', 'First strike', 'Double strike', 'Reach', 'Menace', 'Hexproof', 'Indestructible', 'Defender', 'Flash', 'Prowess'];
export const TOKEN_COLORS = ['white', 'blue', 'black', 'red', 'green', 'colorless'];

export function ruleText(rule, { type, name }) {
  const what = WHAT.find((w) => w.id === rule.what);
  if (what.keyword) return what.text(rule);
  const when = WHEN.find((w) => w.id === rule.when), me = selfName(type);
  const kind = String(rule.token?.kind || '').trim() || 'Soldier';
  const r = { ...rule, n: Math.min(10, Math.max(1, Math.round(rule.n) || 1)), token: { color: 'white', p: 1, t: 1, ...rule.token, kind: kind[0].toUpperCase() + kind.slice(1) } };
  const said = what.text(r, { type, me, name: String(name || '').trim() || 'This spell', pays: when.cost, other: ['upkeep', 'end', 'land', 'friend', 'spell'].includes(when.id) });
  const start = when.text(me, r);
  return `${!start || when.cost ? `${start}${said[0].toUpperCase()}${said.slice(1)}` : start + said}.`;
}
