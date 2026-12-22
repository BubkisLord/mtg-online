// Whose address the login limit counts (server/auth.js addressOf).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressOf } from '../server/auth.js';

test('behind a proxy on this machine it is the player’s; a claim from anywhere else is ignored', () => {
  assert.equal(addressOf('127.0.0.1', '203.0.113.7'), '203.0.113.7');
  assert.equal(addressOf('::1', 'made-up, 203.0.113.7'), '203.0.113.7', 'the proxy adds the last one');
  assert.equal(addressOf('::ffff:127.0.0.1', undefined), '::ffff:127.0.0.1');
  assert.equal(addressOf('198.51.100.4', '203.0.113.7'), '198.51.100.4');
  assert.equal(addressOf(undefined, undefined), 'unknown');
});
