// Helpers for card tests: a started game from the fixture DB with one deck list for every player,
// and short ways to set up a board, cast, let windows run out and answer choices.
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game/engine.js';
import { moveObject } from '../server/game/zones.js';
import { fixtureDb, deckOf } from './helpers.js';

export function table(deck, db = fixtureDb()) {
  const ref = (name) => db.named(name).id;
  // skip: step through prompts with no choice in them (turns.js). Off by default here, so card tests
  // walk combat one prompt at a time; the auto-pass tests turn it on.
  function playing(n = 2, { skip = false } = {}) {
    const g = new Game('TEST', { db });
    if (n > 2) g.setOption('mode', 'ffa');
    const byPid = {};
    for (let i = 0; i < n; i++) {
      const p = g.addPlayer(`P${i}`, { account: `p${i}` });
      const d = deckOf(db, `deck-${i}`, deck);
      g.chooseDeck(p.id, d); g.setReady(p.id, true);
      byPid[p.id] = d;
    }
    g.start(byPid);
    for (const p of g.players) if (!p.kept) g.act(p.id, { type: 'keep' });
    if (!skip) for (const p of g.players) g.act(p.id, { type: 'stops', skip: false });
    return { g, a: g.players[0], b: g.players[1], c: g.players[2] };
  }
  const zone = (g, pid, z) => g.zones.byPlayer[pid][z];
  const obj = (g, uid) => g.objects.get(uid);
  function toHand(g, pid, name) {
    const lib = zone(g, pid, 'library');
    const uid = lib.find((u) => obj(g, u).card === ref(name));
    if (!uid) { // drawn already (the seeded opening hand): use that copy, moved to the end of the hand
      const hand = zone(g, pid, 'hand');
      const inHand = hand.find((u) => obj(g, u).card === ref(name));
      assert.ok(inHand, `${name} is in the library or the hand`);
      hand.splice(hand.indexOf(inHand), 1); hand.push(inHand);
      return inHand;
    }
    // straight there, not as an action: tests set up thousands of cards this way, and each action copies the whole game
    moveObject(g, obj(g, uid), 'hand', { by: null, quiet: true });
    return zone(g, pid, 'hand').at(-1);
  }
  function put(g, pid, name) {
    g.act(pid, { type: 'move', uid: toHand(g, pid, name), to: 'battlefield', free: true });
    const uid = g.zones.battlefield.findLast((u) => obj(g, u).card === ref(name));
    obj(g, uid).summoningSick = false;
    return uid;
  }
  function resolveAll(g) {
    for (let i = 0; i < 50 && g.priority && !g.choices.length; i++) g.tick(g.priority.endsAt);
  }
  const choiceOf = (g, pid) => g.choices.find((c) => c.pid === pid);
  return {
    db, ref, playing, zone, obj, toHand, put, resolveAll, choiceOf,
    lands: (g, pid, ...ns) => ns.map((n) => put(g, pid, n)),
    cast: (g, pid, name, extra = {}) => { g.act(pid, { type: 'cast', uid: extra.uid || toHand(g, pid, name), ...extra }); return g.zones.stack.at(-1); },
    choose: (g, pid, values) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values }),
    pick: (g, pid, label) => g.act(pid, { type: 'choose', id: choiceOf(g, pid).id, values: [choiceOf(g, pid).options.find((o) => o.label === label).value] }),
    life: (g, p) => g.playerById(p.id).life,
    onField: (g, name) => g.zones.battlefield.filter((u) => obj(g, u).card === ref(name)),
    tokens: (g, name) => g.zones.battlefield.map((u) => obj(g, u)).filter((o) => o.token?.name === name),
    sources: (g, pid) => g.stateFor(pid).mana.sources,
    abilities: (g, pid, uid) => g.stateFor(pid).mana.abilities[uid],
    throwsGame: (fn, re) => assert.throws(fn, (e) => e instanceof GameError && (!re || re.test(e.message))),
  };
}
