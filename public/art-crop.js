// Fitting a picture to a card's art box: drag it (or the arrow keys), zoom with the slider or the wheel.
//   openCropper(file) -> a promise of the cut picture (a Blob), or null when cancelled
import { dialog, icon } from './settings.js';

const RATIO = 86.2 / 63.1; // the art box of card-frame.css
const WIDE = 1200;

export async function openCropper(file, { toast } = {}) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); toast?.('That picture can’t be read', 'error'); return null; }
  const w = img.naturalWidth, h = img.naturalHeight;
  // cx, cy: the point of the picture in the middle of the box; zoom 1: the picture just fills it
  const at = { cx: w / 2, cy: h / 2, zoom: 1 };
  const cut = () => { const cw = Math.min(w, h * RATIO) / at.zoom, ch = cw / RATIO; at.cx = Math.min(w - cw / 2, Math.max(cw / 2, at.cx)); at.cy = Math.min(h - ch / 2, Math.max(ch / 2, at.cy)); return { x: at.cx - cw / 2, y: at.cy - ch / 2, cw, ch }; };
  const d = dialog({ title: 'Fit the art', cls: 'ed-crop', body: `<div class="crop-box" tabindex="0" role="img" aria-label="The art. Drag it, or use the arrow keys"></div><label class="crop-zoom">${icon('search')}<input class="range" type="range" min="1" max="5" step="0.01" value="1" aria-label="Zoom"></label>`,
    foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="cropGo">${icon('check')}Use it</button>` });
  const box = d.el.querySelector('.crop-box'), slider = d.el.querySelector('input');
  img.draggable = false;
  box.append(img);
  const place = () => { slider.style.setProperty('--fill', `${((at.zoom - 1) / 4) * 100}%`); const c = cut(), k = box.clientWidth / c.cw; img.style.cssText = `width:${w * k}px;height:${h * k}px;transform:translate(${-c.x * k}px,${-c.y * k}px)`; };
  const move = (dx, dy) => { const k = box.clientWidth / cut().cw; at.cx -= dx / k; at.cy -= dy / k; place(); };
  slider.oninput = () => { at.zoom = Number(slider.value); place(); };
  box.addEventListener('wheel', (e) => { e.preventDefault(); at.zoom = Math.min(5, Math.max(1, at.zoom * Math.exp(-e.deltaY / 500))); slider.value = at.zoom; place(); }, { passive: false });
  box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); box.classList.add('drag'); };
  box.onpointermove = (e) => { if (box.hasPointerCapture(e.pointerId)) move(e.movementX, e.movementY); };
  box.onpointerup = box.onpointercancel = () => box.classList.remove('drag');
  box.onkeydown = (e) => { const s = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]; if (s) { e.preventDefault(); move(...s); } };
  d.el.querySelector('#cropGo').onclick = () => {
    const c = cut(), out = document.createElement('canvas');
    out.width = Math.round(Math.min(WIDE, c.cw)); out.height = Math.round(out.width / RATIO);
    out.getContext('2d').drawImage(img, c.x, c.y, c.cw, c.ch, 0, 0, out.width, out.height);
    out.toBlob((b) => d.close(b), 'image/jpeg', 0.94);
  };
  place(); box.focus();
  const blob = await d.done;
  URL.revokeObjectURL(url);
  return blob;
}
