---
title: Local mode
description: Run OpenStudio on your computer, with each chart saved as a file in a folder you choose.
section: local-mode
slug: overview
order: 1
updated: 2026-12-26
---

# Local mode

Local mode saves charts as files in a folder on your computer. To run it with
Docker, see [Docker](https://studio.steamfield.io/docs/self-hosting/docker/). To
run it without, use a clone with Bun 1.4.2 and Node.js 24. The Bun
version matches the root `package.json`'s `packageManager` field:

```sh
git clone https://github.com/steamfield/openstudio.git
cd openstudio
bun install --frozen-lockfile
bun run --cwd apps/api build
bun apps/api/dist/main.js local
```

Run `bun apps/api/dist/main.js --help` to list commands or add `local --help`
to see the local options. Both pages work before you create a chart folder.

Startup prints `OpenStudio 0.2.0, local mode` for this build, followed by the
chart folder, editor URL, MCP connection command and logs path. The version
changes with the clone. The folder defaults to `~/OpenStudio` and is created on
first run. To use another
folder, append its path, for example `bun apps/api/dist/main.js local ~/Charts`.
The editor opens at `http://127.0.0.1:6170/`. Keep the terminal running and press
Ctrl+C to stop. If that port is taken, stop the other program or choose `--port`.

## Run in the background

`local <folder> --ensure` finds the folder's server, or starts one in the
background, then exits. The folder must already exist. These examples use
`openstudio` for the command you run, such as `bun apps/api/dist/main.js`:

```sh
openstudio local ./site-charts --ensure
openstudio stop ./site-charts
```

The first command prints the server's address and process number. Add `--json`
for a script to get `url`, `pid`, `folder`, `version` and `started`. `started`
is `false` when the server was already running. Other `local` options can't be
combined with `--ensure`.

A background server reuses the folder's last port when it's free, then tries
`6170`, then takes any free port. It stops after 30 minutes without a request.
An open editor tab or a connected agent session keeps it running. A server you
start in a terminal stays up until you stop it. `openstudio stop` stops either
kind.

Startup messages go to `.openstudio/logs/background.log`. Look there when a
background start fails.

## Standalone binary

A macOS or Linux binary runs without Bun. Build one for this computer from the
clone:

```sh
bun run --cwd apps/api build -- --compile
apps/api/dist/openstudio-"$(bun -p 'process.platform')-$(bun -p 'process.arch')" local
```

The file is named `openstudio-<platform>-<arch>` for the computer that built it:
`openstudio-darwin-arm64`, `openstudio-darwin-x64`, `openstudio-linux-arm64` or
`openstudio-linux-x64`. `--all` in place of `--compile` builds all four. To run
it as `openstudio`, copy it under that name to a folder on your `PATH`.

## Docker

[Docker](https://studio.steamfield.io/docs/self-hosting/docker/) covers running the published image with your chart folder mounted, including a server setup with HTTPS.

## Shared machines

Use `--token` on a shared machine. Open the token link printed in the terminal.
The first visit sets an HttpOnly, SameSite=Lax session cookie for `127.0.0.1`
and redirects to a URL without the token. After restarting the browser, open the
terminal link again. Anyone who can read the folder's token file can use it.

The cookie name is `openstudio_token_<port>`, using the checked HTTP Host port.
Each server accepts only its own name and token. Cookies have no browser-enforced
port scope, so the browser may send other ports' cookies on `127.0.0.1` too;
the names keep two running servers from overwriting each other's session.

## Agents

Local mode serves an MCP endpoint at `/mcp`. In accounts mode, each member creates an agent token from the account menu (Agent tokens) and passes it as `Authorization: Bearer <token>`. In local and shared-token modes, connect Claude Code with the `claude mcp add` line the server prints at start, keep the editor open beside it, and the agent's changes show up in your tab as named Undo steps. [Working with an agent](agents.md) covers the tools, what the agent sees, and what to do when something goes wrong. In Docker, `/mcp` is available in accounts mode, or when the container has a public URL, `OPENSTUDIO_TOKEN` or `--token`.

## Public URL mode

Set `OPENSTUDIO_PUBLIC_URL` or pass `--public-url <url>` to use a public HTTP or HTTPS origin with no path, credentials, query or fragment. This enables token mode unless `OPENSTUDIO_ACCOUNTS=1`. Set `OPENSTUDIO_TOKEN` to a private token of at least 32 characters with no spaces, or leave it unset to use the generated token in `.openstudio/token`. Set `OPENSTUDIO_TRUST_PROXY=1` or pass `--trust-proxy` when a trusted proxy forwards requests. Proxy trust requires a public URL. `OPENSTUDIO_LOG_LEVEL` sets the file log level; flags take precedence over corresponding variables, and empty variables count as unset.

Set `OPENSTUDIO_ACCOUNTS=1` to give each member a sign-in and their own agent tokens. It defaults to `0`. Accounts mode requires a public URL and `OPENSTUDIO_SECRET` with at least 32 characters and no whitespace. Keep this secret private and stable across restarts: it signs session cookies. Unset `OPENSTUDIO_TOKEN` and omit `--token`. Use HTTPS, or `http://127.0.0.1` or `http://localhost` to try it on one machine. On first start, open `/setup` with the printed code, also saved in `.openstudio/setup-code`. Accounts data lives in `.openstudio/server.db`; the shared token file is left untouched.

Outside Docker, the npm package and binaries still listen only on `127.0.0.1`. Put a proxy on the same machine in front of the server, forward Host, X-Forwarded-For and X-Forwarded-Proto, and use HTTPS. See [Docker](https://studio.steamfield.io/docs/self-hosting/docker/) for shared-token limits and sign-in behavior.

## Flags

| Flag | Effect |
| --- | --- |
| `--ensure` | Join the folder's server or start one in the [background](#run-in-the-background), then exit. |
| `--json` | With `--ensure`, print the server's details as JSON. |
| `--port <number>` | Choose a port instead of `6170` outside Docker. `--port auto` tries the folder's last port, then `6170`, then any free port. |
| `--no-open` | Print the editor URL without opening the browser. |
| `--public-url <url>` | Set the public origin; enables token mode outside accounts mode, which requires it. |
| `--trust-proxy` | Trust forwarded headers; requires a public URL. |
| `--token` | Require the terminal's token link for the first editor visit and `Authorization: Bearer <token>` for `/mcp`. Accounts mode refuses this flag. |
| `--host <address>` | Docker-only override: `0.0.0.0` is accepted only with `OPENSTUDIO_DOCKER=1`. Native local mode always uses `127.0.0.1`. |
| `--log-level <level>` | Server file level: `trace`, `debug`, `info` (default), `warn`, `error`, `fatal` or `silent`. Stderr stays at `warn`; with `OPENSTUDIO_LOG_STDOUT=1` records go to stdout at this level instead. |
| `--log-mcp-args` | Include up to 4 KB of arguments per tool call in the MCP log. |
| `--version` or `-v` | Print the installed version; use without `local`. |

## Files, tabs and themes

The folder defaults to `~/OpenStudio`. Its layout is:

```text
OpenStudio/
  openstudio.json         # optional folder settings
  charts/                 # <id>.studio.json files
  .openstudio/
    library.json          # chart metadata
    assistant/            # per-chart assistant records, when saved
    thumbs/               # chart thumbnails
    tmp/                  # staged writes
    trash/                # deleted charts, kept for 30 days
    lock                  # one server per folder
    server.json           # the running server's address, removed when it stops
    last-server.json      # the last port used
    token                 # persistent access token
    logs/
      server.log
      mcp.log
      errors.log
      background.log      # startup output of a background server
```

Logs live in `.openstudio/logs/`, not a top-level `logs/` folder. Arguments are
omitted from tool logs unless `--log-mcp-args` is set. The generated
`.openstudio/.gitignore` excludes this working state from Git; a Git commit of
`charts/` alone is not a backup of the whole folder. Keep the token private.

The assistant record keeps the conversation, row and image permissions,
the fingerprint of the public data you accepted and any submitted request
still to finish after import. Accounts mode stores a separate record for each
member. Copies and downloaded projects leave the record behind. The saved
OpenData query and its parameters travel with the project.

If a branch switch or move takes a chart file out of the folder, its
conversation, sharing choices and creator stay with its ID. Its project
filing returns only if the file comes back with the same contents. Missing
files do not count toward project totals. To remove a chart and its private
records permanently, return the file, move it to Trash and empty Trash.

Unsent drafts stay in the tab. Signing out clears them. The default for new
public OpenData charts stays in this browser profile for this library.
An unaccepted result lives only in the open chart session. Leaving the chart
or reloading discards it.

You can edit chart files with other tools; the editor notices outside changes.
A chart file is indented for reading, and at most 20 MB measured without the
indentation. Charts with saved social placements use version 5. The frame and its
adjustments travel with the chart. The reusable personal size list stays in this
browser on this origin, so changing the server port gives you a separate list.
Without saved placements, timed sequences use format version 4 so older builds refuse the file
instead of losing the steps. Maps without a sequence use format version 3. A map on a bundled set (world
countries, US states, US counties, Europe countries) stores the set's id and how
its rows match, not the boundaries; an uploaded map stores its boundaries, up to
the editor's 10 MB upload limit, on one line so the rest of the file stays
readable.
One tab owns an open chart. A second tab says “This chart is open in another tab.
Take over to edit here.” Close that chart in the first tab or press **Take over**
to edit in the second. This browser lock is separate from the folder lock that
prevents two servers from opening one folder.

Each chart file includes a snapshot of its theme. MCP reports the theme name
and ID when available and leaves the snapshot out of chart settings.

Your personal themes and uploaded fonts stay in this browser's storage,
separate for each port. To share a starting theme across browsers and with
agents, keep it in the chart folder.

### Folder settings

Save `openstudio.json` beside the `charts/` directory in local or shared-token
mode. For example, a site with a 720 px column could use this file.

```json
{
  "version": 1,
  "theme": "themes/desk.theme.json",
  "width": 720,
  "height": 500
}
```

All fields are optional. Export a theme from OpenStudio and save it at the
relative path in `theme`. Leave `..` out of the path. Keep both files inside
the folder, including the targets of any symbolic links. The theme file can
be up to 12 MB. Choose a unique theme ID and bundled fonts. A missing font
draws in a fallback font.

The canvas, agent reports and pictures use `width` (320 to 2400 px) when the
chart has no width of its own. A table takes `height` (200 to 2400 px) when it
becomes a chart or map. Use whole pixels. The optional `place` field holds a
single line of site markup containing `{id}`.

OpenStudio watches both files. Changing the theme leaves existing charts alone.
If the settings are damaged, the server starts with defaults. If only the theme
is damaged, the other settings still apply. Check the startup message, the
library or the agent's creation reply for the problem. A `server` key means the
charts live elsewhere and stops startup until you update OpenStudio.

## Back up and update

Run `openstudio backup [folder]` to take a snapshot. A running accounts server backs up live; stop other servers first. Restore with `openstudio restore <backup folder> <new folder>`. Keep the backup private and keep `OPENSTUDIO_SECRET` with it. Outside accounts mode, use **Back up all** in each browser to preserve its themes and available uploaded font files.

To update, pull the clone and rebuild before starting the server again:

```sh
git pull --ff-only
bun install --frozen-lockfile
bun run --cwd apps/api build
```

## If something goes wrong

| Symptom | Cause | Fix |
| --- | --- | --- |
| “Port 6170 is in use. Stop the other program or pass --port.” | Another process owns the port | Stop it or choose another port. |
| “Local mode listens on this computer only. Use --host 127.0.0.1.” | A native server was given another bind address | Remove `--host` or set `127.0.0.1`. |
| “The chart folder … does not exist. Choose an existing folder.” | `--ensure` and `stop` don't create folders | Check the path, or create the folder first. |
| “This folder is open in an older OpenStudio (process …).” | The running server is too old to join | Run the `stop` command in the message, then try again. |
| “OpenStudio … is running for this folder and this command is ….” | The server and the command are different versions or builds | Run the `stop` command in the message, then try again. |
| “OpenStudio (process …) has this folder open but can't be joined.” | The server isn't answering, or it has a public URL | Run the `stop` command in the message, then try again. With a public URL, connect to that URL instead. |
| HTTP 421 | The request's Host is a domain | Use `http://127.0.0.1:6170/`. |

## Next

- [Security model](https://studio.steamfield.io/docs/local-mode/security-model/)
- [Configuration reference](https://studio.steamfield.io/docs/configuration/reference/)
