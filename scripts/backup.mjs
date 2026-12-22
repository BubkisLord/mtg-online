// `npm run backup`                      make a backup now
// `npm run backup -- list`              what there is
// `npm run backup -- restore [file]`    put one back (the newest, or the one named). Stop the server first.
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { DATA_DIR, loadConfig } from '../server/config.js';
import { listBackups, makeBackup, restoreBackup } from '../server/backup.js';

const { backupDir: dir, port } = loadConfig();
const [cmd = 'now', name] = process.argv.slice(2);
const running = () => new Promise((ok) => { const s = net.connect(Number(process.env.PORT || port), '127.0.0.1'); s.on('connect', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });

try {
  if (cmd === 'now') {
    const file = makeBackup({ dataDir: DATA_DIR, dir });
    console.log(file ? `Backed up to ${file}` : 'Nothing to back up yet: no accounts have been made.');
  } else if (cmd === 'list') {
    const all = listBackups(dir);
    console.log(all.length ? all.map((f) => `${path.basename(f)}  ${Math.ceil(fs.statSync(f).size / 1024)} KB`).join('\n') : `No backups in ${dir} yet.`);
  } else if (cmd === 'restore') {
    if (await running()) throw new Error('The server is running and would write over the restored files. Stop it, then run this again.');
    const file = name ? (fs.existsSync(name) ? name : path.join(dir, name)) : listBackups(dir)[0];
    if (!file) throw new Error(`No backups in ${dir} yet.`);
    const r = restoreBackup({ dataDir: DATA_DIR, dir, file });
    console.log(`Restored ${r.restored} files from ${file}.${r.before ? `\nWhat was there before is in ${r.before}` : ''}\nStart the server again. If this is a new computer, everyone has to log in again.`);
  } else throw new Error('Use: npm run backup [-- list | restore [file]]');
} catch (e) { console.error(e.message); process.exit(1); }
