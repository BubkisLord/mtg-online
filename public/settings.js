// Player settings (per browser, never sent to the server) and the settings dialog.
//   getSettings()          -> the current settings object (read-only copy)
//   onSettingsChange(fn)   -> fn(settings) after every change; returns an unsubscribe function
//   openSettings()         -> shows the dialog (tavern gear, in-game gear)
// Stored in localStorage 'mtg.settings'. Applied to the page as CSS: --card-scale on :root,
// html.reduce-motion, html.colour-blind, html[data-animation]. Sound volumes go to window.Sound.
//
// This module is self-contained on purpose (the table may import it on its own), so it also hosts the
// small shared UI helpers the lobby screens use: esc, icons, monogram avatars, mana pips, dialogs.

// ---------------------------------------------------------------- shared UI helpers
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const P = {
  gear: '<path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  blank: '', // keeps a menu's words in line
  down: '<path d="M5 9l7 7 7-7"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5Z"/><path d="M12 6.5v14"/>',
  chart: '<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  alert: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.3"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>',
  error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.2v.3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .7 3.2 2.4 3.6 5.2"/>',
  library: '<rect x="3" y="5" width="12" height="15" rx="2"/><path d="M7 5V3.5A1.5 1.5 0 0 1 8.5 2h10A1.5 1.5 0 0 1 20 3.5v14a1.5 1.5 0 0 1-1.5 1.5H15"/>',
  hammer: '<path d="M14.5 5.5 18.5 9.5"/><path d="M12 3l9 9-2.5 2.5-9-9L12 3Z"/><path d="M11 9 3.5 16.5a2 2 0 0 0 2.8 2.8L13.8 11.8"/>',
  quill: '<path d="M20 4C11 5 6 11 5 20"/><path d="M20 4c0 7-5 12-11 12"/><path d="M5 20l3-3"/>',
  seal: '<circle cx="12" cy="9" r="6"/><path d="M8.5 13.8 7 21l5-2.5 5 2.5-1.5-7.2"/><path d="M9.5 9l1.8 1.8L14.5 7.5"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13"/>',
  save: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3Z"/><path d="M8 3v5h7V3M8 21v-6h8v6"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.8-3.9 3.8-6 7.5-6s6.7 2.1 7.5 6"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  motion: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  play: '<path d="M7 4.5v15L19.5 12 7 4.5Z"/>',
  door: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16.5 14.5 12 10 7.5M14.5 12H3.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  wifiOff: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2.4-1.7M2 8.8a15 15 0 0 1 4.4-2.9M22 8.8A15 15 0 0 0 10.7 5"/><path d="M12 20h.01"/>',
  table: '<ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v2c0 2.2 4 4 9 4s9-1.8 9-4V9M7 14.5V20M17 14.5V20"/>',
  wand: '<path d="M4 20 15 9M13.5 4.5v2M18.5 9.5h2M17 6l1.5-1.5M10 4.5l.5 1.5M18 13l1.5.5"/>',
  cards: '<rect x="7" y="3" width="12" height="16" rx="2" transform="rotate(8 13 11)"/><rect x="4" y="5" width="12" height="16" rx="2"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></g>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.3L4 9"/><path d="M4 4v5h5M4 13a8 8 0 0 0 14.3 4.3L20 15"/><path d="M20 20v-5h-5"/>',
  seat: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6"/>',
};
export const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

// The table's sigil: a ring with five mana pips around a four-pointed star. Used as logo and favicon.
export const SIGIL = `<svg class="sigil" viewBox="0 0 64 64" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="32" cy="32" r="29" stroke-width="1.6"/><circle cx="32" cy="32" r="21" stroke-width=".8" opacity=".55"/>${[0, 72, 144, 216, 288].map((a) => { const r = (a - 90) * Math.PI / 180; return `<circle cx="${(32 + 21 * Math.cos(r)).toFixed(2)}" cy="${(32 + 21 * Math.sin(r)).toFixed(2)}" r="4.2" fill="currentColor" stroke="none"/>`; }).join('')}<path d="M32 22l2.6 7.4L42 32l-7.4 2.6L32 42l-2.6-7.4L22 32l7.4-2.6Z" fill="currentColor" stroke="none" opacity=".9"/></svg>`;

