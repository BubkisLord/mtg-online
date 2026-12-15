// A die roll everyone at the table watches: the die tumbles in from the roller's side, its faces
// flicker, it lands and swells to show the result. A natural 20 bursts gold, a natural 1 cracks red.
// Rolls queue, so two in a row play one after the other. Click to skip.
import { playerColour } from './util.js';

const queue = [];
let playing = false;

function css() {
  if (document.getElementById('diceFxStyle')) return;
  const s = document.createElement('style');
  s.id = 'diceFxStyle';
  s.textContent = `
.dice-fx{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;pointer-events:auto;cursor:pointer;
  background:radial-gradient(circle at 50% 50%,rgba(0,0,0,.35),rgba(0,0,0,.7));animation:dfxFade .25s ease-out}
.dice-fx.out{animation:dfxOut .35s ease-in forwards}
.dice-fx .stage{display:flex;flex-direction:column;align-items:center;gap:18px;perspective:700px}
.dice-fx .who{font:600 20px/1.2 system-ui,sans-serif;color:#fff;text-shadow:0 2px 8px #000;letter-spacing:.04em;opacity:.95}
.dice-fx .die{width:200px;height:200px;position:relative;transform-style:preserve-3d;filter:drop-shadow(0 18px 24px rgba(0,0,0,.6))}
.dice-fx .die svg{width:100%;height:100%;overflow:visible}
.dice-fx .num{position:absolute;inset:0;display:grid;place-items:center;padding-top:14px;font:800 58px/1 Georgia,serif;color:#fff;
  text-shadow:0 0 6px rgba(0,0,0,.9),0 2px 0 #0008}
.dice-fx .verdict{font:900 34px/1 Georgia,serif;letter-spacing:.12em;opacity:0;transform:scale(.6)}
.dice-fx .verdict.show{animation:dfxPop .5s cubic-bezier(.2,1.6,.4,1) forwards}
.dice-fx.nat20 .verdict{color:#ffd54a;text-shadow:0 0 18px #ffb300,0 0 40px #ff8f00}
.dice-fx.nat1 .verdict{color:#ff5252;text-shadow:0 0 18px #d50000}
.dice-fx .total{font:700 22px/1 system-ui,sans-serif;color:#fff;opacity:0}
.dice-fx .total.show{animation:dfxPop .4s ease-out forwards}
.dice-fx .burst{position:absolute;left:50%;top:50%;width:10px;height:10px;border-radius:50%;pointer-events:none}
.dice-fx .ring{position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:50%;
  border:4px solid var(--c);opacity:0;pointer-events:none}
.dice-fx .ring.go{animation:dfxRing .8s ease-out forwards}
.dice-fx.nat1 .die{animation:dfxShake .5s ease-in-out}
@keyframes dfxFade{from{opacity:0}to{opacity:1}}
@keyframes dfxOut{to{opacity:0}}
@keyframes dfxPop{to{opacity:1;transform:scale(1)}}
@keyframes dfxRing{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(2.6)}}
@keyframes dfxShake{0%,100%{translate:0}20%{translate:-10px}40%{translate:10px}60%{translate:-6px}80%{translate:6px}}
`;
  document.head.appendChild(s);
}

// a d20 seen face-on: a hexagon outline with the facets of an icosahedron, the front face lit
function d20Svg(colour) {
  const P = (a, r) => [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  const hex = Array.from({ length: 6 }, (_, i) => P(-Math.PI / 2 + i * Math.PI / 3, 96));
  const tri = Array.from({ length: 3 }, (_, i) => P(-Math.PI / 2 + i * 2 * Math.PI / 3, 58));
  const pts = (a) => a.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
  const facets = [[0, 1, 0], [1, 2, 1], [2, 3, 1], [3, 4, 2], [4, 5, 2], [5, 0, 0]]
    .map(([h1, h2, t], i) => `<polygon points="${pts([hex[h1], hex[h2], tri[t]])}" fill="url(#dg)" opacity="${0.55 + (i % 3) * 0.12}"/>`).join('');
  const sides = [[0, 1, 2], [1, 2, 2], [2, 0, 0]] // the three facets between the front face's edges and the rim
    .map(([a, b, h]) => `<polygon points="${pts([tri[a], tri[b], hex[[2, 4, 0][a]]])}" fill="url(#dg)" opacity=".7"/>`).join('');
  return `<svg viewBox="0 0 200 200"><defs>
    <linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colour}" stop-opacity="1"/><stop offset="1" stop-color="#111" stop-opacity="1"/></linearGradient>
    <radialGradient id="df" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="${colour}" stop-opacity=".9"/><stop offset="1" stop-color="#000" stop-opacity=".9"/></radialGradient></defs>
    <polygon points="${pts(hex)}" fill="#0b0b10" stroke="#fff3" stroke-width="2"/>
    ${facets}${sides}
    <polygon points="${pts(tri)}" fill="url(#df)" stroke="#ffffffaa" stroke-width="2.5" stroke-linejoin="round"/>
    <polygon points="${pts(hex)}" fill="none" stroke="#ffffff66" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}

function sparks(fx, colour, n = 28) {
  for (let i = 0; i < n; i++) {
    const b = document.createElement('div');
    b.className = 'burst';
    b.style.background = colour;
    b.style.boxShadow = `0 0 10px ${colour}`;
    fx.appendChild(b);
    const a = Math.random() * Math.PI * 2, d = 140 + Math.random() * 220;
    b.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.2)`, opacity: 0 }],
      { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
  }
}

