// Opening hands: the London mulligan (draw 7 every time, then bottom one card per mulligan).
// Commander's first mulligan is free. Everyone decides at the same time; play begins once all
// players still in the game have kept and bottomed.
import { GameError } from './errors.js';
import { zoneList, moveObject, drawCards, shuffleLibrary } from './zones.js';
import { beginPlay, living } from './turns.js';

const HAND = 7;

export function dealOpeningHands(game) {
  for (const p of game.players) {
    shuffleLibrary(game, p.id);
    drawCards(game, p.id, HAND, { quiet: true });
  }
  game.emit('info', { text: 'Opening hands are dealt: keep or mulligan.' });
}

const freeMulligans = (game) => (game.mode.freeMulligan ? 1 : 0);
export const cardsToBottom = (game, p) => Math.max(0, p.mulligans - freeMulligans(game));

function requireDeciding(game, p) {
  if (game.phase !== 'mulligan') throw new GameError('Mulligans are over');
  if (p.kept) throw new GameError('You already kept this hand');
}

export function mulligan(game, p) {
  requireDeciding(game, p);
  if (cardsToBottom(game, p) >= HAND) throw new GameError('You cannot mulligan any further');
  for (const uid of [...zoneList(game, 'hand', p.id)]) moveObject(game, game.objects.get(uid), 'library', { quiet: true });
  shuffleLibrary(game, p.id);
  drawCards(game, p.id, HAND, { quiet: true });
  p.mulligans += 1;
  const free = p.mulligans <= freeMulligans(game);
  game.emit('mulligan', { pid: p.id, n: p.mulligans, free, text: `${p.name} took a mulligan${free ? ' (free)' : ''} (${p.mulligans} so far).` }, { by: p.id, manual: true });
}

export function keep(game, p) {
  requireDeciding(game, p);
  p.kept = true;
  p.toBottom = Math.min(cardsToBottom(game, p), zoneList(game, 'hand', p.id).length);
  const tail = p.toBottom ? `, and puts ${p.toBottom} card${p.toBottom === 1 ? '' : 's'} on the bottom` : '';
  game.emit('keep', { pid: p.id, text: `${p.name} keeps ${HAND - p.toBottom}${tail}.` }, { by: p.id, manual: true });
  maybeBeginPlay(game);
}

// After keeping: the chosen hand cards go to the bottom of the library, in the order given.
export function bottom(game, p, uids) {
  if (game.phase !== 'mulligan' || !p.kept) throw new GameError('Keep your hand first');
  if (!Array.isArray(uids) || !uids.length) throw new GameError('Pick the cards to put on the bottom');
  if (uids.length > p.toBottom) throw new GameError(`Put only ${p.toBottom} card${p.toBottom === 1 ? '' : 's'} on the bottom`);
  const hand = zoneList(game, 'hand', p.id);
  if (new Set(uids).size !== uids.length || uids.some((u) => !hand.includes(u))) throw new GameError('Those cards are not all in your hand');
  for (const uid of uids) moveObject(game, game.objects.get(uid), 'library', { index: -1, quiet: true });
  p.toBottom -= uids.length;
  game.emit('bottom', { pid: p.id, n: uids.length, text: `${p.name} put ${uids.length} card${uids.length === 1 ? '' : 's'} on the bottom of their library.` }, { by: p.id, manual: true });
  maybeBeginPlay(game);
}

export function maybeBeginPlay(game) {
  if (game.phase === 'mulligan' && living(game).every((p) => p.kept && p.toBottom === 0)) beginPlay(game);
}
