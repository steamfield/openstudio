# RFC 12 technical design: self-hosted server

> **Status:** DRAFT. Reviewed 2026-12-08 by `ce:devils-advocate` against the code (16 findings, all folded in; see Review notes). It becomes REVIEWED when the five boards below exist and agree with it.
> **Product plan:** [12 Self-hosted server](../12-self-hosted-server.md)
> **Design boards:** none yet. Five are needed on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) before any interface lane starts: `ServerSetup` (first-run page), `ServerSignIn` (sign-in, invite and reset pages), `AdminMembers`, `AdminAssistant` and `AdminSystem`. The Interface section says what each must show.
> **Depends on:** RFC 26 (done: the published image and public URL mode, which this turns into accounts), RFC 16 local mode (done: the server, the file store, the HTTP store), RFC 10 (done: `ThemeStore`), RFC 19 (done: the adapters the proxy reuses). No engine work.
> **Written against:** main at `02a8f0b8`, OpenChart 9.13.0

## Summary

The server already exists: `apps/api` serves the editor, the chart routes and MCP from one container, and since plan 26 it answers on a domain behind one shared token. This RFC replaces that token with accounts. It adds one SQLite file beside the chart folder for users, sessions, invites, chart attribution, settings, encrypted provider keys and usage; keeps charts as the `.studio.json` files they are today; moves themes from each browser into the folder; and adds a backup command, a version guard, an admin area and the assistant proxy. Accounts are a mode of the same binary, off by default, so local mode and shared-token installs don't change.

## Current state

- One server shape. `createApp` takes `mode: 'local'` only (`apps/api/src/app.ts:30`). Public URL mode is that app with a `site` (`app.ts:45-46`), which turns the token on (`app.ts:61`) and adds the wrong-token limit and the sign-in guard (`app.ts:68-80`).
- Credentials are one secret. The editor page needs a cookie holding the token itself, `SameSite=Lax`, 30 days (`apps/api/src/sign-in.ts:18-31`, `:73-96`). `/_studio` requests carry it in `X-OpenStudio-Token`, `/mcp` as a bearer (`apps/api/src/guards.ts:88-101`). The page gets the token from a `<meta name="openstudio-server">` tag of `{ token, folder, version }` (`packages/library/src/location.ts:3-7`), built once at start (`app.ts:172-176`), which `openStore` reads to choose the HTTP store (`apps/web/src/store/open-store.ts:61-62`). `createHttpStore` treats any 403 as "refresh the tag and retry", and a second 403 as a stopped server (`packages/library/src/http-store.ts:52-74`).
- The guards worth keeping: one accepted Host besides loopback (`guards.ts:41-55`), an Origin check on every non-GET `/_studio` request with no CORS (`guards.ts:140-153`), and a strict public URL parser (`apps/api/src/public-url.ts:29-43`). The wrong-token limit blocks an address after ten distinct wrong credentials in a minute, on every route (`apps/api/src/token-limit.ts:15-44`, `guards.ts:58-66`).
- Charts are files. `createFileStore` implements `ChartStore` over `charts/<id>.studio.json`. Its index, `.openstudio/library.json`, is a cache: entries are parsed with a schema that drops unknown keys (`apps/api/src/file-store/index-file.ts:26-39`), and a missing or unreadable index is rebuilt from the files (`file-store.ts:82`, `index-file.ts:184`).
- The editor's saves are conditional, the routes are not. `PUT /charts/{id}` takes `If-Match: "<revision>"` and answers a stale one with `StaleWriteError` and the current meta (`apps/api/src/routes/charts.ts:57-62`, `packages/library/src/wire.ts:44-50`), but a missing header or `If-Match: *` writes unconditionally (`routes/charts.ts:186-187`), and the HTTP store sends `*` when no revision is given (`http-store.ts:159`). `POST /purge` is open to any caller. The per-chart assistant record is one shared record written without a condition after every save (`routes/charts.ts:93`, `http-store.ts:170`).
- Nothing between two browsers but that refusal. The chart lock is Web Locks and BroadcastChannel inside one browser profile (`apps/web/src/charts/chart-lock.ts:1`). The server's presence map is global: it picks the most recent visible tab of anyone (`apps/api/src/presence.ts:18-33`), MCP uses it when a tool names no chart (`apps/api/src/mcp/chart-target.ts:10-11`), and `requestOpen` reaches every events subscriber (`presence.ts:54-58`).
- The editor reads "served over HTTP" from the location kind `folder`. `openStore` always returns it for a tagged page (`open-store.ts:107`), and eleven branches test it: the events stream (`charts/events-stream.ts:21`), following outside changes (`charts/chart-session.ts:314`), presence (`app/App.tsx:76`, `app/StoreProvider.tsx:58`), bootstrap, where any other kind runs the browser path of legacy migration, sample seeding and a client purge (`charts/bootstrap.ts:104`), the stopped state (`chart-session.ts:83`, `charts/library-failure.ts:30`), and `chart-session.ts:118`, `charts/library-events.ts:87`, `charts/store-words.ts:6` and `theme-editor/ImportThemeDialog.tsx:97`. The type already has a `server` kind (`location.ts:9-12`) that nothing returns.
- `ChartMeta` records no person (`packages/library/src/types.ts:10-33`).
- Themes are browser-only: `ThemeStore` has kinds `indexeddb` and `memory` (`apps/web/src/store/theme-types.ts:29-47`) and lives in `apps/web`.
- The assistant calls providers from the browser with the author's key. `TurnRequest` carries provider-native messages (`packages/assistant/src/model-client.ts:12-15`, `:33-39`), so a request is tied to one provider. RFC 19 reserved server mode for this RFC (`plans/technical/19-ai-assistant.md:98`).
- Packaging is done: the image's command is `local /data --host 0.0.0.0 --no-open` with a health check (`Dockerfile:23-25`), `deploy/compose.yaml` passes four variables and has the Caddy profile, and `docker.yml` publishes to `ghcr.io/steamfield/openstudio`.
- `apps/api` keeps runtime access in two files: `bun` and `bun:*` imports only in `src/main.ts` and `src/server.ts`, `node:*` only in a named list (`apps/api/biome-plugins/boundaries.grit`).
- Browser tests of the HTTP store spawn a real local-mode server behind Vite's proxy and inject the tag by hand (`apps/web/src/test/local-server-process.ts`, `apps/web/vitest.config.ts:16`).

