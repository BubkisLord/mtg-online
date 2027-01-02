// The cards fanned on the login page. They are written out here because the card API needs a login; their art doesn't. They open a preview like any other card.
import { rose, fanCards } from './kit.js';
import { installPreviewHandlers, primeCards } from './preview.js';
const C = (id, name, cost, color, type, text, pt, rarity, artist, set) => ({ id, name, cost, colors: [color], identity: [color], art: true, type, text, ...(pt && { pt }), rarity, artist, set, layout: 'normal', status: 'full' });
const CARDS = [
  C('cc187110-1148-4090-bbb8-e205694a39f5', 'Counterspell', '{U}{U}', 'U', 'Instant', 'Counter target spell.', null, 'uncommon', 'Zack Stella', 'dsc'),
  C('4b7ac066-e5c7-43e6-9e7e-2739b24a905d', 'Serra Angel', '{3}{W}{W}', 'W', 'Creature — Angel', 'Flying, vigilance', ['4', '4'], 'uncommon', 'Greg Staples', 'fdn'),
  C('f02557b0-f422-48cb-875e-2c814c39967d', 'Hellrider', '{2}{R}{R}', 'R', 'Creature — Devil', 'Haste\nWhenever a creature you control attacks, this creature deals 1 damage to the player or planeswalker it’s attacking.', ['4', '3'], 'rare', 'Svetlin Velinov', 'jmp'),
  C('68954295-54e3-4303-a6bc-fc4547a4e3a3', 'Llanowar Elves', '{G}', 'G', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], 'common', 'Kev Walker', 'fdn'),
  C('938b4e2c-88d9-4637-bc00-e228920c9a78', 'Murder', '{1}{B}{B}', 'B', 'Instant', 'Destroy target creature.', null, 'common', 'Allen Williams', 'j25'),
];
primeCards(Object.fromEntries(CARDS.map((c) => [c.id, c])));
installPreviewHandlers();
const side = document.querySelector('.login-side');
side.insertAdjacentHTML('afterbegin', `${rose()}<div class="card-fan"></div>`);
fanCards(side.querySelector('.card-fan'), CARDS).catch(() => {});
