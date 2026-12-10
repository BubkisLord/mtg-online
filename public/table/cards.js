// Keyed card nodes. Every visible object (battlefield, hand, stack) gets one wrapper element per uid,
// reused across updates; the inner card is only re-rendered when what it shows changes.
//
//   .tb-obj  (positioned by its zone: transform translate)
//     .tb-fly  (FLIP / entry animations run here)
//       .tb-tilt  (tap rotation, attack slide)
//         .mtg-card | .tb-back, .tb-flags
//       .tb-upright  (counters and the P/T plate: follow the card's footprint but never rotate)
import { renderCard } from '../card-frame.js';
import { h, cardOf, cardBack, effectivePT, esc, ICON, cardName, isCreature, isSick } from './util.js';

const COUNTER_SHORT = { '+1/+1': '+1/+1', '-1/-1': '−1/−1', loyalty: '', charge: 'Charge', time: 'Time', lore: 'Lore', shield: 'Shield', stun: 'Stun', oil: 'Oil', fade: 'Fade', age: 'Age' };

export function objSignature(state, obj, size) {
  const c = cardOf(state, obj);
  return `${size}|${obj.card || ''}|${obj.token ? JSON.stringify(obj.token) : ''}|${obj.faceDown ? 1 : 0}|${obj.face || 0}|${c ? c.id : 'x'}`;
}

// width expression for a card: px string or CSS var expression
export function makeObjNode(ctx, uid) {
  const el = h('div.tb-obj', { dataset: { uid } },
    h('div.tb-fly', {}, h('div.tb-tilt', {}, h('div.tb-face'), h('div.tb-flags'), h('div.tb-cbtag')), h('div.tb-upright', {}, h('div.tb-badges'), h('div.tb-ptmod'), h('div.tb-hp'), h('div.tb-zzz', { title: 'Summoning sickness: it can’t attack or use {T} abilities this turn', text: 'z' }))));
  el._sig = '';
  return el;
}

// (re)fill a node for obj. size: renderCard size name (affects compact mode). Returns the node.
export function fillObjNode(ctx, el, obj, size, { showOwnFaceDown = true } = {}) {
  const { state } = ctx;
  const sig = objSignature(state, obj, size);
  const face = el.querySelector('.tb-face');
  const card = cardOf(state, obj);
  if (el._sig !== sig) {
    el._sig = sig;
    face.replaceChildren();
    if (obj.faceDown && !(showOwnFaceDown && card)) face.append(cardBack());
    else if (obj.faceDown && card) {
      face.append(cardBack('tb-back-own'));
      face.append(h('div.tb-peekname', { text: cardName(card, obj.face || 0) }));
    } else if (card) {
      const node = renderCard(card, { size, face: obj.face || 0, status: card.status || 'manual', eager: true });
      node.style.setProperty('--w', 'var(--cw)');
      if (card.isToken) node.classList.add('tb-token');
      face.append(node);
    } else face.append(cardBack());
  }
  el.classList.toggle('tapped', !!obj.tapped);
  el.classList.toggle('attacking', !!obj.attacking);
  el.classList.toggle('facedown', !!obj.faceDown);
  // creature status on the battlefield: health, summoning sickness, blocking
  const onBf = !!ctx.state.zones?.battlefield?.includes(obj.uid);
  const creature = onBf && !obj.faceDown && card && isCreature(card, obj.face);
  el.classList.toggle('sick', !!(creature && isSick(card, obj)));
  el.classList.toggle('blocking', !!(onBf && obj.blocking));
  el.classList.toggle('blocked', !!(onBf && obj.blocked));
  const cb = obj.faceDown ? '' : (card?.colors || []).join('');
  const tag = el.querySelector('.tb-cbtag');
  if (tag.textContent !== cb) tag.textContent = cb;
  // counters along the bottom edge
  const badges = el.querySelector('.tb-badges');
  const counters = Object.entries(obj.counters || {}).filter(([, n]) => n);
  let html = '';
  for (const [kind, n] of counters) {
    if (kind === 'loyalty') { html += `<span class="tb-badge loyalty" title="Loyalty ${n}">${n}</span>`; continue; }
    if (kind === '+1/+1' || kind === '-1/-1') { html += `<span class="tb-badge ${kind === '+1/+1' ? 'plus' : 'minus'}" title="${n} ${esc(kind)} counter${n > 1 ? 's' : ''}">${kind === '+1/+1' ? '+' : '−'}${n}/${kind === '+1/+1' ? '+' : '−'}${n}</span>`; continue; }
    html += `<span class="tb-badge" title="${n} ${esc(kind)} counter${n > 1 ? 's' : ''}">${esc(COUNTER_SHORT[kind] ?? kind)} ${n}</span>`;
  }
  if (obj.damage && !creature) html += `<span class="tb-badge dmg" title="${obj.damage} damage">${obj.damage} dmg</span>`;
  if (badges._html !== html) { badges.innerHTML = html; badges._html = html; }
  // modified P/T plate
  const ptEl = el.querySelector('.tb-ptmod');
  const pt = card && !obj.faceDown ? effectivePT(card, obj) : null;
  const ptHtml = pt && pt.changed ? `<span class="${pt.dir < 0 ? 'down' : 'up'}">${esc(pt.p)}/${esc(pt.t)}</span>` : '';
  if (ptEl._html !== ptHtml) { ptEl.innerHTML = ptHtml; ptEl._html = ptHtml; }
  // health: toughness left after damage
  const hpEl = el.querySelector('.tb-hp');
  let hpHtml = '';
  if (creature && pt && typeof pt.t === 'number') {
    const left = pt.t - (obj.damage || 0);
    const cls = obj.damage ? (left <= 0 ? 'dead' : 'hurt') : '';
    const title = obj.damage ? `Health ${left} of ${pt.t} (${obj.damage} damage this turn)` : `Health ${pt.t}`;
    hpHtml = `<span class="tb-hpv ${cls}" title="${title}">${ICON.heart || ''}<b>${left}</b></span>`;
  }
  if (hpEl._html !== hpHtml) { hpEl.innerHTML = hpHtml; hpEl._html = hpHtml; }
  // small flags: note, revealed, temporary keywords
  const flags = el.querySelector('.tb-flags');
  let fh = '';
  if (obj.note) fh += `<span class="tb-flag" title="${esc(obj.note)}">${ICON.note}</span>`;
  if (obj.revealedTo?.length && ctx.state.zones?.battlefield?.indexOf(obj.uid) < 0) fh += `<span class="tb-flag" title="Revealed">${ICON.eye}</span>`;
  if (obj.temp?.keywords?.length) fh += `<span class="tb-flag kw" title="Until end of turn">${esc(obj.temp.keywords.join(', '))}</span>`;
  if (flags._html !== fh) { flags.innerHTML = fh; flags._html = fh; }
  return el;
}

// stand-alone card element for overlays (not keyed)
export function cardEl(ctx, obj, size = 'hand') {
  const el = makeObjNode(ctx, obj.uid);
  el.classList.add('tb-static');
  fillObjNode(ctx, el, obj, size);
  return el;
}
