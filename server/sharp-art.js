// Card art big enough for a playmat. Scryfall's is 626 pixels across and a mat is up to 2,500, so the host's graphics card redraws it
// at four times the size (Real-ESRGAN, a few seconds), once per picture: /art/m/<oracleId>/<printId>.webp, kept in data/art/mats/.
// Optional: without `realesrgan-ncnn-vulkan` installed (README), or when it fails, the mat shows Scryfall's own picture.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cachedPrintArt } from './scryfall/prints.js';

const WIDTH = 2400, WAITING = 12; // most pictures in line at once: anyone can ask
const NAME = /^[0-9a-f-]{36}\/([0-9a-f-]{36})\.webp$/;
const TOOL = 'realesrgan-ncnn-vulkan';
const inflight = new Map();
let line = Promise.resolve(), missing = false; // one at a time: the host may be playing on the same graphics card

const run = (from, to) => new Promise((ok, no) => {
  execFile(process.env.MTG_UPSCALER || TOOL, ['-i', path.resolve(from), '-o', path.resolve(to), '-n', 'realesrgan-x4plus'], { timeout: 90000, maxBuffer: 1 << 24 }, (e) => (e ? no(e) : ok()));
});

// -> { file, sharp }: the big picture, or Scryfall's own when there can't be one; null: no such printing
export async function matArt(dataDir, name, { upscale = run, fetchFn } = {}) {
  const m = NAME.exec(name);
  if (!m) return null;
  const dir = path.join(dataDir, 'art', 'mats'), file = path.join(dir, `${m[1]}.webp`);
  if (fs.existsSync(file)) return { file, sharp: true };
  const small = await cachedPrintArt(dataDir, name.replace(/webp$/, 'jpg'), fetchFn ? { fetchFn } : {});
  if (!small) return null;
  if (!inflight.has(file)) {
    if ((missing && upscale === run) || inflight.size >= WAITING) return { file: small, sharp: false };
    const job = line.then(() => redraw(small, file, dir, upscale)).finally(() => inflight.delete(file));
    line = job.catch(() => { /* the next in line still goes */ });
    inflight.set(file, job);
  }
  try { await inflight.get(file); return { file, sharp: true }; } catch (e) {
    if (e.code === 'ENOENT' && upscale === run) { if (!missing) console.log(`Playmats show card art at its normal size: ${TOOL} isn't installed (README)`); missing = true; } else console.warn(`playmat art ${m[1]}: ${e.message}`);
    return { file: small, sharp: false };
  }
}
async function redraw(small, file, dir, upscale) {
  const { default: sharp } = await import('sharp');
  fs.mkdirSync(dir, { recursive: true });
  const big = `${file}.${process.pid}.png`, tmp = `${file}.${process.pid}.tmp`;
  try {
    await upscale(small, big);
    await sharp(big).resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality: 88 }).toFile(tmp);
    fs.renameSync(tmp, file);
  } finally { for (const f of [big, tmp]) fs.rmSync(f, { force: true }); }
}
