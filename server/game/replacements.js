// Rules system 4: replacement effects that ask about the battlefield as damage, tokens or zone moves happen. Each reads the
// permanents' scripts directly (not allStatics), as it is asked from deep inside damage and zone moves.
import { characteristics } from './layers.js';
import { scriptByName } from '../cards/registry.js';

const scripted = (game, pid, key) => game.zones.battlefield.map((u) => game.objects.get(u)).filter((x) => x && !x.faceDown && (pid == null || x.controller === pid) && scriptByName(game.card(x.card)?.name, game.card(x.card))?.[key]);

// Temple Altisaur: "If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage."
export function altisaurCap(game, o, n) {
  if (!(n > 1) || !o || o.zone !== 'battlefield') return n;
  const temples = scripted(game, o.controller, 'altisaur').filter((x) => x.uid !== o.uid);
  return temples.length && /\bDinosaur\b/.test(characteristics(game, o).type) ? 1 : n;
}
// Umbra Mystic: "Auras attached to permanents you control have umbra armor."
export const umbraMystic = (game, o) => !!o && scripted(game, o.controller, 'aurasUmbra').length > 0;
// Undead Alchemist: "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards."
export const zombieMills = (game, src) => !!src && scripted(game, src.controller, 'zombiesMill').length > 0 && /\bZombie\b/.test(characteristics(game, src).type);
// Chatterfang: "those tokens plus that many 1/1 green Squirrel creature tokens are created instead"
export const extraSquirrels = (game, pid) => scripted(game, pid, 'extraSquirrels').length;
// Donatello, the Brains: "those tokens plus a Mutagen token are created instead"
export const extraMutagens = (game, pid) => scripted(game, pid, 'plusMutagen').length;
// Stridehangar Automaton: "those tokens plus an additional 1/1 colorless Thopter artifact creature token with flying are created instead"
export const extraThopters = (game, pid) => scripted(game, pid, 'plusThopter').length;
