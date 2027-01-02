// Static abilities (DESIGN.md "Card scripting"): rules that hold while a permanent is on the
// battlefield, read from its script's `static` list. v1 covers the land rules:
//   { extraLands: n }              you may play n additional lands on each of your turns
//   { playLandsFrom: 'graveyard' } you may play lands from your graveyard (Crucible of Worlds)
//   { playLandsFrom: 'libraryTop' } you may play lands from the top of your library
//   { revealTop: true }            play with the top card of your library revealed
//   { seeTop: true }               you may look at the top card of your library any time
//   { castFromTop: { creature, chosenType?, minPower? } } you may cast such spells from the top of your library
// The layer system for P/T and type changes comes later (M3); these only answer questions the rules ask.
import { cantLoseGame } from './abilities.js';
import { castFaces } from './mana.js';
import { scriptByName } from '../cards/registry.js';
import { checkIf } from './triggers.js';
import { characteristics, allStatics } from './layers.js';
import { noncombatPlus, redAtLeast } from './effects-widen8.js';
import { damageTimes } from './effects-widen3.js';
import { goldnight } from './effects-widen5.js';
import { allDamage } from './effects-batch-b.js';
import { firesPlus, kindTwice } from './effects-batch-d.js';

// "If you would gain life, you gain that much life plus 1 instead" (Bilbo): the gain after replacements.
// "you gain that much life plus 1" (Bilbo), then "you gain twice that much life instead" (Boon Reflection), once per such permanent
export const lifeGained = (game, pid, n) => { if (!(n > 0)) return n; if (game.players.some((q) => q.id !== pid && !q.lost && staticsOf(game, q.id).some((s) => s.opponentsCantGainLife))) return 0; if (game.players.some((q) => !q.lost && staticsOf(game, q.id).some((s) => s.playersCantGainLife))) return 0; /* "Players can't gain life." (Erebos's kin) */ if (staticsOf(game, pid).some((s) => s.youCantGainLife)) return 0; /* Tibalt, Rakish Instigator */ const st = staticsOf(game, pid); return (n + st.reduce((k, s) => k + (s.lifeGainPlus || 0), 0)) * 2 ** st.filter((s) => s.lifeGainDouble).length; };

// "If another red source you control would deal damage to a permanent or player, it deals that much damage plus 1
// to that permanent or player instead." (Jaya, Venerated Firemage: { redSourcePlus: 1 }); `pid` controls the source
// "If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage
// plus 1 instead." (Thor, Asgard's Avenger: { sourcePlus: 1 }); `to`: the player or permanent dealt the damage
export const redPlus = (game, src, pid, n, to = null, combat = false) => {
  if (!(n > 0) || !src || pid == null) return n;
  const hit = game.playerById(to) ? to : (typeof to === 'string' ? game.objects.get(to) : to)?.controller;
  if (hit != null && hit !== pid) n += staticsOf(game, pid).reduce((k, s) => k + (s.sourcePlus && s.source !== src.uid ? s.sourcePlus : 0), 0) + firesPlus(game, pid); // firesPlus: Fated Firepower
  // redFoesPlus: "a red source you control", itself too, to an opponent or what an opponent controls (Torbran)
  const st = staticsOf(game, pid).filter((s) => (s.redSourcePlus && s.source !== src.uid) || (s.redFoesPlus && hit != null && hit !== pid));
  if (!combat && hit != null && hit !== pid) n += noncombatPlus(game, pid); // Artist's Talent
  // Ojer Axonil: at least his power, from a red source to an opponent (last: the opponent would have it so)
  const least = (k) => (!combat && game.playerById(to) && hit !== pid && redSource() ? redAtLeast(game, pid, k) : k);
  const redSource = () => ((src.zone === 'battlefield' || src.zone === 'stack' ? characteristics(game, src).colors : game.card(src.card)?.colors) || []).includes('R');
  const times = (k) => least(allDamage(game, goldnight(game, damageTimes(staticsOf(game, pid), kindTwice(game, src, pid, k), hit != null && hit !== pid, combat), hit))); // Dictate of the Twin Gods, Gisela, Twinflame Tyrant, Fiery Emancipation
  if (!st.length) return times(n);
  const colors = src.zone === 'battlefield' || src.zone === 'stack' ? characteristics(game, src).colors : game.card(src.card)?.colors;
  return times((colors || []).includes('R') ? n + st.reduce((k, s) => k + (s.redSourcePlus || s.redFoesPlus), 0) : n);
};

