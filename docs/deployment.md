# Deployment

One Linux host runs one binary against one SQLite file, with Caddy in front for HTTPS. The binary bundles the server
and the web app, so the host needs no Bun, no Node, and no build step. The service runs as the user `taskwe`, whose
home is closed to the host's other users. The files of the app:

| Path                                 | Holds                                          |
| ------------------------------------ | ---------------------------------------------- |
| `/home/taskwe/.local/bin/taskwe`     | The binary, and `taskwe.prev` after an update. |
| `/home/taskwe/taskwe/`               | The data: `taskwe.db` and `backups/`.          |
| `/etc/systemd/system/taskwe.service` | The service unit.                              |
| `/etc/caddy/sites/taskwe.caddy`      | The vhost. Caddy cannot read the closed home.  |
| `/home/taskwe/taskwe.env`            | The settings of the chat, written by hand.     |

The host may serve other apps on the same Caddy, each with its own file in `/etc/caddy/sites/`.

There is no CI yet: the binary is built on a dev machine and copied to the host by `scripts/deploy.ts`.

## Prepare the host

A Debian or Ubuntu host with a DNS name pointing at it, reached as root over SSH.

The app listens on `127.0.0.1` by default, so its port is not reachable from outside; Caddy on the same host is its one
client. The firewall should still allow only 22, 80, and 443. The deploy script does not touch the firewall.

The DNS name must resolve to the host before the first deploy. The reload succeeds either way, but Caddy gets the
certificate in the background and the site answers with TLS errors until the name resolves; failed attempts count
toward the CA's rate limits.

## Deploy

On the dev machine, from the repo root:

```sh
just deploy root@tasks.example.com                    # bun-linux-x64
just deploy root@tasks.example.com bun-linux-arm64
```

The target must match the host CPU: `uname -m` on the host says `x86_64` for `bun-linux-x64` and `aarch64` for
`bun-linux-arm64`. The script asks for the site's domain and the app's port only on a fresh host; an update keeps
the current ones. Pick a port no other app on the host uses; the default is 3000. Then it:

1. Compiles the server and the web app into one file of about 93 MB, `dist/taskwe` (`just build`).
2. Installs Caddy from its own package repository when the host has none. Updating Caddy is the host owner's job, like
   the firewall: `apt-get update && apt-get install caddy`.
3. Creates the user `taskwe` with a home. `chmod 700` on the home and `chown -R` on the binary and data folders run on
   every deploy, so files root copied in become the service's too.
4. Writes the global `/etc/caddy/Caddyfile` when it is missing or still the package default, asking for the
   certificate authority's email (optional). A file edited by hand that does not import `/etc/caddy/sites/*.caddy`
   stops the deploy: add the line and run it again.
5. Writes `/etc/systemd/system/taskwe.service` and the vhost `/etc/caddy/sites/taskwe.caddy`, enables the service,
   reloads Caddy.
6. Uploads the binary as `taskwe.new`, swaps it in, restarts the service, and fails when it is not active a second later.

Every host step is a no-op when already done, so the same command serves the first deploy and an update. Caddy
obtains and renews the certificate itself.

### Caddy layout

`/etc/caddy/Caddyfile` holds only the global options and one import; each app owns its vhost file in
`/etc/caddy/sites/`. A second app on the host is a new file there, not an edit to the global file. The script replaces
only a missing global file or the untouched package default (`dpkg -V caddy` tells them apart); a host provisioned
by other means keeps its options and adds the import line by hand.

```caddyfile
{
	email ops@example.com
}

import /etc/caddy/sites/*.caddy
```

The vhost the script writes to `/etc/caddy/sites/taskwe.caddy`:

```caddyfile
tasks.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}
```

Trap: `systemctl reload caddy` fails on an invalid config and keeps the running one, so a broken vhost of any app
blocks the reload for all of them.

