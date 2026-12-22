// The "Generate a deck" form (server/decks/generate.js builds the deck). With a language model on the host's PC
// (docs/ai.md), a description fills the form in; the form stays there to check and change.
//   openGenerate(ctx, { options, hasCollection, onDeck(result, options) })
import { esc, icon, sym, dialog, COLOUR_NAME } from './settings.js';
import { STYLES, THEMES } from './deck-themes.js';

const QUICK = ['tokens', 'counters', 'graveyard', 'lifegain', 'sacrifice', 'spells', 'artifacts', 'flying'];
const AMOUNTS = { creatures: 'Creatures', removal: 'Removal', draw: 'Card draw', counter: 'Counterspells', ramp: 'Extra mana', wipe: 'Board wipes' };
const FINE = { favour: 'Looks for', avoid: 'Avoids', wants: 'Wants' };
let last = null; // the form opens as you left it

export function openGenerate(ctx, { options = null, ai = false, hasCollection = false, onDeck }) {
  const o = { format: 'constructed', commander: null, commanderName: '', colours: [], style: 'midrange', themes: [], ownedOnly: false, autoOnly: false, favour: [], avoid: [], wants: [], lean: {}, ...structuredClone(options || last || {}) };
  if (!hasCollection) o.ownedOnly = false;
  const seg = (attr, list, label) => `<div class="seg" role="radiogroup" aria-label="${label}">${list.map(([v, l]) => `<button type="button" role="radio" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
  const d = dialog({
    title: 'Generate a deck', cls: 'wide gen-dlg',
    body: `${ai ? `<div class="gen-ai"><label class="field"><span>Describe it (optional)</span><textarea id="genText" class="input" rows="2" maxlength="400" placeholder="An annoying blue deck that steals creatures"></textarea></label>
        <button class="btn" id="genAsk" disabled>${icon('wand')}Fill in the form</button><p class="small" id="genSaid" aria-live="polite"></p></div>` : ''}
      <div class="gen-row">${seg('format', [['constructed', '60 cards'], ['commander', 'Commander']], 'Format')}
        <div class="gen-cmd"><input class="input" id="genCmd" placeholder="Commander: leave empty for a surprise" spellcheck="false" autocomplete="off" aria-label="Commander"><div class="gen-found" id="genFound"></div></div>
      </div>
      <div class="field" id="genColours"><span>Colours <em>none picked: a surprise</em></span><div class="colour-filter" role="group" aria-label="Colours">${['W', 'U', 'B', 'R', 'G'].map((c) => `<button type="button" data-colour="${c}" title="${COLOUR_NAME[c]}">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div></div>
      <div class="field"><span>Play style</span><div class="gen-styles" role="radiogroup" aria-label="Play style">${Object.entries(STYLES).map(([k, s]) => `<button type="button" role="radio" data-style="${k}"><b>${s.name}</b><small>${s.hint}</small></button>`).join('')}</div></div>
      <div class="field"><span>Theme <em>optional; fitting cards score higher, not every card has to fit</em></span><input class="input" id="genTheme" placeholder="Elves, tokens, a set’s name…" spellcheck="false" autocomplete="off" aria-label="Theme">
        <div class="gen-chips">${QUICK.map((k) => `<button type="button" class="chip" data-theme="${esc(THEMES[k].name)}">${esc(THEMES[k].name)}</button>`).join('')}</div></div>
      <div id="genFine"></div>
      <div class="gen-row gen-switches">
        <label class="switch" title="${hasCollection ? '' : 'Import your collection first, in the deck library'}"><input type="checkbox" id="genOwned"${hasCollection ? '' : ' disabled'}><span class="track"></span><span>Only cards I own</span></label>
        <label class="switch"><input type="checkbox" id="genAuto"><span class="track"></span><span>Only fully automated cards</span></label>
      </div>
      <details class="gen-more"><summary>Fine-tune</summary><div class="gen-amounts">${Object.entries(AMOUNTS).map(([k, l]) => `<label><span>${l}</span><select class="input" data-lean="${k}"><option value="fewer">Fewer</option><option value="normal">Normal</option><option value="more">More</option></select></label>`).join('')}</div></details>
      <div id="genMsg" aria-live="polite"></div>`,
    foot: `<button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="genGo">${icon('wand')}Generate</button>`,
  });
  const q = (s) => d.el.querySelector(s), all = (s) => d.el.querySelectorAll(s);
  const press = (b, on, attr = 'aria-checked') => { b.classList.toggle('on', on); b.setAttribute(attr, String(on)); };
  const themeWords = () => q('#genTheme').value.split(',').map((x) => x.trim()).filter(Boolean);
  const draw = () => {
    for (const b of all('[data-format]')) press(b, b.dataset.format === o.format);
    for (const b of all('[data-style]')) press(b, b.dataset.style === o.style);
    for (const b of all('[data-colour]')) press(b, o.colours.includes(b.dataset.colour), 'aria-pressed');
    const on = themeWords().map((x) => x.toLowerCase());
    for (const b of all('[data-theme]')) press(b, on.includes(b.dataset.theme.toLowerCase()), 'aria-pressed');
    q('.gen-cmd').classList.toggle('hidden', o.format !== 'commander');
    q('#genColours').classList.toggle('hidden', o.format === 'commander' && !!o.commander); // the commander sets them
    for (const s of all('[data-lean]')) s.value = o.lean[s.dataset.lean] || 'normal';
    q('#genFine').innerHTML = Object.entries(FINE).filter(([k]) => o[k].length).map(([k, l]) => `<div class="gen-chips"><span class="small">${l}</span>${o[k].map((x) => `<button type="button" class="chip" data-drop="${k}" data-word="${esc(x)}" title="Remove">${esc(x)} ${icon('x')}</button>`).join('')}</div>`).join('');
    for (const b of all('[data-drop]')) b.onclick = () => { o[b.dataset.drop] = o[b.dataset.drop].filter((x) => x !== b.dataset.word); draw(); };
  };
  const fill = () => {
    q('#genTheme').value = o.themes.join(', '); q('#genCmd').value = o.commanderName || '';
    q('#genOwned').checked = o.ownedOnly; q('#genAuto').checked = o.autoOnly;
    q('.gen-more').open ||= Object.values(o.lean).some((x) => x !== 'normal');
    draw();
  };
  for (const b of all('[data-format]')) b.onclick = () => { o.format = b.dataset.format; draw(); };
  for (const b of all('[data-style]')) b.onclick = () => { o.style = b.dataset.style; draw(); };
  for (const b of all('[data-colour]')) b.onclick = () => { const c = b.dataset.colour; o.colours = o.colours.includes(c) ? o.colours.filter((x) => x !== c) : [...o.colours, c]; draw(); };
  for (const b of all('[data-theme]')) b.onclick = () => { const w = themeWords(), t = b.dataset.theme, had = w.some((x) => x.toLowerCase() === t.toLowerCase()); q('#genTheme').value = (had ? w.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...w, t]).join(', '); draw(); };
  for (const s of all('[data-lean]')) s.onchange = () => { o.lean[s.dataset.lean] = s.value; };
  q('#genTheme').oninput = draw;

  let timer, seq = 0;
  q('#genCmd').oninput = () => {
    o.commander = null; o.commanderName = ''; draw();
    clearTimeout(timer);
    const name = q('#genCmd').value.trim(), me = ++seq;
    if (name.length < 2) { q('#genFound').innerHTML = ''; return; }
    timer = setTimeout(async () => {
      const r = await ctx.api(`/api/cards?limit=6&q=${encodeURIComponent(`f:commander is:commander ${name.replace(/["-]/g, ' ')}`)}`).catch(() => ({ cards: [] }));
      if (me !== seq) return;
      q('#genFound').innerHTML = r.cards.map((c) => `<button type="button" class="chip" data-cmd="${esc(c.id)}">${esc(c.name)}</button>`).join('') || '<span class="muted small">No commander with that name</span>';
      for (const b of all('[data-cmd]')) b.onclick = () => { o.commander = b.dataset.cmd; o.commanderName = b.textContent; q('#genCmd').value = b.textContent; q('#genFound').innerHTML = ''; draw(); };
    }, 200);
  };

  if (ai) {
    q('#genText').oninput = () => { q('#genAsk').disabled = !q('#genText').value.trim(); };
    q('#genAsk').onclick = async () => {
      const b = q('#genAsk'); b.disabled = true; b.classList.add('busy');
      q('#genSaid').textContent = 'Thinking… the first time can take a minute.';
      try {
        const r = await ctx.api('/api/decks/steer', { method: 'POST', body: JSON.stringify({ text: q('#genText').value, format: o.format }) });
        Object.assign(o, r.options); fill();
        q('#genSaid').textContent = r.summary || 'The form is filled in: change anything you like.';
      } catch (e) { q('#genSaid').textContent = e.message; }
      b.classList.remove('busy'); b.disabled = false;
    };
  }

  q('#genGo').onclick = async () => {
    const b = q('#genGo'); b.disabled = true; b.classList.add('busy');
    Object.assign(o, { themes: themeWords(), ownedOnly: q('#genOwned').checked, autoOnly: q('#genAuto').checked });
    if (o.format !== 'commander') { o.commander = null; o.commanderName = ''; }
    last = structuredClone(o);
    try {
      if (o.format === 'commander' && q('#genCmd').value.trim() && !o.commander) throw new Error('Pick a commander from the list, or empty that box for a surprise');
      if (await onDeck(structuredClone(o)) !== false) return d.close(true);
    } catch (e) { q('#genMsg').innerHTML = `<div class="callout"><b>${esc(e.message)}</b></div>`; }
    b.disabled = false; b.classList.remove('busy');
  };
  fill();
}
