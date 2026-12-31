// Who sees what on a server with strangers on it. Pure rules over the friends list (social-store.js).
// Decks and sets with no owner belong to the library: everyone sees them.
const shared = (owner) => !owner || owner === 'library';

export function makeSight({ social }) {
  // A deck or a custom set: its owner's, and their friends'.
  const seesOwned = (me, owner) => shared(owner) || (!!me && (owner === me || social.areFriends(me, owner)));
  const hostOf = (game) => (game.playerById(game.hostId) || game.players[0])?.account || null;
  const seated = (game, me) => !!me && game.players.some((p) => p.account === me);
  return {
    seesOwned,
    hostOf,
    // Is this table on `me`'s list? A code or link always works, listed or not.
    // -> null, or why: 'mine' | 'invited' | 'friend' | 'public'
    listed(entry, me) {
      const { game } = entry, host = hostOf(game);
      if (seated(game, me)) return 'mine';
      if (me && host && social.blockedBetween(me, host)) return null;
      if (me && entry.invited?.has(me)) return 'invited';
      const friend = !!me && !!host && social.areFriends(me, host);
      if (game.options.visibility === 'public') return friend ? 'friend' : 'public';
      return friend && !game.practice && social.showsPrivate(host) ? 'friend' : null;
    },
    // Strangers may be looking: players' own uploaded pictures aren't shown here.
    strangers: (game) => !!game.matched || game.options.visibility === 'public',
  };
}
