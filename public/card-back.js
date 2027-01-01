// Draws card backs (sleeves.js says what is on one). Each is painted once, as a bitmap: the design as an SVG with real light
// and grain on it, then the logo, embossed. The table then only shows a picture, however many cards lie there.
//   backImage(sleeve, px) -> { url } when it is painted already, or { ready: Promise<url> }
import { backOf, makeBack, MORE_EMBLEMS } from './sleeves.js';
import { setIconSvg } from './set-icons.js';
import { inkOf } from './ink.js';

const W = 630, H = 880, CX = W / 2, CY = H / 2, EDGE = 20;

// ---------- colour ----------
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (x, y, t) => { const p = rgb(x), q = rgb(y); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
const lift = (c, t) => mix(c, 'ffffff', t), sink = (c, t) => mix(c, '000000', t);
const luma = (c) => { const [r, g, b] = rgb(c); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const f1 = (n) => Math.round(n * 10) / 10;
const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pol = (x, y, r, deg) => { const a = (deg - 90) * Math.PI / 180; return [f1(x + r * Math.cos(a)), f1(y + r * Math.sin(a))]; };
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

// ---------- what every design shares ----------
// grain: a lit, uneven surface laid over the colours; clouds: soft blotches of one colour; metal: the trim, raised and lit
const grain = (id, freq, depth, { octaves = 4, seed = 3, elevation = 58 } = {}) => `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}"/><feDiffuseLighting surfaceScale="${depth}" diffuseConstant="1.18" lighting-color="#fff"><feDistantLight azimuth="235" elevation="${elevation}"/></feDiffuseLighting></filter>`;
const clouds = (id, colour, freq, { seed = 5, gain = 3, floor = -1.35, octaves = 4 } = {}) => { const [r, g, b] = rgb(colour).map((v) => (v / 255).toFixed(3)); return `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}"/><feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${gain} 0 0 0 ${floor}"/></filter>`; };
const sheet = (filter, extra = '') => `<rect width="${W}" height="${H}" filter="url(#${filter})" ${extra}/>`;
const lit = (filter, opacity = 1) => sheet(filter, `opacity="${opacity}" style="mix-blend-mode:multiply"`);
const defs = (m) => `<linearGradient id="metal" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="${W - 60}" y2="${H}"><stop offset="0" stop-color="#${lift(m, 0.5)}"/><stop offset=".18" stop-color="#${m}"/><stop offset=".34" stop-color="#${sink(m, 0.38)}"/><stop offset=".48" stop-color="#${lift(m, 0.38)}"/><stop offset=".62" stop-color="#${m}"/><stop offset=".8" stop-color="#${sink(m, 0.45)}"/><stop offset="1" stop-color="#${lift(m, 0.25)}"/></linearGradient>
<filter id="raise" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="b"/><feSpecularLighting in="b" surfaceScale="3.4" specularConstant=".85" specularExponent="18" lighting-color="#fff6e0" result="s"><feDistantLight azimuth="235" elevation="38"/></feSpecularLighting><feComposite in="s" in2="SourceAlpha" operator="in" result="s"/><feGaussianBlur in="SourceAlpha" stdDeviation="3"/><feOffset dx="2.5" dy="4"/><feComponentTransfer result="d"><feFuncA type="linear" slope=".75"/></feComponentTransfer><feMerge><feMergeNode in="d"/><feMergeNode in="SourceGraphic"/><feMergeNode in="s"/></feMerge></filter>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<radialGradient id="vig" cx="50%" cy="48%" r="72%"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>`;
const box = (inset, r = 14) => `x="${inset}" y="${inset}" width="${W - inset * 2}" height="${H - inset * 2}" rx="${r}"`;
const line = (inset, w, r) => `<rect ${box(inset, r)} fill="none" stroke="url(#metal)" stroke-width="${w}"/>`;
const vignette = (o = 1) => `<rect width="${W}" height="${H}" fill="url(#vig)" opacity="${o}"/>`;
// the same thing in all four corners
const corners = (svg) => ['', `translate(${W} 0) scale(-1 1)`, `translate(0 ${H}) scale(1 -1)`, `translate(${W} ${H}) scale(-1 -1)`].map((t) => `<g${t ? ` transform="${t}"` : ''}>${svg}</g>`).join('');
const radial = (id, stops, r = 62, cy = 50) => `<radialGradient id="${id}" cx="50%" cy="${cy}%" r="${r}%">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="#${c}"/>`).join('')}</radialGradient>`;

// ---------- the designs: (a: ground, b: second colour, m: trim) -> [defs, drawing] ----------
const D = {
  tome(a, b, m) {
    const oval = (rx, ry, extra) => `<ellipse cx="${CX}" cy="${CY}" rx="${rx}" ry="${ry}" ${extra}/>`;
    const corner = `<path d="M34 34H190C182 62 158 66 138 60 146 84 126 100 104 92 98 118 84 126 66 122 72 146 62 170 34 178Z" fill="url(#metal)"/><path d="M50 50H150M50 50V140M62 62C92 60 104 76 98 90M62 62C60 92 76 104 90 98" fill="none" stroke="#${sink(m, 0.62)}" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="60" r="8" fill="#${lift(m, 0.45)}" stroke="#${sink(m, 0.5)}" stroke-width="2"/>`;
    return [grain('hide', '.045 .05', 5, { octaves: 5 }) + clouds('stain', sink(a, 0.65), '.011 .014', { gain: 4.4, floor: -2 }) + clouds('worn', lift(a, 0.3), '.02', { seed: 11, gain: 3, floor: -1.7 }) + clouds('mist', lift(b, 0.45), '.012 .02', { seed: 8, gain: 3.2, floor: -1.35 }) + radial('g', [[0, lift(a, 0.12)], [0.7, a], [1, sink(a, 0.45)]], 70) + radial('deep', [[0, lift(b, 0.28)], [0.55, b], [1, sink(b, 0.68)]], 52)
      + `<clipPath id="ov"><ellipse cx="${CX}" cy="${CY}" rx="196" ry="292"/></clipPath>`,
    `<rect width="${W}" height="${H}" fill="url(#g)"/>${sheet('stain')}${sheet('worn', 'opacity=".5"')}${lit('hide')}
     <g filter="url(#raise)">${line(38, 5, 10)}</g><rect ${box(50, 6)} fill="none" stroke="#${sink(a, 0.7)}" stroke-width="3" stroke-dasharray="11 8" opacity=".8"/>
     ${oval(236, 334, 'fill="#000" opacity=".5" filter="url(#soft)"')}${oval(226, 322, `fill="#${sink(a, 0.5)}"`)}
     <g clip-path="url(#ov)"><rect width="${W}" height="${H}" fill="url(#deep)"/>${sheet('mist', 'opacity=".6"')}${lit('hide', 0.35)}${oval(196, 292, 'fill="none" stroke="#000" stroke-width="44" opacity=".55" filter="url(#soft)"')}</g>
     <g filter="url(#raise)">${oval(226, 322, 'fill="none" stroke="url(#metal)" stroke-width="7"')}${oval(199, 295, 'fill="none" stroke="url(#metal)" stroke-width="10"')}${range(28, (i) => { const t = i / 28 * Math.PI * 2; return `<circle cx="${f1(CX + 212.5 * Math.cos(t))}" cy="${f1(CY + 308.5 * Math.sin(t))}" r="4.6" fill="url(#metal)"/>`; }).join('')}${corners(corner)}</g>${vignette(0.7)}`];
  },
  window(a, b, m) {
    const rnd = dice(41), glass = [a, a, b, b, mix(a, b, 0.5), m, lift(a, 0.25), lift(b, 0.25)], pane = (i) => `#${mix(glass[i % glass.length], rnd() > 0.5 ? 'ffffff' : '000000', rnd() * 0.28)}`;
    const lead = `stroke="#0b0a0c" stroke-width="7" stroke-linejoin="round"`;
    const ring = (n, r1, r2, off, pick) => range(n, (i) => { const s = 360 / n, p = i * s + off, [x1, y1] = pol(CX, CY, r1, p), [x2, y2] = pol(CX, CY, r2, p), [x3, y3] = pol(CX, CY, r2, p + s), [x4, y4] = pol(CX, CY, r1, p + s); return `<path d="M${x1} ${y1}L${x2} ${y2}A${r2} ${r2} 0 0 1 ${x3} ${y3}L${x4} ${y4}A${r1} ${r1} 0 0 0 ${x1} ${y1}Z" fill="${pane(pick(i))}" ${lead}/>`; }).join('');
    const petal = (n, r1, r2, w, off, pick) => range(n, (i) => { const p = i * 360 / n + off, [x1, y1] = pol(CX, CY, r1, p), [x2, y2] = pol(CX, CY, r2, p), [xa, ya] = pol(CX, CY, (r1 + r2) / 2 + 14, p - w), [xb, yb] = pol(CX, CY, (r1 + r2) / 2 + 14, p + w); return `<path d="M${x1} ${y1}Q${xa} ${ya} ${x2} ${y2}Q${xb} ${yb} ${x1} ${y1}Z" fill="${pane(pick(i))}" ${lead}/>`; }).join('');
    let quarry = '';
    for (let y = -60, r = 0; y < H + 60; y += 47, r++) for (let x = (r % 2 ? 0 : 35); x < W + 70; x += 70) quarry += `<path d="M${x} ${y - 47}L${x + 35} ${y}L${x} ${y + 47}L${x - 35} ${y}Z" fill="${pane(rnd() < 0.62 ? 2 : Math.floor(rnd() * 8))}" stroke="#0b0a0c" stroke-width="4.500"/>`;
    return [grain('hide', '.014 .02', 5, { octaves: 3 }) + `<radialGradient id="sun" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#fff8e0" stop-opacity=".62"/><stop offset=".5" stop-color="#fff2cc" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`,
      `<rect width="${W}" height="${H}" fill="#${b}"/>${quarry}<circle cx="${CX}" cy="${CY}" r="272" fill="#0b0a0c"/>${ring(24, 196, 262, 0, (i) => (i % 2 ? 0 : 5))}${ring(12, 112, 196, 15, () => 2)}${petal(12, 112, 200, 13, 0, (i) => (i % 2 ? 0 : 6))}${petal(12, 200, 260, 7, 15, () => 5)}<circle cx="${CX}" cy="${CY}" r="108" fill="#${mix(b, 'ffffff', 0.12)}" ${lead}/>
       ${lit('hide', 0.9)}<rect width="${W}" height="${H}" fill="url(#sun)" style="mix-blend-mode:overlay"/><rect width="${W}" height="${H}" fill="url(#sun)" opacity=".35" style="mix-blend-mode:soft-light"/>
       <g filter="url(#raise)"><circle cx="${CX}" cy="${CY}" r="270" fill="none" stroke="#2c2a2e" stroke-width="13"/><circle cx="${CX}" cy="${CY}" r="110" fill="none" stroke="#2c2a2e" stroke-width="10"/>${line(34, 12, 8)}</g>`];
  },
  waves(a, b, m) {
    const wave = (x, y, r, t) => { const c = mix(a, b, t); return range(5, (i) => `<circle cx="${x}" cy="${y}" r="${f1(r * (1 - i * 0.2))}" fill="#${i % 2 ? mix(c, b, 0.82) : i ? c : sink(c, 0.12)}" stroke="#${sink(a, 0.55)}" stroke-width="2"/>`).join(''); };
    let sea = '';
    for (let y = 520, r = 0; y < H + 90; y += 35, r++) for (let x = r % 2 ? 0 : -62; x < W + 90; x += 124) sea += wave(x + 0, y + 70, 70, Math.max(0, 0.34 - r * 0.045));
    // one big breaking wave on each side, its foam curling in
    const curl = (flip) => `<g${flip ? ` transform="translate(${W} 0) scale(-1 1)"` : ''}><path d="M-10 640C40 560 60 470 40 400 90 380 160 396 186 452 170 440 146 440 132 454 156 462 168 484 166 508 152 490 130 488 116 500 132 516 134 540 126 560 170 640 260 690 330 700L330 800H-10Z" fill="#${a}" stroke="#${sink(a, 0.6)}" stroke-width="4"/><path d="M-10 610C60 560 90 480 66 418M-10 660C70 610 120 540 96 460M-10 710C90 680 130 620 118 560M20 760C110 730 160 690 170 640" fill="none" stroke="#${mix(a, b, 0.55)}" stroke-width="9" stroke-linecap="round"/><path d="M40 400C90 380 160 396 186 452 170 440 146 440 132 454 156 462 168 484 166 508 152 490 130 488 116 500 104 470 76 440 40 432Z" fill="#${lift(b, 0.35)}" stroke="#${sink(a, 0.6)}" stroke-width="4" stroke-linejoin="round"/>${range(9, (i) => `<circle cx="${190 + (i * 37) % 62}" cy="${404 + (i * 53) % 116}" r="${3 + i % 4}" fill="#${lift(b, 0.35)}"/>`).join('')}</g>`;
    const mist = range(6, (i) => { const y = 96 + i * 44, x = [70, 360, 120, 420, 40, 470][i], w = [190, 160, 120, 130, 110, 100][i]; return `<path d="M${x} ${y}h${w}" stroke="#${mix(b, a, 0.24)}" stroke-width="7" stroke-linecap="round"/><path d="M${x + 34} ${y + 13}h${w}" stroke="#${mix(b, a, 0.24)}" stroke-width="4" stroke-linecap="round"/>`; }).join('');
    return [grain('hide', '.7 .05', 1.3, { octaves: 2, elevation: 62 }) + grain('pulp', '.03', 2.6, { octaves: 5, seed: 9 }) + `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${mix(a, b, 0.45)}"/><stop offset=".34" stop-color="#${b}"/><stop offset=".6" stop-color="#${lift(b, 0.25)}"/></linearGradient><linearGradient id="disc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${m}"/><stop offset="1" stop-color="#${mix(m, b, 0.4)}"/></linearGradient>`,
      `<rect width="${W}" height="${H}" fill="url(#sky)"/>${mist}<circle cx="${CX}" cy="404" r="186" fill="url(#disc)"/>${curl(false)}${curl(true)}${sea}${lit('hide', 0.55)}${lit('pulp', 0.6)}<rect ${box(35, 6)} fill="none" stroke="#${sink(a, 0.35)}" stroke-width="10"/><rect ${box(46, 3)} fill="none" stroke="#${lift(b, 0.3)}" stroke-width="4"/>${vignette(0.45)}`];
  },
  deco(a, b, m) {
    const fan = (y, dir) => range(7, (i) => { const r = 380 - i * 50; return `<path d="M${CX - r} ${y}A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${CX + r} ${y}Z" fill="#${i % 2 ? sink(a, 0.1) : mix(b, a, i * 0.07)}" stroke="url(#metal)" stroke-width="${i % 2 ? 2.5 : 5}"/>`; }).join('') + range(25, (i) => { const [x, yy] = pol(CX, y, 380, dir > 0 ? -90 + i * 7.5 : 90 + i * 7.5); return `<path d="M${CX} ${y}L${x} ${yy}" stroke="url(#metal)" stroke-width="1.8" opacity=".75"/>`; }).join('');
    const step = '<path d="M34 214V150H64V108H108V64H150V34H214" fill="none" stroke="url(#metal)" stroke-width="7"/><path d="M34 190V132H48V92H92V48H132V34H190" fill="none" stroke="url(#metal)" stroke-width="3"/><path d="M34 34H112L34 112Z" fill="url(#metal)"/>';
    const shell = `<clipPath id="in"><rect ${box(36, 4)}/></clipPath>`;
    return [shell + grain('hide', '.9', 0.9, { octaves: 2, elevation: 64 }) + `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${b}"/><stop offset=".5" stop-color="#${sink(a, 0.2)}"/><stop offset="1" stop-color="#${b}"/></linearGradient>`,
      `<rect width="${W}" height="${H}" fill="url(#g)"/><g clip-path="url(#in)">${range(37, (i) => { const [x, y] = pol(CX, CY, 620, i * 10); return `<path d="M${CX} ${CY}L${x} ${y}" stroke="#${m}" stroke-width="1.600" opacity=".4"/>`; }).join('')}<g filter="url(#raise)">${fan(H - 36, 1)}${fan(36, -1)}</g></g>
       ${lit('hide', 0.6)}<g filter="url(#raise)"><path d="M${CX} ${CY - 178}L${CX + 178} ${CY}L${CX} ${CY + 178}L${CX - 178} ${CY}Z" fill="#${sink(a, 0.25)}" stroke="url(#metal)" stroke-width="8"/><path d="M${CX} ${CY - 156}L${CX + 156} ${CY}L${CX} ${CY + 156}L${CX - 156} ${CY}Z" fill="none" stroke="url(#metal)" stroke-width="2.500"/>${line(36, 8, 4)}${corners(step)}</g>${vignette(0.55)}`];
  },
  scales(a, b, m) {
    let hide = '';
    const s = 62, rnd = dice(7);
    for (let y = H + 40, r = 0; y > -90; y -= 38, r++) for (let x = r % 2 ? 0 : -s / 2; x < W + s; x += s) {
      const d = Math.min(1, Math.hypot((x - CX) / 330, (y - 20 - CY) / 440)), c = mix(mix(lift(b, 0.1), a, Math.min(1, d * 1.5)), '000000', Math.max(0, d - 0.55) * 0.95 + rnd() * 0.12);
      hide += `<g transform="translate(${x} ${y})"><path d="M-33 -46C-35 -14 -18 10 0 26 18 10 35 -14 33 -46Z" fill="#${c}" stroke="#${sink(a, 0.84)}" stroke-width="3.500"/><path d="M0 22C-14 8 -26 -12 -27 -40" fill="none" stroke="#${lift(c, 0.42)}" stroke-width="2.600" opacity=".75"/><path d="M0 14V-36M0 14C-7 4 -11 -8 -12 -26M0 14C7 4 11 -8 12 -26" stroke="#${sink(c, 0.42)}" stroke-width="2" fill="none"/></g>`;
    }
    hide = hide.split('</g>').filter(Boolean).map((g) => `${g}</g>`).join(''); // drawn from the bottom row up: each row lies over the one below
    const claw = `<path d="M34 34H168C130 52 104 66 92 92 66 104 52 130 34 168Z" fill="url(#metal)"/><path d="M92 92C112 104 128 128 130 158 112 140 84 130 66 110Z" fill="url(#metal)"/><path d="M48 48L84 84M56 44H120M44 56V120" stroke="#${sink(m, 0.6)}" stroke-width="3" stroke-linecap="round"/>`;
    return [grain('hide', '.05 .02', 3.4, { octaves: 5 }), `<rect width="${W}" height="${H}" fill="#${sink(a, 0.6)}"/>${hide}${lit('hide', 0.85)}${vignette(0.9)}<g filter="url(#raise)">${line(36, 9, 8)}${line(50, 2.5, 4)}${corners(claw)}</g>`];
  },
  runes(a, b) {
    const rnd = dice(19), G = ['M0-15V15M0-15L11-6L0 2', 'M-8-15V15M-8-15L9-7V15', 'M0-15V15M0-9L10-1L0 7', 'M-7-15V15M-7-13L8-4M-7-3L8 6', 'M-8-15L8 0L-8 15', 'M-8-14L8 14M8-14L-8 14', 'M0-15V15M-9-7L9 7', 'M-8-15V15M8-15V15M-8-5L8 5', 'M0-15V15M-9-4L0-15L9-4', 'M0 15V-15M-9 4L0 15L9 4', 'M-8-15V15L8 3L-8-5', 'M0-15L9-3L0 9L-9-3ZM-9 15L0 9L9 15'];
    const cut = (x, y, rot, k) => `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${k})" d="${G[Math.floor(rnd() * G.length)]}"/>`;
    const circle = range(24, (i) => { const [x, y] = pol(CX, CY, 224, i * 15); return cut(x, y, i * 15, 1.25); }).join('');
    const rail = [84, 796].map((y) => range(9, (i) => cut(125 + i * 47.5, y, 0, 1.05)).join('')).join('');
    const knots = [150, 190, 690, 730].map((y) => `<path d="M64 ${y}h${W - 128}"/>`).join('');
    const cracks = '<path d="M20 300L96 322L132 304L176 340M610 590L548 574L520 600L470 586M420 20L436 84L416 116M190 860L206 800L192 770"/>';
    const carved = (svg, w) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#${lift(a, 0.4)}" stroke-width="${w}" transform="translate(1.8 2.200)" opacity=".7">${svg}</g><g stroke="#${sink(a, 0.82)}" stroke-width="${w}">${svg}</g></g>`;
    const lines = `<circle cx="${CX}" cy="${CY}" r="258"/><circle cx="${CX}" cy="${CY}" r="190"/><rect ${box(44, 6)}/><rect ${box(60, 3)}/>${knots}`;
    return [grain('hide', '.028 .034', 11, { octaves: 6, elevation: 52 }) + clouds('moss', sink(a, 0.6), '.009', { gain: 4, floor: -1.9 }) + radial('g', [[0, lift(a, 0.2)], [0.6, a], [1, sink(a, 0.4)]], 72) + radial('well', [[0, b], [1, a]], 40),
      `<rect width="${W}" height="${H}" fill="url(#g)"/>${sheet('moss', 'opacity=".7"')}${lit('hide')}<circle cx="${CX}" cy="${CY}" r="190" fill="#000" opacity=".34"/><circle cx="${CX}" cy="${CY}" r="150" fill="#${b}" opacity=".28" filter="url(#soft)"/>${carved(cracks, 3)}${carved(lines, 6)}${carved(circle + rail, 9)}<g fill="none" stroke="#${lift(b, 0.3)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)">${circle}${rail}</g>${vignette(0.85)}`];
  },
  scroll(a, b, m) {
    // a tapering spiral with a bud at its heart
    const curl = (x, y, ang, r, dir, w) => { let d = '', px = x, py = y, h = ang; const n = 46; for (let i = 0; i < n; i++) { const k = i / n, seg = r * 0.13 * (1 - k * 0.72); h += dir * (3.2 + k * 17); px += Math.cos(h * Math.PI / 180) * seg; py += Math.sin(h * Math.PI / 180) * seg; d += `L${f1(px)} ${f1(py)}`; } return `<path d="M${x} ${y}${d}" stroke-width="${w}"/><circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(w * 1.05)}" fill="url(#metal)" stroke="none"/>`; };
    const leaf = (x, y, rot, k) => `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${k})" d="M0 0C10-14 34-16 50 0 34 16 10 14 0 0Z" fill="url(#metal)" stroke="none"/>`;
    const quarter = curl(CX, 74, 168, 150, -1, 8) + curl(CX - 30, 80, 150, 118, 1, 6.5) + curl(74, CY, -78, 150, 1, 8) + curl(80, CY - 40, -60, 112, -1, 6.5) + curl(70, 70, 45, 128, 1, 8) + curl(70, 70, 45, 128, -1, 8) + curl(150, 236, -30, 84, 1, 5) + curl(196, 168, 100, 72, -1, 5)
      + leaf(70, 70, 45, 1.5) + leaf(CX, 74, 200, 0.9) + leaf(74, CY, -70, 0.9) + leaf(172, 206, 48, 0.8);
    return [`<clipPath id="in"><rect ${box(36, 16)}/></clipPath>` + grain('hide', '.012', 2.4, { octaves: 3, elevation: 60 }) + clouds('deep', b, '.012', { gain: 3, floor: -1.2 }) + radial('g', [[0, lift(a, 0.32)], [0.45, a], [1, sink(b, 0.25)]], 66) + '<linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></linearGradient>',
      `<rect width="${W}" height="${H}" fill="url(#g)"/>${sheet('deep', 'opacity=".55"')}${lit('hide', 0.5)}<rect width="${W}" height="${H}" fill="url(#gloss)"/><g fill="none" stroke="url(#metal)" stroke-linecap="round" stroke-linejoin="round" filter="url(#raise)"><g clip-path="url(#in)">${corners(quarter)}</g>${line(36, 10, 16)}</g>${vignette(0.6)}`];
  },
  hedron(a, b, m) {
    const rnd = dice(23), cols = 7, rows = 10, at = range(rows + 1, (r) => range(cols + 1, (c) => [c * W / cols + (c && c < cols ? (rnd() - 0.5) * 62 : 0), r * H / rows + (r && r < rows ? (rnd() - 0.5) * 62 : 0)]));
    const tri = (p, q, s) => { const x = (p[0] + q[0] + s[0]) / 3, y = (p[1] + q[1] + s[1]) / 3, t = Math.min(1, Math.max(0, (x + y) / (W + H) * 1.5 - 0.25)), c = mix(a, b, t), k = rnd(); return `<path d="M${[p, q, s].map((v) => `${f1(v[0])} ${f1(v[1])}`).join('L')}Z" fill="#${k > 0.5 ? lift(c, (k - 0.5) * 0.62) : sink(c, (0.5 - k) * 1.05)}" stroke="#${sink(c, 0.55)}" stroke-width="1.500"/>`; };
    let facets = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const [p, q, s, u] = [at[r][c], at[r][c + 1], at[r + 1][c], at[r + 1][c + 1]]; facets += rnd() > 0.5 ? tri(p, q, s) + tri(q, u, s) : tri(p, q, u) + tri(p, u, s); }
    const T = [CX, CY - 292], B = [CX, CY + 292], L = [CX - 178, CY - 18], R = [CX + 178, CY - 18], F = [CX - 34, CY + 46], face = (pts, c) => `<path d="M${pts.map((v) => v.join(' ')).join('L')}Z" fill="#${c}" stroke="#${sink(a, 0.8)}" stroke-width="3" stroke-linejoin="round"/>`;
    const g = mix(a, m, 0.55), lines = (p, q, s) => range(4, (i) => { const k = 0.2 + i * 0.16, z = (u, v) => `${f1(u[0] + (v[0] - u[0]) * k)} ${f1(u[1] + (v[1] - u[1]) * k)}`; return `<path d="M${z(q, p)}L${z(s, p)}"/>`; }).join('');
    return [grain('hide', '.05', 4, { octaves: 5 }), `<rect width="${W}" height="${H}" fill="#${a}"/>${facets}<path d="M${[T, R, B, L].map((v) => v.join(' ')).join('L')}Z" fill="#000" opacity=".7" filter="url(#soft)"/>${face([T, L, F], lift(g, 0.22))}${face([T, F, R], g)}${face([B, L, F], sink(g, 0.28))}${face([B, F, R], sink(g, 0.5))}<g fill="none" stroke="#${sink(g, 0.6)}" stroke-width="3">${lines(T, L, F)}${lines(T, F, R)}${lines(B, L, F)}${lines(B, F, R)}</g>${lit('hide', 0.9)}<g filter="url(#raise)">${line(36, 7, 4)}</g>${vignette(0.7)}`];
  },
  briar(a, b, m) {
    const rnd = dice(77), vine = b, wood = (d, w) => `<path d="${d}" stroke="#${sink(vine, 0.72)}" stroke-width="${w + 5}"/><path d="${d}" stroke="#${sink(vine, 0.2)}" stroke-width="${w}"/><path d="${d}" stroke="#${lift(vine, 0.35)}" stroke-width="${f1(w * 0.22)}" transform="translate(${f1(-w * 0.2)} ${f1(-w * 0.2)})" opacity=".85"/>`;
    // two stems wound round each other along each side
    const stem = (along, len, off, phase, amp) => { let d = ''; for (let t = 0; t <= len; t += 11) { const s = off + Math.sin(t / 46 + phase) * amp + Math.sin(t / 17 + phase * 3) * 3; d += `${d ? 'L' : 'M'}${along === 'x' ? `${t} ${f1(s)}` : `${f1(s)} ${t}`}`; } return d; };
    const thorn = (x, y, rot, k) => `<path transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)}) scale(${k})" d="M-9 0C-4-6-2-16 4-30 5-14 8-5 11 0Z" fill="#${lift(vine, 0.12)}" stroke="#${sink(vine, 0.75)}" stroke-width="2.500"/>`;
    const thorns = (along, len, off, phase, amp) => range(Math.floor(len / 47), (i) => { const t = 24 + i * 47 + rnd() * 14, s = off + Math.sin(t / 46 + phase) * amp, side = i % 2 ? 1 : -1; return along === 'x' ? thorn(t, s + side * 7, side < 0 ? 0 : 180, 0.95) : thorn(s + side * 7, t, side < 0 ? -90 : 90, 0.95); }).join('');
    const sides = [['x', W, 62, 0, 22], ['x', W, H - 62, 1.2, 22], ['y', H, 62, 0.6, 22], ['y', H, W - 62, 2, 22]];
    const all = sides.map(([k, l, o, p, w]) => `${wood(stem(k, l, o, p + Math.PI, w), 12)}${thorns(k, l, o, p, w)}${wood(stem(k, l, o, p, w), 16)}`).join('');
    const reach = 'M60 150C130 190 150 250 128 310 112 356 140 392 186 388M150 60C190 124 250 150 300 128', arms = corners(`${wood(reach, 9)}${thorn(136, 236, 70, 0.9)}${thorn(127, 318, 250, 0.8)}${thorn(214, 128, -40, 0.8)}${thorn(156, 380, 200, 0.7)}`);
    const petals = (r, n, c, off) => range(n, (i) => `<ellipse transform="rotate(${i * 360 / n + off}) translate(0 ${-r * 0.55})" rx="${f1(r * 0.52)}" ry="${f1(r * 0.6)}" fill="#${c}" stroke="#${sink(m, 0.68)}" stroke-width="2"/>`).join('');
    const rose = `<g transform="translate(74 74)"><path transform="rotate(20)" d="M30 0C60-22 84-14 98 4 74 20 48 20 30 0Z" fill="#${sink(vine, 0.1)}" stroke="#${sink(vine, 0.75)}" stroke-width="2.500"/><path transform="rotate(72)" d="M30 0C60-22 84-14 98 4 74 20 48 20 30 0Z" fill="#${sink(vine, 0.28)}" stroke="#${sink(vine, 0.75)}" stroke-width="2.500"/>${petals(44, 6, sink(m, 0.3), 0)}${petals(32, 5, m, 30)}${petals(20, 4, lift(m, 0.16), 10)}<circle r="8" fill="#${sink(m, 0.45)}"/></g>`;
    return [grain('hide', '.05 .06', 4, { octaves: 5 }) + clouds('fog', lift(a, 0.42), '.006 .012', { gain: 2.6, floor: -1.15 }) + radial('g', [[0, lift(a, 0.34)], [0.55, a], [1, sink(a, 0.6)]], 62),
      `<rect width="${W}" height="${H}" fill="url(#g)"/>${sheet('fog', 'opacity=".55"')}<g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#raise)">${arms}${all}${corners(rose)}</g>${lit('hide', 0.6)}${vignette(0.6)}`];
  },
  split(a, b, m) {
    const seam = 'M640 -10L430 236L470 330L300 460L336 548L-10 890', left = `${seam}L-10 -10Z`, right = `${seam}L640 890Z`;
    const dots = '<pattern id="pa" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M22 6L38 22L22 38L6 22Z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="22" cy="22" r="3" fill="#fff"/></pattern><pattern id="pb" width="36" height="52" patternUnits="userSpaceOnUse"><path d="M0 26Q9 4 18 26T36 26M0 52Q9 30 18 52T36 52" fill="none" stroke="#fff" stroke-width="2"/></pattern>';
    return [`<clipPath id="in"><rect ${box(36, 8)}/></clipPath>` + dots + grain('hide', '.03 .04', 5.5, { octaves: 5 }) + clouds('st', '000000', '.01', { gain: 3.4, floor: -1.7 }) + `<linearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#${lift(a, 0.16)}"/><stop offset=".6" stop-color="#${sink(a, 0.3)}"/></linearGradient><linearGradient id="gb" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#${lift(b, 0.16)}"/><stop offset=".6" stop-color="#${sink(b, 0.3)}"/></linearGradient>`,
      `<path d="${left}" fill="url(#ga)"/><path d="${left}" fill="url(#pa)" opacity=".13"/><path d="${right}" fill="url(#gb)"/><path d="${right}" fill="url(#pb)" opacity=".13"/>${sheet('st', 'opacity=".55"')}${lit('hide')}<path d="${seam}" fill="none" stroke="#000" stroke-width="40" opacity=".5" filter="url(#soft)"/><g filter="url(#raise)" fill="none" stroke="url(#metal)" stroke-linejoin="miter"><g clip-path="url(#in)"><path d="${seam}" stroke-width="13"/><path d="${seam}" stroke-width="3" transform="translate(-17 -13)"/><path d="${seam}" stroke-width="3" transform="translate(17 13)"/></g>${line(36, 8, 8)}${line(50, 2.5, 4)}</g>${vignette(0.8)}`];
  },
  nebula(a, b, m) {
    const rnd = dice(301), stars = range(150, () => { const r = rnd(); return `<circle cx="${f1(rnd() * W)}" cy="${f1(rnd() * H)}" r="${f1(0.7 + r * r * 2.6)}" fill="#fff" opacity="${f1(0.35 + rnd() * 0.65)}"/>`; }).join('');
    const flare = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0-26L2.200-2.200L26 0L2.200 2.200L0 26L-2.200 2.200L-26 0L-2.200-2.200Z" fill="#fff" filter="url(#glow)"/>`;
    const arm = (n, c, w) => range(n, (i) => { let d = ''; for (let t = 0; t <= 60; t++) { const [x, y] = pol(CX, CY, 34 + t * 8.2, i * 360 / n + t * 5.6); d += `${d ? 'L' : 'M'}${x} ${y}`; } return `<path d="${d}" fill="none" stroke="#${c}" stroke-width="${w}" stroke-linecap="round"/>`; }).join('');
    return [clouds('ca', a, '.0055 .008', { gain: 4.6, floor: -1.9, octaves: 6, seed: 4 }) + clouds('cb', b, '.007 .0055', { gain: 5, floor: -2.35, octaves: 6, seed: 21 }) + clouds('cw', lift(b, 0.65), '.012 .009', { gain: 6, floor: -3.5, octaves: 6, seed: 21 }) + clouds('dark', '05030c', '.009', { gain: 5, floor: -2.7, octaves: 6, seed: 60 }) + '<filter id="far" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".014" numOctaves="4" seed="2" result="n"/><feGaussianBlur in="SourceGraphic" stdDeviation="15"/><feDisplacementMap in2="n" scale="150" xChannelSelector="R" yChannelSelector="G"/></filter>',
      `<rect width="${W}" height="${H}" fill="#${sink(mix(a, b, 0.3), 0.84)}"/>${sheet('ca')}${sheet('cb', 'opacity=".85"')}<g filter="url(#far)" style="mix-blend-mode:screen" opacity=".9">${arm(3, lift(a, 0.3), 64)}${arm(3, lift(b, 0.25), 24)}</g>${sheet('cw', 'opacity=".75" style="mix-blend-mode:screen"')}${sheet('dark', 'opacity=".85"')}<circle cx="${CX}" cy="${CY}" r="104" fill="#${lift(m, 0.35)}" opacity=".55" filter="url(#soft)"/>${stars}${flare(140, 190, 1.2)}${flare(500, 280, 0.8)}${flare(456, 690, 1.25)}${flare(120, 610, 0.7)}${vignette(0.8)}<g filter="url(#raise)">${line(36, 4, 12)}</g>`];
  },
  plain(a, b, m) {
    return [grain('hide', '.8', 1.2, { octaves: 2, elevation: 62 }) + radial('g', [[0, lift(b, 0.06)], [1, a]], 70), `<rect width="${W}" height="${H}" fill="url(#g)"/>${lit('hide', 0.55)}<g filter="url(#raise)">${line(40, 4, 14)}</g>${vignette(0.45)}`];
  },
  linen(a, b, m) {
    return [`<pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#${a}"/><path d="M0 1.500H3M3 4.500H6" stroke="#${lift(a, 0.2)}" stroke-width="2"/><path d="M1.500 3V6M4.500 0V3" stroke="#${b}" stroke-width="2"/></pattern>` + grain('hide', '.012 .5', 1.5, { octaves: 3, elevation: 62 }) + grain('warp', '.5 .012', 1.5, { octaves: 3, seed: 8, elevation: 62 }),
      `<rect width="${W}" height="${H}" fill="url(#weave)"/>${lit('hide', 0.6)}${lit('warp', 0.6)}<rect ${box(46, 8)} fill="none" stroke="#${sink(b, 0.45)}" stroke-width="4" stroke-dasharray="15 9" stroke-linecap="round" transform="translate(1.500 2.500)" opacity=".5"/><rect ${box(46, 8)} fill="none" stroke="#${m}" stroke-width="4" stroke-dasharray="15 9" stroke-linecap="round"/>${vignette(0.3)}`];
  },
  halo(a, b, m) {
    return [grain('hide', '.8', 1, { octaves: 2, elevation: 62 }) + radial('g', [[0, lift(b, 0.08)], [0.5, mix(a, b, 0.4)], [1, a]], 62), `<rect width="${W}" height="${H}" fill="url(#g)"/>${lit('hide', 0.5)}<circle cx="${CX}" cy="${CY}" r="176" fill="none" stroke="url(#metal)" stroke-width="4.500" filter="url(#raise)"/>${vignette(0.4)}`];
  },
  brackets(a, b, m) {
    return [grain('hide', '.8', 1.2, { octaves: 2, elevation: 62 }) + radial('g', [[0, b], [1, a]], 75), `<rect width="${W}" height="${H}" fill="url(#g)"/>${lit('hide', 0.55)}<g filter="url(#raise)" fill="none" stroke="url(#metal)" stroke-width="5" stroke-linecap="square">${corners('<path d="M56 134V56H134"/>')}</g>${vignette(0.4)}`];
  },
  contour(a, b) {
    // rings round two hills, each bending a little more than the one inside it
    const hill = (x, y, n, p) => range(n, (i) => { const r = 26 + i * 31; let d = ''; for (let t = 0; t < 72; t++) { const g = t / 72 * Math.PI * 2, k = r * (1 + 0.17 * Math.sin(g * 2 + p + i * 0.09) + 0.09 * Math.sin(g * 3 - p * 2 + i * 0.16)); d += `${d ? 'L' : 'M'}${f1(x + k * Math.cos(g))} ${f1(y + k * 1.12 * Math.sin(g))}`; } return `<path d="${d}Z" stroke-width="${i % 5 === 4 ? 3.4 : 1.7}"/>`; }).join('');
    return [grain('hide', '.8', 1, { octaves: 2, elevation: 62 }) + radial('g', [[0, lift(a, 0.06)], [1, a]], 75), `<rect width="${W}" height="${H}" fill="url(#g)"/><g fill="none" stroke="#${b}" stroke-linejoin="round" opacity=".9">${hill(210, 610, 28, 0.8)}</g>${lit('hide', 0.5)}${vignette(0.4)}`];
  },
  pinstripe(a, b, m) {
    return [grain('hide', '.7 .04', 1.3, { octaves: 2, elevation: 62 }), `<rect width="${W}" height="${H}" fill="#${a}"/><path d="${range(26, (i) => `M${27.5 + i * 23} 0V${H}`).join('')}" stroke="#${b}" stroke-width="2.200"/>${lit('hide', 0.55)}<g filter="url(#raise)">${line(40, 3.5, 8)}</g>${vignette(0.45)}`];
  },
  dusk(a, b, m) {
    return [grain('hide', '.8', 1, { octaves: 2, elevation: 62 }) + `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${a}"/><stop offset=".72" stop-color="#${b}"/><stop offset=".72" stop-color="#${sink(a, 0.42)}"/><stop offset="1" stop-color="#${sink(a, 0.6)}"/></linearGradient>`, `<rect width="${W}" height="${H}" fill="url(#g)"/>${lit('hide', 0.5)}<path d="M0 ${H * 0.72}H${W}" stroke="#${m}" stroke-width="3"/>${vignette(0.3)}`];
  },
  picture(a, b, m) {
    return [radial('g', [[0, b], [1, a]]), `<rect ${box(33, 12)} fill="none" stroke="#000" stroke-width="24" opacity=".45" filter="url(#soft)"/><rect ${box(28, 10)} fill="none" stroke="#${a}" stroke-width="18"/><g filter="url(#raise)">${line(38, 5, 10)}</g>${vignette(0.5)}`];
  },
};
const LOGO_AT = { waves: 404 }; // the sun is above the middle