const hueOf = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) % 360; return [28, 205, 350, 140, 265, 45, 180, 10][h % 8]; };
export const initials = (name) => { const w = String(name || '?').trim().split(/\s+/); return (w.length > 1 && /\d/.test(w[1]) ? w[0][0] + w[1] : w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 1)).toUpperCase(); };
export const avatar = (name, { cls = '', dot = null, key = name } = {}) => `<span class="avatar ${cls}" style="--h:${hueOf(key)}" aria-hidden="true">${esc(initials(name))}${dot ? `<i class="dot ${dot}"></i>` : ''}</span>`;
const WUBRG = ['W', 'U', 'B', 'R', 'G'];
export const sym = (s, title = s) => `<img class="ms" src="/symbols/${encodeURIComponent(s)}.svg" alt="${esc(title)}" title="${esc(title)}" draggable="false">`;
export const pips = (colours = []) => `<span class="pips">${(colours.length ? WUBRG.filter((c) => colours.includes(c)) : ['C']).map((c) => sym(c, COLOUR_NAME[c])).join('')}</span>`;
// A symbol that can't be had (Scryfall out of reach, or its files not here yet) is drawn as a plain disc with its letter.
const DISC = { W: '#f3ecd0', U: '#aed8ee', B: '#c5bdb8', R: '#f3a98d', G: '#a3cfae' };
addEventListener('error', (e) => {
  const s = e.target?.matches?.('img.ms') && /\/symbols\/([^/]+)\.svg$/.exec(e.target.src)?.[1];
  if (!s) return;
  const t = decodeURIComponent(s).replace(/[^A-Za-z0-9½∞]/g, '').slice(0, 2);
  e.target.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="${DISC[t] || '#ccc4bd'}"/><text x="10" y="14.6" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="${t.length > 1 ? 10 : 13}" fill="#1c1610">${t}</text></svg>`)}`;
}, true);
export const COLOUR_NAME = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', C: 'Colourless' };

// A <dialog> built from parts. Resolves with the value passed to close(), or null on Esc / backdrop.
export function dialog({ title, label = title, body = '', foot = '', cls = '', onOpen } = {}) {
  const d = document.createElement('dialog');
  if (label) d.setAttribute('aria-label', label);
  d.className = `dlg ${cls}`;
  d.innerHTML = `${title ? `<div class="dlg-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>` : ''}<div class="dlg-body">${body}</div>${foot ? `<div class="dlg-foot">${foot}</div>` : ''}`;
  document.body.append(d);
  let result = null;
  const done = new Promise((resolve) => d.addEventListener('close', () => { resolve(result); d.remove(); }));
  const close = (v = null) => { result = v; if (d.open) d.close(); };
  d.addEventListener('click', (e) => { if (e.target === d) close(null); if (e.target.closest('[data-close]')) close(null); });
  d.showModal();
  onOpen?.(d, close);
  return { el: d, close, done };
}

