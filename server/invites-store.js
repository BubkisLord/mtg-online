// Invite codes, for a server where signing up needs one ("signup": "invite" in config.json): data/invites.json
//   { schema: 1, codes: { [code]: { by: account | null, at, usedBy?, usedAt? } } }
import crypto from 'node:crypto';
import { jsonFile } from './json-file.js';

export class InviteError extends Error {}
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
const tidy = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{5})(?=.)/, '$1-');

export function makeInvites({ file, each = 3 }) {
  const store = jsonFile(file, () => ({ schema: 1, codes: {} }));
  const { codes } = store.data;
  const mine = (id) => Object.entries(codes).filter(([, c]) => c.by === id);
  function make(by) {
    let code;
    do code = tidy(Array.from({ length: 10 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')); while (Object.hasOwn(codes, code));
    codes[code] = { by, at: new Date().toISOString() };
    store.save();
    return code;
  }
  const open = (code) => Object.hasOwn(codes, tidy(code)) && !codes[tidy(code)].usedAt;
  return {
    open,
    use(code, id) { Object.assign(codes[tidy(code)], { usedBy: id, usedAt: new Date().toISOString() }); store.save(); },
    // The host makes as many as they like; everyone else gets `each` in all.
    create(who) {
      if (!who.host && mine(who.player.id).length >= each) throw new InviteError(each ? `You have made all ${each} of your invites` : 'Only the host makes invites here');
      if (who.host && mine(who.player.id).filter(([, c]) => !c.usedAt).length >= 100) throw new InviteError('There are 100 unused codes already');
      return make(who.player.id);
    },
    // For the very first account: printed where only the person running the server sees it
    first() { return Object.entries(codes).find(([, c]) => !c.by && !c.usedAt)?.[0] || make(null); },
    view: (who) => ({ codes: mine(who.player.id).map(([code, c]) => ({ code, at: c.at, usedBy: c.usedBy || null, used: !!c.usedAt })).sort((a, b) => b.at.localeCompare(a.at)), left: who.host ? null : Math.max(0, each - mine(who.player.id).length) }),
    forget(id) { for (const [code, c] of mine(id)) if (!c.usedAt) delete codes[code]; else c.by = null; for (const c of Object.values(codes)) if (c.usedBy === id) c.usedBy = null; store.save(); },
  };
}
