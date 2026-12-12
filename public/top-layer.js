// Keep floating previews above modal dialogs.
//
// dialog.showModal() puts the dialog (and its blurred ::backdrop) in the browser's top layer, which
// paints above every z-index in the page, and makes everything outside the dialog inert. A hover
// card or a preview chain appended to <body> then sits underneath the dialog's blur and can't be
// clicked. raise(el) fixes both: while a modal dialog is open, `el` moves inside that dialog (so it
// isn't inert) and is shown as a manual popover (so it joins the top layer above the dialog).
// With no modal dialog open, `el` goes back to <body> as an ordinary fixed element.

function isModal(d) {
  try { return d.matches(':modal'); } catch { return d.open; } // :modal is newer than <dialog>
}

// The modal dialog on top: dialogs are appended to <body> as they open, so the last one wins.
export function topModal(doc = document) {
  const open = [...doc.querySelectorAll('dialog[open]')].filter(isModal);
  return open.at(-1) || null;
}

const isOpen = (el) => { try { return el.matches(':popover-open'); } catch { return false; } };

// Move `el` to where it will be seen and can be used. Call it every time `el` is shown.
export function raise(el) {
  if (!el) return el;
  const dlg = topModal(el.ownerDocument);
  const host = dlg || el.ownerDocument.body;
  if (!dlg || typeof el.showPopover !== 'function') { // older browsers: no popovers, plain fixed element
    if (isOpen(el)) el.hidePopover();
    el.removeAttribute('popover');
    el.classList.remove('top-layer');
    if (el.parentNode !== host) host.append(el);
    return el;
  }
  const moved = el.parentNode !== host;
  if (moved) {
    if (isOpen(el)) el.hidePopover();
    host.append(el);
  }
  el.setAttribute('popover', 'manual');
  el.classList.add('top-layer');
  if (!isOpen(el)) el.showPopover();
  return el;
}
