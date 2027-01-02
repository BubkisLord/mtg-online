// The one-off effects, conditions, counts and filters of loaded-kit.js are told apart by name alone: two files that pick the same name
// would quietly change each other's cards (Genesis Hydra and Genesis Ultimatum did).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('no two files give a one-off effect the same name', () => {
  const dir = new URL('../server/game/', import.meta.url), seen = new Map(), twice = [];
  for (const file of readdirSync(dir).filter((f) => /^effects.*\.js$/.test(f))) {
    let kit = null;
    for (const line of readFileSync(new URL(file, dir), 'utf8').split('\n')) {
      const open = /^Object\.assign\((FX|IFS|NUM|OK|WORDS), \{/.exec(line);
      if (open) kit = open[1]; else if (/^\}\);/.test(line)) kit = null;
      const name = kit && !open && /^ {2}'?(\w+)'?\s*(?:\(|:)/.exec(line)?.[1];
      if (!name) continue;
      const key = `${kit}.${name}`;
      if (seen.has(key)) twice.push(`${key}: ${seen.get(key)} and ${file}`); else seen.set(key, file);
    }
  }
  assert.ok(seen.size > 300, 'the names are read');
  assert.deepEqual(twice, []);
});
