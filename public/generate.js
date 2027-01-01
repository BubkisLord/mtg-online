// The "Generate a deck" form (server/decks/generate.js builds the deck). With a language model on the host's PC
// (docs/ai.md), a description fills the form in; the form stays there to check and change.
//   openGenerate(ctx, { options, ai, owned: how many cards I own, onDeck(options) })
import { esc, icon, sym, dialog, COLOUR_NAME } from './settings.js';
import { STYLES, THEMES } from './deck-themes.js';

const QUICK = ['tokens', 'counters', 'graveyard', 'lifegain', 'sacrifice', 'spells', 'artifacts', 'flying'];
const AMOUNTS = { creatures: 'Creatures', removal: 'Removal', draw: 'Card draw', counter: 'Counterspells', ramp: 'Extra mana', wipe: 'Board wipes' };
const FINE = { favour: 'Looks for', avoid: 'Avoids', wants: 'Wants' };
let last = null; // the form opens as you left it

export function openGenerate(ctx, { options = null, ai = false, owned = 0, onDeck }) {
  const o = { format: 'constructed', commander: null, commanderName: '', colours: [], style: 'midrange', themes: [], ownedOnly: false, autoOnly: false, favour: [], avoid: [], wants: [], lean: {}, ...structuredClone(options || last || {}) };
  if (!owned) o.ownedOnly = false;
  const seg = (attr, list, label) => `<div class="seg" role="radiogroup" aria-label="${label}">${list.map(([v, l]) => `<button type="button" role="radio" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
  const toggle = (id, title, small, off = false) => `<label class="gen-toggle switch"><span class="two"><b>${title}</b><small>${small}</small></span><input type="checkbox" id="${id}"${off ? ' disabled' : ''}><span class="track"></span></label>`;
  const theme = `<div class="field"><label for="genTheme">${ai ? 'Theme' : 'What should it do?'}</label><input class="input" id="genTheme" placeholder="Elves, tokens, a set’s name…" spellcheck="false" autocomplete="off">
        <div class="gen-chips">${QUICK.map((k) => `<button type="button" class="chip" data-theme="${esc(THEMES[k].name)}">${esc(THEMES[k].name)}</button>`).join('')}</div></div>`;
  const d = dialog({
    title: 'Generate a deck', cls: 'gen-dlg',
    body: `${ai ? `<div class="field"><label for="genText">What should it do?</label><textarea id="genText" class="input" rows="3" maxlength="400" placeholder="Goblins that flood the board, then sacrifice them for damage"></textarea>
        <div class="gen-ask"><button type="button" class="btn sm" id="genAsk" disabled>${icon('wand')}Fill in the form</button><p id="genSaid" aria-live="polite"></p></div></div>` : theme}
      <div class="gen-row"><div class="field"><span>Format</span>${seg('format', [['constructed', '60-card'], ['commander', 'Commander']], 'Format')}</div>
        <div class="field" id="genColours"><span>Colours</span><div class="colour-pips" role="group" aria-label="Colours">${['W', 'U', 'B', 'R', 'G'].map((c) => `<button type="button" data-colour="${c}" title="${COLOUR_NAME[c]}">${sym(c, COLOUR_NAME[c])}</button>`).join('')}</div></div></div>
      <div class="field gen-cmd"><label for="genCmd">Commander</label><input class="input" id="genCmd" placeholder="Leave it empty for a surprise" spellcheck="false" autocomplete="off"><div class="gen-chips" id="genFound"></div></div>
      <div class="field"><span>Play style</span><div class="gen-chips" role="radiogroup" aria-label="Play style">${Object.entries(STYLES).map(([k, s]) => `<button type="button" role="radio" class="chip" data-style="${k}" title="${esc(s.hint)}">${s.plain}</button>`).join('')}</div></div>
      ${ai ? theme : ''}
      <div id="genFine"></div>
      <div class="gen-toggles">${toggle('genAuto', 'Only cards that play by themselves', 'Nothing you’d have to do by hand')}${toggle('genOwned', 'Only cards I own', owned ? `From your collection of ${owned.toLocaleString()}` : 'Import your cards first, under Decks', !owned)}</div>
      <details class="gen-more"><summary>More or less of something</summary><div class="gen-amounts">${Object.entries(AMOUNTS).map(([k, l]) => `<label><span>${l}</span><select class="input" data-lean="${k}"><option value="fewer">Fewer</option><option value="normal">Normal</option><option value="more">More</option></select></label>`).join('')}</div></details>
      <div id="genMsg" aria-live="polite"></div>`,
    foot: `<button type="button" class="btn ghost" data-close>Cancel</button><button type="button" class="btn primary" id="genGo">${icon('wand')}Build it</button>`,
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
    q('#genFine').innerHTML = Object.entries(FINE).filter(([k]) => o[k].length).map(([k, l]) => `<div class="gen-chips"><span>${l}</span>${o[k].map((x) => `<button type="button" class="chip" data-drop="${k}" data-word="${esc(x)}" title="Remove">${esc(x)} ${icon('x')}</button>`).join('')}</div>`).join('');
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
      q('#genFound').innerHTML = r.cards.map((c) => `<button type="button" class="chip" data-cmd="${esc(c.id)}">${esc(c.name)}</button>`).join('') || '<span>No commander with that name</span>';
      for (const b of all('[data-cmd]')) b.onclick = () => { o.commander = b.dataset.cmd; o.commanderName = b.textContent; q('#genCmd').value = b.textContent; q('#genFound').innerHTML = ''; draw(); };
    }, 200);
  };

  let ask = async () => true;
  if (ai) {
    let asked = ''; // what the form was last filled in from
    q('#genText').oninput = () => { q('#genAsk').disabled = !q('#genText').value.trim(); };
    ask = async () => {
      const text = q('#genText').value.trim(), b = q('#genAsk');
      if (!text || text === asked) return true;
      b.disabled = true; b.classList.add('busy');
      q('#genSaid').textContent = 'Thinking… the first time can take a minute.';
      try {
        const r = await ctx.api('/api/decks/steer', { method: 'POST', body: JSON.stringify({ text, format: o.format }) });
        Object.assign(o, r.options); fill(); asked = text;
        q('#genSaid').textContent = r.summary || 'The form is filled in: change anything you like.';
        return true;
      } catch (e) { q('#genSaid').textContent = e.message; return false; } finally { b.classList.remove('busy'); b.disabled = false; }
    };
    q('#genAsk').onclick = () => { asked = ''; ask(); };
  }

  q('#genGo').onclick = async () => {
    const b = q('#genGo'); b.disabled = true; b.classList.add('busy');
    if (!(await ask())) { b.disabled = false; b.classList.remove('busy'); return; } // words it hasn't read yet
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
