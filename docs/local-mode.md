# Local mode

Local mode saves charts as files in a folder on your computer. Run it with Bun
1.4.2 or newer:

```sh
bunx @opendata-ai/openstudio local
```

The folder defaults to `~/OpenStudio` and is created on first run. To use another
folder, append its path, for example `bunx @opendata-ai/openstudio local ~/Charts`.
The editor opens at `http://127.0.0.1:6170/`. Keep the terminal running and press
Ctrl+C to stop. If that port is taken, stop the other program or choose `--port`.

## Standalone binary

The macOS and Linux binary runs without Bun:

```sh
curl -fsSL https://github.com/tryopendata/openstudio/releases/latest/download/install.sh | bash
~/.local/bin/openstudio local
```

The installer verifies the checksum and installs to `~/.local/bin`. Add that
folder to your `PATH` to use `openstudio` directly. Rerun the installer to update.
The macOS binary is unsigned. The installer uses curl, which does not add a
quarantine attribute.

For a browser download, choose your OS and CPU from
[Releases](https://github.com/tryopendata/openstudio/releases). On macOS, replace
`<arch>` with `arm64` (Apple Silicon) or `x64` (Intel), make the downloaded binary
executable, then remove the browser's quarantine attribute:

```sh
chmod +x ~/Downloads/openstudio-darwin-<arch>
xattr -d com.apple.quarantine ~/Downloads/openstudio-darwin-<arch>
~/Downloads/openstudio-darwin-<arch> local
```

## Docker

Create the host folder, then run:

```sh
mkdir -p "$HOME/OpenStudio"
docker run --rm --user "$(id -u):$(id -g)" -p 127.0.0.1:6170:6170 -v "$HOME/OpenStudio:/data" -e OPENSTUDIO_FOLDER_LABEL="$HOME/OpenStudio" ghcr.io/tryopendata/openstudio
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
docker run --rm --user "$(id -u):$(id -g)" -p 127.0.0.1:6170:6170 -v "$HOME/OpenStudio:/data" -e OPENSTUDIO_FOLDER_LABEL="$HOME/OpenStudio" ghcr.io/tryopendata/openstudio local /data --host 0.0.0.0 --no-open --token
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

With local mode running, connect Claude Code with the command printed by the
server. At the default port, without `--token`, it is:

```sh
claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp
```

With `--token`, the printed command includes `--header "Authorization: Bearer <token>"`.
Other MCP clients can connect to `http://127.0.0.1:6170/mcp` and, when
`--token` is enabled, send `Authorization: Bearer <token>`. The token is in
`.openstudio/token` in the chart folder. Use the port you chose if it differs.
In Docker, `/mcp` is available only when the container starts with `--token`,
as in the command above.

Keep the editor open beside the agent. A chart the agent creates opens in the
editor, and the tab follows its changes. When the agent gives no chart id, it
works on the chart open in the editor. Every write returns a text report and a
PNG; `render_chart` can also return SVG on request. Themes and uploaded fonts
stay in the browser, so the agent does not have the browser's theme library or
uploaded font assets.

For development and troubleshooting, see [MCP development](../apps/api/docs/mcp.md).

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
