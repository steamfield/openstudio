# RFC 12 technical design: self-hosted server

> **Status:** DRAFT
> **Product plan:** [12 Self-hosted server](../12-self-hosted-server.md)
> **Design boards:** none yet. Five are needed on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) before any interface lane starts: `ServerSetup` (first-run page), `ServerSignIn` (sign-in, invite and reset pages), `AdminMembers`, `AdminAssistant` and `AdminSystem`. The Interface section says what each must show. This RFC stays DRAFT until they exist and agree with it.
> **Depends on:** RFC 26 (done: the published image and public URL mode, which this turns into accounts), RFC 16 local mode (done: the server, the file store, the HTTP store), RFC 10 (done: `ThemeStore`), RFC 19 (done: the adapters the proxy reuses). No engine work.
> **Written against:** main at `02a8f0b8`, OpenChart 9.13.0

## Summary

The server already exists: `apps/api` serves the editor, the chart routes and MCP from one container, and since plan 26 it answers on a domain behind one shared token. This RFC replaces that token with accounts. It adds one SQLite file beside the chart folder for users, sessions, invites, settings, encrypted provider keys and usage; keeps charts as the `.studio.json` files they are today; moves themes from each browser into the folder; and adds a backup command, a version guard, an admin area and the assistant proxy. Accounts are a mode of the same binary, off by default, so local mode and shared-token installs don't change.

## Current state

- One server shape. `createApp` takes `mode: 'local'` only (`apps/api/src/app.ts:30`). Public URL mode is that app with a `site` (`app.ts:45-46`), which turns the token on (`app.ts:61`) and adds the wrong-token limit and the sign-in guard (`app.ts:68-80`).
- Credentials are one secret. The editor page needs a cookie holding the token itself, `SameSite=Lax`, 30 days (`apps/api/src/sign-in.ts:18-31`, `:73-96`). `/_studio` requests carry it in `X-OpenStudio-Token`, `/mcp` as a bearer (`apps/api/src/guards.ts:88-101`). The page gets the token from a `<meta name="openstudio-server">` tag of `{ token, folder, version }` (`packages/library/src/location.ts:3-7`), which `openStore` reads to choose the HTTP store (`apps/web/src/store/open-store.ts:61-62`) and `createHttpStore` sends and refreshes on a 403 (`packages/library/src/http-store.ts:40`, `:52-55`).
- The guards worth keeping: one accepted Host besides loopback (`guards.ts:41-55`), an Origin check on every non-GET `/_studio` request with no CORS (`guards.ts:140-153`), a budget of ten distinct wrong credentials per address per minute (`apps/api/src/token-limit.ts:15-44`), and a strict public URL parser (`apps/api/src/public-url.ts:29-43`).
- Charts are files. `createFileStore` implements `ChartStore` over `charts/<id>.studio.json` with an index in `.openstudio/library.json` (`apps/api/src/file-store/index-file.ts:13-24`), trash, a folder lock and a watcher for outside edits. The contract already says a server implements it (`packages/library/src/types.ts:3-4`, `:63`). The store location type already has a `server` kind (`location.ts:9-12`), though the editor's wording only knows browser and folder (`apps/web/src/charts/store-words.ts:6`).
- Every save is conditional. `PUT /charts/{id}` takes `If-Match: "<revision>"` (`apps/api/src/routes/charts.ts:57-62`, `:256-264`), and a stale one is a `StaleWriteError` carrying the current meta, sent as 412 or 409 (`packages/library/src/wire.ts:44-50`). This is the product plan's "one rule for every writer", and it is the only protection between two browsers: the chart lock is Web Locks and BroadcastChannel inside one browser profile (`apps/web/src/charts/chart-lock.ts:1`), and the server's presence map only tells MCP which chart is open (`apps/api/src/presence.ts:11`).
- `ChartMeta` records no person (`types.ts:10-33`). `PutOptions.origin` names an agent, not a member (`types.ts:53-54`).
- Themes are browser-only: `ThemeStore` has kinds `indexeddb` and `memory` (`apps/web/src/store/theme-types.ts:29-47`) and lives in `apps/web`, not in `packages/library`.
- The assistant calls providers from the browser with the author's key. The three adapters take a key and a base URL (`packages/assistant/src/adapters/anthropic-messages.ts:277`, `openai-chat.ts:311`, `gemini.ts:365`) behind `ModelClient` (`packages/assistant/src/model-client.ts:65`). RFC 19 reserved server mode for this RFC (`plans/technical/19-ai-assistant.md:98`).
- Packaging is done: the image's command is `local /data --host 0.0.0.0 --no-open` with a health check on `/_studio/v1/health` (`Dockerfile:23-25`), `deploy/compose.yaml` has the Caddy profile, and `docker.yml` publishes to `ghcr.io/steamfield/openstudio`. No release exists yet.
- `apps/api` keeps runtime access in two files: `bun` and `bun:*` imports only in `src/main.ts` and `src/server.ts`, `node:*` only in a named list (`apps/api/biome-plugins/boundaries.grit`).

