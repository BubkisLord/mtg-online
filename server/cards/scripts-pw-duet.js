// Planeswalkers scripted by Duet (see HANDOFF-planeswalkers.md for who does which). scripts-pw.js has the
// first batches and the shared helpers' shape. Every loyalty ability is { loyalty, speed: 'sorcery', text, …part }.

const L = (loyalty, text, part) => ({ cost: '', loyalty, speed: 'sorcery', text, ...part });
const X = (text, part) => ({ cost: '', loyalty: 0, loyaltyX: true, speed: 'sorcery', text, ...part }); // "−X"
const token = (name, pt, colors, types, keywords = [], extra = {}) => ({ name, pt, colors, types: `Token ${types}`, keywords, text: keywords.map((k) => k[0].toUpperCase() + k.slice(1)).join(', '), ...extra });
const emblem = (text, part) => ({ emblem: { text, ...part } });

export const PW_SCRIPTS_DUET = {
  'Gideon, Ally of Zendikar': { status: 'full', activated: [
    L(1, '+1: Until end of turn, Gideon becomes a 5/5 Human Soldier Ally creature with indestructible that’s still a planeswalker. Prevent all damage that would be dealt to him this turn.', { do: [{ animate: { pt: [5, 5], types: ['Human', 'Soldier', 'Ally'], keywords: ['indestructible'] }, to: 'self' }, { shieldSelf: true }] }),
    L(0, '0: Create a 2/2 white Knight Ally creature token.', { do: [{ createToken: token('Knight Ally', [2, 2], ['W'], 'Creature — Knight Ally') }] }),
    L(-4, '−4: You get an emblem with "Creatures you control get +1/+1."', { do: [emblem('Creatures you control get +1/+1.', { static: [{ anthem: [1, 1], filter: 'creature.you' }] })] }),
  ] },

  'Vivien Reid': { status: 'full', activated: [
    L(1, '+1: Look at the top four cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.', { do: [{ dig: { n: 4, kinds: [['Creature'], ['Land']], to: 'hand', rest: 'bottom' } }] }),
    L(-3, '−3: Destroy target artifact, enchantment, or creature with flying.', { target: 'artifact or enchantment or creature.flying', do: [{ destroy: true }] }),
    L(-8, '−8: You get an emblem with "Creatures you control get +2/+2 and have vigilance, trample, and indestructible."', { do: [emblem('Creatures you control get +2/+2 and have vigilance, trample, and indestructible.', { static: [{ anthem: [2, 2], filter: 'creature.you' }, { grant: ['vigilance', 'trample', 'indestructible'], filter: 'creature.you' }] })] }),
  ] },

  'Liliana of the Veil': { status: 'full', activated: [
    L(1, '+1: Each player discards a card.', { do: [{ discard: 1, to: 'eachPlayer' }] }),
    L(-2, '−2: Target player sacrifices a creature.', { target: 'player', do: [{ sacrificeEach: { filter: 'creature', n: 1, label: 'creature' }, to: 'target' }] }),
    L(-6, '−6: Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.', { target: 'player', do: [{ sacrificePile: true, to: 'target' }] }),
  ] },

  'Sorin, Lord of Innistrad': { status: 'full', activated: [
    L(1, '+1: Create a 1/1 black Vampire creature token with lifelink.', { do: [{ createToken: token('Vampire', [1, 1], ['B'], 'Creature — Vampire', ['lifelink']) }] }),
    L(-2, '−2: You get an emblem with "Creatures you control get +1/+0."', { do: [emblem('Creatures you control get +1/+0.', { static: [{ anthem: [1, 0], filter: 'creature.you' }] })] }),
    L(-6, '−6: Destroy up to three target creatures and/or other planeswalkers. Return each card put into a graveyard this way to the battlefield under your control.', { target: 'creature|planeswalker.other', upTo: 3, do: [{ destroyAndTake: true }] }),
  ] },

  'Ajani Unyielding': { status: 'full', activated: [
    L(2, '+2: Reveal the top three cards of your library. Put all nonland permanent cards revealed this way into your hand and the rest on the bottom of your library in any order.', { do: [{ revealSplit: { n: 3, kinds: ['Permanent'], non: ['Land'], hit: 'hand', miss: 'bottom' } }] }),
    L(-2, '−2: Exile target creature. Its controller gains life equal to its power.', { target: 'creature', do: [{ gainLife: { amount: 'targetPower', who: 'targetController' } }, { exile: true }] }),
    L(-9, '−9: Put five +1/+1 counters on each creature you control and five loyalty counters on each other planeswalker you control.', { do: [{ addCounter: 5, to: 'all:creature.you' }, { addCounter: { n: 5, kind: 'loyalty' }, to: 'all:planeswalker.you.other' }] }),
  ] },
};
