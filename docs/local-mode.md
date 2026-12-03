---
title: Local mode
description: Run OpenStudio on your computer, with each chart saved as a file in a folder you choose.
section: local-mode
slug: overview
order: 1
---

# Local mode

Local mode saves charts as files in a folder on your computer. No package is
published yet, so run it from a clone with Bun 1.4.2 or newer:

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
apps/api/dist/openstudio-darwin-arm64 local
```

The file is named for your OS and CPU: `openstudio-darwin-arm64`,
`openstudio-darwin-x64`, `openstudio-linux-arm64` or `openstudio-linux-x64`.
`--all` in place of `--compile` builds all four. To run it as `openstudio`, copy
it under that name to a folder on your `PATH`.

## Docker

No image is published yet. Build `openstudio:local` from the clone as shown in
[Building the image](#building-the-image), create the host folder, then run:

```sh
mkdir -p "$HOME/OpenStudio"
docker run --rm --user "$(id -u):$(id -g)" -p 127.0.0.1:6170:6170 -v "$HOME/OpenStudio:/data" -e OPENSTUDIO_FOLDER_LABEL="$HOME/OpenStudio" openstudio:local
```

Open `http://127.0.0.1:6170/`. The editor names the host folder, and files it writes
belong to your uid. The folder survives container removal. The container needs no
writable home directory or account matching your uid.

In Docker, change the host port with `-p 127.0.0.1:<host-port>:6170`, never
`--port`: the healthcheck expects port `6170` inside the container. The printed
editor link uses the container port; replace it with the host port you mapped.

Publishing on all interfaces exposes the server to the network. Keep the
`127.0.0.1` port binding shown above; the Host check does not block non-browser
network clients when the port is exposed.

Use `--token` on a shared machine. For Docker, supply the complete command after
the image name (it replaces the default arguments):

```sh
docker run --rm --user "$(id -u):$(id -g)" -p 127.0.0.1:6170:6170 -v "$HOME/OpenStudio:/data" -e OPENSTUDIO_FOLDER_LABEL="$HOME/OpenStudio" openstudio:local local /data --host 0.0.0.0 --no-open --token
```

Open the token link printed in the terminal (or in the container output). If you
start Docker with `-d --name studio`, read it with `docker logs studio`.
The first visit sets an HttpOnly, SameSite=Strict session cookie for `127.0.0.1`
and redirects to a URL without the token. After restarting the browser, open the
terminal link again. Anyone who can read the folder's token file can use it.

The cookie name is `openstudio_token_<port>`, using the checked HTTP Host port.
Docker preserves that header: the documented mapping uses `6170` both outside
and inside, and another host mapping uses its host port in the cookie name.
Each server accepts only its own name and token. Cookies have no browser-enforced
port scope, so the browser may send other ports' cookies on `127.0.0.1` too;
the names keep two running servers from overwriting each other's session.

## Agents

Local mode serves an MCP endpoint at `/mcp`. Connect Claude Code with the `claude mcp add` line the server prints at start, keep the editor open beside it, and the agent's changes show up in your tab as named Undo steps. [Working with an agent](agents.md) covers the tools, what the agent sees, and what to do when something goes wrong. In Docker, `/mcp` is available only when the container starts with `--token`.

## Flags

| Flag | Effect |
| --- | --- |
| `--port <number>` | Choose a port instead of `6170` outside Docker. |
| `--no-open` | Print the editor URL without opening the browser. |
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

## Building the image

Root `package.json`'s `packageManager` is the Bun version source for setup-bun,
the Docker test and workflow build argument. `BUN_VERSION` is required:

```sh
docker build --build-arg BUN_VERSION="$(jq -r '.packageManager | ltrimstr("bun@")' package.json)" -t openstudio:local .
```

Pull requests, `main` and version tags run the Docker suite on Linux amd64 and
arm64 (through QEMU on the amd64 runner). Each image must start, turn healthy,
serve the editor and pass the bind-mount, anonymous-volume and token tests.
Version tags must also match the workspace version before both images publish
to GHCR with provenance and an SBOM.
