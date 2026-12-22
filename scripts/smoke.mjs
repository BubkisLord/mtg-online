// `npm run smoke`: the app in a real browser, on a throwaway data folder with the test fixture's cards. Two players
// log in, open every screen, play the first turns of a 1v1 (cast nothing, undo a life change, concede into the next game
// of a match), and one starts a Commander game against a bot and the Tutorial. It fails on any page error, server error or
// step that can't be done. Needs Playwright (`npx playwright install chromium`; the GitHub check installs it).
//   SMOKE_SHOTS=folder  also saves a picture after each step
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import WebSocket from 'ws';
import { fileURLToPath } from 'node:url';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { oracleFixture, scryCard, deckOf, freePort } from '../test/helpers.js';

let chromium;
try { ({ chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright')); } catch { console.error('Playwright is missing: npm install --no-save playwright && npx playwright install chromium'); process.exit(2); }

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mtg-smoke-'));
const SHOTS = process.env.SMOKE_SHOTS || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// cards and decks
const leader = scryCard(['Smoke Captain', '{R}', 'Legendary Creature — Human Warrior', 'Haste', '2/2', ['Haste']], 900);
const watchers = [['Smoke Healer', '{1}{G}', 'Creature — Elf Cleric', 'Whenever another creature you control enters, you gain 1 life.', '1/1'], ['Smoke Reader', '{1}{G}', 'Creature — Elf Wizard', 'Whenever another creature you control enters, draw a card.', '1/1']].map((c, i) => scryCard(c, 910 + i));
const index = buildIndex([...oracleFixture(), leader, ...watchers]);
fs.mkdirSync(paths(DATA).dir, { recursive: true });
fs.writeFileSync(paths(DATA).index, JSON.stringify(index));
fs.mkdirSync(path.join(DATA, 'decks'));
const db = new CardDB(index);
const deck = (id, name, list, opts) => fs.writeFileSync(path.join(DATA, 'decks', `${id}.json`), JSON.stringify({ ...deckOf(db, id, list, opts), name }));
deck('smoke-duel', 'Smoke Duel', { Forest: 20, Mountain: 20, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Gray Ogre': 4, 'Lightning Bolt': 4, 'Giant Growth': 4 });
deck('smoke-triggers', 'Smoke Triggers', { Forest: 48, 'Smoke Healer': 4, 'Smoke Reader': 4, 'Grizzly Bears': 4 });
deck('smoke-command', 'Smoke Command', { Mountain: 97, 'Hill Giant': 1, 'Gray Ogre': 1 }, { commander: 'Smoke Captain' });
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));

const PORT = await freePort(), URL = `http://127.0.0.1:${PORT}/`;
const problems = [];
const server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { env: { ...process.env, MTG_DATA: DATA, MTG_CONFIG: path.join(DATA, 'config.json'), PORT, HOST: '127.0.0.1', LIBRARY_SYNC: '0', PUBLIC_IP: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
// art and symbols can't be fetched here; anything else on stderr is a fault
server.stderr.on('data', (d) => { const t = String(d).trim(); if (t && !/fetch failed|Could not fetch|art|symbol/i.test(t)) problems.push(`server: ${t.slice(0, 500)}`); });
await new Promise((ok, no) => { server.stdout.on('data', (d) => /listening/.test(d) && ok()); server.on('exit', () => no(new Error('the server did not start'))); });

const browser = await chromium.launch();
let shown = null, n = 0;
async function step(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { problems.push(`${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); console.log(`FAIL ${name}`); }
  if (SHOTS && shown) await shown.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {});
}
async function player(name) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(`${name}'s page: ${e.message}`));
  await page.goto(URL);
  await page.click('#tabCreate');
  await page.fill('#user', name); await page.fill('#name', name); await page.fill('#pw', `smoke-${name}-1`);
  await page.click('#go');
  await page.waitForSelector('#decksBtn');
  const later = page.locator('button:visible', { hasText: 'Not now' });
  if (await later.count()) await later.first().click();
  return page;
}
const button = (page, text) => page.locator('button:visible', { hasText: text }).first();
const keep = (page) => button(page, /^Keep/).click();
const home = async (page) => { await page.goto(URL); await page.waitForSelector('#decksBtn:visible'); };
// the whole table fits its panel: nothing on the right rail sticks out past the window
const railFits = async (page) => {
  const over = await page.locator('.tb-rail').evaluate((rail) => { const edge = rail.querySelector('.tb-mypiles').getBoundingClientRect().right; return [...rail.querySelectorAll('.tb-pile:not([hidden]), .tb-tool:not([hidden]), .tb-actbtn:not([hidden]), .tb-iconbtn')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.right > edge + 0.5 || r.bottom > innerHeight + 0.5); }).map((x) => x.title || x.className); });
  if (over.length) throw new Error(`sticks out of the right-hand panel: ${over.join('; ')}`);
};

// Every plate's own parts keep clear of each other, names are whole, and my plate keeps clear of the phase ladder.
const platesClear = async (page, size) => {
  const bad = await page.locator('.tb-root, .tb').first().evaluate(() => {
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
  if (bad.length) throw new Error(`${size} players: ${bad.join('; ')}`);
};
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

try {
  let ann, bob;
  await step('log in', async () => { ann = shown = await player('ann'); bob = await player('bob'); });
  await step('deck library', async () => { await ann.click('#decksBtn'); await ann.getByText('Smoke Duel').first().waitFor(); });
  await step('deckbuilder', async () => { await ann.getByText('Smoke Duel').first().click(); await ann.fill('#bq', 'bears'); await ann.locator('.result').first().waitFor(); });
  await step('rules wiki', async () => { await home(ann); await ann.keyboard.press('Control+k'); await ann.getByText('What do you want to look up?').waitFor(); await ann.keyboard.press('Escape'); });
  await step('settings', async () => { await ann.locator('button:visible[aria-label*="ettings"]').first().click(); await ann.locator('dialog[open]').waitFor(); await ann.keyboard.press('Escape'); await ann.locator('dialog[open]').waitFor({ state: 'detached' }); });
  await step('waiting room', async () => {
    await button(ann, 'Create game').click();
    await ann.waitForSelector('#waiting:not(.hidden)');
    await ann.locator('label.switch:has([data-opt=bestOf])').click();
    await bob.goto(`${URL}?game=${await ann.locator('#waitCode').innerText()}`);
    for (const p of [ann, bob]) { await p.locator('[data-deck=smoke-duel]').click(); await p.locator('#readyBtn:not([disabled])').click(); }
    await ann.locator('#startBtn:not([disabled])').click();
  });
  await step('start a 1v1', async () => { for (const p of [ann, bob]) await keep(p); await ann.locator('.tb-lifebtn.minus').last().waitFor({ state: 'attached' }); await railFits(ann); });
  await step('undo', async () => {
    const life = () => ann.locator('.tb-lifebtn.minus').last().evaluate((x) => x.parentElement.innerText);
    const was = await life();
    await ann.locator('.tb-lifebtn.minus').last().dispatchEvent('click');
    await ann.locator('.tb-undo:not([hidden])').click();
    await ann.locator('.tb-undo[hidden]').waitFor({ state: 'attached' });
    await ann.waitForTimeout(600);
    if (await life() !== was) throw new Error(`life is ${await life()}, it was ${was}`);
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
    await ann.getByText('Report a problem…').click();
    await ann.locator('.tb-report textarea').fill('The smoke test says hello');
    await button(ann, 'Send report').click();
    await ann.getByText('Report saved').waitFor();
    if (fs.readdirSync(path.join(DATA, 'reports')).length !== 1) throw new Error('no report on disk');
  });
  await step('concede, then sideboard for game two', async () => {
    shown = bob;
    await bob.locator('[aria-label="Table menu"]').click();
    await bob.getByText('Concede', { exact: true }).last().click();
    await bob.locator('button:visible', { hasText: 'Concede' }).last().click();
    await button(bob, 'Next game').click();
    await bob.locator('.side-row').first().waitFor();
    await bob.locator('[data-first=draw]').click();
  });
  await step('Commander against a bot', async () => {
    const cat = shown = await player('cat');
    await button(cat, 'Create game').click();
    await cat.click('[data-mode=commander]');
    await cat.locator('[data-add-bot]').first().click();
    for (let i = 0; i < 2; i++) { await cat.locator('[data-remove-seat]').first().click(); await cat.waitForTimeout(250); }
    await cat.locator('label.switch:has([data-opt=sandbox])').click(); // nothing by hand at this one
    await cat.locator('[data-opt=sandbox]:not(:checked)').waitFor({ state: 'attached' });
    await cat.locator('[data-deck=smoke-command]').click();
    await cat.locator('#readyBtn:not([disabled])').click();
    await cat.locator('#startBtn:not([disabled])').click();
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
  await step('pay by hand, and order triggers', async () => {
    const eve = shown = await player('eve');
    await eve.evaluate(() => localStorage.setItem('mtg.settings', JSON.stringify({ autoPay: false, autoOrder: false })));
    await home(eve);
    await button(eve, 'Create game').click();
    // against a person, not a bot: a bot passes at once, and the triggers would be gone before they could be counted
    const fay = await player('fay');
    await eve.waitForSelector('#waiting:not(.hidden)');
    await fay.goto(`${URL}?game=${await eve.locator('#waitCode').innerText()}`);
    for (const p of [eve, fay]) { await p.locator('[data-deck=smoke-triggers]').click(); await p.locator('#readyBtn:not([disabled])').click(); }
    await eve.locator('#startBtn:not([disabled])').click();
    for (const p of [eve, fay]) await keep(p);
    await eve.locator('.tb-mulligan').waitFor({ state: 'detached', timeout: 15000 });
    const l = await line(eve), f = await line(fay);
    if (f.state.turn.active === f.state.you) f.act({ type: 'endTurn' });
    f.close();
    for (let i = 0; i < 80 && !(l.state.turn?.active === l.state.you && l.state.turn.step === 'main1'); i++) await eve.waitForTimeout(250);
    // the board, put there by hand: two watchers, two Forests, and a bear to cast
    const me = l.state.you, named = (n) => (u) => l.state.cards[l.state.objects[u]?.card]?.name === n;
    const size = l.state.players.find((p) => p.id === me).counts.library;
    l.act({ type: 'peek', n: size }); await eve.waitForTimeout(300);
    const lib = l.state.peek.uids, want = [...lib.filter(named('Smoke Healer')).slice(0, 1), ...lib.filter(named('Smoke Reader')).slice(0, 1), ...lib.filter(named('Forest')).slice(0, 2), ...lib.filter(named('Grizzly Bears')).slice(0, 1)];
    l.act({ type: 'peekDone', hand: want }); await eve.waitForTimeout(300);
    const hand = () => l.state.zones.byPlayer[me].hand;
    for (const n of ['Smoke Healer', 'Smoke Reader', 'Forest', 'Forest']) { l.act({ type: 'move', uid: hand().find(named(n)), to: 'battlefield', free: true }); await eve.waitForTimeout(150); }
    for (let i = 0; i < 40 && l.state.zones.stack.length; i++) await eve.waitForTimeout(250);
    const bear = hand().find(named('Grizzly Bears'));
    await eve.locator(`.tb-obj[data-uid="${bear}"]`).dispatchEvent('dblclick');
    await eve.locator('.tb-pickbar', { hasText: 'pay for Grizzly Bears' }).waitFor();
    const lands = l.state.zones.battlefield.filter((u) => named('Forest')(u) && l.state.objects[u].controller === me);
    // the two Forests are one pile: two clicks in the same place take both
    await eve.locator(`.tb-obj[data-uid="${lands[1]}"]`).hover({ force: true }); await eve.waitForTimeout(500);
    const at = await eve.locator(`.tb-obj[data-uid="${lands[1]}"]`).boundingBox();
    for (let i = 0; i < 2; i++) await eve.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { delay: 40 });
    await eve.locator('.tb-pickbar button', { hasText: 'Cast (2)' }).waitFor();
    await eve.locator('.tb-pickbar button', { hasText: 'Cast' }).click();
    await eve.locator('.tb-orderlist').waitFor();
    await eve.locator('.tb-orderlist button', { hasText: 'Smoke Reader' }).click();
    if (SHOTS) await eve.screenshot({ path: path.join(SHOTS, 'order.png') });
    await eve.locator('.tb-dialog button', { hasText: 'Done' }).click();
    await eve.locator('.tb-orderlist').waitFor({ state: 'detached' });
    for (let i = 0; i < 20 && l.state.zones.stack.length !== 2; i++) await eve.waitForTimeout(100);
    if (l.state.zones.stack.length !== 2) throw new Error(`${l.state.zones.stack.length} triggers on the stack, not 2`);
    l.close();
  });
  await step('change a password; the host resets one', async () => {
    shown = ann;
    const old = await ann.evaluate(() => sessionStorage.getItem('mtg.auth'));
    await ann.evaluate(() => sessionStorage.removeItem('mtg.game')); // else the page goes back to her table while the gear is being clicked
    await home(ann);
    await ann.locator('button:visible[aria-label*="ettings"]').first().click();
    await ann.locator('[data-tab=account]').click();
    await ann.fill('#pwNow', 'smoke-ann-1'); await ann.fill('#pwNew', 'smoke-ann-2'); await ann.fill('#pwAgain', 'smoke-ann-2');
    await button(ann, /^Change password$/).click();
    await ann.getByText('Password changed').waitFor();
    await ann.waitForTimeout(1500); // the socket drops and comes back under the new login
    if (/login/.test(ann.url()) || await ann.evaluate(() => sessionStorage.getItem('mtg.auth')) === old) throw new Error('this tab was signed out too');
    const reset = ann.locator('[data-reset-pw=bob]');
    await reset.click(); await reset.click();
    const temp = await ann.locator('.acct-temp').innerText();
    await bob.waitForURL(/login/);
    shown = bob;
    await bob.fill('#user', 'bob'); await bob.fill('#pw', temp); await bob.click('#go');
    await bob.getByText('The host gave you a temporary password').waitFor();
    if (SHOTS) await ann.screenshot({ path: path.join(SHOTS, 'account.png') });
  });
  for (const size of [5, 6, 8]) await step(`${size} players`, async () => {
    const page = shown = await player(`p${size}`);
    await button(page, 'Create game').click();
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
  await step('Tutorial', async () => { const dan = shown = await player('dan'); await dan.locator('#lobby button:visible', { hasText: 'Start the tutorial' }).first().click(); await button(dan, 'Let’s play').click(); await dan.waitForTimeout(500); });
} finally {
  await browser.close();
  await new Promise((ok) => { server.on('exit', ok); server.kill(); });
  fs.rmSync(DATA, { recursive: true, force: true });
}
if (problems.length) { console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('\nEvery screen opened and played without an error.');
