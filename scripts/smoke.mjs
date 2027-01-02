// `npm run smoke`: the app in a real browser, on a throwaway data folder with the test fixture's cards. Two players
// log in, open every screen, toss the coin and play the first turns of a 1v1 (cast nothing, undo a life change, concede into
// the next game of a match), two more pay, order triggers, answer "always yes" and swap decks after it, one starts a Commander game against a bot, and the Tutorial and every short tutorial are played to their wins (smoke-tutorials.mjs).
// It fails on any page error, server error or step that can't be done. Needs Playwright (`npx playwright install chromium`; the GitHub check installs it).
//   --only tutorials    just the tutorials; or one or more of them by id: --only haste,the-stack (`tutorial` is the whole guided game)
//   --only phone        just the Commander game against a bot, and its table on a phone
//   --only people       just friends, invites, Find a game, reports, recovery codes and deleting an account
//   SMOKE_SHOTS=folder  also saves a picture after each step
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import WebSocket from 'ws';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { oracleFixture, scryCard, deckOf, freePort } from '../test/helpers.js';
import { playTutorials, TUTORIAL_IDS } from './smoke-tutorials.mjs';
import { winnableSeed } from './tutorial-player.mjs';

const at = process.argv.indexOf('--only'), only = at < 0 ? null : String(process.argv[at + 1] || '').split(',').filter(Boolean);
const tutorials = !only || only.includes('tutorials') ? TUTORIAL_IDS : only;
if (only && (!only.length || !only.includes('people') && !only.includes('phone') && tutorials.some((id) => !TUTORIAL_IDS.includes(id)))) { console.error(`--only takes "people", "phone", "tutorials", or any of: ${TUTORIAL_IDS.join(', ')}`); process.exit(2); }

let chromium;
try { ({ chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright')); } catch { console.error('Playwright is missing: npm install --no-save playwright && npx playwright install chromium'); process.exit(2); }

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mtg-smoke-'));
const SHOTS = process.env.SMOKE_SHOTS || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// cards and decks
const leader = scryCard(['Smoke Captain', '{R}', 'Legendary Creature — Human Warrior', 'Haste', '2/2', ['Haste']], 900);
const watchers = [['Smoke Healer', '{1}{G}', 'Creature — Elf Cleric', 'Whenever another creature you control enters, you gain 1 life.', '1/1'], ['Smoke Reader', '{1}{G}', 'Creature — Elf Wizard', 'Whenever another creature you control enters, draw a card.', '1/1'], ['Smoke Looter', '{1}{G}', 'Creature — Elf Rogue', 'Whenever another creature you control enters, you may draw a card. If you do, discard a card.', '1/1']].map((c, i) => scryCard(c, 910 + i));
const riddle = scryCard(['Smoke Riddle', '{R}', 'Sorcery', 'Each player asks a riddle.'], 950); // no script can run this one
const duo = scryCard(['Smoke Duo', '{0}', 'Sorcery', 'Destroy target creature an opponent controls. Put a +1/+1 counter on target creature you control.'], 951);
const index = buildIndex([...oracleFixture(), leader, riddle, duo, ...watchers]);
fs.mkdirSync(paths(DATA).dir, { recursive: true });
fs.writeFileSync(paths(DATA).index, JSON.stringify(index));
fs.mkdirSync(path.join(DATA, 'decks'));
const db = new CardDB(index);
const deck = (id, name, list, opts) => fs.writeFileSync(path.join(DATA, 'decks', `${id}.json`), JSON.stringify({ ...deckOf(db, id, list, opts), name }));
deck('smoke-duel', 'Smoke Duel', { Forest: 20, Mountain: 20, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Gray Ogre': 4, 'Lightning Bolt': 4, 'Giant Growth': 4 });
deck('smoke-triggers', 'Smoke Triggers', { Forest: 42, 'Smoke Duo': 2, 'Smoke Healer': 4, 'Smoke Reader': 4, 'Smoke Looter': 4, 'Grizzly Bears': 4 });
deck('smoke-command', 'Smoke Command', { Mountain: 97, 'Hill Giant': 1, 'Gray Ogre': 1 }, { commander: 'Smoke Captain' });
// a stand-in for the language model that can fill in the deck generator's form
const model = http.createServer((req, res) => { req.resume(); res.end(JSON.stringify({ message: { content: JSON.stringify({ style: 'aggro', colours: ['R'], themes: ['goblins'], favour: ['haste'], avoid: ['defender'], cards: ['Lightning Bolt'], amounts: { creatures: 'more' }, summary: 'Goblins, fast and in numbers.' }) } })); });
await new Promise((ok) => model.listen(0, '127.0.0.1', ok));
model.unref();
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false }, ai: { model: 'stand-in', url: `http://127.0.0.1:${model.address().port}` } }));

const problems = [], servers = [];
// The app on a port of its own. -> its address
async function serve(data, env = {}, args = []) {
  const port = await freePort();
  const server = spawn(process.execPath, [...args, path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_DATA: data, MTG_CONFIG: path.join(DATA, 'config.json'), PORT: port, HOST: '127.0.0.1', LIBRARY_SYNC: '0', PUBLIC_IP: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  servers.push(server);
  // art and symbols can't be fetched here; anything else on stderr is a fault
  server.stderr.on('data', (d) => { const t = String(d).trim(); if (t && !/fetch failed|Could not fetch|art|symbol/i.test(t)) problems.push(`server: ${t.slice(0, 500)}`); });
  await new Promise((ok, no) => { server.stdout.on('data', (d) => /listening/.test(d) && ok()); server.on('exit', () => no(new Error('the server did not start'))); });
  return `http://127.0.0.1:${port}/`;
}
const URL = await serve(DATA, { LOGIN_LIMIT: '60', SIGNUP_LIMIT: '60', QUEUE_TICK: '200' }); // every player here signs up from one address

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined }); // CHROMIUM: use this browser, not Playwright's own
let shown = null, n = 0;
const phoneOnly = !!only?.includes('phone'), PHONE = ['Commander against a bot', 'the same table on a phone'];
async function step(name, fn) {
  if (phoneOnly && !PHONE.includes(name)) return;
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { const why = e.message.split('\n').slice(0, 4).join(' '); problems.push(`${name}: ${why}`); console.log(`FAIL ${name}: ${why}`); }
  if (SHOTS && shown) await shown.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {});
}
async function player(name, url = URL) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(`${name}'s page: ${e.message}`));
  await page.goto(url);
  await page.click('#tabCreate');
  await page.fill('#user', name); await page.fill('#name', name); await page.fill('#pw', `smoke-${name}-1`);
  await page.click('#go');
  await page.waitForSelector('#decksBtn');
  const later = page.locator('button:visible', { hasText: 'Not now' });
  if (await later.count()) await later.first().click();
  return page;
}
// Friends with each other: they see each other's decks, sets and stats.
const befriend = async (a, b, [an, bn]) => { for (const [p, body] of [[a, { ask: bn }], [b, { accept: an }]]) await p.evaluate(async (x) => { const r = await fetch('/api/friends', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }); if (!r.ok) throw new Error(await r.text()); }, body); };
// A choice with many answers, with and without its card beside it: every button is inside the dialog, and the dialog on the screen.
const choiceFits = async (page) => {
  const bad = await page.evaluate(async () => {
    const { makeUI } = await import('/table/ui.js'), out = [];
    const ui = makeUI({ root: document.querySelector('.tb-ui').parentElement, state: { objects: {} } });
    const types = ['Assassin', 'Human', 'Vampire', 'Elf', 'Pirate', 'Berserker', 'Dragon', 'Druid', 'Giant', 'Scientist', 'Shapeshifter', 'Sphinx'];
    for (const card of [null, { name: 'Cover of Darkness', type: 'Enchantment', cost: '{1}{B}', text: 'As it enters, choose a creature type.' }]) {
      const asked = ui.choose('Cover of Darkness: choose a creature type', [...types, 'Another type…'].map((t, i) => ({ label: t, value: t, primary: !i })).concat({ label: 'Cancel', value: null }), { card });
      await new Promise((r) => setTimeout(r, 400));
      const all = document.querySelectorAll('.tb-dialog'), box = all[all.length - 1], b = box.getBoundingClientRect();
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) out.push('the dialog is off the screen');
      for (const x of box.querySelectorAll('.tb-dlg-row button')) { const r = x.getBoundingClientRect(); if (r.left < b.left || r.right > b.right || x.scrollWidth > x.clientWidth + 1) out.push(x.textContent); }
      if (box.scrollWidth > box.clientWidth + 1) out.push('it scrolls sideways');
      box.querySelector('.tb-dlg-row button:last-child').click(); await asked;
    }
    return out;
  });
  if (bad.length) throw new Error(`a long choice at ${page.viewportSize().width} wide: ${bad.join(', ')}`);
};
const button = (page, text) => page.locator('button:visible', { hasText: text }).first();
const keep = (page) => button(page, /^Keep/).click();
// The coin flip of a two-player game: whoever of `pages` won it chooses (a bot chooses for itself). -> the page that chose, or null
const toss = async (pages, choice = 'Play first') => {
  for (let i = 0; i < 80; i++) {
    for (const p of pages) if (await p.locator('.tb-flipopt').count()) { await p.locator('.tb-flipopt', { has: p.getByText(choice, { exact: true }) }).click(); await p.locator('.tb-flipopt').first().waitFor({ state: 'detached' }); return p; }
    if (await button(pages[0], /^Keep/).count()) return null;
    await pages[0].waitForTimeout(100);
  }
  throw new Error('no coin flip, and no opening hand');
};
// Where something is once it has stopped moving: after a resize the cards slide to their new places, and a press aimed at one on its way lands beside it.
// The page must have drawn between two looks: on a busy machine it can stand still for a while and then move.
const settled = async (what) => {
  let was = null, still = 0;
  for (let i = 0; i < 80; i++) {
    const now = await what.boundingBox();
    still = was && now && ['x', 'y', 'width', 'height'].every((k) => Math.abs(now[k] - was[k]) < 0.5) ? still + 1 : 0;
    if (still >= 3) return now;
    was = now;
    await what.page().evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await what.page().waitForTimeout(100);
  }
  throw new Error('it never stopped moving');
};
// The account menu at the top right, and one of the lines in it.
const account = async (page, label) => { await page.click('#whoami'); await page.locator('.menu').getByText(label, { exact: true }).click(); };
// The house rules slide in over the seats: do something in them, then Done.
const houseRules = async (page, fn) => { await page.locator('[data-rules]:visible').first().click(); await settled(page.locator('#rulesPanel')); await fn(); await page.locator('.rules-foot [data-rules-done]').click(); await page.locator('#rulesPanel').waitFor({ state: 'hidden' }); };
// A deck's page: find a card in it, put the cards in another order, and back.
const deckSearch = async (page) => {
  const heads = page.locator('#deckCards h3'), shown = page.locator('#deckCards .deck-pic');
  await heads.filter({ hasText: 'Creatures' }).waitFor();
  await page.fill('#deckFind', 'bears'); await page.waitForFunction(() => document.querySelectorAll('#deckCards .deck-pic').length === 1);
  await page.fill('#deckFind', 'no such card'); await page.getByText('No card in this deck matches that.').waitFor();
  await page.press('#deckFind', 'Escape'); await shown.nth(3).waitFor();
  await page.selectOption('#deckSort', 'colour'); await heads.filter({ hasText: 'Green' }).waitFor();
  await page.selectOption('#deckSort', 'type'); await heads.filter({ hasText: 'Lands' }).waitFor();
};
const home = async (page) => { await page.goto(URL); await page.waitForSelector('#decksBtn:visible'); };
// the whole table fits its panel: nothing on the right rail sticks out past the window
const railFits = async (page) => {
  const over = await page.locator('.tb-rail').evaluate((rail) => { const edge = rail.getBoundingClientRect().right - parseFloat(getComputedStyle(rail).paddingRight); return [...rail.querySelectorAll('.tb-pile:not([hidden]), .tb-tool:not([hidden]), .tb-actbtn:not([hidden]), .tb-iconbtn')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.right > edge + 0.5 || r.bottom > innerHeight + 0.5); }).map((x) => x.title || x.className); });
  const under = await page.locator('.tb-railhead').evaluate((head) => { const code = document.createRange(); code.selectNodeContents(head.querySelector('.tb-tablename')); return code.getBoundingClientRect().right > head.querySelector('.tb-iconbtn').getBoundingClientRect().left; });
  if (under) throw new Error('the table code runs under the buttons beside it');
  if (over.length) throw new Error(`sticks out of the right-hand panel: ${over.join('; ')}`);
};

