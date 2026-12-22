// An uploaded SVG icon, drawn again from only the parts known to be harmless: plain shapes and plain numbers. Everything
// else (scripts, styles, links, images, text, event handlers, entities) never reaches the output, so there is no list of
// dangers to keep up with. -> the clean SVG, or null when no shape is left.
const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const NUMBER = /^-?[\d.]{1,20}(?:e-?\d{1,2})?(?:px|%)?$/i;
const PAINT = /^(?:none|currentColor|#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d.,%\s]{1,40}\))$/i;
const ATTRS = {
  d: /^[MmZzLlHhVvCcSsQqTtAa\d.,\s+eE-]{1,40000}$/, points: /^[\d.,\s+eE-]{1,20000}$/, transform: /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d.,\s+eE-]{1,120}\)[\s,]*){1,10}$/,
  fill: PAINT, stroke: PAINT, 'fill-rule': /^(?:evenodd|nonzero)$/, 'clip-rule': /^(?:evenodd|nonzero)$/, 'stroke-linecap': /^(?:round|square|butt)$/, 'stroke-linejoin': /^(?:round|bevel|miter)$/,
  ...Object.fromEntries(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-width', 'stroke-miterlimit'].map((k) => [k, NUMBER])),
};
// anything inside these is dropped with them
const HIDDEN = new Set(['script', 'style', 'defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker', 'filter', 'foreignobject', 'text', 'title', 'desc', 'metadata', 'switch', 'a', 'image', 'use', 'animate', 'set', 'iframe']);

export function cleanSvg(source) {
  const src = String(source).replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>/gi, '');
  const out = [], open = [];
  let box = null, shapes = 0, seen = false, hidden = 0;
  for (const m of src.matchAll(/<(\/?)([A-Za-z][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    const [, close, raw, attrText, self] = m, tag = raw.toLowerCase();
    if (hidden) { if (HIDDEN.has(tag) && !self) hidden += close ? -1 : 1; continue; }
    if (HIDDEN.has(tag)) { if (!close && !self) hidden = 1; continue; }
    if (close) { if (tag === 'g' && open.length) { open.pop(); out.push('</g>'); } continue; }
    const attrs = {};
    for (const a of attrText.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = (a[2] ?? a[3]).trim();
    // drawing programs put the paint in style="fill:#000;stroke:none"
    for (const s of String(attrs.style || '').split(';')) { const [k, v] = s.split(':').map((x) => x.trim()); if (k && v && !(k in attrs)) attrs[k] = v; }
    const kept = Object.entries(attrs).filter(([k, v]) => Object.hasOwn(ATTRS, k) && ATTRS[k].test(v));
    const text = (list) => list.map(([k, v]) => ` ${k}="${v}"`).join('');
    if (tag === 'svg' && !seen) {
      seen = true;
      const n = (v) => (NUMBER.test(v || '') && !/%$/.test(v) ? parseFloat(v) : NaN);
      box = /^\s*-?[\d.]+(?:[\s,]+-?[\d.]+){3}\s*$/.test(attrs.viewBox || '') ? attrs.viewBox.trim().replace(/[\s,]+/g, ' ') : n(attrs.width) > 0 && n(attrs.height) > 0 ? `0 0 ${n(attrs.width)} ${n(attrs.height)}` : null;
      out.push(`<g${text(kept.filter(([k]) => !['width', 'height', 'x', 'y'].includes(k)))}>`); open.push('g');
    } else if (tag === 'g') {
      out.push(`<g${text(kept)}>`);
      if (self) out.push('</g>'); else open.push('g');
      if (open.length > 60) return null;
    } else if (SHAPES.has(tag)) { out.push(`<${tag}${text(kept)}/>`); if (++shapes > 2000) return null; }
  }
  while (open.length) { open.pop(); out.push('</g>'); }
  return seen && shapes && box ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${out.join('')}</svg>` : null;
}
