// The tutorials played on screen, for `npm run smoke` (scripts/smoke.mjs): the Tutorial and every short tutorial, each to
// its win, with the clicks, double-clicks and drags a new player would make on what the table shows. What the server sends
// the page is read to know what is there and when a click has landed; nothing is ever sent for the player.
// Several tables play at once, the short ones going from one to the next by its own button.
import path from 'node:path';
import { LESSONS, lessonById, lessonResult } from '../public/lesson-data.js';
import { nextMove, objects, creaturesOf, castableNow, nameOf } from './tutorial-player.mjs';

export const TUTORIAL_IDS = ['tutorial', ...LESSONS.map((l) => l.id)];
const TABLES = 3; // pages playing short tutorials at the same time, beside the one with the Tutorial
const GAMES = 3; // the Tutorial's games before giving up: its shuffle is picked to be won, so the first should do

// The play that wins each short tutorial (the same ones as in test/lessons.test.js). What follows it, passing and dealing damage, is finish().
const LINES = {
  'first-attack': async (t) => { await t.attack('Grizzly Bears', 'Grizzly Bears'); },
  haste: async (t) => { await t.cast('Monastery Swiftspear'); await t.attack('Monastery Swiftspear'); },
  flying: async (t) => { await t.attack('Wind Drake'); },
  menace: async (t) => { await t.attack('Boggart Brute'); },
  trample: async (t) => { await t.attack('Rampaging Baloths'); },
  blocking: async (t) => { await t.block('Horned Turtle', 'Gray Ogre'); await t.block('Grizzly Bears', 'Grizzly Bears'); await t.press('block'); },
  'first-strike': async (t) => { await t.block('Ash Zealot', 'Grizzly Bears'); await t.press('block'); },
  deathtouch: async (t) => { await t.block('Typhoid Rats', 'Craw Wurm'); await t.press('block'); },
  'the-stack': async (t) => { await t.counter(); },
  burn: async (t) => { await t.cast('Lightning Bolt', t.foe); },
  equipment: async (t) => { await t.equip('Bonesplitter', 'Grizzly Bears'); await t.attack('Grizzly Bears'); },
  aura: async (t) => { await t.cast('Pacifism', t.theirs('Serra Angel')); await t.attack('Grizzly Bears', 'Gray Ogre'); },
  'pump-timing': async (t) => {
    await t.attack('Grizzly Bears', 'Gray Ogre');
    await t.until('the bot blocks', (st) => st.combat?.declared && !st.combat.waiting.length);
    await t.cast('Giant Growth', t.creatures(t.me).find((o) => o.attacking && !o.blocked).uid);
  },
};

// One page at a practice table. `doing` is what it is at, for the message when it can't go on.
class Learner {
  constructor(page) {
    this.trail = []; // the last things done, sent and seen, for that message too
    this.page = page; this.doing = 'starting'; this.faults = []; this.at = 0; // how many states have come in
    page.on('pageerror', (e) => this.faults.push(`page error: ${e.message}`));
    // art and symbols can't be fetched here, and the fixture has no planeswalker for the main screen's picture; anything else on the console is a fault
    page.on('console', (m) => { if (m.type() === 'error' && !/\/(art|symbols|seticons)\/|\/api\/cards\/(random|named)/.test(m.location().url)) this.faults.push(`console: ${m.text()} ${m.location().url}`); });
    page.on('websocket', (ws) => {
      ws.on('framesent', ({ payload }) => { const m = JSON.parse(payload); if (m.type === 'action') this.note(`sent ${m.action.type}`); });
      ws.on('framereceived', ({ payload }) => {
        const m = JSON.parse(payload);
        if (m.type === 'joined') { this.me = m.playerId; this.st = null; }
        if (m.type === 'state') { this.st = m.state; this.at++; this.note(`${this.where()}${m.state.priority?.mine ? ', my window' : ''}`); }
        if (m.type === 'error') this.faults.push(`the server refused it: ${m.message}`);
      });
    });
  }
  get doing() { return this.now; }
  set doing(what) { this.now = what; this.note(what); }
  note(what) { if (this.trail.at(-1) !== what) this.trail.push(what); if (this.trail.length > 14) this.trail.shift(); }

