# Playing over the internet with HTTPS

Without HTTPS, everyone's password crosses the internet as plain text. This sets up a free address (DuckDNS) and
[Caddy](https://caddyserver.com), a small web server that stands in front of the game and gets and renews the certificate by
itself. Allow half an hour, on the PC that hosts the game.

You need to be able to log in to your router.

## 1. Check that your connection can be reached

Compare the **WAN** or **internet IP** on your router's status page with the one a "what is my IP" site shows. If they
differ, your provider shares one address between customers (CGNAT) and port-forwarding can't work: ask them for a public
IP address first.

## 2. Get an address

1. Log in at [duckdns.org](https://www.duckdns.org) and add a name, such as `our-mtg-table`. Your address is `our-mtg-table.duckdns.org`.
2. Keep it pointing at you when your IP changes, by calling this every 5 minutes (your name and the token from the DuckDNS page):

**Windows:** save as `C:\caddy\duckdns.cmd`

```bat
curl.exe -s "https://www.duckdns.org/update?domains=our-mtg-table&token=YOUR-TOKEN&ip="
```

then, in a terminal run as administrator:

```bat
schtasks /create /tn DuckDNS /sc minute /mo 5 /ru SYSTEM /tr C:\caddy\duckdns.cmd
```

**Linux:** `crontab -e`, then add

```bash
*/5 * * * * curl -s "https://www.duckdns.org/update?domains=our-mtg-table&token=YOUR-TOKEN&ip=" >/dev/null
```

Run it once by hand: it should print `OK`. The token controls your address, so don't share it or commit it.

## 3. Forward the ports

On the router, forward TCP ports **80** and **443** to this PC. **Remove any forward for port 3000**: it would leave the
unencrypted way in open. Let Caddy through the PC's firewall if it asks.

## 4. Keep the game private to this PC

In `config.json`:

```json
{ "host": "127.0.0.1" }
```

(added to what is already there). Now only Caddy can reach the game. Restart it with `npm start`.

## 5. Set up Caddy

Download it from [caddyserver.com/download](https://caddyserver.com/download). Then write a file called `Caddyfile`, with no extension:

```
our-mtg-table.duckdns.org {
	reverse_proxy 127.0.0.1:3000
}
```

**Windows:** put both in `C:\caddy`, with the program renamed to `caddy.exe`. Try it first in a terminal:

```bat
C:\caddy\caddy.exe run --config C:\caddy\Caddyfile
```

Once step 6 works, stop it with `Ctrl+C` and make it start with Windows (terminal as administrator):

```bat
sc.exe create caddy start= auto binPath= "C:\caddy\caddy.exe run --config C:\caddy\Caddyfile"
sc.exe start caddy
```

**Linux:** install it as a service ([Caddy's instructions](https://caddyserver.com/docs/install)), put the lines above in
`/etc/caddy/Caddyfile`, then `sudo systemctl reload caddy`.

## 6. Check it

- [ ] On a phone **with Wi-Fi off**, `https://our-mtg-table.duckdns.org` opens the login page with a padlock.
- [ ] `http://our-mtg-table.duckdns.org` jumps to the `https` address.
- [ ] `http://our-mtg-table.duckdns.org:3000` doesn't open.
- [ ] Two people can sit at one table and play a card.

If anyone logged in over plain `http` from outside your home before this, they should change their password
(**Settings › Account**), which also signs out every other tab.

## If it doesn't work

| What you see | Why, and what to do |
| --- | --- |
| Caddy says it can't get a certificate | Ports 80 and 443 don't reach it: check step 3, the firewall, and that the name shows your IP on duckdns.org |
| Caddy says the port is in use | Another program has 80 or 443 (often IIS or another web server): stop it |
| "502" in the browser | Caddy works but the game isn't running: `npm start` |
| It works outside but not at home | Your router can't loop back to itself. On the host PC use `http://localhost:3000`; others at home need mobile data, or a router setting called NAT loopback or hairpin NAT |
| Invite links say `localhost` | Open the table through the `https` address before pressing **Copy invite** |