// ---------------------------------------------------------------- settings store
const KEY = 'mtg.settings';
export const KEY_ACTIONS = [
  { id: 'nextStep', label: 'Next step or confirm', hint: 'Hold it to pass until your turn', def: 'Space' },
  { id: 'counter', label: 'Counter it', def: 'C' },
  { id: 'endTurn', label: 'End turn', def: 'E' },
  { id: 'hold', label: 'Hold the clock', def: 'R', hint: 'More time to read a card before you answer' },
  { id: 'fullControl', label: 'Full control', def: 'F', hint: 'Stop at every step' },
  { id: 'undo', label: 'Take back', def: 'Z' },
  { id: 'draw', label: 'Draw a card', def: 'D' },
  { id: 'mill', label: 'Mill a card', def: 'M' },
  { id: 'scry', label: 'Scry 1', def: 'Y' },
  { id: 'shuffle', label: 'Shuffle', def: 'H' },
  { id: 'untapAll', label: 'Untap all', def: 'U' },
  { id: 'tapHovered', label: 'Tap a card', def: 'T', hint: 'The one under the mouse, tapped or untapped' },
  { id: 'close', label: 'Close or cancel', def: 'Escape' },
];
export const DEFAULTS = Object.freeze({
  animation: 'normal',            // 'off' | 'fast' | 'normal'
  cardScale: 100,                 // 80-130 (%)
  textScale: 100,                 // 90-150 (%): text, buttons and panels on the table
  colourBlind: false,
  reduceMotion: null,             // null: follow the system; true / false: forced
  sound: { master: 80, effects: 80, alerts: 90, chime: true, muted: false },
  autoPay: true,
  autoConfirm: true,              // a choice goes through once as many are picked as can be, without pressing Done
  autoOrder: true,
  askMay: false,                  // true: asked about every "you may", also those with nothing to choose
  followActive: false,            // free-for-all: maximise whoever's turn it is (yours: back to your own choice)
  keybinds: Object.fromEntries(KEY_ACTIONS.map((a) => [a.id, a.def])),
});
const clone = (o) => JSON.parse(JSON.stringify(o));
function load() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* reset */ }
  const out = { ...clone(DEFAULTS), ...s, sound: { ...DEFAULTS.sound, ...(s.sound || {}) }, keybinds: { ...DEFAULTS.keybinds, ...(s.keybinds || {}) } };
  out.cardScale = Math.min(130, Math.max(80, Number(out.cardScale) || 100));
  out.textScale = Math.min(150, Math.max(90, Number(out.textScale) || 100));
  if (!['off', 'fast', 'normal'].includes(out.animation)) out.animation = 'normal';
  return out;
}
let settings = load();
const listeners = new Set();
const systemReduced = matchMedia('(prefers-reduced-motion: reduce)');

export const getSettings = () => clone(settings);
export function onSettingsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const reducedMotion = () => settings.animation === 'off' || (settings.reduceMotion ?? systemReduced.matches);

export function setSetting(path, value) {
  const keys = path.split('.');
  let o = settings;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys.at(-1)] = value;
  localStorage.setItem(KEY, JSON.stringify(settings));
  apply();
  notify();
}
function resetAll() {
  settings = clone(DEFAULTS);
  localStorage.setItem(KEY, JSON.stringify(settings));
  apply();
  notify();
}
// Listeners in this page, then a window 'mtg:settings' event (detail: the settings) so the table,
// which coordinates only through events, applies changes live.
function notify() {
  const copy = getSettings();
  for (const fn of listeners) { try { fn(copy); } catch (e) { console.error(e); } }
  window.dispatchEvent(new CustomEvent('mtg:settings', { detail: getSettings() }));
}

export function apply() {
  const root = document.documentElement;
  root.style.setProperty('--card-scale', String(settings.cardScale / 100));
  root.classList.toggle('reduce-motion', reducedMotion());
  root.classList.toggle('motion-ok', settings.reduceMotion === false && settings.animation !== 'off');
  root.classList.toggle('colour-blind', !!settings.colourBlind);
  root.dataset.animation = settings.animation;
  const s = settings.sound;
  window.Sound?.setVolumes?.({ master: s.muted ? 0 : s.master / 100, effects: s.effects / 100, alerts: s.alerts / 100, chime: s.chime });
}
systemReduced.addEventListener?.('change', apply);
apply();

