// The practice game's coach: a small panel on the table with one tip for what is in front of the
// learner (coach-data.js decides what). Only in a practice game (state.practice). It can be folded to
// a "Tips" pill, kept folded across games; "Read more" opens the rules wiki (wiki.js, via data-wiki).
import { h, esc, store, ICON } from './util.js';
import { coachTip } from './coach-data.js';

const FOLD_KEY = 'mtg.coach.folded';
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

export function mountCoach(root) {
  let el = null;
  let lastId = null;
  let folded = !!store.get(FOLD_KEY, false);

  function build() {
    el = h('aside.tb-coach', { role: 'status', 'aria-live': 'polite' },
      h('header.tb-coach-head', {},
        h('span.tb-coach-badge', { html: `${ICON.book}<span>Practice</span>` }),
        h('span.tb-coach-title'),
        h('button.tb-coach-fold', { type: 'button', title: 'Hide tips', 'aria-label': 'Hide tips', html: ICON.chevron, on: { click: () => setFolded(true) } })),
      h('p.tb-coach-text'),
      h('footer.tb-coach-foot', {}, h('a.tb-coach-more', { href: '#', text: 'Read more' }), h('span.tb-coach-hint', { text: 'Ctrl+K searches the rules' })),
      h('button.tb-coach-pill', { type: 'button', html: `${ICON.book}<span>Tips</span>`, title: 'Show tips', on: { click: () => setFolded(false) } }));
    el.querySelector('.tb-coach-more').addEventListener('click', (e) => e.preventDefault()); // wiki.js opens it from data-wiki
    if (/Mac|iPhone|iPad/.test(navigator.platform || '')) el.querySelector('.tb-coach-hint').textContent = '⌘K searches the rules';
    root.append(el);
  }

  function setFolded(v) {
    folded = v;
    store.set(FOLD_KEY, v);
    el?.classList.toggle('folded', v);
  }

  function update(state, me) {
    const tip = coachTip(state, me);
    if (!state?.practice || !me) { el?.remove(); el = null; lastId = null; return; }
    if (!el) build();
    el.classList.toggle('folded', folded);
    el.hidden = !tip;
    if (!tip || tip.id === lastId) return;
    lastId = tip.id;
    el.querySelector('.tb-coach-title').textContent = tip.title;
    el.querySelector('.tb-coach-text').innerHTML = rich(tip.text);
    const more = el.querySelector('.tb-coach-more');
    more.hidden = !tip.wiki;
    if (tip.wiki) more.dataset.wiki = tip.wiki; else delete more.dataset.wiki;
    // a new tip: a small nudge (the pill too, when folded)
    el.classList.remove('fresh');
    void el.offsetWidth;
    el.classList.add('fresh');
  }

  function destroy() { el?.remove(); el = null; }
  return { update, destroy };
}
