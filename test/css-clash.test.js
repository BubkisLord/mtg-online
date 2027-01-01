// The pages and the table share one document, so a page's bare `.name { … }` also restyles whatever the cards or the table call `name`.
// (The redesign's `.full-art` stretched full-art cards on the battlefield, and its `.ring` squashed the Ring's label.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, pub), 'utf8');
const TABLE = [...fs.readdirSync(new URL('table/', pub)).filter((f) => f.endsWith('.js')).map((f) => `table/${f}`), 'card-frame.js', 'preview.js'];
const OWN = new Set(['table.css', 'card-frame.css', 'preview.css', 'fonts.css']);
const SHARED = new Set(['hidden', 'small', 'num', 'ok', 'btn', 'input']); // meant for every screen, or harmless

function classesUsed() {
  const used = new Map(), add = (names, f) => { for (const c of names.split(/[\s.]+/)) if (/^[a-z][\w-]*$/.test(c)) used.set(c, f); };
  for (const f of TABLE) {
    const s = read(f);
    for (const m of s.matchAll(/class="([^"]*)"/g)) add(m[1].replace(/\$\{[^}]*\}/g, (x) => ` ${[...x.matchAll(/'([^']*)'/g)].map((y) => y[1]).join(' ')} `), f);
    for (const m of s.matchAll(/\bh\(\s*[`'][a-z0-9]+((?:\.[\w-]+)+)/g)) add(m[1], f);
    for (const m of s.matchAll(/class(?:es\.push|List\.(?:add|toggle))\(([^;]*?)\)/g)) for (const y of m[1].matchAll(/'([\w -]+)'/g)) add(y[1], f);
  }
  return used;
}

test('no page’s stylesheet restyles the cards or the table by accident', () => {
  const used = classesUsed(), clashes = [];
  for (const c of ['full-art', 'ring', 'tb-plate']) assert.ok(used.has(c), `${c} is found in the table's code`);
  for (const f of fs.readdirSync(pub).filter((x) => x.endsWith('.css') && !OWN.has(x))) {
    for (const rule of read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) {
      for (const sel of rule[1].split(',')) {
        const c = /^\.([\w-]+)(?::{1,2}[\w-]+(?:\([^)]*\))?)*$/.exec(sel.trim())?.[1];
        if (c && used.has(c) && !SHARED.has(c)) clashes.push(`${f}: ${sel.trim()} is also in ${used.get(c)}`);
      }
    }
  }
  assert.deepEqual(clashes, []);
});