// Every static ability of the permanents a player controls: [{ ...ability, source: uid, name }].
export function staticsOf(game, pid) {
  const out = [];
  for (const uid of game.zones.battlefield) {
    const o = game.objects.get(uid);
    if (o.controller !== pid || o.faceDown) continue;
    if (o.token) { for (const ab of o.token.script?.static || []) out.push({ ...ab, source: uid, name: o.token.name }); continue; }
    const card = game.card(o.card);
    if (!card) continue;
    const faces = card.faces?.length > 1 ? card.faces.map((f) => f.name) : castFaces(card).map((f) => f.name);
    const name = faces[o.face || 0] || card.name;
    for (const ab of (scriptByName(name, card) || scriptByName(card.name, card))?.static || []) {
      if (ab.if && !checkIf(game, ab.if, { source: uid, controller: pid })) continue; // e.g. a Spacecraft's "3+ |" line
      out.push({ ...ab, source: uid, name });
    }
  }
  for (const ab of game.turn?.grantedStatics || []) if (ab.controller === pid) out.push(ab); // until end of turn (Gwenom)
  return out;
}

// How many lands this player may play this turn: one, plus each "additional land" static, plus any
// one-shot extra for this turn (Explore).
export function landsAllowed(game, pid) {
  const p = game.playerById(pid);
  return 1 + staticsOf(game, pid).reduce((n, s) => n + (s.extraLands || 0), 0) + allStatics(game).reduce((n, s) => n + (s.extraLandsAll || 0), 0) + (p?.extraLandsThisTurn || 0);
}

// The permanent that lets this player play lands from `from` ('graveyard' | 'libraryTop'), or null.
// `o`: the land card asked about, for a static that names a land type ({ playLandsFrom, landType: 'Forest' }: Titania, Nature's Force)
export function landsFromSource(game, pid, from, o = null) {
  const fits = (s) => !s.landType || !o || new RegExp(`\\b${s.landType}\\b`).test(String(game.card(o.card)?.type || ''));
  const used = game.playerById(pid)?.yardOnce; // `once`: one land each turn, for this permanent (Muldrotha); one that allows any number first
  return staticsOf(game, pid).filter((s) => s.playLandsFrom === from && fits(s) && !(s.once && used?.turn === game.turn?.number && used.from.includes(s.either ? s.source : `${s.source}:Land`))).sort((a, b) => !!a.once - !!b.once)[0]
    || (from === 'graveyard' && (game.playerById(pid)?.emblems || []).flatMap((e) => (e.static || []).map((s) => ({ ...s, source: null, name: e.from }))).find((s) => s.playLandsFrom === from)) // an emblem (Wrenn and Realmbreaker)
    || null;
}

// May this player look at the top card of their library any time (Augur of Autumn, Realmwalker)?
export const seesTop = (game, pid) => staticsOf(game, pid).some((s) => s.seeTop);
// "You may cast creature spells [of the chosen type | with power 4 or greater] from the top of your library":
// the statics that let this player cast their top card (each { castFromTop: { creature?, chosenType?, minPower? }, source }).
export const castFromTopStatics = (game, pid) => staticsOf(game, pid).filter((s) => s.castFromTop);

// Is the top card of this player's library revealed to everyone (Oracle of Mul Daya, Courser)?
export const revealsTop = (game, pid) => staticsOf(game, pid).some((s) => s.revealTop);

// "As long as you control a Gideon planeswalker, you can't lose the game and your opponents can't win the
// game" (Gideon of the Trials' emblem): { cantLoseWith: 'Gideon' } on an emblem
export function cantLose(game, p) {
  if (p && cantLoseGame(game, p.id)) return true; // Platinum Angel (abilities.js)
  const types = (p?.emblems || []).flatMap((e) => e.static || []).map((s) => s.cantLoseWith).filter(Boolean);
  if (!types.length) return false;
  return game.zones.battlefield.some((u) => { const o = game.objects.get(u); if (o.controller !== p.id) return false; const t = characteristics(game, o).type; return /\bPlaneswalker\b/.test(t) && types.some((w) => new RegExp(`\\b${w}\\b`).test(t)); });
}
