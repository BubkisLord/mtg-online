// `npm test`: runs every test/*.test.js file with node's test runner.
// - Lists the files itself: `node --test test/` stopped finding them in Node 22 (a folder isn't a pattern).
// - One test file per CPU core at a time (node's default leaves one core idle).
// - Keeps V8's compiled code between runs (NODE_COMPILE_CACHE, Node 22.1+; older versions ignore it), so the
//   ~130 test processes don't each compile the engine from scratch.
// Extra arguments go to node --test, e.g. `npm test -- --test-name-pattern=connive`; file names given
// as arguments run just those files.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const named = args.filter((a) => a.endsWith('.js'));
const flags = args.filter((a) => !a.endsWith('.js'));
const files = named.length ? named : fs.readdirSync(path.join(ROOT, 'test')).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join('test', f));
const cores = os.availableParallelism?.() ?? os.cpus().length;
const env = { ...process.env };
env.NODE_COMPILE_CACHE ??= path.join(os.tmpdir(), 'mtg-online-compile-cache');
const concurrency = flags.some((f) => f.startsWith('--test-concurrency')) ? [] : [`--test-concurrency=${Math.max(1, cores)}`];
const r = spawnSync(process.execPath, ['--test', ...concurrency, ...flags, ...files], { cwd: ROOT, stdio: 'inherit', env });
process.exit(r.status ?? 1);
