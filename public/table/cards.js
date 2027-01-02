// Keyed card nodes. Every visible object (battlefield, hand, stack) gets one wrapper element per uid,
// reused across updates; the inner card is only re-rendered when what it shows changes.
//
//   .tb-obj  (positioned by its zone: transform translate)
//     .tb-fly  (FLIP / entry animations run here)
//       .tb-tilt  (tap rotation, attack slide)
//         .mtg-card | .tb-back, .tb-flags
//       .tb-upright  (counters and the P/T plate: follow the card's footprint but never rotate)
import { renderCard, symbolsHTML, symbolWords, kwIconSVG } from '../card-frame.js';
import { ptCounter } from '../counters.js';
import { h, cardOf, cardBack, sleeveOf, effectivePT, printedPT, esc, ICON, cardName, isCreature, isCreatureObj, isSick, effectTone, effectLine, boardEffects, gainedKeywords } from './util.js';

// keywords the frame draws as an icon on the card; others gained on the battlefield get a word flag
const ICON_KW = new Set(['flying', 'first strike', 'double strike', 'deathtouch', 'lifelink', 'trample', 'vigilance', 'haste', 'menace', 'reach', 'hexproof', 'ward', 'indestructible', 'defender', 'flash']);
const KW_SAY = { cantblock: "can't block", cantattack: "can't attack", unblockable: "can't be blocked", attackseachcombat: 'attacks if able', noactivate: 'no abilities' };

const COUNTER_SHORT = { '+1/+1': '+1/+1', '-1/-1': '−1/−1', loyalty: '', charge: 'Charge', time: 'Time', lore: 'Lore', shield: 'Shield', stun: 'Stun', oil: 'Oil', fade: 'Fade', age: 'Age' };

export function objSignature(state, obj, size) {
  const c = cardOf(state, obj);
  return `${size}|${obj.card || ''}|${obj.token ? JSON.stringify(obj.token) : ''}|${obj.faceDown ? 1 : 0}|${obj.face || 0}|${obj.art || ''}|${sleeveOf(state, obj.owner) || ''}|${c ? `${c.id}${c.artId ? `@${c.artId}` : ''}` : 'x'}|${obj.live?.keywords ? obj.live.keywords.join(',') : ''}`;
}