## Design

### Modules and boundaries

Accounts mode is `OPENSTUDIO_ACCOUNTS=1`. It requires a public URL and `OPENSTUDIO_SECRET` (at least 32 characters) and refuses to start without either, or with `OPENSTUDIO_TOKEN` set, in the style of the existing usage errors (`apps/api/src/main.ts:90-104`). The folder's token file is ignored and the shared token is refused everywhere. `AppOptions.mode` gains `'accounts'`; `createApp` keeps the Host and Origin guards and swaps the token guard and sign-in guard for the session guard. The start log's redaction covers the secret as it covers the token. `deploy/compose.yaml` passes the two new variables.

New code in `apps/api/src/`:

| Module | Holds | May import |
| --- | --- | --- |
| `db/` | The `Db` interface the app uses (queries as functions), the ordered migration list and the version guard. The `bun:sqlite` handle is opened in `main.ts` and passed in | Types only |
| `accounts/` | Users, roles, sessions, invite and reset links, agent tokens, the session guard, setup state, sign-in backoff | `db`, the auth library, `guards` |
| `routes/accounts.ts`, `routes/admin.ts` | `/_studio/v1/me`, `/_studio/v1/admin/members`, `/invites`, `/settings`, `/system`, `/backup`, each a `createRoute` | `accounts`, `db` |
| `pages/` | The server-rendered setup, sign-in, invite and reset pages | `accounts` |
| `theme-store/` | `ThemeStore` over `themes/<id>.theme.json` and `themes/assets/`, with the file store's atomic writes | `@openstudio/library`, `file-store/io` |
| `assistant-proxy/` | Provider keys, the allowlist, the AI policy, usage counts and the turn route | `db`, `@openstudio/assistant` |
| `backup.ts` | The snapshot the admin route and the `openstudio backup` command both run | `db`, `file-store` |

