# Running it on a cloud server, for players you don't know

The game runs the same on a small rented Linux server as on your PC, only always on, with nothing at your home open to the internet.
Allow an hour. [https.md](https.md) is the version for a PC at home.

**Before you open it to strangers:** the cards, their art and the names belong to Wizards of the Coast. Their Fan Content Policy
allows free fan projects within limits, and a playable copy of the whole game may be outside them. A private or invite-only server draws
little attention; a public one could be asked to close. Never charge for it, and read the policy first. (This isn't legal advice.)

## 1. What to rent

- Ubuntu 24.04, **2 processor cores, 4 GB of memory, 40 GB of disk**, from any provider, in the region most of your players are in.
- By `npm run load-test`, one core comfortably runs about **50 busy four-player tables** (100 people and 100 bots), at 6-10 MB of memory a
  table. Games run on one core, so a faster core helps more than many. Run it on the server you rent to see its own number.
- A name for it: a domain you own, or a free DuckDNS one. Point its A record at the server's address.

## 2. Set it up

As root on the server ([Node's own packages](https://nodejs.org/en/download) if Ubuntu's `node` is older than 22):

```bash
adduser --system --group --home /opt/mtg mtg
git clone <this repository's address> /opt/mtg/app
cd /opt/mtg/app && npm ci --omit=dev
```

`/opt/mtg/app/config.json`:

```json
{ "host": "127.0.0.1", "signup": "invite", "invitesEach": 3, "backupDir": "/opt/mtg/backups" }
```

- `"host": "127.0.0.1"`: only Caddy can reach the game, so nobody gets in without HTTPS.
- `"signup": "invite"`: a new account needs a code. Each player can make `invitesEach` of them (**Settings › Account**), the host any number.
  `"open"` lets anyone sign up.

```bash
chown -R mtg:mtg /opt/mtg
sudo -u mtg npm run scryfall && sudo -u mtg npm run library
```

`/etc/systemd/system/mtg.service`:

```ini
[Unit]
Description=MTG Online
After=network-online.target

[Service]
User=mtg
WorkingDirectory=/opt/mtg/app
ExecStart=/usr/bin/node server/index.js
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/opt/mtg

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable --now mtg
journalctl -u mtg | grep -i invite     # the first invite code
```

Then install [Caddy](https://caddyserver.com/docs/install), put this in `/etc/caddy/Caddyfile` and run `systemctl reload caddy`:

```
your-name.example {
	reverse_proxy 127.0.0.1:3000
}
```

Close everything else: `ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable`.

## 3. Make your own account first

**The first account made is the host**: it reads reports, bans players and can't be deleted. Use the printed invite code, straight away.

## 4. Moving your group over

Stop both servers, copy the old PC's `data/` folder over the new one (or restore a backup there, see the README), run
`chown -R mtg:mtg /opt/mtg` and start it. Accounts and passwords come along. `data/secret.key` signs logins: keep it private.

## 5. Looking after it

- **Reports:** **Settings › Moderation**: read them, ban for a while or for good, remove uploaded playmats, reset passwords.
- **Backups:** nightly in `backupDir`, 14 kept, on the same disk. Copy them elsewhere: from your PC, `scp -r you@your-name.example:/opt/mtg/backups .`
- **Updates:** `sudo -u mtg git pull && sudo -u mtg npm ci --omit=dev && systemctl restart mtg`. Games under way carry on from their last turn.
- **People's data:** the server keeps usernames, password hashes, decks, chat inside game replays, and reports. It asks for no email address.
  Players can delete their account themselves; finished games stay in their opponents' history.

## Limits

| What | Limit |
| --- | --- |
| New accounts | 20 a day from one address (`SIGNUP_LIMIT`), and 10 log-ins a minute |
| Changes sent to the server | 240 a minute per player (`WRITE_LIMIT`) |
| Wrong table codes | 20 a minute |
| Tables | 10 seats per account |
| Decks, custom sets | 300 and 20 per account |
| Sim reports, player reports | 10 an hour each |
| Invitations to a table | 30 a minute |
