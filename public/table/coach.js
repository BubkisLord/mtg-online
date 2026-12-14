// The practice game's coach: a small panel on the table with one tip for what is in front of the
// learner (coach-data.js decides what). Only in a practice game (state.practice). It can be folded to
// a "Tips" pill, kept folded across games; "Read more" opens the rules wiki (wiki.js, via data-wiki).
// In a lesson it shows the goal, a hint on request, and at the end Next lesson / Try again (app.js
// starts those from data-lesson); a won lesson is ticked in the Learn tab.
import { h, esc, store, ICON } from './util.js';
import { coachTip } from './coach-data.js';
import { markLessonDone } from '../lesson-data.js';

const FOLD_KEY = 'mtg.coach.folded';
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

export function mountCoach(root) {
  let el = null;
  let lastId = null;
  let hintFor = null;
  let folded = !!store.get(FOLD_KEY, false);

  function build() {
    el = h('aside.tb-coach', { role: 'status', 'aria-live': 'polite' },
      h('header.tb-coach-head', {},
        h('span.tb-coach-badge', { html: `${ICON.book}<span>Practice</span>` }),
        h('span.tb-coach-title'),
        h('button.tb-coach-fold', { type: 'button', title: 'Hide tips', 'aria-label': 'Hide tips', html: ICON.chevron, on: { click: () => setFolded(true) } })),
      h('p.tb-coach-text'),
      h('p.tb-coach-goal'),
      h('div.tb-coach-hintbox', {}, h('button.tb-coach-hintbtn', { type: 'button', text: 'Show a hint', on: { click: () => showHint(true) } }), h('p.tb-coach-hinttext')),
      h('p.tb-coach-step'),
      h('div.tb-coach-acts'),
      h('footer.tb-coach-foot', {}, h('a.tb-coach-more', { href: '#', text: 'Read more' }), h('span.tb-coach-hint', { text: 'Ctrl+K searches the rules' })),
      h('button.tb-coach-pill', { type: 'button', html: `${ICON.book}<span>Tips</span>`, title: 'Show tips', on: { click: () => setFolded(false) } }));
    el.querySelector('.tb-coach-more').addEventListener('click', (e) => e.preventDefault()); // wiki.js opens it from data-wiki
    if (/Mac|iPhone|iPad/.test(navigator.platform || '')) el.querySelector('.tb-coach-hint').textContent = '⌘K searches the rules';
    root.append(el);
  }

  function showHint(v) {
    el.querySelector('.tb-coach-hintbtn').hidden = v;
    el.querySelector('.tb-coach-hinttext').hidden = !v;
  }

  // The lesson parts: shown or hidden, filled from tip.lesson / tip.step.
  function fillLesson(tip) {
    const L = tip.lesson;
    el.classList.toggle('lesson', !!L);
    el.querySelector('.tb-coach-badge span').textContent = L ? 'Lesson' : 'Practice';
    const goal = el.querySelector('.tb-coach-goal');
    goal.hidden = !(L?.state === 'playing');
    if (L) goal.innerHTML = `<b>Goal:</b> ${esc(L.goal)}`;
    const hint = el.querySelector('.tb-coach-hintbox');
    hint.hidden = !(L?.state === 'playing');
    if (L) {
      el.querySelector('.tb-coach-hinttext').innerHTML = rich(L.hint);
      if (hintFor !== L.id) { hintFor = L.id; showHint(false); }
    }
    const step = el.querySelector('.tb-coach-step');
    step.hidden = !(L?.state === 'playing' && tip.step);
    if (tip.step) step.innerHTML = rich(tip.step);
    const acts = el.querySelector('.tb-coach-acts');
    acts.replaceChildren();
    acts.hidden = !(L && L.state !== 'playing');
    if (!L || L.state === 'playing') return;
    if (L.state === 'won') {
      markLessonDone(L.id);
      if (L.next) acts.append(h('button.tb-coach-btn.primary', { type: 'button', 'data-lesson': L.next.id, text: `Next: ${L.next.title}` }));
      acts.append(h('button.tb-coach-btn', { type: 'button', 'data-lesson': L.id, text: 'Play it again' }));
    } else acts.append(h('button.tb-coach-btn.primary', { type: 'button', 'data-lesson': L.id, text: 'Try again' }));
    acts.append(h('button.tb-coach-btn', { type: 'button', 'data-wiki': 'learn', text: L.state === 'won' && !L.next ? 'All lessons done: back to Learn' : 'All lessons' }));
  }

  function setFolded(v) {
    folded = v;
    store.set(FOLD_KEY, v);
    el?.classList.toggle('folded', v);
  }

  function update(state, me) {
    const tip = coachTip(state, me);
    if (!state?.practice || !me) { el?.remove(); el = null; lastId = null; hintFor = null; return; }
    if (!el) build();
    el.classList.toggle('folded', folded);
    el.hidden = !tip;
    if (!tip || tip.id === lastId) return;
    lastId = tip.id;
    el.querySelector('.tb-coach-title').textContent = tip.title;
    el.querySelector('.tb-coach-text').innerHTML = rich(tip.text);
    fillLesson(tip);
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
