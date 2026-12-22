// Sim reports for reviews: a deck against the three baseline decks, bot against bot (scripts/win-rate.mjs). Played in a
// process of its own, at low priority and one deck at a time, so a game night on the same PC doesn't feel it.
//   makeSims({ onProgress, onDone }) -> { start(deckId, stamp), running(deckId) -> null | { done, of } }
//   onDone(deckId, stamp, report | null, error)   report: { at, games, level, against: [{ id, name, wins, losses, draws, unfinished, winRate, interval }] }
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'win-rate.mjs');
export const BASELINES = ['baseline/red-aggro.txt', 'baseline/wu-control.txt', 'baseline/bg-midrange.txt'];
const GAMES = Math.max(BASELINES.length, Number(process.env.SIM_GAMES) || 200);
const share = (i) => Math.floor(GAMES / BASELINES.length) + (i < GAMES % BASELINES.length ? 1 : 0);
const threads = () => Math.max(1, Math.min(2, os.cpus().length - 2));

function play(deckId, against, games, onGames) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, deckId, against, '--games', String(games), '--threads', String(threads()), '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW); } catch { /* not allowed here: it runs as it is */ }
    const stop = () => child.kill();
    process.once('exit', stop);
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); const m = [...String(d).matchAll(/(\d+) of \d+ games/g)].at(-1); if (m) onGames(Number(m[1])); });
    child.on('error', reject);
    child.on('close', () => { process.off('exit', stop); try { resolve(JSON.parse(out)); } catch { reject(new Error(err.trim().split('\n').at(-1) || 'the games could not be played')); } });
  });
}

export function makeSims({ onProgress = () => {}, onDone }) {
  const jobs = new Map(); // deckId -> { stamp, done }
  let busy = Promise.resolve();
  async function run(deckId, stamp) {
    const job = jobs.get(deckId), against = [];
    let report = null, error = null;
    try {
      for (const [i, b] of BASELINES.entries()) {
        const before = job.done;
        const r = await play(deckId, b, share(i), (n) => { job.done = before + n; onProgress(deckId); });
        job.done = before + share(i);
        against.push({ id: r.decks[1].id, name: r.decks[1].name, wins: r.wins[0], losses: r.wins[1], draws: r.draws, unfinished: r.unfinished, winRate: r.winRate[0], interval: r.interval[0] });
        report = { at: new Date().toISOString(), games: GAMES, level: r.level, against };
      }
    } catch (e) { report = null; error = e.message; console.warn(`sim report for ${deckId}: ${e.message}`); }
    jobs.delete(deckId);
    onDone(deckId, stamp, report, error);
  }
  return {
    start(deckId, stamp) { if (jobs.has(deckId)) return; jobs.set(deckId, { stamp, done: 0 }); busy = busy.then(() => run(deckId, stamp)); },
    running: (deckId) => { const j = jobs.get(deckId); return j ? { done: j.done, of: GAMES } : null; },
  };
}
