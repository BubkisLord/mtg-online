// The app's own files over HTTP: compressed, with an ETag so an unchanged file is answered "not modified"
// rather than sent again, and with the page naming every module up front (modulepreload) so the browser asks
// for them together instead of finding them one import at a time.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';

export const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const SHRINKS = new Set(['.html', '.js', '.css', '.json', '.svg']);
const SMALL = 1024; // not worth compressing below this
const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);
const packers = {
  br: (data) => brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
  gzip: (data) => gzip(data, { level: 6 }),
};

// The best encoding the browser takes: 'br', 'gzip' or null.
export function encodingFor(req) {
  const takes = String(req?.headers?.['accept-encoding'] || '').toLowerCase().split(',').map((s) => s.trim()).filter((s) => !/;\s*q=0(\.0*)?$/.test(s)).map((s) => s.split(';')[0]);
  return takes.includes('br') ? 'br' : takes.includes('gzip') ? 'gzip' : null;
}

// Text files stay in memory, whole and compressed, until they change on disk.
const kept = new Map(); // path -> { key, data, etag, packed: { br, gzip } }
const etagOf = (data) => `"${createHash('sha1').update(data).digest('base64url')}"`;
async function textFile(full) {
  const st = await fs.promises.stat(full), key = `${st.mtimeMs}:${st.size}`;
  const have = kept.get(full);
  if (have?.key === key) return have;
  const data = await fs.promises.readFile(full);
  const entry = { key, data, etag: etagOf(data), packed: {} };
  kept.set(full, entry);
  return entry;
}

// Every module a script loads as it starts (not the ones it asks for later with import()), itself first.
export async function moduleGraph(entry) {
  const seen = new Set(), next = [entry];
  while (next.length) {
    const full = next.shift();
    if (seen.has(full)) continue;
    let text;
    try { text = (await textFile(full)).data.toString('utf8'); } catch { continue; }
    seen.add(full);
    for (const m of text.matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/gm)) next.push(path.resolve(path.dirname(full), m[1]));
  }
  return [...seen];
}
const pages = new Map(); // page -> { key, …entry }
async function pageFile(full, root) {
  const base = await textFile(full), html = base.data.toString('utf8');
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => path.resolve(root, m[1].replace(/^\//, '')));
  if (!entries.length) return base;
  const files = [...new Set((await Promise.all(entries.map(moduleGraph))).flat())].map((f) => path.relative(root, f).split(path.sep).join('/'));
  const key = `${base.etag}|${files.join()}`;
  if (pages.get(full)?.key === key) return pages.get(full);
  const data = Buffer.from(html.replace('</head>', `${files.map((f) => `<link rel="modulepreload" href="/${f}">\n`).join('')}</head>`));
  const entry = { key, data, etag: etagOf(data), packed: {} };
  pages.set(full, entry);
  return entry;
}

const notModified = (req, etag) => String(req?.headers?.['if-none-match'] || '').split(',').some((t) => t.trim().replace(/^W\//, '') === etag);

// Send a file. `root`: the public folder, when the file is one of the app's own (pages get their preloads).
export async function sendFile(res, full, { cache = 'no-cache', headers = {}, root = null } = {}) {
  const req = res.req, ext = path.extname(full).toLowerCase();
  const head = { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': cache, 'x-content-type-options': 'nosniff', ...headers };
  try {
    if (!root || !SHRINKS.has(ext)) { // pictures and fonts: as they are
      const st = await fs.promises.stat(full);
      if (!st.isFile()) throw new Error('not a file');
      const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
      if (notModified(req, etag)) { res.writeHead(304, { ...head, etag }); return res.end(); }
      const data = await fs.promises.readFile(full);
      res.writeHead(200, { ...head, etag, 'content-length': data.length });
      return res.end(data);
    }
    const f = ext === '.html' ? await pageFile(full, root) : await textFile(full);
    Object.assign(head, { etag: f.etag, vary: 'accept-encoding' });
    if (notModified(req, f.etag)) { res.writeHead(304, head); return res.end(); }
    const enc = f.data.length >= SMALL ? encodingFor(req) : null;
    const body = enc ? await (f.packed[enc] ||= packers[enc](f.data)) : f.data;
    res.writeHead(200, { ...head, ...(enc && { 'content-encoding': enc }), 'content-length': body.length });
    return res.end(body);
  } catch {
    if (res.headersSent) return res.end();
    res.writeHead(404);
    return res.end('Not found');
  }
}

// A JSON answer; long ones (a card search, a deck library) are compressed.
export function sendJson(res, code, body, headers = {}) {
  const text = JSON.stringify(body), head = { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers };
  if (text.length < 4096 || !String(res.req?.headers?.['accept-encoding'] || '').includes('gzip')) { res.writeHead(code, head); return res.end(text); }
  zlib.gzip(text, { level: 4 }, (err, data) => {
    if (res.destroyed) return;
    res.writeHead(code, err ? head : { ...head, 'content-encoding': 'gzip', vary: 'accept-encoding' });
    res.end(err ? text : data);
  });
}
