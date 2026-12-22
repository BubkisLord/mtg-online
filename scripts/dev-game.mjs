// Dev tool: set up a real game on a running local server and keep the other seats connected, so the
// table can be opened (or screenshotted with scripts/shot.mjs) as the first player.
//   node scripts/dev-game.mjs [--port 3000] [--mode 1v1|ffa|commander] [--decks id,id,...] [--turns 3] [--stay-mulligan]
// Prints the game code, then stays running (holding seats 2..n) until killed.
import path from 'node:path';
import WebSocket from 'ws';
import { makeAccounts } from '../server/accounts-store.js';
import { loadConfig, DATA_DIR } from '../server/config.js';
import { makeAuth, loadSecret, COOKIE } from '../server/auth.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 3000));
const mode = opt('--mode', '1v1');
const n = mode === '1v1' ? 2 : Number(opt('--players', mode === 'ffa' ? 3 : 4));
const defaults = mode === 'commander'
  ? ['precon-eoc-world-shaper', 'precon-eoc-counter-intelligence', 'precon-msc-avengers-assemble', 'precon-tdc-temur-roar']
  : ['baseline-red-aggro', 'baseline-wu-control', 'baseline-bg-midrange', 'baseline-red-aggro'];
const decks = (opt('--decks') || defaults.join(',')).split(',');
const store = makeAccounts({ file: path.join(DATA_DIR, 'accounts.json'), hosts: loadConfig().hosts });
const auth = makeAuth({ secret: loadSecret(DATA_DIR), accounts: store });
const accounts = store.list().slice(0, n);
if (accounts.length < n) { console.error(`This server has ${accounts.length} accounts and ${mode} needs ${n}: make them in the app first (each tab can be a different player)`); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(account) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { cookie: `${COOKIE}=${auth.issue(account.id)}` } });
  const c = { ws, account, state: null, me: null, errors: [] };
  ws.on('message', (m) => {
    const msg = JSON.parse(m);
    if (msg.type === 'joined') c.me = msg.playerId;
    if (msg.type === 'state') c.state = msg.state;
    if (msg.type === 'error' && !/pass|respond/i.test(msg.message)) { c.errors.push(msg.message); console.error(`[${account.id}] ${msg.message}`); }
  });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.act = (action) => c.send({ type: 'action', action });
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}

const cs = accounts.map(client);
await Promise.all(cs.map((c) => c.open));
cs[0].send({ type: 'create' });
await sleep(300);
const code = cs[0].state.code;
for (const c of cs.slice(1)) { c.send({ type: 'join', code }); await sleep(150); }
// a new table starts from the host's last settings: put right what this script needs (it plays cards by hand)
for (const [key, value] of Object.entries({ mode, sandbox: true })) if (cs[0].state.options[key] !== value) { cs[0].send({ type: 'option', key, value }); await sleep(200); }
for (const [i, c] of cs.entries()) { c.send({ type: 'deck', id: decks[i % decks.length] }); await sleep(150); c.act({ type: 'ready', ready: true }); await sleep(150); }
cs[0].send({ type: 'start' });
await sleep(500);
if (cs[0].state.phase === 'lobby') { console.error('The game could not start (see above).'); process.exit(1); }
const flip = cs.find((c) => c.me === cs[0].state.choosing); // two players: the coin flip's winner plays first, then the hands are dealt
if (flip) { flip.act({ type: 'chooseFirst', choice: 'play' }); await sleep(300); }
if (!args.includes('--stay-mulligan')) {
  for (const c of cs) { c.act({ type: 'keep' }); await sleep(150); }
  await sleep(300);
  // play a few turns: each active player plays a land and a cheap spell from hand, then ends the turn
  const turns = Number(opt('--turns', 3));
  // everyone passes until the stack is empty (a trigger may have gone on it); choices are left to whoever has them
  const settle = async () => { for (let i = 0; i < 40 && (cs[0].state.zones.stack.length || cs[0].state.priority); i++) { for (const c of cs) if (c.state.priority && c.me !== c.state.priority.by) c.act({ type: 'pass' }); await sleep(150); } };
  for (let t = 0; t < turns; t++) {
    await settle();
    const s = cs[0].state;
    const active = cs.find((c) => c.me === s.turn.active);
    const hand = active.state.zones.byPlayer[active.me].hand.map((uid) => active.state.objects[uid]);
    const typeOf = (o) => active.state.cards[o.card]?.type || '';
    const land = hand.find((o) => /Land/.test(typeOf(o)));
    if (land) { active.act({ type: 'move', uid: land.uid, to: 'battlefield' }); await sleep(120); }
    const spell = hand.find((o) => o !== land && /Creature|Artifact|Enchantment/.test(typeOf(o)) && (active.state.cards[o.card]?.mv ?? 9) <= Math.ceil((t + 1) / n));
    if (spell) { active.act({ type: 'move', uid: spell.uid, to: 'battlefield', free: true }); await sleep(120); }
    await settle();
    active.act({ type: 'endTurn' }); await sleep(250);
  }
}
console.log(`GAME ${code}  (seat 1: ${accounts[0].id}; holding ${accounts.slice(1).map((a) => a.id).join(', ')})`);
console.log(`open http://localhost:${port}/?game=${code}`);
cs[0].ws.close(); // seat 1 is for you
setInterval(() => {}, 1 << 30);
