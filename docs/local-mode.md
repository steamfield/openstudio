---
title: Local mode
description: Run OpenStudio on your computer, with each chart saved as a file in a folder you choose.
section: local-mode
slug: overview
order: 1
---

# Local mode

Local mode saves charts as files in a folder on your computer. No package is
published yet, so run it from a clone with Bun, at the version the root
`package.json` names in its `packageManager` field:

```sh
git clone https://github.com/steamfield/openstudio.git
cd openstudio
bun install --frozen-lockfile
bun run --cwd apps/api build
bun apps/api/dist/main.js local
```

The folder defaults to `~/OpenStudio` and is created on first run. To use another
folder, append its path, for example `bun apps/api/dist/main.js local ~/Charts`.
The editor opens at `http://127.0.0.1:6170/`. Keep the terminal running and press
Ctrl+C to stop. If that port is taken, stop the other program or choose `--port`.

## Standalone binary

The macOS and Linux binary runs without Bun. No release is published yet, so
build one for this computer from the clone:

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
The first visit sets an HttpOnly, SameSite=Strict session cookie for `127.0.0.1`
and redirects to a URL without the token. After restarting the browser, open the
terminal link again. Anyone who can read the folder's token file can use it.

The cookie name is `openstudio_token_<port>`, using the checked HTTP Host port.
Each server accepts only its own name and token. Cookies have no browser-enforced
port scope, so the browser may send other ports' cookies on `127.0.0.1` too;
the names keep two running servers from overwriting each other's session.

## Agents

Local mode serves an MCP endpoint at `/mcp`. Connect Claude Code with the `claude mcp add` line the server prints at start, keep the editor open beside it, and the agent's changes show up in your tab as named Undo steps. [Working with an agent](agents.md) covers the tools, what the agent sees, and what to do when something goes wrong. In Docker, `/mcp` is available when the container has a public URL, `OPENSTUDIO_TOKEN` or `--token`.

## Public URL mode

Set `OPENSTUDIO_PUBLIC_URL` or pass `--public-url <url>` to use a public HTTP or HTTPS origin with no path, credentials, query or fragment. This enables token mode. Set `OPENSTUDIO_TOKEN` to a private token of at least 32 characters with no spaces, or leave it unset to use the generated token in `.openstudio/token`. Set `OPENSTUDIO_TRUST_PROXY=1` or pass `--trust-proxy` when a trusted proxy forwards requests. Proxy trust requires a public URL. `OPENSTUDIO_LOG_LEVEL` sets the file log level; flags take precedence over corresponding variables, and empty variables count as unset.

Outside Docker, the npm package and binaries still listen only on `127.0.0.1`. Put a proxy on the same machine in front of the server, forward Host, X-Forwarded-For and X-Forwarded-Proto, and use HTTPS. See [Docker](https://studio.steamfield.io/docs/self-hosting/docker/) for shared-token limits and sign-in behavior.

## Flags

| Flag | Effect |
| --- | --- |
| `--port <number>` | Choose a port instead of `6170` outside Docker. |
| `--no-open` | Print the editor URL without opening the browser. |
| `--public-url <url>` | Set the public origin and enable token mode. |
| `--trust-proxy` | Trust forwarded headers; requires a public URL. |
| `--token` | Require the terminal's token link for the first editor visit and `Authorization: Bearer <token>` for `/mcp`. |
| `--log-level <level>` | Set the server file log level (default `info`); stderr stays at `warn`. |
| `--log-mcp-args` | Include up to 4 KB of arguments per tool call in the MCP log. |
| `--version` or `-v` | Print the installed version; use without `local`. |

## Files and themes

Charts live in `charts/<id>.studio.json` inside the chosen folder. You can edit
these files with other tools; the editor notices outside changes. Back up the
folder to keep the charts.

`.openstudio/` holds the library index, thumbnails, temporary writes, deleted
charts (kept for 30 days), the server lock and the persistent access token.
`logs/` contains server activity and tool errors; with `--log-mcp-args`, it also
records up to 4 KB of arguments per call. `.openstudio/.gitignore` excludes this
working state from git. Keep the token private.

Themes stay in this browser's storage. A different `--port` or browser starts
with an empty theme library. An agent or another machine reading the folder sees
each chart's theme snapshot, but not your theme library. If a snapshot uses an
uploaded font whose asset is missing there, the chart uses a fallback font.
