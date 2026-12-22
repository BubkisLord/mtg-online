// The game's sounds, made with Web Audio (no sound files): paper and card for what cards do, wood and steel for combat,
// small bells for what needs you. table/sounds.js decides what plays, from what just changed at the table.
//   Sound.play(kinds)     one sound or a list, spaced a little apart so each is heard ("Effects" volume)
//   Sound.alert(kind)     something needs you: plays at once, even from another tab ("Alerts" volume)
//   Sound.setVolumes({ master, effects, alerts, chime })   0 to 1, from the settings dialog; Sound.chime: is the response chime on?
//   Sound.render(kind)    one sound to an AudioBuffer, unheard; Sound.recent: the last ones played (for the browser check)
(() => {
  let ctx = null, bus = null, master = null; // master: the bus the sound being made goes to
  let when = 0; // how far ahead the sound being made starts

  // Two ways in, each with its own volume: effects and alerts. In each, `soft` is a little muffled (most sounds) and
  // `clean` is not (bells and coins). All of it shares a small room.
  function buildChain(c) {
    const len = Math.floor(c.sampleRate * 1.1), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) { const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.45 * k); d[i] = lp * Math.pow(1 - k, 3); }
    }
    const room = c.createConvolver(); room.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.25;
    // a soft ceiling: untouched below 0.7, rounded off above, so a busy moment never clips
    const limit = c.createWaveShaper(), ceil = new Float32Array(2049);
    for (let i = 0; i < ceil.length; i++) { const x = i / 1024 - 1, a = Math.abs(x); ceil[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); }
    limit.curve = ceil;
    room.connect(wet); wet.connect(limit); limit.connect(c.destination);
    const way = (k) => {
      const clean = c.createGain(), soft = c.createBiquadFilter();
      soft.type = 'lowpass'; soft.frequency.value = 5200;
      clean.gain.value = vols.master * vols[k];
      soft.connect(clean); clean.connect(limit); clean.connect(room);
      return { soft, clean };
    };
    return { effects: way('effects'), alerts: way('alerts') };
  }
  const vols = { master: 0.8, effects: 0.8, alerts: 0.9, chime: true };
  function setVolumes(v = {}) {
    Object.assign(vols, v);
    if (bus) for (const k of ['effects', 'alerts']) bus[k].clean.gain.value = vols.master * vols[k];
  }
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC(); bus = buildChain(ctx);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }
  // browsers only allow audio after a click or a key
  for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => audio(), { capture: true, passive: true });

  // every note and filter of the sound being played is shifted by this, so repeated sounds vary a little
  let pitch = 1;
  let loud = 1; // evens out the sounds: the thin, papery ones need more to be heard as well as a thud
  const env = (g, t, vol, attack, dur) => {
    vol *= loud;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  };
  // a note, optionally doubled slightly out of tune, with pitch slide, wobble (vibrato) and a filter
  function tone(freq, { at = 0, dur = 0.3, type = 'sawtooth', vol = 0.3, slide = 0, attack = 0.01, detune = 0, wobble = 0, rate = 5, cutoff = 0 } = {}) {
    const t = ctx.currentTime + when + at;
    freq *= pitch;
    const g = ctx.createGain(); env(g, t, vol, attack, dur);
    let out = g;
    if (cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 3; f.connect(g); out = f; }
    g.connect(master);
    (detune ? [-detune, detune] : [0]).forEach((dt) => {
      const o = ctx.createOscillator();
      o.type = type; o.detune.value = dt;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
      if (wobble) {
        const l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = rate; lg.gain.value = freq * wobble;
        l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
      }
      o.connect(out); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  let noiseBuf = null;
  function makeNoise() {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function noise({ at = 0, dur = 0.1, vol = 0.4, freq = 1200, q = 1, type = 'bandpass', sweep = 0, attack = 0.003 } = {}) {
    const t = ctx.currentTime + when + at;
    freq *= pitch;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf || makeNoise();
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * sweep), t + dur);
    const g = ctx.createGain(); env(g, t, vol, attack, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  // a struck bell or piece of dull metal: sine partials at out-of-tune ratios, the high ones dying first
  function bell(freq, { at = 0, dur = 2.5, vol = 0.25, ratios = [0.5, 1, 1.19, 1.56, 2.0, 2.74, 3.76] } = {}) {
    ratios.forEach((r, i) => tone(freq * r, { at, dur: dur / (1 + i * 0.45), vol: vol / (1 + i * 0.6), type: 'sine', attack: 0.002 }));
  }
  const clink = (at, f, vol = 0.12) => bell(f, { at, dur: 0.35, vol, ratios: [1, 1.47, 2.31, 3.1] });
  const thud = (at = 0, vol = 0.6, f = 80) => { tone(f, { at, dur: 0.25, vol, type: 'sine', slide: 0.5, attack: 0.004 }); noise({ at, dur: 0.08, freq: 220, type: 'lowpass', vol: vol * 0.6 }); };
  const rand = (a, b) => a + Math.random() * (b - a);

  const paper = (at, vol, freq = 2600, dur = 0.09) => noise({ at, dur, freq: freq * rand(0.9, 1.1), q: 0.7, vol, sweep: 0.5, attack: 0.012 });
  const chord = (fs, { at = 0, gap = 0.07, dur = 0.9, vol = 0.12 } = {}) => fs.forEach((f, i) => tone(f, { at: at + i * gap, dur, vol, type: 'triangle', attack: 0.02, detune: 4 }));
  const SOFT_BELL = [1, 2.0, 3.01];

  const SFX = {
    // ---- cards
    draw: () => paper(0, 0.5, 2300, 0.13),
    shuffle: () => { for (let i = 0; i < 12; i++) paper(i * 0.035 + rand(0, 0.01), 0.32, 2900, 0.035); },
    discard: () => { paper(0, 0.4, 1700, 0.16); thud(0.08, 0.2, 130); },
    // a card slapped down
    land: () => { paper(0, 0.35, 1900); thud(0.03, 0.75, 105); },
    arrive: () => { paper(0, 0.45, 2500, 0.05); thud(0.02, 0.6, 165); },
    // a sweep of air and a shimmer rising out of it
    cast: () => { noise({ dur: 0.34, freq: 700, q: 1.1, vol: 0.4, sweep: 4.5, attack: 0.14 }); [659, 988].forEach((f, i) => tone(f, { at: 0.08 + i * 0.07, dur: 0.5, vol: 0.09, type: 'sine', attack: 0.05, detune: 6 })); },
    // an ability goes on the stack: a tap on glass
    trigger: () => bell(1320, { dur: 0.45, vol: 0.13, ratios: [1, 2.76] }),
    // a spell stopped: it sinks and fizzles out
    counter: () => { tone(520, { dur: 0.38, vol: 0.2, type: 'sawtooth', slide: 0.3, cutoff: 1800 }); noise({ at: 0.12, dur: 0.45, freq: 4200, q: 0.8, vol: 0.3, sweep: 0.25, attack: 0.02 }); },
    plus: () => [784, 1047].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.22, vol: 0.13, type: 'triangle' })),
    emblem: () => chord([392, 494, 587, 784], { gap: 0.09, dur: 1.5, vol: 0.13 }),
    // ---- combat and life
    attack: () => { noise({ dur: 0.32, freq: 3400, q: 5, vol: 0.4, sweep: 1.6, attack: 0.03 }); clink(0.05, 1480, 0.12); thud(0.1, 0.5, 120); },
    block: () => { thud(0, 0.6, 190); clink(0.01, 820, 0.14); },
    hit: () => { noise({ dur: 0.18, freq: 1000, q: 0.7, vol: 0.75, sweep: 0.25 }); thud(0, 0.8, 90); },
    // the same blow, with a sting: this one was you
    hurt: () => { noise({ dur: 0.2, freq: 1300, q: 0.7, vol: 0.7, sweep: 0.25 }); thud(0, 0.8, 100); [466, 440].forEach((f) => tone(f, { at: 0.03, dur: 0.42, vol: 0.12, type: 'triangle', slide: 0.72 })); },
    heal: () => chord([523, 659, 784], { gap: 0.08, dur: 0.8, vol: 0.11 }),
    dies: () => { tone(230, { dur: 0.5, vol: 0.28, type: 'triangle', slide: 0.4 }); for (let i = 0; i < 5; i++) noise({ at: 0.08 + i * rand(0.04, 0.07), dur: 0.05, freq: rand(700, 1800), q: 1.5, vol: 0.28 }); },
    // ---- chance
    roll: () => { for (let i = 0; i < 6; i++) noise({ at: i * 0.075 + rand(0, 0.03), dur: 0.03, freq: rand(1300, 2300), q: 3, vol: 0.65 - i * 0.07 }); },
    coin: () => { for (let i = 0; i < 3; i++) bell(rand(2500, 3100), { at: i * 0.1, dur: 0.4, vol: 0.15, ratios: [1, 2.41] }); },
    chat: () => tone(620, { dur: 0.12, vol: 0.16, type: 'sine', slide: 1.5 }),
    // ---- the game
    out: () => { thud(0, 0.8, 80); bell(196, { at: 0.1, dur: 2.6, vol: 0.3 }); },
    win: () => { [[392, 0], [523, 0.14], [659, 0.28], [784, 0.42]].forEach(([f, at]) => tone(f, { at, dur: 0.5, vol: 0.17, type: 'triangle', detune: 5 })); chord([523, 659, 784, 1047], { at: 0.62, gap: 0.015, dur: 2, vol: 0.13 }); bell(1047, { at: 0.62, dur: 1.8, vol: 0.12, ratios: SOFT_BELL }); },
    lose: () => { [[392, 0], [349, 0.26], [311, 0.52], [262, 0.8]].forEach(([f, at]) => tone(f, { at, dur: at > 0.7 ? 1.7 : 0.55, vol: 0.18, type: 'triangle', detune: 6 })); bell(131, { at: 0.8, dur: 2.6, vol: 0.25 }); },
    // ---- what needs you
    turn: () => [523, 784].forEach((f, i) => bell(f, { at: i * 0.13, dur: 1.1, vol: 0.24, ratios: SOFT_BELL })),
    // quick and high, twice: nothing else sounds like it
    respond: () => [1175, 1568].forEach((f, i) => bell(f, { at: i * 0.09, dur: 0.5, vol: 0.26, ratios: SOFT_BELL })),
    choose: () => bell(698, { dur: 0.8, vol: 0.24, ratios: SOFT_BELL }),
  };
  const CLEAN = new Set(['coin', 'turn', 'respond', 'choose', 'trigger', 'win']);
  // how far each everyday sound may be pitched at random, so repeats don't grate
  const VARY = { draw: 0.12, land: 0.1, arrive: 0.12, cast: 0.07, trigger: 0.05, discard: 0.1, attack: 0.06, block: 0.1, hit: 0.1, hurt: 0.06, dies: 0.1, coin: 0.08 };
  // how long each has to itself before the next one starts
  const GAP = { draw: 0.09, land: 0.14, arrive: 0.12, cast: 0.2, trigger: 0.14, attack: 0.25, hit: 0.18, hurt: 0.22, dies: 0.2, counter: 0.3, shuffle: 0.35 };
  const LOUD = { draw: 2.6, shuffle: 4, discard: 2, cast: 2.2, trigger: 2, counter: 2.2, plus: 2.4, heal: 1.5, dies: 1.6, roll: 7, coin: 1.8, chat: 2.8, emblem: 1.2 };
  const recent = [];
  let online = true, nextAt = 0;

  function make(kind, way, at) {
    const v = VARY[kind] || 0;
    pitch = 1 + (Math.random() * 2 - 1) * v; loud = LOUD[kind] || 1; when = at; master = way[CLEAN.has(kind) ? 'clean' : 'soft'];
    try { SFX[kind](); } finally { pitch = loud = 1; when = 0; }
  }
  const note = (kind) => { recent.push(kind); if (recent.length > 60) recent.shift(); };
  // Nothing plays while the page is hidden or cut off from the server, or before the first click.
  function play(kinds, delay = 0) {
    if (document.hidden || !online || !audio() || ctx.state !== 'running') return;
    for (const k of [].concat(kinds)) {
      if (!SFX[k]) continue;
      const at = Math.max(ctx.currentTime + delay, nextAt) - ctx.currentTime;
      if (at > delay + 1.5) return; // too far behind to still make sense
      make(k, bus.effects, at); note(k);
      nextAt = ctx.currentTime + at + (GAP[k] ?? 0.12);
    }
  }
  function alert(kind) {
    if (!online || !SFX[kind] || !audio()) return;
    const go = () => { make(kind, bus.alerts, 0); note(kind); };
    if (ctx.state === 'running') go(); else ctx.resume().then(go).catch(() => {});
  }
  async function render(kind, seconds = 3, rate = 44100) {
    const live = [ctx, bus, noiseBuf], off = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
    ctx = off; bus = buildChain(off); noiseBuf = null;
    try { make(kind, bus.effects, 0); } finally { [ctx, bus, noiseBuf] = live; }
    return off.startRendering();
  }

  window.Sound = { play, alert, setOnline: (on) => { online = on; }, setVolumes, render, recent, kinds: Object.keys(SFX), get chime() { return vols.chime; }, get state() { return ctx?.state || 'none'; } };
})();
