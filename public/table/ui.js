// Small UI primitives for the table: popover menus, dialogs, forms, choose, target picking, toasts.
import { h, esc, clamp } from './util.js';

export function makeUI(ctx) {
  const layer = h('div.tb-ui');
  ctx.root.append(layer);
  let menu = null; // current popover
  let picking = null;

  function closeMenu() { menu?.remove(); menu = null; }

  function place(el, anchor, align) {
    layer.append(el);
    const r = anchor?.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor?.x ?? innerWidth / 2, top: anchor?.y ?? innerHeight / 2, right: anchor?.x ?? 0, bottom: anchor?.y ?? 0, width: 0, height: 0 };
    const m = el.getBoundingClientRect();
    if (align === 'end') { // drop down under the anchor, right edges aligned
      el.style.left = `${clamp(r.right - m.width, 8, innerWidth - m.width - 8)}px`;
      el.style.top = `${clamp(r.bottom + 8, 8, innerHeight - m.height - 8)}px`;
      return;
    }
    let x = r.right + 8, y = r.top;
    if (x + m.width > innerWidth - 8) x = r.left - m.width - 8;
    if (x < 8) x = clamp(r.left, 8, innerWidth - m.width - 8);
    y = clamp(y, 8, innerHeight - m.height - 8);
    el.style.left = `${x}px`; el.style.top = `${y}px`;
  }

  // items: [{ label, key?, run, danger?, group?, stepper?: n, disabled? }]
  function openMenu(items, anchor, { title, card, align } = {}) {
    closeMenu();
    const el = h('div.tb-menu', { role: 'menu' });
    if (card) el.append(card);
    const list = h('div.tb-menu-list');
    if (title) list.append(h('div.tb-menu-title', { text: title }));
    let lastGroup;
    for (const it of items) {
      if (it.group && lastGroup !== undefined && it.group !== lastGroup) list.append(h('div.tb-menu-sep'));
      lastGroup = it.group || '';
      if (it.stepper != null) {
        let n = it.stepper;
        const num = h('span.tb-step-n', { text: n });
        const go = h('button.tb-menu-item.tb-step-go', { type: 'button', on: { click: () => { closeMenu(); it.run(n); } } }, h('span', { text: it.label }), num);
        const mk = (d, t) => h('button.tb-step-btn', { type: 'button', 'aria-label': t, text: d < 0 ? '−' : '+', on: { click: (e) => { e.stopPropagation(); n = clamp(n + d, 1, 99); num.textContent = n; } } });
        list.append(h('div.tb-stepper', {}, go, mk(-1, 'fewer'), mk(1, 'more')));
        continue;
      }
      list.append(h(`button.tb-menu-item${it.danger ? '.danger' : ''}`, { type: 'button', disabled: it.disabled, on: { click: () => { closeMenu(); it.run(); } } },
        it.icon ? h('span.tb-menu-ico', { html: it.icon }) : null, h('span.tb-menu-label', { text: it.label }), it.key ? h('kbd', { text: it.key }) : null));
    }
    el.append(list);
    place(el, anchor, align);
    menu = el;
    el.querySelector('button')?.focus({ preventScroll: true });
    return el;
  }

  function modal(cls, build) {
    return new Promise((resolve) => {
      const scrim = h(`div.tb-scrim.${cls}`);
      const box = h('div.tb-dialog');
      // "See the board": the dialog folds away to a pill, so you can look (and right-click cards to
      // read them) before choosing; the pill brings it back.
      let pill = null;
      const restore = () => { pill?.remove(); pill = null; scrim.hidden = false; box.querySelector('input, button.primary, button:not(.tb-dlg-min)')?.focus(); };
      const minimise = () => {
        scrim.hidden = true;
        const title = box.querySelector('.tb-dlg-title')?.textContent || 'your choice';
        pill = h('button.tb-restore', { type: 'button', title: 'Bring the choice back (Esc)', on: { click: restore } }, h('span.tb-restore-k', { text: 'Choosing' }), h('span.tb-restore-t', { text: title }), h('span.tb-restore-go', { text: 'Back to choice ▴' }));
        layer.append(pill);
      };
      const done = (v) => { pill?.remove(); scrim.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (pill) restore(); else done(null); } };
      document.addEventListener('keydown', key, true);
      scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) done(null); });
      box.append(h('button.tb-dlg-min', { type: 'button', title: 'Hide this to look at the board, then bring it back', on: { click: minimise } }, h('span', { text: 'See the board' }), h('span', { text: '▾' })));
      build(box, done);
      scrim.append(box);
      layer.append(scrim);
      box.querySelector('input, button.primary, button')?.focus();
    });
  }

  function choose(title, options, { sub } = {}) {
    return modal('tb-choose', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: title }));
      if (sub) box.append(h('p.tb-dlg-sub', { text: sub }));
      const row = h('div.tb-dlg-row');
      const long = options.some((o) => String(o.label).length > 28);
      if (long) row.classList.add('tb-dlg-col');
      for (const o of options) row.append(h(`button.tb-btn${o.primary ? '.primary' : ''}${o.danger ? '.danger' : ''}`, { type: 'button', disabled: !!o.disabled, title: o.sub || '', text: o.sub ? `${o.label} (${o.sub})` : o.label, on: { click: () => done(o.value) } }));
      box.append(row);
    });
  }

  function confirm(title, okLabel = 'OK', { danger, sub } = {}) {
    return choose(title, [{ label: 'Cancel', value: false }, { label: okLabel, value: true, primary: !danger, danger }], { sub }).then((v) => !!v);
  }

  // fields: [{ name, label, type?, value?, list? }]
  function form(title, fields, { extra } = {}) {
    return modal('tb-form', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: title }));
      const f = h('form.tb-dlg-form');
      for (const fd of fields) {
        const id = `tbf-${fd.name}-${Math.random().toString(36).slice(2, 7)}`;
        const input = h('input.tb-input', { id, name: fd.name, type: fd.type || 'text', value: fd.value ?? '', list: fd.list ? `${id}-l` : null, autocomplete: 'off' });
        f.append(h('label.tb-formfield', { for: id }, h('span', { text: fd.label }), input));
        if (fd.list) f.append(h('datalist', { id: `${id}-l` }, ...fd.list.map((v) => h('option', { value: v }))));
      }
      const row = h('div.tb-dlg-row');
      if (extra) row.append(h('button.tb-btn.ghost', { type: 'button', text: extra.label, on: { click: () => done(extra.value) } }));
      row.append(h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } }), h('button.tb-btn.primary', { type: 'submit', text: 'Apply' }));
      f.append(row);
      f.addEventListener('submit', (e) => { e.preventDefault(); done(Object.fromEntries(new FormData(f))); });
      box.append(f);
      setTimeout(() => f.querySelector('input')?.select(), 0);
    });
  }

  // pick from a list: one (click it) or several, between min and max (toggle, then Done). Resolves to
  // the chosen values, or null if cancelled. options: [{ value, label, sub? }]
  function pickList(title, options, { min = 1, max = 1, sub, okLabel = 'Done', cancel = true, selected = [] } = {}) {
    if (max === 1 && min === 1 && !selected.length) {
      return choose(title, [...options.map((o, i) => ({ label: o.label, value: o.value, primary: i === 0 })), ...(cancel ? [{ label: 'Cancel', value: null }] : [])], { sub }).then((v) => (v == null ? null : [v]));
    }
    return modal('tb-choose', (box, done) => {
      const chosen = new Set(options.filter((o) => selected.includes(o.value)).map((o) => o.value));
      box.append(h('h3.tb-dlg-title', { text: title }));
      box.append(h('p.tb-dlg-sub', { text: sub || (min === max ? `Choose ${max}.` : min ? `Choose ${min} to ${max}.` : `Choose up to ${max}.`) }));
      const row = h('div.tb-dlg-row.tb-dlg-wrap');
      const ok = h('button.tb-btn.primary', { type: 'button', text: okLabel, on: { click: () => done([...chosen]) } });
      const sync = () => { ok.disabled = chosen.size < min || chosen.size > max; for (const b of row.children) b.classList.toggle('on', chosen.has(b._v)); };
      for (const o of options) {
        const b = h('button.tb-btn.tb-toggle', { type: 'button', text: o.label, on: { click: () => { if (chosen.has(o.value)) chosen.delete(o.value); else if (chosen.size < max) chosen.add(o.value); sync(); } } });
        b._v = o.value;
        row.append(b);
      }
      box.append(row, h('div.tb-dlg-row', {}, ...(cancel ? [h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } })] : []), ok));
      sync();
    });
  }

  // click a permanent on the battlefield
  function pickTarget(prompt, filter, cb) {
    cancelPick();
    const bar = h('div.tb-pickbar', {}, h('span', { text: prompt }), h('button.tb-btn.ghost', { type: 'button', text: 'Cancel', on: { click: () => cancelPick() } }));
    layer.append(bar);
    ctx.root.classList.add('tb-picking');
    const onClick = (e) => {
      const node = e.target.closest('.tb-obj[data-uid]');
      if (!node) return;
      e.stopPropagation(); e.preventDefault();
      if (!filter(node.dataset.uid)) return;
      cancelPick();
      cb(node.dataset.uid);
    };
    ctx.root.addEventListener('click', onClick, true);
    picking = { bar, onClick };
  }
  // click several of the permanents that pass `filter`, then confirm: resolves to their uids (null if cancelled)
  function pickMany(prompt, filter, okLabel = 'Done') {
    cancelPick();
    return new Promise((resolve) => {
      const chosen = new Set();
      const ok = h('button.tb-btn.primary', { type: 'button', text: okLabel, on: { click: () => { const out = [...chosen]; finish(); resolve(out); } } });
      const bar = h('div.tb-pickbar', {}, h('span', { text: prompt }), ok, h('button.tb-btn.ghost', { type: 'button', text: 'Cancel', on: { click: () => cancelPick() } }));
      const mark = () => { for (const n of ctx.root.querySelectorAll('.tb-obj.tb-picked')) if (!chosen.has(n.dataset.uid)) n.classList.remove('tb-picked'); for (const u of chosen) ctx.nodes?.get(u)?.classList.add('tb-picked'); };
      const onClick = (e) => {
        const node = e.target.closest('.tb-obj[data-uid]');
        if (!node) return;
        e.stopPropagation(); e.preventDefault();
        const uid = node.dataset.uid;
        if (!filter(uid)) return;
        if (chosen.has(uid)) chosen.delete(uid); else chosen.add(uid);
        mark();
      };
      const finish = () => { chosen.clear(); mark(); bar.remove(); ctx.root.removeEventListener('click', onClick, true); ctx.root.classList.remove('tb-picking'); picking = null; };
      layer.append(bar);
      ctx.root.classList.add('tb-picking');
      ctx.root.addEventListener('click', onClick, true);
      picking = { bar, onClick, cancel: () => { finish(); resolve(null); } };
    });
  }
  function cancelPick() {
    if (picking?.cancel) { picking.cancel(); return true; }
    if (!picking) return false;
    picking.bar.remove();
    ctx.root.removeEventListener('click', picking.onClick, true);
    ctx.root.classList.remove('tb-picking');
    picking = null;
    return true;
  }

  function toast(text, { ms = 2600, kind = '' } = {}) {
    const t = h(`div.tb-toast${kind ? `.${kind}` : ''}`, { text });
    layer.append(t);
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 400);
  }

  // a centred announcement ("Sam goes first")
  function banner(title, sub, { ms = 2200, coin = false } = {}) {
    const b = h('div.tb-banner', {}, coin ? h('div.tb-coin', {}, h('div.tb-coin-face')) : null, h('div.tb-banner-title', { text: title }), sub ? h('div.tb-banner-sub', { text: sub }) : null);
    layer.append(b);
    setTimeout(() => b.classList.add('out'), ms);
    setTimeout(() => b.remove(), ms + 500);
  }

  return {
    layer, openMenu, closeMenu, choose, confirm, form, pickTarget, pickMany, pickList, cancelPick, toast, banner, modal,
    get menuOpen() { return !!menu; },
    escape() { if (cancelPick()) return true; if (menu) { closeMenu(); return true; } return false; },
    esc,
  };
}