// What the logo sits on
function plate(kind, cy, r, a, m) {
  if (kind === 'none') return '';
  const shape = kind === 'disc' ? (k) => `<circle cx="${CX}" cy="${cy}" r="${f1(r * k)}"` : kind === 'gem' ? (k) => `<path d="M${CX} ${f1(cy - r * 1.28 * k)}L${f1(CX + r * 1.12 * k)} ${cy}L${CX} ${f1(cy + r * 1.28 * k)}L${f1(CX - r * 1.12 * k)} ${cy}Z"`
    : (k) => { const w = r * 0.98 * k, t = cy - r * 1.06 * k, b = cy + r * 1.24 * k; return `<path d="M${f1(CX - w)} ${f1(t)}Q${f1(CX - w * 0.45)} ${f1(t + r * 0.1)} ${CX} ${f1(t - r * 0.08)}Q${f1(CX + w * 0.45)} ${f1(t + r * 0.1)} ${f1(CX + w)} ${f1(t)}V${f1(cy + r * 0.12)}C${f1(CX + w)} ${f1(cy + r * 0.72)} ${f1(CX + w * 0.5)} ${f1(cy + r)} ${CX} ${f1(b)}C${f1(CX - w * 0.5)} ${f1(cy + r)} ${f1(CX - w)} ${f1(cy + r * 0.72)} ${f1(CX - w)} ${f1(cy + r * 0.12)}Z"`; };
  return `${shape(1.1)} fill="#000" opacity=".6" filter="url(#soft)"/><g filter="url(#raise)">${shape(1.04)} fill="url(#pl)" stroke="url(#metal)" stroke-width="13"/></g>${shape(0.9)} fill="none" stroke="#${m}" stroke-width="2.500" opacity=".75"/>`;
}

