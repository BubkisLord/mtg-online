// Settings › Moderation, for the host: reports to read, players to find, bans, passwords and pictures (server/social-api.js).
import { esc } from './settings.js';

const call = async (method, path, body) => {
  const r = await fetch(`/api/${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).catch(() => { throw new Error('Can’t reach the server'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
};
const day = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const banText = (b) => `Banned ${b.until ? `until ${day(b.until)}` : 'for good'}${b.reason ? `: ${b.reason}` : ''}`;

export async function moderationPane(box) {
  box.innerHTML = '<p class="acct-msg" role="status" data-say></p><h3>Reports</h3><div data-reports><p class="muted">One moment…</p></div><h3>Players</h3><form class="mod-find"><input class="input" placeholder="Username or name" aria-label="Find a player" spellcheck="false" autocapitalize="none"><button class="btn sm">Find</button><button type="button" class="btn sm ghost" data-banned>Banned</button></form><div data-players></div>';
  const q = (s) => box.querySelector(s), say = (t, ok = false) => { const m = q('[data-say]'); if (m) { m.textContent = t; m.classList.toggle('ok', ok); } };
  const bans = (id) => `<span class="mod-ban"><select class="input" data-days aria-label="For how long"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="0">For good</option></select><input class="input" data-why maxlength="200" placeholder="Reason, shown to them" aria-label="Reason, shown to them"><button class="btn sm danger" data-ban="${esc(id)}">Ban</button></span>`;
  async function reports() {
    const list = (await call('GET', 'mod/reports')).reports;
    if (!box.isConnected) return;
    q('[data-reports]').innerHTML = list.length ? list.map((r) => `<div class="mod-report"><div><b>${esc(r.name)}</b> <span class="muted">(${esc(r.player)})</span> · ${esc(r.about)} <span class="muted small">${day(r.at)}${r.by ? `, from ${esc(r.by)}` : ''}</span></div>
      ${r.note ? `<p>“${esc(r.note)}”</p>` : ''}${r.chat ? `<details><summary>Table chat</summary>${r.chat.map((c) => `<div><b>${esc(c.name)}:</b> ${esc(c.text)}</div>`).join('')}</details>` : ''}
      <div class="mod-acts">${r.gone ? '<span class="muted">Account deleted</span>' : r.ban ? `<span class="muted">${esc(banText(r.ban))}</span>` : bans(r.player)}<button class="btn sm ghost" data-settle="${r.id}">Settled</button></div></div>`).join('') : '<p class="muted">Nothing to look at.</p>';
  }
  let last = null;
  async function find(text) {
    last = text;
    const { players, of } = await call('GET', `mod/players?q=${encodeURIComponent(text)}`);
    if (!box.isConnected) return;
    q('[data-players]').innerHTML = (players.length ? players.map((p) => `<div class="mod-report"><div><b>${esc(p.name)}</b> <span class="muted">(${esc(p.id)})${p.host ? ' · host' : ''} · since ${day(p.createdAt)}</span></div>${p.ban ? `<p>${esc(banText(p.ban))}</p>` : ''}
      ${p.host ? '' : `<div class="mod-acts">${p.ban ? `<button class="btn sm" data-unban="${esc(p.id)}">Lift the ban</button>` : bans(p.id)}<button class="btn sm ghost" data-pics="${esc(p.id)}">Remove playmat pictures</button><button class="btn sm ghost" data-reset-pw="${esc(p.id)}">Reset password</button><span data-at></span></div>`}</div>`).join('') : '<p class="muted">Nobody found.</p>') + `<p class="muted small">${of} account${of === 1 ? '' : 's'} in all${players.length >= 50 ? '; the first 50 are shown' : ''}.</p>`;
  }
  const again = () => Promise.all([reports(), last === null ? null : find(last)]);
  q('form').onsubmit = (e) => { e.preventDefault(); find(q('form input').value.trim()).catch((x) => say(x.message)); };
  box.onclick = async (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    try {
      if ('banned' in d) return await find(':banned');
      if (d.settle) { await call('POST', `mod/reports/${d.settle}`); return await reports(); }
      if (d.unban) { await call('POST', 'mod/unban', { player: d.unban }); return await again(); }
      const risky = d.ban || d.pics || d.resetPw;
      if (!risky) return;
      if (!d.sure) { d.sure = '1'; b.textContent = d.pics ? 'Sure?' : 'Sure? Signs them out'; return; } // a second click confirms
      if (d.ban) {
        const at = b.parentElement, days = Number(at.querySelector('[data-days]').value), reason = at.querySelector('[data-why]').value;
        await call('POST', 'mod/ban', { player: d.ban, days, reason }); say(`${d.ban} is banned`, true); return await again();
      }
      if (d.pics) { await call('DELETE', `mod/pictures/${encodeURIComponent(d.pics)}`); b.textContent = 'Removed'; b.disabled = true; return; }
      const r = await call('POST', 'players/reset-password', { player: d.resetPw });
      b.closest('.mod-acts').querySelector('[data-at]').innerHTML = `Temporary password: <code class="acct-temp">${esc(r.password)}</code> Pass it on now: it isn’t shown again.`; b.remove();
    } catch (x) { say(x.message); }
  };
  try { await reports(); } catch (e) { say(e.message); }
}