## Design

### Modules and boundaries

Accounts mode is `OPENSTUDIO_ACCOUNTS=1`. It requires a public URL and `OPENSTUDIO_SECRET` (at least 32 characters), and refuses to start without either, in the style of the existing usage errors (`apps/api/src/main.ts:90-104`). `AppOptions.mode` gains `'accounts'`; `createApp` assembles the same Host, Origin and limit guards and swaps the token guard and sign-in guard for the session guard below. Without the variable nothing changes.

New code in `apps/api/src/`:

| Module | Holds | May import |
| --- | --- | --- |
| `db/` | The `Db` interface the app uses (prepared queries as functions), the ordered migration list and the schema version check. The `bun:sqlite` handle is opened in `main.ts` and passed in, as the boundary rule requires | `node:` nothing; types only |
| `accounts/` | Users, roles, sessions, invite and reset links, agent tokens, the session guard, the first-run setup state | `db`, the auth library, `guards`, `token-limit` |
| `routes/accounts.ts`, `routes/admin.ts` | `/_studio/v1/me`, `/_studio/v1/admin/members`, `/invites`, `/settings`, `/system`, each a `createRoute` | `accounts`, `db` |
| `pages/` | The server-rendered setup, sign-in, invite and reset pages, replacing the one in `sign-in.ts:34-46` for accounts mode | `accounts` |
| `theme-store/` | `ThemeStore` over `themes/<id>.theme.json` and `themes/assets/`, with the same atomic writes as the file store | `@openstudio/library`, `file-store/io` |
| `assistant-proxy/` | Provider keys (encrypt, decrypt), the allowlist, the AI policy, usage counts and the turn route | `db`, `@openstudio/assistant` |
| `backup.ts` | The `openstudio backup` command | `db`, `node:fs` (added to the boundary rule's list) |

`packages/library` gains the `ThemeStore` types (moved from `apps/web/src/store/theme-types.ts`), an HTTP theme store beside `http-store.ts`, and a shared `describeThemeStore` contract beside `describeChartStore`. `apps/api` may now import `@openstudio/assistant`; `docs/architecture.md` and the boundary test record it. `apps/web` gains an `admin/` folder (may import `app`, `store`, `core`, `shared`, `ui`), loaded on demand through `LazySurface`.

Storage. One SQLite file, `.openstudio/server.db`, in WAL mode, opened with `bun:sqlite`, which ships in the runtime and adds no dependency. Tables: `user`, `session`, `account` and `verification` (the auth library's), `invite`, `agent_token`, `setting` (workspace name, default theme id, AI policy), `provider_key` (ciphertext, provider, last four characters), `model_allow` and `usage` (member, day, model, token counts). Charts and themes stay files. The product plan asked for `ChartStore` over SQLite (`12-self-hosted-server.md:187`); this keeps the file store instead, because it is built, contract-tested, already what every shared-token install holds, and readable by a script or git. The product plan's "a database file and a directory of files" (`:54`) still describes the folder.

Sign-in and sessions. The auth library owns password hashing, session creation and expiry, and later OIDC. Recommended: Better Auth, which documents a `bun:sqlite` database, a Hono handler mount, `emailAndPassword.disableSignUp`, a custom password hash hook and an admin plugin that creates users, sets roles and passwords and revokes sessions (its docs, read 2026-12-08). Passwords hash with the runtime's Argon2id through that hook, injected from `main.ts`. Public sign-up is off: a user exists only through setup or an invite. Invite and reset links are ours: a row with a hashed single-use code, a role and an expiry (7 days for an invite, 1 hour for a reset), redeemed on a server-rendered page that calls the library's create-user or set-password on the server. The session cookie is `__Host-openstudio_session`, `HttpOnly`, `Secure`, `SameSite=Strict` (the plan-level decision in `plans/README.md`), so accounts mode refuses an `http://` public URL. An invite link opened from a chat app arrives without the cookie, which is fine: the page needs none.

API credentials. `/_studio` accepts the session cookie plus the existing Origin check and a per-session CSRF value sent in `X-OpenStudio-Token`. The server tag keeps its shape: `token` carries the CSRF value, `folder` the public host, so `createHttpStore` and its refresh path (`http-store.ts:52-55`) work unchanged. A 401 means the session ended; a 403 keeps meaning "refresh the tag". `/mcp` accepts `Authorization: Bearer <agent token>`: a member creates named tokens from the account menu, stored hashed, shown once, revocable, and every MCP write is attributed to that member with the client name as today's `origin`.

First run. Until an admin exists, every page request shows the setup page, and the form requires the setup code the server prints at start and writes to `.openstudio/setup-code`, so the first visitor to a fresh public URL can't claim the instance. A folder that already has charts (a shared-token install turning accounts on) keeps them; they show no author.

Attribution and conflicts. `ChartMeta` gains optional `createdBy` and `updatedBy` (`{ id, name }`). The server sets them from the session in the routes and in `saveChart` for MCP (`apps/api/src/mcp/chart-target.ts`), stores the id in the index entry and resolves the name at read time, so renaming or removing a member needs no rewrite; a removed member reads "Former member". `StaleWriteError.current` then carries who saved last, and the conflict notice can say "Dana changed this chart 2 minutes ago". Two members can open one chart: each sees the other's saves arrive through the events stream as an outside change, the same path local mode uses for a file edited on disk, and a save over an unseen change is refused. Locking across browsers is RFC 15.

Themes and settings. In accounts mode the editor opens the HTTP theme store, so the desk shares one theme collection, its uploaded fonts and one default theme for new charts. On first sign-in in a browser that holds themes in IndexedDB, the theme screen offers "Copy this browser's themes to the server" once. Any member can edit themes in v1; roles on themes are RFC 15. Per-member preferences (dark mode, panel layout, last model) stay in the browser; see Open decision 5.

Assistant proxy. `POST /_studio/v1/assistant/turn` takes the `TurnRequest` the browser already builds (`model-client.ts:33`) and streams `TurnEvent`s back (`:45`) as server-sent events. The server checks the session, the AI policy and the model against the allowlist, decrypts the provider key, and calls the provider with the same adapter code. RFC 19 named `/api/assistant/turn`; `/api` is reserved for RFC 16's public API (`plans/technical/16-local-mode.md:107`), so it goes under `/_studio/v1`. The browser gets a fourth `ModelClient` that posts to this route; the loop, tools and panel don't change. Keys are encrypted with AES-256-GCM under a key derived from `OPENSTUDIO_SECRET` with HKDF, a random nonce per key, and are never returned: the admin page shows provider and last four characters. A changed secret makes stored keys unreadable, and the Assistant page says so and asks for them again. Usage is one row per member, day and model, summed from the adapters' usage events.

Operations. `openstudio backup <folder> <destination>` runs against a live server: `VACUUM INTO` for the database, then a copy of `charts/`, `themes/` and `.openstudio/` minus logs, the lock and the temporary folder. The database references chart ids only for display, so a chart saved between the two steps restores as a chart with no recorded author, never as a broken one. Restore is unpacking the folder. Migrations run at start inside one transaction, tracked in `PRAGMA user_version`; a database with a higher version stops the server with "This data folder was written by a newer OpenStudio. Update this install.", the server-side match of the browser's message (`open-store.ts:16-17`).

### Project format and operations

None. Accounts, attribution and settings are library and server data; the project file and the operations registry don't change. `ChartMeta`'s two new fields are optional, written only by a server in accounts mode, and ignored by the IndexedDB, memory and file stores, so `describeChartStore` gains a third variant (attributed meta) instead of changing the two it has.

### Engine work

None.

### Interface

Boards don't exist yet; each must be drawn before its lane. DESIGN.md applies throughout, including the 2px radius and no left-border selection.

- Server-rendered pages (`ServerSetup`, `ServerSignIn`): setup (setup code, admin name, email, password, workspace name), sign-in (email, password; "Ask an admin for a reset link"), accept invite (name, password), reset (new password). Plain HTML forms with the tokens stylesheet inlined, no script, so the editor's files stay behind the session as they are behind the token today.
- Library: the storage strip reads "Stored on studio.example.org" (`store-words.ts` gains the `server` kind), rows show author and last editor, and an account menu holds agent tokens, change password and sign out.
- Admin area at `#/admin/members`, `#/admin/assistant` and `#/admin/system` (`apps/web/src/app/routes.ts:58`), shown to admins only and refused by the server for members. Members: list, role, invite link with copy, reset link, remove. Assistant: provider keys, model allowlist, default model, the three policy switches, usage per member. System: version, the configured URL beside the one the browser is using with a warning when they differ, storage used and free, the backup command, health. The product plan's Sign-in page is left out until OIDC exists, since it would hold no control.
- Editor: a signed-out state ("Signed out. Sign in again to save.", with a link that opens sign-in in a new tab and keeps the tab's edits), and the conflict notice with a name and time.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| Accounts on without a public URL, a secret or HTTPS | Expected, at start | One line on stderr, exit 1 |
| Data folder not writable; database newer than this build | Expected, at start | One line on stderr, exit 1 |
| Wrong email or password; too many attempts | Expected | The sign-in page; the limit reuses `token-limit.ts`, keyed by address and by account |
| Used or expired invite or reset link | Expected | The link's page, with "Ask an admin for a new link" |
| Session ended mid-edit (401) | Standing condition | The editor's signed-out notice; edits stay in the tab and save after sign-in. A new `SignedOutError` extends `StoreUnavailableError` |
| Stale save | Expected (`StaleWriteError`) | The existing conflict notice, now naming who and when |
| Member calls an admin route | Expected (403 with a code) | Never reachable from the interface; the route refuses |
| Disk at 90% | Standing condition | A banner for admins, from `/system` |
| Disk full | Expected (`StoreFullError`, 507, both exist) | The existing out-of-space notice with the `server` wording |
| Model not on the allowlist; assistant turned off; provider refuses the key | Expected | The assistant panel's existing provider-error notice, through `ProviderErrorKind` (`model-client.ts:95`) |
| Stored key can't be decrypted | Standing condition | The Assistant admin page |
| Server unreachable | Standing condition | Local mode's "not saved" notice and retry, unchanged |

The refusal lists that must agree gain these: `packages/library/src/wire.ts` (`statusFor`, `errorFor`), `apps/web/src/charts/chart-session.ts`, `charts/library-failure.ts` and `thrownFailure` in `apps/api/src/mcp/results.ts`.

## Testing

- `bun test` in `apps/api`: migrations from every earlier schema version, and the newer-version refusal; the guard matrix in accounts mode (no cookie, wrong CSRF value, wrong Origin, member on an admin route, expired session, revoked agent token) over `createApp`; setup can't run twice or without the code; invite and reset codes are single-use and expire; the file store and HTTP store pass `describeChartStore`'s attributed variant; the theme stores pass `describeThemeStore`; key encryption round-trips and fails closed under another secret; the proxy refuses an unlisted model before any provider call, against a fake provider endpoint (network outside the app is the one thing the rules let us fake); backup taken during writes restores every chart and account.
- Vitest browser tests in `apps/web`, against an in-process `createApp` as the shared-token tests do (`apps/web/src/charts/shared-token.browser.test.tsx`): the library shows author and last editor; the conflict notice names the other member, starting from a state where the name was already correct; the signed-out notice keeps an edit and saves it after sign-in; each admin page's whole table after an invite, a role change and a removal; a member sees no admin entry.
- Playwright, each naming its boundary: two browser contexts as two members saving one chart (two sessions); a reload that keeps the session and a sign-out that ends it (real cookies); the first-run flow against the built image, then an upgrade from the previous image with seeded data (deployment wiring, in the Docker suite).
- The existing e2e suite runs a third time against accounts mode, which is the product plan's parity criterion.

## Phases

1. Accounts. The database and migrations, the auth library, setup, sign-in, sessions and CSRF on `/_studio`, the Members page, invite and reset links. At the end an admin sets up a fresh install, invites a colleague, and both see one library. Touches `apps/api` (`db`, `accounts`, `pages`, `routes`, `app.ts`, `main.ts`), `apps/web/src/admin`, `store-words.ts`.
2. People on charts, and agents. `createdBy` and `updatedBy`, author and last editor in the library, the named conflict notice, the signed-out state, agent tokens for MCP. Touches `packages/library`, the chart routes, `mcp/chart-target.ts`, `apps/web/src/charts` and `library`.
3. Themes and workspace settings on the server. `ThemeStore` in `packages/library`, the file and HTTP theme stores, the default theme, the one-time copy from a browser. Touches `packages/library`, `apps/api/src/theme-store`, `apps/web/src/store` and `themes`.
4. Running it. The backup command and restore doc, the version guard, the System page, disk warnings, the upgrade job in CI, and the docs: the Docker page's accounts section, the compare table, the configuration reference. Touches `apps/api`, `apps/web/src/admin`, `apps/site`, `.github/workflows`.
5. Organization assistant keys. Provider keys, allowlist, policy, the proxy route, the browser's proxy client, usage. Touches `apps/api/src/assistant-proxy`, `packages/assistant`, `apps/web/src/assistant` and `admin`.
6. After v1: OIDC through the auth library and the Sign-in admin page; SMTP for invites and resets.

Phases 1 and 2 are the MVP a desk can adopt. Phase 5 depends only on phase 1.

## Alternatives considered

- Charts in SQLite, as the product plan first proposed. One file to back up and transactional saves, but it discards a working store, makes a migration for every shared-token install, and ends "charts are files".
- Sessions written by hand (a random id, hashed in a table, Argon2id from the runtime). About 200 lines and no dependency, but the product plan names hand-written authentication as its top risk, and OIDC would be hand-written next.
- Accounts as the default for any public URL. Simpler to explain, but it breaks every shared-token install on upgrade. Deferred to Open decision 2.
- Everything in the database, themes included. Rejected for the same reason as charts, and a theme file is what an author imports and exports already.
- A separate `openstudio serve` command. Rejected: the image's command, health check and docs all say `local`, and the difference is one variable.

## Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The auth library's schema or migration step doesn't fit a single embedded file opened by us, or fights our own migrations | Medium | High | Phase 1 starts with a two-day spike: the library on `bun:sqlite` with our tables beside it, migrated at start with no CLI. If it fails, fall back to hand-written sessions and get the security review earlier |
| Two members edit one chart and one loses minutes of work to a refused save | Medium | Medium | The events stream shows the other's save within seconds, and the notice offers a copy. RFC 15's lock is the real fix |
| A setup page on a public URL is claimed by a stranger | Low | High | The setup code from the server's log |
| `SameSite=Strict` confuses people who follow a link into the editor and see sign-in | Medium | Low | The sign-in page reloads into the session when one exists |
| The image is already over the product plan's 200 MB target (about 285 MiB on arm64, measured 2026-12-06) | Certain | Low | Accounts add little. Restate the target or trim the image in phase 4; Open decision 6 |
| Losing `OPENSTUDIO_SECRET` loses the provider keys and every session | Low | Medium | Documented; keys are re-entered, members sign in again, charts are untouched |

## Open decisions

1. **Auth library.** Recommended: Better Auth, confirmed by the phase 1 spike. The alternative is hand-written sessions.
2. **Is shared-token mode kept once accounts ship?** Recommended: yes for one person and local use, with the Docker docs pointing desks at accounts. Making accounts the default for a public URL can follow in a later minor version.
3. **Where charts live.** Recommended: stay as files, with the database beside them. This departs from the product plan's handoff step 2.
4. **Who may edit themes in v1.** Recommended: every member, until RFC 15's roles.
5. **Per-member preferences on the server** (dark mode, panel layout, last model), so they follow a person between computers. Recommended: not in v1; a `preference` table in phase 3 is about a day if you want it.
6. **The 200 MB image target.** Recommended: restate it as 320 MB and track it in CI, since the font files and the PNG renderer account for the size.
7. **Session length.** Recommended: 30 days, sliding, matching today's token cookie.
8. **Does accounts mode require HTTPS outright?** Recommended: yes, with `http://localhost` allowed for tests only.