export function backSvg(s) {
  const [d, art] = D[s.design](s.a, s.b, s.m), y = logoAt(s), r = logoBox(s) * ({ disc: 0.7, shield: 0.62, gem: 0.78 }[s.plate] || 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs(s.m)}${d}<clipPath id="card"><rect ${box(EDGE, 16)}/></clipPath><radialGradient id="pl"><stop offset="0" stop-color="#${lift(s.a, 0.14)}"/><stop offset="1" stop-color="#${sink(s.a, luma(s.a) > 0.6 ? 0.14 : 0.52)}"/></radialGradient></defs><g clip-path="url(#card)">${art}${plate(s.plate, y, r, s.a, s.m)}</g></svg>`;
}
const logoBox = (s) => 90 + s.size * 4; // px in the 630-wide drawing
const logoAt = (s) => (LOGO_AT[s.design] && s.y === 50 ? LOGO_AT[s.design] : CY + (s.y - 50) * 5.6);

// ---------- pictures ----------
const loads = new Map(); // url -> Promise<HTMLImageElement or null>
function picture(url) {
  if (!loads.has(url)) loads.set(url, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth || i.width ? i : null); i.onerror = () => { loads.delete(url); ok(null); }; i.src = url; }));
  return loads.get(url);
}
const svgUrl = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
// An SVG file needs a size of its own before a canvas can draw it (some browsers draw nothing without one).
export const sizedSvg = (svg) => svg.replace(/<svg\b([^>]*)>/i, (_, at) => { const v = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(at), k = v ? 512 / Math.max(v[1], v[2]) : 1; return `<svg${at.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')} width="${v ? v[1] * k : 512}" height="${v ? v[2] * k : 512}">`; });
const texts = new Map();
async function svgFile(url) {
  if (!texts.has(url)) texts.set(url, fetch(url).then((r) => (r.ok ? r.text() : null)).catch(() => { texts.delete(url); return null; }));
  const text = await texts.get(url);
  return text && /<(?:path|circle|polygon|rect|ellipse|g)\b/i.test(text) ? picture(svgUrl(sizedSvg(text))) : null;
}
export const emblemSvg = (name) => setIconSvg(name) || (Object.hasOwn(MORE_EMBLEMS, name) ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${MORE_EMBLEMS[name]}</svg>` : null);
const inks = new Map(); // url -> canvas: the symbol alone, without what lies behind it (ink.js)
async function inkedFile(url) {
  const img = await svgFile(url);
  if (!img) return null;
  if (!inks.has(url)) { const c = canvasOf(img.naturalWidth || img.width, img.naturalHeight || img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height); const px = g.getImageData(0, 0, c.width, c.height); inkOf(px.data, c.width, c.height); g.putImageData(px, 0, 0); inks.set(url, c); }
  return inks.get(url);
}
// inked: it will be drawn in one colour, so a mana symbol goes without the disc behind it
export function logoImage(logo, inked = false) {
  const [kind, id] = [logo.slice(0, 1), logo.slice(2)];
  if (kind === 'i') { const svg = emblemSvg(id); return svg ? picture(svgUrl(sizedSvg(svg))) : null; }
  if (kind === 'm') return (inked ? inkedFile : svgFile)(`/symbols/${id}.svg`);
  if (kind === 's') return svgFile(`/seticons/${id}.svg`);
  return kind === 'u' ? picture(`/backs/${id}.webp`) : null;
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
// The logo, inked and raised from the card: a shadow under it, a lit edge up and to the left, a dark one down and to the right.
function emboss(g, img, s, k) {
  const side = logoBox(s) * k, iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, f = side / Math.max(iw, ih), w = iw * f, h = ih * f, x = CX * k - w / 2, y = logoAt(s) * k - h / 2;
  const tint = (paint) => { const c = canvasOf(w, h), p = c.getContext('2d'); p.drawImage(img, 0, 0, c.width, c.height); if (paint) { p.globalCompositeOperation = 'source-in'; p.fillStyle = paint(p, c); p.fillRect(0, 0, c.width, c.height); } return c; };
  const flat = (colour) => tint(() => colour), ink = s.ink === 'trim' ? s.m : s.ink, own = s.ink === 'own', pale = !own && luma(ink) > 0.45;
  const metal = (p, c) => { const l = p.createLinearGradient(0, 0, c.width * 0.6, c.height); [[0, lift(ink, 0.45)], [0.3, ink], [0.52, sink(ink, 0.24)], [0.7, lift(ink, 0.22)], [1, sink(ink, 0.3)]].forEach(([o, v]) => l.addColorStop(o, `#${v}`)); return l; };
  g.save();
  g.shadowColor = pale || own ? 'rgba(0,0,0,.8)' : 'rgba(0,0,0,.45)'; g.shadowBlur = 16 * k; g.shadowOffsetX = 3 * k; g.shadowOffsetY = 6 * k;
  g.drawImage(flat('#000'), x + 2 * k, y + 2.5 * k);
  g.restore();
  if (!own) g.drawImage(flat(`#${lift(ink, 0.6)}`), x - 1.6 * k, y - 1.8 * k);
  g.drawImage(tint(own ? null : metal), x, y);
}

const held = new Map();
async function paint(sleeve, px) {
  const s = backOf(sleeve), k = px / W, c = canvasOf(px, px * H / W), g = c.getContext('2d');
  g.fillStyle = '#0c0a09'; g.fillRect(0, 0, c.width, c.height); // the black edge every card has
  const m = s.design === 'picture' && /^(art|up):([^@]+)(?:@(\d+))?$/.exec(s.pic);
  if (s.design === 'picture') {
    const e = EDGE * k; g.fillStyle = `#${s.b}`; g.fillRect(e, e, c.width - e * 2, c.height - e * 2);
    const pic = m && await picture(m[1] === 'art' ? `/art/p/${m[2]}.jpg` : `/backs/${m[2]}.webp`);
    if (pic) { const w = c.width - e * 2, h = c.height - e * 2, f = Math.max(w / pic.naturalWidth, h / pic.naturalHeight), sw = w / f, sh = h / f, at = Number(m[3] ?? 50) / 100; g.imageSmoothingQuality = 'high'; g.drawImage(pic, (pic.naturalWidth - sw) * (sh < pic.naturalHeight - 1 ? 0.5 : at), (pic.naturalHeight - sh) * at, sw, sh, e, e, w, h); }
  }
  const [design, logo] = await Promise.all([picture(svgUrl(backSvg(s))), s.logo ? logoImage(s.logo, s.ink !== 'own') : null]);
  if (design) g.drawImage(design, 0, 0, c.width, c.height);
  loads.delete(svgUrl(backSvg(s))); // painted: the drawing itself isn't needed again
  if (logo) emboss(g, logo, s, k);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.93)), url = blob && URL.createObjectURL(blob);
  // read once before it is shown, or the card is blank for a moment (held on to, so the browser keeps it ready)
  if (url) { const i = new Image(); i.src = url; await i.decode().catch(() => {}); c.width = c.height = 0; held.set(url, i); }
  return url;
}

export const PX = 504, EDITOR_PX = 630;
const KEEP = 12; // of the editor's: it makes a new one at every touch
const made = new Map(); // `${back}|${px}` -> { url } or { ready }; the finish is drawn over it by card-frame.css
export function backImage(sleeve, px = PX) {
  const key = `${makeBack({ ...backOf(sleeve), finish: 'matte' })}|${px}`;
  let e = made.get(key);
  if (!e) {
    e = {};
    e.ready = paint(sleeve, px).then((url) => { e.url = url; if (!url) made.delete(key); return url; }, (err) => { console.error('card back:', err); made.delete(key); return null; });
    made.set(key, e);
    if (px === EDITOR_PX) for (const old of [...made.keys()].filter((x) => x.endsWith(`|${EDITOR_PX}`)).slice(0, -KEEP)) { const { url } = made.get(old); if (url) { URL.revokeObjectURL(url); held.delete(url); made.delete(old); } }
  }
  return e;
}
