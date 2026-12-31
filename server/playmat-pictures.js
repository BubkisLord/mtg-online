// The pictures players put up as playmats: data/playmats/<account>-<hash>.webp, named in the profile as pic:<account>-<hash>
// (public/playmats.js) and served at /mats/<name>.webp. Drawn again as WebP like every upload (sets-store.js cleanPicture).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { cleanPicture } from './sets-store.js';

export const MATS_KEPT = 3; // a player's last few: going back to one is a click, and a game under way may still show it
const NAME = /^([a-z0-9-]{1,24})-([0-9a-f]{12})\.webp$/;
const dirOf = (dataDir) => path.join(dataDir, 'playmats');

// Newest first: the ids of a player's own pictures.
export function matPictures(account, { dataDir = DATA_DIR } = {}) {
  const dir = dirOf(dataDir);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* none yet */ }
  return names.filter((n) => NAME.exec(n)?.[1] === account).map((n) => ({ n, at: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at).map(({ n }) => `pic:${n.slice(0, -5)}`);
}
export async function saveMatPicture(account, bytes, { dataDir = DATA_DIR } = {}) {
  const picture = await cleanPicture(bytes, { side: 2000 });
  const dir = dirOf(dataDir), name = `${account}-${crypto.createHash('sha256').update(picture).digest('hex').slice(0, 12)}`, file = path.join(dir, `${name}.webp`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${file}.tmp`, picture);
  fs.renameSync(`${file}.tmp`, file);
  const id = `pic:${name}`;
  for (const old of matPictures(account, { dataDir }).filter((x) => x !== id).slice(MATS_KEPT - 1)) fs.rmSync(path.join(dir, `${old.slice(4)}.webp`), { force: true });
  return id;
}
// /mats/<name> -> the file, or null
export function matFile(name, dataDir = DATA_DIR) {
  if (!NAME.test(name)) return null;
  const file = path.join(dirOf(dataDir), name);
  return fs.existsSync(file) ? file : null;
}
export function dropMatPictures(account, { dataDir = DATA_DIR } = {}) {
  for (const id of matPictures(account, { dataDir })) fs.rmSync(path.join(dirOf(dataDir), `${id.slice(4)}.webp`), { force: true });
}
