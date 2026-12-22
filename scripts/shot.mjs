// Dev tool: screenshot a page of a running local server, logged in, with headless Chromium.
//   node scripts/shot.mjs <url> <out.png> [--size 1600x900] [--player mitchell] [--wait 1500]
//                         [--eval "js run in the page before the shot (may be async)"] [--full]
// The login cookie is minted from data/accounts.json + data/secret.key, so it only works on the host.
// Uses `chromium` from the path, or the program in $CHROMIUM.
// Prints console errors from the page. Several shots can run at once (each gets its own browser).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { loadConfig, DATA_DIR } from '../server/config.js';
import { makeAuth, loadSecret, COOKIE } from '../server/auth.js';
import { makeAccounts } from '../server/accounts-store.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [url, out] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !['--full'].includes(args[i - 1])));
if (!url || !out) { console.error('usage: node scripts/shot.mjs <url> <out.png> [--size WxH] [--player id] [--wait ms] [--eval js] [--full]'); process.exit(2); }
const [W, H] = opt('--size', '1600x900').split('x').map(Number);
const accounts = makeAccounts({ file: path.join(DATA_DIR, 'accounts.json'), hosts: loadConfig().hosts });
const player = opt('--player', accounts.list()[0]?.id);
if (!player || (player !== 'spectator' && !accounts.get(player))) { console.error(player ? `No account "${player}" on this server` : 'No accounts yet: make one in the app first'); process.exit(1); }
const token = makeAuth({ secret: loadSecret(DATA_DIR), accounts }).issue(player === 'spectator' ? null : player);

const port = 9300 + Math.floor(Math.random() * 600);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shot-'));
const chrome = spawn(process.env.CHROMIUM || 'chromium', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(100); try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { /* starting */ } }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.on('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.on('message', (m) => {
  const msg = JSON.parse(m);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(`${msg.params.entry.text} ${msg.params.entry.url || ''}`);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
try {
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const u = new URL(url);
  await send('Network.setCookie', { name: COOKIE, value: token, domain: u.hostname, path: '/', httpOnly: true });
  await send('Page.navigate', { url });
  await sleep(Number(opt('--wait', 1500)));
  const js = opt('--eval');
  if (js) {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) errors.push('eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    else if (r.result?.result?.value !== undefined) console.log('eval result:', JSON.stringify(r.result.result.value));
    await sleep(Number(opt('--after', 600)));
  }
  let clip;
  if (args.includes('--full')) {
    const m = await send('Page.getLayoutMetrics');
    const { width, height } = m.result.cssContentSize || m.result.contentSize;
    clip = { x: 0, y: 0, width, height: Math.min(height, 8000), scale: 1 };
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log(`saved ${out}`);
  if (errors.length) console.log('page errors:\n  ' + errors.join('\n  '));
} finally {
  ws.close(); chrome.kill();
  setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 300);
}