// 'Space', 'E', 'Shift+D', 'Escape' from a keydown
export function keyName(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(k)) return null;
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && k.length > 1 ? 'Shift+' : ''}${k}`;
}
const keyLabel = (k) => ({ Escape: 'Esc', ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[k] || k);

// ---------------------------------------------------------------- the dialog
const TABS = [
  { id: 'gameplay', label: 'Gameplay', icon: 'play' },
  { id: 'display', label: 'Display', icon: 'eye' },
  { id: 'motion', label: 'Motion', icon: 'motion' },
  { id: 'sound', label: 'Sound', icon: 'sound' },
  { id: 'keys', label: 'Keybinds', icon: 'keyboard' },
  { id: 'playmat', label: 'Playmat', icon: 'table' },
  { id: 'account', label: 'Account', icon: 'user' },
  { id: 'moderation', label: 'Moderation', icon: 'seal', host: true },
];
const sw = (path, on) => `<label class="switch"><input type="checkbox" data-set="${path}" ${on ? 'checked' : ''}><span class="track"></span></label>`;
const row = (t, d, ctl = '') => `<div class="set-row"><div class="two"><b>${t}</b>${d ? `<span>${d}</span>` : ''}</div>${ctl ? `<div class="ctl">${ctl}</div>` : ''}</div>`;
const testBtn = (k, label) => `<button type="button" class="icon-btn" data-test-sound="${k}" title="Hear it" aria-label="Hear ${label}">${icon('play')}</button>`;
const range = (path, v, min, max, step, unit = '', label = path) => `<input class="range" type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${path}" data-unit="${unit}" aria-label="${esc(label)}"><span class="val num">${v}${unit}</span>`;
const seg = (path, value, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(v) === String(value)}" class="${String(v) === String(value) ? 'on' : ''}" data-seg="${path}" data-val="${v}">${l}</button>`).join('')}</div>`;

