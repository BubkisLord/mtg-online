// Where each room is on a printed dungeon card, so the room a player is in can be lit up on it.
// Rooms in the same order as server/game/dungeons.js; boxes as [left, top, right, bottom] on a 488 × 680 card.
const W = 488, H = 680;
export const DUNGEON_ROOMS = {
  'Lost Mine of Phandelver': [
    ['Cave Entrance', [45, 101, 448, 197]], ['Goblin Lair', [45, 209, 239, 328]], ['Mine Tunnels', [252, 209, 448, 328]],
    ['Storeroom', [45, 340, 161, 487]], ['Dark Pool', [175, 340, 317, 487]], ['Fungi Cavern', [330, 340, 448, 487]], ['Temple of Dumathoin', [45, 499, 448, 590]],
  ],
  'Dungeon of the Mad Mage': [
    ['Yawning Portal', [42, 101, 446, 143]], ['Dungeon Level', [42, 155, 446, 197]], ['Goblin Bazaar', [42, 209, 237, 301]], ['Twisted Caverns', [249, 209, 446, 301]],
    ['Lost Level', [42, 313, 446, 355]], ['Runestone Caverns', [42, 367, 237, 459]], ["Muiral's Graveyard", [249, 367, 446, 459]], ['Deep Mines', [42, 471, 446, 511]], ["Mad Wizard's Lair", [42, 523, 446, 590]],
  ],
  'Tomb of Annihilation': [
    ['Trapped Entry', [42, 101, 447, 197]], ['Veils of Fear', [42, 209, 237, 328]], ['Oubliette', [249, 209, 447, 459]], ['Sandfall Cell', [42, 340, 237, 459]], ['Cradle of the Death God', [42, 471, 447, 590]],
  ],
  Undercity: [
    ['Secret Entrance', [42, 138, 449, 205]], ['Forge', [42, 217, 239, 282]], ['Lost Well', [251, 217, 449, 282]],
    ['Trap!', [42, 294, 188, 386]], ['Arena', [200, 294, 293, 386]], ['Stash', [305, 294, 449, 386]],
    ['Archives', [42, 398, 239, 489]], ['Catacombs', [251, 398, 449, 489]], ['Throne of the Dead Three', [42, 501, 449, 620]],
  ],
};
const pct = (n, of) => `${Math.round((n / of) * 10000) / 100}%`;
// The style that puts a marker over room `i`, or null for a dungeon or room with no map here.
export function roomBox(name, i) {
  const b = DUNGEON_ROOMS[name]?.[i]?.[1];
  return b ? { left: pct(b[0], W), top: pct(b[1], H), width: pct(b[2] - b[0], W), height: pct(b[3] - b[1], H) } : null;
}
export const isDungeon = (type) => /^Dungeon\b/.test(type || '');
