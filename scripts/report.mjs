// Problem reports from the table (server/reports.js), kept in data/reports.
//   npm run report                     the list, newest first
//   npm run report -- show <file>      the note, and what happened: every step in words
//   npm run report -- replay <file>    play it again with today's code: does it still go the same way?
//   npm run report -- test <file> [name]   turn it into a test: test/reports/<name>.json.gz and test/report-<name>.test.js
// <file> is a name from the list, or a path. "last" is the newest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listReports, readReport, replayReport, comparable } from '../server/reports.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cmd = 'list', given, name] = process.argv.slice(2);
const file = given === 'last' ? listReports()[0] : given;
const head = (r) => `${r.at.slice(0, 16).replace('T', ' ')}  ${r.code}  ${r.mode}, turn ${r.turn}  ${r.auto ? 'automatic' : `by ${r.by || 'someone'}`}: ${r.note || '(no note)'}`;
const stepText = (s) => ('tick' in s ? 'the timer ran out' : 'clock' in s ? 'the turn clock stopped or started' : s.log ? `log: ${s.log}` : `${s.who}${s.auto ? ' (out of time)' : ''} ${JSON.stringify(s.action)}`);
const describe = (r, i, result, said) => {
  const who = (r.start || r.end).players.find((p) => p.id === result.step.pid)?.name;
  return `${String(i + 1).padStart(3)}  ${stepText({ ...result.step, who })}${result.error ? `\n       REFUSED: ${result.error.message}` : ''}${said.map((t) => `\n       ${t}`).join('')}`;
};
function play(r, print) {
  let seq = r.start.eventSeq;
  return replayReport(r, { onStep: (res, i, g) => {
    const said = g.events.filter((e) => e.seq > seq && e.text).map((e) => e.text);
    seq = g.eventSeq;
    if (print) console.log(describe(r, i, res, said));
  } });
}

try {
  if (cmd === 'list') {
    const all = listReports();
    if (!all.length) console.log('No reports yet.');
    for (const f of all) { try { console.log(`${f}\n  ${head(readReport(f))}`); } catch (e) { console.log(`${f}\n  could not be read: ${e.message}`); } }
  } else if (!file) throw new Error(`Which report? npm run report -- ${cmd} <file> (or "last")`);
  else if (cmd === 'show') {
    const r = readReport(file);
    console.log(`${head(r)}\nServer version ${r.version || 'unknown'}\n`);
    if (r.start) play(r, true); else console.log(r.end.events.filter((e) => e.text).slice(-50).map((e) => e.text).join('\n'));
  } else if (cmd === 'replay') {
    const r = readReport(file), { game, results } = play(r, false);
    const changed = results.findIndex((x) => (x.error?.message || null) !== (x.step.error || null));
    const same = JSON.stringify(comparable(game)) === JSON.stringify(comparable(r.end));
    console.log(head(r));
    if (same) console.log(`\n${results.length} steps, and it ends exactly as it did then: whatever went wrong is still there.`);
    else if (changed >= 0) console.log(`\nStep ${changed + 1} goes differently now: then ${results[changed].step.error ? `"${results[changed].step.error}"` : 'it went through'}, now ${results[changed].error ? `"${results[changed].error.message}"` : 'it goes through'}.`);
    else {
      const was = comparable(r.end).log, now = comparable(game).log, i = now.findIndex((t, k) => t !== was[k]);
      console.log(`\nIt ends differently now.${i >= 0 ? ` The log first differs at:\n  then: ${was[i] ?? '(nothing)'}\n  now:  ${now[i]}` : ''}`);
    }
  } else if (cmd === 'test') {
    const r = readReport(file);
    if (!r.start) throw new Error('That report has no steps to play, so it can’t be made into a test');
    const id = String(name || r.note || r.code).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'game';
    const data = path.join(ROOT, 'test', 'reports', `${id}.json.gz`), test = path.join(ROOT, 'test', `report-${id}.test.js`);
    if (fs.existsSync(test)) throw new Error(`${path.relative(ROOT, test)} is there already: give another name`);
    fs.mkdirSync(path.dirname(data), { recursive: true });
    fs.copyFileSync(fs.existsSync(file) ? file : path.join(process.env.MTG_DATA || path.join(ROOT, 'data'), 'reports', file), data);
    const last = r.steps.length;
    fs.writeFileSync(test, `// From a problem report (${r.at.slice(0, 10)}, ${r.mode}, turn ${r.turn}): ${JSON.stringify(r.note)}
// The game is played again from the start of an earlier turn (server/reports.js replayReport).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReport, replayReport } from '../server/reports.js';

const report = readReport('test/reports/${id}.json.gz');

test(${JSON.stringify(`report: ${(r.note || r.code).split('\n')[0].slice(0, 80)}`)}, () => {
  // ${last} steps. \`npm run report -- show test/reports/${id}.json.gz\` prints them; { until: n } stops before step n + 1.
  const { game, results } = replayReport(report, { until: ${last} });
  assert.equal(results.at(-1).error, null);
  assert.fail('Say what should be true here, then remove this line'); // e.g. assert.equal(game.players[0].life, 17)
});
`);
    console.log(`Wrote ${path.relative(ROOT, data)} and ${path.relative(ROOT, test)}. The test fails until you say what should have happened.`);
  } else throw new Error('Use: npm run report [-- show|replay|test <file>]');
} catch (e) { console.error(e.message); process.exit(1); }
