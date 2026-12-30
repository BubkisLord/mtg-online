// The card editor (DESIGN.md "Custom cards and approval"): your own sets and their cards, with the card drawn as you type
// and what the table can run of it. The server's side is server/sets-api.js.
//   initEditor(ctx)    ctx: { api, toast, askConfirm, show, ME, onSetsChanged }
//   openEditor()       shows #editor, where it was left
import { esc, icon, dialog, sym } from './settings.js';
import { renderCard, symbolsHTML } from './card-frame.js';
import { SET_ICONS, setIconSvg } from './set-icons.js';
import { hintText } from './reviews.js';
import { whenFor, whatFor, atFor, ruleText, KEYWORDS, TOKEN_COLORS } from './rule-builder.js';
import { openCropper } from './art-crop.js';

const $ = (id) => document.getElementById(id);
const TYPES = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Planeswalker'];
const RARITY = [['common', 'Common'], ['uncommon', 'Uncommon'], ['rare', 'Rare'], ['mythic', 'Mythic']];
const SYMBOLS = ['T', 'X', '1', '2', '3', 'W', 'U', 'B', 'R', 'G', 'C'];
const FULL = 'image/png, image/jpeg, image/webp';
const RUNS = { full: ['Runs by itself', 'The table plays this card for you.'], partial: ['Partly automatic', 'Do the lines marked “by hand” yourself.'], manual: ['By hand', 'The table can’t read this text: you do what it says.'] };
const blank = () => ({ name: '', cost: '', type: 'Creature', text: '', flavor: '', pt: '', loyalty: '', defense: '', rarity: 'common', artist: '' });

let ctx = null, ready = false, seq = 0, timer = null, target = 'text';
// set: the open one ({ …, cards, view, mine }); id: the open card's, null for a new one; art: undefined (as saved), null (taken away) or { blob, url }
const E = { sets: [], set: null, id: null, form: null, art: undefined, dirty: false, saving: false };

export function initEditor(c) { ctx = c; }

export async function openEditor() {
  ctx.show('editor');
  if (!ready) build();
  try {
    await loadSets();
    if (!E.dirty) { const at = E.set && E.sets.find((s) => s.id === E.set.id); await openSet((at || E.sets.find((s) => s.mine) || E.sets[0])?.id || null, E.id); }
  } catch (e) { ctx.toast(e.message, 'error'); }
}
const loadSets = async () => { E.sets = (await ctx.api('/api/sets')).sets; };
const editable = () => !!E.set?.mine;
const post = (method, path, body) => ctx.api(`/api/sets/${path}`, { method, ...(body && { body: JSON.stringify(body) }) });