function pane(tab) {
  const s = settings;
  switch (tab) {
    case 'gameplay': return `<div class="set-group">
      ${row('Auto-pay mana', 'Taps the right lands when you cast something.', sw('autoPay', s.autoPay))}
      ${row('Auto-confirm choices', 'A choice goes through once you’ve picked enough. Turn off to press Done each time.', sw('autoConfirm', s.autoConfirm))}
      ${row('Auto-order triggers', 'Sorts abilities that happen together. Turn off to choose the order.', sw('autoOrder', s.autoOrder))}
      ${row('Ask about “you may”', 'Cards that say “you may” ask first. Otherwise it just happens.', sw('askMay', s.askMay))}
      ${row('Where the game stops for you', 'Click a step on the phase list at the table: on your turn it waits for you there, on other turns you get to answer there. Full control stops everywhere.', `<span class="set-key">Full control <kbd>${esc(keyLabel(s.keybinds.fullControl))}</kbd></span>`)}</div>`;
    case 'display': return `<div class="set-group">
      ${row('Card size', 'On the table and in the deck builder.', range('cardScale', s.cardScale, 80, 130, 5, '%', 'Card size'))}
      <figure class="scale-sample"><div id="scaleSample"></div><figcaption>In your hand, and on the battlefield</figcaption></figure>
      ${row('Text size', 'Names, life, buttons and the log at the table. Raise it if they read small on your screen.', range('textScale', s.textScale, 90, 150, 10, '%', 'Text size'))}
      ${row('Follow the active player', 'With three or more players, whoever’s turn it is gets the big board. Yours puts back what you picked.', sw('followActive', s.followActive))}
      ${row('Colour-blind mode', 'Frames get a letter (W, U, B, R, G), and tapped cards a pattern as well as the turn.', sw('colourBlind', s.colourBlind))}</div>`;
    case 'motion': return `<div class="set-group">
      ${row('Animation speed', 'How quickly cards move, flip and slide.', seg('animation', s.animation, [['off', 'Off'], ['fast', 'Fast'], ['normal', 'Normal']]))}
      ${row('Reduce motion', `No tilts, slides or screen shake. Your system ${systemReduced.matches ? 'asks for less motion' : 'allows motion'}.`, seg('reduceMotion', s.reduceMotion === null ? 'system' : s.reduceMotion ? 'on' : 'off', [['system', 'System'], ['on', 'On'], ['off', 'Off']]))}</div>`;
    case 'sound': return `<div class="set-group">
      ${row('Sound', 'All game sound on or off.', sw('sound.muted', !s.sound.muted).replace('data-set="sound.muted"', 'data-set="sound.muted" data-invert'))}
      ${row('Volume', 'Everything together.', range('sound.master', s.sound.master, 0, 100, 5, '%', 'Volume'))}
      ${row('Effects', 'Cards, combat, life changes.', `${testBtn('cast', 'an effect')}${range('sound.effects', s.sound.effects, 0, 100, 5, '%', 'Effects volume')}`)}
      ${row('Alerts', 'Your turn, and anything that needs you.', `${testBtn('turn', 'an alert')}${range('sound.alerts', s.sound.alerts, 0, 100, 5, '%', 'Alerts volume')}`)}
      ${row('Response chime', 'A short chime when you have something to answer with.', `${testBtn('respond', 'the chime')}${sw('sound.chime', s.sound.chime)}`)}</div>`;
    case 'keys': return `<p class="set-lead">Click a key, then press the one you want.</p><div class="keys">
      ${KEY_ACTIONS.map((a) => `<div class="key-row"><span${a.hint ? ` title="${esc(a.hint)}"` : ''}>${esc(a.label)}</span>${s.keybinds[a.id] !== a.def ? `<button class="icon-btn" data-unbind="${a.id}" title="Back to ${esc(keyLabel(a.def))}" aria-label="Put ${esc(a.label)} back to ${esc(keyLabel(a.def))}">${icon('refresh')}</button>` : ''}<button class="key-btn" data-bind="${a.id}" title="Click, then press a key">${esc(keyLabel(s.keybinds[a.id]))}</button></div>`).join('')}
      <div class="key-row"><span>Search the rules</span><kbd class="key-btn fixed">${/Mac|iP/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></div></div>`;
    case 'playmat': return '<div class="set-group" data-playmats><p class="muted">One moment…</p></div>';
    case 'account': return '<div class="set-group" data-account><p class="muted">One moment…</p></div>';
    case 'moderation': return '<div class="set-group" data-moderation></div>';
    default: return '';
  }
}

