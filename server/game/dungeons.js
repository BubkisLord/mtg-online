// Dungeons (Adventures in the Forgotten Realms): "venture into the dungeon" puts a player in the first
// room of a dungeon they choose, or moves them on to a next room. Entering a room triggers its room
// ability, which goes on the stack like any triggered ability. A player on a dungeon's last room
// completes it once that room's ability has left the stack (a state-based action, sba in triggers.js).
// Player state: p.dungeon = { name, room } and p.dungeonsDone = [names].
import { record, ask } from './triggers.js';
import { staticsOf } from './statics.js';

const sac = (filter, label) => ({ sacrificeEach: { filter, n: 1, label }, to: 'you' });
const token = (name, pt, color, types, keywords = []) => ({ createToken: { name, pt, colors: [color], types, keywords, text: '' } });

// Each room: name, its ability (text, then the script part) and the rooms it leads to (indexes).
export const DUNGEONS = {
  'Lost Mine of Phandelver': [
    { name: 'Cave Entrance', text: 'Scry 1.', part: { do: [{ scry: 1 }] }, leads: [1, 2] },
    { name: 'Goblin Lair', text: 'Create a 1/1 red Goblin creature token.', part: { do: [token('Goblin', [1, 1], 'R', 'Token Creature — Goblin')] }, leads: [3, 4] },
    { name: 'Mine Tunnels', text: 'Create a Treasure token.', part: { do: [{ createToken: { kind: 'Treasure' } }] }, leads: [4, 5] },
    { name: 'Storeroom', text: 'Put a +1/+1 counter on target creature.', part: { target: 'creature', do: [{ addCounter: 1 }] }, leads: [6] },
    { name: 'Dark Pool', text: 'Each opponent loses 1 life and you gain 1 life.', part: { do: [{ loseLife: 1, to: 'eachOpponent' }, { gainLife: 1 }] }, leads: [6] },
    { name: 'Fungi Cavern', text: 'Target creature gets -4/-0 until your next turn.', part: { target: 'creature', do: [{ untilYourTurn: { pump: [-4, 0] } }] }, leads: [6] },
    { name: 'Temple of Dumathoin', text: 'Draw a card.', part: { do: [{ draw: 1 }] }, leads: [] },
  ],
  'Dungeon of the Mad Mage': [
    { name: 'Yawning Portal', text: 'You gain 1 life.', part: { do: [{ gainLife: 1 }] }, leads: [1] },
    { name: 'Dungeon Level', text: 'Scry 1.', part: { do: [{ scry: 1 }] }, leads: [2, 3] },
    { name: 'Goblin Bazaar', text: 'Create a Treasure token.', part: { do: [{ createToken: { kind: 'Treasure' } }] }, leads: [4] },
    { name: 'Twisted Caverns', text: "Target creature can't attack until your next turn.", part: { target: 'creature', do: [{ untilYourTurn: { cantAttack: true } }] }, leads: [4] },
    { name: 'Lost Level', text: 'Scry 2.', part: { do: [{ scry: 2 }] }, leads: [5, 6] },
    { name: 'Runestone Caverns', text: 'Exile the top two cards of your library. You may play them.', part: { do: [{ impulse: 2, whileExiled: true }] }, leads: [7] },
    { name: "Muiral's Graveyard", text: 'Create two 1/1 black Skeleton creature tokens.', part: { do: [{ createToken: { n: 2, name: 'Skeleton', pt: [1, 1], colors: ['B'], types: 'Token Creature — Skeleton', keywords: [], text: '' } }] }, leads: [7] },
    { name: 'Deep Mines', text: 'Scry 3.', part: { do: [{ scry: 3 }] }, leads: [8] },
    { name: "Mad Wizard's Lair", text: 'Draw three cards and reveal them. You may cast one of them without paying its mana cost.', part: { do: [{ drawCastOneFree: 3 }] }, leads: [] },
  ],
  'Tomb of Annihilation': [
    { name: 'Trapped Entry', text: 'Each player loses 1 life.', part: { do: [{ loseLife: 1, to: 'eachPlayer' }] }, leads: [1, 2] },
    { name: 'Veils of Fear', text: 'Each player loses 2 life unless they discard a card.', part: { do: [{ discardOrLose: { times: 1, life: 2, all: true } }] }, leads: [3] },
    { name: 'Oubliette', text: 'Discard a card and sacrifice a creature, an artifact, and a land.', part: { do: [{ discard: 1 }, sac('creature', 'creature'), sac('artifact', 'artifact'), sac('land', 'land')] }, leads: [4] },
    { name: 'Sandfall Cell', text: 'Each player loses 2 life unless they sacrifice a creature, artifact, or land of their choice.', part: { do: [{ sacrificeEach: { filter: 'creature|artifact|land', n: 1, label: 'creature, artifact or land' }, to: 'eachPlayer', mark: 'sandfall' }, { loseIfNoSacrifice: 2 }] }, leads: [4] },
    { name: 'Cradle of the Death God', text: 'Create The Atropal, a legendary 4/4 black God Horror creature token with deathtouch.', part: { do: [token('The Atropal', [4, 4], 'B', 'Legendary Token Creature — God Horror', ['deathtouch'])] }, leads: [] },
  ],
  // The initiative's dungeon (Commander Legends: Battle for Baldur's Gate): entered only by taking the
  // initiative (or venturing into Undercity), never chosen by an ordinary venture.
  Undercity: [
    { name: 'Secret Entrance', text: 'Search your library for a basic land card, reveal it, put it into your hand, then shuffle.', part: { do: [{ search: { type: 'Basic Land', to: 'hand' } }] }, leads: [1, 2] },
    { name: 'Forge', text: 'Put two +1/+1 counters on target creature.', part: { target: 'creature', do: [{ addCounter: 2 }] }, leads: [3, 4] },
    { name: 'Lost Well', text: 'Scry 2.', part: { do: [{ scry: 2 }] }, leads: [4, 5] },
    { name: 'Trap!', text: 'Target player loses 5 life.', part: { target: 'player', do: [{ loseLife: 5, to: 'target' }] }, leads: [6] },
    { name: 'Arena', text: 'Goad target creature.', part: { target: 'creature', do: [{ goad: true }] }, leads: [6, 7] },
    { name: 'Stash', text: 'Create a Treasure token.', part: { do: [{ createToken: { kind: 'Treasure' } }] }, leads: [7] },
    { name: 'Archives', text: 'Draw a card.', part: { do: [{ draw: 1 }] }, leads: [8] },
    { name: 'Catacombs', text: 'Create a 4/1 black Skeleton creature token with menace.', part: { do: [token('Skeleton', [4, 1], 'B', 'Token Creature — Skeleton', ['menace'])] }, leads: [8] },
    { name: 'Throne of the Dead Three', text: 'Reveal the top ten cards of your library. Put a creature card from among them onto the battlefield with three +1/+1 counters on it. It gains hexproof until your next turn. Then shuffle.', part: { do: [{ dig: { n: 10, kinds: [['Creature']], to: 'battlefield', must: true, counters: 3, hexproofUntilTurn: true, shuffle: true } }] }, leads: [] },
  ],
};
// the dungeons an ordinary venture chooses from
export const DUNGEON_NAMES = Object.keys(DUNGEONS).filter((n) => n !== 'Undercity');

