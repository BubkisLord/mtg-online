// Small UI primitives for the table: popover menus, dialogs, forms, choose, target picking, toasts.
import { h, esc, clamp, cardOf, keyLabel } from './util.js';
import { renderCard, symbolsHTML, symbolWords } from '../card-frame.js';
import { promptParts, rangeHint, confirmLabel, autoDone } from './pick-bar.js';
import { cardEl } from './cards.js';
import { touchWords } from '../touch.js';

const LIST_ICON = '<svg class="tb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>';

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
  function openMenu(items, anchor, { title, card, align, cls = '' } = {}) {
    closeMenu();
    const el = h(`div.tb-menu${cls ? `.${cls}` : ''}`, { role: 'menu' });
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

  // The card a dialog is about, shown beside it (a uid on the table or in a zone, or a card record).
  function dialogCard(card) {
    if (!card) return null;
    const st = ctx.state;
    if (typeof card === 'string') {
      const obj = st?.objects?.[card];
      if (!obj || (obj.faceDown && obj.controller !== ctx.me)) return null;
      const c = cardOf(st, obj);
      return c ? renderCard(c, { size: 'hover' }) : null;
    }
    return card.name ? renderCard(card, { size: 'hover' }) : null;
  }
  // The first thing to focus: an input, else the main button, else the first button that answers
  // (never "See the board", or Enter would fold the dialog away).
  const FOCUS = 'input:not([type=checkbox]), button.primary:not(:disabled), .tb-dlg-row button:not(:disabled), .tb-cardtile:not(:disabled)';
  // Keys 1-9 answer the nth button that carries a key hint.
  function numberKey(e, box) {
    if (e.ctrlKey || e.altKey || e.metaKey || !/^[1-9]$/.test(e.key) || e.target.closest?.('input:not([type=checkbox]), textarea, select')) return false;
    const b = box.querySelectorAll('[data-key]')[Number(e.key) - 1];
    if (!b || b.disabled) return false;
    e.preventDefault();
    b.click();
    b.classList.add('tb-keyhit');
    return true;
  }
  const keyHint = (el, i) => { if (i < 9) { el.dataset.key = String(i + 1); el.prepend(h('kbd.tb-key', { text: String(i + 1), 'aria-hidden': 'true' })); } return el; };

  function modal(cls, build, { card } = {}) {
    return new Promise((resolve) => {
      const scrim = h(`div.tb-scrim.${cls}`);
      const shell = h('div.tb-dialog');
      const pic = dialogCard(card);
      // with a card, it stands on the left and the choice sits beside it
      const box = pic ? h('div.tb-dlg-body') : shell;
      if (pic) { shell.classList.add('has-card'); shell.append(h('div.tb-dlg-card', {}, pic), box); }
      // "See the board": the dialog folds away to a pill, so you can look (and right-click cards to
      // read them) before choosing; the pill brings it back.
      let pill = null;
      const restore = () => { pill?.remove(); pill = null; scrim.hidden = false; box.querySelector(FOCUS)?.focus(); };
      const minimise = () => {
        scrim.hidden = true;
        const title = box.querySelector('.tb-dlg-title');
        pill = h('button.tb-restore', { type: 'button', title: 'Bring the choice back (Esc)', on: { click: restore } }, h('span.tb-restore-k', { text: 'Choosing' }), h('span.tb-restore-t', title ? { html: title.innerHTML } : { text: 'your choice' }), h('span.tb-restore-go', { text: 'Back to choice ▴' }));
        layer.append(pill);
      };
      const done = (v) => { pill?.remove(); scrim.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); if (pill) restore(); else done(null); return; }
        if (!pill && numberKey(e, box)) e.stopPropagation();
      };
      document.addEventListener('keydown', key, true);
      scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) done(null); });
      shell.prepend(h('button.tb-dlg-min', { type: 'button', title: 'Hide this to look at the board, then bring it back', on: { click: minimise } }, h('span', { text: 'See the board' }), h('span', { text: '▾' })));
      build(box, done);
      scrim.append(shell);
      layer.append(scrim);
      box.querySelector(FOCUS)?.focus();
    });
  }

  function choose(title, options, { sub, card } = {}) {
    return modal('tb-choose', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: title }));
      if (sub) box.append(h('p.tb-dlg-sub', { text: sub }));
      const row = h('div.tb-dlg-row');
      const long = options.some((o) => String(o.label).length > 28);
      if (long) row.classList.add('tb-dlg-col'); else if (options.length > 6) row.classList.add('tb-dlg-many');
      let k = 0;
      for (const o of options) {
        const b = h(`button.tb-btn${o.primary ? '.primary' : ''}${o.danger ? '.danger' : ''}${o.value == null ? '.tb-dlg-no' : ''}`, { type: 'button', disabled: !!o.disabled, title: symbolWords(o.sub), text: o.sub ? `${o.label} (${o.sub})` : o.label, on: { click: () => done(o.value) } });
        // a key for each real answer; Cancel keeps Esc
        row.append(o.value == null || o.value === false || o.disabled ? b : keyHint(b, k++));
      }
      box.append(row);
    }, { card });
  }

  function confirm(title, okLabel = 'OK', { danger, sub, card } = {}) {
    return choose(title, [{ label: 'Cancel', value: false }, { label: okLabel, value: true, primary: !danger, danger }], { sub, card }).then((v) => !!v);
  }

  // fields: [{ name, label, type?, value?, list? }]
  function form(title, fields, { extra, card } = {}) {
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
    }, { card });
  }

  // Mana of any colours (Sarkhan, Fireblood: "two mana in any combination of colors"): click a colour
  // to add one, click a picked one to take it back; Done once there are n. Resolves to the colours in
  // WUBRG order ('BR'), or null if cancelled.
  function pickMana(title, n, { sub } = {}) {
    const ORDER = 'WUBRG', NAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
    return modal('tb-choose.tb-manapick', (box, done) => {
      box.append(h('h3.tb-dlg-title', { text: title }));
      box.append(h('p.tb-dlg-sub', { text: sub || `Choose ${n} mana, any colours (the same one more than once is fine).` }));
      const picked = [];
      const tray = h('div.tb-mp-tray');
      const ok = h('button.tb-btn.primary', { type: 'button', text: 'Add mana', on: { click: () => done(picked.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).join('')) } });
      const pips = h('div.tb-mp-colors');
      const sync = () => {
        tray.innerHTML = '';
        for (let i = 0; i < n; i++) {
          const c = picked[i];
          const slot = h(`button.tb-mp-slot${c ? `.on.c-${c}` : ''}`, { type: 'button', disabled: !c, title: c ? `Take back ${NAME[c]}` : 'Empty', 'aria-label': c ? `Take back ${NAME[c]}` : 'Empty', on: { click: () => { picked.splice(i, 1); sync(); } } });
          slot.innerHTML = c ? symbolsHTML(`{${c}}`) : '';
          tray.append(slot);
        }
        ok.disabled = picked.length !== n;
        for (const b of pips.children) b.disabled = picked.length >= n;
      };
      for (const [k, c] of [...ORDER].entries()) {
        const b = h(`button.tb-mp-color.c-${c}`, { type: 'button', title: `Add ${NAME[c]} (${k + 1})`, 'aria-label': `Add ${NAME[c]}`, on: { click: () => { if (picked.length < n) { picked.push(c); sync(); } } } });
        b.innerHTML = `${symbolsHTML(`{${c}}`)}<span>${NAME[c]}</span>`;
        pips.append(b);
      }
      box.addEventListener('keydown', (e) => {
        const k = Number(e.key);
        if (k >= 1 && k <= 5 && picked.length < n) { picked.push(ORDER[k - 1]); sync(); e.preventDefault(); }
        if (e.key === 'Backspace' && picked.length) { picked.pop(); sync(); e.preventDefault(); }
      });
      const row = h('div.tb-dlg-row', {}, h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } }), ok);
      box.append(pips, tray, row);
      sync();
      setTimeout(() => pips.firstChild?.focus(), 0);
    });
  }

  // pick from a list: one (click it) or several, between min and max (toggle, then Done). Resolves to
  // the chosen values, or null if cancelled. options: [{ value, label, sub? }]
  function pickList(title, options, { min = 1, max = 1, sub, okLabel = 'Done', cancel = true, selected = [], card } = {}) {
    if (max === 1 && min === 1 && !selected.length) {
      return choose(title, [...options.map((o, i) => ({ label: o.label, value: o.value, primary: i === options.findIndex((x) => !x.disabled), disabled: o.disabled })), ...(cancel ? [{ label: 'Cancel', value: null }] : [])], { sub, card }).then((v) => (v == null ? null : [v]));
    }
    return modal('tb-choose', (box, done) => {
      const chosen = new Set(options.filter((o) => selected.includes(o.value)).map((o) => o.value));
      box.append(h('h3.tb-dlg-title', { text: title }));
      box.append(h('p.tb-dlg-sub', { text: sub || (min === max ? `Choose ${max}.` : min ? `Choose ${min} to ${max}.` : `Choose up to ${max}.`) }));
      const row = h('div.tb-dlg-row.tb-dlg-wrap');
      const ok = confirmButton(okLabel, { min, max }, () => done([...chosen]));
      const sync = () => { ok.set(chosen.size); for (const b of row.children) b.classList.toggle('on', chosen.has(b._v)); };
      let k = 0;
      for (const o of options) {
        const b = h('button.tb-btn.tb-toggle', { type: 'button', text: o.label, disabled: !!o.disabled, on: { click: () => { if (chosen.has(o.value)) chosen.delete(o.value); else if (chosen.size < max) { chosen.add(o.value); if (full(chosen.size, max)) { done([...chosen]); return; } } sync(); } } });
        b._v = o.value;
        row.append(o.disabled ? b : keyHint(b, k++));
      }
      box.append(row, h('div.tb-dlg-row', {}, ...(cancel ? [h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } })] : []), ok.btn));
      sync();
    }, { card });
  }

  // A card's "you may": { yes, always } (always: don't ask again this game), or null if put off. closeMay() takes it down
  // when the question is gone from the table (an undo, someone leaving).
  let mayDone = null;
  const closeMay = () => mayDone?.(null);
  function askMay(prompt, { card } = {}) {
    let mine;
    return modal('tb-choose.tb-may', (box, done) => {
      mine = mayDone = done;
      const tick = h('input', { type: 'checkbox' });
      const answer = (yes) => done({ yes, always: yes && tick.checked });
      const no = h('button.tb-btn', { type: 'button', text: 'No', on: { click: () => answer(false) } });
      const sync = () => { no.disabled = tick.checked; };
      tick.addEventListener('change', sync);
      box.append(h('h3.tb-dlg-title', { text: prompt }),
        h('label.tb-always', {}, tick, h('span', { text: 'Always yes to this, for the rest of the game' })),
        h('div.tb-dlg-row', {}, keyHint(h('button.tb-btn.primary', { type: 'button', text: 'Yes', on: { click: () => answer(true) } }), 0), keyHint(no, 1)));
    }, { card }).then((v) => { if (mayDone === mine) mayDone = null; return v; });
  }

  // put every option in order: click them first to last (again to take one back). Resolves to their values
  function pickOrder(title, options, { sub = 'Click them in the order they should happen.', okLabel = 'Done' } = {}) {
    return modal('tb-choose', (box, done) => {
      const order = [];
      const list = h('div.tb-orderlist');
      const ok = h('button.tb-btn.primary', { type: 'button', text: okLabel, on: { click: () => done([...order]) } });
      const sync = () => {
        // the last one left has only one place to go
        if (order.length === options.length - 1) order.push(options.find((o) => !order.includes(o.value)).value);
        ok.disabled = order.length !== options.length;
        for (const b of list.children) { const i = order.indexOf(b._v); b.classList.toggle('on', i >= 0); b.setAttribute('aria-pressed', String(i >= 0)); b.querySelector('.tb-ordern').textContent = i >= 0 ? i + 1 : '·'; }
      };
      options.forEach((o, k) => {
        const b = h('button.tb-btn.tb-toggle', { type: 'button', on: { click: () => { const i = order.indexOf(o.value); if (i >= 0) order.splice(i); else order.push(o.value); sync(); if (i < 0 && full(order.length, options.length)) done([...order]); } } }, h('b.tb-ordern'), h('span', { text: o.label }));
        b._v = o.value;
        if (k < 9) b.dataset.key = String(k + 1);
        list.append(b);
      });
      box.append(h('h3.tb-dlg-title', { text: title }), h('p.tb-dlg-sub', { text: sub }), list,
        h('div.tb-dlg-row', {}, h('button.tb-btn', { type: 'button', text: 'As they are', on: { click: () => done(options.map((o) => o.value)) } }), ok));
      sync();
    });
  }

  // ---------- the choosing bar ----------
  // What to do while choosing on the table: in the sidebar, where the card on top of the stack would be, the card doing the
  // choosing, what to click and any detail; its buttons stand where the turn buttons were, until the choice is made.
  function pickBar(prompt, buttons, { cls = '', hint = '', source = null, options = [] } = {}) {
    prompt = touchWords(prompt);
    const p = promptParts(prompt);
    const detail = [hint, p.hint].filter(Boolean).join('. ');
    const pic = source ? dialogCard(source) : null;
    if (pic) pic.style.setProperty('--w', 'var(--stackmid)');
    const pickcard = pic ? h('div.tb-pickcard', {}, pic) : null;
    const bar = h(`div.tb-pickbar${cls}`, { role: 'group', 'aria-label': prompt },
      h('div.tb-picktext', { role: 'status' }, pickcard,
        p.who && !pic ? h('span.tb-pickwho', { html: symbolsHTML(p.who) }) : null,
        h('span.tb-pickprompt', { html: symbolsHTML(p.text) }),
        detail ? h('span.tb-pickhint', { html: symbolsHTML(detail) }) : null,
        options.length ? h('div.tb-pickopts', {}, ...options) : null),
      h('div.tb-pickacts', {}, ...buttons.filter(Boolean)));
    bar._card = pic;
    return bar;
  }
  // The button that ends a choice. set(n) shows how the choice stands with n chosen; say(text) a line under it.
  function confirmButton(okLabel, { min = 0, max = Infinity } = {}, onClick) {
    const btn = h('button.tb-btn.primary.tb-pickok', { type: 'button', on: { click: onClick } });
    const line = h('span.tb-act-sub');
    const set = (n) => {
      const { text, badge, ready } = confirmLabel(n, { min, max, okLabel });
      btn.replaceChildren(h('span.tb-act-label', {}, h('span.tb-act-main', {}, h('span', { text }), badge ? h('b.tb-pickn', { text: badge }) : null), line), h('kbd', { text: keyOf('nextStep') }));
      btn.disabled = !ready;
      btn.classList.toggle('none', ready && !n && okLabel === 'Done');
    };
    return { btn, set, say: (t) => { line.textContent = t; } };
  }
  const keyOf = (id) => keyLabel(ctx.settings?.keybinds?.[id]);
  const full = (n, max) => autoDone(n, max, ctx.settings?.autoConfirm);
  const quiet = (text, onClick) => h('button.tb-tool.tb-pickquiet', { type: 'button', on: { click: onClick } }, h('span', { text }), h('kbd', { text: 'Esc' }));
  // The bar lives in the sidebar. `refresh` keeps the line from its card right as the table moves.
  function showBar(bar, { stack = false } = {}) {
    (ctx.el?.rail || layer).append(bar);
    ctx.root.classList.toggle('tb-pick-stack', stack); // what to click is on the stack itself: that stays in sight
    ctx.aimEl = bar._card || null;
    return () => {};
  }
  const unmark = () => { for (const n of ctx.root.querySelectorAll('.tb-pickable')) n.classList.remove('tb-pickable'); };
  const fieldNodes = (filter) => [...(ctx.nodes || [])].filter(([u, n]) => n.dataset.zone === 'battlefield' && filter(u)).map(([, n]) => n);

  // click a permanent on the battlefield
  function pickTarget(prompt, filter, cb) {
    cancelPick();
    const bar = pickBar(prompt, [quiet('Cancel', () => cancelPick())]);
    const refresh = showBar(bar);
    ctx.root.classList.add('tb-picking');
    for (const n of fieldNodes(filter)) n.classList.add('tb-pickable');
    const onClick = (e) => {
      const node = e.target.closest('.tb-obj[data-uid]');
      if (!node) return;
      e.stopPropagation(); e.preventDefault();
      if (!filter(node.dataset.uid)) return;
      cancelPick();
      cb(node.dataset.uid);
    };
    ctx.root.addEventListener('click', onClick, true);
    picking = { bar, onClick, refresh };
  }
  // click several of the permanents that pass `filter`, then confirm: resolves to their uids (null if cancelled)
  function pickMany(prompt, filter, okLabel = 'Done', max = Infinity) {
    cancelPick();
    return new Promise((resolve) => {
      const chosen = new Set();
      const take = () => { const out = [...chosen]; finish(); resolve(out); };
      const ok = confirmButton(okLabel, { max }, take);
      const bar = pickBar(prompt, [quiet('Cancel', () => cancelPick()), ok.btn]);
      const mark = () => { for (const n of ctx.root.querySelectorAll('.tb-obj.tb-picked')) if (!chosen.has(n.dataset.uid)) n.classList.remove('tb-picked'); for (const u of chosen) ctx.nodes?.get(u)?.classList.add('tb-picked'); ok.set(chosen.size); };
      const onClick = (e) => {
        const node = e.target.closest('.tb-obj[data-uid]');
        if (!node) return;
        e.stopPropagation(); e.preventDefault();
        const uid = node.dataset.uid;
        if (!filter(uid)) return;
        // a pile of the same card: each click takes the next one, and once all are taken the next click puts them back
        const pile = node._group ? [...(ctx.nodes || [])].filter(([u, n]) => n._group === node._group && n.dataset.zone === node.dataset.zone && filter(u)).map(([u]) => u) : [uid];
        const free = pile.find((u) => !chosen.has(u));
        if (!chosen.has(uid)) chosen.add(uid); else if (free) chosen.add(free); else for (const u of pile) chosen.delete(u);
        if (chosen.has(uid) && full(chosen.size, max)) { take(); return; }
        mark();
      };
      const finish = () => { chosen.clear(); mark(); unmark(); bar.remove(); ctx.root.removeEventListener('click', onClick, true); ctx.root.classList.remove('tb-picking'); picking = null; };
      mark();
      const refresh = showBar(bar);
      for (const n of fieldNodes(filter)) n.classList.add('tb-pickable');
      ctx.root.classList.add('tb-picking');
      ctx.root.addEventListener('click', onClick, true);
      picking = { bar, onClick, refresh, cancel: () => { finish(); resolve(null); } };
    });
  }
  // ---------- choosing on the table ----------
  // Cards and players are chosen where they are: a permanent, a card in your hand or a spell on the
  // stack, a player's plate. Each option on the table glows; clicking one picks it (one pick ends the
  // choice, several toggle, then Done). A few options that aren't on the table (a card in a graveyard,
  // a mode) sit on the bar as buttons; when most of the choice isn't on the table (a library search),
  // it opens as a sheet of cards instead. Resolves to the chosen values, or null if cancelled.
  // extras: [{ label, value }] buttons that end a single pick with that value (Clone's "enter as itself").
  function tableEl(v) {
    if (v == null) return null;
    const n = ctx.nodes?.get(v);
    const visible = (e) => e && e.isConnected && e.getClientRects().length > 0;
    if (n && ['battlefield', 'hand', 'stack'].includes(n.dataset.zone) && visible(n)) return n;
    if (ctx.state?.players?.some((p) => p.id === v)) {
      for (const e of ctx.root.querySelectorAll(`.tb-plate[data-pid="${CSS.escape(String(v))}"]`)) if (visible(e)) return e;
    }
    return null;
  }
  // source: the uid of the card doing the choosing (a spell being cast, an ability's permanent): while
  // its options are on the table, an arrow runs from it to the pointer and snaps to an option under it.
  function pickOnTable(prompt, options, { min = 1, max = 1, okLabel = 'Done', cancel = true, extras = [], sub, source = null, held = [], step = '' } = {}) {
    min = Math.min(min, options.length); max = Math.max(min, Math.min(max, options.length));
    // greyed options (a revealed hand's cards that don't fit) only make sense on a sheet
    if (options.some((o) => o.disabled)) return pickCards(prompt, options, { min, max, okLabel, cancel, extras, sub: sub || step });
    const on = options.filter((o) => tableEl(o.value));
    const off = options.filter((o) => !tableEl(o.value));
    if (!on.length || off.length > 6) return pickCards(prompt, options, { min, max, okLabel, cancel, extras, sub: sub || step });
    cancelPick(); closeMenu();
    return new Promise((resolve) => {
      const single = min === 1 && max === 1;
      const quick = single && ctx.settings?.autoConfirm !== false; // one click is the whole choice
      const values = new Set(options.map((o) => o.value));
      const chosen = new Set();
      const casting = source && ctx.nodes?.get(source)?.dataset.zone === 'hand';
      const ok = confirmButton(okLabel === 'Done' && casting ? 'Cast it' : okLabel, { min, max }, () => end([...chosen]));
      const offBtns = off.map((o) => { const b = h('button.tb-tool.tb-toggle', { type: 'button', text: o.label, on: { click: () => toggle(o.value) } }); b._v = o.value; return b; });
      const extraBtns = extras.map((x) => h('button.tb-tool', { type: 'button', text: x.label, on: { click: () => end([x.value]) } }));
      const list = h('button.tb-picklist', { type: 'button', html: `${LIST_ICON}<span>Choose from a list</span>`, on: { click: () => { const keep = [...chosen]; finish(); pickList(prompt, [...options, ...extras], { min, max, okLabel, sub, selected: keep }).then(resolve); } } });
      const bar = pickBar(prompt, [cancel && quiet('Cancel', () => end(null)), !quick && ok.btn], { cls: '.tb-choosebar', source, options: [...offBtns, ...extraBtns, list], hint: [step, single ? '' : rangeHint(prompt, { min, max, of: options.length })].filter(Boolean).join(' · ') });
      if (sub) bar.title = sub;
      function toggle(v) {
        if (!values.has(v)) return;
        if (quick) { end([v]); return; }
        if (chosen.has(v)) chosen.delete(v);
        else if (chosen.size < max) chosen.add(v);
        else if (max === 1) { chosen.clear(); chosen.add(v); }
        if (chosen.has(v) && full(chosen.size, max)) { end([...chosen]); return; }
        mark();
      }
      function mark() {
        for (const n of ctx.root.querySelectorAll('.tb-pickable, .tb-picked')) n.classList.remove('tb-pickable', 'tb-picked');
        if (!picking || picking.bar !== bar) return;
        for (const o of options) { const e = tableEl(o.value); if (e) { e.classList.add('tb-pickable'); e.classList.toggle('tb-picked', chosen.has(o.value)); } }
        for (const u of held) tableEl(u)?.classList.add('tb-picked');
        for (const b of offBtns) b.classList.toggle('on', chosen.has(b._v));
        ok.set(chosen.size);
        ok.say(chosen.size === 1 ? `On ${options.find((o) => chosen.has(o.value))?.label.replace(/ \(.*\)$/, '')}` : '');
      }
      const onClick = (e) => {
        if (bar.contains(e.target)) return;
        const t = e.target.closest('.tb-obj[data-uid], .tb-plate[data-pid]');
        if (!t) return;
        const v = t.dataset.uid ?? t.dataset.pid;
        if (t.classList.contains('tb-plate') && !values.has(v)) return; // life buttons still work when a player isn't an option
        e.stopPropagation(); e.preventDefault();
        toggle(v);
      };
      function finish() {
        if (picking?.bar !== bar) return;
        bar.remove();
        ctx.root.removeEventListener('click', onClick, true);
        ctx.root.classList.remove('tb-picking', 'tb-choosing');
        picking = null;
        ctx.aimSource = null; ctx.aimEl = null;
        ctx.drawAim?.();
        mark();
      }
      function end(v) { if (picking?.bar !== bar) return; finish(); resolve(v); }
      ok.set(0);
      const replace = showBar(bar, { stack: on.some((o) => ctx.nodes?.get(o.value)?.dataset.zone === 'stack') });
      ctx.root.classList.add('tb-picking', 'tb-choosing');
      ctx.root.addEventListener('click', onClick, true);
      picking = { bar, onClick, cancel: () => end(null), refresh: () => { mark(); replace(); } };
      ctx.aimSource = source && ctx.nodes?.get(source)?.isConnected ? source : null;
      ctx.drawAim?.();
      mark();
    });
  }
  // The same choice as a sheet of cards, for options that aren't on the table; without any cards to
  // show, a plain list.
  function cardFor(o) {
    const st = ctx.state;
    const obj = st?.objects?.[o.value];
    if (obj && cardOf(st, obj) && !(obj.faceDown && obj.controller !== ctx.me)) return cardEl(ctx, obj, 'hand');
    const c = o.card && st?.cards?.[o.card];
    return c ? renderCard(c, { size: 'hand' }) : null;
  }
  function pickCards(title, options, { min = 1, max = 1, okLabel = 'Done', cancel = true, extras = [], sub } = {}) {
    const all = [...options, ...extras];
    const els = all.map(cardFor);
    if (!els.some(Boolean)) return pickList(title, all, { min, max, okLabel, cancel, sub });
    const single = min === 1 && max === 1;
    return modal('tb-choose.tb-cardpick', (box, done) => {
      box.classList.add('wide');
      const chosen = new Set();
      box.append(h('h3.tb-dlg-title', { text: title }));
      box.append(h('p.tb-dlg-sub', { text: sub || (single ? 'Click a card.' : min === max ? `Click ${max}.` : min ? `Click ${min} to ${max}.` : `Click up to ${max}.`) }));
      const grid = h('div.tb-sheet-grid.tb-pickgrid');
      const ok = confirmButton(okLabel, { min, max }, () => done([...chosen]));
      const tiles = [];
      const sync = () => { ok.set(chosen.size); for (const t of tiles) t.classList.toggle('on', chosen.has(t._v)); };
      all.forEach((o, i) => {
        const isExtra = i >= options.length;
        const el = els[i];
        if (el) {
          if (el.classList.contains('tb-obj')) el.style.setProperty('--cw', `${150 * (ctx.u || 1) * (ctx.settings?.cardScale || 1)}px`);
          else el.style.setProperty('--w', `${150 * (ctx.u || 1) * (ctx.settings?.cardScale || 1)}px`);
        }
        const tile = h('button.tb-cardtile', { type: 'button', title: o.disabled ? `${o.label} (can't be chosen)` : o.label, disabled: !!o.disabled, on: { click: () => {
          if (o.disabled) return;
          if (single || isExtra) { done([o.value]); return; }
          if (chosen.has(o.value)) chosen.delete(o.value); else if (chosen.size < max) { chosen.add(o.value); if (full(chosen.size, max)) { done([...chosen]); return; } }
          sync();
        } } }, el || h('span.tb-cardtile-text', { text: o.label }), h('span.tb-cardtile-cap', { text: o.label }));
        tile._v = o.value;
        if (!o.disabled) keyHint(tile, tiles.filter((t) => !t.disabled).length);
        tiles.push(tile);
        grid.append(tile);
      });
      box.append(grid);
      const row = h('div.tb-dlg-row');
      if (cancel) row.append(h('button.tb-btn', { type: 'button', text: 'Cancel', on: { click: () => done(null) } }));
      if (!single) row.append(ok.btn);
      box.append(row);
      sync();
    });
  }
  // Which dungeon to enter: the cards themselves, big enough to read, under the same bar as a choice on the table.
  function pickDungeon(prompt, options) {
    cancelPick(); closeMenu();
    return new Promise((resolve) => {
      const bar = pickBar(prompt, [quiet('Cancel', () => end(null))]);
      const tiles = options.map((o) => {
        const el = renderCard(ctx.state.cards?.[o.card] || { id: `dungeon:${o.value}`, name: o.value, type: 'Dungeon', cost: '', colors: [], text: o.label, status: 'full' }, { size: 'preview', eager: true });
        el.style.setProperty('--w', 'var(--cw)');
        const t = h('button.tb-dungeontile', { type: 'button', 'aria-label': o.label, on: { click: () => end([o.value]) } }, el);
        return t;
      });
      bar.classList.add('float');
      const wrap = h('div.tb-dungeonpick', {}, bar, h('div.tb-dungeonrow', { style: `--n: ${tiles.length}` }, ...tiles));
      function end(v) { if (picking?.bar !== wrap) return; wrap.remove(); picking = null; resolve(v); }
      layer.append(wrap);
      picking = { bar: wrap, cancel: () => end(null) };
    });
  }
  function refreshPick() { picking?.refresh?.(); }

  function cancelPick() {
    if (picking?.cancel) { picking.cancel(); return true; }
    if (!picking) return false;
    picking.bar.remove();
    unmark();
    ctx.root.removeEventListener('click', picking.onClick, true);
    ctx.root.classList.remove('tb-picking');
    picking = null;
    return true;
  }

  // Short notices, one above the other and clear of the turn banner; the same one twice shows once.
  let notices = null;
  function toast(text, { ms = 2600, kind = '' } = {}) {
    text = touchWords(text);
    if (!notices?.isConnected) layer.append(notices = h('div.tb-toasts'));
    for (const old of [...notices.children]) if (old._text === text) old.remove();
    while (notices.children.length > 2) notices.firstChild.remove();
    const t = h(`div.tb-toast${kind ? `.${kind}` : ''}${String(text).length > 48 ? '.long' : ''}`, { text });
    t._text = text;
    notices.append(t);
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
    layer, openMenu, closeMenu, choose, confirm, pickMana, form, pickTarget, pickMany, pickList, pickOrder, askMay, closeMay, pickOnTable, pickCards, pickDungeon, refreshPick, cancelPick, toast, banner, modal,
    get menuOpen() { return !!menu; },
    // the big key while choosing: done, where enough is chosen
    confirmPick() { const b = picking?.bar.querySelector('.tb-pickok'); if (!picking) return false; if (b && !b.disabled) b.click(); return true; },
    escape() { if (cancelPick()) return true; if (menu) { closeMenu(); return true; } return false; },
    esc,
  };
}
