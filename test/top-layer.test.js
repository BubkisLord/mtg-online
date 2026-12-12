// raise(): floating previews go above an open modal dialog (inside it, as a popover), else on <body>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raise, topModal } from '../public/top-layer.js';

// Just enough DOM for raise(): parents, attributes, classes, :modal and popovers.
function fakeDoc() {
  const doc = { all: [] };
  const make = (tag) => {
    const el = {
      tag, ownerDocument: doc, parentNode: null, children: [], attrs: {}, open: false, modal: false, popoverOpen: false,
      classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); } },
      append(child) { child.parentNode?.children.splice(child.parentNode.children.indexOf(child), 1); if (child.popoverOpen) child.popoverOpen = false; child.parentNode = this; this.children.push(child); },
      setAttribute(k, v) { this.attrs[k] = v; },
      removeAttribute(k) { delete this.attrs[k]; },
      matches(sel) {
        if (sel === ':modal') return this.modal;
        if (sel === ':popover-open') return this.popoverOpen;
        throw new Error(`unsupported selector ${sel}`);
      },
      showPopover() { if (this.attrs.popover == null) throw new Error('not a popover'); if (this.popoverOpen) throw new Error('already open'); this.popoverOpen = true; },
      hidePopover() { this.popoverOpen = false; },
    };
    doc.all.push(el);
    return el;
  };
  doc.body = make('body');
  doc.make = make;
  doc.querySelectorAll = (sel) => { assert.equal(sel, 'dialog[open]'); return doc.all.filter((e) => e.tag === 'dialog' && e.open && e.parentNode); };
  doc.showModal = () => { const d = make('dialog'); doc.body.append(d); d.open = true; d.modal = true; return d; };
  doc.close = (d) => { d.open = false; d.modal = false; d.parentNode.children.splice(d.parentNode.children.indexOf(d), 1); d.parentNode = null; };
  return doc;
}

test('with no dialog open, a preview is a plain element on <body>', () => {
  const doc = fakeDoc();
  const el = doc.make('div');
  raise(el);
  assert.equal(el.parentNode, doc.body);
  assert.equal(el.attrs.popover, undefined);
  assert.equal(el.popoverOpen, false);
});

test('with a modal dialog open, a preview moves inside it and opens as a popover above it', () => {
  const doc = fakeDoc();
  const dlg = doc.showModal();
  const el = doc.make('div');
  raise(el);
  assert.equal(topModal(doc), dlg);
  assert.equal(el.parentNode, dlg, 'inside the dialog, so the modal does not make it inert');
  assert.equal(el.attrs.popover, 'manual');
  assert.ok(el.popoverOpen, 'in the top layer, above the dialog and its blurred backdrop');
  assert.ok(el.classList.contains('top-layer'));
  raise(el); // showing again is harmless
  assert.ok(el.popoverOpen);
});

test('a non-modal open dialog is ignored, and the newest modal dialog wins', () => {
  const doc = fakeDoc();
  const plain = doc.make('dialog'); doc.body.append(plain); plain.open = true;
  const el = doc.make('div');
  raise(el);
  assert.equal(el.parentNode, doc.body);
  const first = doc.showModal();
  const second = doc.showModal();
  raise(el);
  assert.equal(el.parentNode, second);
  assert.notEqual(el.parentNode, first);
});

test('once the dialog closes, the next raise puts the preview back on <body>', () => {
  const doc = fakeDoc();
  const dlg = doc.showModal();
  const el = doc.make('div');
  raise(el);
  doc.close(dlg);
  raise(el);
  assert.equal(el.parentNode, doc.body);
  assert.equal(el.popoverOpen, false);
  assert.equal(el.attrs.popover, undefined);
  assert.ok(!el.classList.contains('top-layer'));
});

test('browsers without popovers still get the preview inside the dialog', () => {
  const doc = fakeDoc();
  const dlg = doc.showModal();
  const el = doc.make('div');
  el.showPopover = undefined;
  raise(el);
  assert.equal(el.parentNode, dlg);
  assert.equal(el.attrs.popover, undefined);
});