// width expression for a card: px string or CSS var expression
export function makeObjNode(ctx, uid) {
  const el = h('div.tb-obj', { dataset: { uid, drop: 'card' } },
    h('div.tb-fly', {}, h('div.tb-tilt', {}, h('div.tb-face'), h('div.tb-flags'), h('div.tb-cbtag')), h('div.tb-upright', {}, h('div.tb-badges'), h('div.tb-ptmod'), h('div.tb-zzz', { title: 'Summoning sickness: it can’t attack or use {T} abilities this turn', text: 'z' }))));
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
    if (obj.faceDown && !(showOwnFaceDown && card)) face.append(cardBack('', sleeveOf(state, obj.owner)));
    else if (obj.faceDown && card) {
      face.append(cardBack('tb-back-own', sleeveOf(state, obj.owner)));
      face.append(h('div.tb-peekname', { text: cardName(card, obj.face || 0) }));
    } else if (card) {
      const node = renderCard(obj.live?.keywords ? { ...card, keywords: obj.live.keywords, liveKeywords: true, grantedKeywords: gainedKeywords(card, obj) } : card, { size, face: obj.face || 0, status: card.status || 'manual', eager: true });
      node.style.setProperty('--w', 'var(--cw)');
      if (card.isToken) node.classList.add('tb-token');
      face.append(node);
    } else face.append(cardBack('', sleeveOf(state, obj.owner)));
  }
  el.classList.toggle('tapped', !!obj.tapped);
  el.classList.toggle('attacking', !!obj.attacking);
  el.classList.toggle('facedown', !!obj.faceDown);
  // creature status on the battlefield: health, summoning sickness, blocking
  const onBf = !!ctx.state.zones?.battlefield?.includes(obj.uid);
  const creature = onBf && !obj.faceDown && card && isCreatureObj(card, obj);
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
    if (kind === 'loyalty' && el.querySelector('.tb-face .cf-loyalty span')) continue; // shown in the frame's own shield
    if (kind === 'loyalty') { html += `<span class="tb-badge loyalty" title="Loyalty ${n}">${n}</span>`; continue; }
    if (kind === '+1/+1' || kind === '-1/-1') { html += `<span class="tb-badge ${kind === '+1/+1' ? 'plus' : 'minus'}" title="${n} ${esc(kind)} counter${n > 1 ? 's' : ''}">${kind === '+1/+1' ? '+' : '−'}${n}/${kind === '+1/+1' ? '+' : '−'}${n}</span>`; continue; }
    const pt = ptCounter(kind);
    if (pt) { // +2/+1, -0/-1, +1/+0 …: the counter as printed, and how many when more than one
      const tone = pt[0] + pt[1] > 0 ? 'plus' : pt[0] + pt[1] < 0 || kind.includes('-') ? 'minus' : '';
      html += `<span class="tb-badge ${tone}" title="${n} ${esc(kind)} counter${n > 1 ? 's' : ''}">${esc(kind.replace(/-/g, '−'))}${n > 1 ? ` ×${n}` : ''}</span>`;
      continue;
    }
    html += `<span class="tb-badge" title="${n} ${esc(kind)} counter${n > 1 ? 's' : ''}">${esc(COUNTER_SHORT[kind] ?? kind)} ${n}</span>`;
  }
  if (obj.damage && !creature) html += `<span class="tb-badge dmg" title="${obj.damage} damage">${obj.damage} dmg</span>`;
  if (badges._html !== html) { badges.innerHTML = html; badges._html = html; }
  // P/T on the card's own box: the numbers it has now. Toughness shows what is left after damage;
  // a number below the printed one is red, above it green. (Previews keep the printed numbers.)
  const pt = card && !obj.faceDown ? effectivePT(card, obj) : null;
  // loyalty: the frame's shield shows the counters it has now (green above printed, red below)
  const shield = el.querySelector('.tb-face .cf-loyalty span');
  if (shield) {
    if (shield._printed == null) shield._printed = shield.textContent;
    const now = obj.counters?.loyalty;
    const want = onBf && now != null ? String(now) : shield._printed;
    if (shield.textContent !== want) shield.textContent = want;
    const was = Number(shield._printed);
    shield.parentElement.classList.toggle('tb-loy-up', onBf && now != null && now > was);
    shield.parentElement.classList.toggle('tb-loy-down', onBf && now != null && now < was);
  }
  const box = el.querySelector('.tb-face .cf-pt span');
  const ptEl = el.querySelector('.tb-ptmod');
  let ptHtml = '';
  if (pt && (pt.changed || obj.damage)) {
    const [bp, bt] = printedPT(card, obj.face || 0) || [];
    const left = typeof pt.t === 'number' ? pt.t - (obj.damage || 0) : pt.t;
    const cmp = (now, was) => (typeof now !== 'number' || typeof was !== 'number' || now === was ? '' : now < was ? 'down' : 'up');
    const tCls = obj.damage ? (left <= 0 ? 'down dead' : 'down') : cmp(left, bt);
    const title = obj.damage ? `${pt.p}/${pt.t} with ${obj.damage} damage: ${left} toughness left` : `${pt.p}/${pt.t} (printed ${bp}/${bt})`;
    ptHtml = `<b class="${cmp(pt.p, bp)}">${esc(pt.p)}</b>/<b class="${tCls}" title="${esc(title)}">${esc(left)}</b>`;
  }
  if (box) {
    // the frame's box (rebuilt when the card is re-rendered, so set it each time it differs)
    if (box._printed == null) box._printed = box.innerHTML;
    const want = ptHtml || box._printed;
    if (box.innerHTML !== want) box.innerHTML = want;
    box.parentElement.classList.toggle('tb-ptlive', !!ptHtml);
    if (ptEl._html) { ptEl.innerHTML = ''; ptEl._html = ''; }
  } else {
    // no P/T box on the frame (a card that became a creature): a small plate instead
    const plate = ptHtml ? `<span>${ptHtml}</span>` : '';
    if (ptEl._html !== plate) { ptEl.innerHTML = plate; ptEl._html = plate; }
  }
  // keyword icons: say where a gained one came from; right-click one for what it means (table.js)
  const kwis = el.querySelectorAll('.tb-face .kwi[data-kw]');
  if (kwis.length) {
    const fxKey = JSON.stringify(obj.effects || []);
    if (el._kwFx !== fxKey || el._kwSig !== el._sig) {
      el._kwFx = fxKey; el._kwSig = el._sig;
      for (const k of kwis) {
        const kw = k.dataset.kw;
        const why = (obj.effects || []).filter((e) => e.kind === 'keyword' && e.keyword === kw).map((e) => `${e.from ? `from ${e.from}` : 'gained'}${e.until ? `, until ${e.until}` : ''}`);
        const srcs = [...new Set((obj.effects || []).filter((e) => e.kind === 'keyword' && e.keyword === kw && e.src).map((e) => e.src))];
        if (srcs.length) k.dataset.fxSrc = srcs.join(' '); else delete k.dataset.fxSrc;
        k.title = `${kw[0].toUpperCase()}${kw.slice(1)}${why.length ? ` (${why.join('; ')})` : k.classList.contains('gained') ? ' (gained)' : ''}\nRight-click: what it means`;
      }
    }
  }
  // small flags: note, revealed, temporary keywords
  const flags = el.querySelector('.tb-flags');
  let fh = '';
  if (obj.note) fh += `<span class="tb-flag" title="${esc(obj.note)}">${ICON.note}</span>`;
  if (obj.revealedTo?.length && ctx.state.zones?.battlefield?.indexOf(obj.uid) < 0) fh += `<span class="tb-flag" title="Revealed">${ICON.eye}</span>`;
  if (obj.chosenName) fh += `<span class="tb-flag kw" title="The card name chosen as it entered">${esc(obj.chosenName)}</span>`;
  if (obj.chosenColor) fh += `<span class="tb-flag kw" title="The colour chosen as it entered">${{ W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }[obj.chosenColor] || ''}</span>`;
  // the Ring-bearer: the Ring's chip on the creature itself, with what the Ring gives it
  const ringOf = ctx.state.players?.find((p) => p.ring?.bearer === obj.uid);
  if (ringOf) { const em = (ringOf.emblems || []).find((e) => /\bRing\b/.test(e.text || '')); fh += `<span class="tb-flag ring" title="${esc(`${ringOf.name}'s Ring-bearer (the Ring ${ringOf.ring.level}/4, tempted ${ringOf.ring.times} time${ringOf.ring.times === 1 ? '' : 's'})${em ? `: ${em.text}` : ''}`)}">◯ Ring ${ringOf.ring.level}/4</span>`; }
  if (obj.goadedBy?.length) fh += `<span class="tb-flag kw" title="Goaded: it attacks each combat if able, and attacks someone other than ${esc(obj.goadedBy.map((id) => ctx.state.players?.find((p) => p.id === id)?.name || 'them').join(' or '))} if able, until their next turn">Goaded</span>`;
  // abilities it gained that have no icon on the frame ("can't block", prowess, unblockable): a word flag
  const words = onBf && obj.live ? gainedKeywords(card, obj).filter((k) => !ICON_KW.has(k)) : (obj.temp?.keywords || []).map((k) => String(k).toLowerCase());
  for (const k of words) { // one label each: "ward {4}" is the shield, the word and the {4} symbol
    const why = (obj.effects || []).filter((e) => e.kind === 'keyword' && String(e.keyword).toLowerCase() === k).map(effectLine);
    const say = KW_SAY[k] || k;
    fh += `<span class="tb-flag kw" title="${esc(symbolWords(why.length ? why.join('\n') : 'Until end of turn'))}">${kwIconSVG(k)}<span>${symbolsHTML(say[0].toUpperCase() + say.slice(1))}</span></span>`;
  }
  // everything else changing it (a pump, an anthem, a stolen creature, a lost ability): one marker, green
  // when it helps, red when it hurts, and what each effect is and where it came from on hover
  const fx = onBf ? boardEffects(obj) : [];
  if (fx.length) {
    const tones = new Set(fx.map(effectTone));
    const tone = tones.has('down') && tones.has('up') ? 'mixed' : tones.has('down') ? 'down' : tones.has('up') ? 'up' : '';
    const n = fx.reduce((s, e) => s + (e.times || 1), 0);
    const srcs = [...new Set(fx.map((e) => e.src).filter(Boolean))].join(' ');
    fh += `<span class="tb-flag fx ${tone}"${srcs ? ` data-fx-src="${esc(srcs)}"` : ''} title="${esc(`${n === 1 ? 'An effect' : `${n} effects`} on it (right-click for the card):\n${fx.map((e) => `• ${symbolWords(effectLine(e))}`).join('\n')}`)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.2 6.6L21 9l-5.4 4.2L17.6 21 12 16.8 6.4 21l2-7.8L3 9l6.8-.4z"/></svg>${n > 1 ? `<b>${n}</b>` : ''}</span>`;
  }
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
