// Which cost a drag or a double-click casts a card for. They mean "cast it", so a cost that is the same spell for less
// mana (freerunning, spectacle, surge…) is used by itself; one that changes what you get or takes something else
// (evoke, dash, overload, a card to exile…) is only offered when the mana cost can't be paid. The right-click menu names each.
const SAME_SPELL = new Set(['freerunning', 'spectacle', 'surge', 'miracle', 'free', 'its trap cost']);
export const sameSpell = (a) => SAME_SPELL.has(a.alt) && !a.life && !a.exileFromHand && !a.sacrificeAlt;
// "{2}{B}" -> 3 ({X} is 0, {2/W} is 2)
export const manaTotal = (cost) => [...String(cost || '').matchAll(/\{([^}]+)\}/g)].reduce((n, [, c]) => n + (c === 'X' ? 0 : parseInt(c, 10) >= 0 ? parseInt(c, 10) : 1), 0);

// faces: the server's castable entry for the card (mana.js castableFor).
// -> null: its mana cost (or nothing can be paid); { alt }: that cost; { ask: [alt…] }: the player chooses
export function quickCost(faces) {
  const spells = (faces || []).filter((f) => !f.land);
  const open = (f) => (f.alts || []).filter((a) => a.ok && (f.now !== false || a.anyTime));
  const pays = (f) => f.now !== false && f.ok && (!f.alts?.length || f.normal !== false || !!f.help?.ok);
  const cheapest = (list) => list.reduce((x, y) => (manaTotal(y.cost) < manaTotal(x.cost) ? y : x));
  if (spells.some(pays)) {
    // both can be paid: the cheaper, unless that gives something up (an X, a kicker, a once-a-turn free spell)
    if (spells.length > 1) return null;
    const [f] = spells;
    const less = open(f).filter((a) => sameSpell(a) && !a.once && !a.monolith && manaTotal(a.cost) < manaTotal(f.cost));
    return less.length && !f.hasX && !(f.kicker?.max > 0) ? { alt: cheapest(less) } : null;
  }
  const all = [...new Map(spells.flatMap(open).map((a) => [a.alt, a])).values()];
  if (!all.length) return null;
  const same = all.filter(sameSpell);
  return same.length ? { alt: cheapest(same) } : { ask: all };
}
