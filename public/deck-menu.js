// The menu that drops from a button, and what is in a deck's own (DESIGN.md "Deckbuilding"). Also the account menu (app.js).
//   deckActions(deck, me)       what this player may do with it: [{ id, label, icon, danger? }]
//   menuPlace(button, menu, w, h)  where the menu goes, whole and on screen
//   openMenu(button, items, { label, icon, onPick })   shows it: tap or click, arrow keys, Esc. An item may have
//                               dot: true (it wants doing); null between items is a line

// me: { player, host }. A deck that isn't yours can be cloned into your decks and exported; the host may delete anyone's.
// deck.byHand: how many of its cards the table can't play by itself; deck.requested: this player has asked for them.
export function deckActions(deck, { player = null, host = false } = {}) {
  const mine = !!player && !!deck.mine;
  return [
    mine && { id: 'rename', label: 'Rename', icon: 'edit' },
    mine && { id: 'customise', label: 'Customise', icon: 'wand' },
    player && { id: 'clone', label: 'Clone', icon: 'copy' },
    { id: 'export', label: 'Export', icon: 'download' },
    player && deck.byHand > 0 && (deck.requested ? { id: 'automate', label: 'Automation requested', icon: 'check' } : { id: 'automate', label: 'Request automation', icon: 'gear' }),
    player && (mine || host) && { id: 'delete', label: 'Delete', icon: 'trash', danger: true },
  ].filter(Boolean);
}

const EDGE = 8, GAP = 4;
// Under the button and right-aligned to it; above when there's no room below; never past an edge.
export function menuPlace(btn, menu, w, h) {
  const left = Math.max(EDGE, Math.min(btn.right - menu.width, w - EDGE - menu.width));
  const below = btn.bottom + GAP;
  const top = below + menu.height <= h - EDGE ? below : btn.top - GAP - menu.height;
  return { left, top: Math.max(EDGE, Math.min(top, h - EDGE - menu.height)) };
}

let close = null;
export const closeMenu = () => close?.();
export function openMenu(btn, items, { label, icon, onPick }) {
  close?.();
  const shade = document.createElement('div'); // under the menu: a tap beside it closes it, and doesn't open the deck there
  shade.className = 'menu-shade';
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', label);
  el.innerHTML = items.map((x) => (x ? `<button type="button" role="menuitem" tabindex="-1" data-act="${x.id}"${x.danger ? ' class="danger"' : ''}>${icon(x.icon)}${x.label}${x.dot ? '<i class="nudge"></i>' : ''}</button>` : '<hr>')).join('');
  shade.append(el);
  document.body.append(shade);
  const { left, top } = menuPlace(btn.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, innerWidth, innerHeight);
  el.style.left = `${left}px`; el.style.top = `${top}px`;
  btn.setAttribute('aria-expanded', 'true');
  const done = (refocus = true) => {
    if (close !== done) return;
    close = null;
    shade.remove();
    removeEventListener('resize', done);
    btn.setAttribute('aria-expanded', 'false');
    if (refocus && btn.isConnected) btn.focus({ preventScroll: true });
  };
  close = done;
  addEventListener('resize', done);
  const rows = [...el.querySelectorAll('button')];
  shade.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b && e.target !== shade) return;
    done();
    if (b) onPick(b.dataset.act);
  });
  shade.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target === shade) done(); });
  shade.addEventListener('wheel', () => done(), { passive: true });
  shade.addEventListener('touchmove', () => done(), { passive: true });
  shade.addEventListener('keydown', (e) => {
    e.stopPropagation(); // Esc would leave the library
    const i = rows.indexOf(document.activeElement);
    const to = { ArrowDown: (i + 1) % rows.length, ArrowUp: (i - 1 + rows.length) % rows.length, Home: 0, End: rows.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); rows[to].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); done(); }
  });
  rows[0]?.focus({ preventScroll: true });
}
