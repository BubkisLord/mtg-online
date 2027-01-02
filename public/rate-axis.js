// The win-rate line's axis (stats.js). It fits the line, in round steps, and is never so tight that one game looks like a cliff.
export function rateAxis(ys) {
  const min = Math.min(...ys), max = Math.max(...ys), step = [2, 5, 10].find((s) => max - min <= s * 4) || 20;
  let lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  while (hi - lo < step * 3) { if (hi < 100) hi += step; if (hi - lo < step * 3 && lo > 0) lo -= step; }
  const marks = []; for (let v = lo; v <= hi; v += step) marks.push(v);
  return { lo, hi, marks };
}
