// The practice game's coach: a small panel on the table with one tip for what is in front of the
// learner (coach-data.js decides what), and a glow on the card or button the tip is about. Only in a
// practice game (state.practice). It can be folded to a "Tips" pill, kept folded across games; "Read
// more" opens the rules wiki (wiki.js, via data-wiki).
// In a short tutorial (a lesson) it shows the goal, a hint on request, and at the end Next / Try again
// (app.js starts those from data-lesson); a won one is ticked on the main screen.
// In the Tutorial game (state.tutorial, public/guide-data.js) it walks through the opening turns: a
// step count, and "Got it" on the steps that only explain; its place is kept per game code.
import { h, esc, store, ICON } from './util.js';
import { coachTip } from './coach-data.js';
import { touchWords } from '../touch.js';
import { markLessonDone } from '../lesson-data.js';
import { newProgress, saveProgress, markTutorialGameDone } from '../guide-data.js';

const FOLD_KEY = 'mtg.coach.folded';
const rich = (s) => esc(touchWords(s)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

export function mountCoach(root) {
  let el = null;
  let lastId = null;
  let hintFor = null;
  let folded = !!store.get(FOLD_KEY, false);
  let tucked = false; // a phone: the tip covers the table, so touching the table folds it, until there is something new to read
  let prog = null, progCode = null; // the Tutorial game's progress (guide-data.js)
  let last = { state: null, me: null };
  const leave = () => root.dispatchEvent(new CustomEvent('table:leave', { bubbles: true }));

  const onTouchTable = (e) => {
    if (!el || el.hidden || folded || tucked || !root.classList.contains('tb-small') || el.contains(e.target)) return;
    tucked = true;
    el.classList.add('folded');
  };
  root.addEventListener('pointerdown', onTouchTable, true);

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
      h('footer.tb-coach-foot', {}, h('a.tb-coach-more', { href: '#', text: 'Read more' }), h('span.tb-coach-count')),
      h('button.tb-coach-pill', { type: 'button', html: `${ICON.book}<span>Tips</span>`, title: 'Show tips', on: { click: () => setFolded(false) } }));
    el.querySelector('.tb-coach-more').addEventListener('click', (e) => e.preventDefault()); // wiki.js opens it from data-wiki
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
    el.querySelector('.tb-coach-badge span').textContent = L || tip.guide ? 'Tutorial' : 'Practice';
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
    if (!L) { fillGuide(tip, acts); return; }
    if (L.state === 'playing') return;
    if (L.state === 'won') {
      markLessonDone(L.id);
      if (L.next) acts.append(h('button.tb-coach-btn.primary', { type: 'button', 'data-lesson': L.next.id, text: `Next: ${L.next.title}` }));
      acts.append(h('button.tb-coach-btn', { type: 'button', 'data-lesson': L.id, text: 'Play it again' }));
    } else acts.append(h('button.tb-coach-btn.primary', { type: 'button', 'data-lesson': L.id, text: 'Try again' }));
    acts.append(h('button.tb-coach-btn', { type: 'button', text: 'Main screen', title: 'Back to the main screen and its list of tutorials', on: { click: leave } }));
  }

  // The Tutorial game: "Got it" on a step that only explains, the step count, and what's next at the end.
  function fillGuide(tip, acts) {
    const g = tip.guide;
    el.querySelector('.tb-coach-count').textContent = g?.n ? `Step ${g.n} of ${g.of}` : '';
    if (!g) return;
    if (g.ack) {
      acts.hidden = false;
      acts.append(h('button.tb-coach-btn.primary', { type: 'button', text: g.ack, on: { click: () => { prog?.acked.add(g.step); keep(); lastId = null; update(last.state, last.me); } } }));
    }
    if (tip.end) {
      markTutorialGameDone();
      acts.hidden = false;
      acts.append(h('button.tb-coach-btn.primary', { type: 'button', text: 'Main screen', on: { click: leave } }));
      acts.append(h('button.tb-coach-btn', { type: 'button', 'data-tutorial': '', text: 'Play it again' }));
    }
  }
  function keep() { if (progCode && prog) store.set(`mtg.guide.${progCode}`, saveProgress(prog)); }

  // The glow: on the cards (by uid) or the button (by selector) the tip is about; moved every update,
  // since the table redraws.
  function glow(target) {
    for (const n of root.querySelectorAll('.tb-guide-glow')) n.classList.remove('tb-guide-glow');
    if (!target || folded) return;
    const nodes = target.sel ? [button(target.sel)] : (target.uids || []).map((u) => root.querySelector(`.tb-obj[data-uid="${CSS.escape(u)}"]`));
    for (const n of nodes) if (n && !n.hidden && !n.disabled) n.classList.add('tb-guide-glow');
  }

  // The button a tip means by the big one: Pass while an answer is asked for, and the quiet one beside it while it can't be pressed.
  function button(sel) {
    const big = root.querySelector(sel), shown = (n) => (n && !n.disabled && n.offsetParent ? n : null);
    return shown(big) || (/primary/.test(sel) ? shown(root.querySelector('.tb-wpass')) || shown(root.querySelector('.tb-second')) : null);
  }

  function setFolded(v) {
    folded = v; tucked = false;
    store.set(FOLD_KEY, v);
    el?.classList.toggle('folded', v);
    if (last.state) { lastId = null; update(last.state, last.me); }
  }

  function update(state, me) {
    last = { state, me };
    if (state?.tutorial && state.code !== progCode) { progCode = state.code; prog = newProgress(store.get(`mtg.guide.${progCode}`, null)); }
    const before = prog ? prog.done.size + prog.shown.size : 0;
    const tip = coachTip(state, me, state?.tutorial ? prog : null);
    if (prog && prog.done.size + prog.shown.size !== before) keep();
    if (!state?.practice || !me) { el?.remove(); el = null; lastId = null; hintFor = null; glow(null); return; }
    if (!el) build();
    if (tucked && tip && tip.id !== lastId && (tip.guide || tip.end || (tip.lesson && tip.lesson.state !== 'playing'))) tucked = false;
    el.classList.toggle('folded', folded || tucked);
    el.hidden = !tip;
    glow(tip?.target);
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

  function destroy() { root.removeEventListener('pointerdown', onTouchTable, true); glow(null); el?.remove(); el = null; }
  return { update, destroy };
}