function play(ctx, ev) {
  playing = true;
  css();
  const st = ctx.state;
  const sides = ev.sides || 20;
  const result = ev.results?.[0] ?? 1;
  const who = st?.players?.find((p) => p.id === ev.pid)?.name || 'Someone';
  const colour = st ? playerColour(st, ev.pid) : '#7c4dff';
  const reduce = !!ctx.settings?.reduce;
  const fx = document.createElement('div');
  fx.className = 'dice-fx';
  const forWhat = /for (.+?):/.exec(ev.text || '')?.[1];
  fx.innerHTML = `<div class="stage"><div class="who">${esc(who)} rolls a d${sides}${forWhat ? ` for ${esc(forWhat)}` : ''}</div>
    <div class="die">${d20Svg(colour)}<div class="num">?</div><div class="ring" style="--c:${colour}"></div></div>
    <div class="verdict"></div><div class="total"></div></div>`;
  document.body.appendChild(fx);
  const die = fx.querySelector('.die'), num = fx.querySelector('.num');
  const nat20 = sides === 20 && result === 20, nat1 = sides === 20 && result === 1;
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    fx.classList.add('out');
    setTimeout(() => { fx.remove(); playing = false; next(ctx); }, 350);
  };
  fx.addEventListener('click', finish);
  // tumble: in from the roller's side, spinning, the numbers flickering
  const tumble = reduce ? 200 : 1500;
  const fromX = ev.pid === ctx.me ? 0 : (st?.players?.findIndex((p) => p.id === ev.pid) % 2 ? 1 : -1) * 520;
  const fromY = ev.pid === ctx.me ? 420 : -380;
  if (!reduce) {
    die.animate([
      { transform: `translate(${fromX}px,${fromY}px) rotateX(720deg) rotateY(540deg) rotateZ(260deg) scale(.5)` },
      { transform: 'translate(0,-40px) rotateX(240deg) rotateY(160deg) rotateZ(90deg) scale(.9)', offset: 0.55 },
      { transform: 'translate(0,10px) rotateX(40deg) rotateY(20deg) rotateZ(-15deg) scale(1)', offset: 0.82 },
      { transform: 'translate(0,0) rotateX(0) rotateY(0) rotateZ(0) scale(1)' },
    ], { duration: tumble, easing: 'cubic-bezier(.2,.7,.25,1)' });
  }
  let t = 0;
  const flick = setInterval(() => {
    t += 1;
    num.textContent = String(1 + Math.floor(Math.random() * sides));
  }, 70);
  setTimeout(() => {
    clearInterval(flick);
    num.textContent = String(result);
    die.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1.15)' }], { duration: 420, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'forwards' });
    fx.querySelector('.ring').classList.add('go');
    const verdict = fx.querySelector('.verdict');
    if (nat20) { fx.classList.add('nat20'); verdict.textContent = 'NATURAL 20!'; verdict.classList.add('show'); sparks(fx, '#ffd54a', reduce ? 0 : 40); num.style.color = '#ffe082'; }
    else if (nat1) { fx.classList.add('nat1'); verdict.textContent = 'CRITICAL FAIL'; verdict.classList.add('show'); sparks(fx, '#ff5252', reduce ? 0 : 16); num.style.color = '#ff8a80'; }
    else if (!reduce) sparks(fx, colour, 14);
    if (ev.add) { const tot = fx.querySelector('.total'); tot.textContent = `${result} ${ev.add > 0 ? '+' : '−'} ${Math.abs(ev.add)} = ${result + ev.add}`; tot.classList.add('show'); }
    setTimeout(finish, nat20 || nat1 ? 2300 : 1700);
  }, tumble);
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function next(ctx) { const ev = queue.shift(); if (ev) play(ctx, ev); }

// Called with each update's events: every die roll (not coin flips) gets the show.
export function showRolls(ctx, events) {
  if (typeof document === 'undefined') return;
  for (const ev of events || []) {
    if (ev.type !== 'roll' || !(ev.sides > 2) || (ev.results?.length || 0) !== 1) continue;
    queue.push(ev);
  }
  if (!playing) next(ctx);
}
