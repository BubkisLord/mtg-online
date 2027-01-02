// The API for people: friends, invite codes, reports, and the host's moderation.
//   GET    /api/friends                    { friends: [{ id, name, online, table? }], incoming, outgoing, blocked, showPrivate, recent }
//   POST   /api/friends                    { ask | accept | drop | block | unblock: username } or { showPrivate: bool }
//   GET    /api/invites                    { signup, codes: [{ code, usedBy, used }], left }      POST: { code }, a new one
//   POST   /api/players/report             { player, reason, note, code? }
//   POST   /api/me/recovery                { password } -> { code }, shown once
//   POST   /api/me/delete                  { password }: the account and what is its own
// Host only:
//   GET    /api/mod/reports                the open ones        POST /api/mod/reports/<id>: settled
//   GET    /api/mod/players?q=             by username or name; ":banned" lists the banned
//   POST   /api/mod/ban                    { player, reason, days (0: for good) }      POST /api/mod/unban { player }
//   DELETE /api/mod/pictures/<player>      their playmat pictures
import { rateLimiter } from './auth.js';
import { AccountError } from './accounts-store.js';
import { SocialError } from './social-store.js';
import { InviteError } from './invites-store.js';
import { ReportError, REASONS } from './player-reports.js';
import { readProfile } from './profiles-store.js';

export function makeSocialApi({ accounts, social, invites, reports, games, signup, json, readBody, HttpError, isOnline, tableOf, onSocial, onBan, onDelete, dropPictures }) {
  const asks = rateLimiter(30, 60000), reportLimit = rateLimiter(10, 3600000), passwords = rateLimiter(10, 60000);
  const word = (v) => (typeof v === 'string' ? v : '');

  // The people in their last games, newest first, whom they could ask to be friends: the Replays tab offers it
  function recent(me, view) {
    const known = new Set([me, ...['friends', 'incoming', 'outgoing', 'blocked'].flatMap((k) => view[k].map((f) => f.id))]), out = new Map();
    for (const g of readProfile(me)?.recent || []) for (const p of g.with || []) if (!known.has(p.id) && !out.has(p.id) && accounts.get(p.id)) out.set(p.id, { id: p.id, name: accounts.get(p.id).name });
    return [...out.values()].slice(0, 50);
  }
  function friendsView(me) {
    const v = social.view(me);
    return { ...v, friends: v.friends.map((f) => { const table = tableOf(f.id, me); return { ...f, online: isOnline(f.id), ...(table && { table }) }; }).sort((a, b) => b.online - a.online), recent: recent(me, v) };
  }

  async function friends(req, res, me) {
    if (req.method === 'POST') {
      if (!asks.allow(me)) throw new HttpError(429, 'Slow down a moment, then try again');
      const b = (await readBody(req, 2048)) || {}, act = ['ask', 'accept', 'drop', 'block', 'unblock'].find((k) => k in b), them = word(b[act]).trim().toLowerCase();
      let result = null;
      if (act) result = social[act](me, them);
      else if (typeof b.showPrivate === 'boolean') social.setShowPrivate(me, b.showPrivate);
      else throw new HttpError(400, 'Nothing to do');
      onSocial(act ? [me, them] : [me, ...social.friendsOf(me)], act === 'block' ? { blocked: [me, them] } : {});
      return json(res, 200, { ...friendsView(me), ...(result && { result }) });
    }
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    return json(res, 200, friendsView(me));
  }

  async function moderation(req, res, url, who, rest) {
    if (!who.host) throw new HttpError(403, 'Only the host can do that');
    const [what, id] = rest.split('/').map(decodeURIComponent), key = `${req.method} ${what}`;
    if (key === 'GET reports') return json(res, 200, { reports: reports.open().map((r) => ({ ...r, about: REASONS[r.reason], ban: accounts.banOf(r.player), gone: !accounts.get(r.player) })) });
    if (key === 'POST reports') { reports.settle(id); return json(res, 200, { ok: true }); }
    if (key === 'GET players') return json(res, 200, { players: accounts.search(url.searchParams.get('q')), of: accounts.size });
    if (key === 'DELETE pictures') { if (!accounts.get(id)) throw new HttpError(404, 'No such player'); dropPictures(id); return json(res, 200, { ok: true }); }
    if (key === 'POST ban' || key === 'POST unban') {
      const b = (await readBody(req, 4096)) || {}, player = word(b.player);
      if (what === 'unban') accounts.unban(player);
      else {
        const days = Number(b.days ?? 0);
        if (!Number.isFinite(days) || days < 0 || days > 3650) throw new HttpError(400, 'For how many days?');
        accounts.ban(player, { reason: b.reason, days, by: who.player.id });
        onBan(player);
      }
      return json(res, 200, { ok: true, ban: accounts.banOf(player) });
    }
    throw new HttpError(404, 'Not found');
  }

  async function handle(req, res, url, who) {
    const p = url.pathname;
    if (!who.player) throw new HttpError(403, 'Log in as a player first');
    const me = who.player.id;
    if (p === '/api/friends') return friends(req, res, me);
    if (p.startsWith('/api/mod/')) return moderation(req, res, url, who, p.slice(9));
    if (p === '/api/invites') return json(res, req.method === 'POST' ? 201 : 200, { signup, ...(req.method === 'POST' && { code: invites.create(who) }), ...invites.view(who) });
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const b = (await readBody(req, 8192)) || {};
    if (p === '/api/players/report') {
      const them = accounts.get(word(b.player));
      if (!them || them.id === me) throw new HttpError(400, 'Report whom?');
      if (!reportLimit.allow(me)) throw new HttpError(429, 'That is a lot of reports: try again in an hour');
      const game = games.get(word(b.code))?.game;
      reports.add({ by: me, player: them.id, name: them.name, reason: b.reason, note: b.note, game: game && [me, them.id].every((id) => game.players.some((x) => x.account === id)) ? game : null });
      return json(res, 201, { ok: true });
    }
    if (!passwords.allow(me)) throw new HttpError(429, 'Too many tries: wait a minute');
    if (p === '/api/me/recovery') return json(res, 200, { code: accounts.makeRecovery(me, word(b.password)) }, { 'cache-control': 'no-store' });
    if (p === '/api/me/delete') { accounts.remove(me, word(b.password)); onDelete(me); return json(res, 200, { ok: true }); }
    throw new HttpError(404, 'Not found');
  }
  const mine = (p) => p === '/api/friends' || p === '/api/invites' || p === '/api/players/report' || p === '/api/me/recovery' || p === '/api/me/delete' || p.startsWith('/api/mod/');
  return { mine, handle: async (req, res, url, who) => {
    try { return await handle(req, res, url, who); } catch (e) { throw [AccountError, SocialError, InviteError, ReportError].some((K) => e instanceof K) ? new HttpError(400, e.message) : e; }
  } };
}