const roomOf = (p) => (p?.dungeon ? DUNGEONS[p.dungeon.name]?.[p.dungeon.room] : null);
export const dungeonCard = (game, name) => game.db?.named?.(name)?.id ?? null;
export const roomLabel = (name, i) => { const r = DUNGEONS[name]?.[i]; return r ? `${r.name} — ${r.text}` : ''; };

// Enter a room: the marker moves there and its room ability triggers (placed by settle).
function enter(game, p, name, i) {
  const room = DUNGEONS[name][i];
  p.dungeon = { name, room: i };
  const def = { ...room.part, text: `${room.name} — ${room.text}`, room: true };
  // "Room abilities of dungeons you own trigger an additional time." (Hama Pashar, Ruin Seeker)
  const times = 1 + staticsOf(game, p.id).filter((s) => s.roomTwice).length;
  for (let k = 0; k < times; k++) (game.pendingTriggers ||= []).push({ source: null, card: dungeonCard(game, name), controller: p.id, def, event: null, name });
  record(game, { type: 'room', pid: p.id, dungeon: name, room: i });
  game.emit('venture', { pid: p.id, dungeon: name, room: i, text: `${p.name} ${i === 0 ? `entered ${name}: ` : 'moved on to '}${room.name}.` }, { by: null, manual: false });
}