Trap: with Caddy older than 2.10.1, which is what Debian and Ubuntu ship, each reload, and so each deploy, leaves the
open HTTP/3 connections of Chrome hanging: the site does not open in a browser profile that had it open. A host that
has such a Caddy needs [Caddy's own repository](https://caddyserver.com/docs/install#debian-ubuntu-raspbian) for the
update.

The service unit:

```ini
[Unit]
Description=taskwe
After=network.target

[Service]
User=taskwe
Environment=DATA_PATH=/home/taskwe/taskwe
Environment=PORT=3000
Environment=SITE_URL=https://tasks.example.com
EnvironmentFile=-/home/taskwe/taskwe.env
ExecStart=/home/taskwe/.local/bin/taskwe
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`DATA_PATH`, `PORT`, and `SITE_URL` are set in the unit, which the deploy writes anew each time. `DATA_PATH` is the
folder of the app's files, created when missing: `taskwe.db` and `backups/`. `HOST` is the address to listen on; the unit leaves it at its default,
`127.0.0.1`, and a container sets `0.0.0.0`. `PORT` is the one given at the first deploy. `SITE_URL` is the site's address,
which every push to a phone names as the sender's contact, as Web Push requires; when it starts with `https:`, the
session cookie gets the `Secure` flag, since the app itself sees only Caddy's plain HTTP. The first start creates an
empty database, with no user.

The chat with the AI agent needs two more settings, `AIWE_URL` and `AIWE_TOKEN`; see the README. They go in
`/home/taskwe/taskwe.env`, which the deploy never touches, and not in the unit: every user of the host can read a unit,
and the token must stay secret. Without the file the app runs and every message of the chat fails.

Make a token with `openssl rand -hex 32`, then write it with the address of aiwe:

```sh
ssh host 'printf "AIWE_URL=http://127.0.0.1:8000\nAIWE_TOKEN=<the token>\n" > /home/taskwe/taskwe.env && chmod 600 /home/taskwe/taskwe.env && systemctl restart taskwe'
```

Then write the same token in the `config.toml` of aiwe.

Dictation in the chat needs two more lines in the same file, `VOXO_URL` and `VOXO_TOKEN`; see the README.

Caddy passes every path to the app, so `/mcp`, where the agent of the chat calls taskwe, is reachable from outside
too. Only the short token of an agent opens it.

Version 0.4 or later starts on an empty data folder: the schema started again at v1 in 0.4, and it neither migrates nor
restores a database or a backup of 0.3 or older. The 0.2 files are v1 too: the page refuses to restore one, since its
schema differs, but the app would open one found as `taskwe.db` and then break. Before the first start of 0.4 or later
on a host that ran 0.3 or older, move `taskwe.db` and `backups/` out of the data folder.

```sh
journalctl -u taskwe -f    # expect "Listening on http://127.0.0.1:<port>"
```

Open the site at once: it shows `/setup`, which creates the first admin and logs them in. Whoever opens a fresh server
first becomes its admin.

## Logs

The app writes no log file: it prints to stdout and stderr, and systemd keeps them in the journal. An unexpected
error in a request is logged with its method and path and answered 500; a failure of aiwe or voxo and a failed push are
logged too. A 4xx is not logged.

```sh
journalctl -u taskwe -p err -S yesterday    # errors since yesterday
journalctl -u taskwe -S "1 hour ago"        # everything of the last hour
```

Trap: the journal survives a reboot only when `/var/log/journal` exists; `journalctl --disk-usage` says which. Debian
and Ubuntu create it, a minimal image may not: `mkdir /var/log/journal && systemctl restart systemd-journald`.

## Backup and restore

An admin makes a backup at `/admin/backups`: a consistent copy of `taskwe.db` in `/home/taskwe/taskwe/backups/`, named by
its UTC time. Keep copies off the host too: download one from the page, or
`scp host:/home/taskwe/taskwe/backups/taskwe-2026-09-12T10-30-00Z.db .`.

The same page says whether the live database matches the schema of the running build, and lists every table, index,
trigger, or constraint that differs, after a migration or an edit by hand on the host. Each backup in the list gets the
same check, so a file of another version or an edited one shows as different before a restore.

A restore is on the same page, from the list: the app backs up the current database, swaps the file in, and keeps
running. Every session ends with it: log in again with the passwords of that time. A copy kept off the host goes back
through the upload form on the page, which adds it to the list and shows its counts and last event time, so it can be
checked before the restore.

When the app cannot start, restore by hand while the service is down. The running process holds the file open, so
a copy under a live service may be overwritten or damage the database. The `chown` is for a database that was missing:
`cp` onto an existing file keeps its owner.

```sh
ssh host 'systemctl stop taskwe && cp /home/taskwe/taskwe/backups/taskwe-2026-09-12T10-30-00Z.db /home/taskwe/taskwe/taskwe.db && chown taskwe:taskwe /home/taskwe/taskwe/taskwe.db && systemctl start taskwe'
```

Trap: a backup has the schema of the binary that made it. The page refuses any other version or schema; by hand nothing does.
After a schema change, restore a backup only with the binary that made it.

## Update

The same `just deploy` command. It uploads the binary under a new name, then swaps it with a rename and restarts. The
rename is atomic, and the running process keeps the old file open, so the upload never fails with "text file busy".

```sh
scp dist/taskwe host:/home/taskwe/.local/bin/taskwe.new
ssh host 'cd /home/taskwe/.local/bin && chown taskwe:taskwe taskwe.new && mv taskwe taskwe.prev && mv taskwe.new taskwe && systemctl restart taskwe'
```

Rollback is the reverse: move `taskwe.prev` back and restart.

Migrations run at start, so a restart is also the migration. The app backs up the database first, into `backups/` as
`taskwe-2026-09-12T10-30-00Z-before-v3.db`. Trap: a rollback to `taskwe.prev` needs that file restored by hand, as
above, after the binary is moved back: the new binary would migrate the restored file again.
