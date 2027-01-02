// The four real cards fanned on Play: a fresh hand on every visit. Each is picked from the whole card index, so its art has
// almost never been fetched before. A few hands are therefore made ahead, with their art already on this server's disk.
//   makeFan({ getDb, fetchArt }).deal() -> four cards, at once;  .warm(): start making hands (at the server's start)

const KINDS = ['t:creature -t:legendary f:commander', 't:planeswalker f:commander', '-t:legendary -t:land -t:creature f:commander', 't:legendary t:creature f:commander'];
const READY = 4; // hands kept waiting
const TRIES = 3; // cards tried for one place in a hand, when art can't be fetched

// fetchArt(card): a promise of whether its art is here now
export function makeFan({ getDb, fetchArt, random = Math.random }) {
  let pools = null, index = null, ready = [], last = null, filling = null;
  function poolsNow() {
    const db = getDb();
    if (index !== db.index) { // new card data (a custom set that changes leaves it as it was)
      pools = KINDS.map((q) => db.search(q, { limit: 1e6, only: (c) => !c.custom && (!c.faces?.length || c.layout === 'transform' || c.layout === 'modal_dfc') }));
      index = db.index; ready = []; last = null;
    }
    return pools;
  }
  const any = (pool) => pool[Math.floor(random() * pool.length)];
  async function withArt(pool) {
    for (let i = 0; i < TRIES && pool.length; i++) { const c = any(pool); if (await fetchArt(c).catch(() => false)) return c; }
    return null;
  }
  async function fill() {
    while (ready.length < READY) {
      const from = poolsNow(), hand = await Promise.all(from.map(withArt));
      if (hand.some((c) => !c)) return; // no art to be had just now: the next visit tries again
      if (from === pools) ready.push(hand);
    }
  }
  const warm = () => (filling ||= fill().finally(() => { filling = null; }));
  return {
    warm,
    deal() {
      const from = poolsNow();
      // more visits at once than there are hands: the last one again. None made yet: any cards, whose art comes when it's asked for
      const made = ready.shift();
      if (made) last = made;
      const hand = made || last || from.map(any);
      warm().catch((e) => console.error('Cards for Play:', e));
      return hand.filter(Boolean);
    },
  };
}
