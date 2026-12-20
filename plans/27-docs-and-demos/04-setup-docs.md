# 27 Phase 4: setup docs

> **Status:** Built 6 December 2026. See the [setup and data sprint](../archive/sprint-docs-setup-and-data/README.md).
> **Product plan:** [README.md](README.md). **Writing:** [writing-guide.md](writing-guide.md) (Engineer). **Related:** [plan 26, Docker image on GHCR](../archive/26-docker-image-and-self-hosting.md), [technical/16-local-mode.md](../archive/technical/16-local-mode.md), `docs/local-mode.md`, `docs/agents.md`.

These are the "Run OpenStudio" pages, written for a newsroom developer standing up an instance. They describe what works today (D4). That means building from a clone, because no npm package, binary or image has been published: there is no `v*` tag, and `apps/api/package.json` is private.

The shape follows other self-hostable products ([discovery.md](discovery.md)):

- a comparison of the ways to run it
- install guides
- configuration reference
- backup and upgrade
- troubleshooting
- a short "what you're responsible for" list

## Facts the pages rest on

Checked 2026-12-05. Re-check at the start of the phase.

| Fact | Source |
| --- | --- |
| CLI: `openstudio local [folder]`, with options `--port` (default 6170), `--no-open`, `--token`, `--host`, `--log-level`, `--log-mcp-args`. `--dev-proxy` is dev-only and not documented. `--version` works on its own. The default folder is `~/OpenStudio` | `apps/api/src/main.ts:43-112` (`localOptions`, `parseLocalArgs`) |
| `--host` accepts only `127.0.0.1`, or `0.0.0.0` when `OPENSTUDIO_DOCKER=1`. Otherwise: "Local mode listens on this computer only. Use --host 127.0.0.1." | `main.ts` `parseHost`, `HOST_REFUSAL` |
| Environment variables: `OPENSTUDIO_DOCKER`, `OPENSTUDIO_FOLDER_LABEL`, `OPENSTUDIO_ASSETS` (server); `STUDIO_CSP_SCRIPT_SRC` (static build) | `apps/api/src`, `Dockerfile`, `apps/web/vite.config.ts` |
| The Docker image runs as user `bun`, with `VOLUME /data` and `EXPOSE 6170`. The health check is `/_studio/v1/health`, and the command is `local /data --host 0.0.0.0 --no-open`. It requires the `BUN_VERSION` build argument | `Dockerfile` |
| `hostGuard` refuses any Host other than localhost, with status 421, so neither the server nor the image can sit behind a domain | `apps/api/src/guards.ts`; plan 26 |
| `/mcp` works only with `--token` | `docs/agents.md`, `self-hosting/docker.mdx` |
| Static-build headers and CSP | `self-hosting/static-build.mdx`, `apps/site/public/_headers`, `apps/web` build |

## Contradictions fixed in this phase

| Where | Says | Reality | Fix |
| --- | --- | --- | --- |
| Root `README.md` L31-34 | `bunx @opendata-ai/openstudio local` | Unpublished | Replace with the clone-and-build lines and a link to the local mode page |
| `apps/api/README.md` | `bunx` and the curl installer | Written for after the first release | Add a first line: "For after the first release. Until then, see the local mode docs." This file is the npm package's README, so it should read right once published |
| `docs/local-mode.md` flags table L65-74 | Omits `--host` and the log options | They exist | Add them; mark `--host` as for Docker only |
| `install.sh` L17, `.github/workflows/release.yml`, `.github/workflows/docker.yml` L83 | `tryopendata` | The repo is `steamfield/openstudio` | Not fixed here, because it changes release workflows. Added to plan 26 as a blocker, with a line in its open questions |

## Pages and outlines

### Choose how to run it (`choose-how-to-run/compare`)

Lede: there are four ways to run OpenStudio, and this page helps you pick one.

| | Hosted editor | Static build | Local mode | Docker |
| --- | --- | --- | --- | --- |
| Where charts live | This browser (IndexedDB) on studio.steamfield.io | This browser, on your origin | A folder on the computer | A volume |
| Who it suits | Trying it; one author | A desk that wants the editor on its own domain | One author who wants files and agents | A desk testing a server install |
| Needs | A browser | A static host that can set headers | Bun and a clone (until a release) | Docker and a clone (until a release) |
| Agents (MCP) | No | No | Yes, with `--token` | Yes, with `--token` |
| Shared library, accounts | No | No | No | No (RFC 12) |
| Behind a domain | n/a | Yes | No | No, until plan 26 |

Then a "What you're responsible for" list, per option: backups, updates, the CSP headers, keeping the port private.

### Host the static build (`self-hosting/static-build`)

Today's page, kept. It gains:

- header examples for nginx, Caddy, Netlify (`_headers`), Cloudflare Pages (`_headers`), and S3 with CloudFront (response headers policy)
- the CSP sent as a header instead of the meta tag
- `STUDIO_CSP_SCRIPT_SRC` for a subpath
- caching rules
- why the editor wants its own origin (stored assistant keys; `*.github.io` refuses Remember)

