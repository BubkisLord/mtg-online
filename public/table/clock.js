// The turn clock on screen (server/game/clock.js): fills every [data-clock] in the table. "" (over the phase ladder) shows whoever the
// game waits for, "<player id>" (the opening hands) that player. Counts down here from what the server last said was left.
import { h } from './util.js';

const LOW = 30000; // the last half minute: said once a turn, and the figures turn red
export const clockTime = (ms) => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// What one player's clock shows `gone` ms after the server's numbers: { text, low, reserve, total }
export function clockFace(w, gone = 0) {
  const total = Math.max(0, w.left + w.reserve - gone), reserve = gone >= w.left;
  return { text: `${clockTime(reserve ? total : w.left - gone)}${reserve ? ' reserve' : ''}`, low: total <= LOW, reserve, total };
}

export function installClock(ctx, root, ui) {
  let at = 0, warned = null, timer = null;
  const isMine = (pid) => pid === ctx.me || (!!ctx.state.driver?.mine && ctx.state.driver.by === pid);
  function draw() {
    const st = ctx.state, c = st?.clock, gone = c?.on ? performance.now() - at : 0;
    const main = c && (c.waiting.find((w) => isMine(w.pid)) || c.waiting[0]);
    for (const el of root.querySelectorAll('[data-clock]')) {
      const pid = el.dataset.clock, w = pid ? c?.waiting.find((x) => x.pid === pid) : main;
      el.hidden = !c || (!w && (!!pid || !el.textContent));
      if (!c) el.textContent = '';
      if (!c || !w) { el.classList.add('still'); el.classList.remove('low'); continue; } // a response window: nobody's time runs
      const f = clockFace(w, gone), who = !pid && w.pid !== st.turn?.active ? `${isMine(w.pid) ? 'You' : st.players.find((p) => p.id === w.pid)?.name || ''} ` : '';
      if (el._t !== who + f.text || !el.textContent) { el._t = who + f.text; el.replaceChildren(...(who ? [h('span', { text: who })] : []), h('b.num', { text: f.text })); }
      el.classList.toggle('low', f.low); el.classList.toggle('still', !c.on);
      el.title = f.reserve ? 'Reserve time: once it is gone, the table plays on' : 'Time left this turn, then the reserve';
    }
    const mine = c?.on && c.waiting.find((w) => isMine(w.pid)), key = `${st?.phase}:${st?.turn?.number}`;
    if (mine && clockFace(mine, gone).low && warned !== key) {
      warned = key;
      ui.toast(`${Math.ceil(clockFace(mine, gone).total / 1000)} seconds left, then the table plays on for you`, { ms: 5000 });
      window.Sound?.alert('choose');
    }
  }
  return {
    update() { at = performance.now(); draw(); if (ctx.state.clock && !timer) timer = setInterval(draw, 250); else if (!ctx.state.clock) { clearInterval(timer); timer = null; } },
    destroy() { clearInterval(timer); },
  };
}
