// The lines from my attackers to several opponents, when there is little room between them (table-combat.js laneSvg).
//   laneOrder(groups)   which group's line runs highest, second highest…: the order in which they cross the fewest times
// A group is the attackers of one player: { end: { x }, from: [{ x }], lo, hi }, lo to hi being how far its line runs.

const inside = (x, g) => x > g.lo + 1 && x < g.hi - 1;
// how often two lines cross when `high` runs above `low`
const crossings = (high, low) => high.from.filter((a) => inside(a.x, low)).length + (inside(low.end.x, high) ? 1 : 0);

export function laneOrder(groups) {
  const left = groups.map((_, i) => i), out = [];
  if (groups.length > 5) return left; // never mind: more would take long to try
  let best = null;
  const go = (rest, cost) => {
    if (best && cost >= best.cost) return;
    if (!rest.length) { best = { cost, order: [...out] }; return; }
    for (const i of rest) {
      const others = rest.filter((j) => j !== i);
      out.push(i);
      go(others, cost + others.reduce((s, j) => s + crossings(groups[i], groups[j]), 0));
      out.pop();
    }
  };
  go(left, 0);
  return best.order;
}
