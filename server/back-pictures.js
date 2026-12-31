// The logos and pictures players put on their card backs: data/backs/<account>-<hash>.webp, named inside a back's own string
// (public/sleeves.js, u: and up:) and served at /backs/<name>.webp. The browser turns an SVG into a picture before sending it
// (public/back-editor.js), so only pictures arrive, and each is drawn again like every upload (sets-store.js cleanPicture).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { cleanPicture } from './sets-store.js';
import { uploadsIn } from '../public/sleeves.js';

export const BACKS_KEPT = 12; // the last few a player put up; one that a back still shows is kept as well
const NAME = /^([a-z0-9-]{1,24})-([0-9a-f]{12})\.webp$/;
const dirOf = (dataDir) => path.join(dataDir, 'backs');

// Newest first: the names of a player's own pictures.
export function backPictures(account, { dataDir = DATA_DIR } = {}) {
  const dir = dirOf(dataDir);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* none yet */ }
  return names.filter((n) => NAME.exec(n)?.[1] === account).map((n) => ({ n, at: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at).map(({ n }) => n.slice(0, -5));
}
// sleeves: every back in use (all decks' and every default), so none of them loses its picture
export async function saveBackPicture(account, bytes, { dataDir = DATA_DIR, sleeves = () => [] } = {}) {
  const picture = await cleanPicture(bytes, { side: 1024 });
  const dir = dirOf(dataDir), name = `${account}-${crypto.createHash('sha256').update(picture).digest('hex').slice(0, 12)}`, file = path.join(dir, `${name}.webp`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${file}.tmp`, picture);
  fs.renameSync(`${file}.tmp`, file);
  const old = backPictures(account, { dataDir }).filter((x) => x !== name).slice(BACKS_KEPT - 1);
  if (old.length) {
    const used = new Set(sleeves().flatMap(uploadsIn));
    for (const x of old) if (!used.has(x)) fs.rmSync(path.join(dir, `${x}.webp`), { force: true });
  }
  return name;
}
// /backs/<name> -> the file, or null
export function backFile(name, dataDir = DATA_DIR) {
  if (!NAME.test(name)) return null;
  const file = path.join(dirOf(dataDir), name);
  return fs.existsSync(file) ? file : null;
}
export function dropBackPictures(account, { dataDir = DATA_DIR } = {}) {
  for (const name of backPictures(account, { dataDir })) fs.rmSync(path.join(dirOf(dataDir), `${name}.webp`), { force: true });
}
