For after the first release. Until then, see the [local mode docs](https://studio.steamfield.io/docs/local-mode/overview/).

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
curl -fsSL https://github.com/tryopendata/openstudio/releases/latest/download/install.sh | bash
openstudio local [folder]
```

The installer verifies the download's checksum and installs to `~/.local/bin`.
Rerun it to update.

- `--port <number>` chooses a port (default: `6170`).
- `--no-open` leaves the browser closed and prints the editor URL.
- `--token` requires the terminal's token link on the first editor visit. Use it on
  a shared machine; later requests use an HttpOnly, SameSite=Strict cookie.
- `--host 127.0.0.1` listens on this computer; `0.0.0.0` is accepted only in Docker.
- `--version` or `-v` prints the installed version.

See [local mode documentation](https://github.com/tryopendata/openstudio/blob/main/docs/local-mode.md)
for Docker, file storage and macOS binary setup.