// ---------------------------------------------------------------- Account: friends, invites, passwords, deleting it (server/social-api.js)
const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new Error('Can’t reach the server'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
};
async function accountPane(box) {
  const me = await fetch('/api/me').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!box.isConnected) return;
  if (!me?.player) { box.innerHTML = `<p class="muted">${me ? 'You are watching as a spectator, without an account.' : 'Can’t reach the server.'}</p>`; return; }
  const [social, inv] = await Promise.all(['/api/friends', '/api/invites'].map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  if (!box.isConnected) return;
  const field = (id, label, auto, min = '') => `<label class="field"><span>${label}</span><input class="input" id="${id}" type="password" autocomplete="${auto}" required maxlength="200" ${min}></label>`;
  // a row whose button opens a small form under it
  const opens = (id, title, text, label, cls, inner, shown = false) => `${row(title, text, `<button type="button" class="btn ${cls}" data-opens="${id}" aria-expanded="${shown}"${shown ? ' hidden' : ''}>${label}</button>`)}<form class="acct-form" id="${id}"${shown ? '' : ' hidden'}>${inner}</form>`;
  const go = (label, cls = '') => `<div class="acct-go"><button class="btn ${cls}" type="submit">${label}</button><span class="acct-msg" role="status"></span></div>`;
  box.innerHTML = `
    ${me.tempPassword ? '<p class="acct-note">The host gave you a temporary password. Choose your own now.</p>' : ''}
    ${row('Friends see my private tables', 'They can join or watch without an invite.', `<label class="switch"><input type="checkbox" id="showPrivate" ${social?.showPrivate ? 'checked' : ''} aria-label="Friends see my private tables"><span class="track"></span></label>`)}
    ${opens('pwForm', 'Password', 'Changing it logs you out everywhere else.', 'Change', '', `<input type="text" autocomplete="username" value="${esc(me.player.id)}" hidden>
      ${field('pwNow', me.tempPassword ? 'Temporary password' : 'Current password', 'current-password')}
      ${field('pwNew', 'New password', 'new-password', 'minlength="6"')}
      ${field('pwAgain', 'New password again', 'new-password')}${go('Change password')}`, me.tempPassword)}
    ${opens('recoveryForm', 'Recovery code', `Sets a new password if you forget yours. ${me.hasRecovery ? 'You have one; making another replaces it.' : 'You don’t have one yet.'}`, me.hasRecovery ? 'Make another' : 'Make one', me.hasRecovery ? '' : 'primary', `${field('pwRec', 'Your password', 'current-password')}${go('Make a code')}`)}
    ${inv?.signup === 'invite' ? `${row('Invite codes', `Someone new needs one to make an account.${inv.left === null ? '' : ` You can make ${inv.left} more.`}`, inv.left === 0 ? '' : '<button type="button" class="btn" id="newInvite">Make a code</button>')}
      ${inv.codes.length ? `<div class="acct-codes">${inv.codes.map((c) => `<div><code class="acct-temp">${esc(c.code)}</code><span>${c.used ? `Used${c.usedBy ? ` by ${esc(c.usedBy)}` : ''}` : 'Not used yet'}</span>${c.used ? '' : `<button type="button" class="link-btn" data-copy-code="${esc(c.code)}">Copy link</button>`}</div>`).join('')}</div>` : ''}` : ''}
    ${row('Blocked players', social?.blocked.length ? 'They can’t join your tables or ask to be friends.' : 'Nobody.', social?.blocked.map((p) => `<button type="button" class="btn" data-unblock="${esc(p.id)}">Unblock ${esc(p.name)}</button>`).join(' '))}
    ${me.host ? '' : opens('deleteForm', 'Delete my account', 'Your decks, sets and stats go too. This can’t be undone. Your name stays on games others finished with you, and nobody can use it again.', 'Delete', 'danger', `${field('pwDel', 'Your password', 'current-password')}${go('Delete my account', 'danger')}`)}`;
  for (const b of box.querySelectorAll('[data-opens]')) b.onclick = () => { const f = box.querySelector(`#${b.dataset.opens}`); f.hidden = false; b.hidden = true; f.querySelector('input:not([hidden])').focus(); };
  const social1 = (body) => post('/api/friends', body);
  box.querySelector('#showPrivate').onchange = async (e) => { try { await social1({ showPrivate: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; window.toast?.(err.message, 'error'); } };
  for (const b of box.querySelectorAll('[data-unblock]')) b.onclick = async () => { try { await social1({ unblock: b.dataset.unblock }); b.remove(); } catch (err) { b.textContent = err.message; } };
  for (const b of box.querySelectorAll('[data-copy-code]')) b.onclick = async () => { const url = `${location.origin}/login.html?invite=${b.dataset.copyCode}`; try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; } catch { b.textContent = url; } };
  const more = box.querySelector('#newInvite');
  if (more) more.onclick = async () => { more.disabled = true; try { await post('/api/invites', {}); accountPane(box); } catch (err) { more.disabled = false; window.toast?.(err.message, 'error'); } };
  const rec = box.querySelector('#recoveryForm'), del = box.querySelector('#deleteForm');
  rec.onsubmit = async (e) => {
    e.preventDefault();
    const say = rec.querySelector('.acct-msg');
    try { const r = await post('/api/me/recovery', { password: rec.querySelector('input').value }); rec.innerHTML = `<p class="acct-note">Your recovery code: <code class="acct-temp">${esc(r.code)}</code><br>Write it down or keep it in a password manager. It isn’t shown again.</p>`; } catch (err) { say.textContent = err.message; }
  };
  if (del) del.onsubmit = async (e) => {
    e.preventDefault();
    const say = del.querySelector('.acct-msg'), b = del.querySelector('[type=submit]');
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Sure? This can’t be undone'; return; }
    try { await post('/api/me/delete', { password: del.querySelector('input').value }); await fetch('/api/logout', { method: 'POST' }).catch(() => {}); window.Session?.set(null); location.replace('/login.html'); } catch (err) { say.textContent = err.message; delete b.dataset.sure; b.textContent = 'Delete my account'; }
  };
  const form = box.querySelector('#pwForm'), msg = form.querySelector('.acct-msg');
  const say = (text, ok) => { msg.textContent = text; msg.classList.toggle('ok', !!ok); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const [now, next, again] = ['pwNow', 'pwNew', 'pwAgain'].map((id) => form.querySelector(`#${id}`).value);
    if (next !== again) { say('The new passwords don’t match'); return; }
    const go = form.querySelector('button');
    go.disabled = true; say('');
    const change = post('/api/me/password', { current: now, next }).then((r) => window.Session?.set(r.token));
    if (window.Session) window.Session.changing = change.catch(() => {}); // the socket waits for the new login before it reconnects
    try { await change; form.reset(); box.querySelector('.acct-note')?.remove(); say('Password changed', true); } catch (err) { say(err.message); } finally { go.disabled = false; }
  };
}

let open = null;
let host = false; // the account logged in here runs this server: it gets the Moderation tab
export const setHost = (on) => { host = !!on; };
export function openSettings({ tab = 'gameplay' } = {}) {
  if (open?.el.open) return open; // one being closed is on its way out: a new one opens
  const dlg = dialog({
label: 'Settings', cls: 'settings-dlg',
    body: `<nav class="set-nav"><h1>Settings</h1><div role="tablist" aria-label="Settings sections" aria-orientation="vertical">${TABS.filter((t) => !t.host || host).map((t) => `<button type="button" role="tab" id="setTab-${t.id}" aria-controls="setPane" data-tab="${t.id}">${icon(t.icon)}<span>${t.label}</span></button>`).join('')}</div></nav>
      <div class="set-main"><div class="set-head"><h2></h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
        <div class="settings-pane" id="setPane" role="tabpanel"></div>
        <div class="set-foot"><span>Saved as you go, in this browser only.</span><button class="btn ghost" data-reset>Reset to defaults</button></div></div>`,
  });
  const el = dlg.el;
  let current = tab, capturing = null;
  const paneEl = el.querySelector('#setPane');
  function show(t) {
    current = t;
    for (const b of el.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    paneEl.setAttribute('aria-labelledby', `setTab-${t}`);
    el.querySelector('.set-head h2').textContent = TABS.find((x) => x.id === t).label;
    paneEl.innerHTML = pane(t);
    for (const r of paneEl.querySelectorAll('input[type=range]')) fill(r);
    if (t === 'display') sample();
    el.querySelector('.set-foot').classList.toggle('hidden', t === 'account' || t === 'playmat' || t === 'moderation'); // it is the settings that go back, never the account
    if (t === 'account') accountPane(paneEl.querySelector('[data-account]'));
    if (t === 'moderation') { const box = paneEl.querySelector('[data-moderation]'); import('./moderation.js').then((m) => m.moderationPane(box), () => { box.innerHTML = '<p class="muted">Can’t reach the server.</p>'; }); }
    if (t === 'playmat') { const box = paneEl.querySelector('[data-playmats]'); import('./playmat-picker.js').then((m) => m.playmatPane(box), () => { box.innerHTML = '<p class="muted">Can’t reach the server.</p>'; }); }
    markClashes();
  }
  const fill = (r) => r.style.setProperty('--fill', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
  async function sample() {
    const box = paneEl.querySelector('#scaleSample');
    if (!box) return;
    try {
      const { renderCard } = await import('./card-frame.js');
      const r = await fetch('/api/cards/named?name=' + encodeURIComponent('Llanowar Elves'));
      if (!r.ok) throw new Error();
      const card = await r.json();
      const c = renderCard(card, { size: 'hand' });
      c.style.setProperty('--w', `calc(120px * var(--card-scale))`);
      const c2 = renderCard(card, { size: 'battlefield' });
      c2.style.setProperty('--w', `calc(84px * var(--card-scale))`);
      box.replaceChildren(c, c2);
    } catch { box.innerHTML = '<span class="muted small">Card data unavailable for the preview.</span>'; }
  }
  function markClashes() {
    const seen = {};
    for (const b of paneEl.querySelectorAll('[data-bind]')) { const k = settings.keybinds[b.dataset.bind]; (seen[k] ||= []).push(b); }
    for (const list of Object.values(seen)) for (const b of list) { b.classList.toggle('clash', list.length > 1); b.title = list.length > 1 ? 'Two actions share this key' : 'Click, then press a key'; }
  }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) return show(t.dataset.tab);
    const sg = e.target.closest('[data-seg]');
    if (sg) {
      const path = sg.dataset.seg, v = sg.dataset.val;
      setSetting(path, path === 'reduceMotion' ? (v === 'system' ? null : v === 'on') : v);
      return show(current);
    }
    const b = e.target.closest('[data-bind]');
    if (b) { capturing?.classList.remove('capturing'); capturing = b; b.classList.add('capturing'); b.textContent = 'Press a key'; return; }
    const u = e.target.closest('[data-unbind]');
    if (u) { const a = KEY_ACTIONS.find((x) => x.id === u.dataset.unbind); setSetting(`keybinds.${a.id}`, a.def); return show(current); }
    const ts = e.target.closest('[data-test-sound]');
    if (ts) { const k = ts.dataset.testSound; if (k === 'cast') window.Sound?.play(k); else window.Sound?.alert(k); return; }
    if (e.target.closest('[data-reset]')) { resetAll(); show(current); }
  });
  // arrow keys move between the section tabs
  el.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
    const tabs = TABS.filter((x) => !x.host || host), i = tabs.findIndex((x) => x.id === current);
    const j = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (j === null) return;
    e.preventDefault();
    const t = tabs[(j + tabs.length) % tabs.length].id;
    show(t);
    el.querySelector(`[data-tab="${t}"]`).focus();
  });
  el.addEventListener('input', (e) => {
    const r = e.target.closest('input[type=range][data-set]');
    if (!r) return;
    fill(r);
    r.nextElementSibling.textContent = `${r.value}${r.dataset.unit || ''}`;
    setSetting(r.dataset.set, Number(r.value));
  });
  el.addEventListener('change', (e) => {
    const c = e.target.closest('input[type=checkbox][data-set]');
    if (c) setSetting(c.dataset.set, 'invert' in c.dataset ? !c.checked : c.checked);
  });
  // key capture (before the dialog's own Esc handling)
  el.addEventListener('keydown', (e) => {
    if (!capturing) return;
    e.preventDefault(); e.stopPropagation();
    const id = capturing.dataset.bind;
    capturing.classList.remove('capturing');
    capturing = null;
    if (e.key !== 'Escape' || id === 'close') { const k = keyName(e); if (k) setSetting(`keybinds.${id}`, k); }
    show(current);
  }, true);
  el.addEventListener('cancel', (e) => { if (capturing) e.preventDefault(); });
  show(tab);
  open = dlg;
  dlg.done.then(() => { if (open === dlg) open = null; });
  return dlg;
}

window.MTGSettings = { getSettings, onSettingsChange, openSettings };
