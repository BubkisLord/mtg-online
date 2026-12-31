// Feats: the odd, go-out-of-your-way things a player did this game (public/achievements.js names them). The ones that
// happen at a moment are marked as they happen; the ones about how a game was won are worked out as it ends. They sit in
// the tally (tally.js), so undo and a replay keep them right, and reach a player's record with the rest (server/stats.js).
//   game.tally[pid].feats = { [id]: turn }
import { tallyOf, mark, hitsOn } from './tally.js';
import { characteristics, withStaticsMemo } from './layers.js';

const QUIT = new Set(['concede', 'left', 'time']);
// Why a player is out. With the sandbox on they click Concede once the table says they've lost: that is no concession.
export const outReason = (p) => (p.lossReason === 'concede' && p.lossHint) || p.lossReason || null;
const isToken = (o) => !!o.token && !o.token.spellCopy;
const stolen = (o, pid) => !isToken(o) && !!o.owner && o.owner !== pid;

// A player goes out (turns.js playerLeaves, and gameOver for those who fell together): who did it, and how.
export function noteOut(game, p) {
  if (game.phase !== 'playing' || p.featOut) return;
  p.featOut = true;
  const hits = outReason(p) === 'life' ? hitsOn(game, p.id) : []; // the damage that finished them; none if they lost life some other way
  if (!hits.length) return;
  if (hits.every((h) => h.pid === p.id)) return mark(game, p.id, 'own-goal');
  const by = hits.find((h) => h.pid !== p.id).pid, mine = hits.filter((h) => h.pid === by);
  if (mine.length !== hits.length) return; // more than one player's work
  if (hits.length === 1 && hits[0].n === 1) mark(game, by, 'paper-cut');
  if (hits.every((h) => h.token)) mark(game, by, 'token-gesture');
  if (hits.some((h) => h.stolen)) mark(game, by, 'stolen-thunder');
  if (p.life <= -20) mark(game, by, 'overkill');
  const t = tallyOf(game, by), turn = game.turn?.number ?? 0;
  t.outs = t.outs?.turn === turn ? { turn, n: t.outs.n + 1 } : { turn, n: 1 };
  if (t.outs.n >= 2) mark(game, by, 'double-kill');
}

// The table as a turn starts and as the game ends: boards that are something to see.
export function noteBoard(game) {
  if (game.phase !== 'playing') return;
  withStaticsMemo(game, () => {
    for (const p of game.players) {
      if (p.lost) continue;
      if ((game.zones.byPlayer[p.id]?.hand.length || 0) >= 15) mark(game, p.id, 'hoarder');
      const mine = game.zones.battlefield.map((u) => game.objects.get(u)).filter((o) => o?.controller === p.id && !o.phasedOut);
      if (mine.filter((o) => stolen(o, p.id)).length >= 4) mark(game, p.id, 'grand-heist');
      let creatures = 0, walkers = 0;
      const kin = {};
      for (const o of mine) {
        const c = characteristics(game, o);
        if (/\bPlaneswalker\b/.test(c.type || '')) walkers++;
        if (!c.creature) continue;
        creatures++;
        if (c.power >= 20) mark(game, p.id, 'absolute-unit');
        if (!isToken(o) && !o.faceDown) for (const k of new Set(String(c.type || '').split('—')[1]?.split(/\s+/).filter((x) => x && !NOT_KIN.has(x)) || [])) kin[k] = (kin[k] || 0) + 1;
      }
      if (creatures >= 30) mark(game, p.id, 'the-horde');
      if (walkers >= 3) mark(game, p.id, 'war-council');
      if (Math.max(0, ...Object.values(kin)) >= 8) mark(game, p.id, 'family-reunion');
    }
  });
}
// words after the dash that aren't creature types: an animated land, an artifact or enchantment creature
const NOT_KIN = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Equipment', 'Vehicle', 'Aura', 'Saga', 'Shrine', 'Food', 'Treasure', 'Clue', 'Background', 'Gate']);

// The game is over (turns.js gameOver, while it still counts as being played).
export function finishFeats(game, winner) {
  if (game.phase !== 'playing') return;
  noteBoard(game);
  for (const p of game.players) if (p.lost) noteOut(game, p);
  for (const p of game.players) {
    const t = tallyOf(game, p.id);
    if (Object.entries(t.cards).some(([, c]) => c.played >= 5 && c.card && game.card(c.card) && !/\bLand\b/.test(game.card(c.card).type || ''))) mark(game, p.id, 'groundhog-day');
    if (!winner && game.players.every((x) => x.lost && !QUIT.has(outReason(x)))) mark(game, p.id, 'everybody-loses');
  }
  const w = winner && game.playerById(winner), others = game.players.filter((x) => x !== w);
  if (!w || !others.length || others.some((x) => QUIT.has(outReason(x)))) return; // a win someone handed over proves nothing
  const t = tallyOf(game, w.id), won = (id, ok) => { if (ok) mark(game, w.id, id); };
  const hurt = t.hurt || (w.lastLife != null && w.life < w.lastLife), low = Math.min(t.low ?? w.life, w.life);
  won('pacifist', !t.attacks);
  won('not-a-scratch', !hurt);
  won('back-from-the-dead', low <= 3 && w.life >= 20);
  won('glass-half-full', (w.mulligans || 0) >= 2);
  won('shoestring', t.lands <= 3);
  won('full-spectrum', ['W', 'U', 'B', 'R', 'G'].every((c) => t.colours[c] > 0));
  won('nothing-left', !game.zones.byPlayer[w.id]?.library.length);
  won('empty-stage', !game.zones.battlefield.some((u) => { const o = game.objects.get(u); return o?.controller === w.id && !/\bLand\b/.test(characteristics(game, o).type || ''); }));
  won('machine-breaker', others.filter((x) => x.bot && x.botLevel === 'hard').length >= 3);
  // what they brought: their own cards, wherever those ended up, but for the commander
  const deck = [...game.objects.values()].filter((o) => o.owner === w.id && o.card && !o.token && !o.ability && !o.commanderId).map((o) => game.card(o.card));
  if (deck.length < 40 || deck.some((c) => !c)) return; // a card we know nothing about could be anything
  const spells = deck.filter((c) => !/\bBasic\b/.test(c.type || ''));
  won('peasants-revolt', spells.every((c) => c.rarity === 'common' || c.rarity === 'uncommon'));
  won('nobody-home', !deck.some((c) => /\bCreature\b/.test(c.type || '')));
  won('highlander', !game.mode?.commanderDamage && new Set(spells.map((c) => c.id)).size === spells.length);
}