// Complete the dungeon the player is in: it leaves the game, and "whenever you complete a dungeon" triggers.
export function completeDungeon(game, p) {
  const name = p.dungeon?.name;
  if (!name) return;
  p.dungeon = null;
  p.dungeonsDone = [...(p.dungeonsDone || []), name];
  record(game, { type: 'dungeonCompleted', pid: p.id, dungeon: name });
  game.emit('venture', { pid: p.id, dungeon: name, done: true, text: `${p.name} completed ${name}.` }, { by: null, manual: false });
}

// State-based: a player on a dungeon's last room completes it once no room ability of theirs is still
// on the stack or waiting to go there. Returns true when something changed.
export function dungeonsSba(game) {
  let changed = false;
  for (const p of game.players) {
    const room = roomOf(p);
    if (!room || room.leads.length) continue;
    const onStack = game.zones.stack.some((u) => { const o = game.objects.get(u); return o?.ability?.def?.room && o.controller === p.id; });
    const waiting = (game.pendingTriggers || []).some((t) => t.def?.room && t.controller === p.id);
    if (onStack || waiting || (game.choices || []).some((c) => c.resume?.trigger?.def?.room && c.pid === p.id)) continue;
    completeDungeon(game, p);
    changed = true;
  }
  return changed;
}

// One step of venturing for player pid. `answer`: the dungeon or room chosen at the last wait.
// Returns { wait } when the player has to choose, else the text for the log.
export function venture(game, pid, answer = null, prompt = 'Venture into the dungeon', { undercity = false } = {}) {
  const p = game.playerById(pid);
  if (!p || p.lost) return null;
  const pick = answer == null ? null : [].concat(answer)[0];
  const room = roomOf(p);
  // on a last room already (its ability still around): that dungeon is completed and a new one begins
  if (room && !room.leads.length) completeDungeon(game, p);
  if (!p.dungeon && undercity) { enter(game, p, 'Undercity', 0); return `${p.name} ventured into Undercity`; }
  if (!p.dungeon) {
    if (!DUNGEON_NAMES.includes(pick)) {
      return { wait: { pid, kind: 'resolve', prompt: `${prompt}: choose a dungeon`, options: DUNGEON_NAMES.map((n, i) => ({ value: n, card: dungeonCard(game, n), label: `${n} (${DUNGEONS[n].length} rooms, first: ${roomLabel(n, 0)})`, ...(i === 0 && { primary: true }) })), min: 1, max: 1 } };
    }
    enter(game, p, pick, 0);
    return `${p.name} ventured into ${pick}`;
  }
  const { name } = p.dungeon;
  const leads = roomOf(p).leads;
  let next = leads[0];
  if (leads.length > 1) {
    const i = Number(String(pick ?? '').replace(/^room:/, ''));
    if (pick == null || !String(pick).startsWith('room:') || !leads.includes(i)) {
      return { wait: { pid, kind: 'resolve', prompt: `${prompt}: which room next in ${name}?`, options: leads.map((j, k) => ({ value: `room:${j}`, label: roomLabel(name, j), ...(k === 0 && { primary: true }) })), min: 1, max: 1 } };
    }
    next = i;
  }
  enter(game, p, name, next);
  return `${p.name} ventured on in ${name}`;
}

// ---------------- the initiative ----------------
// Taking the initiative: you have it, and you venture into Undercity (each time, even when you had it).
// The player who has it ventures into Undercity as their upkeep begins (turns.js); combat damage to them
// passes it to the attacking player (combat.js); when they leave, the active player takes it.
// Outside a resolving spell (`ventureNow`): a choice of room is asked, its answer resumed in triggers.js.
export function takeInitiative(game, pid) {
  const p = game.playerById(pid);
  if (!p || p.lost) return false;
  const was = game.initiative;
  game.initiative = pid;
  record(game, { type: 'initiative', pid, from: was || null });
  game.emit('initiative', { pid, text: `${p.name} ${was === pid ? 'takes the initiative again' : 'takes the initiative'}.` }, { by: null, manual: false });
  return true;
}
export function ventureNow(game, pid, source, { undercity = false } = {}) {
  const r = venture(game, pid, null, source, { undercity });
  if (r?.wait) ask(game, { ...r.wait, kind: 'byHand', resume: { act: 'venture', source, undercity } });
  else if (r) game.emit('byHand', { text: `${r} (${source}).` }, { by: null, manual: false });
}
export function takeInitiativeNow(game, pid, source = 'The initiative') {
  if (takeInitiative(game, pid)) ventureNow(game, pid, source, { undercity: true });
}