  // ---------- reading the table ----------
  get foe() { return this.st.players.find((p) => p.id !== this.me).id; }
  creatures(pid) { return creaturesOf(this.st, pid); }
  theirs(name) { return this.creatures(this.foe).find((o) => nameOf(this.st, o) === name).uid; }
  find(what, list, name, ok = () => true) {
    const o = list.find((x) => nameOf(this.st, x) === name && ok(x));
    if (!o) throw new Error(`no ${name} ${what}`);
    return o;
  }
  async until(what, ok, ms = 15000) {
    for (const end = Date.now() + ms; ;) {
      if (this.faults.length) throw new Error(this.faults.join('; '));
      if (this.st && ok(this.st)) return;
      if (Date.now() > end) throw new Error(`waited ${ms / 1000} s and never saw: ${what} (${this.where()})`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  where() { const { turn, stack } = { turn: this.st?.turn, stack: this.st?.zones?.stack?.length }; return turn ? `turn ${turn.number}, ${turn.step}, ${stack} on the stack` : 'no game'; }

  // ---------- clicking ----------
  // The card's own spot that nothing covers: cards in a hand and in a pile overlap.
  async card(uid, how = {}) {
    const node = this.page.locator(`.tb-obj[data-uid="${uid}"]`);
    // the spot is looked for again when it can't be pressed: the card beside it may have slid over it since (it moves up as it attacks)
    for (let tries = 1; ; tries++) {
      const position = await this.spot(node);
      if (!position) throw new Error(`${nameOf(this.st, this.st.objects[uid])} is covered: there is nowhere to click it`);
      const at = { position, timeout: tries < 8 ? 2500 : 20000 };
      try {
        if (how.drag) return await node.dragTo(this.page.locator(how.drag), { sourcePosition: position, timeout: at.timeout });
        return await (how.double ? node.dblclick(at) : node.click({ ...at, button: how.button || 'left' }));
      } catch (e) { if (tries >= 8 || !/Timeout/.test(e.message)) throw e; }
    }
  }
  // A point of the card that nothing covers, or null after five seconds without one.
  async spot(node) {
    for (let i = 0; i < 100; i++) {
      const position = await node.evaluate((n) => {
        const r = n.getBoundingClientRect(), at = [0.5, 0.3, 0.7, 0.15, 0.85, 0.05, 0.95];
        for (const y of at) for (const x of at) if (document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.closest('.tb-obj') === n) return { x: r.width * x, y: r.height * y };
        return null;
      });
      if (position) return position;
      await this.page.waitForTimeout(50);
    }
    return null;
  }
  // The big button, when it offers this (combat, attack, block, damage, pass, next).
  async press(mode) {
    this.doing = `pressing the big button to ${mode}`;
    // a window asks its question in the bar over the hand; attacking or blocking with nothing is the quiet button over the big one, or the big one itself when nothing could
    const none = (mode === 'attack' && !this.creatures(this.me).some((o) => o.attacking)) || (mode === 'block' && !this.creatures(this.me).some((o) => o.blocking != null));
    const button = mode === 'pass' ? '.tb-wpass' : none ? `:is(.tb-second, [data-mode="${mode === 'attack' ? 'noattack' : 'noblocks'}"]:not([data-held]))` : `[data-act="primary"][data-mode="${mode}"]:not([data-held])`;
    const before = this.at, windowOf = (st) => (st.priority?.mine ? `${st.turn.number} ${st.turn.step} ${st.zones.stack.length} ${st.priority.uid}` : ''), was = windowOf(this.st);
    await this.page.locator(`${button}:not([disabled]):visible`).click();
    // a pass has landed once that window is no longer mine: a state already on its way would have me press again, and that is To combat by then
    await this.until('the table answering the button', (st) => this.at > before && (mode !== 'pass' || windowOf(st) !== was || st.phase === 'ended'));
  }
  async endTurn() {
    this.doing = 'pressing End turn';
    const before = this.at;
    await this.page.locator('.tb-endturn:not([disabled])').click();
    await this.until('the table answering End turn', () => this.at > before);
  }
  async target(uid) {
    await this.page.locator('.tb-choosebar').waitFor();
    if (this.st.objects[uid]) await this.card(uid); else await this.page.locator(`.tb-plate[data-pid="${uid}"] .tb-portrait`).click();
  }

  // ---------- plays ----------
  async castCard(uid, target = null) {
    const o = this.st.objects[uid], name = nameOf(this.st, o);
    this.doing = `casting ${name}${target ? ` at ${nameOf(this.st, this.st.objects[target]) || 'the bot'}` : ''}`;
    const { legal, min = 1 } = castableNow(this.st, o).targets || { legal: [] };
    await this.card(uid, { double: true });
    if (legal.length > min) await this.target(target); // the only target there is gets picked by itself
    await this.until(`${name} leaving my hand`, (st) => !st.zones.byPlayer[this.me].hand.includes(uid));
  }
  async cast(name, target) {
    await this.castCard(this.find('in my hand', objects(this.st, this.st.zones.byPlayer[this.me].hand), name).uid, target);
    await this.until(`${name} resolving`, (st) => !st.zones.stack.length && !st.priority, 20000);
  }
  async playLand(uid, drag = false) {
    this.doing = `${drag ? 'dragging' : 'double-clicking'} ${nameOf(this.st, this.st.objects[uid])} to play it`;
    if (drag) await this.card(uid, { drag: '.tb-myfield' });
    else await this.card(uid, { double: true });
    await this.until('the land leaving my hand', (st) => !st.zones.byPlayer[this.me].hand.includes(uid)); // (a card that changes zones is a new object)
  }
  async sendIn(o) {
    const attackers = () => this.creatures(this.me).filter((x) => x.attacking).length, before = attackers();
    this.doing = `clicking ${nameOf(this.st, o)} to attack`;
    await this.card(o.uid);
    await this.until(`${nameOf(this.st, o)} attacking`, () => attackers() > before);
  }
  async attack(...names) {
    await this.press('combat');
    await this.until('choosing attackers', (st) => st.turn.step === 'attackers' && st.combat);
    for (const n of names) await this.sendIn(this.find('to attack with', this.creatures(this.me), n, (o) => !o.attacking));
    await this.press('attack');
  }
  async blockWith(uid, attacker) {
    this.doing = `blocking ${nameOf(this.st, this.st.objects[attacker])} with ${nameOf(this.st, this.st.objects[uid])}`;
    await this.card(uid);
    await this.page.locator(`.tb-obj.block-pick[data-uid="${uid}"]`).waitFor();
    await this.card(attacker);
    await this.until('the block', (st) => st.objects[uid].blocking === attacker);
  }
  async block(name, attacker) {
    await this.blockWith(this.find('to block with', this.creatures(this.me), name).uid, this.find('attacking', this.creatures(this.foe), attacker, (o) => o.attacking).uid);
  }
  async counter() {
    this.doing = 'pressing Counter beside the spell';
    const spell = this.st.zones.stack.at(-1);
    await this.page.locator('.tb-window [data-act="counter"]').click();
    await this.until('the spell countered', (st) => !st.zones.stack.includes(spell), 20000);
  }
  async equipTo(uid, target, choices) {
    this.doing = `right-clicking ${nameOf(this.st, this.st.objects[uid])} to equip ${nameOf(this.st, this.st.objects[target])}`;
    await this.card(uid, { button: 'right' });
    await this.page.locator('.pv-actions button', { hasText: 'Equip' }).first().click();
    if (choices > 1) await this.target(target);
    await this.until('it attached', (st) => st.objects[uid].attachedTo === target, 20000);
  }
  async equip(name, creature) { await this.equipTo(this.find('in play', objects(this.st, this.st.zones.battlefield), name).uid, this.find('to equip', this.creatures(this.me), creature).uid, 1); }
  async discard(uids) {
    this.doing = `discarding ${uids.length}`;
    await this.page.locator('[data-act="primary"][data-mode="discard"]').click();
    await this.page.locator('.tb-choosebar').waitFor();
    for (const u of uids) await this.card(u);
    if (uids.length > 1) await this.page.locator('.tb-choosebar button', { hasText: 'Discard' }).click();
    await this.until('the discard', (st) => !st.discard);
  }

  // ---------- a short tutorial ----------
  async lesson(l) {
    this.doing = 'reading the coach';
    await this.until('the lesson on the table', (st) => st.lesson === l.id && st.phase === 'playing');
    const coach = this.page.locator('.tb-coach.lesson');
    await coach.locator('.tb-coach-title', { hasText: l.title }).waitFor();
    await coach.locator('.tb-coach-goal', { hasText: l.goal }).waitFor();
    await coach.locator('.tb-coach-hintbtn').click();
    await coach.locator('.tb-coach-hinttext', { hasText: l.hint.replaceAll('**', '') }).waitFor();
    await LINES[l.id](this);
    await this.finish(l);
    // the win is on the screen: the coach says so, and Victory too when the bot is out (a defending one ends on my turn, the game still going)
    this.doing = 'looking for the win';
    await coach.locator('.tb-coach-title', { hasText: 'Lesson won!' }).waitFor();
    await coach.locator('.tb-coach-text', { hasText: l.takeaway.replaceAll('**', '') }).waitFor();
    if (!l.defend) await this.victory();
  }
  async victory() {
    await this.page.locator('.tb-results .tb-res-title', { hasText: 'Victory' }).waitFor();
    if (await this.page.locator('.tb-res-life', { hasText: 'conceded' }).count()) throw new Error('the results say the bot conceded: it was beaten');
  }
  // Move the game along by the big button, whatever it offers, until the lesson is decided.
  async finish(l) {
    for (const end = Date.now() + 60000; ;) {
      this.doing = 'pressing the big button until it is decided';
      const result = lessonResult(this.st, this.me), before = this.at;
      if (result === 'won') return;
      if (result === 'failed' || Date.now() > end) throw new Error(`${result === 'failed' ? 'lost' : 'never decided'} (${this.where()})`);
      const { type } = nextMove(this.st, this.me) || {};
      const mode = { pass: 'pass', combatDamage: 'damage' }[type];
      if (mode) await this.pressIfOffered(mode); else await this.until('the bot, or the next step', () => this.at > before, 20000);
    }
  }
  // Pass and the like: a window can run out just before the click, and then there is nothing to press.
  async pressIfOffered(mode) {
    const before = this.at;
    try { await this.press(mode); } catch (e) { if (this.at === before || this.faults.length) throw e; }
  }

  // ---------- the Tutorial ----------
  // Through the guide's opening turns as it asks, then a plain game to the end. -> did I win?
  async tutorial() {
    this.doing = 'starting the Tutorial';
    await this.until('the Tutorial on the table', (st) => st.tutorial && st.phase === 'playing');
    const coach = this.page.locator('.tb-coach'), steps = new Set();
    let lands = 0;
    for (const end = Date.now() + 240000; this.st.phase === 'playing';) {
      if (Date.now() > end) throw new Error(`still playing after 4 minutes (${this.where()})`);
      // something to say first ("Let's play", "Got it"): read it and click it away
      const ack = coach.locator('.tb-coach-acts:not([hidden]) button');
      const tip = await this.tip();
      if (tip.ack) { this.doing = `answering “${tip.title}”`; if (tip.step) steps.add(tip.step); await ack.first().click(); await this.page.waitForFunction((t) => document.querySelector('.tb-coach-title')?.textContent !== t, tip.title); continue; }
      const before = this.at, st = this.st, a = nextMove(st, this.me);
      if (!a) { this.doing = 'waiting for the bot'; await this.until('the bot’s next move', (x) => this.at > before || x.phase === 'ended', 20000); continue; }
      // the opening turns: what I am about to click is what the guide has made glow
      if (tip.step && st.turn.active === this.me) { await this.glows(a, tip); steps.add((await this.tip()).step); if (this.at !== before) continue; } // (the table moved on while I looked: think again)
      switch (a.type) {
        case 'move': await this.playLand(a.uid, lands++ === 0); break; // the first by dragging: the guide offers both
        case 'cast': await this.castCard(a.uid, a.targets[0]); break;
        case 'attack': await this.sendIn(st.objects[a.uid]); break;
        case 'block': await this.blockWith(a.uid, a.attacker); break;
        case 'activate': await this.equipTo(a.uid, a.targets[0], a.choices); break;
        case 'discardToHand': await this.discard(a.uids); break;
        case 'endTurn': await this.endTurn(); break;
        default: await this.pressIfOffered({ pass: 'pass', declareAttackers: 'attack', declareBlockers: 'block', combatDamage: 'damage' }[a.type] || (st.turn.step === 'main1' ? 'combat' : 'next'));
      }
    }
    this.doing = 'counting the guide’s steps';
    const missed = [1, 2, 3, 5, 6, 7, 8, 10, 11, 12, 13, 15, 16].filter((n) => !steps.has(n)); // (4 and 9 are the bot's turns, and 14 is there only while there is mana for another creature)
    if (missed.length) throw new Error(`the guide never showed step ${missed.join(', ')}`);
    this.doing = 'looking for the result';
    const won = this.st.winner === this.me;
    if (won) await this.victory(); else await this.page.locator('.tb-results .tb-res-title', { hasText: 'Defeat' }).waitFor();
    await coach.locator('.tb-coach-title', { hasText: won ? 'You won your first game!' : 'Good game' }).waitFor();
    return won;
  }
  tip() {
    return this.page.locator('.tb-coach').evaluate((c) => ({
      title: c.querySelector('.tb-coach-title').textContent,
      step: Number(/^Step (\d+)/.exec(c.querySelector('.tb-coach-count').textContent)?.[1]) || 0,
      ack: !c.querySelector('.tb-coach-acts').hidden && !!c.querySelector('.tb-coach-acts button:only-child'), // (at the end there are two: where to go next)
    }));
  }
  async glows(a, tip) {
    this.doing = `“${tip.title}”: looking for the glow`;
    const what = a.type === 'endTurn' ? '.tb-endturn' : ['move', 'cast', 'attack'].includes(a.type) ? `.tb-obj[data-uid="${a.uid}"]` : '[data-act="primary"], .tb-wpass, .tb-second';
    await this.page.locator(what.split(', ').map((w) => `${w}.tb-guide-glow`).join(', ')).waitFor({ timeout: 3000 }).catch(() => { throw new Error(`the guide says “${tip.title}”, and ${what} doesn't glow`); });
  }
}

// Play them: `ids` from TUTORIAL_IDS. player(name) -> a page on the main screen, logged in; report(name, error or null).
export async function playTutorials({ ids, player, report, shots }) {
  const shoot = (page, name) => shots && page.screenshot({ path: path.join(shots, `tutorial-${name}.png`) }).catch(() => {});
  // one of them, from the click that starts it. Any fault or a step that can't be done is its failure.
  async function play(t, id, title, fn) {
    const began = Date.now();
    let error = null;
    try { await fn(); if (t.faults.length) throw new Error(t.faults.join('; ')); } catch (e) { error = new Error(`(${id}) while ${t.doing}: ${e.message.split('\n').slice(0, 14).join(' ')} [${t.trail.join(' · ')}]`); }
    await shoot(t.page, `${id}${error ? '-FAILED' : ''}`);
    report(title, error, Date.now() - began);
    t.faults.length = 0;
    return !error;
  }
  const learn = async (page) => { await page.locator('#learnBtn').click(); await page.locator('.learn-list').waitFor(); };
  const sit = async (name) => { const page = await player(name); page.setDefaultTimeout(20000); /* four tables share the machine */ const t = new Learner(page); await page.reload(); await learn(page); return t; };
  const home = async (t) => { await t.page.evaluate(() => sessionStorage.removeItem('mtg.game')); await t.page.goto(new URL('/', t.page.url()).href); await learn(t.page); };

  // the server's first shuffle is the one picked for the Tutorial, so the others sit down once it is on the table
  let begun; const first = new Promise((ok) => { begun = ok; });
  async function whole() {
    const t = await sit('tutor');
    await play(t, 'tutorial', 'Tutorial, the whole game', async () => {
      await t.page.locator('.learn-hero [data-tutorial]').click();
      await t.until('the Tutorial on the table', (st) => st.tutorial); begun();
      for (let game = 1; !await t.tutorial(); game++) {
        if (game === GAMES) throw new Error(`lost ${GAMES} games in a row`);
        t.doing = 'starting it again'; const lost = t.st.code;
        await t.page.locator('.tb-results [data-tutorial]').click();
        await t.until('a new game', (st) => st.code !== lost);
      }
      t.doing = 'going back to the main screen';
      await t.page.locator('.tb-results button', { hasText: 'Back to lobby' }).click();
      await learn(t.page); await t.page.locator('.learn-hero.done').waitFor();
    });
    begun(); // even if it never got that far
    await t.page.context().close();
  }
  async function some(name, list) {
    if (ids.includes('tutorial')) await first;
    const t = await sit(name), won = [];
    let onward = false; // the one before was won, and offers this one
    for (const l of list) {
      const ok = await play(t, l.id, `Tutorial: ${l.title}`, async () => {
        t.doing = 'starting it';
        if (onward) await t.page.locator(t.st.phase === 'ended' ? `.tb-results [data-lesson="${l.id}"]` : `.tb-coach-acts [data-lesson="${l.id}"]`).click();
        else { await home(t); await t.page.locator(`.learn-item[data-lesson="${l.id}"]`).click(); }
        await t.lesson(l);
      });
      if (ok) won.push(l.id);
      onward = ok && LESSONS[LESSONS.indexOf(l) + 1] === list[list.indexOf(l) + 1];
    }
    await play(t, `${name}-ticks`, `Tutorials ticked on the Learn page (${won.length})`, async () => {
      t.doing = 'looking for the ticks'; await home(t);
      for (const id of won) await t.page.locator(`.learn-item.done[data-lesson="${id}"]`).waitFor();
    });
    await t.page.context().close();
  }

  const lessons = ids.filter((id) => id !== 'tutorial').map(lessonById), size = Math.ceil(lessons.length / TABLES);
  const jobs = [];
  if (ids.includes('tutorial')) jobs.push(whole());
  for (let i = 0; i * size < lessons.length; i++) jobs.push(some(`learner${i + 1}`, lessons.slice(i * size, (i + 1) * size)));
  await Promise.all(jobs);
}
