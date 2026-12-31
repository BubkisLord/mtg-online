// temporary: pictures of the choosing prompt on the real table client (table-dev.html), at three sizes
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { buildIndex, paths } from '../server/scryfall/index.js';
import { oracleFixture, freePort, scryCard, twoFaced } from '../test/helpers.js';
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
fs.mkdirSync(paths(DATA).dir, { recursive: true });
fs.writeFileSync(paths(DATA).index, JSON.stringify(buildIndex([...oracleFixture(), twoFaced('transform', ["Jace, Vryn's Prodigy", '{1}{U}', 'Legendary Creature — Human Wizard', '{T}: Draw a card, then discard a card.', '0/2'], ['Jace, Telepath Unbound', '', 'Legendary Planeswalker — Jace', '+1: Up to one target creature gets -2/-0 until your next turn.']), scryCard(['Hallowed Fountain', '', 'Land — Plains Island', '({T}: Add {W} or {U}.)'], 960), scryCard(['Detention Sphere', '{1}{W}{U}', 'Enchantment', 'When this enters, you may exile target nonland permanent.'], 961)])));
fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ scryfall: { autoRefresh: false } }));
const port = await freePort();
const server = spawn(process.execPath, ['server/index.js'], { cwd: process.env.APP || '.', env: { ...process.env, MTG_DATA: DATA, MTG_CONFIG: path.join(DATA, 'config.json'), PORT: port, HOST: '127.0.0.1', LIBRARY_SYNC: '0', PUBLIC_IP: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => server.stdout.on('data', (d) => /listening/.test(d) && ok()));
const URL = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();
const SIZES = { desktop: { viewport: { width: 1440, height: 810 } }, phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, tall: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } };
// each runs in the page: (ctx, helpers) -> opens a choice
const SCENES = {
  '1-one-target': ['1v1', `ui.pickOnTable('Pacifism: click the creature it enchants', opts(theirs), { source: mine[0] })`],
  '2-count-none': ['1v1', `ui.pickOnTable('Plaguecrafter: click the 2 permanents to sacrifice', opts(mine), { min: 2, max: 2 })`],
  '3-count-one': ['1v1', `ui.pickOnTable('Plaguecrafter: click the 2 permanents to sacrifice', opts(mine), { min: 2, max: 2 }); hit(mine[0])`],
  '4-count-ready': ['1v1', `ui.pickOnTable('Plaguecrafter: click the 2 permanents to sacrifice', opts(mine), { min: 2, max: 2 }); hit(mine[0]); hit(mine[1])`],
  '5-long-optional': ['1v1', `ui.pickOnTable('Convoke Venerated Loxodon: click creatures to tap to help pay (each pays {1} or one mana of its colour; none: as few as it takes)', opts(mine), { min: 0, max: mine.length })`],
  '6-hand-discard': ['1v1', `ui.pickOnTable('Hand size is 7: click 2 cards in your hand to discard', opts(hand), { min: 2, max: 2, okLabel: 'Discard' }); hit(hand[1])`],
  '7-extra-button': ['1v1', `ui.pickOnTable('Sheltering Light: click a permanent to sacrifice, or pay 3 more', opts(mine), { extras: [{ value: 'mana', label: 'Pay 3 more' }] })`],
  '8-pay-by-hand': ['1v1', `ui.pickMany('Click the lands and other sources that pay for Serra Angel ({3}{W}{W})', (u) => mine.includes(u), 'Cast'); hit(mine[0]); hit(mine[1])`],
  '9-attach': ['1v1', `ui.pickTarget('Click the permanent to attach to', () => true, () => {})`],
  '10-four-players': ['ffa', `ui.pickOnTable('Decimate: choose up to 3 targets', [...opts(theirs), ...players], { min: 0, max: 3, okLabel: 'Done (none is fine)' }); hit(theirs[0])`],
  '11-sheet': ['1v1', `ui.pickCards('Search your library: choose up to 2 cards', opts([...hand, ...mine]), { min: 0, max: 2 })`],
};
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [size, view] of Object.entries(SIZES).filter(([k]) => !process.env.SIZE || k === process.env.SIZE)) {
  const page = await (await browser.newContext(view)).newPage();
  page.setDefaultTimeout(6000); page.on('pageerror', (e) => console.log(size, 'page error', e.message));
  await page.goto(URL); await page.click('#tabCreate');
  await page.fill('#user', size); await page.fill('#name', size); await page.fill('#pw', `shots-${size}-1`); await page.click('#go'); await page.waitForSelector('#decksBtn');
  for (const [name, [mock, js]] of Object.entries(SCENES)) {
    if (only && !only.some((o) => name.startsWith(`${o}-`))) continue;
    try {
      await page.goto(`${URL}table-dev.html?bare&mock=${mock}`); await page.waitForFunction(() => window.__table?.ctx?.nodes?.size > 4);
      await page.waitForTimeout(2600);
      const info = await page.evaluate(`(() => { const ctx = window.__table.ctx, ui = ctx.ui, st = ctx.state, me = ctx.me;
        const bf = st.zones.battlefield, of = (f) => bf.filter((u) => f(st.objects[u].controller) && !st.objects[u].attachedTo);
        const mine = of((c) => c === me), theirs = of((c) => c !== me), hand = st.zones.byPlayer[me].hand;
        const opts = (l) => l.map((u) => ({ value: u, label: st.cards[st.objects[u].card]?.name || 'Token' }));
        const players = st.players.filter((p) => p.id !== me).map((p) => ({ value: p.id, label: p.name }));
        const hit = (u) => ctx.nodes.get(u).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        ${js}; return null; })()`);
      await page.waitForTimeout(500);
      const over = await page.evaluate(() => { const b = document.querySelector('.tb-pickbar'); if (!b) return 'no bar'; const r = b.getBoundingClientRect(); const hits = [...document.querySelectorAll('.tb-pickable')].filter((n) => { const f = (n.querySelector('.tb-face') || n).getBoundingClientRect(); return f.left < r.right && f.right > r.left && f.top < r.bottom && f.bottom > r.top; }).map((n) => { const f = (n.querySelector('.tb-face') || n).getBoundingClientRect(); return Math.round(100 * (Math.min(f.right, r.right) - Math.max(f.left, r.left)) * (Math.min(f.bottom, r.bottom) - Math.max(f.top, r.top)) / (f.width * f.height)) + '%'; }); return `bar ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} buttons ${[...b.querySelectorAll('button')].map((x) => { const q = x.getBoundingClientRect(); return `${x.textContent}:${Math.round(q.width)}x${Math.round(q.height)}`; }).join(' ')} covers [${hits}]`; });
      console.log(size, name, over);
      await page.screenshot({ path: path.join(OUT, `${size}-${name}.png`) });
    } catch (e) { console.log(size, name, 'FAILED', e.message.split('\n')[0]); }
  }
}
await browser.close(); server.kill(); process.exit(0);
