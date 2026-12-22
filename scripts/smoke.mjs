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
const index = buildIndex([...oracleFixture(), leader]);
fs.mkdirSync(paths(DATA).dir, { recursive: true });
fs.writeFileSync(paths(DATA).index, JSON.stringify(index));
fs.mkdirSync(path.join(DATA, 'decks'));
const db = new CardDB(index);
const deck = (id, name, list, opts) => fs.writeFileSync(path.join(DATA, 'decks', `${id}.json`), JSON.stringify({ ...deckOf(db, id, list, opts), name }));
deck('smoke-duel', 'Smoke Duel', { Forest: 20, Mountain: 20, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Gray Ogre': 4, 'Lightning Bolt': 4, 'Giant Growth': 4 });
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
    await cat.locator('[data-deck=smoke-command]').click();
    await cat.locator('#readyBtn:not([disabled])').click();
    await cat.locator('#startBtn:not([disabled])').click();
    await keep(cat);
    await cat.locator('.tb-mulligan').waitFor({ state: 'detached', timeout: 15000 }); // the bot decides on its hand
    await railFits(cat);
    if (await cat.getByText('away', { exact: true }).count()) throw new Error('the bot is shown as away');
  });
  await step('Tutorial', async () => { const dan = shown = await player('dan'); await dan.locator('#lobby button:visible', { hasText: 'Start the tutorial' }).first().click(); await button(dan, 'Let’s play').click(); await dan.waitForTimeout(500); });
} finally {
  await browser.close();
  await new Promise((ok) => { server.on('exit', ok); server.kill(); });
  fs.rmSync(DATA, { recursive: true, force: true });
}
if (problems.length) { console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('\nEvery screen opened and played without an error.');
