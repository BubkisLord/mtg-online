// `npm run password -- <username>`: a temporary password for an account, for a host who has forgotten their own (from the
// game, the host resets other players' in Settings > Account). The server can stay running: it reads the change itself.
import path from 'node:path';
import { DATA_DIR } from '../server/config.js';
import { makeAccounts } from '../server/accounts-store.js';

const accounts = makeAccounts({ file: path.join(DATA_DIR, 'accounts.json') });
const names = accounts.list().map((a) => a.id);
const who = process.argv[2];
if (!who) { console.log(`Usage: npm run password -- <username>\nAccounts: ${names.join(', ') || 'none yet'}`); process.exit(1); }
try {
  console.log(`Temporary password for ${who}: ${accounts.resetPassword(who)}\nLog in with it, then choose your own in Settings > Account. Every tab that was logged in as ${who} is signed out.`);
} catch (e) { console.error(`${e.message}: ${who}. Accounts: ${names.join(', ') || 'none yet'}`); process.exit(1); }
