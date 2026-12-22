// The learner the smoke test plays the Tutorial with (scripts/smoke-tutorials.mjs): it decides from its own view of the
// game, stateFor(me), exactly what is on its screen, and answers with the action the table's own click would send.
// Its plan is a new player's: a land a turn, attack with everything, creatures after combat, Lightning Bolt for a flier
// or the last points of damage, Giant Growth to win a fight or the game. In the opening turns that is what the guide asks for.
//
//   nextMove(state, me) -> an action, or null (waiting on the bot)
//   winnableSeed(db, from) -> { seed, turn }: the first seed whose shuffle that plan wins, and on which turn
import { Game } from '../server/game/engine.js';
import { decide } from '../server/game/bot.js';
import { seedRandom } from '../server/game/util.js';
import { practiceDecks, setupTutorial } from '../server/practice.js';
import { TUTORIAL } from '../public/guide-data.js';

export const nameOf = (st, o) => st.cards[o?.card]?.name;
export const objects = (st, uids) => uids.map((u) => st.objects[u]).filter(Boolean);
export const isType = (st, o, type) => (st.cards[o.card]?.type || '').includes(type);
export const creaturesOf = (st, pid) => objects(st, st.zones.battlefield).filter((o) => o.controller === pid && isType(st, o, 'Creature'));
export const castableNow = (st, o) => (st.mana?.castable?.[o.uid] || []).find((f) => f.ok && f.now);
const has = (o, keyword) => (o.live?.keywords || []).some((k) => String(k).toLowerCase() === keyword);
const power = (o) => Number(o.live?.power) || 0;
const toughness = (o) => (Number(o.live?.toughness) || 0) - (o.damage || 0); // what it would still take to destroy it
const sum = (list) => list.reduce((n, o) => n + power(o), 0);
const biggest = (list) => [...list].sort((a, b) => power(b) - power(a))[0];

