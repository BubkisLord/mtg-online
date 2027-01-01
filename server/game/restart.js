// Karn Liberated −14: "Restart the game, leaving in exile all non-Aura permanent cards exiled with Karn. Then put
// those cards onto the battlefield under your control." (rule 727). The ability asks for it (game.restartPending);
// stack.js does it once the ability has left the stack. Everyone still in the game starts again from their own
// cards: fresh life, empty board, commanders back in the command zone, new opening hands and mulligans. Karn's
// controller plays first, and the kept cards enter under their control before the first turn (turns.js beginPlay).
import { newObject, zoneList, emptyPlayerZones } from './zones.js';
import { forgetPlayers } from './engine.js';
import { dealOpeningHands } from './mulligan.js';

export function restartGame(game) {
  const { pid, keep = [] } = game.restartPending || {};
  delete game.restartPending;
  const kept = keep.map((u) => game.objects.get(u)).filter((o) => o && o.zone === 'exile').map((o) => ({ card: o.card, owner: o.owner }));
  const keptLeft = [...kept];
  const players = game.players.filter((p) => !p.lost);
  const refs = Object.fromEntries(players.map((p) => [p.id, []]));
  const commanders = Object.fromEntries(players.map((p) => [p.id, []]));
  for (const o of game.objects.values()) {
    if (!refs[o.owner] || o.token || !o.card || o.ability) continue;
    if (o.isCommander) { commanders[o.owner].push(o); continue; }
    const i = o.zone === 'exile' && keep.includes(o.uid) ? keptLeft.findIndex((k) => k.card === o.card && k.owner === o.owner) : -1;
    if (i >= 0) { keptLeft.splice(i, 1); continue; }
    refs[o.owner].push(o.card);
  }
  game.objects = new Map();
  game.zones = { battlefield: [], stack: [], exile: [], byPlayer: Object.fromEntries(game.players.map((p) => [p.id, emptyPlayerZones()])) };
  game.combat = null; game.priority = null; game.choices = []; game.trig = []; game.pendingTriggers = [];
  game.turn = null; game.extraTurns = []; delete game.extraAfter; game.delayed = []; game.cmdMoved = []; game.monarch = null; game.initiative = null; game.day = null;
  forgetPlayers(game);
  for (const p of players) {
    const life = game.mode.life;
    Object.assign(p, { life, poison: 0, commanderDamage: {}, counters: {}, landsPlayed: 0, extraLandsThisTurn: 0, commanderCasts: 0, commanderTax: commanders[p.id].length > 1 ? {} : null, mulligans: 0, kept: false, toBottom: 0, emblems: [], drewFromEmpty: false, peek: null, lossHint: null, alwaysYes: [], skipTurns: 0, skipUntapSteps: 0, passUntil: null, dungeon: null, dungeonsDone: [], lastLife: life, lifeLostThisTurn: 0 });
    for (const k of Object.keys(p.manaPool || {})) p.manaPool[k] = 0;
    for (const card of refs[p.id]) zoneList(game, 'library', p.id).push(newObject(game, { card, owner: p.id, zone: 'library' }).uid);
    for (const c of commanders[p.id]) zoneList(game, 'command', p.id).push(newObject(game, { card: c.card, owner: p.id, zone: 'command', isCommander: true, commanderId: c.commanderId }).uid);
  }
  // the cards left in exile wait there for the new game's first turn
  game.restartKeep = { pid, uids: kept.map((k) => { const o = newObject(game, { card: k.card, owner: k.owner, zone: 'exile' }); game.zones.exile.push(o.uid); return o.uid; }) };
  if (game.players.some((p) => p.id === pid)) game.firstPlayer = pid;
  game.phase = 'mulligan';
  game.emit('restart', { pid, text: `${game.playerName(pid)} restarted the game (Karn Liberated). ${game.playerName(pid)} plays first.` }, { by: null, manual: false });
  dealOpeningHands(game);
}