function build() {
  ready = true;
  $('editor').innerHTML = `
    <header class="appbar">
      <button class="btn ghost back" id="eBack">${icon('back')}Tavern</button>
      <div class="appbar-title"><h1>Card editor</h1></div>
      <span id="eDirty" class="dirty hidden" role="status"><i class="dirty-dot"></i>Unsaved</span>
      <span class="spacer"></span>
      <button class="btn ghost danger hidden" id="eDelete">${icon('trash')}<span class="lbl">Delete card</span></button>
      <button class="btn hidden" id="eTry" title="A practice table with this card in your hand and plenty of mana">${icon('play')}Try it</button>
      <button class="btn primary hidden" id="eSave" title="Save (Ctrl+S)">${icon('save')}Save card</button>
    </header>
    <div class="ed-body">
      <aside class="panel ed-sets" aria-label="Sets and cards"></aside>
      <main class="panel ed-form" aria-label="The card"></main>
      <section class="panel ed-view" aria-label="Preview"><div class="ed-card" id="eCard"></div><div class="ed-runs" id="eRuns" aria-live="polite"></div></section>
    </div>`;
  $('eBack').onclick = () => leave(() => ctx.show('lobby'));
  $('eSave').onclick = save;
  $('eDelete').onclick = removeCard;
  $('eTry').onclick = async () => { if (E.dirty && !(await save())) return; ctx.tryCard(`${E.set.id}/${E.id}`); };
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !$('editor').classList.contains('hidden')) { e.preventDefault(); if (editable() && !document.querySelector('dialog[open]')) save(); }
  });
  addEventListener('beforeunload', (e) => { if (E.dirty) e.preventDefault(); });
  // a picture dropped anywhere on the editor is the card's art
  $('editor').addEventListener('dragover', (e) => { if (editable() && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  $('editor').addEventListener('drop', (e) => { if (!editable() || !e.dataTransfer.files.length) return; e.preventDefault(); takeArt(e.dataTransfer.files[0]); });
}

async function leave(go) {
  if (E.dirty && !(await ctx.askConfirm('Your changes to this card aren’t saved.', { title: 'Leave without saving?', ok: 'Leave', cancel: 'Stay', danger: true }))) return;
  setDirty(false);
  await go();
}
function setDirty(on) {
  E.dirty = on;
  $('eDirty').classList.toggle('hidden', !on);
}
const clearArt = () => { if (E.art?.url) URL.revokeObjectURL(E.art.url); E.art = undefined; };

// ---------------------------------------------------------------- sets
async function openSet(id, card = null) {
  E.set = id ? await ctx.api(`/api/sets/${id}`) : null;
  const first = E.set?.cards.find((c) => c.id === card) || (E.set?.mine ? null : E.set?.cards[0]);
  openCard(first?.id || null);
}
function took(set) { // the server's answer to a change
  E.set = set;
  const row = { ...set, cards: set.cards.length };
  const i = E.sets.findIndex((s) => s.id === set.id);
  if (i < 0) E.sets.push(row); else E.sets[i] = row;
  ctx.onSetsChanged?.();
}
const setMark = (s) => `<span class="ed-mark" style="${s.accent ? `--accent-set:${esc(s.accent)};` : ''}${s.icon ? `--icon:url('/sets/${esc(s.id)}/${esc(s.icon)}')` : ''}"${s.icon ? '' : ' data-blank'}></span>`;

function renderSets() {
  const box = $('editor').querySelector('.ed-sets'), set = E.set;
  const canMake = !!ctx.ME.player;
  box.innerHTML = `
    <header class="panel-head"><h2>Set</h2><span class="spacer"></span>${canMake ? `<button class="btn ghost sm" id="eNewSet">${icon('plus')}New set</button>` : ''}</header>
    ${set ? `<div class="ed-setpick">${setMark(set)}<select class="input" id="eSet" aria-label="Set">${[['Your sets', true], ['Other players’ sets', false]].map(([label, mine]) => {
    const l = E.sets.filter((s) => s.mine === mine);
    return l.length ? `<optgroup label="${label}">${l.map((s) => `<option value="${esc(s.id)}"${s.id === set.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>` : '';
  }).join('')}</select>${set.mine ? `<button class="icon-btn" id="eSetup" title="Name, icon, colour and keywords" aria-label="Set settings">${icon('gear')}</button>` : ''}</div>
    ${set.problems?.length ? `<ul class="ed-problems">${set.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <header class="panel-head ed-cardhead"><h2>Cards</h2><span class="muted small ui">${set.cards.length || ''}</span><span class="spacer"></span>${set.mine ? `<button class="btn ghost sm" id="eNew">${icon('plus')}New card</button>` : ''}</header>
    <div class="ed-list">${set.view.map((c, i) => `<button type="button" class="ed-row${set.cards[i].id === E.id ? ' on' : ''}" data-id="${esc(set.cards[i].id)}"${set.cards[i].id === E.id ? ' aria-current="true"' : ''}>
      <i class="ed-dot st-${c.status}" title="${RUNS[c.status][0]}"></i><span class="nm">${esc(c.name)}</span><span class="cost">${symbolsHTML(c.cost || '')}</span></button>`).join('')
      || `<p class="ed-hint">${set.mine ? 'No cards yet: design the first one here.' : 'No cards in this set yet.'}</p>`}</div>`
    : ''}`;
  if ($('eNewSet')) $('eNewSet').onclick = () => leave(newSet);
  if ($('eSet')) $('eSet').onchange = async (e) => { const to = e.target.value; e.target.value = set.id; await leave(() => openSet(to)); };
  if ($('eSetup')) $('eSetup').onclick = setupSet;
  if ($('eNew')) $('eNew').onclick = () => leave(() => { openCard(null); $('f-name').focus(); });
  for (const b of box.querySelectorAll('.ed-row')) b.onclick = () => { if (b.dataset.id !== E.id) leave(() => openCard(b.dataset.id)); };
}

function newSet() {
  const d = dialog({ title: 'New set', cls: 'ed-dlg', body: '<label class="field"><span>Name</span><input class="input" id="nsName" maxlength="40" placeholder="My first set" autocomplete="off"></label>',
    foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="nsGo">${icon('plus')}Make the set</button>` });
  const name = d.el.querySelector('#nsName');
  const go = async () => {
    if (!name.value.trim()) return name.focus();
    try { const set = await ctx.api('/api/sets', { method: 'POST', body: JSON.stringify({ name: name.value }) }); d.close(); took(set); openCard(null); $('f-name').focus(); } catch (e) { ctx.toast(e.message, 'error'); }
  };
  d.el.querySelector('#nsGo').onclick = go;
  name.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  name.focus();
}

// "Add a rule": menus that write a line of rules text the table is sure to read (rule-builder.js)
const last = { when: 'enters', what: 'draw', n: 1, at: '', cost: '{1}', tap: true, keyword: 'Flying', token: { p: 1, t: 1, color: 'white', kind: 'Soldier' } };
function addRule() {
  const type = E.form.type, r = last;
  const d = dialog({ title: 'Add a rule', cls: 'ed-dlg ed-rule', body: '<div class="ed-rulerow"></div><blockquote class="ed-says" aria-live="polite"></blockquote>',
    foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="rbGo">${icon('plus')}Add it</button>` });
  const row = d.el.querySelector('.ed-rulerow'), says = d.el.querySelector('.ed-says');
  const pick = (key, label, list, value, cls = '') => `<label class="field ${cls}"><span>${label}</span><select class="input" data-r="${key}">${list.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const num = (key, label, value, max, min = 0) => `<label class="field"><span>${label}</span><input class="input" type="number" data-r="${key}" min="${min}" max="${max}" value="${value}"></label>`;
  const line = () => ruleText(r, { type, name: E.form.name });
  const say = () => { says.innerHTML = symbolsHTML(line()); };
  const draw = () => {
    const whens = whenFor(type), whats = whatFor(type), what = whats.find((w) => w.id === r.what) || whats[0], ats = atFor(what, type);
    r.what = what.id;
    if (!whens.some((w) => w.id === r.when)) r.when = whens[0].id;
    if (ats.length && !ats.some(([v]) => v === r.at)) r.at = ats[0][0];
    const when = whens.find((w) => w.id === r.when);
    row.innerHTML = [
      what.keyword || whens.length < 2 ? '' : pick('when', 'When', whens.map((w) => [w.id, w.label]), r.when, 'full'),
      when.cost && !what.keyword ? `<label class="field"><span>Cost</span><input class="input" data-r="cost" maxlength="40" value="${esc(r.cost)}" placeholder="1R" autocomplete="off"></label><label class="ed-tap"><input type="checkbox" data-r="tap"${r.tap ? ' checked' : ''}>Tap it too</label>` : '',
      pick('what', 'What happens', whats.map((w) => [w.id, w.label]), r.what, 'full'),
      what.keyword ? pick('keyword', 'Keyword', KEYWORDS.map((k) => [k, k]), r.keyword, 'full') : '',
      what.n ? num('n', what.n, r.n, 10, 1) : '',
      ats.length ? pick('at', 'Which', ats, r.at) : '',
      what.token ? num('token.p', 'Power', r.token.p, 20) + num('token.t', 'Toughness', r.token.t, 20, 1) + pick('token.color', 'Colour', TOKEN_COLORS.map((c) => [c, c[0].toUpperCase() + c.slice(1)]), r.token.color)
        + `<label class="field full"><span>Kind of creature</span><input class="input" data-r="token.kind" maxlength="30" value="${esc(r.token.kind)}" placeholder="Soldier" autocomplete="off"></label>` : '',
    ].join('');
    say();
  };
  row.addEventListener('input', (e) => {
    const [key, sub] = e.target.dataset.r.split('.'), el = e.target;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.min(+el.max, Math.max(+el.min, Math.round(+el.value) || 0)) : key === 'cost' ? braces(el.value) : el.value;
    if (sub) r.token[sub] = v; else r[key] = v;
    if (key === 'when' || key === 'what') { draw(); row.querySelector(`[data-r="${key}"]`).focus(); } else say();
  });
  d.el.querySelector('#rbGo').onclick = () => {
    const el = $('f-text'), text = el.value.trimEnd(); // keywords go above the rest, as on real cards
    el.value = r.what === 'keyword' ? [line().replace(/\.$/, ''), text].filter(Boolean).join('\n') : [text, line()].filter(Boolean).join('\n');
    d.close(); el.focus(); el.dispatchEvent(new Event('input'));
  };
  draw();
}
// "1R" or "{1}{R}" -> "{1}{R}"
const braces = (s) => (s.toUpperCase().match(/\{[^}]+\}|\d+|[WUBRGCX]/g) || []).map((x) => (x[0] === '{' ? x : `{${x}}`)).join('');

const keywordRow = (k = {}) => `<div class="ed-kw"><input class="input" data-k="name" maxlength="30" placeholder="Fellowship" aria-label="Keyword" value="${esc(k.name || '')}"><input class="input" data-k="param" maxlength="10" placeholder="N" aria-label="Its number, if it has one" title="Its number, if it has one: Fellowship N" value="${esc(k.param || '')}">
  <input class="input" data-k="glossary" maxlength="600" placeholder="This gets +N/+N while you control another Knight." aria-label="What it does" value="${esc(k.glossary || '')}"><button type="button" class="icon-btn" data-drop aria-label="Remove this keyword">${icon('x')}</button></div>`;
function setupSet() {
  const set = E.set;
  const d = dialog({ title: set.name, cls: 'wide ed-dlg', body: `
    <div class="ed-two"><label class="field"><span>Name</span><input class="input" id="ssName" maxlength="40" value="${esc(set.name)}"></label>
      <label class="field ed-accent"><span>Colour</span><input type="color" id="ssAccent" value="${esc(set.accent || '#c8a35a')}"></label></div>
    <div class="field"><span>Icon</span><div class="ed-icons" role="group" aria-label="Icon"><button type="button" data-icon="" aria-pressed="${!set.icon}">None</button>${SET_ICONS.map((n) => `<button type="button" data-icon="${n}" aria-pressed="false" aria-label="${n}" title="${n[0].toUpperCase()}${n.slice(1)}">${setIconSvg(n)}</button>`).join('')}
      <label class="btn sm ed-file">${icon('upload')}Your own SVG<input type="file" accept=".svg,image/svg+xml" hidden></label></div></div>
    <div class="field"><span>Keywords</span><p class="muted small">Your own words, such as “Fellowship 2”. Say what each does the way a card would, and the table plays it. Right-click one on a card to read it.</p><div id="ssKw">${set.keywords.map(keywordRow).join('')}</div><button type="button" class="btn sm" id="ssAdd">${icon('plus')}Add a keyword</button></div>`,
    foot: `<button class="btn ghost danger" id="ssDelete">${icon('trash')}Delete the set</button><span style="flex:1"></span><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="ssSave">${icon('save')}Save</button>` });
  const q = (s) => d.el.querySelector(s);
  let mark; // undefined: as it is
  const press = (b) => { for (const x of d.el.querySelectorAll('[data-icon]')) x.setAttribute('aria-pressed', String(x === b)); };
  q('.ed-icons').onclick = (e) => { const b = e.target.closest('[data-icon]'); if (b) { mark = b.dataset.icon ? { builtIn: b.dataset.icon } : {}; press(b); } };
  q('input[type=file]').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; mark = { svg: await f.text() }; press(null); ctx.toast(`${f.name} will be the icon once you save`); };
  q('#ssAdd').onclick = () => { q('#ssKw').insertAdjacentHTML('beforeend', keywordRow()); q('#ssKw').lastElementChild.querySelector('input').focus(); };
  q('#ssKw').onclick = (e) => e.target.closest('[data-drop]')?.closest('.ed-kw').remove();
  q('#ssSave').onclick = async () => {
    const keywords = [...d.el.querySelectorAll('.ed-kw')].map((r) => Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value.trim()]))).filter((k) => k.name || k.glossary);
    const accent = q('#ssAccent').value;
    try {
      let out = await post('PUT', set.id, { name: q('#ssName').value, ...((set.accent || accent !== '#c8a35a') && { accent }), keywords });
      if (mark) out = await post('PUT', `${set.id}/icon`, mark);
      took(out); d.close(); renderSets(); draw();
    } catch (e) { ctx.toast(e.message, 'error'); }
  };
  q('#ssDelete').onclick = async () => {
    const n = set.cards.length;
    if (!(await ctx.askConfirm(`${set.name}${n ? `, its ${n} card${n === 1 ? '' : 's'}` : ''} and their art will be gone for good.`, { title: 'Delete this set?', ok: 'Delete', danger: true }))) return;
    try { await post('DELETE', set.id); } catch (e) { return ctx.toast(e.message, 'error'); }
    d.close(); setDirty(false); ctx.onSetsChanged?.();
    await loadSets(); await openSet((E.sets.find((s) => s.mine) || E.sets[0])?.id || null);
  };
}

// ---------------------------------------------------------------- one card
function openCard(id) {
  clearArt();
  const c = id && E.set.cards.find((x) => x.id === id);
  E.id = c ? id : null;
  E.form = c ? { ...blank(), ...c, pt: c.pt ? c.pt.join('/') : '' } : blank();
  setDirty(false);
  renderSets(); renderForm(); draw();
}

// "Legendary Creature — Human Knight" <-> the type buttons and the subtype box. Words with no button (Snow, Battle…) are kept.
const splitType = (type) => { const [left, right = ''] = type.split(/\s+—\s*/); const words = left.split(/\s+/).filter(Boolean); return { on: new Set(words.filter((w) => TYPES.includes(w) || w === 'Legendary')), other: words.filter((w) => !TYPES.includes(w) && w !== 'Legendary'), sub: right }; };
const ORDER = ['Artifact', 'Enchantment', 'Land', 'Creature', 'Planeswalker', 'Instant', 'Sorcery'];
const joinType = ({ on, other, sub }) => [...(on.has('Legendary') ? ['Legendary'] : []), ...other, ...ORDER.filter((t) => on.has(t))].join(' ') + (sub.trim() ? ` — ${sub.trim()}` : '');

function renderForm() {
  const box = $('editor').querySelector('.ed-form'), f = E.form, mine = editable(), t = splitType(f.type), off = mine ? '' : ' disabled';
  $('eSave').classList.toggle('hidden', !mine);
  $('eDelete').classList.toggle('hidden', !mine || !E.id);
  $('eTry').classList.toggle('hidden', !E.set || !ctx.ME.player || (!mine && !E.id));
  $('editor').querySelector('.ed-body').classList.toggle('none', !E.set);
  if (!E.set) {
    box.innerHTML = `<div class="empty ed-start">${icon('quill')}<h2>Design your own cards</h2><p>Give a card a name, a cost and rules. The table reads the rules it knows and plays them for you; you do the rest by hand.</p>
      ${ctx.ME.player ? `<p>Cards belong to a set, so start with a name for yours.</p><button class="btn primary lg" id="eFirst">${icon('plus')}New set</button>` : '<p>Nobody has made a set yet.</p>'}</div>`;
    if ($('eFirst')) $('eFirst').onclick = newSet;
    return;
  }
  if (!mine && !E.id) { box.innerHTML = '<div class="empty ed-start"><p>Pick a card to look at.</p></div>'; return; }
  const art = E.set.cards.find((c) => c.id === E.id)?.art;
  const field = (key, label, attrs = '', cls = '') => `<label class="field ${cls}"><span>${label}</span><input class="input" id="f-${key}" data-f="${key}" value="${esc(f[key] ?? '')}" autocomplete="off" ${attrs}${off}></label>`;
  box.innerHTML = `
    <div class="ed-top">${field('name', 'Name', 'maxlength="60" placeholder="Loyal Squire"', 'grow')}${field('cost', 'Mana cost', 'maxlength="80" placeholder="1W" spellcheck="false" title="Type 2WW, or press the symbols"', 'ed-cost')}</div>
    <div class="field"><span>Type</span><div class="ed-types" role="group" aria-label="Card types">${['Legendary', ...TYPES].map((x) => `<button type="button" class="chip${t.on.has(x) ? ' on' : ''}" data-type="${x}" aria-pressed="${t.on.has(x)}"${off}>${x}</button>`).join('')}</div></div>
    <div class="ed-top"><label class="field grow"><span>Subtypes</span><input class="input" id="f-sub" maxlength="50" placeholder="Human Knight" value="${esc(t.sub)}" autocomplete="off"${off}></label>
      ${field('pt', 'Power / toughness', 'maxlength="9" placeholder="2/2"', 'ed-num')}${field('loyalty', 'Loyalty', 'maxlength="3" inputmode="numeric" placeholder="3"', 'ed-num')}${field('defense', 'Defence', 'maxlength="3" inputmode="numeric" placeholder="4"', 'ed-num')}</div>
    <div class="field"><span class="ed-textlab">Rules text${mine ? `<button type="button" class="btn ghost sm" id="eRule">${icon('plus')}Add a rule</button><span class="ed-syms" role="group" aria-label="Symbols">${SYMBOLS.map((s) => `<button type="button" data-sym="${s}" aria-label="Insert ${s}" title="Insert {${s}}">${sym(s, `{${s}}`)}</button>`).join('')}</span>` : ''}</span>
      <textarea class="input ed-text" id="f-text" data-f="text" rows="6" maxlength="1500" aria-label="Rules text" placeholder="Vigilance&#10;When this creature enters, draw a card."${off}>${esc(f.text)}</textarea></div>
    <label class="field"><span>Flavour text</span><textarea class="input ed-flavor" id="f-flavor" data-f="flavor" rows="2" maxlength="400"${off}>${esc(f.flavor)}</textarea></label>
    <div class="ed-top"><div class="field"><span>Rarity</span><div class="seg" role="group" aria-label="Rarity">${RARITY.map(([v, l]) => `<button type="button" data-rarity="${v}" class="${f.rarity === v ? 'on' : ''}" aria-pressed="${f.rarity === v}"${off}>${l}</button>`).join('')}</div></div>
      ${field('artist', 'Artist', 'maxlength="60"', 'grow')}</div>
    ${mine ? `<div class="field"><span>Art</span><div class="ed-art"><label class="btn ed-file">${icon('upload')}<span id="eArtLbl">${art ? 'Change the art' : 'Choose a picture'}</span><input type="file" accept="${FULL}" id="eArt" hidden></label><button type="button" class="btn ghost" id="eNoArt">${icon('x')}Remove</button><span class="muted small">PNG, JPEG or WebP. You can also drop one here.</span></div></div>` : ''}`;
  if (!mine) return kinds();
  for (const el of box.querySelectorAll('[data-f]')) {
    el.addEventListener('input', () => { f[el.dataset.f] = el.value; edited(); });
    if (el.dataset.f === 'cost' || el.dataset.f === 'text') el.addEventListener('focus', () => { target = el.dataset.f; });
  }
  target = 'text';
  $('f-sub').oninput = (e) => { t.sub = e.target.value; f.type = joinType(t); kinds(); edited(); };
  for (const b of box.querySelectorAll('[data-type]')) {
    b.onclick = () => {
      const x = b.dataset.type, spell = (w) => w === 'Instant' || w === 'Sorcery';
      if (t.on.has(x)) t.on.delete(x);
      else { if (spell(x)) for (const w of TYPES) t.on.delete(w); else if (x !== 'Legendary') { t.on.delete('Instant'); t.on.delete('Sorcery'); } t.on.add(x); }
      for (const c of box.querySelectorAll('[data-type]')) { c.classList.toggle('on', t.on.has(c.dataset.type)); c.setAttribute('aria-pressed', String(t.on.has(c.dataset.type))); }
      f.type = joinType(t); kinds(); edited();
    };
  }
  for (const b of box.querySelectorAll('[data-rarity]')) b.onclick = () => { f.rarity = b.dataset.rarity; for (const c of box.querySelectorAll('[data-rarity]')) { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); } edited(); };
  for (const b of box.querySelectorAll('[data-sym]')) {
    b.onmousedown = (e) => e.preventDefault(); // the cursor stays in the box being typed in
    b.onclick = () => { const el = $(`f-${target}`); el.focus(); el.setRangeText(`{${b.dataset.sym}}`, el.selectionStart, el.selectionEnd, 'end'); el.dispatchEvent(new Event('input')); };
  }
  $('eRule').onclick = addRule;
  $('eArt').onchange = (e) => { if (e.target.files[0]) takeArt(e.target.files[0]); e.target.value = ''; };
  $('eNoArt').onclick = () => { const had = art || E.art; clearArt(); if (art) E.art = null; if (had) edited(); artButtons(); };
  artButtons(); kinds();
}
const hasArt = () => (E.art === undefined ? !!E.set.cards.find((c) => c.id === E.id)?.art : !!E.art);
function artButtons() { $('eNoArt').classList.toggle('hidden', !hasArt()); $('eArtLbl').textContent = hasArt() ? 'Change the art' : 'Choose a picture'; }
// only the numbers this kind of card has
function kinds() {
  const t = E.form.type;
  for (const [key, on] of [['pt', /\b(Creature|Vehicle)\b/.test(t)], ['loyalty', /\bPlaneswalker\b/.test(t)], ['defense', /\bBattle\b/.test(t)]]) $(`f-${key}`).closest('.field').classList.toggle('hidden', !on);
}
function edited() { setDirty(true); draw(); }

async function takeArt(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return ctx.toast('Art is a PNG, JPEG or WebP picture', 'error');
  const blob = await openCropper(file, { toast: ctx.toast });
  if (!blob || !editable()) return;
  clearArt();
  E.art = { blob, url: URL.createObjectURL(blob) };
  artButtons(); edited();
}

// ---------------------------------------------------------------- the preview
const COST = /\{[^{}]+\}|\d+|[wubrgcxs]/gi;
// Drawn at once from the form; the server's answer (the card as it will be, and what runs) follows.
function draftCard() {
  const f = E.form, cost = (f.cost.match(COST) || []).map((s) => (s[0] === '{' ? s : `{${s}}`).toUpperCase()).join('');
  const colors = ['W', 'U', 'B', 'R', 'G'].filter((c) => new RegExp(`\\{[^}]*${c}`).test(cost));
  const pt = /^([^/]*)\/(.*)$/.exec(f.pt);
  return { id: `${E.set.id}/${E.id || 'new'}`, name: f.name || 'Card name', cost, colors: f.colors || colors, identity: colors, type: f.type, text: f.text.trim(), flavor: f.flavor.trim(), ...(/\b(Creature|Vehicle)\b/.test(f.type) && pt && { pt: [pt[1], pt[2]] }),
    ...(/\bPlaneswalker\b/.test(f.type) && f.loyalty && { loyalty: f.loyalty }), layout: 'normal', set: E.set.id, setName: E.set.name, rarity: f.rarity, artist: f.artist, custom: { icon: E.set.icon } };
}
function paint(card) {
  const saved = E.set.view.find((c) => c.id === `${E.set.id}/${E.id}`)?.customArt;
  const art = E.art === undefined ? saved : E.art?.url;
  const el = renderCard({ ...card, customArt: art }, { size: 'preview' });
  delete el.dataset.card; // no preview of a preview
  $('eCard').replaceChildren(el);
}
function draw() {
  clearTimeout(timer);
  const n = ++seq;
  if (!E.set || (!E.set.mine && !E.id)) { $('eCard').replaceChildren(); $('eRuns').innerHTML = ''; return; }
  if (!E.set.mine) { const c = E.set.view.find((x) => x.id === `${E.set.id}/${E.id}`); paint(c); $('eRuns').innerHTML = runs(c, null); return; }
  paint(draftCard());
  const empty = !E.id && !E.dirty;
  if (empty) { $('eRuns').innerHTML = '<p class="ed-hint">What the table can run by itself shows here as you write.</p>'; return; }
  timer = setTimeout(async () => {
    try {
      const r = await post('POST', `${E.set.id}/preview`, { card: E.form, id: E.id });
      if (n !== seq) return;
      if (r.card) paint(r.card);
      $('eRuns').innerHTML = `${r.error ? `<p class="ed-error">${icon('alert')}<span>${esc(r.error)}</span></p>` : ''}${r.card ? runs(r.card, r.lines) : ''}${r.hints?.length ? `<h3 class="ed-status ed-power">Next to real cards</h3><ul class="rv-hints">${r.hints.map((h) => `<li class="${h.level}">${hintText(h)}</li>`).join('')}</ul>` : ''}`;
    } catch (e) { if (n === seq) $('eRuns').innerHTML = `<p class="ed-error">${icon('alert')}<span>${esc(e.message)}</span></p>`; }
  }, 220);
}
function runs(card, lines) {
  // a card with nothing scripted still has its keywords played: some lines tick, so it isn't all by hand
  const status = card.status === 'manual' && lines?.some((l) => l.auto) ? 'partial' : card.status;
  const [label, sub] = RUNS[status];
  return `<h3 class="ed-status st-${status}"><i class="ed-dot st-${status}"></i>${label}</h3>${lines?.length ? '' : `<p class="muted small">${sub}</p>`}
    ${lines?.length ? `<ul class="ed-lines">${lines.map((l) => `<li><span class="mark">${l.auto ? icon('check') : '<i class="ed-dot st-partial"></i>'}</span><span>${symbolsHTML(l.text)}${l.auto ? '' : `<span class="tag">${l.auto === false ? 'By hand' : 'Partly'}</span>`}${l.read ? `<small class="ed-read">${symbolsHTML(l.read).replaceAll('\n', '<br>')}</small>` : ''}</span></li>`).join('')}</ul>` : ''}`;
}

// ---------------------------------------------------------------- saving
async function save() {
  if (E.saving || !editable()) return false;
  if (!E.dirty && E.id) return true;
  E.saving = true; $('eSave').disabled = true;
  try {
    const form = E.form, art = E.art, isNew = !E.id;
    let out = await post(isNew ? 'POST' : 'PUT', `${E.set.id}/cards${isNew ? '' : `/${E.id}`}`, { card: form });
    const id = E.id = out.saved;
    if (art !== undefined) {
      took(out);
      out = art ? await ctx.api(`/api/sets/${E.set.id}/art/${id}`, { method: 'PUT', body: art.blob, headers: { 'content-type': art.blob.type } }) : await post('DELETE', `${E.set.id}/art/${id}`);
    }
    took(out);
    ctx.toast(isNew ? `${form.name.trim()} is in ${out.name}` : 'Saved');
    if (E.form === form) openCard(id);
    return true;
  } catch (e) { ctx.toast(e.message, 'error'); renderSets(); return false; } finally { E.saving = false; $('eSave').disabled = false; }
}
async function removeCard() {
  const c = E.set.cards.find((x) => x.id === E.id);
  if (!c || !(await ctx.askConfirm(`${c.name} will be gone from ${E.set.name}.`, { title: 'Delete this card?', ok: 'Delete', danger: true }))) return;
  try { took(await post('DELETE', `${E.set.id}/cards/${c.id}`)); openCard(null); ctx.toast(`${c.name} deleted`); } catch (e) { ctx.toast(e.message, 'error'); }
}