export function nextMove(st, me) {
  const foe = st.players.find((p) => p.id !== me), self = st.players.find((p) => p.id === me);
  const { turn, combat } = st, { step } = turn;
  const mine = creaturesOf(st, me), theirs = creaturesOf(st, foe.id);
  const hand = objects(st, st.zones.byPlayer[me].hand);
  const held = (name) => hand.find((o) => nameOf(st, o) === name && castableNow(st, o));
  const cast = (o, ...targets) => ({ type: 'cast', uid: o.uid, targets });
  if (st.phase !== 'playing' || foe.life <= 0) return null; // (at 0 the bot is about to give up)

  // Giant Growth, once blocks are in: for the win, or in a fight it turns around
  const trick = () => {
    const growth = held('Giant Growth');
    if (!growth || step !== 'blockers' || !combat?.declared || combat.waiting?.length) return null;
    const through = mine.filter((o) => o.attacking && !o.blocked);
    if (through.length && sum(through) < foe.life && sum(through) + 3 >= foe.life) return cast(growth, through[0].uid);
    const saved = mine.find((o) => {
      const against = theirs.filter((x) => x.blocking === o.uid || o.blocking === x.uid);
      return against.some((x) => power(x) >= 2 && power(o) < toughness(x) && power(o) + 3 >= toughness(x))
        || (sum(against) >= toughness(o) && sum(against) < toughness(o) + 3);
    });
    return saved ? cast(growth, saved.uid) : null;
  };
  if (st.priority?.mine) return trick() || { type: 'pass' };
  if (st.priority || st.zones.stack.length) return null;

  if (step === 'blockers' && combat?.declared && combat.defenders.includes(me) && !combat.blocksDone.includes(me)) {
    const open = theirs.filter((a) => a.attacking && !mine.some((b) => b.blocking === a.uid));
    const deadly = sum(open) >= self.life;
    for (const a of open) {
      const free = mine.filter((b) => !b.tapped && !b.blocking && !has(a, 'flying')); // (this deck has no fliers and no reach)
      const b = free.find((x) => power(a) < toughness(x)) || free.find((x) => power(x) >= toughness(a)) || (deadly && free[0]);
      if (b) return { type: 'block', uid: b.uid, attacker: a.uid };
    }
    return { type: 'declareBlockers' };
  }
  if (turn.active !== me) return null;
  if (st.discard > 0) return { type: 'discardToHand', uids: hand.slice(0, st.discard).map((o) => o.uid) };

  const ready = mine.filter((o) => !o.tapped && !o.attacking && (!o.summoningSick || has(o, 'haste')) && power(o) > 0);
  if (step === 'main1' || step === 'main2') {
    const land = hand.find((o) => isType(st, o, 'Land') && castableNow(st, o));
    if (land) return { type: 'move', uid: land.uid, to: 'battlefield' };
    if (turn.number > 5) { // the guide's opening turns are over
      const bolt = held('Lightning Bolt');
      if (bolt && foe.life <= 3) return cast(bolt, foe.id);
      const flier = bolt && biggest(theirs.filter((o) => has(o, 'flying') && toughness(o) <= 3));
      if (flier) return cast(bolt, flier.uid);
      if (step === 'main1') {
        for (const [uid, list] of Object.entries(st.mana?.abilities || {})) {
          const equip = list.find((a) => a.ok && /^Equip/.test(a.text));
          if (!equip || ready.some((o) => o.uid === st.objects[uid].attachedTo)) continue;
          const bearer = biggest(ready.filter((o) => equip.targets.includes(o.uid)));
          if (bearer) return { type: 'activate', uid, index: equip.index, text: equip.text, targets: [bearer.uid], choices: equip.targets.length };
        }
        if (held('Bonesplitter')) return cast(held('Bonesplitter'));
      }
    }
    const creature = hand.filter((o) => isType(st, o, 'Creature') && castableNow(st, o) && (step === 'main2' || !ready.length || nameOf(st, o) === 'Monastery Swiftspear'))
      .sort((a, b) => st.cards[b.card].mv - st.cards[a.card].mv)[0];
    if (creature) return cast(creature);
    return step === 'main1' && ready.length ? { type: 'nextStep' } : { type: 'endTurn' };
  }
  if (step === 'attackers' && combat && !combat.declared) return ready.length ? { type: 'attack', uid: ready[0].uid, target: foe.id } : { type: 'declareAttackers' };
  if (step === 'blockers') return !combat?.declared || combat.waiting?.length ? null : trick() || { type: 'combatDamage' };
  return { type: 'nextStep' };
}

// The Tutorial played out on the engine, as the server's 'practice' message starts it (server/index.js).
function playOut(db, seed) {
  seedRandom(seed);
  const decks = practiceDecks(db);
  const game = new Game('SEED', { db });
  game.practice = true;
  const me = game.addPlayer('Learner', { account: 'learner' }).id;
  const bot = game.addPlayer('Practice bot', { bot: true }).id;
  game.chooseDeck(me, decks.you); game.setReady(me, true);
  game.chooseDeck(bot, decks.bot); game.setReady(bot, true);
  game.start({}, { db, first: me });
  setupTutorial(game, db, TUTORIAL, { you: me, bot });
  for (let i = 0; i < 3000 && game.phase === 'playing'; i++) {
    const mine = nextMove(game.stateFor(me), me);
    const theirs = mine ? null : decide(game, bot);
    if (mine) game.act(me, mine);
    else if (theirs) game.act(bot, theirs);
    else game.tick(game.priority?.endsAt ?? Date.now());
  }
  return { won: game.phase === 'ended' && game.winner === me, turn: game.turn.number };
}
export function winnableSeed(db, from = 1) {
  try {
    for (let seed = from; seed < from + 60; seed++) { const r = playOut(db, seed); if (r.won) return { seed, turn: r.turn }; }
  } finally { seedRandom(null); }
  throw new Error('no shuffle of the Tutorial that the smoke test\'s learner can win: see scripts/tutorial-player.mjs');
}
