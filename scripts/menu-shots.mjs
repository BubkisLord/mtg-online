// temporary: pictures of a deck's three-dot menu, by touch on a phone and by mouse on a desktop
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { CardDB } from '../server/scryfall/cards.js';
import { oracleFixture, deckOf, freePort } from '../test/helpers.js';
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
fs.mkdirSync(paths(DATA).dir, { recursive: true });
const index = buildIndex(oracleFixture()), db = new CardDB(index);
fs.writeFileSync(paths(DATA).index, JSON.stringify(index));
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));
fs.mkdirSync(path.join(DATA, 'decks'));
const deck = (id, name, extra = {}) => fs.writeFileSync(path.join(DATA, 'decks', `${id}.json`), JSON.stringify({ ...deckOf(db, id, { Forest: 20, Mountain: 20, 'Grizzly Bears': 4, 'Hill Giant': 4, 'Gray Ogre': 4, 'Lightning Bolt': 4, 'Giant Growth': 4 }), name, ...extra }));
for (const [i, n] of ['Gruul Bears', 'Burn Them All', 'Giants of the Northern Reach'].entries()) deck(`own-${i}`, n, { owner: 'mitch' });
for (const [i, n] of ['Riders of Rohan', 'Temur Roar', 'Mardu Surge', 'Jeskai Striker'].entries()) deck(`lib-${i}`, n, { owner: 'library', tags: ['precon'] });
const port = await freePort();
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, MTG_DATA: DATA, MTG_CONFIG: path.join(DATA, 'config.json'), PORT: port, HOST: '127.0.0.1', LIBRARY_SYNC: '0', PUBLIC_IP: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => server.stdout.on('data', (d) => /listening/.test(d) && ok()));
const URL = `http://127.0.0.1:${port}/`, browser = await chromium.launch();
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const open = async (name, view, create = true) => {
  const page = await (await browser.newContext(view)).newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => console.log(name, 'page error', e.message));
  await page.goto(URL);
  if (create) { await page.click('#tabCreate'); await page.fill('#user', name); await page.fill('#name', name); }
  else await page.fill('#user', name);
  await page.fill('#pw', `shots-${name}-1`); await page.click('#go'); await page.waitForSelector('#decksBtn');
  const later = page.locator('button:visible', { hasText: 'Not now' }); if (await later.count()) await later.first().click();
  await page.click('#decksBtn'); await page.locator('.deck-dots').first().waitFor();
  return page;
};
const shot = async (p, n) => { await p.waitForTimeout(600); await p.screenshot({ path: path.join(OUT, `${n}.png`) }); };
const dots = (p, name) => p.locator('.deck-cell', { hasText: name }).locator('.deck-dots');
const info = (p) => p.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return `menu ${[r.left, r.top, r.width, r.height].map(Math.round)} of ${innerWidth}x${innerHeight}; rows ${[...document.querySelectorAll('.menu button')].map((b) => `${b.textContent} ${Math.round(b.getBoundingClientRect().height)}`)}`; });
const run = async (n, f) => { try { await f(); } catch (e) { console.log(n, 'FAILED', e.message.split('\n').slice(0, 3).join(' ')); } };
await run('desktop', async () => {
  const d = await open('mitch', { viewport: { width: 1440, height: 810 } });
  await shot(d, 'desktop-1-library');
  await dots(d, 'Gruul Bears').focus(); await d.keyboard.press('Enter'); console.log('desktop', await info(d)); await shot(d, 'desktop-2-menu-keyboard'); await d.keyboard.press('Escape');
  await dots(d, 'Gruul Bears').click(); await d.locator('.menu').getByText('Rename').click(); await shot(d, 'desktop-3-rename'); await d.keyboard.press('Escape');
  await d.locator('.deck-tile', { hasText: 'Gruul Bears' }).click(); await d.locator('#bList').getByText('Hill Giant').first().waitFor(); await shot(d, 'desktop-4-deckbuilder');
});
await run('phone', async () => {
  const p = await open('mitch', PHONE, false);
  await shot(p, 'phone-1-library');
  await dots(p, 'Gruul Bears').tap(); console.log('phone', await info(p)); await shot(p, 'phone-2-menu');
  const t = await p.locator('.deck-tile', { hasText: 'Burn Them All' }).boundingBox();
  await p.touchscreen.tap(30, t.y + 30); await p.waitForTimeout(300);
  console.log('tap beside: menu', await p.locator('.menu').count(), 'library', await p.locator('#decks').isVisible());
  for (const [i, w] of ['Rename', 'Customise', 'Export', 'Delete'].entries()) { await dots(p, 'Gruul Bears').tap(); await p.locator('.menu').getByText(w).tap(); await shot(p, `phone-${3 + i}-${w.toLowerCase()}`); if (w === 'Customise') { console.log('sideways', await p.evaluate(() => { const b = document.querySelector('.customise-dlg .dlg-body'); b.scrollTop = 9999; return `${b.scrollWidth} in ${b.clientWidth}`; })); await shot(p, 'phone-4b-customise-end'); await p.locator('[data-tab=art]').tap(); await p.waitForTimeout(1500); await shot(p, 'phone-4c-art'); } if (w === 'Export') { await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined })); await p.locator('#expCopy').tap(); await shot(p, 'phone-5b-copied'); } else await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  await dots(p, 'Gruul Bears').tap(); await p.locator('.menu').getByText('Clone').tap(); await shot(p, 'phone-7-cloned');
  const last = p.locator('.deck-dots').last(); await last.scrollIntoViewIfNeeded(); await last.tap(); console.log('phone last', await info(p)); await shot(p, 'phone-8-last-deck'); await p.touchscreen.tap(20, 20); await p.waitForTimeout(300);
  await p.locator('.deck-tile', { hasText: 'Burn Them All' }).tap(); await p.locator('#bq').waitFor(); await shot(p, 'phone-9-deckbuilder');
});
await run('guest', async () => { const g = await open('guest', PHONE); await dots(g, 'Temur Roar').tap(); console.log('guest', await info(g)); await shot(g, 'phone-10-precon-menu'); });
await browser.close(); server.kill(); process.exit(0);
