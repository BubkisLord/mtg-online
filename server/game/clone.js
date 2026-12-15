// A deep copy of game state for the engine's all-or-nothing actions (engine.js snapshot), which runs
// before every action: about twice as fast as structuredClone on the plain data a game holds, with the
// same result. Plain objects, arrays, Maps and Sets are copied by hand, and two references to one
// object stay two references to one copy (live state shares some, e.g. a token's script parts).
// Anything else (a Date, a class instance) is handed to structuredClone.
export function cloneState(value) {
  return copy(value, new Map());
}

function copy(v, seen) {
  if (typeof v !== 'object' || v === null) return v;
  const done = seen.get(v);
  if (done !== undefined) return done;
  if (Array.isArray(v)) {
    const n = v.length;
    const out = new Array(n);
    seen.set(v, out);
    for (let i = 0; i < n; i++) if (i in v) out[i] = copy(v[i], seen);
    return out;
  }
  const proto = Object.getPrototypeOf(v);
  if (proto === Object.prototype || proto === null) {
    const out = {};
    seen.set(v, out);
    for (const k in v) out[k] = copy(v[k], seen); // own keys only: nothing inherited is enumerable
    return out;
  }
  if (proto === Map.prototype) {
    const out = new Map();
    seen.set(v, out);
    for (const [k, x] of v) out.set(copy(k, seen), copy(x, seen));
    return out;
  }
  if (proto === Set.prototype) {
    const out = new Set();
    seen.set(v, out);
    for (const x of v) out.add(copy(x, seen));
    return out;
  }
  const out = structuredClone(v);
  seen.set(v, out);
  return out;
}
