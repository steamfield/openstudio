# Plan: 26 Docker image on GHCR, public URL mode

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: on approval. Timebox: none. Landing branch: deliver/docker-image.
Gate: the AGENTS.md full gate plus `bun run test:docker` (time measured once before phase 1). Filtered tests: `bun test apps/api/tests/<file>`; Docker cases `bun test apps/api/tests/docker/<file>` after `ensure-docker`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.
Lanes: Codex through the foreman CLI (user, 2026-12-05). `gpt-6.1-sol` for judgment lanes, `gpt-6.1-terra` for mechanical ones; never 6.2. I orchestrate, write contracts and the scaffold, review, run the gate and merge. Every foreman contract: read AGENTS.md and `.claude/rules/testing.md` first and say so in the hand-off; run only its own filtered tests, once per change (rerunning after a fix is expected); no in-run Codex review; moves only with `git mv`. Reviews are opus `ce:code-reviewer` agents. Each `foreman wait` is its own background Bash call.

This file is copied to `plans/archive/deliver-docker-image.md` in the run's worktree on approval; that copy is the state store.

## Context

Spec `plans/archive/26-docker-image-and-self-hosting.md` is the next row in `plans/README.md`. Nobody can run OpenStudio on a server today. No image has been published (there's no `v*` tag, and `docker.yml` pushes to `ghcr.io/tryopendata/...` while the repo is `steamfield/openstudio`). On top of that, `hostGuard` (`apps/api/src/guards.ts`) answers only loopback hosts, and `originGuard` expects `http://<host>`, so even behind a proxy every write would be refused. The goal is one public multi-arch image that runs exactly as today on a laptop and safely behind a domain with a token and HTTPS. RFC 12 adds accounts to the same image later.

## Spec

An installer pulls `ghcr.io/steamfield/openstudio:0.1.0`, sets a public URL (and optionally a token), and runs the documented compose file. The optional `proxy` profile adds Caddy for automatic TLS. Authors sign in once with the shared token. Agents use `<public URL>/mcp` with the token as a bearer header.

In scope (decided 2026-12-05):
- The namespace is `ghcr.io/steamfield/openstudio`. The workflow derives it from `github.repository`, so a repo move follows automatically.
- Public URL mode ships now, before RFC 12.
- With no `OPENSTUDIO_TOKEN`, public mode uses the folder's generated 64-hex token (`readOrCreateToken`, `apps/api/src/token.ts`) and prints the sign-in link. `OPENSTUDIO_TOKEN` overrides it and must be at least 32 characters with no whitespace.
- The first release is `v0.1.0`. That tag also runs `release.yml`, which publishes npm and the binaries.
- Environment variables: `OPENSTUDIO_PUBLIC_URL` (flag `--public-url`), `OPENSTUDIO_TOKEN` (a value; it turns token mode on), `OPENSTUDIO_TRUST_PROXY=1` (flag `--trust-proxy`), `OPENSTUDIO_LOG_LEVEL` (flag `--log-level`). Flags win over the environment. Port stays at 6170 in the container because of the health check.
- Public mode always requires the token, on the editor cookie, the `/_studio` header and the `/mcp` bearer. `/mcp` is on whenever token mode is on.
- Should-haves taken: an `edge` tag from every green `main`, the OCI labels from metadata-action (`source`, version, licence), and a release checklist in `docs/`.

Out of scope: accounts, roles, SSO, organization assistant keys, Postgres, Docker Hub, Kubernetes, update checks. A folder-level "written by a newer version" refusal also stays out: per-chart `newer` status (`file-store/index-file.ts`) already covers charts, and the spec's Must have list doesn't include it.

Assumptions (the user can override these):
- Local mode stays byte-for-byte unchanged when no public URL is set: the loopback-only Host check, the 308 to `127.0.0.1`, the empty 421, the existing 401 text and the `openstudio_token_<port>` cookie. `token-flag.test.ts` and `cli.test.ts` stay green unedited.
- In public mode the Host check accepts the configured host plus the loopback hosts, so the in-container health check on `127.0.0.1:6170` keeps working. Every non-health path still needs the token.
- In public mode, every URL the server generates (redirects, the MCP origin, chart links, start-up lines) comes from the public URL and never from the request.
- An `https` public URL sets the cookie as `__Host-openstudio_token` with Secure, HttpOnly, SameSite=Lax, Path=/ and Max-Age=2592000 (30 days). An `http` public URL (a LAN without TLS) uses `openstudio_token` without Secure. Lax, not Strict, so a link from Slack or email opens the editor; writes still need the `X-OpenStudio-Token` header and a matching Origin. The cookie holds the raw token and the editor HTML carries it in the server tag, so the docs call it a remembered token, not a session.
- The sign-in page is served with `Referrer-Policy: same-origin` (overriding `securityHeaders`' `no-referrer`), so the browser's form POST carries a real Origin. The POST is accepted when Origin equals the public origin, or when Origin is absent or `null` and `Sec-Fetch-Site` is `same-origin`.
- One wrong-token limiter in public mode counts every failed check: the sign-in POST, the `?token=` link, the `X-OpenStudio-Token` header and the `/mcp` bearer. A locked address is refused even with the right token until its minute passes. The map is bounded (cleared at 4096 addresses, like the `warned` set in `app.ts`). Clients behind one NAT share a budget; the docs say so, and the proxy profile turns trust proxy on so Caddy's `X-Forwarded-For` separates them.
- The refusal warning in `app.ts` keys on the same client address the limiter uses.
- `app.ts` owns the public origin: when `site` is set, the MCP routes get `site.origin` as their origin, whatever `mcp.origin` says. `main.ts` passes the site and sets token mode on, so the Docker branch that drops MCP without `--token` keeps MCP in public mode.
- Public mode outside Docker keeps the loopback-only binding (`parseHost`): the npm package and binaries sit behind a proxy on the same machine. Only the image listens on `0.0.0.0`. `docs/local-mode.md` says so.
- Start lines in public mode: the editor at the origin; the sign-in token printed only when it came from the token file; the `claude mcp add` line shows `--header "Authorization: Bearer $OPENSTUDIO_TOKEN"` literally when the token came from the env, and the file token otherwise. The log redactor redacts whichever token is in use.
- `deploy/compose.yaml` publishes the app on `127.0.0.1:6170` only, and sets `OPENSTUDIO_TRUST_PROXY` from the `.env` file (default 0); the docs say to set it to 1 with the proxy profile. Spoofing forwarded headers then needs local access to the machine.
- Trust proxy does two things. It redirects (308) a request whose `X-Forwarded-Proto` is `http` to the https public URL, and it takes the client address for rate limiting from the rightmost `X-Forwarded-For` entry. When it's off and the public URL is https, start-up prints one line saying the cookie needs HTTPS in front and naming the proxy profile.
- The compose file lives at `deploy/compose.yaml`, with `deploy/Caddyfile` for the `proxy` profile.

Error model (all expected refusals are `UsageError` at start, or fixed HTTP responses, never a crash):

| Case | Result |
| --- | --- |
| Public URL not an http/https origin (path, query, fragment, credentials, other scheme) | Exit 1: `Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).` |
| `OPENSTUDIO_TOKEN` shorter than 32 characters or containing whitespace | Exit 1: `OPENSTUDIO_TOKEN needs at least 32 characters and no spaces.` |
| `OPENSTUDIO_TRUST_PROXY` not `1` or `0` | Exit 1: `Set OPENSTUDIO_TRUST_PROXY to 1 or 0.` |
| Host neither the public host nor loopback | 421, an HTML page: `This OpenStudio is set up for <public URL>, and the request asked for <host>.` |
| Sign-in with a wrong token | 401 sign-in page with `That token doesn't match.` |
| More than 10 wrong tokens a minute from one address | 429 page: `Too many wrong tokens. Wait a minute and try again.` |
| Sign-in POST from another origin | 403 |
| Folder not writable, port in use | Today's messages, kept |

## Contracts (scaffold commit)

    apps/api/src/
      public-url.ts   NEW. parsePublicUrl(text): PublicSite, pure; implemented in the scaffold (both lanes call it)
      sign-in.ts      NEW stub. Sign-in page HTML and the POST /sign-in handler
      token-limit.ts  NEW stub. Per-address wrong-token counter (10 a minute, bounded map) and clientAddress(c, site)
      guards.ts       hostGuard, originGuard and tokenGuard take an optional site
      app.ts          AppOptions gains `site?: Site`; wiring only
      main.ts         env and flag parsing, token choice, start lines; process lifecycle

```ts
// public-url.ts
export interface PublicSite { origin: string; host: string; secure: boolean } // host lowercased, port kept only when not the scheme default
export interface Site extends PublicSite { trustProxy: boolean }
export class PublicUrlError extends Error {} // main.ts maps it to UsageError with the error-model sentence
export function parsePublicUrl(text: string): PublicSite // throws PublicUrlError
// main.ts LocalArgs additions, each omitted when unset (cli.test.ts deep-equals today's shape)
publicUrl?: PublicSite; trustProxy?: true; tokenValue?: string
// sign-in.ts
export function signInRoutes(options: { token: string; site: Site; limit: TokenLimit }): Hono
// token-limit.ts
export interface TokenLimit { blocked(address: string): boolean; failed(address: string): void }
export function createTokenLimit(now: () => number): TokenLimit
export function clientAddress(c: Context, site: Site | undefined): string
```

## Phases

### Phase 1: public URL mode in the server (MVP)

Scaffold: fc154bdde83fbeba05996fc158fab60d7698749b
Tag: docker-image-phase-1
Demo: `OPENSTUDIO_PUBLIC_URL=https://charts.localtest.me bun apps/api/src/main.ts local /tmp/os-demo --no-open`, then `curl -H 'Host: charts.localtest.me'` through sign-in, a cookie and a chart write. `curl -H 'Host: evil.test'` gets the 421 page.
Test cases (written in the scaffold; `tests/public-config.test.ts` covers parsing and start lines, `tests/public-mode.test.ts` covers a real listener through `harness.startLocal`):
- The env public URL sets the site, and token mode turns on. The `--public-url` flag wins over the env.
- Each refusal in the error model gives its exact message: a public URL with a path, a query, credentials or the `ftp:` scheme; a short or spaced token; a bad trust-proxy value.
- The `OPENSTUDIO_LOG_LEVEL` env applies; `--log-level` wins.
- No env and no new flags give args deep-equal to today's.
- `OPENSTUDIO_TOKEN` is used instead of the token file, and the file isn't created. Without it the file token is used and its sign-in link is printed. An env token is never printed.
- Start lines in public mode list the editor at the origin, the MCP line `<origin>/mcp` with the bearer `claude mcp add` command, and the HTTPS line exactly when the URL is https and trust proxy is off. The whole line list is asserted.
- The configured host gets 200 after sign-in. Another host gets 421 with the page naming both hosts. `127.0.0.1:<port>` health gets 200.
- An unauthenticated `GET /` gets the 401 sign-in form. A wrong POST gets 401 with the mismatch sentence. A right POST gets 303 to `https://charts.localtest.me/` with the exact `__Host-` cookie attributes. An http public URL gets the plain cookie without Secure.
- The cookie then opens the editor HTML with its server tag.
- A sign-in POST with a foreign Origin gets 403.
- A `/_studio/v1` write with Origin `https://charts.localtest.me` and the token header succeeds. Origin `http://charts.localtest.me` gets 403.
- `/mcp` with the bearer and the site Origin works, and the chart link lines use the https origin. Without the bearer it gets 403.
- With trust proxy on, `X-Forwarded-Proto: http` gets 308 to the https URL with the same path and query. With it off, there's no redirect.
- The 11th wrong token within a minute from one address gets 429 (even with the right token), while another address still gets 401. Failures through the `?token=` link, the token header and the `/mcp` bearer count toward the same limit. With trust proxy on, the address comes from the rightmost X-Forwarded-For entry. After a minute it goes back to 401 (`createTokenLimit` with a fake `now`, through `createApp`).
- The 421 page escapes the Host: a Host of `a<b"c` (sent in-process through `createApp`) shows as `a&lt;b&quot;c`.
- The sign-in page response has `Referrer-Policy: same-origin`. A POST with no Origin and `Sec-Fetch-Site: same-origin` signs in; with `Sec-Fetch-Site: cross-site` it gets 403.
- The sign-in cookie is `__Host-openstudio_token=<token>; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`.
- With `OPENSTUDIO_TOKEN`, the token never appears in the log files or stderr (redaction), and the MCP start line shows `$OPENSTUDIO_TOKEN`.
- `OPENSTUDIO_DOCKER=1` with a public URL keeps `/mcp` on and drops the container-port and `MCP needs --token` lines.
- The `?token=` link redirects to the public origin, not to the internal `http://` URL.
- Local mode is unchanged: the existing `token-flag.test.ts` and `cli.test.ts` stay green unedited.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/main.ts, apps/api/tests/public-config-regressions.test.ts | contracts, apps/api/src/token.ts | apps/api/tests/public-config.test.ts, apps/api/tests/cli.test.ts | gpt-6.1-sol | merged | foreman/docker-1a | config tests and cli tests pass |
| b | M | apps/api/src/guards.ts, apps/api/src/sign-in.ts, apps/api/src/token-limit.ts, apps/api/src/token.ts, apps/api/src/app.ts, apps/api/tests/public-mode-regressions.test.ts | contracts, apps/api/src/assets.ts | apps/api/tests/public-mode.test.ts, apps/api/tests/token-flag.test.ts | gpt-6.1-sol | merged | foreman/docker-1b | public-mode and token-flag tests pass |

#### Lane a brief

- Goal: `main.ts` reads public mode's settings from flags and the environment, picks the token, prints public start lines and passes the site to `createApp`.
- Interface: `LocalArgs` gains `publicUrl?: PublicSite`, `trustProxy?: true`, `tokenValue?: string` (declared in the scaffold; each omitted when unset). `startLines` takes `site?: Site` and `tokenSource?: 'env' | 'file'`. Use `parsePublicUrl` and `PublicUrlError` from `src/public-url.ts`; map `PublicUrlError` to `UsageError`. `createApp`'s `site` option is declared in the scaffold.
- Behavior:
  - New flags `--public-url <url>` and `--trust-proxy` (boolean). The env vars are `OPENSTUDIO_PUBLIC_URL`, `OPENSTUDIO_TOKEN`, `OPENSTUDIO_TRUST_PROXY` and `OPENSTUDIO_LOG_LEVEL`. A flag wins over its env var. An empty env var counts as unset; an empty `--public-url` is refused.
  - A bad public URL gives `UsageError('Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).')`. A token not matching `/^\S{32,}$/` gives `UsageError('OPENSTUDIO_TOKEN needs at least 32 characters and no spaces.')`. A trust-proxy value other than `1` or `0` gives `UsageError('Set OPENSTUDIO_TRUST_PROXY to 1 or 0.')`; `0` means unset. A bad env log level gives the existing `--log-level` message.
  - A public URL or `OPENSTUDIO_TOKEN` sets `token: true`. `parseHost` is unchanged, so `0.0.0.0` needs `OPENSTUDIO_DOCKER=1` even in public mode.
  - `main()`: the token is `args.tokenValue ?? await readOrCreateToken(folder)`, and the token file isn't touched when the env gives one. The redactor's `secret` is that token. `site` is `{ ...args.publicUrl, trustProxy: args.trustProxy === true }` when there's a public URL, passed to `createApp`. MCP is created whenever token mode is on, as today. `mcp.origin` is `site?.origin ?? 'http://127.0.0.1:<port>'`. No browser is opened in public mode.
  - The public start lines are exactly what `tests/public-config.test.ts` pins: the version line ending `public mode`; Charts; Editor `<origin>/`; Sign in (the `?token=` link for a file token, `with the token in OPENSTUDIO_TOKEN` for an env token); MCP `<origin>/mcp`; the `claude mcp add` line (bearer is the file token, or the literal `$OPENSTUDIO_TOKEN`); Logs (same folder rule as today); the HTTPS line only when `site.secure && !site.trustProxy`; and `Anyone with the token can use this server. Press Ctrl+C to stop.` Local-mode lines are unchanged.
- Entry points: `parseLocalArgs`, `localOptions`, `logOptions`, `startLines`, `editorUrl`, the token choice and redactor in `main()`, `createApp`'s options in `main()`, the Docker MCP branch (`process.env.OPENSTUDIO_DOCKER === '1' && !args.token`), and `openEditor`.
- Invalid inputs: every row above, from both the flag and the env, with a test for each. An unknown flag keeps today's message.
- Mutations: the env wins over the flag; the env token is printed; the env token isn't redacted (`secret` stays the file token); public mode doesn't turn token mode on, so MCP disappears in Docker.
- Decisions already made: see Spec, In scope and Assumptions. The test files are read-only.
- Out of scope: any change to `guards.ts`, `app.ts`, `sign-in.ts` or `token-limit.ts`; a port env var; a folder-version check; new docs.
- Done when: `bun test apps/api/tests/public-config.test.ts apps/api/tests/cli.test.ts apps/api/tests/public-config-regressions.test.ts` passes, plus `bun run typecheck` and `bunx biome check apps/api`.

#### Lane b brief

- Goal: in public mode the server answers only its configured host (plus loopback), signs people in with the shared token through a page and a cookie, checks origins against the public origin, follows a trusted proxy and limits wrong tokens.
- Interface: `AppOptions.site?: Site` (scaffold). `src/token-limit.ts` exports `TokenLimit`, `createTokenLimit(now)` and `clientAddress(c, site)`. `src/sign-in.ts` exports `signInRoutes({ token, site, limit })` and may add exports for the page renderer and the cookie writer, which `guards.ts` uses. `guards.ts`' guard factories gain an optional site (and limit) parameter; their local-mode behavior doesn't change.
- Behavior (`tests/public-mode.test.ts` pins every page body and header exactly):
  - The Host check accepts `site.host` case-insensitively, plus the loopback hosts with a valid port. Anything else gets a 421 with the escaped HTML page. Public mode doesn't do the localhost to 127.0.0.1 redirect. Without a site, everything is as today.
  - With `site.trustProxy && site.secure`, `X-Forwarded-Proto: http` gets a 308 to `site.origin` plus the path and query, before any token check.
  - The origin check expects `site.origin` for `/_studio` writes and for `/mcp` (no Origin is still allowed on `/mcp`, as today).
  - Token checks in public mode:
    - An address the limit has blocked gets 429 before any check: an empty body on `/_studio` and `/mcp`, the limited sign-in page elsewhere. Health is never limited.
    - A wrong bearer on `/mcp` or a wrong `X-OpenStudio-Token` counts a failure and gets 403.
    - On editor paths, a `?token=` link with the right token sets the cookie and gets a 303 to `site.origin` plus the path, without the query; a wrong one counts a failure and gets the mismatch page with 401.
    - A wrong cookie counts a failure, clears the cookie (`Max-Age=0`, same attributes) and gets the sign-in page with 401.
    - No cookie gets the sign-in page with 401.
    - Every sign-in page response has `Referrer-Policy: same-origin` and `Cache-Control: no-store`. `securityHeaders` must not overwrite a Referrer-Policy the route set.
  - `POST /sign-in` takes a form body. The origin rule: Origin equals `site.origin`, or Origin is absent or `null` with `Sec-Fetch-Site: same-origin`. Otherwise 403 with an empty body. A wrong token counts a failure and gets the mismatch page with 401. The right token gets a 303 to `${site.origin}/` with the cookie.
  - The cookie: `__Host-openstudio_token` on a secure site, `openstudio_token` otherwise; HttpOnly, Secure only when secure, SameSite=Lax, Path=/, Max-Age=2592000.
  - The limit: a fixed one-minute window per address that starts at its first failure; blocked at 10 failures; the map is cleared once it holds 4096 addresses. `clientAddress`: the rightmost non-empty `X-Forwarded-For` entry when `site.trustProxy`, else `c.env?.remoteAddress ?? 'in-process'`.
  - `app.ts`: create the limit from `options.now ?? Date.now`, pass the site to every guard, mount `signInRoutes` before the asset routes, give `mcpRoutes` `site?.origin ?? options.mcp.origin`, and key the refusal warning on `clientAddress(c, options.site)`.
- Entry points: `hostGuard`, `originGuard` (studio and MCP branches), `tokenGuard` (MCP, studio and editor branches), `editorTokenGuard` (query link, cookie, 401), `securityHeaders`, and in `app.ts` the refusal-warning middleware, the `mcpRoutes` options and the route order.
- Invalid inputs: a Host with HTML characters, an empty Host or no Host (421 page with an empty name), a malformed cookie or query (`%E0%A4%A`, as `token-flag.test.ts` uses: a wrong token, never a crash), a sign-in body that isn't a form or has no `token` field (401 mismatch, counted), and an X-Forwarded-For that's empty or all commas (fall back to the socket address).
- Mutations: the Host check accepts a suffix or subdomain (`charts.localtest.me.evil.test`); the cookie lacks Secure on https; a redirect built from `c.req.url`; the limit keys on the proxy address with trust proxy on; the bearer path skips the limit; the 421 page left unescaped.
- Decisions already made: see Spec, In scope and Assumptions. The test files are read-only. `token-flag.test.ts` and `tests/mcp/*` must stay green unedited.
- Out of scope: `main.ts`, page styling beyond the pinned HTML, a CSRF token on the form, lockout notifications.
- Done when: `bun test apps/api/tests/public-mode.test.ts apps/api/tests/token-flag.test.ts apps/api/tests/public-mode-regressions.test.ts apps/api/tests/mcp/guards.test.ts apps/api/tests/mcp/origin-validation.test.ts` passes, plus `bun run typecheck` and `bunx biome check apps/api`.

### Phase 2: the published image, compose file and docs

Scaffold: 95dbc5bf04c6cf107c7fd162df9c792c6943aeb0
Tag: docker-image-phase-2
Demo: `docker compose -f deploy/compose.yaml up` with a locally built image tagged `ghcr.io/steamfield/openstudio:<tag>`, the editor at `http://127.0.0.1:6170`; then public URL mode with `--profile proxy` and Caddy's internal TLS on `charts.localtest.me`.
Depends on: phase 1

Phase 1 already does everything the image needs at runtime, so most of the planned lane a is tiny. The scaffold does it inline (decided 2026-12-05):
- `deploy/compose.yaml` and `deploy/Caddyfile`.
- The workflow change: image `ghcr.io/${{ github.repository }}`; tags `{{version}}`, `{{major}}.{{minor}}`, `latest` on non-prerelease tags, `edge` on main; the publish job also runs on a main push.
- `apps/api/tests/helpers/docker.ts`, `apps/api/tests/docker/public.test.ts` (allowed and refused host, sign-in and the `__Host-` cookie, the trusted-proxy 308, MCP bearer, a short token stopping the container, the compose file brought up for real), and `apps/api/tests/publish-config.test.ts` (pins the workflow's triggers, image name and tag rules, and the compose image). That last one is the test the deploy-script rule in CLAUDE.md requires.

Only the docs remain as a lane.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/content/docs/self-hosting/docker.mdx, docs/local-mode.md, docs/agents.md, docs/releasing.md, README.md | deploy/compose.yaml, deploy/Caddyfile, plans/archive/26-docker-image-and-self-hosting.md | | gpt-6.1-terra | merged | foreman/docker-2a | `cd apps/site && bun run check` passes |

#### Lane a brief

- Goal: the self-hosting docs lead with pulling the published image, and explain public URL mode, the compose file, and the limits of one shared token.
- `docker.mdx`, rewritten:
  - Try it on this computer: `docker run --rm -p 127.0.0.1:6170:6170 -v "$HOME/OpenStudio:/data" --user "$(id -u):$(id -g)" ghcr.io/steamfield/openstudio:0.1`.
  - Run it on a server: the compose file shown in full (read it from `deploy/compose.yaml`; link to it on GitHub); a `.env` example; `mkdir data`, and the UID/GID it must be owned by; DNS; `docker compose --profile proxy up -d`.
  - Sign in: the token from `OPENSTUDIO_TOKEN`, or from `docker compose logs openstudio` when it's generated.
  - Connect an agent: `claude mcp add --transport http openstudio https://charts.example.org/mcp --header "Authorization: Bearer <token>"`.
  - What a shared token means, stated plainly and early: anyone with it can read and change every chart; it suits one person or a small trusted group; rotate it by changing it and restarting; accounts are planned.
  - Behind your own proxy (nginx or another): pass Host, X-Forwarded-For and X-Forwarded-Proto, set `OPENSTUDIO_TRUST_PROXY=1`, and keep the app's port on 127.0.0.1.
  - Update by changing the version and running `docker compose up -d`. Back up by copying `./data`.
  - Build from source: keep today's build section, shortened.
  - A variables table: `OPENSTUDIO_PUBLIC_URL`, `OPENSTUDIO_TOKEN` (32+ characters), `OPENSTUDIO_TRUST_PROXY`, `OPENSTUDIO_LOG_LEVEL`, `OPENSTUDIO_VERSION`, `OPENSTUDIO_PORT`, `OPENSTUDIO_UID`/`OPENSTUDIO_GID`, `OPENSTUDIO_FOLDER_LABEL`. Flags win over variables. An empty variable counts as unset.
  - The sign-in behavior: the remembered token lasts 30 days. Ten wrong tokens a minute from one address lock it out for the rest of that minute, and clients behind one NAT share that budget.
  - Errors: the 421 page; a refused start for a short token or a bad URL; `--trust-proxy` needs a public URL.
- `docs/local-mode.md`: a public URL mode section (the variables, the flags `--public-url` and `--trust-proxy`, and that outside Docker the server still listens on 127.0.0.1 only, so the npm package and binaries go behind a proxy on the same machine); fix the Docker lines that say "build from a clone".
- `docs/agents.md`: in Docker, `/mcp` answers when the container has a public URL or `--token`; add the public URL example; update the troubleshooting row at :111.
- `docs/releasing.md` (new): bump every workspace version (`check-tag` enforces it); tag `v<version>` on main and push the tag; the two workflows it runs (`docker.yml` for the image, `release.yml` for npm and the binaries); the first-time step of making the GHCR package public in the GitHub UI; the pull check on amd64 and arm64; `edge` comes from every main push.
- `README.md`: one line linking the self-hosting Docker page.
- Copy: plain and specific; no em dashes, no marketing. Follow the existing pages' voice.
- Out of scope: any code, the compose file, the landing page.
- Done when: `cd apps/site && bun run check` passes, and every command in the docs matches the code (flag names, variable names, messages).

## After the merge (each needs the user's go-ahead; deliver ends at the local merge)

1. Push main and watch CI.
2. Tag and push `v0.1.0`. This runs `docker.yml` (the image) and `release.yml` (npm and binaries).
3. The owner makes the GHCR package public in the GitHub UI. It's a one-time step with no API.
4. Pull check: `docker pull ghcr.io/steamfield/openstudio:0.1.0` and a run on the Mac (arm64) and on `rr --host prod` (amd64).
5. Update the spec's Status and Progress lines and the README row 9.

## Verification

- Each landing: lane filtered tests, then `bun run test:server`, lint and typecheck after the merge, and the full gate at the phase tag.
- Exercise (step 4): run phase 1's curl demo against the bundled binary. Run the compose file with `--profile proxy` and Caddy `tls internal` on `charts.localtest.me`, sign in from a real browser, edit a chart, confirm the cookie is `__Host-` and Secure, connect `claude mcp add` against `https://charts.localtest.me/mcp` and watch an agent edit appear as an Undo step. Check that a different Host gets 421.
- Reviews: devil's-advocate (opus) on this plan before the scaffold; an opus lane review on every lane; a phase boundary review after phase 1; the final review (opus, naming `handling-errors` and `writing-tests`) on the whole diff, plus at most one fix review.

## Log

- 2026-12-05 plan critique (devil's-advocate, opus), 8 findings, all applied: optional LocalArgs fields; sign-in Referrer-Policy and Sec-Fetch-Site; Lax 30-day cookie; one limiter over every token check with a bounded map and compose trust-proxy wiring; env token redaction and MCP line; 421 Host escaping and refusal-log key; app.ts owns the MCP origin and public mode turns token mode on in Docker; public mode outside Docker stays loopback-bound.
- Lane 1a (gpt-6.1-sol): accepted choices: a flag replaces an invalid env value of the same setting before validation; `UsageError`s from parseArgs now keep their cause. Trimmed doc blocks it added to functions the lane didn't change. Lane review (opus), 3 findings, all fixed: an env token printed in local mode, a wrong `localToken` doc block, trust proxy without a public URL now refused (scaffold test updated to match).
- Lane 1b (gpt-6.1-sol): found two scaffold test bugs (the local-mode case fell into the `SECURE` default; the editor fixture's trailing newline), fixed in the scaffold.
- Lane 1b accepted choices: missing API credentials are refused without counting; only supplied wrong ones count. The limit map clears when a new address would pass 4096. Lane review (opus), 2 findings, both fixed: the `?token=` redirect used the decoded path (CR/LF gave a 500), now the encoded pathname; the guard order flipped between modes, now one order with a separate `limitGuard` after the Host check. The guards/sign-in import cycle: the lane added a boundary-plugin exception, rejected; `matchesToken` moved to `token.ts` instead (added to lane b's Owns).
- Phase 1 gate green 2026-12-05 (459 s with test:docker). Boundary review (opus), 5 findings: (1) taken narrower: one `checkToken` and one `tokenRequired` built in `createApp`, no general auth union, since RFC 12 designs that; (2) to (5) fixed as given: sign-in cookie guard moved to `sign-in.ts` as `signInGuard`, the duplicate blocked check removed, guard options objects with no default limiter, only `app.ts` applies the public MCP origin. Fixed by a gpt-6.1-sol run; `createApp` split into private helpers to stay under Biome's complexity limit.
- Phase 2 scaffold inline (compose, Caddyfile, workflow, Docker and publish-config tests); the compose test was seen failing with a broken port mapping. Lane 2a (gpt-6.1-terra, docs): lane review (opus), 4 findings, all fixed: trust proxy needed behind Caddy, `docker compose pull` for floating tags, `OPENSTUDIO_TOKEN` alone enables token mode, browsers re-sign-in after rotation. Added a test that the compose file shown in the Docker docs matches `deploy/compose.yaml`.
- Exercise 2026-12-05: compose stack with the proxy profile and Caddy `tls internal` on charts.localtest.me. Browser sign-in through the real form (wrong token, then right), `__Host-` cookie set, the library loaded, an axis-title edit autosaved to the chart file, MCP `read_chart` over HTTPS with the bearer linked the chart at the public origin, no bearer gave 403, plain HTTP gave 308 to HTTPS. Not exercised: an agent edit showing up as an Undo step in the open tab (covered by the existing MCP suites).
- Phase 2 gate green after updating `config-docs.test.ts`, which pins the local-mode flags table (two new rows). Tagged docker-image-phase-2.
- Final review (opus), 7 findings, all fixed (pre-fix SHA 53565a265888c962662caea33ce6ab12eb0781fc): an open tab's events stream retried a rotated token forever and locked its address out (web: stop on a null refresh; I also stopped presence, which reports every 20 s with the same stale token, and kept the backoff when a refresh succeeds, overriding my contract's 'retry at once'); tokens limited to `[A-Za-z0-9._~+/=-]` (non-Latin-1 broke headers, quotes and backslashes escaped past the redactor); a dead stderr assertion removed; a local env-token sign-in line; `paths.ts` and `SignInOptions`; the whole MCP result asserted; public mode logs 401 and 429 as 'request refused'. Fixed by two gpt-6.1-sol runs plus my presence change.
- Fix review (opus): all 7 fixed; 3 regressions, all fixed. (1) Stopping a tab's stream and presence on a null refresh also fired on a passing proxy 502 and never recovered; reverted, and the limit now counts distinct wrong tokens per address and window instead, so a stale tab costs one failure however often it retries. (2) The 401 warning was used up by the plain sign-in page; the limiter now reports the first wrong token and the lockout itself, and refusalLogger is back to 421 and 403. (3) The env-token Sign in line got the container-port note. No further review round, per the profile.
- Final gate 2026-12-05: lint, typecheck, site check, server (782), e2e (87), deploy assembly, build:deploy, routes (15) and test:docker (10) green. Vitest: 8988 of 8989 under a load average of 21 (Lightroom and Photoshop running); the one failure was a different landing timing test on each run (themes-carousel, then desk), both outside this diff, each passing alone, and the site-browser project passed alone (91 of 91). The Docker test's token message was updated after the character rule changed.
