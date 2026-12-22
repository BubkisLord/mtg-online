// The app's own files over HTTP (server/static.js): compressed, "not modified" when unchanged, modules named up front.
import './seed.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { sendFile, sendJson, encodingFor, moduleGraph } from '../server/static.js';
import { tempDir } from './helpers.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const dir = tempDir('static');
let server, port;
before(async () => {
  fs.writeFileSync(path.join(dir, 'a.js'), `export const a = 1;\n${'// padding\n'.repeat(300)}`);
  fs.writeFileSync(path.join(dir, 'pic.png'), Buffer.alloc(3000, 7));
  server = http.createServer((req, res) => {
    if (req.url === '/json') return sendJson(res, 200, { list: Array.from({ length: 2000 }, (_, i) => i) });
    if (req.url === '/small') return sendJson(res, 200, { ok: true });
    if (req.url.startsWith('/app/')) return sendFile(res, path.join(PUBLIC, req.url.slice(5)), { root: PUBLIC });
    return sendFile(res, path.join(dir, req.url), { root: dir });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  port = server.address().port;
});
after(() => server.close());
// http.get rather than fetch: fetch hides the encoding
const ask = (url, headers = {}) => new Promise((ok, no) => http.get({ port, host: '127.0.0.1', path: url, headers }, (r) => { const b = []; r.on('data', (c) => b.push(c)); r.on('end', () => ok({ code: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', no));

test('text is compressed the way the browser takes it', async () => {
  const plain = await ask('/a.js'), br = await ask('/a.js', { 'accept-encoding': 'gzip, deflate, br' }), gz = await ask('/a.js', { 'accept-encoding': 'gzip' });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(br.headers['content-encoding'], 'br');
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.deepEqual(zlib.brotliDecompressSync(br.body), plain.body);
  assert.deepEqual(zlib.gunzipSync(gz.body), plain.body);
  assert.ok(br.body.length < plain.body.length / 5);
  assert.equal(encodingFor({ headers: { 'accept-encoding': 'br;q=0, gzip' } }), 'gzip');
});

test('an unchanged file is not sent again; a changed one is', async () => {
  for (const f of ['/a.js', '/pic.png']) {
    const one = await ask(f), two = await ask(f, { 'if-none-match': one.headers.etag });
    assert.deepEqual([two.code, two.body.length], [304, 0], f);
  }
  const { etag } = (await ask('/a.js')).headers;
  fs.writeFileSync(path.join(dir, 'a.js'), 'export const a = 2;');
  const now = await ask('/a.js', { 'if-none-match': etag });
  assert.equal(now.code, 200);
  assert.equal(String(now.body), 'export const a = 2;');
  assert.equal((await ask('/missing.js')).code, 404);
});

test('the page names every module it starts with, and each one is there', async () => {
  const html = String((await ask('/app/index.html')).body);
  const named = [...html.matchAll(/rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(named.includes('app.js') && named.length > 5, named.join());
  for (const f of named) assert.ok(fs.existsSync(path.join(PUBLIC, f)), f);
  assert.ok(!named.includes('table/table.js'), 'asked for later, with import()');
  assert.ok((await moduleGraph(path.join(PUBLIC, 'table/table.js'))).some((f) => f.endsWith(`table${path.sep}overlays.js`)));
});

test('long JSON is compressed, short is not', async () => {
  const long = await ask('/json', { 'accept-encoding': 'gzip' });
  assert.equal(long.headers['content-encoding'], 'gzip');
  assert.equal(JSON.parse(zlib.gunzipSync(long.body)).list.length, 2000);
  assert.equal((await ask('/small', { 'accept-encoding': 'gzip' })).headers['content-encoding'], undefined);
});