Each header example is checked by serving the build with that server in a container and loading `/` without CSP errors. The handback records the output.

### Run it with Docker (`self-hosting/docker`)

1. What you need: Docker, a clone, and the disk the image takes (measure it in this phase and state it).
2. Build the image, passing `BUN_VERSION` (the one-liner from today's page).
3. `docker run` with `--user`, `-p 127.0.0.1:6170:6170`, `-v "$HOME/OpenStudio:/data"`, and `OPENSTUDIO_FOLDER_LABEL`. Why the port binds to 127.0.0.1. Why `--port` isn't passed.
4. Open `http://127.0.0.1:6170`; what you should see.
5. Turning on `--token` for agents, which restates the whole command.
6. A `compose.yaml` example with the same settings. Verified by `docker compose up` in a clean directory, with the output recorded. It ships in the docs only; adding a compose file to the repo is plan 26's.
7. Updating: pull the clone, rebuild, recreate the container. The volume keeps the charts.
8. Limits: no domain (the `hostGuard` reason), no accounts.

Carries the plan-26 marker.

### Local mode (`local-mode/overview`, repo `docs/local-mode.md`)

The repo doc stays the source. It gains:

- the full flags table
- the folder layout (`charts/`, `.openstudio/`, `logs/`)
- what happens with a second editor tab (the chart lock)
- where themes live (the browser, not the folder)
- backing up the folder

### Security model (`local-mode/security-model`)

From `plans/archive/technical/16-local-mode.md` L109-119, rewritten for an operator deciding whether it's safe to run:

- it listens on loopback only
- the Host check, which returns 421
- the Origin check and the `X-OpenStudio-Token` header against CSRF
- no CORS
- path safety in the chart folder
- the response headers
- the Docker exception (`0.0.0.0` inside the container, published to 127.0.0.1)
- the MCP guards (the token and the cookie)

Ends with "What this doesn't protect against": anyone with a shell on the machine, and a port published to `0.0.0.0` on the host.

### Connect an agent (`agents/connect-an-agent`, repo `docs/agents.md`)

The repo doc stays the source. It gains configuration for Codex and Cursor beside the `claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp` line. Each snippet is checked against that client's current docs (through Context7) and run once against a local server, with the tool list printed.

### Configuration reference (`configuration/reference`)

- **Flags table:** flag, value, default, what it does, and when to use it.
- **Environment table:** variable, read by, effect.

The site can't import `apps/api` (`site-boundary.test.ts`), so the tables are written by hand. A `bun test` in `apps/api/tests/docs-flags.test.ts` reads the MDX file as text and compares its flag list with the options `localOptions` declares. To make that possible, `main.ts` exports the options object as `LOCAL_OPTIONS`, which is product code that `localOptions` also uses, not a test-only export. Adding a flag without documenting it fails the server tests.

### Back up, move and upgrade (`self-hosting/back-up-and-upgrade`)

| Setup | Back up | Move | Upgrade |
| --- | --- | --- | --- |
| Browser library | **Back up all** (a zip of `.studio.json` files) | **Import projects** on the new origin | Nothing; the page updates |
| Local mode | Copy the folder | Copy the folder, then `openstudio local <folder>` | Pull and rebuild |
| Docker | Copy the volume's folder | Same | Rebuild the image |

Plus what a newer project file does in an older editor (`NewerProjectError`).

### Troubleshooting (`configuration/troubleshooting`)

Symptom, cause, fix, grouped by setup. Sources:

- `docs/agents.md`'s error table
- `apps/api/docs/api.md` errors
- the 421 Host refusal
- port in use (`lsof -i :6170` on macOS and Linux)
- CSP errors on a static host
- a folder the container user can't write (`--user`)
- an agent that can't connect (no `--token`)

It also says where the logs are: `<folder>/logs/`, `mcp.log`, `errors.log`.

## The plan-26 marker

Pages that plan 26 will rewrite carry this callout near the top:

```md
> [!NOTE]
> OpenStudio doesn't publish an image yet, so this page builds one from the source. When the first release ships, this page will show `docker pull` instead.
```

Pages that carry it: "Run it with Docker", "Local mode", and "Choose how to run it". Plan 26's execution plan lists them under the work it owns.

## Tests

| Test | Checks |
| --- | --- |
| `tests/build.test.ts`: unpublished names | No "Run OpenStudio" page contains `@opendata-ai/openstudio`, `ghcr.io/` or `install.sh` outside a `[!NOTE]` callout that carries the plan-26 marker |
| `apps/api/tests/docs-flags.test.ts` | The configuration reference's flags equal `LOCAL_OPTIONS` (minus `dev-proxy`) |
| `tests/docs-guides.test.ts` `RUN_PAGES` | Every Run page: one h1, breadcrumb, Pagefind area |
| Link check | `tests/build.test.ts` internal links (already there) |

## Done when

- Every page above is published and passes the build and the tests.
- Every command was run as written, with its output recorded in the handback.
- The README contradictions are fixed.
- Plan 26 lists the owner mismatch and the marked pages.
