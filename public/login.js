// Log in, make an account, or just watch. The token goes to this tab only (session.js), so other
// tabs keep whoever they are; the server's cookie lets new tabs start as this player.
(() => {
  const $ = (id) => document.getElementById(id);
  let creating = false, recovering = false, inviteOnly = false;
  const invite = new URLSearchParams(location.search).get('invite') || '';

  function msg(text, kind = 'err') { $('err').className = `login-msg ${text ? kind : ''}`; $('err').textContent = text; for (const i of document.querySelectorAll('.login input')) i.toggleAttribute('data-wrong', !!text && kind === 'err' && i.id === (/name/i.test(text) && !/password/i.test(text) ? 'user' : 'pw')); }
  async function post(body, url = '/api/login') {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `Error ${r.status}`), { status: r.status });
    return data;
  }
  const explain = (e) => (e.status === 429 ? 'Too many tries from here. Wait a minute, then try again.' : e.message === 'Failed to fetch' ? 'Can’t reach the server. Is it running?' : e.message);
  const enter = (data) => {
    window.Session.set(data.token);
    const q = new URLSearchParams(location.search); q.delete('switch'); q.delete('invite');
    location.replace(`/${q.size ? `?${q}` : ''}`);
  };

  function mode(create) {
    creating = create; recovering = false;
    $('codeRow').classList.add('hidden'); $('code').required = false;
    $('inviteRow').classList.toggle('hidden', !create || !inviteOnly); $('invite').required = create && inviteOnly;
    $('pwLabel').textContent = 'Password';
    $('tabLogin').classList.toggle('on', !create); $('tabLogin').setAttribute('aria-selected', String(!create));
    $('tabCreate').classList.toggle('on', create); $('tabCreate').setAttribute('aria-selected', String(create));
    $('nameRow').classList.toggle('hidden', !create);
    $('pw').autocomplete = create ? 'new-password' : 'current-password';
    $('go').textContent = create ? 'Create account' : 'Log in';
    $('loginTitle').textContent = create ? 'Create an Account' : 'Login to Account';
    msg('');
    $('user').focus();
  }
  $('tabLogin').onclick = () => mode(false);
  $('tabCreate').onclick = () => mode(true);
  // A new password by recovery code (Settings › Account makes one)
  $('forgot').onclick = () => {
    mode(false);
    recovering = true;
    $('codeRow').classList.remove('hidden'); $('code').required = true;
    $('pwLabel').textContent = 'New password'; $('pw').autocomplete = 'new-password'; $('go').textContent = 'Change it'; $('loginTitle').textContent = 'A New Password';
    msg('Use the recovery code you saved from Settings › Account. No code? The host can reset your password.', 'wait');
  };
  fetch('/api/signup').then((r) => r.json()).then((s) => { inviteOnly = s.signup === 'invite'; $('invite').value = invite; if (invite) mode(true); else if (creating) mode(true); }).catch(() => {});

  $('authForm').onsubmit = async (e) => {
    e.preventDefault();
    msg('');
    $('go').disabled = true;
    const body = { username: $('user').value.trim().toLowerCase(), password: $('pw').value };
    if (creating) Object.assign(body, { create: true, name: $('name').value.trim() || $('user').value.trim(), ...(inviteOnly && { invite: $('invite').value }) });
    try {
      if (recovering) await post({ username: body.username, code: $('code').value, next: body.password }, '/api/recover');
      enter(await post(body));
    } catch (err) {
      msg(explain(err), err.status === 429 ? 'wait' : 'err');
      $('pw').select();
    } finally { $('go').disabled = false; }
  };
  $('pwShow').onclick = () => {
    const show = $('pw').type === 'password';
    $('pw').type = show ? 'text' : 'password';
    $('pwShow').setAttribute('aria-pressed', String(show));
    $('pwShow').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    $('pwShow').title = show ? 'Hide password' : 'Show password';
    $('pw').focus();
  };
  $('watch').onclick = async () => { try { enter(await post({ spectate: true })); } catch (err) { msg(explain(err)); } };

  // Already logged in in this tab (Switch player): offer the way back.
  window.Session.ready.then(async () => {
    if (!window.Session.token) return;
    const r = await fetch('/api/me').catch(() => null);
    const me = r?.ok ? await r.json() : null;
    if (!me) return;
    $('back').textContent = `Go back as ${me.player?.name || 'a spectator'}`;
    $('back').classList.remove('hidden');
  });
})();