The boundary rule's `node:` list gains `theme-store/`, `accounts/` (the setup-code file), `backup.ts` and the System route's disk reading. `packages/library` gains the `ThemeStore` types (moved from `apps/web`), an HTTP theme store, a `describeThemeStore` contract, and `served(location)` in `location.ts`. `apps/api` may now import `@openstudio/assistant`. `apps/web` gains an `admin/` folder loaded through `LazySurface`. `docs/architecture.md`, the boundary tests and `AGENTS.md`'s library-writes and store-contract invariants are updated in the same phases.

Location. For an accounts tag, `openStore` returns `{ kind: 'server', host }`. The eleven `folder` branches split in two: behavior branches (events stream, following changes, presence, bootstrap's skip of migration, seeding and client purge, the stopped state, library broadcast) switch to `served(location)`, true for `folder` and `server`; copy branches (`store-words.ts`, the theme import dialog) switch on the kind and gain `server` wording. All eleven are phase 1, because without them a member's browser would push its old drafts into the shared library and never see a colleague's save.

Storage. One SQLite file, `.openstudio/server.db`, in WAL mode, opened with `bun:sqlite`, which ships in the runtime. Tables: the auth library's (`user`, `session`, `account`, `verification`), `invite`, `agent_token`, `chart_author`, `setting`, `provider_key`, `model_allow` and `usage`. Charts and themes stay files. The product plan asked for `ChartStore` over SQLite (`12-self-hosted-server.md:188`); this keeps the file store, because it is built, contract-tested, already what every shared-token install holds, and readable by a script or git. The plan's "a database file and a directory of files" (`:55`) still describes the folder.

Sign-in and sessions. The auth library owns password hashing, session creation and expiry, and later OIDC. Recommended: Better Auth, on its documented `bun:sqlite` database, `emailAndPassword.disableSignUp`, custom password hash hook and admin plugin (its docs, read 2026-12-08). Its HTTP handler is not mounted: our pages and routes call it on the server, so it adds no endpoints, nothing lands under `/api` (reserved for RFC 16's public API, `plans/technical/16-local-mode.md:107`), and every request passes our Host, Origin and session guards. Passwords hash with the runtime's Argon2id through the hook, injected from `main.ts`. A user exists only through setup or an invite. Phase 1 opens with a spike that must pass each of these before anything is built on it: a `__Host-` cookie with `SameSite=Strict`; its tables created and migrated inside our own start-up transaction, with its schema changes covered by our version guard; the hash hook used by the admin set-password path; bundling into `dist/main.js` and the compiled binaries; no outbound calls; and a session check that costs no database read on presence and events requests. Any failure switches to hand-written sessions (Alternatives).

The session cookie is `__Host-openstudio_session`, `HttpOnly`, `Secure`, `SameSite=Strict` (the plan-level decision in `plans/README.md`), 30 days sliding. Accounts mode needs HTTPS, with one documented exception: a loopback `http://` public URL, for trying accounts on one machine, drops the `__Host-` prefix and `Secure` as the token cookie already does (`sign-in.ts:18-19`). The test harness uses that configuration; it is not a test-only branch.

API credentials. `/_studio` accepts the session cookie, the existing Origin check and a per-session CSRF value in `X-OpenStudio-Token`. The server tag is injected per request (a change to `assets.ts`, which builds it once today) and carries the CSRF value as `token`, the public host as `folder` and `mode: 'accounts'`. Three refusals get distinct answers, because today's single 403 would send a member with no rights into the "server stopped" notice:

| Answer | Meaning | Client |
| --- | --- | --- |
| 401 | No session, or it ended | `SignedOutError`, which extends `StoreStoppedError`, so autosave's reconnect path keeps the edit and saves it after sign-in (`apps/web/src/editor/autosave.ts:216-227`); the events stream treats it the same and its reconnect announces the return |
| 403 `{ code: 'csrf' }` | The tag is stale | Refresh the tag and retry, the existing path; an empty-body 403 keeps this meaning in local and shared-token modes |
| 403 `{ code: 'forbidden' }` | A member on an admin route, and later RFC 15's roles | `ForbiddenError`, no retry |

Limits. The address budget of `token-limit.ts` would lock a whole desk behind one NAT address out of everything, so accounts mode doesn't use it for API requests. A request with a valid session is never blocked and a CSRF mismatch is never counted. Sign-in attempts get an increasing delay per account (no hard lock, so nobody can lock a colleague out) and a per-address budget that applies to the sign-in, invite, reset and setup forms only.

Session lifecycle. Removing a member or issuing a reset link revokes that member's sessions and agent tokens in the same transaction. Events streams are tracked per session and closed on revoke. Invite and reset pages consume their code on the form's POST, never on GET, since chat apps prefetch links; codes are 128 random bits, stored hashed, single-use, expiring after 7 days and 1 hour. Agent tokens show a last-used date and take an optional expiry.

First run. Until an admin exists, every page shows the setup page and `/_studio` and `/mcp` answer 503 `{ code: 'setup_required' }`. The form requires a 128-bit setup code that the server prints at start and writes to `.openstudio/setup-code`, deleted when setup completes, so the first visitor to a fresh public URL can't claim the instance. A folder that already has charts keeps them; they show no author.

Agents. `/mcp` accepts `Authorization: Bearer <agent token>`: a member creates named tokens from the account menu, stored hashed, shown once, revocable. Presence becomes per member: the report route records the session's user, the MCP tool context carries the token's member, and `openChart` and `requestOpen` consider only that member's tabs, so one member's agent never edits or opens a chart in a colleague's tab. Agent tokens ship in phase 1, since without them accounts mode has no MCP.

Attribution and conflicts. A `chart_author` row (`chart_id`, `created_by`, `updated_by`, `updated_revision`) is written in the same request as the put, in the routes and in `saveChart` for MCP. It is not in the index file, which is a cache that drops unknown keys and is rebuilt from the files. The store's meta is joined with it at read time into optional `createdBy` and `updatedBy` (`{ id, name }`), so a rename needs no rewrite and a removed member reads "Former member". A file edited on disk keeps `createdBy` and reads "Edited on disk" until the next save; an index rebuild changes nothing. RFC 15's ownership and folders go in the database on the same pattern. In accounts mode the routes refuse a wildcard or missing `If-Match` on an existing chart, and the editor's "overwrite" choice sends the revision from the conflict it is answering. `/purge` becomes admin-only; the server's daily purge is unchanged.

Two members can open one chart. Each sees the other's saves arrive through the events stream as an outside change, and a save over an unseen change is refused with the conflict notice, now naming who and when. The chart event carries the member's name, so the Undo step reads "Change by Dana". Undoing that step and saving does revert Dana's change, with no conflict, since the revision matches; that stays true until RFC 15's lock. The assistant record is kept per chart and member, so one member's conversation and row-sharing choice aren't shown to or overwritten by another.

Themes and settings. In accounts mode the editor opens the HTTP theme store, so the desk shares one theme collection, its fonts and one default theme. On first sign-in in a browser that holds themes in IndexedDB, the theme screen offers "Copy this browser's themes to the server" once. Any member can edit themes in v1. Workspace settings (name, default theme, AI policy) are rows in `setting`. Per-member preferences stay in the browser; see Open decision 5. Import of project files and backup zips is the editor's existing import over the store interface: charts go to the chart store, a zip's themes to the server theme store.

Assistant proxy. `POST /_studio/v1/assistant/turn` takes the `TurnRequest` the browser already builds and streams `TurnEvent`s back as server-sent events, with a heartbeat every 15 seconds because the server's idle timeout is 60 (`apps/api/src/server.ts:27`). Messages are provider-native, so the browser gets one proxy client per provider, each building that provider's messages and posting here, and the server refuses a request whose messages don't match the key's provider. The server checks the session, that the assistant is on, and the model against the allowlist; caps `maxTokens` and the body size; and applies the member's weekly spend limit (Open decision 10), since `system` and `tools` come from the client and an allowlisted model is otherwise an open relay on the organization's key. Two of the product plan's policy switches are advisory in v1 and labeled so on the Assistant page: "send sample rows" is honored by the editor but can't be checked inside opaque messages, and "members may not use their own key" hides the option but can't stop a browser calling a provider (Open decision 9). Keys are encrypted with AES-256-GCM under a key derived from `OPENSTUDIO_SECRET` with HKDF, a random nonce each, and never returned. Usage is a row per member, UTC day, provider and model holding input and output tokens, turns and cost in microdollars. Each turn's usage event is priced from the allowed-model list and added when it arrives. The adapters report usage only at the end of a turn, so a turn the member stops records nothing. `GET /_studio/v1/me/assistant-usage` returns this week's spend, the member's limit and the reset time, and the Assistant page reports cost per member first, with tokens as detail.

Operations. A backup is taken by the running server, which holds the store's write queue while it copies: `VACUUM INTO` writes the database as `server.db` in the destination, then `charts/`, `themes/` and `.openstudio/` are copied, without the live database and its `-wal` and `-shm` files, the token, the setup code, logs, the lock, temporary files and earlier backups. The destination is `backups/<timestamp>/` inside the data folder by default, or a path given by `OPENSTUDIO_BACKUP_DIR` for a second mounted volume. `openstudio backup <folder>` runs it: over loopback with a key from `.openstudio/backup-key` when a server holds the folder, directly when none does. Restore is unpacking a snapshot into an empty folder. Migrations run at start in one transaction, tracked in `PRAGMA user_version`; a newer database stops the server with "This data folder was written by a newer OpenStudio. Update this install." The guard ships with the first schema, in phase 1.

### Project format and operations

None. Accounts, attribution and settings are library and server data; the project file and the operations registry don't change. `ChartMeta`'s two new fields are optional and set only by a server in accounts mode, so `describeChartStore` gains a third variant (attributed meta) beside the two it has.

### Engine work

None.

### Interface

Boards don't exist yet; each must be drawn before its lane. DESIGN.md applies throughout.

- Server-rendered pages (`ServerSetup`, `ServerSignIn`): setup (setup code, admin name, email, password, workspace name), sign-in (email, password, "Ask an admin for a reset link"), accept invite, reset. HTML forms with the tokens stylesheet inlined, so the editor's files stay behind the session. One inline script on the sign-in page copies `location.hash` into a hidden field, and the server redirects back to it when it starts with `#/`, so a link to a chart survives signing in.
- Library: the storage strip reads "Stored on studio.example.org", rows show author and last editor, and an account menu holds agent tokens, change password and sign out.
- Admin area at `#/admin/members`, `#/admin/assistant` and `#/admin/system` (`apps/web/src/app/routes.ts:58`), shown to admins and refused by the server for members. Members: list, role, invite link, reset link, remove. Assistant: provider keys, allowlist, default model, policy switches (two labeled advisory), the default weekly limit and per-member limits, usage per member for a week (cost first, tokens as detail). System: version, the configured URL beside the one in use, storage used and free, "Back up now" and the command, health. The product plan's Sign-in page waits for OIDC, since it would hold no control.
- Editor: the signed-out notice ("Signed out. Sign in again to save.", opening sign-in in a new tab), and the conflict notice and Undo label with a name.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| Accounts on without a public URL, a secret or HTTPS, or with a shared token set | Expected, at start | One line on stderr, exit 1 |
| Data folder not writable; database newer than this build | Expected, at start | One line on stderr, exit 1 |
| Setup not finished | Standing condition | The setup page; 503 `setup_required` on the APIs |
| Wrong email or password; too many attempts | Expected | The sign-in page, with the wait |
| Used or expired invite or reset link | Expected | The link's page, with "Ask an admin for a new link" |
| Session ended or member removed mid-edit (401) | Standing condition | The signed-out notice; the edit stays and saves after sign-in |
| Stale CSRF value | Expected | None; the store refreshes the tag |
| Member on an admin route | Expected (`ForbiddenError`) | Not reachable from the interface |
| Stale save | Expected (`StaleWriteError`) | The conflict notice, naming who and when |
| Disk at 90%; disk full | Standing condition; expected (`StoreFullError`, 507) | An admin banner; the out-of-space notice with the server wording |
| Assistant off, model not allowed, weekly limit reached, provider refuses the organization's key | Expected (409 `assistant_off`, 400 `model_not_allowed`, 429 `over_limit`, or an `error` frame in the stream) | The assistant panel's provider-error notice (`providerErrorCopy` in `apps/web/src/assistant/assistant-copy.ts`), with the server's sentence as is (`ProviderError` kind `organization`) |
| Stored key can't be decrypted | Standing condition | The Assistant admin page |
| Server unreachable | Standing condition | The "not saved" notice and retry, unchanged |

The refusal lists that must agree gain these: `packages/library/src/wire.ts` (`statusFor`, `errorFor`), `apps/web/src/charts/chart-session.ts`, `charts/library-failure.ts` and `thrownFailure` in `apps/api/src/mcp/results.ts`.

## Testing

Every new test is watched failing once, with the break named in the commit.

- `bun test` in `apps/api`: migrations from each earlier schema version and the newer-version refusal; the guard matrix in accounts mode over `createApp` (no cookie, stale CSRF, wrong Origin, member on an admin route, expired session, removed member's session, stream and agent token, the shared token refused, wildcard `If-Match` refused, purge as a member, setup required); setup can't run twice or without the code; a GET doesn't consume an invite; one member's agent can't target or open another's tab; attribution survives an index rebuild and a disk edit; the stores pass `describeChartStore`'s attributed variant and `describeThemeStore`; key encryption round-trips and fails closed under another secret; the proxy refuses an unlisted model, a mismatched provider and a request from a member at their weekly limit before any provider call, against a fake provider endpoint; a backup taken while charts are saved, deleted and restored brings back every chart and account.
- Vitest browser tests in `apps/web`, on the existing harness: a spawned server in accounts mode whose public URL is the Vite origin, with a command that creates a session. The library shows author and last editor; a colleague's save arrives and Undo names them; the conflict notice names the other member from a state where the name was already right; the signed-out notice keeps an edit and saves it after sign-in; each admin page's whole table after an invite, a role change and a removal; a member sees no admin entry; a browser's old drafts are not pushed to the server.
- Playwright, each naming its boundary: two browser contexts as two members on one chart (two sessions); a reload that keeps the session and a sign-out that ends it (real cookies); a chart link that survives sign-in (a real navigation); the first-run flow against the built image, then an upgrade from the previous image with seeded data (deployment wiring, in the Docker suite).
- Parity: a named subset of the e2e suite runs against accounts mode, one spec per step (Data, Visualize, Publish), not the whole suite a third time.

## Phases

1. Accounts. The spike, the database with its migrations and version guard, setup, sign-in, sessions, the three refusals and the signed-out state, the `server` location and its eleven branches, per-member presence, agent tokens for MCP, wildcard and purge rules, the Members page. At the end an admin sets up a fresh install, invites a colleague, both see one library and each other's saves, and each connects their own agent.
2. People on charts. `chart_author`, author and last editor in the library, the named conflict notice and Undo label, the per-member assistant record.
3. Themes and workspace settings on the server. `ThemeStore` in `packages/library`, the file and HTTP theme stores, the default theme, the one-time copy from a browser.
4. Running it. Backup and restore, the System page, disk warnings, the upgrade job, idle memory and image size measured in CI, and the docs: the Docker page's accounts section, the compare table, the configuration reference, `docs/agents.md`.
5. Organization assistant keys. Keys, allowlist, policy, cap, the proxy route, the per-provider proxy clients, usage.
6. After v1: OIDC and the Sign-in admin page; SMTP for invites and resets.

Phases 1 and 2 are the MVP a desk can adopt. Phase 5 depends only on phase 1.

## Alternatives considered

- Charts in SQLite, as the product plan first proposed. One file to back up and transactional saves, but it discards a working store, needs a migration for every shared-token install, and ends "charts are files".
- Attribution in the index file. Rejected in review: the index is a rebuildable cache.
- Sessions written by hand (a random id, hashed in a table, Argon2id from the runtime). About 200 lines and no dependency, and the fallback if the spike fails; the product plan names hand-written authentication as its top risk.
- Mounting the auth library's HTTP handler. Rejected: its endpoints would sit outside our guards.
- Accounts as the default for any public URL. It breaks every shared-token install on upgrade. Open decision 2.
- A separate `openstudio serve` command. The image's command, health check and docs all say `local`, and the difference is one variable.

## Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The auth library fails the spike checklist | Medium | High | The checklist runs first; hand-written sessions are the fallback, with the security review moved earlier |
| Two members edit one chart and one loses work to a refused save or an Undo | Medium | Medium | Saves arrive within seconds, the notice offers a copy and names the person. RFC 15's lock is the real fix |
| A setup page on a public URL is claimed by a stranger | Low | High | The setup code, and 503 on the APIs until setup |
| The organization key is used as a general relay by a member | Medium | Medium | `maxTokens` and body caps, weekly per-member dollar limits, usage per member |
| The image is over the product plan's 200 MB target (about 285 MiB on arm64, measured 2026-12-06) and idle memory is unmeasured against 150 MB | Certain | Low | Measure both in CI in phase 4; Open decision 6 |
| Losing `OPENSTUDIO_SECRET` loses the provider keys and every session | Low | Medium | Documented; keys are re-entered, members sign in again, charts are untouched |

## Open decisions

1. **Auth library.** Recommended: Better Auth if it passes the spike; hand-written sessions otherwise.
2. **Is shared-token mode kept once accounts ship?** Recommended: yes for one person and local use, with the Docker docs pointing desks at accounts.
3. **Where charts live.** Recommended: stay as files, with the database beside them. This departs from the product plan's handoff step 2.
4. **Who may edit themes in v1.** Recommended: every member, until RFC 15's roles.
5. **Per-member preferences on the server** (dark mode, panel layout, last model). Recommended: not in v1; a `preference` table in phase 3 is about a day if you want it.
6. **The 200 MB image target.** Recommended: restate it as 320 MB and track it in CI, since the fonts and the PNG renderer account for the size.
7. **Session length.** Recommended: 30 days, sliding, matching today's token cookie.
8. **Loopback `http://` public URLs in accounts mode.** Recommended: allowed and documented for trying it on one machine; anything else needs HTTPS.
9. **Enforcing "no own keys" with a `connect-src` policy.** RFC 19 sets none because the table image check fetches any host. Recommended: advisory in v1; revisit with RFC 13's content security review.
10. **Assistant spend limits.** Decided 2026-12-08: weekly limits in US dollars only, with no daily cap (busy days must not be blocked) and no workspace-wide total. The workspace has a default weekly limit per member, and an admin can set a different limit for one member. A cleared limit means no limit, and removing a member's own limit returns them to the default. Weeks reset at a fixed Monday 00:00 UTC, not on a rolling window. The proxy refuses a member whose spend this week has reached their limit with 429 `over_limit` until the reset. A turn already running finishes, so spend can go slightly past the limit. Cost is each turn's input and output tokens priced from the allowed-model list (US dollars per 1M tokens, from OpenRouter's price list or typed by the admin where the provider lists none). Recommended starting default: no limit until the admin sets one.

## Review notes

`ce:devils-advocate`, 2026-12-08, 16 findings, all accepted. The three that changed the design most: the `server` location kind would have switched off the events stream, presence and the folder bootstrap in eleven places; presence and MCP targeting were global, so one member's agent would have edited another's open chart; and attribution was headed for a cache file that is rebuilt from disk. Also folded: backup consistency and its file list, the signed-out retry path, the overloaded 403, the address lockout, the unmounted auth handler and spike checklist, the proxy's relay and policy limits, the shared assistant record, unconditional writes and open purge, what phase 1 must contain, session lifecycle, the real test harness and the loopback rule, the Undo of a colleague's save, and the citation and compose fixes.
