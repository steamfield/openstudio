# OpenStudio

OpenStudio is a browser editor for charts, tables and maps. Local mode saves charts
as files on your computer. It requires Bun 1.4.2 or newer:

```sh
bunx @opendata-ai/openstudio local [folder]
```

The folder defaults to `~/OpenStudio`. The editor opens at `http://127.0.0.1:6170/`.
Press Ctrl+C to stop the server.

You can also install a standalone macOS or Linux binary, which runs without Bun:

```sh
curl -fsSL https://github.com/steamfield/openstudio/releases/latest/download/install.sh | bash
openstudio local [folder]
```

The installer verifies the download's checksum and installs to `~/.local/bin`.
Rerun it to update.

- `--port <number>` chooses a port (default: `6170`). `--port auto` picks a free one.
- `--no-open` leaves the browser closed and prints the editor URL.
- `--token` requires the terminal's token link on the first editor visit. Use it on
  a shared machine; later requests use an HttpOnly, SameSite=Lax cookie.
- `--host 127.0.0.1` listens on this computer; `0.0.0.0` is accepted only in Docker.
- `--version` or `-v` prints the installed version.

## Charts in a site's repository

`openstudio init <folder>` sets a chart folder up in a site's git repository, so an
agent can make charts there. It adds the `openstudio` server to the nearest
`.mcp.json` and prints the command for Codex.

- `openstudio mcp <folder>` is what the agent runs. Its first tool call joins the
  folder's server or starts one in the background.
- `openstudio local <folder> --ensure --json` does the same for a site's own tools and
  prints the server's address.
- `openstudio stop <folder>` stops the folder's server.

`openstudio <command> --help` describes each one.

See [local mode documentation](https://github.com/steamfield/openstudio/blob/main/docs/local-mode.md)
for Docker, file storage and macOS binary setup.
