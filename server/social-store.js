// Friends, friend requests, blocks, and who may see a player's private tables: data/social.json
//   { schema: 1, people: { [account]: { friends: [id], asked: [id], blocked: [id], showPrivate? } } }
// `asked` holds the requests a player has sent; a friendship stands in both players' lists.
import { jsonFile } from './json-file.js';

export class SocialError extends Error {}
export const MAX_FRIENDS = 200, MAX_ASKED = 50, MAX_BLOCKED = 500;
const SEED_MAX = 12; // a server from before friends existed, this small, is a group of friends

export function makeSocial({ file, accounts }) {
  const store = jsonFile(file, () => ({ schema: 1, people: {} }));
  const { people } = store.data;
  const NOBODY = Object.freeze({ friends: [], asked: [], blocked: [] });
  const of = (id) => (Object.hasOwn(people, id) ? people[id] : NOBODY);
  const edit = (id) => (Object.hasOwn(people, id) ? people[id] : (people[id] = { friends: [], asked: [], blocked: [] }));
  const without = (list, id) => list.filter((x) => x !== id);
  const real = (id) => { const a = accounts.get(String(id ?? '').trim().toLowerCase()); if (!a) throw new SocialError('No player has that username'); return a.id; };

  if (store.fresh) {
    const all = accounts.list().map((a) => a.id);
    if (all.length > 1 && all.length <= SEED_MAX) for (const a of all) edit(a).friends = without(all, a);
    store.save();
  }

  const areFriends = (a, b) => of(a).friends.includes(b);
  const blockedBetween = (a, b) => of(a).blocked.includes(b) || of(b).blocked.includes(a);
  const unlink = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) if (Object.hasOwn(people, x)) { people[x].friends = without(people[x].friends, y); people[x].asked = without(people[x].asked, y); } };
  function befriend(a, b) {
    for (const x of [a, b]) if (of(x).friends.length >= MAX_FRIENDS) throw new SocialError(`${x === a ? 'You have' : 'They have'} as many friends as the list holds (${MAX_FRIENDS})`);
    unlink(a, b);
    edit(a).friends.push(b); edit(b).friends.push(a);
  }

  return {
    areFriends, blockedBetween,
    friendsOf: (id) => of(id).friends,
    showsPrivate: (id) => !!of(id).showPrivate,
    // -> 'asked' or 'friends' (they had already asked you)
    ask(me, username) {
      const them = real(username);
      if (them === me) throw new SocialError('That is your own username');
      if (areFriends(me, them)) throw new SocialError('You are friends already');
      if (of(me).blocked.includes(them)) throw new SocialError('You have blocked that player: unblock them first');
      if (of(them).asked.includes(me)) { befriend(me, them); store.save(); return 'friends'; }
      if (of(me).asked.includes(them)) return 'asked';
      if (of(me).asked.length >= MAX_ASKED) throw new SocialError('You have a lot of requests waiting: take one back first');
      if (of(them).blocked.includes(me)) return 'asked'; // they aren't told
      edit(me).asked.push(them); store.save();
      return 'asked';
    },
    accept(me, them) {
      if (!of(them).asked.includes(me)) throw new SocialError('That request is gone');
      befriend(me, them); store.save();
    },
    // Unfriend, decline a request, or take one back: whatever stands between the two
    drop(me, them) { unlink(me, them); store.save(); },
    block(me, username) {
      const them = real(username);
      if (them === me) throw new SocialError('That is your own username');
      if (of(me).blocked.includes(them)) return;
      if (of(me).blocked.length >= MAX_BLOCKED) throw new SocialError('Your block list is full');
      unlink(me, them); edit(me).blocked.push(them); store.save();
    },
    unblock(me, them) { if (of(me).blocked.includes(them)) { edit(me).blocked = without(of(me).blocked, them); store.save(); } },
    setShowPrivate(me, on) { edit(me).showPrivate = !!on; store.save(); },
    // Everything a player sees of their own list
    view(me) {
      const named = (ids) => ids.map((id) => accounts.get(id)).filter(Boolean).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
      return { friends: named(of(me).friends), incoming: named(Object.keys(people).filter((x) => people[x].asked.includes(me))), outgoing: named(of(me).asked), blocked: named(of(me).blocked), showPrivate: !!of(me).showPrivate };
    },
    // A deleted account leaves every list
    forget(id) {
      delete people[id];
      for (const p of Object.values(people)) { p.friends = without(p.friends, id); p.asked = without(p.asked, id); p.blocked = without(p.blocked, id); }
      store.save();
    },
  };
}
