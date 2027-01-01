// A symbol that will be drawn in one colour has to lose what lies behind it, or only its outline is left: the disc behind a mana
// symbol, the black shield behind the energy bolt. It is told from the picture itself, since the files are all built differently.
const SOLID = 200, NEAR = 60;
const far = (d, i, c) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));
// the commonest colour of the pixels that fit, or null
function commonest(d, fits) {
  const n = new Map();
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > SOLID && fits(i)) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4, e = n.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; n.set(k, e); }
  const top = [...n.values()].reduce((a, e) => (!a || e[0] > a[0] ? e : a), null);
  return top && top.slice(1).map((v) => v / top[0]);
}
// inkOf(d, w, h): d: RGBA bytes, changed in place. Takes away the colour along the shape's edge until one colour is left. A picture of one colour stays as it is.
export function inkOf(d, w, h) {
  const size = Math.max(w, h), inner = Math.max(1, Math.round(size * 0.02)), outer = Math.max(2, Math.round(size * 0.045));
  for (let pass = 0; pass < 3; pass++) {
    const was = d.slice(), solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && was[(y * w + x) * 4 + 3] > SOLID;
    const all = (x, y, r) => solid(x - r, y) && solid(x + r, y) && solid(x, y - r) && solid(x, y + r);
    const back = commonest(was, (i) => { const x = (i / 4) % w, y = Math.floor(i / 4 / w); return all(x, y, inner) && !all(x, y, outer); }); // just inside the edge: an outline there is not the backdrop
    if (!back) return d;
    let n = 0, other = 0;
    for (let i = 0; i < was.length; i += 4) if (was[i + 3] > SOLID) { n++; if (far(was, i, back) > NEAR) other++; }
    if (other < n * 0.06) return d; // one colour: it is the symbol
    const ink = commonest(was, (i) => far(was, i, back) > NEAR), way = ink.map((v, k) => v - back[k]), full = Math.max(...way.map(Math.abs));
    for (let i = 0; i < d.length; i += 4) {
      const gone = far(was, i, back), onWay = way.reduce((t, v, k) => t + v * (was[i + k] - back[k]), 0) >= 0; // between the backdrop and the ink, not a third colour (the snowflake's white)
      const a = Math.max(0, Math.min(1, onWay ? (gone / full - 0.08) / 0.84 : gone / NEAR));
      if (onWay && a < 1) for (let k = 0; k < 3; k++) d[i + k] = ink[k]; // soft edges stay soft, without the backdrop's colour in them
      d[i + 3] = Math.round(was[i + 3] * a);
    }
  }
  return d;
}
