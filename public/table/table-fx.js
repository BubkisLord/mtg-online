// Effects on the table: turn and step sweeps, sounds, speech bubbles, reveals, pile bumps and lit-up sources.
// A part of the game table: mountTable (table.js) installs it and shares its state through `tp`. Split out of table.js on 27 Dec 2026.
import { renderCard } from '../card-frame.js';
import { h, playerColour } from './util.js';
import { soundsFor } from './sounds.js';

export function installFx(tp, { ctx, el, root, ui }) {
  // ---------- event side effects (bubbles, banners) ----------
  // A new turn: a band in the active player's colour sweeps across the middle of the table with whose
  // turn it is (bold for mine, quieter for others). Never takes clicks; animations off: a toast.
  let sweepEl = null;
  // A band across the middle of the table with a title: whose turn it is, or who just went out.
  function sweep(pid, title, sub, { mine = false, out = false, hold = 750 } = {}) {
    const st = ctx.state;
    sweepEl?.remove();
    const band = h(`div.tb-sweep${mine ? '.mine' : ''}${out ? '.out' : ''}`, { style: `--seat:${out ? '#a33a2c' : playerColour(st, pid)}` },
      h('div.tb-sweep-band'),
      h('div.tb-sweep-text', {}, h('span.tb-sweep-title', { text: title }), h('span.tb-sweep-sub', { text: sub })));
    root.append(band);
    sweepEl = band;
    const ms = hold + 700;
    const reduce = ctx.settings.reduce;
    const bandAnim = band.querySelector('.tb-sweep-band').animate(reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [{ transform: 'scaleX(0)', transformOrigin: 'left', opacity: 0 }, { transform: 'scaleX(1)', transformOrigin: 'left', opacity: 1, offset: 0.2 },
        { transform: 'scaleX(1)', transformOrigin: 'right', opacity: 1, offset: 0.78 }, { transform: 'scaleX(0)', transformOrigin: 'right', opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' });
    band.querySelector('.tb-sweep-text').animate(reduce
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : out
        ? [{ opacity: 0, transform: 'scale(1.35)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none', offset: 0.2 },
          { opacity: 1, transform: 'translateY(0)', offset: 0.8 }, { opacity: 0, transform: 'translateY(30%)' }]
        : [{ opacity: 0, transform: 'translateX(-14%)', letterSpacing: '.3em' }, { opacity: 1, transform: 'none', letterSpacing: '.12em', offset: 0.24 },
          { opacity: 1, transform: 'translateX(2%)', offset: 0.78 }, { opacity: 0, transform: 'translateX(14%)' }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' });
    const rm = () => { band.remove(); if (sweepEl === band) sweepEl = null; };
    bandAnim.addEventListener('finish', rm);
    bandAnim.addEventListener('cancel', rm);
    return ms;
  }
  let sweepFree = 0; // when the band showing now is done (a turn's band waits for a player-out band)
  function turnSweep(pid, number) {
    const st = ctx.state;
    const p = st?.players?.find((x) => x.id === pid);
    if (!p) return;
    const mine = pid === ctx.me;
    if (!ctx.settings.duration) { if (mine) ui.toast('Your turn', { ms: 1400, kind: 'turn' }); return; }
    const n = number ?? st.turn?.number;
    const show = () => sweep(pid, mine ? 'Your turn' : `${p.name}’s turn`, n === 1 ? 'Turn 1 · the game begins' : `Turn ${n ?? ''}`, { mine, hold: mine ? 1100 : 750 });
    const wait = sweepFree - performance.now();
    if (wait > 0) setTimeout(show, wait); else show();
  }
  // A player went out while the game goes on (free-for-all, Commander): "Ana is out", and why.
  const OUT_WHY = { concede: 'conceded', left: 'left the game', time: 'ran out of time', life: 'out of life', poison: 'ten poison counters', commanderDamage: '21 damage from one commander', emptyLibrary: 'drew from an empty library' };
  function outSweep(list) {
    const st = ctx.state;
    if (!list?.length || st?.phase !== 'playing') return;
    const names = list.map(({ pid }) => (pid === ctx.me ? 'You' : st.players.find((x) => x.id === pid)?.name || 'A player'));
    const left = st.players.filter((x) => !x.lost && !x.conceded).length;
    const meOut = list.some(({ pid }) => pid === ctx.me);
    const title = list.length === 1 ? (meOut ? 'You’re out' : `${names[0]} is out`) : `${names.join(' and ')} are out`;
    const why = list.length === 1 ? OUT_WHY[list[0].reason] : '';
    const sub = [why, `${left} player${left === 1 ? '' : 's'} left`, meOut ? 'you can stay and watch' : ''].filter(Boolean).join(' · ');
    if (!ctx.settings.duration) { ui.toast(`${title}. ${sub[0].toUpperCase()}${sub.slice(1)}.`, { ms: 2600 }); return; }
    const ms = sweep(list[0].pid, title, sub, { out: true, mine: meOut, hold: 1500 });
    sweepFree = performance.now() + ms;
  }
  function makeSounds(prev, next, events) {
    const S = window.Sound; if (!S) return;
    const { play, alert } = soundsFor(prev, next, { me: ctx.me, events });
    // a blow is heard as it lands: the attackers have to get there first (anim.js)
    const fought = !ctx.settings.reduce && events.some((e) => e.type === 'combatDamage' && !e.adjusted);
    if (play.length) S.play(play, fought ? 0.2 : 0);
    if (alert && (alert !== 'respond' || S.chime)) S.alert(alert);
  }
  function eventEffects(events) {
    for (const ev of events) {
      if (ev.type === 'emote' || ev.type === 'chat') bubble(ev.by, ev.type === 'emote' ? (tp.EMOTE_TEXT[ev.kind] || ev.text) : (ev.message ?? ev.text));
      if (ev.type === 'timeout') ui.toast(ev.pid === ctx.me ? ev.text.replace(/^.*?ran/, 'You ran').replace('for them', 'for you').replace('they lose', 'you lose') : ev.text, { ms: ev.pid === ctx.me ? 9000 : 4000 });
      if (ev.type === 'turn') turnSweep(ev.active, ev.number);
      if (ev.type === 'roll') bubble(ev.by, ev.sides === 2 && ev.results.length === 1 && !/rolled/.test(ev.text) ? (ev.results[0] === 1 ? 'Heads' : 'Tails') : `d${ev.sides}: ${ev.results.join(' and ')}${ev.add ? ` ${ev.add > 0 ? '+' : '−'} ${Math.abs(ev.add)}` : ''}`);
      if (ev.type === 'reveal') {
        const c = ev.card && ctx.state.cards?.[ev.card];
        if (c) revealPop(c, ev.by);
      }
    }
  }
  function plateFor(pid) { return pid === tp.selfId() ? el.plate : tp.seatEls.get(pid)?.parts.plate; }
  function bubble(pid, text) {
    const p = plateFor(pid);
    if (!p || !text) return;
    const r = p.getBoundingClientRect();
    const b = h('div.tb-bubble', { text: String(text).slice(0, 80) });
    b.style.left = `${r.left + 24 * ctx.u}px`;
    if (pid === tp.selfId()) { b.style.bottom = `${innerHeight - r.top + 8}px`; } else { b.style.top = `${r.bottom + 8}px`; b.classList.add('down'); }
    b.style.setProperty('--seat', playerColour(ctx.state, pid));
    root.append(b);
    setTimeout(() => b.classList.add('out'), 2800);
    setTimeout(() => b.remove(), 3300);
  }
  function revealPop(card, pid) {
    const who = ctx.state.players.find((p) => p.id === pid);
    const box = h('div.tb-reveal', {}, h('div.tb-reveal-cap', { text: `${who?.name || 'Someone'} reveals` }));
    const c = renderCard(card, { size: 'hover' });
    box.append(c);
    root.append(box);
    setTimeout(() => box.classList.add('out'), 2800);
    setTimeout(() => box.remove(), 3300);
  }
  function pileRect(pid, zone) {
    if (!zone) return null;
    if (zone === 'battlefield') return (pid === tp.selfId() ? el.myField : tp.seatEls.get(pid)?.field)?.getBoundingClientRect() || null;
    if (zone === 'stack') return el.stack.getBoundingClientRect();
    if (zone === 'hand') {
      if (pid === tp.selfId()) { const r = el.handZone.getBoundingClientRect(); return new DOMRect(r.left + r.width / 2 - 40, r.top, 80, 112); }
      return tp.seatEls.get(pid)?.parts.handbacks?.getBoundingClientRect() || null;
    }
    const pile = root.querySelector(`.tb-pile[data-pid="${CSS.escape(pid || '')}"][data-pile="${zone}"]`);
    if (pile && !pile.hidden) return (pile.querySelector('.tb-pile-card') || pile).getBoundingClientRect();
    return plateFor(pid)?.getBoundingClientRect() || null;
  }
  // a pile takes a card: it bumps as the card lands on it
  function pileBump(pid, zone, delay = 0) {
    if (ctx.settings.reduce) return;
    const pile = root.querySelector(`.tb-pile[data-pid="${CSS.escape(pid || '')}"][data-pile="${zone}"]`);
    if (!pile || pile.hidden) return;
    pile.animate([{ transform: 'none', filter: 'none' }, { transform: 'scale(1.1)', filter: 'brightness(1.5)', offset: 0.35 }, { transform: 'none', filter: 'none' }], { duration: 300, delay: Math.max(0, delay - 40), easing: 'ease-out' });
  }
  // ---------- effects: point at one (the star marker, a gained keyword's icon, a row in a preview) and the
  // permanent it comes from lights up on the table ----------
  let fxLit = [];
  function lightSources(list) {
    for (const n of fxLit) n.classList.remove('tb-fxsrc');
    fxLit = list.map((u) => ctx.nodes.get(u)).filter((n) => n?.isConnected);
    for (const n of fxLit) n.classList.add('tb-fxsrc');
  }
  const onFxOver = (e) => {
    const t = e.target.closest?.('[data-fx-src]');
    if (t && (root.contains(t) || t.closest('.pv-layer, .pv-hover'))) lightSources(t.dataset.fxSrc.split(' ')); else if (fxLit.length) lightSources([]);
  };

  Object.assign(tp, { outSweep, makeSounds, eventEffects, plateFor, pileRect, pileBump, onFxOver });
}