// Every plate's own parts keep clear of each other, names are whole, and my plate keeps clear of the phase ladder.
// (A resize is laid out over the next frames, so an overlap counts once it has stayed for three seconds.)
const platesClear = async (page, size) => {
  let bad = [];
  for (let i = 0; i < 12; i++) { bad = await overlaps(page); if (!bad.length) return; await page.waitForTimeout(250); }
  throw new Error(`${size} players: ${bad.join('; ')}`);
};
const overlaps = (page) => page.locator('.tb-root, .tb').first().evaluate(() => {
    const out = [], box = (e) => e.getBoundingClientRect(), shown = (e) => e && box(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
    const hit = (a, b) => { const x = box(a), y = box(b); return Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1; };
    for (const plate of document.querySelectorAll('.tb-plate')) {
      const who = plate.querySelector('.tb-pn')?.textContent, parts = ['.tb-portrait', '.tb-life-n', '.tb-pname', '.tb-handbacks', '.tb-minipiles', '.tb-chips', '.tb-mana'].map((s) => [s, plate.querySelector(s)]).filter(([, e]) => shown(e));
      parts.forEach(([s, e], i) => { for (const [t, f] of parts.slice(i + 1)) if (hit(e, f)) out.push(`${who}: ${s} over ${t}`); const p = box(plate), r = box(e); if (r.left < p.left - 1 || r.right > p.right + 1) out.push(`${who}: ${s} sticks out`); });
      const pn = plate.querySelector('.tb-pn'), nm = plate.querySelector('.tb-pname');
      for (const e of [pn, nm]) if (shown(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${who}: the name is cut off`);
    }
    const mine = document.querySelector('.tb-plate.mine');
    for (const e of document.querySelectorAll('.tb-ladder .tb-step, .tb-ladder button, .tb-ladfor')) if (shown(e) && hit(mine, e)) out.push(`my plate covers ${e.textContent.trim()}`);
    const plates = [...document.querySelectorAll('.tb-plate')];
    plates.forEach((a, i) => { for (const b of plates.slice(i + 1)) if (hit(a, b)) out.push('two plates overlap'); });
    return [...new Set(out)];
  });
// A second connection for a player in the browser: for what takes many clicks on screen.
const line = async (page) => {
  const [token, code] = await page.evaluate(() => [sessionStorage.getItem('mtg.auth'), sessionStorage.getItem('mtg.game')]);
  const ws = new WebSocket(URL.replace('http', 'ws'), ['mtg', `auth.${token}`]);
  let state = null;
  ws.on('message', (m) => { const x = JSON.parse(m); if (x.type === 'state') state = x.state; });
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); });
  const seat = await page.evaluate((c) => JSON.parse(localStorage.getItem('mtg.seats'))[c]?.token, code);
  ws.send(JSON.stringify({ type: 'join', code, token: seat }));
  for (let i = 0; i < 40 && !state; i++) await new Promise((ok) => setTimeout(ok, 100));
  return { act: (action) => ws.send(JSON.stringify({ type: 'action', action })), get state() { return state; }, close: () => ws.close() };
};

// The tutorials, on a server of their own: its bots don't dawdle, and its first shuffle is one the Tutorial can be won from.
async function playThemAll() {
  for (const c of browser.contexts()) await c.close(); // the tables played so far would go on drawing, and slow these down
  shown = null;
  const data = path.join(DATA, 'tutorials');
  fs.mkdirSync(paths(data).dir, { recursive: true });
  fs.copyFileSync(paths(DATA).index, paths(data).index);
  const { seed, turn } = tutorials.includes('tutorial') ? winnableSeed(db, 34) : { seed: 1 };
  if (turn) console.log(`     (the Tutorial's shuffle: seed ${seed}, won on turn ${turn} when played on the engine)`);
  const seeded = `import { seedRandom } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'server/game/util.js')).href)}; seedRandom(${seed});`;
  const url = await serve(data, { BOT_PACE: '0.1' }, ['--import', `data:text/javascript,${encodeURIComponent(seeded)}`]);
  await playTutorials({ ids: tutorials, shots: SHOTS, player: (name) => player(name, url), report: (name, error, ms) => { if (error) problems.push(`${name} ${error.message}`); console.log(`${error ? 'FAIL' : 'ok  '} ${name} (${(ms / 1000).toFixed(1)} s)`); } });
}

// Strangers: a friend request, an invitation, a public table, Find a game, a report the host reads, and a recovery code. `ann` is the host.
async function people(ann) {
  let jo, kim, lou;
  await step('friends, invites and a public table', async () => {
    jo = shown = await player('jo'); kim = await player('kim'); lou = await player('lou');
    await jo.click('#friendsAdd'); await jo.fill('#askName', 'kim'); await button(jo, 'Send request').click();
    await kim.locator('#friendsBody [data-act=accept]').click(); // it arrives by itself
    await jo.locator('#friendsBody [data-person=kim]').waitFor(); await jo.locator('#friendsBody', { hasText: 'Online' }).waitFor();
    if (SHOTS) { await kim.waitForTimeout(500); await kim.screenshot({ path: path.join(SHOTS, 'tavern-friends.png'), fullPage: true }); }
    await button(jo, 'Create a table').click(); await jo.waitForSelector('#waiting:not(.hidden)');
    const code = await jo.locator('#waitCode').innerText();
    if (await lou.locator(`.table-row[title*="${code}"]`).count()) throw new Error('a stranger sees a private table');
    await jo.click('#inviteFriends'); await jo.locator('[data-invite=kim]').click(); await jo.locator('dialog [data-close]:visible').last().click();
    await kim.locator('#inviteBar [data-go]').click(); await kim.waitForSelector('#waiting:not(.hidden)');
    await houseRules(jo, async () => { await jo.locator('label.switch:has([data-opt=visibility])').click(); await jo.selectOption('#tcPick', '120'); });
    await kim.locator('#rulesLine', { hasText: '2 minute' }).waitFor(); await home(lou);
    await lou.locator(`.table-row[title*="${code}"]`).waitFor();
    if (SHOTS) await jo.screenshot({ path: path.join(SHOTS, 'waiting-public.png'), fullPage: true });
    await kim.locator('[data-player=jo]').click(); await kim.locator('.player-dlg', { hasText: 'friend' }).waitFor(); await kim.keyboard.press('Escape');
    for (const p of [jo, kim]) { await p.evaluate(() => sessionStorage.removeItem('mtg.game')); await home(p); }
  });
  await step('find a game, then report a player', async () => {
    shown = lou;
    for (const p of [lou, kim]) {
      await p.click('#findBtn'); await p.locator('#findDeck [data-deck=smoke-duel]').click(); await p.locator('.find-dlg [data-go]').click();
      if (p === lou) { await lou.locator('#queueBar', { hasText: 'Looking for an opponent' }).waitFor(); if (SHOTS) await lou.screenshot({ path: path.join(SHOTS, 'queue.png') }); }
    }
    await toss([lou, kim]); for (const p of [lou, kim]) await keep(p);
    await lou.locator('.tb-mulligan').waitFor({ state: 'detached' });
    await lou.locator('.tb-ladhead .tb-clock', { hasText: /\d:\d\d/ }).waitFor(); // the turn clock
    if (SHOTS) await lou.screenshot({ path: path.join(SHOTS, 'turn-clock.png') });
    if (await lou.locator('#queueBar').count()) throw new Error('still looking for a game');
    await lou.locator('[aria-label="Table menu"]').click(); await button(lou, 'Players and friends').click();
    await lou.locator('[data-do=report]').click(); await lou.locator('#reportForm input[value=stalling]').check(); await button(lou, 'Send report').click();
    await lou.getByText('Report sent').waitFor();
    await ann.keyboard.press('Escape'); await home(ann); await account(ann, 'Settings'); await ann.locator('[data-tab=moderation]').click();
    await ann.locator('.mod-report', { hasText: 'Stalling' }).waitFor(); if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'moderation.png') });
    await ann.locator('[data-settle]').click(); await ann.getByText('Nothing to look at').waitFor(); await ann.keyboard.press('Escape');
  });
  await step('a recovery code, and a deleted account', async () => {
    shown = jo;
    await account(jo, 'Save a recovery code');
    await jo.locator('label.switch:has(#showPrivate)').click(); await jo.waitForFunction(async () => (await (await fetch('/api/friends')).json()).showPrivate);
    await jo.click('[data-opens=recoveryForm]'); await jo.fill('#pwRec', 'smoke-jo-1'); await jo.locator('#recoveryForm [type=submit]').click();
    const code = await jo.locator('#recoveryForm .acct-temp').innerText();
    if (SHOTS) await jo.screenshot({ path: path.join(SHOTS, 'account-new.png') });
    await jo.setViewportSize({ width: 390, height: 844 }); await jo.waitForTimeout(300); // a phone: the sections go on top, and leave the page its width
    const wide = (await jo.locator('#setPane').boundingBox()).width, room = (await jo.locator('.settings-dlg').boundingBox()).width;
    if (room - wide > 24 || wide > room + 1) throw new Error(`Settings don’t fit a phone: ${wide} of ${room}`);
    if (SHOTS) await jo.screenshot({ path: path.join(SHOTS, 'account-phone.png') });
    await jo.setViewportSize({ width: 1440, height: 810 });
    const tab = shown = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage(); tab.setDefaultTimeout(8000);
    await tab.goto(`${URL}login.html`);
    // the fan there: real cards with art, and a click or a right-click opens one
    await tab.route(/\/art\//, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="626" height="457"/>' }));
    await tab.reload(); await tab.locator('.login-side .card-fan .cf-art img').nth(4).waitFor();
    for (const button of ['left', 'right']) { await tab.locator('.login-side .card-fan > *').last().click({ button }); await tab.locator('.pv-panel .pv-cardholder', { hasText: 'Murder' }).waitFor(); await tab.keyboard.press('Escape'); await tab.locator('.pv-layer .pv-panel').waitFor({ state: 'detached' }); }
    await tab.click('#forgot');
    await tab.fill('#user', 'jo'); await tab.fill('#code', code); await tab.fill('#pw', 'smoke-jo-2');
    if (SHOTS) await tab.screenshot({ path: path.join(SHOTS, 'login-recover.png') });
    await tab.click('#go'); await tab.waitForSelector('#decksBtn'); await jo.waitForURL(/login/);
    await account(tab, 'Settings'); await tab.locator('[data-tab=account]').click();
    await tab.click('[data-opens=deleteForm]'); await tab.fill('#pwDel', 'smoke-jo-2'); const del = tab.locator('#deleteForm button[type=submit]'); await del.click(); await del.click();
    await tab.waitForURL(/login/);
    await home(kim).catch(() => {});
  });
}

smoke: try {
  if (only?.includes('people')) { await people(await player('ann')); break smoke; }
  if (only && !phoneOnly) { await playThemAll(); break smoke; }
  let ann, bob;
  await step('log in', async () => { ann = shown = await player('ann'); bob = await player('bob'); await befriend(ann, bob, ['ann', 'bob']); });
  await step('deck library', async () => { await ann.click('#decksBtn'); await ann.locator('.lib-none').waitFor(); await ann.click('#libTab-ready'); await ann.getByText('Smoke Duel').first().waitFor(); });
  await step('a deck’s three-dot menu', async () => {
    const dots = (name) => ann.locator('.deck-cell', { hasText: name }).locator('.deck-dots'), pick = (label) => ann.locator('.menu').getByText(label, { exact: true }).click();
    const inLibrary = async (what) => { await ann.locator('.menu').waitFor({ state: 'detached' }); if (!(await ann.locator('#decks').isVisible())) throw new Error(`${what} left the library`); };
    await dots('Smoke Triggers').click(); await ann.keyboard.press('Escape'); await inLibrary('Esc');
    await dots('Smoke Triggers').click(); const tile = await ann.locator('.deck-tile', { hasText: 'Smoke Duel' }).boundingBox();
    await ann.mouse.click(tile.x + 20, tile.y + tile.height - 20); await inLibrary('a click beside the menu');
    await dots('Smoke Triggers').click(); await pick('Clone'); await ann.click('#libTab-yours');
    await dots('Smoke Triggers (copy)').focus(); await ann.keyboard.press('Enter'); await ann.locator('.menu [data-act=rename]:focus').waitFor(); await ann.keyboard.press('Enter');
    await ann.fill('#renName', 'My Healers'); await ann.keyboard.press('Enter');
    await dots('My Healers').click();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'deck-menu.png') });
    await pick('Customise'); await ann.locator('.customise-dlg', { hasText: 'My Healers' }).waitFor();
    await ann.locator('.cz-tabs').getByRole('tab', { name: 'Sleeves' }).click();
    // the card back: a design, colours, an uploaded SVG for the logo (its white background cut out), then the default for every deck
    const part = (t) => ann.locator('.be-tabs').getByRole('tab', { name: t }).click(), snap = async (n) => { if (SHOTS) { await ann.waitForTimeout(500); await ann.screenshot({ path: path.join(SHOTS, `back-${n}.png`) }); } };
    await ann.click('[data-sleeve=royal]'); await ann.locator('[data-sleeve=royal].on').waitFor(); await snap('ready');
    await part('Design'); await ann.click('[data-v=deco]'); await snap('design');
    await part('Colours'); await ann.locator('.be-palette', { hasText: 'Creed' }).click(); await snap('colours');
    await part('Logo');
    await ann.setInputFiles('[data-file=logo]', { name: 'blade.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.k{fill:#111}</style><rect width="100" height="100" fill="#fff"/><path class="k" d="M50 6C58 34 74 62 92 86 80 80 70 77 62 76L50 48 38 76C30 77 20 80 8 86 26 62 42 34 50 6ZM30 88Q50 80 70 88 50 96 30 88Z"/></svg>') });
    await ann.locator('.be-logo.on[data-v^="u:"]').waitFor(); await ann.locator('[data-k=ink][data-v=trim].on').waitFor();
    await ann.click('[data-k=plate][data-v=shield]'); await ann.locator('[data-num=size]').fill('40'); await snap('logo');
    await part('Finish'); await ann.click('[data-v=stars]'); await snap('finish');
    const wait = ann.waitForResponse((r) => r.url().endsWith('/api/me/sleeve')); await ann.click('[data-default]'); await wait;
    // card art: picking a card leaves the list where it was scrolled to
    await ann.locator('.cz-tabs').getByRole('tab', { name: 'Card art' }).click(); await ann.locator('.cz-list').evaluate((e) => { e.style.maxHeight = '40px'; e.scrollTop = 30; });
    const was = await ann.locator('.cz-list').evaluate((e) => e.scrollTop); await ann.locator('.cz-list button').last().evaluate((b) => b.click()); await ann.locator('.cz-list button.on').last().waitFor();
    const stays = await ann.locator('.cz-list').evaluate((e) => [e.scrollTop, e.lastElementChild.classList.contains('on')]); if (!was || stays[0] !== was || !stays[1]) throw new Error(`the card art list went from ${was} to ${stays}`);
    await ann.keyboard.press('Escape'); await ann.locator('.customise-dlg').waitFor({ state: 'detached' });
    await dots('My Healers').click(); await pick('Export');
    const list = await ann.locator('dialog textarea').inputValue();
    if (!/^Deck\n/.test(list) || !list.includes('4 Smoke Healer') || !list.includes('42 Forest')) throw new Error(`exported ${list.slice(0, 80)}`);
    await ann.keyboard.press('Escape');
    await dots('My Healers').click(); await pick('Delete'); await ann.locator('dialog', { hasText: 'for good' }).getByText('Keep it').click();
    await dots('My Healers').click(); await pick('Delete'); await ann.locator('dialog [data-ok]').click();
    await dots('My Healers').waitFor({ state: 'detached' }); await ann.click('#libTab-ready'); await dots('Smoke Triggers').waitFor();
  });
  await step('card text in a dialog', async () => { // dialogs give their paragraphs light text; a card's rules stay dark ink
    const ink = await ann.evaluate(() => {
      const box = document.createElement('div');
      box.className = 'dlg-body';
      box.innerHTML = '<div class="mtg-card"><div class="cf-text"><div class="cf-rules"><p>Flying</p></div></div></div>';
      document.body.append(box);
      const colour = getComputedStyle(box.querySelector('p')).color;
      box.remove();
      return colour;
    });
    if (ink !== 'rgb(21, 18, 15)') throw new Error(`rules text is ${ink}`);
  });
  await step('a deck’s page, and the deckbuilder', async () => { await ann.locator('.deck-tile', { hasText: 'Smoke Duel' }).click(); await ann.locator('#deck h1', { hasText: 'Smoke Duel' }).waitFor(); await deckSearch(ann); await ann.locator('#deck .mtg-card').first().waitFor(); if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'deck-page.png') }); await ann.click('[data-do=copy]'); await ann.click('[data-do=edit]'); /* a ready-made deck is changed as a copy of your own */ await ann.fill('#bq', 'bears'); await ann.locator('#bResults .mtg-card').first().waitFor();
    // Enter searches, and adds nothing
    const list = async () => (await ann.locator('.card-line').allInnerTexts()).join('|'), was = await list(), asked = ann.waitForResponse(/\/api\/cards\?q=/);
    await ann.press('#bq', 'Enter'); await asked; await ann.waitForTimeout(200); if (!was || await list() !== was) throw new Error('Enter in the card search changed the deck'); });
  await step('collection', async () => {
    await ann.locator('[data-owned]').click(); await ann.locator('.col-dlg').waitFor(); await ann.keyboard.press('Escape'); // nothing imported yet: it opens the import
    await ann.click('#bBack'); await ann.click('#decksBtn'); await ann.click('#libTab-collection'); await ann.click('#colImport');
    await ann.locator('#colFile').setInputFiles({ name: 'cards.csv', mimeType: 'text/csv', buffer: Buffer.from('Count,Name\n4,Grizzly Bears\n1,"Lightning Bolt"\n2,No Such Card\n') });
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'collection-file.png') });
    await ann.click('#colGo');
    await ann.locator('.col-dlg .unknown-list', { hasText: 'No Such Card' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'collection-unknown.png') });
    await ann.click('#colAnyway');
    const bolt = ann.locator('[data-own]', { hasText: 'Lightning Bolt' });
    await bolt.locator('[data-step="1"]').click(); await bolt.locator('[data-step="1"]').click();
    await bolt.locator('b', { hasText: '3' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'collection-cards.png') });
    await ann.click('#libTab-yours'); await ann.locator('.deck-tile', { hasText: 'Smoke Duel' }).click(); await ann.click('[data-do=edit]'); await ann.click('#bChecks');
    await ann.locator('#bStats', { hasText: 'You own 47 of 60 cards' }).waitFor(); await ann.locator('.missing summary').click(); await ann.click('#bChecks');
    await ann.locator('.card-line', { hasText: 'Lightning Bolt' }).locator('.short', { hasText: 'own 3' }).waitFor();
    await ann.fill('#bq', ''); await ann.locator('[data-owned]').click();
    await ann.locator('#bResults .own-n', { hasText: 'Own 4' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'collection-owned.png') });
  });
  await step('decks you own', async () => { await ann.click('#bBack'); await ann.click('#decksBtn'); await ann.click('#libTab-ready'); await ann.locator('[data-deck=smoke-duel]', { hasText: '47 of 60 owned' }).waitFor(); if (SHOTS) await ann.waitForTimeout(500);
    await ann.setViewportSize({ width: 1100, height: 700 }); // everything stays on screen
    const out = await ann.evaluate(() => [...document.querySelectorAll('#topbar button, #decks button, #decks input, #decks select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.id || e.textContent.trim().slice(0, 20)));
    if (out.length) throw new Error(`the library is too wide for a small window: ${out.slice(0, 5).join('; ')}`);
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'library-small.png') });
    await ann.setViewportSize({ width: 1440, height: 810 }); });
  await step('generate a deck', async () => {
    await ann.locator('#libGenerate').click();
    await ann.fill('#genText', 'fast goblins'); await ann.click('#genAsk');
    await ann.locator('#genSaid', { hasText: 'Goblins, fast' }).waitFor();
    if (await ann.inputValue('#genTheme') !== 'goblins') throw new Error('the description did not fill in the theme');
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'generate-form.png') });
    await ann.click('#genGo');
    await ann.locator('.gen-bar').waitFor();
    await ann.locator('#bCount', { hasText: '60' }).waitFor();
    const spells = () => ann.locator('.card-line:has([data-lock])').evaluateAll((l) => l.map((x) => `${x.querySelector('.qty b').textContent} ${x.querySelector('.nm').textContent}`));
    const first = await spells();
    await ann.locator('[data-lock]').first().click();
    await ann.locator('[data-reroll]').click(); await ann.locator('[data-genback]').waitFor();
    const second = await spells();
    if (!second.includes(first[0])) throw new Error(`the locked ${first[0]} went`);
    if (String(second) === String(first)) throw new Error('the reroll changed nothing');
    if (SHOTS) { await ann.waitForTimeout(400); await ann.screenshot({ path: path.join(SHOTS, 'generate-deck.png') }); }
    await ann.locator('[data-genback]').click(); await ann.locator('[data-genback]').waitFor({ state: 'detached' });
    if (String(await spells()) !== String(first)) throw new Error('Undo did not bring the first deck back');
    await ann.locator('[data-regen]').click(); await ann.locator('dialog [data-format=commander]').click(); await ann.fill('#genCmd', 'smoke');
    await ann.locator('[data-cmd]', { hasText: 'Smoke Captain' }).last().click();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'generate-commander.png') });
    await ann.keyboard.press('Escape'); await ann.locator('dialog[open]').waitFor({ state: 'detached' });
    await ann.click('#bSave'); await ann.locator('#bSaved', { hasText: 'Saved' }).waitFor();
  });
  await step('rules wiki', async () => { await home(ann); await ann.keyboard.press('Control+k'); await ann.getByText('What do you want to look up?').waitFor();
    await ann.fill('.wk-q', 'trample'); await ann.keyboard.press('Enter'); await ann.locator('.wk-main h1', { hasText: 'Trample' }).waitFor(); await ann.locator('.wk-aside [data-lesson=trample]').waitFor();
    await ann.fill('.wk-q', ''); await ann.locator('.wk-cat', { hasText: 'Guides' }).click(); await ann.locator('[data-open="tutorial:app"]').click(); await ann.locator('[data-wk=next]').click(); await ann.locator('.wk-pageno', { hasText: '2 of' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'wiki.png') });
    await ann.click('#decksBtn'); await ann.locator('.wk').waitFor({ state: 'detached' }); await ann.locator('#decks:not(.hidden)').waitFor(); await ann.locator('#decksBtn[aria-current=page]').waitFor(); }); // the top bar closes it
  await step('card editor', async () => { // a set, a card with art, an edit, a name that is taken, the deckbuilder, and a table to try it at
    await ann.click('#editorBtn'); await ann.click('#eFirst'); await ann.fill('#nsName', 'Smoke Signals'); await ann.click('#nsGo');
    await ann.fill('#f-name', 'Lightning Bolt'); await ann.click('#eType'); await ann.click('[data-type=Creature]'); await ann.click('[data-type=Instant]'); await ann.keyboard.press('Escape');
    await ann.locator('#eRuns .ed-error', { hasText: 'is a real card' }).waitFor();
    await ann.fill('#f-name', 'Smoke Puff'); await ann.fill('#f-cost', 'r'); await ann.fill('#f-text', 'Smoke Puff deals 2 damage to any target.\nWave your arms.');
    await ann.locator('#eRuns li', { hasText: 'Wave your arms.' }).locator('.tag', { hasText: 'By hand' }).waitFor();
    const png = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#7a4' } }).png().toBuffer();
    await ann.setInputFiles('#eArt', { name: 'puff.png', mimeType: 'image/png', buffer: png });
    await ann.locator('.crop-box img').waitFor(); if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'editor-crop.png') });
    await ann.click('#cropGo'); await ann.locator('.crop-box').waitFor({ state: 'detached' });
    await ann.click('#eSave'); await ann.locator('.ed-row.on', { hasText: 'Smoke Puff' }).waitFor();
    await ann.waitForFunction(() => { const i = document.querySelector('#eCard .cf-art img'); return i?.src.includes('/sets/') && i.naturalWidth > 0; }); // the saved art, from the server
    await ann.fill('#f-text', 'Smoke Puff deals 2 damage to any target.'); await ann.locator('.ed-status', { hasText: 'The table understands all of it' }).waitFor();
    await ann.click('#eRule'); await ann.selectOption('[data-r=what]', 'gain'); await ann.fill('[data-r=n]', '3'); await ann.locator('.ed-says', { hasText: 'You gain 3 life.' }).waitFor(); // a rule from the menus
    if (SHOTS) { await ann.waitForTimeout(400); await ann.screenshot({ path: path.join(SHOTS, 'editor-rule.png') }); }
    await ann.click('#rbGo'); await ann.locator('#eRuns li.auto', { hasText: 'You gain 3 life.' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'editor.png') });
    await ann.click('#eTry'); await ann.locator('.tb-obj[data-zone=hand]').nth(1).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'editor-try.png') });
    await ann.locator('.tb-railhead button').last().click(); await ann.getByText(/^Leave/).first().click();
    await ann.locator('.ed-row.on', { hasText: 'Smoke Puff' }).waitFor(); // back at the card
    await ann.click('#decksBtn'); await ann.click('#libNew'); await ann.fill('#bq', 'is:custom'); await ann.locator('#bResults .mtg-card', { hasText: 'Smoke Puff' }).waitFor();
    await home(ann);
  });
  await step('reviews', async () => { // a deck with a custom card: sent, sent back, changed, approved; and what a table says meanwhile
    const bea = await player('bea'); await befriend(ann, bea, ['ann', 'bea']);
    const api = (page, method, url, body) => page.evaluate(async ([m, u, b]) => (await fetch(`/api/${u}`, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) })).json(), [method, url, body]);
    const land = (await api(ann, 'GET', 'cards/named?name=Mountain')).id;
    const deck = await api(ann, 'POST', 'decks', { name: 'Smoke and Fire', format: 'constructed', main: [{ card: 'smoke-signals/smoke-puff', qty: 4 }, { card: land, qty: 56 }] });
    if (!deck.id) throw new Error(JSON.stringify(deck));
    await home(ann); await ann.click('#editorBtn'); await ann.click('[data-work=reviews]:visible'); await ann.click('#rSend');
    await bea.locator('#reviewsCount', { hasText: '1' }).waitFor(); await bea.click('#editorBtn'); // with a deck waiting, Workshop opens on it
   
    await bea.locator('[data-say]').click(); await bea.fill('.rv-say textarea', 'Two for one mana?'); await bea.keyboard.press('Enter');
    await bea.locator('.rv-one .rv-talk li').waitFor(); await bea.click('#rChanges');
    await ann.locator('.rv-head .tag', { hasText: 'Changes asked for' }).waitFor();
    await api(ann, 'PUT', 'sets/smoke-signals/cards/smoke-puff', { card: { name: 'Smoke Puff', cost: '1R', type: 'Instant', text: 'Smoke Puff deals 2 damage to any target.' } });
    await bea.locator('.rv-card.new', { hasText: 'Smoke Puff' }).waitFor(); if (SHOTS) await bea.screenshot({ path: path.join(SHOTS, 'reviews.png') });
    await home(ann); if (SHOTS) { await ann.waitForTimeout(500); await ann.screenshot({ path: path.join(SHOTS, 'play.png') }); }
    await ann.click('#buildBtn'); await ann.locator('#builder #bResults .mtg-card').first().waitFor(); await ann.click('#bBack'); // an empty deck, and back to Play
    await ann.click('#createBtn'); await ann.locator('.deck-pic-btn', { hasText: 'Smoke and Fire' }).click();
    const code = (await ann.locator('#waitCode').textContent()).trim();
    await bea.click('#playBtn'); await bea.fill('#code', code); await bea.locator('#waiting:not(.hidden)').waitFor();
    await ann.locator('#waitStatus', { hasText: 'Your deck isn’t approved' }).waitFor();
    await houseRules(ann, () => ann.locator('label.switch:has([data-opt=approvedOnly])').click()); await ann.locator('#allowBox').click(); await bea.locator('#allowBox').click();
    await ann.waitForFunction(() => document.querySelector('#allowUnapproved').checked);
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'unapproved.png') });
    await bea.click('#waitLeave'); await bea.click('#editorBtn'); await bea.click('#rYes');
    await bea.locator('.rv-who li', { hasText: 'You' }).and(bea.locator('.approve')).waitFor(); await bea.locator('.rv-head .tag', { hasText: 'In review 1/2' }).waitFor(); // bob hasn’t answered
    await ann.click('#waitLeave'); await home(ann); await bea.close();
  });
  await step('settings, closed and reopened at once', async () => {
    await ann.evaluate(() => { const go = () => dispatchEvent(new Event('mtg:open-settings')); go(); document.querySelector('.settings-dlg[open] [data-close]').click(); go(); });
    await ann.waitForTimeout(100); await ann.locator('.settings-dlg[open] [data-close]').click(); await ann.locator('.settings-dlg').waitFor({ state: 'detached' });
  });
  await step('settings', async () => { await account(ann, 'Settings'); await ann.getByRole('tab', { name: 'Sound' }).click(); await ann.locator('[data-test-sound=cast]').click(); await ann.waitForFunction(() => window.Sound.recent.includes('cast')); if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'settings-sound.png') }); await ann.locator('dialog[open]').waitFor(); await ann.keyboard.press('Escape'); await ann.locator('dialog[open]').waitFor({ state: 'detached' }); });
  await step('waiting room', async () => {
    await button(ann, 'Create a table').click();
    await ann.waitForSelector('#waiting:not(.hidden)');
    await houseRules(ann, () => ann.locator('label.switch:has([data-opt=bestOf])').click());
    await bob.goto(`${URL}?game=${await ann.locator('#waitCode').innerText()}`);
    for (const p of [ann, bob]) { await p.locator('[data-deck=smoke-duel]').click(); await p.locator('#readyBtn:not([disabled])').click(); }
    await ann.locator('#startBtn:not([disabled])').click();
  });
  await step('the coin flip', async () => {
    for (const p of [ann, bob]) await p.locator('.tb-flip').waitFor();
    const won = await ann.locator('.tb-flipopt').count() ? ann : bob, other = won === ann ? bob : ann;
    shown = won;
    if (await won.locator('.tb-flipopt').count() !== 2 || await other.locator('.tb-flipopt').count()) throw new Error('not exactly one of them may choose');
    await other.getByText('is choosing who goes first').waitFor();
    for (const key of ['Escape', 'Space']) await won.keyboard.press(key); // neither answers it, or takes it away
    await won.waitForTimeout(300);
    if (await won.locator('.tb-flipopt').count() !== 2) throw new Error('Escape or Space closed the coin flip');
    if (SHOTS) { await won.screenshot({ path: path.join(SHOTS, 'flip-won.png') }); await other.screenshot({ path: path.join(SHOTS, 'flip-lost.png') }); }
    await toss([ann, bob], 'Draw first');
    await other.locator('.tb-mull-kicker', { hasText: 'You go first' }).waitFor();
    await won.locator('.tb-mull-kicker', { hasText: 'goes first' }).waitFor();
    await won.locator('.tb-mull-kicker', { hasText: 'you chose to draw' }).waitFor();
    shown = ann;
  });
  await step('start a 1v1', async () => { for (const p of [ann, bob]) await keep(p); await ann.locator('.tb-lifebtn.minus').last().waitFor({ state: 'attached' }); await railFits(ann); });
  await step('card backs', async () => { // ann's own, on her library, as bob sees it: painted, with her logo fetched
    const back = bob.locator('.tb-seat .card-back .fx-stars').first(); await back.waitFor({ state: 'attached' });
    await bob.waitForFunction(() => [...document.querySelectorAll('.tb-seat .card-back .cb-pic')].some((e) => /^url\("blob:/.test(e.style.backgroundImage)));
    if (!await bob.evaluate(() => performance.getEntriesByType('resource').some((r) => /\/backs\/[^/]+\.webp$/.test(r.name)))) throw new Error('the logo was not fetched');
    if (SHOTS) await bob.screenshot({ path: path.join(SHOTS, 'back-table.png') });
  });
  await step('playmat', async () => { // chosen at the table, and seen from across it
    await ann.evaluate(() => dispatchEvent(new Event('mtg:open-settings')));
    await ann.getByRole('tab', { name: 'Playmat' }).click(); await ann.click('[data-mat=tide]'); await ann.locator('[data-mat=tide].on').waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'playmats.png') });
    await ann.click('.settings-dlg [data-close]');
    await ann.locator('.tb-myfield .pm.mat-tide').waitFor({ state: 'attached' });
    await bob.locator('.tb-seat .pm.mat-tide').waitFor({ state: 'attached' });
    // a card's art, moved down a little (its printings are put in the cache here: Scryfall can't be asked)
    const card = db.named('Lightning Bolt').id, print = '11111111-1111-4111-8111-111111111111', at = (...p) => { const f = path.join(DATA, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
    const scene = (sky, land) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="#f4c98a"/></linearGradient></defs><rect width="1400" height="1000" fill="url(#s)"/><circle cx="1000" cy="330" r="90" fill="#fff3d0"/><path d="M0 640 260 380 520 620 800 340 1130 650 1400 470V1000H0Z" fill="${land}"/></svg>`)).jpeg().toBuffer();
    fs.writeFileSync(at('scryfall', 'prints', `${card}.json`), JSON.stringify({ schema: 1, oracleId: card, prints: [{ id: print, set: 'tst', setName: 'Smoke Set', released: '2020-01-01', artist: 'Smoke Artist', style: 'normal', art: 'https://cards.scryfall.io/art_crop/x.jpg' }] }));
    fs.writeFileSync(at('art', 'prints', `${print}.jpg`), await scene('#38598c', '#22402f'));
    await ann.evaluate(() => dispatchEvent(new Event('mtg:open-settings')));
    await ann.getByRole('tab', { name: 'Playmat' }).click(); await ann.getByRole('tab', { name: 'Card art' }).click();
    await ann.fill('.mat-search input', 'lightning bolt'); await ann.locator('.mat-found [data-card]').first().click();
    await ann.locator('.cz-mat', { hasText: 'Smoke Artist' }).click(); await ann.locator('.cz-mat.on').waitFor();
    await ann.locator('.mat-place input').fill('80');
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'playmat-art.png') });
    await bob.locator(`.tb-seat [data-mat$="${print}@80"] .mat-picture`).waitFor({ state: 'attached' });
    // a picture of their own
    await ann.getByRole('tab', { name: 'Your picture' }).click();
    await ann.setInputFiles('.mat-file input', { name: 'mat.jpg', mimeType: 'image/jpeg', buffer: await scene('#7c3f58', '#2b2035') });
    await ann.locator('.cz-mat.on', { hasText: 'Newest picture' }).waitFor();
    await ann.click('.settings-dlg [data-close]');
    const own = await bob.locator('.tb-seat .mat-picture').evaluate((e) => /url\("([^"]+)"/.exec(getComputedStyle(e).backgroundImage)?.[1]);
    if (!/\/mats\/ann-/.test(own || '') || !(await bob.request.get(own)).ok()) throw new Error(`Ann's picture isn't there from across the table (${own})`);
  });
  await step('sound', async () => {
    // someone's turn has begun and a card has been drawn or a table shuffled: heard, and the browser is really playing
    const s = await ann.evaluate(() => ({ state: window.Sound.state, recent: [...window.Sound.recent] }));
    if (s.state !== 'running') throw new Error(`the browser's audio is ${s.state}`);
    if (!s.recent.length) throw new Error('no sound was made at the table');
    // and each one can be heard: not silent, not clipped
    const bad = await ann.evaluate(async () => {
      const out = [];
      for (const k of window.Sound.kinds) { const d = (await window.Sound.render(k)).getChannelData(0); let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x)); if (peak < 0.08 || peak > 0.98) out.push(`${k} ${peak.toFixed(2)}`); }
      return out;
    });
    if (bad.length) throw new Error(`too quiet or too loud: ${bad.join(', ')}`);
  });
  await step('undo', async () => {
    const life = () => ann.locator('.tb-lifebtn.minus').last().evaluate((x) => x.parentElement.innerText);
    const was = await life();
    await ann.locator('.tb-lifebtn.minus').last().dispatchEvent('click');
    for (let i = 0; i < 30 && await life() === was; i++) await ann.waitForTimeout(100);
    if (await life() === was) throw new Error('the minus took no life');
    await ann.keyboard.press('z'); // at once, before it has gone to the server
    if (await life() !== was) throw new Error(`life is ${await life()} after Z, it was ${was}`);
    await ann.locator('.tb-lifebtn.minus').last().dispatchEvent('click');
    await ann.waitForTimeout(1500); // several clicks go as one change, a moment later
    await ann.locator('[aria-label="Table menu"]').click(); await button(ann, 'Take back last action').click();
    await ann.waitForTimeout(600);
    if (await life() !== was) throw new Error(`life is ${await life()}, it was ${was}`);
  });
  await step('log and chat', async () => {
    if (await ann.locator('.tb-logbox').isVisible()) throw new Error('the log is open before anyone asked for it');
    await bob.locator('.tb-logbtn').click();
    await bob.fill('.tb-chatin', 'good luck'); await bob.keyboard.press('Enter');
    await ann.locator('.tb-logbtn.unread').click();
    await ann.locator('.tb-logline.chat', { hasText: 'good luck' }).waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'log-open.png') });
    for (const p of [ann, bob]) { await p.locator('.tb-logbtn').click(); await p.locator('.tb-logbox').waitFor({ state: 'hidden' }); }
    if (await ann.locator('.tb-logbtn.unread').count()) throw new Error('still marked unread after reading it');
  });
  await step('a token, from my own menu', async () => {
    await ann.locator('.tb-plate.mine .tb-portrait').click({ button: 'right' });
    await ann.getByText('Create a token…').click();
    await ann.locator('.tb-tok').first().click();
    await ann.locator('.tb-tok').first().waitFor({ state: 'detached' });
    await ann.locator('.tb-obj[data-zone=battlefield]').first().waitFor();
  });
  await step('report a problem', async () => {
    await ann.locator('[aria-label="Table menu"]').click();
    await ann.getByText('Report a problem', { exact: true }).click();
    await ann.locator('.tb-report textarea').fill('The smoke test says hello');
    await button(ann, 'Send report').click();
    await ann.getByText('Report saved').waitFor();
    if (fs.readdirSync(path.join(DATA, 'reports')).length !== 1) throw new Error('no report on disk');
  });
  await step('concede, then sideboard for game two', async () => {
    shown = bob;
    await bob.locator('[aria-label="Table menu"]').click();
    await bob.getByText('Concede', { exact: true }).last().click();
    await bob.locator('.tb-dialog button', { hasText: 'Concede' }).click(); // not the menu's own Concede, still fading out
    await button(bob, 'Next game').waitFor();
    if (await bob.locator('.tb-results button', { hasText: 'Swap decks' }).count()) throw new Error('decks can be swapped in the middle of a match');
    await button(bob, 'Next game').click();
    await bob.locator('.side-row').first().waitFor();
    await bob.locator('[data-first=draw]').click();
  });
  await step('Commander against a bot', async () => {
    const cat = shown = await player('cat');
    await cat.evaluate(async ([captain, mountain, riddle]) => { // two decks of cat's own: one with a card played by hand, one too small for Commander
      for (const d of [{ name: 'Cat Riddles', format: 'commander', commander: captain, main: [{ card: mountain, qty: 98 }, { card: riddle, qty: 1 }] }, { name: 'Cat Sixty', format: 'constructed', main: [{ card: mountain, qty: 60 }] }]) {
        const r = await fetch('/api/decks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
        if (!r.ok) throw new Error(await r.text());
      }
    }, ['Smoke Captain', 'Mountain', 'Smoke Riddle'].map((n) => db.named(n).id));
    await cat.reload();
    // Request automation: the riddle goes on the list, and the menu says so
    await cat.click('#decksBtn');
    const riddles = cat.locator('.deck-cell', { hasText: 'Cat Riddles' }).locator('.deck-dots');
    await riddles.click(); await cat.locator('.menu [data-act=automate]', { hasText: 'Request automation' }).click();
    await cat.locator('.ask-list li', { hasText: 'Smoke Riddle' }).waitFor();
    if (SHOTS) await cat.screenshot({ path: path.join(SHOTS, 'request-automation.png') });
    await cat.click('#askGo'); await cat.getByText('1 card is on the list to automate next').waitFor();
    await riddles.click(); await cat.locator('.menu [data-act=automate]', { hasText: 'Automation requested' }).click();
    await cat.locator('.ask-list li', { hasText: 'Next up' }).waitFor(); await cat.locator('dialog button[data-close]', { hasText: 'Close' }).click();
    await cat.reload();
    await button(cat, 'Create a table').click();
    await cat.click('[data-mode=commander]');
    await cat.locator('.deck-pic-btn:enabled', { hasText: 'Cat Riddles' }).waitFor();
    await cat.locator('[data-add-bot]').first().click();
    for (let i = 0; i < 2; i++) { await cat.locator('[data-remove-seat]').first().click(); await cat.waitForTimeout(250); }
    await houseRules(cat, async () => { await cat.locator('label.switch:has([data-opt=sandbox])').click(); await cat.locator('[data-opt=sandbox]:not(:checked)').waitFor({ state: 'attached' }); }); // nothing by hand at this one
    // decks of mine that this table rules out stay listed, greyed, with the reason
    await cat.locator('.deck-pic-btn.out:disabled', { hasText: 'Cat Riddles' }).locator('.why', { hasText: '1 card is played by hand: turn on' }).waitFor();
    await cat.locator('.deck-pic-btn.out:disabled', { hasText: 'Cat Sixty' }).locator('.why', { hasText: 'exactly 100 cards (this one has 60)' }).waitFor();
    if (SHOTS) await cat.screenshot({ path: path.join(SHOTS, 'ruled-out.png') });
    await cat.locator('[data-deck=smoke-command]').click();
    await cat.locator('#readyBtn:not([disabled])').click();
    await cat.locator('#startBtn:not([disabled])').click();
    await toss([cat]);
    await keep(cat);
    await cat.locator('.tb-mulligan').waitFor({ state: 'detached', timeout: 15000 }); // the bot decides on its hand
    await railFits(cat);
    if (await cat.getByText('away', { exact: true }).count()) throw new Error('the bot is shown as away');
    if (await cat.locator('.tb-lifebtn:visible').count()) throw new Error('life can still be changed by hand');
    await cat.locator('.tb-plate.mine .tb-portrait').click({ button: 'right' });
    const menu = await cat.locator('.tb-menu [role=menuitem], .tb-menu button').allInnerTexts();
    if (menu.length !== 2 || !/die/.test(menu[0]) || !/coin/.test(menu[1])) throw new Error(`by-hand tools are still offered: ${menu.join(', ')}`);
    await cat.keyboard.press('Escape');
    await cat.keyboard.press('d');
    await cat.getByText('Nothing is done by hand at this table').first().waitFor();
  });
  await step('the same table on a phone', async () => {
    const cat = shown, was = cat.viewportSize();
    await choiceFits(cat);
    await cat.setViewportSize({ width: 844, height: 390 });
    await railFits(cat);
    await platesClear(cat, 2);
    // press and hold a card in hand: it opens, as a right-click does, and letting go doesn't play it
    const cdp = await cat.context().newCDPSession(cat);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const box = await settled(cat.locator('.tb-handlayer .tb-obj').first());
    const x = box.x + box.width / 3, y = Math.min(380, box.y + 24);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cat.waitForTimeout(900);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cat.locator('.pv-panel, .pv-layer .mtg-card').first().waitFor({ timeout: 5000 });
    await cat.keyboard.press('Escape');
    // a real phone's page (its browser's address bar takes some of the screen), sideways and upright
    const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const swipe = async (x, y, dx, dy) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 12, y: y + dy * i / 12 }] }); await cat.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const tapOn = async (l) => { const r = await settled(l); await tap(r.x + r.width / 2, r.y + r.height / 2); };
    const inside = async (sel) => { // everything it matches is whole on the screen
      const bad = await cat.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map((e) => e.className || e.textContent.slice(0, 20)), sel);
      if (bad.length) throw new Error(`off the screen: ${bad.slice(0, 4).join('; ')}`);
    };
    for (const [width, height] of [[810, 320], [412, 742]]) {
      const at = `${width}×${height}`;
      await cat.setViewportSize({ width, height });
      await settled(cat.locator('.tb-handlayer .tb-obj').first());
      await choiceFits(cat);
      await platesClear(cat, `${at}, 2`);
      await inside('.tb-plate, .tb-iconbtn, .tb-actbtn, .tb-tool, .tb-mypiles, .tb-turnchip');
      // a finger's width of every card in hand is there to tap, clear of the plate and the buttons
      const slim = await cat.evaluate(() => { const r = [...document.querySelectorAll('.tb-handlayer .tb-obj')].map((e) => e.getBoundingClientRect()).sort((p, q) => p.left - q.left); return Math.min(...r.slice(1).map((x, i) => x.left - r[i].left), ...r.map((x) => innerHeight - x.top)); });
      if (slim < 40) throw new Error(`${at}: only ${Math.round(slim)}px of a card in hand can be tapped`);
      // a tap raises a card, large; Details opens it whole, and what doesn't fit scrolls
      const first = await settled(cat.locator('.tb-handlayer .tb-obj').first());
      await tap(first.x + 20, first.y + 24);
      const big = await settled(cat.locator('.tb-handlayer .tb-obj.lifted'));
      if (big.width < 170) throw new Error(`${at}: the raised card is only ${Math.round(big.width)}px wide`);
      await inside('.tb-handlayer .tb-obj.lifted, .tb-handbar .tb-btn');
      if (SHOTS) await cat.screenshot({ path: path.join(SHOTS, `phone-raised-${width}.png`) });
      await tapOn(cat.locator('[data-act="hand-read"]'));
      await settled(cat.locator('.pv-card.pv-in .pv-cardholder'));
      await inside('.pv-cardholder, .pv-close');
      const cutOff = () => cat.evaluate(() => { const box = [...document.querySelectorAll('.pv-sheet > .pv-body, .pv-side .pv-under')].find((e) => e.scrollHeight > e.clientHeight + 1); if (!box) return [...document.querySelectorAll('.pv-under')].some((e) => e.getBoundingClientRect().bottom > innerHeight + 1); box.scrollTop = 9999; return box.scrollTop < 1 || box.querySelector('.pv-under, :scope > :last-child').getBoundingClientRect().bottom > innerHeight + 1; });
      if (await cutOff()) throw new Error(`${at}: the preview is cut off and doesn’t scroll`);
      if (height > width) { // a land fits whole here, so half the screen goes (two apps side by side): it is left at its end, and a finger pulls it back up
        await cat.setViewportSize({ width, height: 440 }); await settled(cat.locator('.pv-card .pv-cardholder'));
        if (await cutOff()) throw new Error(`${at}, halved: the preview is cut off and doesn’t scroll`);
        const top = () => cat.evaluate(() => document.querySelector('.pv-sheet > .pv-body').scrollTop);
        const end = await top();
        if (end < 1) throw new Error(`${at}: nothing to scroll in the preview, so nothing was checked`);
        await swipe(width / 2, 150, 0, 200);
        await cat.waitForTimeout(300);
        if (await top() >= end) throw new Error(`${at}: a finger doesn’t scroll the preview`);
        await cat.setViewportSize({ width, height }); await settled(cat.locator('.pv-card .pv-cardholder'));
      }
      if (SHOTS) await cat.screenshot({ path: path.join(SHOTS, `phone-preview-${width}.png`) });
      await tapOn(cat.locator('.pv-card .pv-close:not(.pv-tabclose)'));
      await cat.locator('.pv-card').waitFor({ state: 'detached' });
      // a tap anywhere else puts it down
      await tapOn(cat.locator('.tb-turnchip'));
      await cat.locator('.tb-handbar').waitFor({ state: 'hidden' });
    }
    // and a tap on Play plays it
    const held0 = cat.locator('.tb-handlayer .tb-obj'), had = await held0.count();
    const ready = await settled(cat.locator('.tb-handlayer .tb-obj.playable').first());
    await tap(ready.x + 20, ready.y + 24);
    await tapOn(cat.locator('[data-act="hand-play"]'));
    for (let i = 0; i < 40 && await held0.count() === had; i++) await cat.waitForTimeout(100);
    if (await held0.count() !== had - 1) throw new Error('Play on a raised card didn’t play it');
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    // a window too short for the card and its tools puts them beside it: a click on them keeps it open, one in the space under them closes it
    await cat.setViewportSize({ width: 1280, height: 540 });
    const held = await settled(cat.locator('.tb-handlayer .tb-obj').first());
    await cat.mouse.click(held.x + held.width / 3, Math.min(530, held.y + 24), { button: 'right' });
    const card = await settled(cat.locator('.pv-card.pv-side.pv-in .pv-cardholder')), tools = await settled(cat.locator('.pv-card.pv-side .pv-under'));
    const gap = card.y + card.height - tools.y - tools.height;
    if (gap < 20) throw new Error(`no space under the preview's tools to click (${gap}px)`);
    await cat.mouse.click(tools.x + 4, tools.y + 4);
    await cat.waitForTimeout(400);
    if (!await cat.locator('.pv-card').count()) throw new Error('a click on the preview’s tools closed it');
    await cat.mouse.click(tools.x + tools.width / 2, tools.y + tools.height + gap / 2);
    await cat.locator('.pv-card').waitFor({ state: 'detached', timeout: 3000 });
    // upright: no screen is wider than the phone
    await cat.setViewportSize(was);
    const dot = shown = await player('dot'); // cat is still in a game, and would be taken back to it
    await dot.setViewportSize({ width: 390, height: 844 });
    const fits = async (what) => { const [w, sticks] = await dot.evaluate(() => { const strip = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return p.getBoundingClientRect().right <= innerWidth + 1; return false; }; /* in a strip a finger slides along */ return [document.documentElement.scrollWidth, [...document.querySelectorAll('.screen:not(.hidden) :is(button, input, h1, .panel)')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && !strip(e)).map((e) => e.id || e.textContent.trim().slice(0, 20))]; }); if (w > 391 || sticks.length) throw new Error(`${what} is wider than a phone (${w}px): ${sticks.slice(0, 5).join('; ')}`); };
    await home(dot);
    await fits('the main menu');
    await dot.click('#decksBtn');
    await dot.locator('.lib-none').waitFor(); await fits('a library with no decks'); await dot.click('#libTab-ready');
    await dot.locator('.deck-tile').first().waitFor();
    await fits('the deck library');
    await dot.locator('.deck-dots').last().scrollIntoViewIfNeeded(); await dot.locator('.deck-dots').last().click();
    const menu = await dot.locator('.menu').boundingBox();
    if (menu.x < 0 || menu.y < 0 || menu.x + menu.width > 390 || menu.y + menu.height > 844) throw new Error('a deck’s menu is cut off');
    if (await dot.locator('.menu [data-act=delete], .menu [data-act=rename]').count()) throw new Error('somebody else’s deck can be renamed or deleted');
    await dot.keyboard.press('Escape');
    await dot.click('#libNew'); await dot.locator('.menu [data-act=new]').click();
    await dot.locator('#bq').waitFor();
    await fits('the deckbuilder');
    await dot.click('#bBack'); await dot.click('#playBtn');
    await button(dot, 'Create a table').click();
    await dot.locator('#readyBtn').waitFor(); // (Start takes its place once the host is ready)
    await fits('the waiting room');
    if (await dot.locator('#readyBtn').evaluate((e) => e.getBoundingClientRect().bottom > innerHeight)) throw new Error('I’m ready is off the screen');
  });
  if (phoneOnly) break smoke;
  let eve, fay;
  await step('pay by hand, and order triggers', async () => {
    eve = shown = await player('eve');
    await eve.evaluate(() => localStorage.setItem('mtg.settings', JSON.stringify({ autoPay: false, autoOrder: false, askMay: true })));
    await home(eve);
    await button(eve, 'Create a table').click();
    // against a person, not a bot: a bot passes at once, and the triggers would be gone before they could be counted
    fay = await player('fay'); await befriend(eve, fay, ['eve', 'fay']);
    await eve.waitForSelector('#waiting:not(.hidden)');
    await fay.goto(`${URL}?game=${await eve.locator('#waitCode').innerText()}`);
    for (const [p, d] of [[eve, 'smoke-triggers'], [fay, 'smoke-duel']]) { await p.locator(`[data-deck=${d}]`).click(); await p.locator('#readyBtn:not([disabled])').click(); }
    await eve.locator('#startBtn:not([disabled])').click();
    await toss([eve, fay]);
    for (const p of [eve, fay]) await keep(p);
    await eve.locator('.tb-mulligan').waitFor({ state: 'detached', timeout: 15000 });
    const l = await line(eve), f = await line(fay);
    if (f.state.turn.active === f.state.you) f.act({ type: 'endTurn' });
    f.close();
    for (let i = 0; i < 80 && !(l.state.turn?.active === l.state.you && l.state.turn.step === 'main1'); i++) await eve.waitForTimeout(250);
    for (let i = 0; i < 20 && !l.state.stops.may; i++) await eve.waitForTimeout(100);
    if (!l.state.stops.may || !l.state.stops.order) throw new Error('the server was not told about the settings');
    // the board, put there by hand: two watchers, two Forests, and a bear to cast
    const me = l.state.you, named = (n) => (u) => l.state.cards[l.state.objects[u]?.card]?.name === n;
    const size = l.state.players.find((p) => p.id === me).counts.library;
    // each move waits for its answer, and what is clicked waits for the page: a fixed pause was too short on a busy machine, and the bear was then cast with one Forest in play
    const until = async (what, ok) => { for (let i = 0; i < 100 && !await ok(); i++) await eve.waitForTimeout(100); if (!await ok()) throw new Error(`never happened: ${what}`); };
    l.act({ type: 'peek', n: size }); await until('the library is open', () => l.state.peek);
    const lib = l.state.peek.uids, want = [...lib.filter(named('Smoke Healer')).slice(0, 1), ...lib.filter(named('Smoke Reader')).slice(0, 1), ...lib.filter(named('Forest')).slice(0, 2), ...lib.filter(named('Grizzly Bears')).slice(0, 1)];
    const hand = () => l.state.zones.byPlayer[me].hand;
    const held = hand().length;
    l.act({ type: 'peekDone', hand: want }); await until('the cards are in hand', () => !l.state.peek && hand().length === held + want.length);
    for (const n of ['Smoke Healer', 'Smoke Reader', 'Forest', 'Forest']) { const u = hand().find(named(n)); l.act({ type: 'move', uid: u, to: 'battlefield', free: true }); await until(`${n} is in play`, () => !hand().includes(u)); }
    await until('the first trigger resolves', () => !l.state.zones.stack.length);
    const bear = hand().find(named('Grizzly Bears'));
    const lands = l.state.zones.battlefield.filter((u) => named('Forest')(u) && l.state.objects[u].controller === me);
    if (lands.length !== 2) throw new Error(`${lands.length} Forests in play, not 2`);
    for (const u of lands) await eve.locator(`.tb-obj[data-uid="${u}"][data-zone=battlefield]`).waitFor();
    await eve.waitForFunction(() => !document.querySelector('.tb-obj[data-zone=stack]'));
    await eve.locator(`.tb-obj[data-uid="${bear}"]`).dispatchEvent('dblclick');
    await eve.locator('.tb-pickbar', { hasText: 'pay for Grizzly Bears' }).waitFor();
    // the two Forests are one pile: two clicks in the same place take both
    await eve.locator(`.tb-obj[data-uid="${lands[1]}"]`).hover({ force: true });
    for (const n of [1, 2]) { const at = await settled(eve.locator(`.tb-obj[data-uid="${lands[1]}"]`)); await eve.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { delay: 40 }); await eve.locator('.tb-pickbar button .tb-act-main', { hasText: new RegExp(`^Cast\\s*${n}$`) }).waitFor(); }
    await eve.locator('.tb-pickbar button .tb-act-main', { hasText: /^Cast\s*2$/ }).click();
    await eve.locator('.tb-orderlist').waitFor();
    await eve.locator('.tb-orderlist button', { hasText: 'Smoke Reader' }).click();
    // the other has only one place to go, so it goes through by itself (Settings › Auto-confirm choices)
    await eve.locator('.tb-orderlist').waitFor({ state: 'detached' });
    for (let i = 0; i < 20 && l.state.zones.stack.length !== 2; i++) await eve.waitForTimeout(100);
    if (l.state.zones.stack.length !== 2) throw new Error(`${l.state.zones.stack.length} triggers on the stack, not 2`);
    l.close();
  });
  await step('always yes', async () => {
    const l = await line(eve), f = await line(fay), me = l.state.you, named = (n) => (u) => l.state.cards[l.state.objects[u]?.card]?.name === n;
    // fay lets everything resolve
    const until = async (what, ok) => { for (let i = 0; i < 80 && !ok(); i++) { if (f.state.priority?.mine) f.act({ type: 'pass' }); await eve.waitForTimeout(100); } if (!ok()) throw new Error(`never happened: ${what}`); };
    const quiet = () => !l.state.zones.stack.length && !l.state.choice, mine = (z) => l.state.zones.byPlayer[me][z];
    await until('the triggers resolve', quiet);
    // by hand: only the Looter watches now, and three bears wait in hand
    for (const n of ['Smoke Healer', 'Smoke Reader']) l.act({ type: 'move', uid: l.state.zones.battlefield.find(named(n)), to: 'graveyard' });
    l.act({ type: 'peek', n: l.state.players.find((p) => p.id === me).counts.library });
    await until('the library is open', () => l.state.peek);
    l.act({ type: 'peekDone', hand: [...l.state.peek.uids.filter(named('Smoke Looter')).slice(0, 1), ...l.state.peek.uids.filter(named('Grizzly Bears')).slice(0, 3), ...l.state.peek.uids.filter(named('Forest')).slice(0, 3)] });
    await until('the cards are in hand', () => mine('hand').some(named('Smoke Looter')));
    l.act({ type: 'move', uid: mine('hand').find(named('Smoke Looter')), to: 'battlefield', free: true });
    await until('the Looter is in play', () => l.state.zones.battlefield.some(named('Smoke Looter')) && quiet());
    const bear = () => l.act({ type: 'move', uid: mine('hand').find(named('Grizzly Bears')), to: 'battlefield', free: true });
    const discard = async (n) => { // the "if you do": a Forest, clicked in hand
      await until(`choosing discard ${n}`, () => l.state.choice?.options?.length > 2);
      await eve.locator('.tb-pickbar').waitFor();
      await eve.locator(`.tb-obj[data-uid="${mine('hand').find(named('Forest'))}"]`).dispatchEvent('click');
      await until(`discard ${n}`, () => mine('graveyard').filter(named('Forest')).length === n && quiet());
    };
    bear();
    const ask = eve.locator('.tb-may .tb-dialog');
    await until('the question', () => l.state.choice?.always);
    await ask.waitFor();
    await ask.locator('.tb-dlg-card .mtg-card', { hasText: 'Smoke Looter' }).waitFor();
    // twice (30 Dec 2026) the click left the box unticked, and why was never found: so it waits for the dialog to be still, and says what the click hit if it happens again
    const tick = ask.locator('input[type=checkbox]');
    await settled(tick);
    await eve.evaluate(() => { window.clicks = []; for (const k of ['pointerdown', 'pointerup', 'click', 'change']) addEventListener(k, (e) => window.clicks.push(`${k} on ${e.target.tagName}.${e.target.className} at ${Math.round(e.clientX)},${Math.round(e.clientY)}${e.defaultPrevented ? ' (cancelled)' : ''}`)); });
    await tick.check().catch(async (e) => { throw new Error(`${e.message.replaceAll('\n', ' ')} · the box: ${JSON.stringify(await tick.boundingBox())} · ${(await eve.evaluate(() => window.clicks)).join('; ')}`); });
    await ask.locator('button:disabled', { hasText: 'No' }).waitFor();
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'always.png') });
    await ask.locator('button', { hasText: 'Yes' }).click();
    await discard(1);
    bear(); // not asked this time: straight to the discard
    await discard(2);
    if (await ask.count()) throw new Error('asked again after "always yes"');
    await eve.locator('.tb-plate.mine .tb-portrait').click({ button: 'right' });
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'ask-again.png') });
    await eve.locator('.tb-menu button', { hasText: 'Ask me again: Smoke Looter' }).click();
    await until('it is taken back', () => !l.state.alwaysYes.length);
    bear();
    await until('the question, again', () => l.state.choice?.always);
    await ask.waitFor();
    await eve.keyboard.press('2'); // No
    await until('no is no', quiet);
    if (mine('graveyard').filter(named('Forest')).length !== 2) throw new Error('No drew and discarded anyway');
    l.close(); f.close();
  });
  await step('two targets, two prompts', async () => {
    const l = await line(eve), f = await line(fay), me = l.state.you, foe = f.state.you, named = (s, n) => (u) => s.cards[s.objects[u]?.card]?.name === n;
    const until = async (what, ok) => { for (let i = 0; i < 80 && !ok(); i++) { if (f.state.priority?.mine) f.act({ type: 'pass' }); await eve.waitForTimeout(100); } if (!ok()) throw new Error(`never happened: ${what}`); };
    const take = async (x, pid, names) => {
      const hand = () => x.state.zones.byPlayer[pid].hand;
      x.act({ type: 'peek', n: x.state.players.find((p) => p.id === pid).counts.library }); await until('the library is open', () => x.state.peek);
      const had = new Set(hand()), lib = x.state.peek.uids, fresh = (n) => hand().find((u) => named(x.state, n)(u) && !had.has(u)); // a card moved is a new object
      x.act({ type: 'peekDone', hand: names.map((n) => lib.find(named(x.state, n))) }); await until('the cards are in hand', () => !x.state.peek && names.every(fresh));
      return names.map(fresh);
    };
    const theirs = await take(f, foe, ['Grizzly Bears', 'Hill Giant']);
    for (const u of theirs) f.act({ type: 'move', uid: u, to: 'battlefield', free: true });
    const isIn = (n, pid) => l.state.zones.battlefield.filter((u) => named(l.state, n)(u) && l.state.objects[u].controller === pid);
    await until('fay has two creatures', () => isIn('Hill Giant', foe).length && isIn('Grizzly Bears', foe).length);
    const [card] = await take(l, me, ['Smoke Duo']), giant = isIn('Hill Giant', foe)[0], bear = isIn('Grizzly Bears', me)[0];
    await eve.locator(`.tb-obj[data-uid="${card}"]`).dispatchEvent('dblclick');
    const bar = eve.locator('.tb-pickbar'), on = (u) => eve.locator(`.tb-obj[data-uid="${u}"]`);
    await bar.filter({ hasText: 'Destroy target creature an opponent controls' }).waitFor();
    await bar.filter({ hasText: 'Target 1 of 2' }).waitFor();
    if (await on(bear).evaluate((e) => e.classList.contains('tb-pickable'))) throw new Error('your own creature can be picked to be destroyed');
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'target-1.png') });
    await on(giant).dispatchEvent('click');
    await bar.filter({ hasText: 'Put a +1/+1 counter on target creature you control' }).waitFor();
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'target-2.png') });
    await on(bear).dispatchEvent('click'); // no Done, no confirm
    await until('it resolves', () => !l.state.zones.battlefield.includes(giant) && l.state.objects[bear]?.counters?.['+1/+1'] === 1);
    l.close(); f.close();
  });
  await step('results, and swapped decks', async () => {
    await fay.locator('[aria-label="Table menu"]').click();
    await fay.getByText('Concede', { exact: true }).last().click();
    await fay.locator('button:visible', { hasText: 'Concede' }).last().click();
    for (const [p, title] of [[eve, 'Victory'], [fay, 'Defeat']]) {
      await p.locator('.tb-res-title', { hasText: title }).waitFor();
      if (await p.locator('.tb-res-card:visible, .tb-res-more:visible').count()) throw new Error('the results are cluttered: the details belong behind Details');
      await p.waitForTimeout(2500); // everything has come in
      for (const [width, height] of [[1920, 1080], [1280, 720], [1440, 810]]) {
        await p.setViewportSize({ width, height }); await p.waitForTimeout(300);
        const over = await p.locator('.tb-results').evaluate((e) => (e.scrollWidth > e.clientWidth + 1 ? 'too wide' : e.scrollHeight > e.clientHeight + 1 ? 'too tall' : ''));
        if (over) throw new Error(`${title} at ${width}×${height} is ${over}`);
      }
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `results-${title}.png`) });
      await p.locator('.tb-res-links button', { hasText: 'Details' }).click();
      await p.locator('.tb-resdetails .tb-res-card', { hasText: 'Smoke Looter' }).waitFor(); // the most cards drawn
      await p.locator('.tb-resdetails th', { hasText: 'Spells cast' }).waitFor();
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `details-${title}.png`) });
      await p.locator('.tb-resdetails button', { hasText: 'Close' }).click();
    }
    // the replay from here comes back to these results
    await button(eve, 'Watch replay').click(); await eve.locator('.replay-bar').waitFor();
    await eve.locator('.replay-head [data-close]').click(); await eve.locator('#tableRoot .tb-res-title', { hasText: 'Victory' }).waitFor();
    await button(eve, 'Swap decks').click();
    for (const p of [eve, fay]) await p.waitForSelector('#waiting:not(.hidden)');
    // a rematch keeps both ready, so both see everyone's decks at once: passed across
    for (const p of [eve, fay]) for (const [who, deck] of [['eve', 'Smoke Duel'], ['fay', 'Smoke Triggers']]) await p.locator('.full-seat', { hasText: who }).filter({ hasText: deck }).waitFor();
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'table-full.png') });
    await button(eve, 'Change my deck').click(); await eve.locator('[data-deck=smoke-duel][aria-pressed=true]').waitFor(); await eve.locator('.full-seat').first().waitFor({ state: 'detached' }); // full, but she isn't ready: back to the picker
  });
  await step('a fan of cards, like a hand', async () => {
    shown = eve;
    await eve.evaluate(() => sessionStorage.removeItem('mtg.game'));
    await eve.route(/cards\/named\?name=/, (r) => r.continue({ url: r.request().url().replace(/name=.*/, 'name=Grizzly%20Bears') })); // the fan's own cards aren't among these
    await home(eve); await eve.click('#learnBtn');
    const fan = eve.locator('.learn-hero .card-fan > *'), up = eve.locator('.learn-hero .card-fan > .up');
    await fan.first().waitFor(); await eve.waitForTimeout(700);
    const r = await fan.first().boundingBox(); await eve.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await up.waitFor();
    await eve.mouse.move(20, 780); await up.waitFor({ state: 'detached' });
    await eve.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await up.waitFor(); await up.click(); await eve.locator('.pv-layer .pv-panel').waitFor();
    await eve.keyboard.press('Escape'); await eve.locator('.pv-layer .pv-panel').waitFor({ state: 'detached' });
    await eve.unroute(/cards\/named\?name=/);
    // the line under the top bar's words slides along to the next one
    await eve.evaluate(() => { const play = Element.prototype.animate; window.glides = []; Element.prototype.animate = function (k, o) { window.glides.push(`${this.id}${o?.pseudoElement || ''}`); return play.call(this, k, o); }; });
    await eve.click('#decksBtn'); await eve.waitForFunction(() => window.glides.includes('decksBtn::after'));
  });
  await step('player stats', async () => {
    shown = eve;
    await eve.evaluate(() => fetch('/api/friends', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"drop":"fay"}' })); // strangers again, for the Replays tab below
    await eve.evaluate(() => sessionStorage.removeItem('mtg.game'));
    await home(eve);
    await eve.click('#statsBtn');
    await eve.locator('.ps-tiles').waitFor();
    // the game she has just won is all there: the card she played, her rival and what it earned her
    for (const t of ['Grizzly Bears', 'fay', 'First Blood']) await eve.locator('.ps-main', { hasText: t }).waitFor();
    await button(eve, 'Most drawn').click(); // the looter was put there by hand, so never played, but it drew
    await eve.locator('.ps-main', { hasText: 'Smoke Looter' }).waitFor();
    const fits = async () => { if (await eve.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) throw new Error('the stats page is too wide'); };
    await fits();
    await eve.click('#psTabs [data-tab=achievements]');
    await eve.locator('.sp-ach.done', { hasText: 'First Blood' }).waitFor();
    for (const t of ['Pacifist', 'Secret']) await eve.locator('.sp-ach:not(.done)', { hasText: t }).first().waitFor();
    await eve.click('[data-show=earned]'); if (await eve.locator('.sp-ach:not(.done)').count()) throw new Error('Earned shows what isn’t');
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'achievements.png') });
    await fits();
    await eve.click('#psTabs [data-tab=replays]');
    // the one she played with can be asked to be friends, once
    await eve.locator('[data-befriend=fay]').waitFor(); if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'replays-add.png') });
    await eve.click('[data-befriend=fay]'); await eve.locator('.toast', { hasText: 'Request sent' }).waitFor(); await eve.locator('[data-befriend=fay]').waitFor({ state: 'detached' });
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'replays.png') });
    // that game again, step by step, from both sides of the table
    await button(eve, 'Watch').click();
    const bar = eve.locator('.replay-bar'), turn = () => eve.locator('.replay-turns [aria-current]').evaluate((x) => x.title);
    await bar.waitFor();
    await eve.locator('.replay-scrub[max]:not([max="0"])').waitFor();
    await eve.click('.replay-people'); await eve.locator('.player-dlg [data-do=ask]:disabled', { hasText: 'Request sent' }).waitFor(); if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'replay-people.png') }); await eve.locator('.player-dlg [data-close]').click();
    await befriend(eve, fay, ['eve', 'fay']); // and friends again, whose stats she can read
    if (await turn() !== 'Opening hands') throw new Error(`the replay began at ${await turn()}`);
    await eve.keyboard.press('Space'); await eve.locator('[data-do=play][aria-pressed=false]').waitFor();
    await eve.keyboard.press('PageDown'); await eve.waitForFunction(() => /^Turn 1,/.test(document.querySelector('.replay-turns [aria-current]').title));
    // one step on: inside turn 1, or into turn 2 when fay won the flip and turn 1 is only her passing it
    const alone = await eve.locator('.replay-scrub').evaluate((x) => x.max === '0');
    await eve.keyboard.press('ArrowRight'); await eve.waitForFunction((one) => { const b = document.querySelector('.replay-bar'); return /^Turn (\d+)/.exec(b.querySelector('[aria-current]').title)?.[1] === (one ? '2' : '1') && b.querySelector('.replay-scrub').value === (one ? '0' : '1'); }, alone);
    await eve.locator('#replay .tb-handlayer .tb-obj').first().waitFor();
    if (SHOTS) { await eve.waitForTimeout(700); await eve.screenshot({ path: path.join(SHOTS, 'replay.png') }); }
    if (await eve.locator('.replay-hand .mtg-card').count() < 5) throw new Error('the other hand isn’t shown in the replay');
    await eve.locator('.replay-head [data-set=seat]').selectOption({ label: 'fay' });
    await eve.locator('#replay .tb-plate.mine .tb-pn', { hasText: 'fay' }).waitFor();
    const last = eve.locator('.replay-turns [data-turn]').last();
    if (!await last.getAttribute('aria-current')) await last.click(); // (the turn being watched has the slider over it)
    await eve.keyboard.press('PageDown'); await eve.locator('#replay .tb-res-title', { hasText: 'eve wins' }).waitFor();
    await eve.locator('.replay-head [data-close]').click();
    await eve.locator('#stats:not(.hidden)').waitFor();
    await eve.click('#playBtn'); await eve.click('#statsBtn'); // the picker lists the friends she has as it opens
    await eve.selectOption('#psPick', { label: 'fay' });
    await eve.locator('#psWho', { hasText: 'fay' }).waitFor();
    await eve.click('#playBtn');
    await eve.locator('#lobby:not(.hidden)').waitFor();
  });
  await step('change a password; the host resets one', async () => {
    shown = ann;
    const old = await ann.evaluate(() => sessionStorage.getItem('mtg.auth'));
    await ann.evaluate(() => sessionStorage.removeItem('mtg.game')); // else the page goes back to her table while the gear is being clicked
    await home(ann);
    await account(ann, 'Settings');
    await ann.locator('[data-tab=account]').click(); await ann.click('[data-opens=pwForm]');
    await ann.fill('#pwNow', 'smoke-ann-1'); await ann.fill('#pwNew', 'smoke-ann-2'); await ann.fill('#pwAgain', 'smoke-ann-2');
    await button(ann, /^Change password$/).click();
    await ann.getByText('Password changed').waitFor();
    await ann.waitForTimeout(1500); // the socket drops and comes back under the new login
    if (/login/.test(ann.url()) || await ann.evaluate(() => sessionStorage.getItem('mtg.auth')) === old) throw new Error('this tab was signed out too');
    await ann.locator('[data-tab=moderation]').click(); await ann.fill('.mod-find input', 'bob'); await ann.locator('.mod-find button', { hasText: 'Find' }).click();
    const reset = ann.locator('[data-reset-pw=bob]');
    await reset.click(); await reset.click();
    const temp = await ann.locator('.acct-temp').innerText();
    await bob.waitForURL(/login/);
    shown = bob;
    await bob.fill('#user', 'bob'); await bob.fill('#pw', temp); await bob.click('#go');
    await bob.getByText('The host gave you a temporary password').waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'account.png') });
  });
  await people(ann);
  // Three players, one attacker at each of the others: every attacker says whom it attacks, an arrow runs to each of them, and the defender
  // sees what can't block, and why.
  await step('who attacks whom, and what can block', async () => {
    const [gil, hal, ivy] = [await player('gil'), await player('hal'), await player('ivy')];
    await button(gil, 'Create a table').click();
    await gil.click('[data-mode=ffa]');
    await gil.waitForSelector('#waiting:not(.hidden)');
    while (await gil.locator('[data-remove-seat]').count() && await gil.locator('[data-add-bot]').count() > 2) { await gil.locator('[data-remove-seat]').first().click(); await gil.waitForTimeout(250); }
    for (const p of [hal, ivy]) await p.goto(`${URL}?game=${await gil.locator('#waitCode').innerText()}`);
    for (const p of [gil, hal, ivy]) { await p.locator('[data-deck=smoke-duel]').click(); await p.locator('#readyBtn:not([disabled])').click(); }
    await gil.locator('#startBtn:not([disabled])').click();
    for (const p of [gil, hal, ivy]) await keep(p);
    await gil.locator('.tb-mulligan').waitFor({ state: 'detached' });
    const ls = [await line(gil), await line(hal), await line(ivy)], pages = [gil, hal, ivy], wait = () => gil.waitForTimeout(350);
    const at = ls.findIndex((l) => l.state.you === l.state.turn.active), [atk, d1, d2] = [0, 1, 2].map((k) => (at + k) % 3);
    const make = (i, name, keywords = 'Haste') => ls[i].act({ type: 'token', name, types: 'Token Creature — Test', text: keywords, pt: ['2', '2'], colors: ['G'] });
    make(atk, 'Swooper', 'Flying, haste'); make(atk, 'Stomper'); make(atk, 'Runner'); make(d1, 'Guard'); make(d2, 'Watch'); await wait();
    const find = (name) => ls[0].state.zones.battlefield.find((u) => ls[0].state.objects[u].token?.name === name);
    const you = (i) => ls[i].state.you;
    ls[atk].act({ type: 'nextStep', to: 'attackers' }); await wait();
    for (const [name, i] of [['Swooper', d1], ['Stomper', d1], ['Runner', d2]]) ls[atk].act({ type: 'attack', uid: find(name), target: you(i), force: true });
    await wait();
    const obj = (p, name) => p.locator(`.tb-obj[data-uid="${find(name)}"]`), names = ls[0].state.players;
    const nameOf = (i) => names.find((p) => p.id === you(i)).name;
    shown = pages[atk]; await pages[atk].waitForTimeout(700);
    for (const [name, i] of [['Swooper', d1], ['Stomper', d1], ['Runner', d2]]) if (await obj(pages[atk], name).getAttribute('data-at') !== nameOf(i)) throw new Error(`${name} doesn't say it attacks ${nameOf(i)}`);
    if (await pages[atk].locator('.tb-arrow.attack').count() !== 2 || await pages[atk].locator('.tb-arrow.attack .start').count() !== 3) throw new Error('an attack has no arrow');
    if (!(await pages[atk].locator('.tb-act-sub').allInnerTexts()).some((t) => t.includes(`2 at ${nameOf(d1)}, 1 at ${nameOf(d2)}`))) throw new Error('the attack button does not say how the attack is split');
    if (SHOTS) await shown.screenshot({ path: path.join(SHOTS, 'attack-split.png') });
    ls[atk].act({ type: 'declareAttackers' }); await wait();
    const def = shown = pages[d1]; await def.waitForTimeout(700);
    if (await obj(def, 'Stomper').getAttribute('data-at') !== 'You') throw new Error('the defender is not told it is attacked');
    if (await obj(def, 'Swooper').getAttribute('data-noblock') !== 'Can’t be blocked') throw new Error('the flyer is not marked');
    if (SHOTS) await def.screenshot({ path: path.join(SHOTS, 'block-before.png') });
    await obj(def, 'Runner').click(); await def.getByText(`Runner is attacking ${nameOf(d2)}, not you`).first().waitFor();
    await obj(def, 'Guard').click();
    await obj(def, 'Swooper').click(); await def.getByText('Guard can’t block Swooper: Swooper token has flying').first().waitFor();
    if (SHOTS) await def.screenshot({ path: path.join(SHOTS, 'block-refused.png') });
    await obj(def, 'Stomper').click(); // still picked: this one it can block
    await def.locator('.tb-obj.blocking').first().waitFor();
    if (ls[0].state.objects[find('Guard')].blocking !== find('Stomper')) throw new Error('the block did not go through');
    for (const l of ls) l.close();
    for (const p of pages) await p.context().close().catch(() => {});
    shown = null;
  });
  for (const size of [5, 6, 8]) await step(`${size} players`, async () => {
    const page = shown = await player(`p${size}`);
    await button(page, 'Create a table').click();
    await page.click('[data-mode=commander]');
    for (let i = 4; i < size; i++) { await page.locator('[data-add-seat]').click(); await page.waitForTimeout(150); }
    for (let i = 1; i < size; i++) { await page.locator('[data-add-bot]').first().click(); await page.waitForTimeout(150); }
    await page.locator('[data-deck=smoke-command]').click();
    await page.locator('#readyBtn:not([disabled])').click();
    await page.locator('#startBtn:not([disabled])').click();
    await keep(page);
    await page.locator('.tb-mulligan').waitFor({ state: 'detached', timeout: 40000 });
    // the worst case: everyone has taken damage from every commander, and is poisoned
    const l = await line(page), ids = Object.values(l.state.objects).filter((o) => o.isCommander).map((o) => [o.commanderId, o.owner]);
    for (const p of l.state.players) { l.act({ type: 'counter', kind: 'poison', pid: p.id, delta: 3 }); for (const [from, owner] of ids) if (owner !== p.id) l.act({ type: 'cmdDamage', pid: p.id, from, delta: 1 }); await page.waitForTimeout(250); }
    await page.waitForTimeout(900);
    l.close();
    await platesClear(page, size);
    for (const [width, height] of [[1920, 1080], [1280, 720]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(400); await platesClear(page, `${width}×${height}, ${size}`); }
    await page.setViewportSize({ width: 1440, height: 810 }); await page.waitForTimeout(300);
    await page.context().close().catch(() => {}); shown = null;
  });
  await playThemAll();
} finally {
  await browser.close();
  await Promise.all(servers.map((server) => new Promise((ok) => { if (server.exitCode != null) return ok(); server.on('exit', ok); server.kill(); })));
  fs.rmSync(DATA, { recursive: true, force: true });
}
if (problems.length) { console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(only ? '\nNo errors.' : '\nEvery screen opened and played without an error.');
