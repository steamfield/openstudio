# Plan: 12 Self-hosted server, accounts mode

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/shared/scripts/plan_graph.py
Started: 2026-12-08. Timebox: none. Landing branch: deliver/self-hosted.
Gate: the AGENTS.md full gate (measured once before phase 1 lands). Filtered tests: `bun test apps/api/tests/<path>` for the server, `bun run test -- --project <library|web-node|web-browser> <files> --maxWorkers=4` for Vitest. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Runner: plain commands. Before merging a phase, `rr vitest-ci` (CI's six shards on the Linux host).
Worktree setup: `bun install --frozen-lockfile`.
Lanes: Codex through the foreman CLI (user, 2026-12-08: "Delegate execution work to codex subagents"). `gpt-6.1-sol` for judgment lanes, `gpt-6.1-terra` for mechanical ones; never 6.2. Branch per lane: `foreman/self-hosted-<phase><lane>`, cut by `foreman start --new-worktree --from <phase base>`. I orchestrate, write contracts and the scaffold, check each lane, run the gate and merge. Every contract: AGENTS.md and `.claude/rules/testing.md` (plus `apps/api/docs/api.md` and `apps/api/docs/testing.md` for server lanes) are binding; run only its own filtered tests, once per change (rerunning after a fix is expected); no in-run Codex review; moves only with `git mv`. Lanes write their own tests from the brief's test-case list (the Codex flow in `~/.claude/commands/execute/codex.md`); I read them against the list at landing. Reviews are opus `ce:code-reviewer` agents at phase ends and the final. Each `foreman wait` is its own background Bash call.

Progress: done. All 11 phases tagged (`self-hosted-phase-1` to `-11`) and the final review fixes merged; merged to main and pushed 2026-12-08. Boards approved 2026-12-08.

Design source: RFC `plans/archive/technical/12-self-hosted-server.md` (reviewed by `ce:devils-advocate` 2026-12-08, 16 findings folded in; the deliver critique step is skipped, user confirmed 2026-12-08).

## Spec

Accounts mode replaces public URL mode's shared token with people: an admin sets up a fresh install with a setup code, invites colleagues, everyone signs in with email and password, sees one shared library of `.studio.json` files with who made and last changed each chart, shares one theme collection, and connects their own agents to `/mcp` with personal agent tokens. The admin also manages members, backups and organization assistant keys. Local mode and shared-token installs don't change.

In scope (the RFC's decisions, and its recommendations for the ten open decisions, user 2026-12-08):
- RFC phases 1 to 5. RFC phase 6 (OIDC, SMTP) is out.
- `OPENSTUDIO_ACCOUNTS=1` turns accounts mode on; it needs a public URL and `OPENSTUDIO_SECRET` (32+ characters) and refuses `OPENSTUDIO_TOKEN`. Same binary and image, off by default.
- One SQLite file `.openstudio/server.db` (WAL, `bun:sqlite`) for users, sessions, invites, agent tokens, chart attribution, settings, provider keys and usage. Charts and themes stay files.
- Auth library: Better Auth only if the spike passes all seven checklist items, otherwise hand-written sessions (Open decision 1). Result recorded in the Log.
- Session cookie `__Host-openstudio_session`, `HttpOnly`, `Secure`, `SameSite=Strict`, 30 days sliding; loopback `http://` public URLs drop the prefix and `Secure` (Open decisions 7, 8).
- Three refusals: 401 signed out (`SignedOutError extends StoreStoppedError`), 403 `{ error: { code: 'csrf' } }` (refresh the tag and retry; an empty-body 403 keeps this meaning in local and shared-token modes), 403 `{ error: { code: 'forbidden' } }` (`ForbiddenError`, no retry).
- Shared-token mode stays (Open decision 2). Charts stay files (3). Every member edits themes (4). Per-member preferences stay in the browser (5). Image target restated as 320 MB, tracked in CI (6). "No own keys" advisory (9). No default daily cap (10).
- Design boards: five boards (`ServerSetup`, `ServerSignIn`, `AdminMembers`, `AdminAssistant`, `AdminSystem`) drawn in a new design artifact and approved by the user before any board-gated lane starts (user, 2026-12-08). Server-rendered pages ship in phase 2 with plain semantic markup like today's `sign-in.ts`; phase 4 styles them from the boards.

Out of scope: OIDC and the Sign-in admin page, SMTP, RFC 15 roles, ownership, locks and folders, per-member preferences on the server, enforcing "no own keys" with `connect-src`.

Assumptions (defaulted without asking; the user can override):
- The 403 body uses the existing error envelope shape: `{ "error": { "code": "csrf" | "forbidden", "message": string, "requestId": string } }`.
- The RFC's phase 1 is split into plan phases 1 to 4 so each phase has two to four lanes; plan phases 5 to 9 are RFC phases 2 to 5, with the admin System and Assistant pages in their own board-gated phase.
- Accounts mode's sign-in page lives at `/sign-in`, setup at `/setup`, invite at `/invite/<code>`, reset at `/reset/<code>`, sign-out is `POST /sign-out`.

Error model:
- Start-up refusals (accounts without a public URL, secret or HTTPS, with a shared token, an unwritable folder, a newer database) are `UsageError` or a fixed sentence on stderr and exit 1, in `main.ts` style.
- Request refusals: the guard answers 401 (no or ended session), 403 csrf, 403 forbidden, 503 `{ error: { code: 'setup_required' } }` before setup, 429 on the sign-in budget; routes throw typed errors that `statusFor` maps. Store errors keep today's wire mapping.
- Client: `createHttpStore` turns 401 into `SignedOutError`, 403 forbidden into `ForbiddenError`, refreshes the tag once on a csrf or empty 403, and keeps every other mapping. The editor treats `SignedOutError` like a stopped store: the edit stays and saves after sign-in.
- The refusal lists that must agree: `packages/library/src/wire.ts` (`statusFor`, `errorFor`), `apps/web/src/charts/chart-session.ts`, `charts/library-failure.ts`, `thrownFailure` in `apps/api/src/mcp/results.ts`.

## Contracts (scaffold commit)

Phase 1's scaffold (written after the spike, since the schema depends on its verdict):

    apps/api/src/
      db/sqlite.ts          the minimal SQL handle interface the app uses (prepare, run, transaction); bun:sqlite's Database satisfies it; no runtime import
      db/migrations.ts      the ordered migration list (migration 1: accounts tables)
      db/migrate.ts         runs pending migrations in one transaction, tracks PRAGMA user_version, refuses a newer database (NewerDatabaseError)
      accounts/types.ts     Member, Role, Session, AgentToken, Link types shared by every accounts module
      accounts/revoke.ts    revokeAccess(db, userId): deletes a member's sessions and agent tokens; called inside the caller's transaction
      accounts/passwords.ts hash and verify through an injected Argon2id pair (Bun.password from main.ts)
      accounts/users.ts     create the first admin, create from an invite, list, rename, change role, remove
      accounts/sessions.ts  create, resolve (cached), slide, end, end all for a member; derives the CSRF value
      accounts/setup.ts     setup state and the setup-code file (.openstudio/setup-code)
      accounts/backoff.ts   per-account delay and per-address form budget; pure, clock injected
      accounts/links.ts     invite and reset codes: create, read without consuming, consume
      accounts/agent-tokens.ts  named agent tokens: create (shown once), list, revoke, resolve a bearer
    apps/api/src/router.ts  AppEnv Variables gain `member: Member | null` (null outside accounts mode)
    packages/library/src/location.ts  ServerTag gains optional `mode: 'accounts'`; `served(location)` implemented
    packages/library/src/errors.ts    SignedOutError (extends StoreStoppedError) and ForbiddenError declared
    packages/library/src/wire.ts      ForbiddenError <-> 403 { code: 'forbidden' } in statusFor and errorFor, with tests

The scaffold lands in two commits: the client and request contracts above (lanes c and d start from it, recorded as `Scaffold:`), then the database and accounts stubs after the spike (lanes a and b start from that commit, named in their contracts and in the Log).

The boundary plugin's `node:` list gains `accounts/setup.ts` in the scaffold. `bun:sqlite` is imported only in `main.ts` and in tests.

## Phases

### Phase 1: accounts kernel and the served client (MVP foundation)

Scaffold: 6ce958e6add3fdcee87880b75659f064787d7723
Tag: self-hosted-phase-1

Demo: `bun test apps/api/tests/db apps/api/tests/accounts` green; `bun run test -- --project library packages/library/src/http-store.test.ts` shows 401, csrf and forbidden handling; in the web suite, a page tagged `mode: 'accounts'` opens the HTTP store with location `server` and never runs the browser migration or seeding.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/input.ts, apps/api/src/accounts/users.ts, apps/api/src/accounts/sessions.ts, apps/api/src/accounts/setup.ts, apps/api/src/accounts/backoff.ts, apps/api/tests/accounts/identity/ | contracts, apps/api/src/token.ts | | gpt-6.1-sol | merged | foreman/self-hosted-1a | identity tests pass |
| b | M | apps/api/src/accounts/links.ts, apps/api/src/accounts/agent-tokens.ts, apps/api/tests/accounts/links/ | contracts, apps/api/src/token.ts | | gpt-6.1-sol | merged | foreman/self-hosted-1b | links and agent-token tests pass |
| c | M | packages/library/src/location.ts, packages/library/src/location.test.ts, packages/library/src/http-store.ts, packages/library/src/http-store.test.ts, packages/library/src/served-regressions.test.ts, apps/web/src/charts/served-regressions.test.ts, apps/web/src/store/open-store.ts, apps/web/src/store/open-store.test.ts, apps/web/src/store/server-tag.ts, apps/web/src/charts/events-stream.ts, apps/web/src/charts/events-stream.test.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/chart-session.test.ts, apps/web/src/charts/bootstrap.ts, apps/web/src/charts/library-failure.ts, apps/web/src/charts/library-failure.test.ts, apps/web/src/charts/library-events.ts, apps/web/src/charts/library-events.test.ts, apps/web/src/charts/store-words.ts, apps/web/src/charts/store-words.test.ts, apps/web/src/app/App.tsx, apps/web/src/app/StoreProvider.tsx, apps/web/src/theme-editor/ImportThemeDialog.tsx | contracts, apps/web/src/store/open-store.ts | | gpt-6.1-sol | merged | foreman/self-hosted-1c | library and web-node tests for the owned files pass |
| d | M | apps/api/src/presence.ts, apps/api/src/routes/presence.ts, apps/api/src/routes/charts.ts, apps/api/src/mcp/run.ts, apps/api/src/mcp/server.ts, apps/api/src/mcp/chart-target.ts, apps/api/src/mcp/chart-tools.ts, apps/api/src/app.ts, apps/api/tests/member-scope/, apps/api/tests/helpers/mcp-client.ts, apps/api/tests/mcp/chart-tools-regressions.test.ts, apps/api/tests/presence-regressions.test.ts, apps/api/tests/presence.test.ts | contracts, apps/api/src/mcp/chart-target.ts | | gpt-6.1-sol | merged | foreman/self-hosted-1d | member-scope tests and the existing presence, chart-route and MCP tests pass |

Test cases (each lane's brief carries its own list).

#### Lane a brief

- Goal: implement accounts identity on Better Auth: the form input checks, sign-in pacing, first-run setup and its code file, the member list and changes, and the session service the guard will call. Every signature is fixed by the scaffold stubs in `apps/api/src/accounts/` (`input.ts`, `backoff.ts`, `setup.ts`, `users.ts`, `sessions.ts`); implement them without changing a signature, error class or message the stub declares.
- Interface: the stubs above; `createAuth`, `Auth`, `SESSION_CACHE_SECONDS`, `sessionCookieName` in `accounts/auth.ts` (read-only, built by the scaffold from the spike's passing configuration); `revokeAccess` in `accounts/revoke.ts`; `inTransaction`, `SqlDatabase` in `db/sqlite.ts`; `MIGRATIONS` in `db/migrations.ts` (Better Auth's `user`, `session`, `account`, `verification` tables plus our `link`, `agent_token`, `setting`); `Member`, `Role` in `accounts/types.ts`. Tests build a real auth instance over a real `bun:sqlite` `Database(':memory:', { strict: true })` with `PRAGMA foreign_keys = ON`, migrated with `MIGRATIONS`, and passwords hashed by `Bun.password` with `algorithm: 'argon2id'` (tests may import `bun:sqlite` and use `Bun`; `src/` may not). The spike's working calls are in `apps/api/spike/auth.test.ts` on branch `foreman/rfc12-spike` (read with `git show foreman/rfc12-spike:apps/api/spike/auth.test.ts`); follow its use of `auth.api.createUser`, `signInEmail({ body, returnHeaders: true })`, `getSession({ headers, query: { disableCookieCache: true }, returnHeaders: true })` and `signOut`.
- Behavior:
  - `input.ts`: `checkName` trims; empty gives `AccountInputError('name', 'Enter a name.')`, over 100 characters `AccountInputError('name', 'Use a name of 100 characters or fewer.')`. `checkEmail` trims and lowercases; anything not matching one `@` with a dot in the domain and no spaces, or over 254 characters, gives `AccountInputError('email', 'Enter an email address like dana@example.org.')`. `checkPassword`: under 12 characters `AccountInputError('password', 'Use a password of at least 12 characters.')`, over 256 `AccountInputError('password', 'Use a password of 256 characters or fewer.')`; never trims.
  - `backoff.ts`: per email (lowercased), the first three failures within an hour cost nothing; from the fourth, `check` answers `wait` until `lastFailure + min(5 s * 2^(n-4), 900 s)`, with `retryAfterSeconds` rounded up; failures older than one hour since the last one are forgotten; `succeeded` clears the email. `formPosted(address)` counts posts in a sliding 10-minute window and returns false from the 31st. Both maps prune expired entries when touched and hold at most 10,000 keys, dropping the oldest.
  - `setup.ts`: `setupCodeFile(folder)` is `<folder>/.openstudio/setup-code`, written with mode 0600; `read` returns the trimmed text or null when the file is missing; `remove` ignores a missing file. `needsSetup` is true while no `user` row has role `admin`. `ensureSetupCode` returns the file's code when setup is needed and the file exists, else writes and returns `newCode()`; when set up, it removes any leftover file and returns null. `completeSetup` serializes concurrent calls (one in-process queue), then in this order: `SetupDoneError` if an admin exists; `SetupCodeError` unless the code matches (compare SHA-256 digests of both normalized values with `timingSafeEqual`; normalize by removing spaces and dashes and lowercasing; a missing file never matches); `AccountInputError` for name, email, password, and for the workspace (trimmed, 1 to 60 characters, `AccountInputError('workspace', 'Name the workspace, such as "Metro Desk".')`); creates the admin through `createMember`; writes the `setting` row `workspace.name`; removes the file. `workspaceName` reads that row.
  - `users.ts`: `listMembers` returns every member as `MemberSummary`, admins first then by name case-insensitively; `lastActiveAt` is the latest of the member's session `updatedAt` and agent-token `lastUsedAt`, as epoch milliseconds (convert whatever Better Auth stores), or null. `createMember` validates with `input.ts`, then `auth.api.createUser({ body: { email, password, name, role } })`; Better Auth's duplicate-user refusal becomes `EmailTakenError` (keep the original as `cause`); other failures propagate. `changeRole` and `removeMember` run inside `inTransaction`, refuse to demote or remove the last admin with `LastAdminError`, and call `accessChanged(id)` after the commit; `removeMember` calls `revokeAccess`, deletes the member's links, and deletes the `user` row (sessions and accounts cascade). `renameMember` validates and updates `name` and `updatedAt`. `setPassword` validates, hashes through the auth instance's configured hasher (`(await auth.$context).password.hash`), updates the member's `credential` account row, deletes all their sessions, and calls `accessChanged`. Unknown ids give `MemberNotFoundError`.
  - `sessions.ts`: `signIn` lowercases the email, asks `backoff.check` first (a `wait` returns `{ kind: 'wait', retryAfterSeconds }` without checking the password), then calls `signInEmail` with `returnHeaders`; a wrong email or password records `backoff.failed` and returns `{ kind: 'mismatch' }` (the same result for an unknown email and a wrong password); success records `backoff.succeeded` and returns the member and the Set-Cookie headers. `resolve` calls `getSession` with `returnHeaders`; when the session's user is in the access-changed set (entries live `SESSION_CACHE_SECONDS`), it calls again with `disableCookieCache: true` so a removed member, a reset member or a changed role is seen at once; the member's role comes from that result. It returns null for no cookie, an unknown, expired or revoked session. `csrf` is base64url HMAC-SHA256 of `csrf:<session id>` under `secret`; `csrfMatches` compares in constant time and is false for undefined or a different length. `responseHeaders` carries any Set-Cookie `getSession` returned. `signOut` calls `auth.api.signOut` and returns its Set-Cookie headers (cookies cleared).
- Test cases (in `apps/api/tests/accounts/identity/`, one file per module):
  1. Each `checkName`, `checkEmail`, `checkPassword` refusal above, with its exact field and message, and one accepted value each (trimmed/lowercased result asserted).
  2. Backoff: three failures then `ok`; the fourth gives `wait` 5 s, the fifth 10 s, capped at 900 s; time past the wait gives `ok`; an hour after the last failure the count resets; `succeeded` resets; two emails are independent; an address-only budget: 30 posts true, the 31st false, true again 10 minutes after the first.
  3. Setup: `ensureSetupCode` writes a 0600 file once and returns the same code on the next call; after setup it removes the file and returns null; `completeSetup` with a wrong code (`SetupCodeError`), with a code differing only in case, spaces and dashes (accepted), twice (`SetupDoneError`), two concurrent calls with the right code (exactly one admin, the other `SetupDoneError`), with each invalid field (its `AccountInputError`); success creates exactly one admin member, the workspace setting, and no file.
  4. Members: create, list (whole list asserted, admins first), rename, change role, `EmailTakenError` on a duplicate email (case differs), `LastAdminError` on demoting or removing the only admin, `MemberNotFoundError` on an unknown id; removing a member deletes their sessions, agent tokens, links and accounts and calls `accessChanged` once; `setPassword` stores an `$argon2id$` hash, the new password signs in and the old one is a mismatch.
  5. Sessions: sign in sets a cookie named `sessionCookieName(true)` with `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` and 30-day max age (whole attribute set asserted) for a secure auth instance, and `openstudio_session` without `Secure` for an insecure one; `resolve` with that cookie returns the member and a csrf value; two sessions of one member get different csrf values; `csrfMatches` true for its own value, false for the other session's, undefined and a truncated value; a wrong password returns `mismatch` and records a failure, an unknown email returns the same `mismatch`; after three failures a correct password still signs in, after the fourth it waits; `signOut` clears the cookie and `resolve` then returns null; after `removeMember` (which calls `accessChanged`), `resolve` with the removed member's still-signed cookie returns null even inside the cache window; after `changeRole` to admin, `resolve` returns the new role at once.
  6. A cached check reads no SQL: wrap `prepare` on the handle (as the spike's `trace` did) and resolve the same cookie 20 times; zero statements run.
- Entry points: every function the five stubs declare; the `user`, `account`, `session`, `setting` and `link` rows they write. `auth.ts`, `revoke.ts` and the migrations are read-only.
- Invalid inputs: empty, whitespace-only, overlong and wrongly shaped name, email, password and workspace; a setup code with extra spaces, dashes or different case (accepted when otherwise equal) and of a different length (refused, no throw from `timingSafeEqual`); a session cookie that is garbage, expired, or for a deleted session; an unknown member id; `undefined` csrf.
- Mutations: trust the cookie cache for a member whose access changed (removed member still resolves); count backoff failures per address instead of per email; let `completeSetup` run twice under concurrency (two admins); derive csrf per user instead of per session.
- Decisions already made: Better Auth 1.7.30 without its HTTP handler; Argon2id through the injected hasher; no hard account lock; the minimum password is 12 characters (board `ServerSignIn`); `accessChanged` is in-memory (one server process).
- Out of scope: HTTP routes, pages, cookies on responses, the guard, `main.ts`, invite and reset links (lane b), agent tokens (lane b), OIDC.
- Done when: `bun test apps/api/tests/accounts/identity apps/api/tests/db` passes, plus `bun run typecheck` and `bun run lint`.
- Review: `lane`, because it is authentication.

#### Lane b brief

- Goal: implement invite and reset links and agent tokens over our `link` and `agent_token` tables. Every signature is fixed by the scaffold stubs `apps/api/src/accounts/links.ts` and `apps/api/src/accounts/agent-tokens.ts`; implement them without changing a signature, error class or message.
- Interface: those stubs; `revokeAccess` in `accounts/revoke.ts`; `inTransaction`, `SqlDatabase` in `db/sqlite.ts`; `MIGRATIONS` in `db/migrations.ts` (read the `link` and `agent_token` DDL there; times are epoch milliseconds); `Member`, `Role` in `accounts/types.ts`. SHA-256 comes from `node:crypto` (`createHash`), which `accounts/` may import. Randomness and time come only from the `LinkClock` passed in. Tests use a real `bun:sqlite` `Database(':memory:', { strict: true })` with `PRAGMA foreign_keys = ON`, migrated with `MIGRATIONS`, and insert `user` rows with plain SQL (see `apps/api/tests/db/better-auth-schema.test.ts` for the columns).
- Behavior:
  - Codes are base64url (no padding) of 16 bytes from `clock.randomBytes(16)`, so 22 characters; stored only as the lowercase hex SHA-256 of the code text. Ids are hex of 16 more random bytes. A code that is not exactly 22 base64url characters is unknown without a query.
  - `createInvite` stores `kind 'invite'`, the email trimmed and lowercased, the role, `createdBy`, `createdAt = now`, `expiresAt = now + INVITE_MS`; returns the code and the `Link`.
  - `createReset` runs in one `inTransaction`: `revokeAccess(db, userId)`, deletes the member's unused reset links, inserts the new one with `expiresAt = now + RESET_MS`.
  - `readLink` returns the link when the code's hash, the kind, `usedAt IS NULL` and `expiresAt > now` all hold, else null. It never writes.
  - `consumeLink` marks the link used with one conditional `UPDATE ... WHERE "codeHash" = ? AND "kind" = ? AND "usedAt" IS NULL AND "expiresAt" > ?` and returns the updated link; zero rows changed throws `LinkUnusableError(kind)`. `releaseLink` sets `usedAt` back to null.
  - `listOpenInvites` returns unused, unexpired invites, newest first. `revokeInvite` deletes an invite by id (only `kind 'invite'`) and returns whether one was deleted.
  - Agent tokens: `createAgentToken` trims the name and refuses empty or over 60 characters with `AgentTokenNameError`; the token is `os_` plus base64url of 32 random bytes (43 characters); only its SHA-256 is stored. `listAgentTokens` returns the member's tokens newest first, without hashes. `revokeAgentToken` deletes one of the member's tokens and returns false for another member's id. `resolveAgentToken` returns null for a malformed token without a query, for an unknown or expired one (`expiresAt <= now`) and for a removed member; otherwise the `Member` (id, name, email, role from the `user` row), and it sets `lastUsedAt = now` when it was null or at least 60,000 ms old.
- Test cases (in `apps/api/tests/accounts/links/`, one file per module):
  1. An invite's code works with `readLink` before and after a read (reading doesn't consume), `consumeLink` once, and then `readLink` is null and a second `consumeLink` throws `LinkUnusableError` with the invite sentence.
  2. Two `consumeLink` calls on one code: exactly one succeeds.
  3. An invite read or consumed one millisecond after `expiresAt` is unusable; at `expiresAt - 1` it works.
  4. A reset code used as an invite (and the reverse) is unusable; a malformed code (21 characters, a `/`) is null and throws on consume.
  5. The database holds no code text: after creating each kind, no column of `link` equals the code (assert the whole stored row).
  6. `createReset` deletes the member's sessions and agent tokens and voids their earlier unused reset link, and leaves another member's untouched (whole tables asserted).
  7. `releaseLink` makes a consumed link usable again.
  8. `listOpenInvites` (whole list, newest first, used and expired ones absent) and `revokeInvite` (true, then false; a reset id gives false).
  9. Agent tokens: the returned token resolves to the member; an expired token resolves to null; another member cannot revoke it; `lastUsedAt` updates on first use, not again within 60 s, again after; the stored row holds no token text; names `''`, `'   '` and 61 characters throw `AgentTokenNameError` with its message; a 60-character name is kept trimmed.
  10. Removing the `user` row (plain SQL delete) removes their tokens and links by cascade, and `resolveAgentToken` returns null.
- Entry points: every function the two stubs declare. Nothing else reads these tables yet.
- Invalid inputs: empty, short, long, non-base64url and other-kind codes; an expired or used link; an empty, blank or overlong token name; a malformed bearer (`os_` with the wrong length, no prefix, empty string); an unknown member id for `createReset` (foreign key failure surfaces as a thrown error; assert it throws and writes nothing).
- Mutations: consume with a read-then-update (the double-consume test catches it); let `readLink` mark the link used; skip `revokeAccess` in `createReset`; resolve an expired agent token.
- Decisions already made: invite codes 128 bits, single use, 7 days; reset 1 hour; tokens shown once; no email sending.
- Out of scope: pages, routes, creating the member from an invite, setting the password after a reset (phase 2 combines these with lane a's `createMember` and `setPassword`), the guard.
- Done when: `bun test apps/api/tests/accounts/links` passes, plus `bun run typecheck` and `bun run lint`.
- Review: `lane`, because it is authentication.

#### Lane c brief

- Goal: the browser and the library treat an accounts-mode server as a served store: the page's tag carries `mode: 'accounts'`, `openStore` returns location `{ kind: 'server', host }`, every behavior branch that tests `kind === 'folder'` today uses `served(location)`, copy branches gain server wording, and the HTTP store tells signed out, stale CSRF and forbidden apart.
- Interface: `ServerTag` in `packages/library/src/location.ts` gains `mode?: 'accounts'` (scaffold); `readServerTag` accepts an absent `mode` or exactly `'accounts'` and returns null for any other value. `served(location: StoreLocation): boolean` (scaffold, true for `folder` and `server`). `SignedOutError` and `ForbiddenError` (scaffold, `packages/library/src/errors.ts`). `StoreLocation`'s `server` variant is `{ kind: 'server'; host: string }`, where `host` is the tag's `folder` field (the server puts its public host there).
- Behavior:
  - `openStore` (`apps/web/src/store/open-store.ts:61-108`): a tag with `mode: 'accounts'` returns the HTTP store with `location: { kind: 'server', host: tag.folder }`; without `mode` it returns `folder` as today. Token refresh is unchanged (`refreshServerTag` compares `tag.folder`, which is the host in accounts mode).
  - `createHttpStore.request` (`packages/library/src/http-store.ts:36-79`): a 401 throws `SignedOutError('Signed out. Sign in again to save.')` without refreshing the tag. A 403 whose JSON body is `{ error: { code: 'forbidden' } }` throws `ForbiddenError` with the body's message, without refreshing. A 403 with an empty body or `{ error: { code: 'csrf' } }` refreshes the tag and retries once, as today; a second 403 of that kind throws `StoreStoppedError` as today. The body of a 403 is read once.
  - `wire.ts` (done in the scaffold, read-only here): `statusFor` maps `ForbiddenError` to `{ status: 403, code: 'forbidden', message }` and `errorFor(403, { error: { code: 'forbidden', message } })` returns `ForbiddenError`. `SignedOutError` has no `statusFor` entry (the guard answers 401 itself). The HTTP store should build `ForbiddenError` through `errorFor`.
  - Behavior branches switch to `served(location)`: `charts/events-stream.ts:21`, `charts/chart-session.ts:83`, `:118` and `:314`, `charts/bootstrap.ts:104` (a served store skips legacy migration, sample seeding and the client purge), `charts/library-failure.ts:30`, `charts/library-events.ts:87`, `app/App.tsx:76`, `app/StoreProvider.tsx:58`.
  - Copy branches: `charts/store-words.ts` gains `server` wording for every key, naming the host where the folder wording names the folder: `stored: 'Stored on <host>.'`, `notSaved: 'Your changes are not saved to <host>'`, `full: '<host> is out of disk space'`, `conflict: 'This chart was changed by someone else.'`, `deleted: 'This chart was deleted or moved on <host>.'`, `saveFailed: 'OpenStudio could not save the chart to <host>. Try again, or download the project.'`, `libraryFailed` as the folder wording, `libraryStopped: '<host> is not answering. Try again in a moment.'`, `libraryFull: '<host> is out of disk space; download a project or delete charts.'`, `libraryConflict: 'This chart changed on the server. Refresh the list and try again.'`, `libraryMissing: 'This chart is no longer on the server. Refresh the list.'`, `missing: 'That chart is not on the server.'`, `recovery: 'Download the saved chart from the server, or start a separate chart from an example.'`, `recoveryMissing: 'No saved chart is available on the server.'`, `dataPrivacy: 'Your data stays on <host>.'`, `stopped: { title: '<host> is not answering', body: 'Your edits are kept in this tab and save when it answers.' }`. `theme-editor/ImportThemeDialog.tsx:97` uses the served branch's message for `server` too.
  - The events stream (`charts/events-stream.ts`): a 401 response cancels the body and goes to the retry wait without refreshing the tag; its later successful connect calls `announceStoreReconnect()` as today, which is what saves a kept edit after sign-in.
  - `library-failure.ts`: `SignedOutError` returns its own message (`'Signed out. Sign in again to save.'`) for a served location; `ForbiddenError` returns its message.
- Test cases (one test each; library cases in the owned `*.test.ts` next to the code, web cases in the owned web-node tests):
  1. `readServerTag` reads `mode: 'accounts'`, reads a tag without `mode` as before, and returns null for `mode: 'other'` and `mode: 1`.
  2. `served` is true for `folder` and `server`, false for `browser`.
  3. A 401 from any store call throws `SignedOutError` and makes no tag refresh (assert the refresh function was not called by checking the requests the fake fetch received, in order).
  4. A 403 `{ error: { code: 'forbidden', message: 'Only admins can do this.' } }` throws `ForbiddenError` with that message and makes no second request.
  5. A 403 `{ error: { code: 'csrf' } }` refreshes and retries once, and the retry's success returns the data; an empty-body 403 does the same.
  6. A 403 csrf answered again by 403 csrf throws `StoreStoppedError` with today's message.
  8. `openStore` with an accounts tag returns location `{ kind: 'server', host }` and an HTTP store; without `mode`, `folder` (existing test keeps passing).
  9. `bootstrapLibrary` with a `server` location returns without calling migration, seeding or purge (use its injected deps; assert the whole returned object).
  10. `storeWords` for `server` returns every key's server sentence (assert the whole object for host `studio.example.org`).
  11. `libraryFailureDetail` with `SignedOutError` and `server` returns the signed-out sentence; with `StoreStoppedError` and `server` returns the `libraryStopped` server sentence.
  12. `announceChartWrite` with a `server` location does not broadcast to other tabs (same as `folder`).
  13. The events stream on a 401 does not refresh the tag and reconnects after the wait; a successful reconnect announces `reconnected`.
  14. `saveFailure` maps `SignedOutError` on a `server` location to `{ status: 'stopped', message: 'Signed out. Sign in again to save.' }`.
- Entry points: every `kind === 'folder'` / `kind !== 'folder'` test in `apps/web/src` and `packages/library/src` outside tests (the eleven above; `grep -rn "'folder'"` to confirm none is missed), `openStore`, `createHttpStore.request`, `startEventsStream.connect`. `apps/web/src/store/open-theme-store.ts` is out of scope (phase 6 gives the server a theme store); report whether it tests the tag.
- Invalid inputs: a tag with an unknown `mode` (unreadable page, as today's null tag); a 403 whose body is not JSON (treated as empty, csrf meaning); a 403 JSON with an unknown code (csrf meaning); a 401 with any body.
- Mutations: switch `bootstrap.ts` to `served` but leave `events-stream.ts` on `kind === 'folder'`; treat a forbidden 403 as csrf (refresh and retry); refresh the tag on 401; give `stored` the folder sentence for `server`.
- Decisions already made: no editor UI changes in this lane; the signed-out notice and state come in phase 3. `SignedOutError` extends `StoreStoppedError` so autosave's stopped path (`editor/autosave.ts:216-227`) keeps the edit.
- Out of scope: the server side of any of this, the theme store, the account menu, the signed-out notice component, `mcp/results.ts` (no new server-thrown error reaches MCP in this phase).
- Done when: `bun run test -- --project library packages/library/src` and `bun run test -- --project web-node <owned web test files> --maxWorkers=4` pass, `bun run typecheck` and `bun run lint` pass.

#### Lane d brief

- Goal: one member's agent never reaches another member's tab, accounts mode refuses unconditional chart writes, and only admins purge. The request's member comes from `c.get('member')` (scaffold: `AppEnv` Variables `member: Member | null`, null outside accounts mode); the session guard that sets it arrives in phase 2, so tests set it with a middleware.
- Interface:
  - `Presence` (`apps/api/src/presence.ts`): `report(member: string | null, tab: string, chart: string | null, visible: boolean)`, `openChart(member: string | null)`, `requestOpen(member: string | null, id: string)`, `events(listener)` unchanged. A `null` member means local or shared-token mode and keeps today's global behavior. With a member id, `openChart` and `requestOpen` consider only that member's tabs, and the `open` event carries only a tab of that member.
  - `ToolContext` (`apps/api/src/mcp/run.ts`) gains `member: string | null`; `openChart()` and `requestOpen(id)` on the context are bound to it by `mcpRoutes` (`apps/api/src/mcp/server.ts`). `McpDeps.openChart`/`requestOpen` take the member first. The member for an MCP request is `c.get('member')?.id ?? null`.
  - `chartRoutes(store, options)` gains `options.requireRevision: boolean` (default false). When true, a `PUT /charts/{id}` with `If-Match: *` on an existing chart throws `StaleWriteError('Read the chart revision before saving it.', previous)` (the same refusal a missing header gets today, `routes/charts.ts:258-259`); `If-Match: *` on a missing chart still creates it. `POST /purge` throws `ForbiddenError('Only admins can purge deleted charts.')` when `c.get('member')` is a non-admin member; null member or admin purge as today.
  - `presenceRoutes` reads `c.get('member')?.id ?? null` and passes it to `report`.
  - `createApp` (`apps/api/src/app.ts`) passes the new signatures through and sets `requireRevision: false` (phase 2 sets it in accounts mode). Add one middleware at the top that sets `member` to null so every route can read it.
- Test cases (in `apps/api/tests/member-scope/`, over `createApp` or the route factories with a middleware that sets `member`):
  1. Two members each report a visible tab on different charts; `openChart('m1')` returns m1's chart even when m2 reported later.
  2. `requestOpen('m1', id)` emits an `open` event naming m1's tab, never m2's, even when m2's tab is the most recent visible one; returns false when m1 has no visible tab even though m2 has one.
  3. With a null member, `openChart` and `requestOpen` behave as today (latest visible tab of anyone): the existing `tests/presence*.test.ts` pass unchanged except for the new parameter.
  4. An MCP tool call with no chart id, made with member m1, edits m1's open chart and not m2's (through `mcpRoutes` with a member-setting middleware; follow `tests/mcp/open-chart.test.ts`).
  5. `requireRevision: true`: `If-Match: *` on an existing chart answers 409 with the current meta; on a missing chart, 200 and created; `If-Match: "<rev>"` works as today.
  6. `requireRevision: false`: `If-Match: *` overwrites as today.
  7. `POST /purge` as a member answers 403 `{ error: { code: 'forbidden', ... } }` (through `statusFor`, mapped in the scaffold); as an admin and as null it purges.
  8. `PUT /presence` with a member set records that member's tab (then `openChart(member)` sees it).
- Entry points: `createPresence` and every caller of `report`, `openChart`, `requestOpen` (`routes/presence.ts`, `mcp/server.ts`, `mcp/chart-target.ts` `resolveChartId`, `mcp/chart-tools.ts` for `open_chart`, `app.ts`); `chartRoutes` put and purge; `saveChart` in `mcp/chart-target.ts` (MCP writes pass `expectedRevision` explicitly today; confirm they never send a wildcard and report).
- Invalid inputs: a member id with no reports (null / false); a report from a member for a tab id another member used (keyed by member and tab, so they stay separate).
- Mutations: filter by member in `openChart` but not `requestOpen`; key tabs by tab id only, so a second member's report with the same tab id overwrites the first; refuse `If-Match: *` on a missing chart too; let a member purge.
- Decisions already made: the session guard and accounts-mode wiring are phase 2; this lane only reads `member`. `ForbiddenError` comes from the scaffold.
- Out of scope: agent-token authentication, the session guard, `/me`, attribution.
- Done when: `bun test apps/api/tests/member-scope apps/api/tests/presence.test.ts apps/api/tests/presence-route.test.ts apps/api/tests/presence-regressions.test.ts apps/api/tests/routes apps/api/tests/mcp/open-chart.test.ts apps/api/tests/mcp/open-chart-regressions.test.ts apps/api/tests/mcp/chart-target.test.ts` passes, plus `bun run typecheck` and `bun run lint`.

### Phase 2: sign in to a server

Demo: `OPENSTUDIO_ACCOUNTS=1 OPENSTUDIO_SECRET=$(openssl rand -hex 32) bun run --cwd apps/api start /tmp/os --public-url http://127.0.0.1:6170 --no-open`; open the printed URL, set up with the printed code, sign in, the library reads "Stored on 127.0.0.1:6170."; create an invite with `curl` (the session cookie and CSRF value), accept it in a private window; both members see one library; each creates an agent token and `claude mcp add` connects with it.
Depends on: phase 1

Scaffold: 101042cc
Tag: self-hosted-phase-2

Phase 2 scaffold (lanes start from it):

    apps/api/src/app.ts             AppOptions.mode gains 'accounts' and an `accounts?: AccountsDeps` field; createApp's accounts branch is wired by lane a
    apps/api/src/accounts/deps.ts   AccountsDeps: { db, auth, sessions, backoff, setupFile, clock: LinkClock, site: Site }; the workspace name is `workspaceName(db)`; implemented
    apps/api/src/accounts/http-errors.ts  accountFailure(error): maps AccountInputError (400 invalid_input, with field), MemberNotFoundError (404 not_found), LastAdminError (409 last_admin), EmailTakenError (409 email_taken), AgentTokenNameError (400 invalid_input, field name), SetupCodeError (400 invalid_input, field code), SetupDoneError (409 setup_done), LinkUnusableError (410 link_unusable) to the error envelope with the error's own message; implemented and called by installErrorHandlers after statusFor
    apps/api/src/errors.ts          rows: signed_out 401, csrf 403, setup_required 503, too_many_requests 429, invalid_input 400, last_admin 409, email_taken 409, setup_done 409, link_unusable 410; `codeForStatus` maps only the statuses Hono itself raises, by an explicit list, so a new row with a shared status can't change what an `HTTPException` answers (pinned by an `errors.test.ts` row for 403 and 409)
    apps/api/src/accounts/guard.ts  stub: accountsGuard(deps) middleware; lane a may add parameters (it owns the file and its one caller)
    apps/api/src/accounts/streams.ts  stub: createStreamRegistry(): register(userId, sessionId, abort) returning an unregister function, closeMember(userId)
    apps/api/src/pages/index.ts     stub: accountPages(deps): Hono router for /setup, /sign-in, /sign-out, /invite/:code, /reset/:code
    apps/api/src/routes/accounts.ts stub: accountRoutes(deps): OpenAPIHono for /me, /me/password, /me/tokens
    apps/api/src/routes/admin.ts    stub: adminRoutes(deps): OpenAPIHono for /admin/members, /admin/invites
    apps/api/tests/helpers/accounts.ts  implemented: accountsDeps({ secure, now }) builds a migrated in-memory database, a real auth instance with Bun.password Argon2id, sessions, backoff and an in-memory setup file (`memorySetupFile`) holding SETUP_CODE; `setUp(deps)` makes Ada (ada@example.org) the admin of "Metro Desk"; `addMember`; `signIn(deps, email)` returns `{ member, cookie, csrf, sessionId }`; every member's password is `PASSWORD`. Also `apps/api/src/errors.ts` gains `AppError(code, issues?, message?)` and `codeForStatus` maps Hono's own statuses by an explicit list

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/guard.ts, apps/api/src/accounts/streams.ts, apps/api/src/app.ts, apps/api/src/assets.ts, apps/api/src/routes/events.ts, apps/api/tests/accounts-mode/, apps/api/src/logging.ts, apps/api/src/router.ts | contracts, apps/api/src/guards.ts | | gpt-6.1-sol | merged | foreman/self-hosted-2a | the accounts-mode guard matrix passes |
| b | M | apps/api/src/pages/, apps/api/tests/pages/ | contracts, apps/api/src/sign-in.ts | | gpt-6.1-sol | merged | foreman/self-hosted-2b | page tests pass |
| c | M | apps/api/src/routes/accounts.ts, apps/api/src/routes/admin.ts, apps/api/tests/routes/accounts/ | contracts, apps/api/src/routes/charts.ts | | gpt-6.1-sol | merged | foreman/self-hosted-2c | route tests pass |
| d | M | apps/api/src/main.ts, apps/api/tests/accounts-config/, deploy/compose.yaml, apps/api/tests/docs-flags.test.ts, docs/local-mode.md | contracts | | gpt-6.1-sol | merged | foreman/self-hosted-2d | config and start-up tests pass |

#### Lane a brief

- Goal: `createApp({ mode: 'accounts', accounts, site, ... })` serves accounts mode: the session guard replaces the token and sign-in guards, the page tag is built per request from the session, `/mcp` accepts agent tokens, revoked members' events streams close, and chart writes require a revision.
- Interface: `AccountsDeps` (scaffold); `Sessions.resolve`, `Sessions.csrfMatches`, `Sessions.accessChanged` (phase 1); `resolveAgentToken`; `needsSetup`; `accountPages`, `accountRoutes`, `adminRoutes` (scaffold stubs; this lane mounts them, lanes b and c implement them); `assetRoutes(options, tag)` in `assets.ts` changes to accept `tag: ServerTag | ((c: Context) => ServerTag)`; `chartRoutes(..., { requireRevision: true })` in accounts mode.
- Behavior:
  - Middleware order in accounts mode: request id, logger, security headers, refusal logger, `hostGuard(site)`, `originGuard(site)`, `accountsGuard`, body limit. No `limitGuard`, `tokenGuard` or `signInGuard`; `options.token` is unused.
  - `accountsGuard`: `/_studio/v1/health` passes. Before setup (`needsSetup`), every `/_studio` and `/mcp` request answers 503 `setup_required` and every page except `/setup` redirects (303) to `/setup`. After setup, `/setup` redirects to `/sign-in`. `/sign-in`, `/invite/*`, `/reset/*` pass without a session. `/mcp` needs `Authorization: Bearer <agent token>` resolved by `resolveAgentToken`, else 401 `signed_out` (JSON envelope); it sets `member`. Every other request resolves the session cookie: none for `/_studio` is 401 `signed_out`; none for a page is a 303 to `/sign-in` (the sign-in page restores the hash itself). A `/_studio` request other than GET and HEAD whose `X-OpenStudio-Token` fails `csrfMatches` is 403 `csrf`. A signed-in request sets `member` and appends `responseHeaders` to the response.
  - The page tag in accounts mode is `{ token: csrf, folder: site.host, version, mode: 'accounts' }`, built per request from the resolved session; `/sign-in` and the other pages are not the editor and get no tag.
  - `accessChanged` composition: `createApp` wraps `deps.sessions.accessChanged` so it also calls `streams.closeMember(userId)`; the events route registers each stream with the session's user and closes it on that call.
  - Accounts mode mounts `chartRoutes` with `requireRevision: true`; purge already refuses members (phase 1).
  - Presence `open` events reach only the streams of the member whose tab was chosen: the events route already passes `c.get('member')?.id ?? null` to `subscribe` and `presence.events(member, listener)` filters by owner (phase 1 review fix); accounts mode must keep that wiring.
  - Enveloped 403s (`forbidden`, `csrf`) are logged by the request logger with their code and request id; only the empty-body Host, Origin and token refusals stay out of it, as today.
  - Local and shared-token modes are unchanged: every existing `apps/api/tests` file passes as is.
- Test cases (in `apps/api/tests/accounts-mode/`, over `createApp` with `tests/helpers/accounts.ts`):
  1. The guard matrix, one row each with exact status and body: no cookie on `/_studio/v1/charts` (401 `signed_out`); expired session; removed member's still-signed cookie inside the cache window (401); stale CSRF on a PUT (403 `csrf`); missing CSRF on a PUT (403 `csrf`); GET without CSRF (200); wrong Origin on a PUT (403, empty, as today); a member on `/_studio/v1/admin/members` (403 `forbidden`, once lane c lands; until then assert the guard passes the request on); `X-OpenStudio-Token` holding the old shared token (401); `/mcp` with no bearer, a bad bearer, an expired agent token (401); `/mcp` with a valid agent token runs `tools/list`; setup required (503 on `/_studio` and `/mcp`, 303 to `/setup` on `/` and `/charts/x`); after setup `/setup` redirects to `/sign-in`; `If-Match: *` on an existing chart refused; purge as a member 403.
  2. The editor page for a signed-in member carries the tag `{ token: <that session's csrf>, folder: <host>, version, mode: 'accounts' }`; two members' pages carry different tokens; an unauthenticated `/` redirects to `/sign-in`.
  3. A session that slides returns the refreshed Set-Cookie on the response.
  4. An events stream opened by a member closes when that member is removed (the stream's body ends), and another member's stream stays open.
  5. A health probe answers without a session before and after setup.
  6. Two members each hold an events stream; one member's agent opens a chart (`/mcp` `open_chart`); only that member's stream carries the `open` frame, even when the other member reported the same tab id.
  7. The member-scope purge and `If-Match: *` cases from `tests/member-scope/charts.test.ts` run again here through `createApp`, asserting the real envelopes (`forbidden`, `precondition_failed`) with `ErrorEnvelope.parse`; a refused purge appears in the request log with its code.
- Entry points: `createApp` and every middleware it installs; `mountAssetRoutes`; `mountEventRoutes`; `mountResourceRoutes`; `assetRoutes` (dir, devProxy and embedded sources all inject the per-request tag).
- Invalid inputs: a cookie that is not a session, two session cookies, an `Authorization` header with another scheme, an `X-OpenStudio-Token` of a different length, a Host other than the site (421 as today).
- Mutations: skip the CSRF check on DELETE; build the tag once at start (every member gets one token); let `/mcp` accept a session cookie instead of a bearer; leave a removed member's events stream open.
- Decisions already made: 401 means signed out, 403 `csrf` means refresh the tag, 403 `forbidden` means no retry (phase 1 client). No address-wide lockout for API requests.
- Out of scope: the pages' content (lane b), the account and admin routes (lane c), `main.ts` (lane d).
- Done when: `bun test apps/api/tests/accounts-mode apps/api/tests/public-mode.test.ts apps/api/tests/public-mode-regressions.test.ts apps/api/tests/local.test.ts apps/api/tests/http-contract.test.ts apps/api/tests/events apps/api/tests/mcp/guards.test.ts` passes, plus `bun run typecheck` and `bun run lint`.
- Review: `lane`, because it is the authentication boundary.

#### Lane b brief

- Goal: the server-rendered accounts pages: setup, sign-in, sign-out, accept invite and reset password, as plain semantic HTML forms with the same markup conventions as today's `sign-in.ts` (phase 4 restyles them from the `ServerSetup` and `ServerSignIn` boards; their copy is the boards' copy, given below).
- Interface: `accountPages(deps: AccountsDeps)` returns a Hono router built with `createRouter()`; forms are read with `c.req.raw.formData()` as `sign-in.ts` does (the boundary plugin forbids `c.req.parseBody`). Calls `completeSetup`, `ensureSetupCode` is not called here, `Sessions.signIn`, `Sessions.signOut`, `readLink`, `consumeLink`, `releaseLink`, `createMember`, `setPassword`, `findMember`, `backoff.formPosted`, `workspaceName`.
- Behavior:
  - Every page: `Cache-Control: no-store`, `Referrer-Policy: same-origin`, the workspace name in the title and heading where the board has it ("Sign in to Metro Desk"), and the line "OpenStudio on <host>". Every POST must come from the site's origin (`Origin` equals `site.origin`, or a missing or `null` Origin with `Sec-Fetch-Site: same-origin`), else 403; every POST first calls `backoff.formPosted(address)` and answers 429 with the page and "Too many attempts from this network. Wait a few minutes and try again." when it is false. The address is `clientAddress(c, site)` from `token-limit.ts`.
  - `GET /setup`: fields setup code, your name, email, password, workspace name; "The setup code is in the server log and in .openstudio/setup-code." `POST /setup`: `completeSetup`; on success sign the new admin in (`Sessions.signIn` with the same email and password) and 303 to `/`; `SetupCodeError` and `AccountInputError` re-render with the message beside the field (`aria-describedby`), keeping typed values except passwords and the code; `SetupDoneError` 303 to `/sign-in`.
  - `GET /sign-in`: email, password, "Forgot your password? Ask an admin for a reset link." One inline script copies `location.hash` into a hidden `next` field. `POST /sign-in`: `signIn`; `signed-in` sets the cookies and 303 to `/` plus `next` when `next` starts with `#/` and has no other `#`, else `/`; `mismatch` re-renders 401 with "Wrong email or password. Check both and try again." keeping the email; `wait` re-renders 429 with "Too many attempts. Wait <n> seconds, then try again. Each wrong password for this email adds to the wait." and a `Retry-After` header.
  - `POST /sign-out`: `signOut`, its cookies, 303 to `/sign-in`. No GET sign-out.
  - `GET /invite/:code`: `readLink('invite')`; live shows "Join <workspace>", "<inviter name> invited <email> to OpenStudio on <host>, as a member|an admin.", fields your name and password, "At least 12 characters. You sign in with <email> and this password."; unusable shows 410 "This invite link can't be used", "It was already used, or it expired. Invite links work once, for 7 days.", "Ask an admin for a new link", and a link to sign in. GET never consumes. `POST /invite/:code`: validate name and password first (re-render with the message, nothing consumed), then `consumeLink`, then `createMember` with the link's email and role; if `createMember` throws, `releaseLink` and re-render with its message (`EmailTakenError` included); success signs in and 303 to `/`.
  - `GET /reset/:code`: `readLink('reset')`; live shows "Choose a new password", "For <email> on <workspace>. You were signed out everywhere when this link was made.", one field, "At least 12 characters."; unusable shows the reset version of the 410 page ("Reset links work once, for 1 hour."). `POST /reset/:code`: validate the password, `consumeLink`, `setPassword`, sign in, 303 to `/`; a failure after consuming releases the link.
  - All user text is HTML-escaped (names, emails, workspace).
- Test cases (in `apps/api/tests/pages/`, over the router with `tests/helpers/accounts.ts`; assert whole HTML for each distinct page state, as `tests/public-mode.test.ts` does):
  1. Setup: GET form; wrong code (400, message, typed name and email kept, password empty); success creates the admin, sets a session cookie and redirects; a second POST redirects to `/sign-in`.
  2. Sign-in: GET form; mismatch page and status; `wait` page with `Retry-After`; success Set-Cookie and redirect; `next=#/charts/abc` redirects there; `next=https://evil.example`, `next=#/a#b` and `next=/x` redirect to `/`.
  3. Invite: GET twice does not consume (the link still works); POST with a short password re-renders and does not consume; POST success creates the member with the invite's email and role and signs them in; reusing the code shows the 410 page; an expired code shows it; a duplicate email releases the link and shows "Someone on this server already uses that email."
  4. Reset: GET does not consume; POST sets the password (the old one is refused, the new one works) and signs in; reused code 410.
  5. Sign-out clears the cookie, and the old cookie no longer resolves.
  6. A POST from another origin is 403; the 31st form post from one address within 10 minutes is 429.
  7. A name containing `<script>` is escaped on the invite page.
- Entry points: every route above; `sign-in.ts` stays the shared-token page and is untouched.
- Invalid inputs: a missing field, a non-form body (415-free: treat as empty fields and re-render), an unknown code, a 22-character code that was never issued, a `next` value that is not a hash path.
- Mutations: consume the invite on GET; skip `releaseLink` when `createMember` throws; accept any `next` value as the redirect; skip the Origin check on `/reset/:code`.
- Decisions already made: pages have no editor chrome and load no editor assets; copy is from the boards; minimum password 12; no SMTP.
- Out of scope: styling beyond semantic markup (phase 4), the guard (lane a), the account menu.
- Done when: `bun test apps/api/tests/pages` passes, plus `bun run typecheck` and `bun run lint`.
- Review: `lane`, because it is authentication.

#### Lane c brief

- Goal: the account and admin APIs the editor's account menu and Members page call, each declared with `createRoute` on `createRouter()`.
- Interface: `accountRoutes(deps)` and `adminRoutes(deps)` (scaffold stubs) mounted under `/_studio/v1` by lane a; the request's member is `c.get('member')` (non-null behind the guard; tests set it with a middleware). Calls `findMember`, `listMembers`, `renameMember`, `changeRole`, `removeMember`, `setPassword`, `Sessions.signIn` (to check the current password), `createAgentToken`, `listAgentTokens`, `revokeAgentToken`, `createInvite`, `createReset`, `listOpenInvites`, `revokeInvite`, `checkEmail`. Errors go through `accountFailure` (scaffold) and `statusFor`.
- Behavior:
  - `GET /me`: `{ id, name, email, role, workspace }`. `PUT /me` `{ name }`: renames, returns the same shape.
  - `POST /me/password` `{ current, next }`: a wrong `current` is 400 `invalid_input` field `current` "That isn't your current password."; success sets the password, keeps this session (sign in again and return its Set-Cookie), ends others, 204.
  - `GET /me/tokens`, `POST /me/tokens` `{ name, expiresAt: number | null }` (201 with `{ token, info }`, the only time the token appears), `DELETE /me/tokens/{id}` (204, 404 when not the member's).
  - Admin routes refuse a non-admin with `ForbiddenError` (403 `forbidden`). `GET /admin/members` (`listMembers`), `PUT /admin/members/{id}/role` `{ role }`, `DELETE /admin/members/{id}` (an admin may not remove themself: 409 `last_admin` only when last; otherwise allowed), `POST /admin/members/{id}/reset` (201 `{ url, expiresAt }`, url is `<site.origin>/reset/<code>`), `GET /admin/invites`, `POST /admin/invites` `{ email, role }` (201 `{ url, expiresAt, invite }`; an email already a member is 409 `email_taken`), `DELETE /admin/invites/{id}` (204 or 404). Role changes, removals and resets call `sessions.accessChanged` through the deps.
  - Strict schemas: unknown keys 400 as every route does.
- Test cases (in `apps/api/tests/routes/accounts/`): for each route, success with its exact status and whole body, each declared error status, an unknown body key, and a malformed path parameter (the `apps/api/docs/testing.md` rule); plus: a member on every admin route is 403 `forbidden`; demoting or removing the last admin is 409 `last_admin`; a created invite's URL works with `readLink`; a reset ends the member's sessions (their cookie no longer resolves) and agent tokens; a token created by one member can't be deleted by another (404).
- Entry points: every route above; `/openapi.json` lists them all (assert the operation ids).
- Invalid inputs: bad email, empty name, unknown role value, `expiresAt` in the past (400 `invalid_input` field `expiresAt`, "Choose a time in the future."), non-JSON body (415), oversized name.
- Mutations: let a member call an admin route; return the token on `GET /me/tokens`; skip `accessChanged` on role change; allow deleting another member's token.
- Decisions already made: invites carry email and role (board `AdminMembers`); no email is sent; reset links expire in 1 hour and end sessions at creation.
- Out of scope: the Members page UI (phase 4), workspace settings beyond reading the name (phase 6).
- Done when: `bun test apps/api/tests/routes/accounts apps/api/tests/http-contract.test.ts` passes, plus `bun run typecheck` and `bun run lint`.

#### Lane d brief

- Goal: `openstudio local` starts in accounts mode when `OPENSTUDIO_ACCOUNTS=1`, opens and migrates `.openstudio/server.db`, prints the setup code until setup is done, and refuses bad configurations at start.
- Interface: `parseLocalArgs` gains `accounts?: { secret: string }` in `LocalArgs`; `main()` builds `AccountsDeps` and calls `createApp({ mode: 'accounts', accounts, site, ... })`; `startLines` gains the accounts variant. `bun:sqlite` and `Bun.password` are used only in `main.ts`.
- Behavior:
  - Start-up refusals (`UsageError`, one line on stderr, exit 1): `OPENSTUDIO_ACCOUNTS=1` without a public URL ("Accounts mode needs --public-url (OPENSTUDIO_PUBLIC_URL)."); without `OPENSTUDIO_SECRET` or with one shorter than 32 characters ("Accounts mode needs OPENSTUDIO_SECRET with at least 32 characters."); with `OPENSTUDIO_TOKEN` ("Accounts mode doesn't use OPENSTUDIO_TOKEN. Unset it."); with an `http://` public URL that is not loopback ("Accounts mode needs an https:// public URL, or http://127.0.0.1 or http://localhost to try it on one machine."); `OPENSTUDIO_ACCOUNTS` other than 1 or 0 ("Set OPENSTUDIO_ACCOUNTS to 1 or 0."). `--token` with accounts is refused the same way as `OPENSTUDIO_TOKEN`.
  - Opening: `new Database(<folder>/.openstudio/server.db, { create: true, strict: true })`, `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, then `migrate(db, MIGRATIONS)`; `NewerDatabaseError` exits 1 with its message; the database closes on shutdown after the server closes. `delete process.env.BETTER_AUTH_TELEMETRY` and `BETTER_AUTH_TELEMETRY_ENDPOINT` before `createAuth`. Passwords: `Bun.password.hash(p, { algorithm: 'argon2id' })` and `Bun.password.verify`. `ensureSetupCode` with 16 random bytes as 32 lowercase hex characters.
  - The folder's token file is neither read nor created in accounts mode, and MCP is mounted (agent tokens authenticate it), including in Docker.
  - The secret is redacted from logs like the token is today; so is the setup code.
  - Start lines in accounts mode: `OpenStudio <version>, accounts mode`, the charts line, `Editor   <origin>/`, then either `Set up   <origin>/setup with code <code in four groups of 8, dash-separated>` (and "The code is also in .openstudio/setup-code.") or `Members  <n> (<m> admins)`, then `MCP      <origin>/mcp` with "Each member creates an agent token from the account menu.", the logs line, the HTTPS note when it applies, and "Press Ctrl+C to stop."
  - `deploy/compose.yaml` passes `OPENSTUDIO_ACCOUNTS: ${OPENSTUDIO_ACCOUNTS:-0}` and `OPENSTUDIO_SECRET: ${OPENSTUDIO_SECRET:-}`; `docs/local-mode.md`'s configuration list gains both, and `tests/docs-flags.test.ts` keeps passing (extend its list if it enumerates variables).
- Test cases (in `apps/api/tests/accounts-config/`): every refusal above with its exact sentence (through `parseLocalArgs`); accepted accounts settings for https and loopback http; `startLines` for setup-needed and set-up states (whole output); a process test that starts `bun src/main.ts local <tmp> --public-url http://127.0.0.1:<port> --no-open` with `OPENSTUDIO_ACCOUNTS=1` and a secret, reads the setup code from stdout, finds the same code in `.openstudio/setup-code` with mode 0600 and `server.db` present, gets 503 `setup_required` from `/_studio/v1/charts`, and stops cleanly on SIGTERM (follow `tests/cli.test.ts` and `tests/helpers/process.ts`; kill the child in a finalizer); a second start against a database whose `user_version` is set past the migrations exits 1 with the newer-database sentence; `BETTER_AUTH_TELEMETRY=1` in the environment makes no outbound request (start with a fetch-recording preload is not possible in a child; assert instead that `main.ts` removes the variable by checking `parseLocalArgs`' returned environment cleanup list or an exported helper; pick the simplest observable check and report it).
- Entry points: `parseLocalArgs`, `publicOptions`, `main`, `startLines`, `announceStart`, the shutdown path.
- Invalid inputs: the refusals above, a secret of 31 characters, whitespace in the secret, `OPENSTUDIO_ACCOUNTS=true`.
- Mutations: accept accounts mode without a secret; create the token file in accounts mode; print the secret in the start lines; skip `PRAGMA foreign_keys`.
- Decisions already made: accounts mode is off by default; loopback http allowed; the image's command and health check are unchanged.
- Out of scope: backups and the System page (phase 7), the guard (lane a).
- Done when: `bun test apps/api/tests/accounts-config apps/api/tests/cli.test.ts apps/api/tests/public-config.test.ts apps/api/tests/public-config-regressions.test.ts apps/api/tests/token-flag.test.ts apps/api/tests/docs-flags.test.ts` passes, plus `bun run typecheck` and `bun run lint`.

### Phase 3: accounts in the editor

Demo: in the web suite, a spawned accounts-mode server behind Vite; a session ending mid-edit shows the signed-out notice and the edit saves after signing in again in another tab; two Playwright contexts as two members see each other's saves, and a member's purge is refused.
Depends on: phase 2

Phase 3 scaffold (the accounts test harness; both lanes need it, so it is not a lane):

Scaffold: ab985563
Tag: self-hosted-phase-3

    apps/web/src/test/local-server-process.ts   startLocalServer(devProxy?, { assets?, entry?, accounts?: true }): accounts mode sets OPENSTUDIO_ACCOUNTS=1, a fresh OPENSTUDIO_SECRET and --public-url http://127.0.0.1:<port>, completes setup over HTTP (Ada, admin of "Metro Desk") and adds Bea (member) through an invite; returns `accounts: { admin, member }` credentials (email, password) and `signIn(email)` returning a cookie header
    apps/web/src/test/local-server-commands.ts  browser commands `accountsStart()`, `accountsSignIn(token, email)` (sets the session cookie for the Vite origin through the proxy), `accountsSignOut(token, email)` (ends that member's sessions server-side, as removal or expiry would), `accountsCharts(token)`; the Vite proxy for `/_studio` (and `/sign-in`) rewrites Host and Origin to the server's public origin for accounts servers
    apps/web/src/test/local-server.ts            `accountsServer()`: starts it, signs Ada in, puts the page tag in the document the way the served page would, disposes it in `onTestFinished`
    e2e/support/accounts.ts                      Playwright fixture `accounts` over the built editor: one accounts server per test and `signIn(context, email)` through the real sign-in page
    apps/web/src/test/accounts-server.browser.test.tsx  smoke: Ada lists charts through the proxy; a request without the session is 401 `signed_out`

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/EditorNotice.tsx, apps/web/src/editor/state/overlayReducers.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/state/state-ui.test.ts, apps/web/src/editor/autosave.ts, apps/web/src/charts/store-words.ts, apps/web/src/editor/signed-out.browser.test.tsx | contracts | | gpt-6.1-sol | merged | foreman/rfc12-3a | signed-out browser tests pass |
| b | S | e2e/accounts.spec.ts, playwright.config.ts | contracts, e2e/support/accounts.ts | | gpt-6.1-sol | merged | foreman/rfc12-3b | the accounts Playwright spec passes |

#### Lane a brief

- Goal: when a save fails because the session ended, the editor says the author is signed out, keeps the edits in the tab, offers a sign-in link that opens in a new tab, and saves the pending edit once the author has signed in again.
- Interface: `SaveResult` `stopped` already carries the store's message; `SignedOutError extends StoreStoppedError` (phase 1) reaches `saveFailure` in `charts/chart-session.ts` as `{ status: 'stopped', message }`. The reducer's `saveStopped` action gains `signedOut: boolean` (true when the message came from a `SignedOutError`; carry it on `SaveResult` as `stopped` with `signedOut?: true` if `chart-session.ts` needs a field, and add that file to this lane in the hand-off if so). `storeWords(location).signedOut` (server kind only): `{ title: 'Signed out', body: 'Your edits are kept in this tab. Sign in again in a new tab, and they save here.', action: 'Sign in' }`.
- Behavior:
  - On a signed-out stop, the notice shows the signed-out title and body and a link "Sign in" to `/sign-in` with `target="_blank"` and `rel="noopener"`; the "not answering" notice does not show. Local and folder kinds never show it.
  - When the events stream reconnects (`onStoreReconnect`, which fires after the new sign-in because the stream's next attempt carries the shared cookie), the pending edit is written; the first write's stale CSRF value gets the client's one refresh and retry (phase 1); the notice clears on success.
  - A member whose role changed meanwhile gets the forbidden sentence through the existing failed-save notice, not the signed-out one.
  - Per-chart state: `storeStopped` and the new flag reset in `chartOpened` and `imported` like the other per-chart state (AGENTS.md invariant).
- Test cases (browser tests with `accountsServer()`; reducer cases in `state-ui.test.ts`):
  1. Edit a title, end Ada's sessions (`accountsSignOut`), edit again: the signed-out notice appears with the link's exact href, target and rel; the chart on the server still has the earlier title.
  2. Sign Ada in again (`accountsSignIn`): the pending title reaches the server (read through `accountsCharts` or the API), the notice is gone, and Undo still has the edit.
  3. Same as 1 for a stopped local server (`localServer().stop()`): the "not answering" notice, not the signed-out one.
  4. Reducer: `saveStopped` with `signedOut` true then `storeResumed` clears both; `chartOpened` and `imported` reset the flag.
- Entry points: autosave's save path, the leave-chart save, the overwrite path after a conflict (a signed-out overwrite shows the same notice and retries as an overwrite).
- Mutations: show the signed-out notice for any stopped store; drop the retry on reconnect; leave the flag set after `chartOpened`.
- Decisions already made: sign-in happens in a new tab, so the editor tab keeps its unsaved state; no in-editor sign-in form; copy above is proposed and phase 4's boards may restyle it.
- Out of scope: the account menu (phase 4), the library screen's own notices (they already show `SignedOutError`'s message).
- Done when: `bun run test -- --project web-browser src/editor/signed-out.browser.test.tsx src/test/accounts-server.browser.test.tsx --maxWorkers=4` and `bun run test -- --project web-node src/editor/state/state-ui.test.ts` pass, plus `bun run typecheck` and `bun run lint`.

#### Lane b brief

- Goal: one Playwright spec over the built editor and a real accounts-mode server, for what needs two browser contexts and the real sign-in page.
- Interface: the `accounts` fixture in `e2e/support/accounts.ts` (scaffold); register the spec in `playwright.config.ts`'s local project list.
- Behavior and test cases (`e2e/accounts.spec.ts`), each naming its boundary in a comment:
  1. Real pages: opening `/charts/<id>` signed out lands on `/sign-in` with the hash kept; signing in through the form returns to that chart (boundary: real redirects and cookies).
  2. Two members in two contexts: Ada edits a chart's title and Bea's library shows the new title without reloading (boundary: two contexts, server events).
  3. Bea purges deleted charts from the library's Deleted view: the refusal shows "Only admins can purge deleted charts." and the deleted chart is still listed (boundary: a member's session against the real server).
  4. Sign-out: Ada posts the sign-out form (navigate to a page with the form is not available until phase 4; use `page.request.post('/sign-out')` with the page's cookies and Origin), then the editor's next save shows the signed-out notice (lane a's copy; if lane a hasn't landed, assert the 401 from `page.request` instead and say so in the hand-off).
- Mutations: a test that would pass with the purge allowed for members; with the hash dropped on redirect.
- Out of scope: phase 4's styled pages and admin screens.
- Done when: `bunx playwright test e2e/accounts.spec.ts --project local-desktop` passes after `bun run build`, plus `bun run typecheck` and `bun run lint`.

### Phase 4: board-gated interface for accounts

Boards approved 2026-12-08 (https://claude.ai/artifact/WFxYXVHZGjDWg4oHw6B5MZ, version 1796752617-5983). Styled setup, sign-in, invite and reset pages; the admin area shell and the Members page; the account menu (agent tokens, change password, sign out). The account menu's Assistant usage section waits for phase 8's `GET /_studio/v1/me/assistant-usage` and lands in phase 9 through the menu's `header` slot. The editor's signed-out notice keeps lane 3a's copy: no board draws it.

Demo: `OPENSTUDIO_ACCOUNTS=1 OPENSTUDIO_SECRET=$(openssl rand -hex 32) bun run --cwd apps/api start /tmp/os --public-url http://127.0.0.1:6170 --no-open`. The printed URL shows the styled "Set up this server" page in Newsreader and Schibsted Grotesk. Set up as Maya, then open the account menu (Maya Okafor, "Admin of Metro Desk"). Admin > Members, "Create invite link" for sam@example.org, accept it in a private window on the styled "Join Metro Desk" page. Back as Maya, filter the Members page by "sam" to "1 of 2 members". Sam creates an agent token from the account menu and connects `claude mcp add` with the command shown once. Sign out lands on the styled sign-in page.
Scaffold: ee818626
Tag: self-hosted-phase-4
Depends on: phase 3

Decisions 2026-12-08 (orchestrator, from the draft's open questions, with the copy checked against the board files `project/AdminMembers.dc.html` and `project/LibraryAccount.dc.html`, artifact version 1796752625-e2ad): page fonts served from the public `/_pages/fonts/` path; the setup code stays visible after a refusal, as the board draws it; `SetupCodeError` takes the board's sentence; dialogs use neutral pronouns and no token counts (the board's "his 2 agent tokens" needs data the API lacks); the remove dialog drops "They show her as a former member." until phase 5; invite dialogs name the email until the person accepts; Assistant and System tabs render disabled until phase 9; your own row has no More menu; the CSRF retry moves to `packages/library/src/server-request.ts`; "Last active" reads "Never" for a member never seen. The Agent tokens and Change password dialogs are not drawn on any board: their copy stays as briefed and the orchestrator checks them by eye before merge.

Phase 4 scaffold (lanes start from it; it is written by me, not a lane):

    apps/web/src/app/routes.ts            AdminTab = 'members' | 'assistant' | 'system'; ADMIN_TABS; ADMIN_TAB_LABELS { members: 'Members', assistant: 'Assistant', system: 'System' }; AppRoute gains { name: 'admin'; tab: AdminTab }; parseAppRoute reads '#/admin' as members and '#/admin/<tab>' for a known tab (unknown tab: library); formatAppRoute writes '#/admin/<tab>'; routes.test.ts gains those rows
    apps/web/src/app/App.tsx              LibraryRoute: case 'admin' renders <AdminScreen tab={route.tab} /> (RouteBoundary key 'admin')
    apps/web/src/library/LibraryScreen.tsx  the top bar renders <AccountMenu /> after "New chart" when storeLocation.kind === 'server'
    apps/web/src/ui/Menu.tsx              MenuProps gains header?: ReactNode (read-only block above the items, inside the popover, on a line rule) and placement?: 'bottom start' | 'bottom end' (default 'bottom start'); the specimen's Menu section shows a header; DESIGN.md's "Popover, menu" row gains "An account menu may open with a read-only header (name, email, role) above its items"
    packages/library/src/server-request.ts  implemented: createServerRequest(base: string, options: { fetch: typeof fetch; token: StoreToken }): (path: string, init?: RequestInit) => Promise<Response>, moved out of createHttpStore.request: sets X-OpenStudio-Token and Origin on writes, 401 -> SignedOutError, 403 forbidden -> ForbiddenError, 403 csrf or empty -> one refresh and retry, a second csrf 403 -> StoreStoppedError, fetch failure -> StoreStoppedError; returns every other response unthrown. createHttpStore uses it and keeps its own !ok -> errorFor; http-store.test.ts passes unchanged
    apps/web/src/accounts/api.ts          implemented: types Role, AccountProfile { id, name, email, role, workspace: string | null }, AgentTokenInfo, MemberSummary { id, name, email, role, createdAt, lastActiveAt: number | null }, AccountLink (the server's AccountLink schema); class AccountError extends Error { code: string; field?: string } (field from the envelope's issues[0].path); createAccountsApi({ base, fetch, token }) returning { me(), changePassword({ current, next }), listTokens(), createToken({ name, expiresAt: number | null }): { token, info }, revokeToken(id), listMembers(), changeRole(id, role), removeMember(id), createReset(id): { url, expiresAt }, listInvites(), createInvite({ email, role }): { url, expiresAt, invite }, revokeInvite(id) } over createServerRequest; a non-ok enveloped answer throws AccountError with the server's message; an unreadable one throws StoreUnavailableError('OpenStudio could not complete the request. Try again, or reload the page.')
    apps/web/src/accounts/use-account.ts  implemented: useAccountsApi(): AccountsApi | null (null unless location.kind === 'server'); useAccount(): { status: 'loading' } | { status: 'ready'; me: AccountProfile; reload(): void } | { status: 'failed'; error: Error }
    apps/web/src/admin/AdminScreen.tsx    stub: AdminScreen({ tab }: { tab: AdminTab }) renders null (lane b)
    apps/web/src/library/account-menu/AccountMenu.tsx  stub: AccountMenu() renders null (lane c)
    apps/web/src/test/local-server.ts     accountsServer(options?: { as?: 'admin' | 'member' }) signs in Ada (default) or Bea and puts that member's tag in the page; returns addMember({ name, email, role }) -> { email, password } (an invite by Ada accepted server-side, its session ended, as Bea's is) and useLink(url, { name?, password }) -> { status, location } (posts the invite or reset form with the server's Origin)
    apps/web/src/test/local-server-commands.ts, local-server-process.ts  the commands accountsAddMember(key, member) and accountsUseLink(key, url, fields) behind the two helpers
    apps/api/src/accounts/deps.ts         AccountsDeps gains pageFonts: ReadonlyMap<string, Uint8Array> keyed by source file name ('SchibstedGrotesk-Variable.woff2', 'Newsreader-Variable.woff2', 'IBMPlexMono-Regular.woff2')
    apps/api/src/main.ts                  reads those three from FONT_FACES into pageFonts when building AccountsDeps
    apps/api/src/accounts/guard.ts        publicPage and beforeSetup let GET '/_pages/fonts/*' through without a session or setup
    apps/api/tests/helpers/accounts.ts    accountsDeps fills pageFonts from packages/fonts/files
    playwright.config.ts                  local-desktop testMatch gains account-pages and account-menu; studio-desktop testIgnore gains both

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/pages/, apps/api/src/accounts/setup.ts (the SetupCodeError message only), apps/api/tests/pages/, e2e/account-pages.spec.ts | contracts, apps/web/src/styles/tokens.css, apps/web/src/shared/Brand.tsx | | gpt-6.1-sol | merged | foreman/rfc12-4a | page tests and the account-pages spec pass |
| b | M | apps/web/src/admin/ | contracts, apps/web/src/library/library-list.ts | | gpt-6.1-sol | merged | foreman/rfc12-4b | admin browser tests pass |
| c | M | apps/web/src/library/account-menu/, e2e/account-menu.spec.ts | contracts, apps/web/src/ui/CodeBlock.tsx | | gpt-6.1-sol | merged | foreman/rfc12-4c | account menu browser tests and the account-menu spec pass |

Every lane's brief: copy marked **(unconfirmed)** is not in the approved renders; I replace it from the board files before dispatch. Every other quoted string is the board's and is used exactly.

#### Lane a brief

- Goal: the accounts pages look like the `ServerSetup` and `ServerSignIn` boards: setup, sign-in (with its wrong-password, too-many-attempts and network-limit states), accept invite, reset password, and the two "can't be used" pages. They stay server-rendered HTML with one inline stylesheet, the page fonts and no editor assets.
- Interface: `accountPages(deps)` and its helpers in `apps/api/src/pages/` (`document`, `field`, `formMessage`, `setupPage`, `signInPage`, `passwordSignIn`, `postSetup`, `linkPage`, `postLink`); signatures may change inside the folder, and `accountPages(deps)` stays its only export used outside. New `pages/styles.ts` exports `PAGE_CSS: string`: tokens as custom properties with the light values of `apps/web/src/styles/tokens.css`, plus `@font-face` rules for `/_pages/fonts/<file>`. `AccountsDeps.pageFonts` (scaffold). No `node:` import in `pages/` (boundary plugin).
- Behavior:
  - Every page: `<style>${PAGE_CSS}</style>` in the head and no `<link rel="stylesheet">`. A top bar holds the small OpenStudio mark (the static 16px SVG from `Brand.tsx`, at rest) and "OpenStudio" on a `line-strong` rule. Below it sits one left-aligned column of `measure`-ish width: a Newsreader `type-headline` h1, the copy in `type-body`, and fields at `control-h` with `line-control` edges and `radius-xs`. The primary button is accent, one per page. Help in `type-caption` `muted`; field errors in `danger` under the input, which takes a `danger` edge. Groups sit on `line` hairlines. Every page keeps today's `Cache-Control: no-store` and `Referrer-Policy: same-origin`. The trailing "OpenStudio on <host>" line goes; the host line appears only where the board has it (sign-in).
  - `GET /_pages/fonts/:file`: serves a `pageFonts` entry as `font/woff2` with `Cache-Control: public, max-age=31536000, immutable`; any other name is 404 with no body. It is mounted in `accountPages`; the guard exception is the scaffold's.
  - Setup: title "Set up this server"; lede "Create the first admin account. Until you do, this server shows only this page and its API answers that setup is needed." Field "Setup code" is a text input in `type-data` with `autocomplete="off"` and `spellcheck="false"`, and its value is kept after a refusal. Help: "The server printed it in its log when it started. It is also in `.openstudio/setup-code` in the data folder." Then a rule; "Your name", "Email", "Password" with "At least 12 characters."; a rule; "Workspace name" with "Shown on the sign-in page and in the library."; button "Create admin account". `SetupCodeError`'s message becomes "That setup code doesn't match. Copy it again from the server log or the file." (in `accounts/setup.ts`), shown under the code field. On submit, one inline script disables the fields and the button and shows a working status "Creating your account" beside it.
  - Sign-in: title "Sign in to <workspace>", then "OpenStudio on <host>"; fields "Email", "Password"; button "Sign in"; "Forgot your password? Ask an admin for a reset link." The hash script stays. A mismatch shows an inline notice above the fields (a `line-strong` rule above, `line` below, a warning icon and a `danger` title): title "Wrong email or password", body "Check both and try again.", email kept. `wait` shows title "Too many attempts", body "Wait <n> seconds, then try again. Each wrong password for this email adds to the wait.", the Sign in button disabled, and beside it "Try again in m:ss" counting down from `Retry-After`. The script re-enables the button at zero. Without JavaScript the button stays enabled and the server answers. The network budget (429) shows title "Too many attempts from this network" and body "Wait a few minutes and try again." **(unconfirmed)**.
  - Invite, live: title "Join <workspace>"; "<inviter> invited <email> to OpenStudio on <host>, as a member." (or "an admin"), with the email in `ink`. Fields "Your name", "Password"; help "At least 12 characters. You sign in with <email> and this password."; button "Create account".
  - Reset, live: title "Choose a new password"; "For <email> on <workspace>. You were signed out everywhere when this link was made."; field "New password"; help "At least 12 characters."; button "Save password and sign in".
  - Can't be used (410): title "This invite link can't be used" or "This reset link can't be used"; "It was already used, or it expired. Invite links work once, for 7 days." (reset: "Reset links work once, for 1 hour."). Then an inline notice with title "Ask an admin for a new link" and body "Admins of <workspace> can create one under Admin, Members.", then "Already have an account? Sign in", where "Sign in" links to `/sign-in`.
  - Statuses, redirects, cookies, link consumption and escaping are unchanged from phase 2.
- Test cases (bun, `apps/api/tests/pages/`; update `fixtures.ts` so each state's whole HTML is still asserted):
  1. Each page state above renders its exact HTML: setup empty, wrong code (code, name and email kept; password empty), sign-in empty, mismatch, wait (`Retry-After: 45`, the countdown's data attribute 45), network limit, invite live as member and as admin, reset live, both 410 pages.
  2. Every page has exactly one `<style>` holding `PAGE_CSS` and no stylesheet link or editor asset path.
  3. `PAGE_CSS`'s colour, space and type custom properties equal the light values in `apps/web/src/styles/tokens.css`, read from disk (a token that drifts fails, as in `apps/site/src/styles/tokens.test.ts`).
  4. Fonts over `createApp` in accounts mode: each of the three files is 200 with type, cache header and the exact bytes, before setup and after setup while signed out; `/_pages/fonts/Inter.woff2`, `/_pages/fonts/..%2Fsetup-code` and `/_pages/fonts/` are 404; `/_pages/other` still redirects to `/sign-in` (or to `/setup` before setup).
  5. A workspace or name holding `<script>` is escaped on the sign-in, invite and reset pages.
  6. Playwright `e2e/account-pages.spec.ts` (boundary: the server-rendered pages and their scripts outside the editor bundle, with real navigation): submitting setup disables every field and shows "Creating your account" before the redirect; after four wrong passwords the button is disabled with "Try again in 0:05", and with `page.clock` advanced 5 s it is enabled and signing in works; the fonts load (`document.fonts.check('16px "Newsreader Variable"')` is true after load).
- Entry points: every route in `accountPages`; `limitedPage`; `e2e/support/accounts.ts` signs in by the labels "Email" and "Password" and the button "Sign in", so keep them; `e2e/accounts.spec.ts` must still pass.
- Invalid inputs: a font name with a path, an encoded separator or an unknown file; a `Retry-After` of 0 or over 900; a non-form POST (as today).
- Mutations: link the editor's CSS instead of inlining; drop the kept setup code; let the countdown leave the button disabled at zero; serve any file under `/_pages/fonts/`.
- Decisions already made: the pages are light only; no editor assets before sign-in; the shared-token `sign-in.ts` is untouched; copy is the board's.
- Out of scope: the guard and `main.ts` (scaffold), the editor, the admin pages.
- Done when: `bun test apps/api/tests/pages apps/api/tests/accounts-mode apps/api/tests/accounts/identity/setup.test.ts` passes, `bun run build && bunx playwright test e2e/account-pages.spec.ts e2e/accounts.spec.ts --project local-desktop` passes, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900 and 375x812, for every state in test case 1: the column sits where the board puts it, the headline is in Newsreader, no field or notice overflows at 375, the error text wraps under its field, and the countdown sits beside the disabled button without moving it.
- Review: `lane`, because it is the sign-in surface.

#### Lane b brief

- Goal: the admin area at `#/admin/<tab>` and its Members page as drawn on the `AdminMembers` board, plus the approved filter: a name-or-email filter, a role filter, a live count, invites narrowed by the filter, and a no-matches state.
- Interface: `AdminScreen({ tab })` (scaffold stub, this lane implements); `useAccount`, `useAccountsApi`, `AccountError`, `MemberSummary`, `AccountLink` (scaffold); `AccountMenu` (stub now, lane c implements; render it, don't test it); `ADMIN_TAB_LABELS`, `formatAppRoute` (scaffold); `ui` primitives `Tabs`, `TabList`, `Tab` (`isDisabled`), `TabPanel`, `Menu`, `Dialog`, `Segmented`, `TextField`, `Button`, `Notice`; `LibraryTopBar`.
- Behavior:
  - Shell: the top bar holds `Brand` and, at the end, `AccountMenu`. The h1 "Admin" (`type-headline`) sits over a tab row "Members", "Assistant", "System"; Assistant and System are disabled until phase 9. Selecting a tab sets the hash. Outside a `server` location, `#/admin/*` replaces the hash with `#/`. For a member the Members request's `ForbiddenError` message ("Your role does not allow this.") shows as a danger notice and no table.
  - Members: a count line "<M> members. Admins see this page; members don't." ("1 member." when one) and a primary "Create invite link" at the line's end. Below that, a filter row: a search field labelled "Filter members by name or email" (board aria-label) and a `Segmented` labelled "Role" with "All", "Admins", "Members". The table `aria-label` "Members" has columns "Name", "Email", "Role", "Last active". Your own name has a muted " (you)". Roles read "Admin" and "Member". Rows come admins first, as the server sends them. Every row but yours ends in a square ghost More button, `aria-label` "More for <name>", opening a `Menu`: "Make admin" or "Make member", "Create reset link", and "Remove <first name>" as a danger item. The first name is the name's first word.
  - Filter: a trimmed, case-insensitive substring match on name or email, and the role filter on role. While either is set, the count reads "<N> of <M> members". The same filter narrows "Open invites" (email and role). When no member matches, the table is replaced by `No admins match "<query>".` ("members" for the Members role and for All), the hint "The filter looks at names and emails. Try All roles, or clear the filter to see all <M> members." (with All selected: "Clear the filter to see all <M> members.") and a "Clear filter" button, which empties the field, sets the role to All and moves focus to the field. While filtering, the Open invites heading line reads "<n> of <m> match", and with none: `No open invites match "<query>".`
  - Last active: under a minute "Now"; under an hour "<n> minutes ago" ("1 minute ago"); under a day "<n> hours ago"; the previous calendar day "Yesterday"; else "<d> <Month>" ("28 November"), with the year when it differs; null "Never" **(unconfirmed)**. This is in `admin/member-times.ts`, with `now` passed in.
  - Open invites: heading "Open invites"; table `aria-label` "Open invites" with "Email", "Role", "Created by" (the creator's name from the members list, else "A former member" **(unconfirmed)**), "Expires" ("Expires in <n> days", or "Expires in <n> hours" under a day), and a text button "Revoke invite" that deletes it and refreshes.
  - Create invite: a dialog "Create invite link" with field "Email", `Segmented` "Role" with "Member" (default) and "Admin", the text "OpenStudio doesn't send email. You copy the link and send it yourself. It works once and expires in 7 days." (board names the person; see decision 6), and buttons "Cancel" and "Create link". A field refusal (`AccountError` with `field: 'email'`) shows under Email and the dialog stays. On success the dialog becomes "Invite link for <email>": a read-only URL field labelled "Invite link" and a "Copy link" button that turns to "Copied." status on success; "Send it to <email> yourself. This is the only time the link is shown. It works once and expires on <d Month> at <HH:MM>."; button "Done". Done refreshes members and invites.
  - Reset: a confirm dialog "Create a reset link for <first name>?" with "<name> is signed out everywhere, and their agent tokens stop working, as soon as you create it. Unsaved edits in their open tabs are kept and save after they sign in again." and "The link works once, for 1 hour.", buttons "Cancel" and "Create reset link". Then "Reset link for <first name>": the URL field, "Copy link", and "Send it to <first name> yourself. This is the only time it is shown. It works once and expires today at <HH:MM>." ("tomorrow at" or "on <d Month> at" when it falls later), then "Done".
  - Remove: dialog "Remove <name>?" with "<first name> is signed out everywhere and their agent tokens stop working. They can't sign in again unless you invite them." and "Their charts stay in the library.", buttons "Cancel" and "Remove member" (the screen's primary in the dialog, as drawn). On success the member list refreshes.
  - Role change: immediate, then refresh. Any `AccountError`, `SignedOutError` or `ForbiddenError` from an action shows its message in a danger notice above the table, or in the open dialog. Any other error shows "OpenStudio could not complete the request. Try again, or reload the page." and is logged.
  - Times use 24-hour `HH:MM` and "15 December" (en-GB day-month), in the browser's time zone.
- Test cases (browser, `apps/web/src/admin/*.browser.test.tsx`, each starting with `accountsServer()` then `renderStudio({ hash: '#/admin/members' })`; node cases in `admin/member-times.test.ts`):
  1. Ada sees the heading "Admin", the Members tab selected, Assistant and System disabled, the count "2 members. Admins see this page; members don't.", and the whole Members table: `[["Ada (you)", "ada@example.org", "Admin", "Now"], ["Bea", "bea@example.org", "Member", "Never"]]`. There is no "More for Ada" button and there is a "More for Bea".
  2. Filter: after `addMember` Cara (cara@example.org, member) and Dan (dan@example.org, admin), typing "ca" shows only Cara's row and "1 of 4 members". Role "Admins" with an empty field shows Ada and Dan, "2 of 4 members". "ex" with role "Members" shows Bea and Cara. Each case asserts the whole row list.
  3. Invites narrowed: with invites for cy@example.org (member) and zed@other.org (admin), filtering "zed" shows the no-matches text and only the zed invite row; role "Members" with an empty field hides zed's invite. "Clear filter" restores all four members and both invites, the field is empty and focused, and "All" is checked.
  4. Create invite for sam@example.org as Admin: the URL field's value matches `^http://127\.0\.0\.1:\d+/invite/[A-Za-z0-9_-]{22}$`; the text names sam@example.org. After Done, Open invites lists `["sam@example.org", "Admin", "Ada", "Expires in 7 days", "Revoke invite"]`. `useLink(url, { name: 'Sam', password })` answers 303. Reopening the page lists Sam as Admin and no invite.
  5. Invite refusals: bea@example.org shows "Someone on this server already uses that email." under Email; "bea" shows "Enter an email address like dana@example.org."; the dialog stays open both times and no invite is listed.
  6. Revoke invite removes the row, and `useLink` on its URL then answers 410.
  7. "More for Bea", then "Make admin": Bea's row reads Admin, and `server.request('/admin/members')` agrees. Then "Make member" returns it.
  8. Reset for Bea: after the confirm, the link works once (`useLink` 303, then 410), and the dialog text matches `^Send it to Bea yourself\. This is the only time it is shown\. It works once and expires (today|tomorrow) at \d{2}:\d{2}\.$`.
  9. "Remove Bea", then "Remove member": the table is Ada's row alone, the count reads "1 member. …", and `server.signIn('bea@example.org')` rejects.
  10. `accountsServer({ as: 'member' })`: `#/admin/members` shows "Your role does not allow this." and no Members table.
  11. Without a server (`renderStudio({ hash: '#/admin/members' })` on the browser store), the library heading "Charts" shows and the hash is `#/`.
  12. Ada's sessions end (`server.signOut`), then "Create invite link", fill, and "Create link" shows "Signed out. Sign in again to save." in the dialog.
  13. Node: `lastActiveLabel` and `expiryLabel` for every band boundary above (59 s, 60 s, 59 min, 1 h, 23 h 59 min, previous calendar day across midnight, a date last year, null; expiry today, tomorrow across midnight, a later date) with a pinned `now` and the project's time zone.
- Entry points: `AdminScreen` for each `AdminTab`; every button and menu item above; the hash `#/admin`.
- Invalid inputs: a filter of only spaces (treated as empty); a member list that changes between the open and an action (`MemberNotFoundError`'s "That member is no longer on this server." shown, then refresh); a 403 forbidden on any admin call after a demotion.
- Mutations: filter members but not invites; match the filter case-sensitively; show a More button on your own row; leave the count unfiltered; show the URL again after Done.
- Decisions already made: invites carry email and role; no email is sent; links are shown once; the role filter applies to invites by their role; no confirm for role changes (board); Assistant and System tabs are disabled until phase 9.
- Out of scope: the account menu (lane c), the Assistant and System pages (phase 9), "former member" attribution in the library (phase 5), purge UI.
- Done when: `bun run test -- --project web-browser src/admin --maxWorkers=4`, `bun run test -- --project web-node src/admin/member-times.test.ts` and `bun run test -- design-rules` pass, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900: the table's columns line up as on the board, the More menu opens at the row's end, each dialog matches its board frame, a long email truncates with its full text on hover, and the no-matches state replaces the table with no blank space reserved.

#### Lane c brief

- Goal: the account menu in the library's top bar (and the admin screen's), as drawn on `LibraryAccount`, with agent tokens, change password and sign out.
- Interface: `AccountMenu()` (scaffold stub; the library and admin screens already render it for `server` locations); `useAccount`, `useAccountsApi`, `AccountError`, `AgentTokenInfo` (scaffold); `Menu` with `header` and `placement: 'bottom end'` (scaffold); `Dialog`, `TextField`, `Segmented`, `Button`, `Notice`, `CodeBlock`.
- Behavior:
  - Trigger: a ghost button showing the member's name and the select caret. It is not rendered while `/me` loads; if `/me` fails, it is not rendered and the failure is logged.
  - Header: the name in `type-body-strong`, the email in `muted`, then "Admin of <workspace>" or "Member of <workspace>" in `type-caption` `muted`.
  - Items in order: "Agent tokens", "Change password"; for admins only, a section titled "Admin" with "Members" (it sets `#/admin/members`; phase 9 adds "Assistant" and "System"); then "Sign out". Sign out submits a hidden `<form method="post" action="/sign-out">`, so the browser follows the 303 to `/sign-in`.
  - Agent tokens dialog **(the whole dialog unconfirmed)**: title "Agent tokens"; the member's tokens as rows of name, "Created <editedLabel-style time>", "Last used <time>" or "Never used", "Expires <d Month>" or "No expiry", and a "Revoke" text button. Empty state "No agent tokens yet." A form with "Name" (placeholder none), `Segmented` "Expires" with "Never", "30 days" and "90 days", and "Create token". The server's refusal shows under Name ('Name the token with 1 to 60 characters, such as "Claude on my laptop".'). After creation the dialog shows the token once: a read-only field "Token", "Copy token", the `CodeBlock` titled "Connect Claude Code" with `claude mcp add --transport http openstudio <location.origin>/mcp --header "Authorization: Bearer <token>"`, and "This is the only time the token is shown." Done returns to the list and the token text is gone.
  - Change password dialog **(unconfirmed)**: title "Change password"; fields "Current password" and "New password" with help "At least 12 characters."; buttons "Cancel" and "Change password". Field refusals come from the server: `current` "That isn't your current password.", `next` "Use a password of at least 12 characters.". A 429 shows the server's message. On success the dialog closes and a notice "Password changed. Your other sessions were signed out." appears. The next write refreshes the page tag through the store's CSRF retry.
  - `docs/local-mode.md` line 68's "until the account menu lands" wording is phase 7 lane c's (that lane owns the file and runs after this phase).
- Test cases (browser, `apps/web/src/library/account-menu/*.browser.test.tsx`, with `accountsServer()` and `renderStudio({ hash: '#/' })`):
  1. Ada: pressing "Ada" opens a menu whose header text is "Adaada@example.orgAdmin of Metro Desk" and whose items, in order, are `["Agent tokens", "Change password", "Members", "Sign out"]`, with a group named "Admin" holding "Members".
  2. `accountsServer({ as: 'member' })`: "Bea" opens `["Agent tokens", "Change password", "Sign out"]` and no "Admin" group.
  3. "Members" sets the hash to `#/admin/members`.
  4. Create a token "Claude on my laptop" with "Never": the Token field matches `^os_[A-Za-z0-9_-]{43}$`, and the command block's text equals the command with that token and `location.origin`. Copy (with the clipboard permission pattern in `ui/status.browser.test.tsx`) pastes the token. After Done the list is `[["Claude on my laptop", "Created just now", "Never used", "No expiry", "Revoke"]]`, no element contains the token, and `GET /me/tokens` returns one token with `expiresAt: null`.
  5. "30 days" stores `expiresAt` within one minute of now + 30 days, and the row reads "Expires <d Month>".
  6. A blank name shows the server's sentence under Name, and nothing is created.
  7. "Revoke" empties the list ("No agent tokens yet.") and `GET /me/tokens` is `[]`.
  8. Change password: a wrong current password shows "That isn't your current password."; a new password of 11 characters shows "Use a password of at least 12 characters."; success closes the dialog with the notice. Then creating a token still succeeds (the CSRF refresh path), and `server.signIn('ada@example.org')` with the old fixture password rejects.
  9. The browser store (`renderStudio({ hash: '#/' })` without a server) has no account menu: the top bar's buttons and links are exactly the ones it has today.
  10. Ada's sessions end (`server.signOut`), then "Agent tokens" shows "Signed out. Sign in again to save."
  11. Playwright `e2e/account-menu.spec.ts` (boundary: a real form POST, its 303 and the cookies): Ada opens the menu, presses "Sign out", lands on `/sign-in` showing "Sign in to Metro Desk", and `page.request.get('/_studio/v1/me')` answers 401 `signed_out`.
- Entry points: `AccountMenu` in `LibraryScreen` and `AdminScreen`; each item; both dialogs.
- Invalid inputs: names of 0, 61 and only-space characters; a current password with surrounding spaces (sent as typed); revoking a token another tab already revoked (404 shows "Not found" from the envelope, then the list refreshes).
- Mutations: show the Admin section for members; keep the token visible after Done; build the command from the page tag's host instead of the origin; sign out with a GET.
- Decisions already made: tokens are shown once; sign-in and sign-out happen on the server pages; no Assistant usage block until phase 9; the signed-out notice in the editor is lane 3a's.
- Out of scope: the Members page (lane b), the server pages (lane a), the editor's notices.
- Done when: `bun run test -- --project web-browser src/library/account-menu src/library/LibraryScreen.browser.test.tsx --maxWorkers=4` and `bun run test -- design-rules` pass, `bun run build && bunx playwright test e2e/account-menu.spec.ts --project local-desktop` passes, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900: the menu opens right-aligned under the trigger as on the board, the header doesn't take focus, the token field and command don't overflow the dialog, and "New chart" stays the only primary button in the top bar.

### Phase 5: people on charts

`chart_author`, author and last editor in the library, the named conflict notice and Undo label, the per-member assistant record (RFC phase 2). Attribution stores member ids and reads names from the `user` table when it answers. The session's `member.name` can be up to 5 minutes stale after a rename (cookie cache), so it is never used and never written into a record.

Demo: an accounts server (`bun run --cwd apps/api start /tmp/os --public-url http://127.0.0.1:6170`, accounts env as in phase 2), with Ada and Bea signed in in two browsers:
- Bea creates "Rainfall". Ada's library row reads "Created by Bea" and "Edited just now by Bea".
- With Ada's tab open on the chart, Bea renames it. Ada's preview updates and the Undo tooltip reads "Undo: Change by Bea".
- Ada edits while Bea saves first. Ada's conflict notice reads "Bea changed this chart at 10:42."
- Bea's agent (her agent token) runs `change_chart`. Ada's Undo reads "Undo: Set title (Claude Code for Bea)".
- Ada removes Bea and reloads the library. The rows read "Created by a former member" and "Edited 3 minutes ago by a former member".
- Each member's assistant panel on the same chart shows only their own conversation.

In local mode, a shared-token server and the browser stores, every screen is the same as today.

Depends on: phase 3, phase 6, phase 7

Decisions 2026-12-08 (orchestrator, from the draft's open questions): Undo labels "Change by Bea" and "Set title (Claude Code for Bea)"; the conflict sentence names the member ("Bea changed this chart at 10:42."), with no "You" wording for one's own other tab; the legacy shared assistant sidecar is ignored in accounts mode; `updatedBy` drops after an index rebuild (compared by `updatedAt`); renames show on the next list; lane b's dispatch carries the approved `LibraryAccount` board's row markup for placement and truncation; the scaffold starts after phases 6 and 7 are tagged, because lane a shares `app.ts`, `main.ts` and `file-store.ts` with their lanes and lane b shares lane 3/a's editor files. Board copy (`LibraryAccount`): "Created by <name>", "Created by a former member", "Edited 2 minutes ago by <name>", "Edited on disk, last week". Draft checked against the code: the library shows no author today (`library-list.ts` `editedLabel`), delete and restore bump the revision, a browser save's changed event carries no name.

Scaffold: c3c61ccc (attribution is migration 3: phase 8 took 2)
Tag: self-hosted-phase-5

Phase 5 scaffold (lanes start from it):

    apps/api/src/db/migrations.ts   implemented: migration 2 `{ name: 'attribution', up(db) { db.run(ATTRIBUTION_SCHEMA) } }` with
                                    create table "chart_author" ("chartId" text not null primary key, "createdBy" text, "updatedBy" text not null, "updatedAt" integer not null);
                                    create table "chart_assistant" ("chartId" text not null, "userId" text not null references "user" ("id") on delete cascade, "record" text not null, primary key ("chartId", "userId"));
                                    create index "chart_assistant_userId_idx" on "chart_assistant" ("userId");
                                    (no foreign key on chart_author: a removed member's id must stay so it reads "a former member"; camelCase columns as migration 1)
    apps/api/tests/db/better-auth-schema.test.ts  the table list gains chart_assistant and chart_author; new test: a version-1 database with a user row migrates to 2 and keeps the row
    packages/library/src/chart-person.ts  implemented: `export interface ChartPerson { id: string; name: string | null }` (name null = removed member) and `export function isChartPerson(value: unknown): value is ChartPerson`
    packages/library/src/types.ts   ChartMeta gains `createdBy?: ChartPerson` ("Accounts mode: who created the chart; absent for charts that predate attribution") and `updatedBy?: ChartPerson` ("Accounts mode: who wrote the stored version; absent when the file changed outside a member's save"); PutOptions gains `editor?: ChartPerson` ("The member writing; stores that emit events put it on the changed event; others ignore it")
    packages/library/src/wire.ts    implemented: isChartMeta also requires createdBy and updatedBy to be undefined or isChartPerson; tests in wire.test.ts: a 412 whose current carries both fields rebuilds StaleWriteError with them; `createdBy: { id: 1 }` gives StoreUnavailableError
    packages/library/src/events.ts  implemented: the changed variant gains `editor?: ChartPerson`; chartEvent keeps a valid editor and drops the frame (null) for a malformed one, as it does for a malformed change; tests in events.test.ts
    apps/api/src/schemas/charts.ts  implemented: ChartPersonSchema `z.object({ id: z.string(), name: z.string().nullable() }).openapi('ChartPerson')`; ChartMetaSchema gains both fields optional (ChartMetaSchemaMatches keeps compiling)
    apps/api/src/attribution/attribution.ts  stub (lane a may add parameters and files in the folder):
                                    export interface Attribution {
                                      /** A store bound to one member: records their puts, adds createdBy/updatedBy to every meta it returns (StaleWriteError.current included), keeps that member's own assistant record. */
                                      storeFor(inner: RouteStore, memberId: string): RouteStore;
                                      /** Deletes chart_author and chart_assistant rows whose chartId is not in liveIds. */
                                      prune(liveIds: ReadonlySet<string>): void;
                                    }
                                    export function createAttribution(db: SqlDatabase, options: { logger: Logger }): Attribution
    apps/web/src/test/local-server-commands.ts, local-server.ts  implemented: browser commands `accountsRequest(key, email, path, init)` (a `/_studio/v1` request with that member's session and CSRF value, returning { status, body }) and `accountsMcp(key, email, tool, args)` (creates an agent token for that member through POST /me/tokens once per server and member, then calls the tool over /mcp with the same clientInfo `localMcp` sends); `accountsServer()` returns `as(email).request(path, init)` and `as(email).mcp(tool, args)`
    apps/web/src/library/attribution.browser.test.tsx  the landing test (cases L1 to L6 below); fails until both lanes land; owned by the orchestrator
    AGENTS.md                       Invariants: "Library writes" gains "in accounts mode the chart routes and the MCP tools write through `Attribution.storeFor(store, member)` (`apps/api/src/attribution/`), which records `chart_author` and keeps each member's assistant record in `chart_assistant`"; the describeChartStore sentence gains "and the attributed file store its derived-meta variant"

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/attribution/, apps/api/src/routes/charts.ts, apps/api/src/mcp/server.ts, apps/api/src/app.ts, apps/api/src/file-store/file-store.ts, apps/api/src/main.ts, apps/api/tests/attribution/ | contracts, apps/api/src/mcp/chart-target.ts, apps/api/tests/helpers/accounts.ts | | gpt-6.1-sol | merged | foreman/rfc12-5a | attribution tests and the existing route, MCP, file-store and accounts-mode tests pass |
| b | M | apps/web/src/library/library-list.ts, apps/web/src/library/library-list.test.ts, apps/web/src/library/ChartRow.tsx, apps/web/src/library/DamagedRow.tsx, apps/web/src/charts/store-words.ts, apps/web/src/charts/store-words.test.ts, apps/web/src/charts/library-events.ts, apps/web/src/charts/library-events.test.ts, apps/web/src/charts/events-stream.ts, apps/web/src/charts/events-stream.test.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/chart-session.test.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/state/overlayReducers.ts, apps/web/src/editor/state/state-ui.test.ts, apps/web/src/editor/EditorNotice.tsx | contracts, apps/web/src/editor/outside-change.browser.test.tsx | | gpt-6.1-sol | merged | foreman/rfc12-5b | web-node tests for the owned files pass |

The plan's first cut, `apps/web/src/library/attribution/`, is gone: the work edits existing rows, copy and editor state. The editor half of the phase had no lane, so it moved into b. Library and editor are one lane because they share `store-words.ts` and the person-name helper, and the library half alone is S.

Landing test cases (`apps/web/src/library/attribution.browser.test.tsx`, `accountsServer()`, signed in as Ada; run after both lanes merge with `bun run test -- --project web-browser src/library/attribution.browser.test.tsx src/test/accounts-server.browser.test.tsx --maxWorkers=4`):
- **L1.** Bea creates "Rainfall" (`as(bea).request` PUT with `If-None-Match: *`). Ada's library row for it reads exactly "Created by Bea" and "Edited just now by Bea". A chart Ada made in the same test reads "Created by Ada" and "Edited just now by Ada".
- **L2.** Ada removes Bea (`DELETE /admin/members/{id}`), then goes back to the library. The Rainfall row reads "Created by a former member" and "Edited just now by a former member". Bea's name was asserted in that row before the removal.
- **L3.** Ada opens Rainfall. Bea PUTs a new title at the current revision. Ada's preview shows it, and the Undo button's accessible description is "Change by Bea". Before Bea's save, it was Ada's own last label.
- **L4.** Ada's title edit is held with `holdAutosave()`. Bea saves first, then Ada's save is released. The notice title is exactly `Bea changed this chart at <time>.`, where `<time>` is `updatedAt` from `accountsCharts` formatted with `{ hour: '2-digit', minute: '2-digit' }`. Ada chooses "Load the newer version". Bea renames herself to "Bea Lind" (`PUT /me`) and saves again over another held edit. The notice now names "Bea Lind": a transition from an already-named state.
- **L5.** Bea's agent runs `change_chart` (`as(bea).mcp`) to set the title. Ada's Undo description is "Set title (Claude Code for Bea)". Use the operation label and client name the existing outside-change tests show, read from the code.
- **L6.** Ada's and Bea's assistant records are separate. Ada's panel conversation is saved; `as(bea).request('GET /charts/<id>/assistant')` returns null. After Bea saves her own record, Ada's record is unchanged (whole record compared).

#### Lane a brief

- **Goal:** in accounts mode, every chart write records who made it and who last wrote it. That covers the HTTP routes, MCP `saveChart`, and agent tokens acting as their member. Every meta the server returns carries `createdBy` and `updatedBy`, with names read from `user` when it answers. Change events name the editor. The assistant record is kept per chart and member. Local and shared-token modes don't change.
- **Interface:**
  - `Attribution` and `createAttribution` (scaffold stub). `ChartPerson`, `ChartMeta.createdBy/updatedBy`, `PutOptions.editor` and `ChartEvent.editor` (scaffold). `findMember` in `accounts/users.ts`, `inTransaction` and `SqlDatabase` in `db/sqlite.ts`, `parseAssistantRecord`.
  - `chartRoutes(store, options)` gains `options.attribution?: Attribution`. Every handler uses `const s = options.attribution && member ? options.attribution.storeFor(store, member.id) : store`, where `member = c.get('member')`.
  - `McpDeps` gains `attribution?: Attribution`. `mcpRoutes` builds `ToolContext.store` the same way from `c.get('member')`, which the guard sets from `resolveAgentToken` for `/mcp`. `AppOptions.mcp`'s `Omit` adds `'attribution'`.
  - `createApp` builds `createAttribution(options.accounts.db, { logger })` in accounts mode and passes it to both.
  - `main.ts`, accounts branch, after the database opens: `prune` with the ids from `store.list({ includeDeleted: true })`. The start-up purge runs before the database opens.
- **Behavior** (`storeFor(inner, memberId)`):
  - **Reads:** `list`, `get`, `getMeta` return the inner results decorated.
  - **Decorating:** read the `chart_author` row and left-join `user` for both ids, in one query for a list.
    - `createdBy` is `{ id, name }` when the row's `createdBy` is non-null. `name` is null when the user row is gone.
    - `updatedBy` is `{ id, name }` only when the row's `updatedAt` equals `meta.updatedAt`. A disk edit or an index rebuild changes `updatedAt`; delete and restore don't.
    - Otherwise both keys are absent, not undefined-valued.
  - **`get`:** returns the member's `chart_assistant` record (parsed, omitted when none) instead of the inner sidecar.
  - **`put`:**
    1. Strip `createdBy` and `updatedBy` from `record.meta`.
    2. `previous = await inner.getMeta(id)`. A deleted chart counts as existing.
    3. `editor = { id: memberId, name: findMember(db, memberId)?.name ?? null }`.
    4. Call `inner.put` with the record minus `assistant` and the options plus `editor`.
    5. A `StaleWriteError` is rethrown as `new StaleWriteError(error.message, current decorated or null, { cause: error })`. A refused put writes no row.
    6. Then, in one `inTransaction`, upsert `chart_author`: `createdBy = memberId` when `previous === null`, else keep the stored value (null when there was no row); `updatedBy = memberId`; `updatedAt = saved.updatedAt`. When `previous === null`, also delete every `chart_assistant` row for the id, since the id may be a purged chart's. When `record.assistant !== undefined`, write (or delete, for null) the member's row.
    7. Return the decorated saved meta.
  - **`getAssistant`, `putAssistant`:** `ChartNotFoundError` when `inner.getMeta(id)` is null; otherwise only the member's row. Records are validated with `parseAssistantRecord` on write. An unreadable stored row is omitted and logged without its contents. The file sidecar `.openstudio/assistant/<id>.json` is neither read nor written in accounts mode.
  - **`delete`, `restore`, `misnamed`:** delegated; errors carrying `current` are decorated.
  - **`purge`:** delegated, then `prune` with the ids from `inner.list({ includeDeleted: true })`. `derivesMeta` matches the inner store.
  - **Events:** the file store's `put` passes `options.editor` to `emit`. The changed event becomes `{ id, revision, change?, editor? }`, and only puts carry `editor`. Delete, restore, disk changes and local mode don't.
  - **Names:** read from `user` at answer time. `chart_author` and `chart_assistant` hold ids only. The session's `member.name` is never used.
- **Test cases** (`apps/api/tests/attribution/`, over `createApp` in accounts mode with `tests/helpers/accounts.ts` (Ada admin, Bea member), a real file store in a temp folder, `ErrorEnvelope.parse` for refusals):
  1. Ada creates a chart (`If-None-Match: *`). The 200 meta, `GET /charts`, `GET /charts/{id}` and `/meta` all equal the same whole meta, with `createdBy` and `updatedBy` `{ id: ada, name: 'Ada' }`.
  2. Bea saves with `If-Match`: `createdBy` is Ada and `updatedBy` is Bea, on all three reads.
  3. `renameMember(bea, 'Bea Lind')`: the next list shows "Bea Lind" without a write. The `chart_author` row (whole row asserted) holds only ids and `updatedAt`.
  4. `removeMember(bea)`: the list shows `updatedBy: { id: bea, name: null }`, and `createdBy` is unchanged.
  5. A chart written through the raw file store before attribution has no `createdBy` or `updatedBy` key. Bea saves it: no `createdBy`, `updatedBy` is Bea.
  6. A disk edit (write the file, `store.changed`) drops `updatedBy` and keeps `createdBy`. The next save by Ada sets `updatedBy` to Ada.
  7. Delete then restore keeps both fields while the revision rises by 2.
  8. An index rebuild (remove `.openstudio/library.json`, reopen the store over the same database) keeps `createdBy` and drops `updatedBy`.
  9. A stale save by Ada after Bea's is a 412 whose `current.updatedBy` is Bea. `errorFor` on that envelope gives a `StaleWriteError` with that current.
  10. MCP with Bea's agent token: `create_chart` sets `createdBy` and `updatedBy` to Bea. `change_chart` sets `updatedBy` to Bea. The events stream frame for the change is exactly `{ id, revision, change: { by, changes }, editor: { id: bea, name: 'Bea' } }`.
  11. A browser PUT's event frame carries `editor` and no `change`. A delete's frame has neither. In local mode, a PUT's frame has no `editor` key.
  12. Assistant records:
      - Ada PUTs a record. Bea's GET is null.
      - Bea PUTs hers; Ada's GET still returns Ada's record (whole record).
      - Bea PUTs null: only Bea's row goes.
      - A record on `PUT /charts/{id}` with `assistant` goes to the member's row.
      - The `.openstudio/assistant` sidecar is not created.
      - An unknown chart is 404 for GET and PUT.
      - Removing Bea deletes her row by cascade.
  13. Re-creating a purged id: an admin purges, then Bea creates the same id. `createdBy` is Bea, and Ada's old assistant row is gone.
  14. An admin `POST /purge` prunes `chart_author` and `chart_assistant` rows of the purged ids (whole tables asserted). `prune` from `main.ts` at start does the same.
  15. `describeChartStore(..., 'derived-meta')` passes over `createAttribution(db).storeFor(fileStore, ada)`.
  16. Local mode: list metas have no attribution keys, and `PUT /charts/{id}/assistant` writes the sidecar as today (existing tests pass unchanged).
  17. A refused put (422 invalid project, 412 stale) writes no `chart_author` row.
- **Entry points:**
  - `chartRoutes`: list, get, meta, put, getAssistant, putAssistant, remove, restore, purge.
  - `mcpRoutes` building `ToolContext.store`, which reaches `saveChart` (`mcp/chart-target.ts`, used by `create_chart` in `chart-tools.ts:132` and `change_chart` in `change-tools.ts:89`) and `readLiveChart`.
  - `DiskStore.put`, `writeRecord` and `emit` in `file-store.ts`.
  - `createApp`, the start-up prune in `main.ts`.
  - Check with `grep -rn "store\.\(put\|putAssistant\|delete\|restore\|purge\)" apps/api/src` that nothing else writes. Today that leaves the `main.ts:368` seed and the `:601` purge, both raw stores with no member.
- **Invalid inputs:** a member id with no user row while writing (editor name null, the write proceeds); a malformed assistant body (400 `invalid_assistant`); an unknown chart id; a chart id that is not `isChartId` (404 as today); a stored `chart_assistant.record` that fails `parseAssistantRecord` (omitted and logged).
- **Mutations:**
  - compare by revision instead of `updatedAt` (case 7 catches it)
  - write the name into `chart_author` (case 3)
  - add a foreign key with cascade on `chart_author` (case 4)
  - record a refused put (case 17)
  - read the shared sidecar in accounts mode (case 12)
  - leave `StaleWriteError.current` undecorated (case 9)
  - set `createdBy` on every save (case 2)
  - keep assistant rows on re-create (case 13)
- **Decisions already made:**
  - ids, not names, are stored; removed members read `name: null`
  - charts written before attribution have no `createdBy`; nobody is guessed
  - the legacy shared sidecar is ignored in accounts mode, not migrated to anyone
  - the file write and the database write are two steps; a database failure after a saved file leaves the chart saved without a row, logged
  - delete and restore are not edits
  - `describeChartStore` gets no third variant: the attributed store runs the derived-meta variant, and the attribution cases live here
- **Out of scope:** client copy and editor state (lane b), Playwright, theme attribution, RFC 15 ownership.
- **Done when:** `bun test apps/api/tests/attribution apps/api/tests/accounts-mode apps/api/tests/member-scope apps/api/tests/routes apps/api/tests/mcp apps/api/tests/file-store apps/api/tests/http-store apps/api/tests/events apps/api/tests/db apps/api/tests/http-contract.test.ts apps/api/tests/local.test.ts` passes, plus `bun run typecheck` and `bun run lint`.
- **Review:** `lane`, because it changes the library-writes invariant on the server.

#### Lane b brief

- **Goal:** the library rows show who created and last edited a chart. An outside change from a member gets an Undo label naming them, and the conflict notice names who saved over the author and when. Local mode, shared-token servers and browser stores show exactly what they show today.
- **Interface:**
  - `ChartPerson` and `ChartMeta.createdBy/updatedBy`; `ChartEvent.editor`, parsed by `readChartEvents` (all scaffold).
  - In `store-words.ts`:
    - `personName(person: ChartPerson): string`: the name, or "a former member" when null.
    - `outsideEditLabel(change?: AgentChange, editor?: ChartPerson): string`
    - `conflictTitle(location: StoreLocation, current: ChartMeta): string`
  - In `library-list.ts`:
    - `editedLabel(updatedAt: number, now: number, updatedBy?: ChartPerson): string`
    - `createdLabel(createdBy?: ChartPerson): string | null`
  - `announceLibraryChange(id, revision, change?, editor?)`; `onLibraryChange(listener(id, revision, change?, editor?))`.
  - `ChartSession.followChanges` observer: `reload(project, change?, editor?)`.
  - `EditorAction` `outsideChartChanged` gains `editor?: ChartPerson`.
- **Behavior:**
  - **Library rows:**
    - `editedLabel` appends ` by <personName>` when `updatedBy` is set, e.g. "Edited 2 minutes ago by Luis Ortega" or "Edited 2 minutes ago by a former member"; without it, today's text exactly.
    - `createdLabel` gives "Created by Dana Reyes", "Created by a former member", or null when absent.
    - `ChartRow` shows the created line as a second caption in the title column, after the type label, only when non-null, and passes `updatedBy` to `editedLabel`. `DamagedRow` does the same with the edited line.
    - Exact placement and truncation follow the approved `LibraryAccount` board, pasted into the dispatch prompt.
  - **Events:**
    - `events-stream.ts` passes `event.editor` to `announceLibraryChange`.
    - `library-events.ts` carries `editor` on the changed message, both locally and over the BroadcastChannel, validated with `isChartPerson`; a malformed one is dropped and the message kept.
    - `chart-session.ts` keeps `outsideEditors: Map<number, ChartPerson>` beside `outsideChanges`. When it reloads, `editor` is the shared person only when every revision in `(revision, chart.revision]` has an editor with one `id`; otherwise undefined. It is cleared where `outsideChanges` is cleared: unsaved edits, reconnect, and seen revisions.
    - `autosave.ts` passes `editor` into `outsideChartChanged`.
  - **Undo label:** `outsideEditLabel` with agent changes and an editor gives `<label> (<by> for <personName>)`. With agent changes only, today's `<label> (<by>)`. With an editor only, `Change by <personName>`. Otherwise `OUTSIDE_EDIT_UNDO`.
  - **Conflict notice:**
    - `conflictTitle` gives `<Person> changed this chart at <time>.` when `location.kind === 'server'` and `current.updatedBy` is set. The first letter is capitalized, so a removed member reads "A former member". The time uses `Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })`, as `EditorNotice`'s `formatEditTime` does. Otherwise it gives `storeWords(location).conflict`.
    - `saveConflicted` puts that sentence in `notice.message`.
    - `ConflictNotice` titles itself `state.notice?.source === 'conflict' ? state.notice.message : storeWords(location).conflict`.
    - No new per-chart state is added: the notice already resets in `chartOpened` (`openedProject`). Say so in the hand-off.
- **Test cases** (web-node, next to the owned files):
  1. `editedLabel` with and without `updatedBy`, and with name null: the existing table plus three rows, whole strings.
  2. `createdLabel`: named, null name, absent.
  3. `outsideEditLabel`: all four branches, whole strings (agent plus editor: "Set title (Claude Code for Bea)").
  4. `conflictTitle`:
     - server with `updatedBy`
     - server with null name ("A former member changed this chart at …")
     - server without `updatedBy` ("This chart was changed by someone else.")
     - folder and browser locations with `updatedBy` set: their own `conflict` sentence, unchanged
  5. `chart-session`, over a memory store and `announceLibraryChange`:
     - two revisions by one editor reload with that editor
     - two editors reload with none
     - a revision with no event reloads with none
     - after `onStoreReconnect` the editor is dropped
  6. `library-events`: an editor survives the BroadcastChannel round trip, and a malformed editor is dropped while the change still arrives.
  7. `events-stream`: a frame with `editor` reaches `onLibraryChange` with it.
  8. Reducer (`state-ui.test.ts`):
     - `outsideChartChanged` with an editor records the label "Change by Bea"
     - `saveConflicted` with a server location and `current.updatedBy` sets the notice message to the named sentence
     - `chartOpened` clears it
- **Entry points:**
  - `ChartRow` and `DamagedRow`, the only `editedLabel` callers.
  - The events stream, BroadcastChannel and local announce paths.
  - `refreshOutside` in `chart-session.ts`.
  - Every `saveConflicted` dispatch (`autosave.ts:37`, `reportSave`, which covers autosave, the leave save and the overwrite path).
  - `ConflictNotice`.
  - The existing `outside-change*.browser.test.tsx` and `live-changes.browser.test.tsx` must pass unchanged, since local mode has no editor.
- **Invalid inputs:** an editor with a non-string id or a numeric name (dropped); `createdBy: { id, name: null }`; `updatedBy` on a folder or browser location (ignored by `conflictTitle`; `editedLabel` still names it, which can't happen outside accounts mode).
- **Mutations:**
  - name the editor when revisions came from two members (case 5)
  - use the live session's name instead of the meta's (L4 rename)
  - show the named sentence for the folder kind (case 4)
  - leave `ConflictNotice` on `storeWords(...).conflict` (L4)
  - drop `editor` on the BroadcastChannel (case 6)
- **Decisions already made:** names come from the server's answer, never from `/me` or the session; "a former member" is lowercase mid-sentence and capitalized at the start; a row with `createdBy` but no `updatedBy` (the file changed outside a member's save) reads "Edited on disk, <relative>" as the `LibraryAccount` board draws it; a row with neither reads as today.
- **Out of scope:** server code (lane a), the landing test file (orchestrator), Playwright, account menu.
- **Done when:**
  - `bun run test -- --project web-node src/library/library-list.test.ts src/charts/store-words.test.ts src/charts/library-events.test.ts src/charts/events-stream.test.ts src/charts/chart-session.test.ts src/editor/state/state-ui.test.ts --maxWorkers=4` passes
  - `bun run test -- --project web-browser src/editor/outside-change.browser.test.tsx src/editor/outside-change-regressions.browser.test.tsx src/editor/live-changes.browser.test.tsx --maxWorkers=4` passes
  - `bun run typecheck` and `bun run lint` pass
  - By-eye checks, which the orchestrator runs at 1280x900 against the landing test's state before merging: a long name in "Edited … by …" wraps or truncates as the board shows, without pushing the actions menu; the created line doesn't change the row height for charts without one.

### Phase 6: themes and workspace settings on the server

Demo: `bun test apps/api/tests/theme-store apps/api/tests/theme-routes apps/api/tests/http-theme-store` green. Then start an accounts-mode server as in phase 2's demo. With Ada's cookie and CSRF value, `curl -X POST --data-binary @font.woff2 .../_studio/v1/theme-assets`, then `PUT .../_studio/v1/themes/herald` with `If-None-Match: *` and `PUT .../_studio/v1/theme-default` `{"id":"herald"}`. Bea's `GET .../_studio/v1/themes` lists Herald, her `GET .../_studio/v1/theme-default` answers `{"id":"herald"}`, and both survive a restart (`themes/herald.theme.json`, `themes/assets/<sha>.woff2` and the `theme.default` setting row are on disk).
Scaffold: 39b33433
Tag: self-hosted-phase-6
Depends on: phase 2

Decisions 2026-12-08 (orchestrator, from the draft's open questions): every member may edit themes and the workspace default (RFC open decision 4); workspace rename goes to phase 9's System page; font assets up to 2 MB are stored as bytes without a server-side WOFF2 check. Phase 10 holds the editor side. Draft checked against the code (theme contract and errors live in `apps/web/src/store/`, `ThemeFormatError extends ProjectFormatError`, `bootstrap.ts` always opens IndexedDB themes).

Phase 6 scaffold (lanes start from it; one Codex scaffold run, since it is mostly moves):

    packages/library/src/theme-types.ts      git mv of apps/web/src/store/theme-types.ts; kind becomes 'indexeddb' | 'memory' | 'file' | 'http'; getDefaultId's doc adds "on a server, the workspace's"
    packages/library/src/theme-errors.ts     git mv of apps/web/src/store/theme-errors.ts; ThemeNotFoundError's message becomes `There is no theme ${id}.`
    packages/library/src/theme-record.ts     pure helpers moved out of open-theme-store.ts and exported: bodyState, themeAssetIds (was assetIds), checkedMeta, incomingMeta, checkRevision, allowWrite, hashAsset (was hash), bodyTime(assets, now), assetTime(id, bodies, previous, now): the clock becomes a parameter
    packages/library/src/memory-theme-store.ts  createMemoryThemeStore moved from open-theme-store.ts (unchanged behavior)
    packages/library/src/memory-theme-store.test.ts  describeThemeStore({ describe, it, expect }, createMemoryThemeStore)
    packages/library/test/describe-theme-store.ts  describeThemeStore(api, make: () => Promise<ThemeStore> | ThemeStore): the 15 shared cases of theme-contract.test.ts, ported without it.each, vi or IndexedDB (cases listed under lane a, test 1)
    apps/web/src/store/open-theme-store.ts   keeps createIndexedDbThemeStore, openThemeStore and THEMES_DB; imports the helpers from @openstudio/library/theme-record
    apps/web/src/store/theme-contract.test.ts  describeThemeStore over IndexedDB, plus its web-only cases (the Date.now-held dedup cases, the seeded damaged/newer listing)
    apps/web (37 import sites)               '../store/theme-types' and '../store/theme-errors' imports rewritten to '@openstudio/library/theme-types' and '/theme-errors'; createMemoryThemeStore imports to '@openstudio/library/memory-theme-store'
    packages/library/src/wire.ts             WireCode gains theme_not_found, stale_theme, theme_not_allowed, theme_asset_missing, invalid_theme; WireError gains `assetIds?: string[]` and `current?: ChartMeta | ThemeMeta | null`; statusFor and errorFor implemented (table below), with wire.test.ts rows
    apps/api/src/schemas/themes.ts           implemented: ThemeMetaSchema ('ThemeMeta'), ThemeRecordSchema ('ThemeRecord'), ThemePutSchema (strict { body: string, updatedAt: finite number }), ThemeDefaultSchema (strict { id: /^[a-z0-9-]{1,100}$/ | null }), ThemeIdParam, ThemeAssetIdParam (/^[a-f0-9]{64}$/)
    apps/api/src/errors.ts                   errorTable rows: theme_not_found 404, theme_asset_missing 404, theme_not_allowed 409, stale_theme 412, invalid_theme 422; ErrorEnvelope's `current` becomes ChartMetaSchema | ThemeMetaSchema, nullable, and it gains `assetIds`; errors.test.ts rows
    apps/api/src/app.ts                      AppOptions gains `themes?: ThemeStore` ("accounts mode serves theme routes over it"); no mounting (lane b)
    apps/api/biome-plugins/boundaries.grit   the node: allow-list gains theme-store/.*; apps/api/tests/boundaries.test.ts gains the probe row
    docs/architecture.md, AGENTS.md          library row names the theme contract; the store-contract invariant adds "every theme store runs describeThemeStore: memory in library Vitest, IndexedDB in web-node, the file store and the HTTP store over createApp in bun test"

Wire mapping (scaffold; statusFor checks these before ProjectFormatError, because ThemeFormatError extends it):

| Error | Status | Code | Extra fields | errorFor rebuilds |
| --- | --- | --- | --- | --- |
| StaleThemeError | 412 (always) | stale_theme | current: ThemeMeta or null | StaleThemeError(message, current) when current is null or a valid ThemeMeta |
| ThemeNotFoundError | 404 | theme_not_found | id | ThemeNotFoundError(id) |
| ThemeAssetMissingError | 404 | theme_asset_missing | assetIds | ThemeAssetMissingError(assetIds) when assetIds is a string array |
| ThemeNotAllowedError | 409 | theme_not_allowed | | ThemeNotAllowedError(message) |
| ThemeFormatError | 422 | invalid_theme | | ThemeFormatError(message) |

Scaffold check: `bun run typecheck`, `bun run lint`, `bun run test -- --project library packages/library/src --maxWorkers=4`, `bun run test -- --project web-node src/store src/themes src/charts/served-regressions.test.ts src/charts/bootstrap.test.ts src/editor/commands/importing.test.ts --maxWorkers=4`, `bun test apps/api/src/errors.test.ts apps/api/tests/boundaries.test.ts apps/api/tests/http-contract.test.ts`.

Landing (after both lanes merge; the orchestrator, because phase 7 lane a owns `main.ts`): wire `main.ts` as lane a's brief describes (create the file theme store in accounts mode, pass it to `createApp`, close it after the server and before the database) with lane a's test case 10 as `apps/api/tests/theme-store/process.test.ts`; and add `apps/api/tests/http-theme-store/file-theme-store.test.ts`. It runs describeThemeStore through createHttpThemeStore over an accounts-mode createApp backed by createFileThemeStore on a temporary folder, like `tests/http-store/file-store.test.ts`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/theme-store/, apps/api/src/accounts/workspace-settings.ts, apps/api/src/file-store/io.ts, apps/api/tests/theme-store/ | contracts, apps/api/src/file-store/file-store.ts | | gpt-6.1-sol | merged | foreman/rfc12-6a | file theme store contract and persistence tests pass |
| b | M | packages/library/src/served-request.ts, packages/library/src/http-store.ts, packages/library/src/http-theme-store.ts, packages/library/src/http-theme-store.test.ts, packages/library/src/http-theme-store-regressions.test.ts, apps/api/src/routes/themes.ts, apps/api/src/app.ts, apps/api/docs/api.md, apps/api/tests/theme-routes/, apps/api/tests/http-theme-store/ | contracts, apps/api/src/routes/charts.ts | | gpt-6.1-sol | merged | foreman/rfc12-6b | theme route and HTTP theme store contract tests pass |

#### Lane a brief

- **Goal:** a theme store over the data folder that passes `describeThemeStore`, a workspace default theme kept in the `setting` table, (the `main.ts` wiring is a landing step).
- **Interface:**
  - New `apps/api/src/theme-store/file-theme-store.ts`:
    - `export interface ThemeDefaults { get(): string | null; set(id: string | null): void }`
    - `export type FileThemeStore = ThemeStore & { kind: 'file'; close(): Promise<void> }`
    - `export async function createFileThemeStore(folder: string, options: { now: () => number; defaults: ThemeDefaults; fs?: FileStoreFs; logger?: Logger }): Promise<FileThemeStore>`
  - Supporting modules:
    - `theme-store/theme-index.ts`: read, write and rebuild `.openstudio/themes.json`.
    - `accounts/workspace-settings.ts`: `defaultThemeId(db: SqlDatabase): string | null` and `setDefaultThemeId(db: SqlDatabase, id: string | null): void`, over `setting` key `'theme.default'`.
  - Uses:
    - `checkedMeta`, `incomingMeta`, `checkRevision`, `allowWrite`, `themeAssetIds`, `bodyTime`, `assetTime` from `@openstudio/library/theme-record`;
    - `atomicWrite`, `readProjectText`, `remove`, `withSpaceError`, `hasCode` from `file-store/io.ts`;
    - `FileStoreFs` from `file-store/file-store.ts`.
  - `io.ts`'s `atomicWrite` widens `text: string` to `text: string | Uint8Array`, with no other change.
- **Behavior:**
  - Layout:
    - `themes/<id>.theme.json` holds the body text exactly as put.
    - `themes/assets/<sha256>.woff2` holds the asset bytes.
    - `.openstudio/themes.json` is `{ version: 1, themes: Record<id, { revision, updatedAt, storedAt, deletedAt? }>, assets: Record<sha256, { addedAt }> }`, parsed with a strict zod schema from `@hono/zod-openapi`.
  - Opening:
    - Creates `themes/`, `themes/assets/` and `.openstudio/tmp/`.
    - If the index is missing or unreadable, rebuilds it from the files: revision 1, `updatedAt` and `storedAt` from each file's mtime, `addedAt` from each asset's mtime.
    - Then deletes unreferenced assets whose `addedAt` is older than `now() - 86_400_000`, as `openThemeStore` does.
    - Every write goes through atomic stage-and-rename.
  - Reads:
    - `list` reads every `themes/*.theme.json` whose name is `<id>.theme.json`, where the id matches `/^[a-z0-9-]+$/`, isn't built in, and has a live index entry. Ids missing from the index get revision 1.
    - Each body is read with `readProjectText` (no symlinks; a symlink is skipped).
    - Meta comes from `checkedMeta`, so a body edited on disk reads with its new name and a broken one reads as `damaged`.
    - The list is sorted by id.
    - `get` does the same for one id and returns null for a malformed id without touching the disk.
  - Writes: `put`, `delete`, `putAsset` and `setDefaultId` run through one in-process queue, so a revision check and its write are atomic.
  - `put`:
    1. `incomingMeta` runs before the queue (`ThemeNotAllowedError`, `ThemeFormatError`).
    2. `checkRevision` runs against the live index entry; a tombstone counts as null.
    3. Missing assets (not in the index or not on disk) give `ThemeAssetMissingError` with exactly those ids, in body order.
    4. The new revision is `(entry?.revision ?? 0) + 1`, and `storedAt` is `bodyTime(assets, now())`.
    5. Write the body, then the index.
    6. Collect the previous body's assets that are unreferenced and whose `addedAt <= previous storedAt`, by removing the file and the index entry.
    7. Return the meta.
  - `delete`:
    1. `allowWrite`.
    2. Not found, or tombstoned: `ThemeNotFoundError`.
    3. `checkRevision`.
    4. Remove the body file and set `deletedAt = now()`, keeping the revision as the floor.
    5. If `defaults.get() === id`, call `defaults.set(null)`.
    6. Collect as `put` does.
  - Assets:
    - `putAsset` hashes the bytes with `node:crypto` `createHash('sha256')`.
    - It writes the file when absent and sets `addedAt = assetTime(id, bodies, previous, now())`.
    - It returns the hex id.
    - `getAsset` returns null for an id that isn't 64 lowercase hex characters, or a missing file; otherwise a `Blob` of the bytes.
  - Defaults: `getDefaultId` and `setDefaultId` delegate to `defaults`, with no check that the id exists (the contract stores any id).
  - Failures:
    - ENOSPC and EDQUOT become `StoreFullError` through `withSpaceError`.
    - Other filesystem errors propagate; the route answers 500 and the client sees `StoreUnavailableError`.
  - `close()` waits for the queue.
  - `main.ts`, in accounts mode only: after `openAccountsDatabase`, create `createFileThemeStore(folder, { now: Date.now, defaults: { get: () => defaultThemeId(db), set: (id) => setDefaultThemeId(db, id) }, logger })`, pass it as `createApp({ ..., themes })`, and close it on shutdown after the server closes and before `db.close()`. Local and shared-token starts create no `themes/` folder.
- **Test cases** (in `apps/api/tests/theme-store/`, with real temporary folders removed in finalizers):
  1. `describeThemeStore({ describe, it, expect }, () => createFileThemeStore(tmp, { now: Date.now, defaults: <in-memory pair> }))` passes. The cases:
     - reads and lists a new theme at revision 1, and an accepted edit advances it;
     - stale puts and deletes carry the current metadata;
     - missing deletes, and puts expecting an existing revision;
     - each `BUILT_IN_IDS` id is refused;
     - assets are addressed by SHA-256 (`'abc'` gives `ba7816bf...15ad`);
     - pending uploads are kept, and only references dropped by the changed theme are collected;
     - the revision floor survives a delete and a recreate;
     - names are derived from the body;
     - a write whose meta id differs from the body id is refused;
     - mutating a stale-write error changes nothing stored;
     - the default is stored and cleared independently of themes;
     - the three invalid bodies are refused;
     - missing font assets are refused (whole error asserted);
     - a deleted default is cleared and another theme's default kept;
     - inputs and returned values are isolated from stored metadata.
  2. Persistence across a reopen. Put Herald with one asset, put Ledger, delete Ledger, set the default to `herald` through `defaultThemeId`/`setDefaultThemeId` over a real migrated `bun:sqlite` `:memory:` database, close and reopen on the same folder. `list`, `get('herald')`, `getAsset(<id>)` bytes and `getDefaultId()` all come back equal (whole values asserted). `put(ledger, { expectedRevision: null })` gives revision 2, proving the floor survived.
  3. The index is rebuilt. Delete `.openstudio/themes.json` (then, in a second case, write `{broken`) and reopen. `list` returns each theme at revision 1 with `updatedAt` equal to the file's mtime. Assets are still readable, and a put expecting revision 1 succeeds.
  4. A disk edit is seen. Rewrite `themes/herald.theme.json` with a new name and `get` returns it with the derived name. Write `{broken` and `list` shows it as `damaged`. Write `{"version":2}` and it shows as `newer`.
  5. Strays are ignored: `themes/notes.txt`, `themes/Bad Name.theme.json`, `themes/clarity.theme.json`, and a symlink `themes/linked.theme.json` pointing outside the folder. `list` returns only the real themes.
  6. ENOSPC through an `fs` seam (follow `tests/file-store/fs-seam.ts`) on the body write throws `StoreFullError`. The earlier record, the index bytes and `getAsset` are unchanged, and no file is left in `.openstudio/tmp`.
  7. Two concurrent `put(record, { expectedRevision: 1 })` calls: exactly one resolves at revision 2 and the other rejects with `StaleThemeError` whose `current` is that revision-2 meta.
  8. The open-time sweep, with `now` injected. An unreferenced asset 25 hours old is removed, one an hour old is kept, and a referenced one 25 hours old is kept.
  9. `defaultThemeId` and `setDefaultThemeId`: null at first; `'broadsheet'` then reads back; `null` deletes the row. The whole `setting` table is asserted, with `workspace.name` untouched.
  10. Process: `bun src/main.ts local <tmp>` with `OPENSTUDIO_ACCOUNTS=1`, a secret and `--public-url http://127.0.0.1:<port>`, following `tests/accounts-config/` and `tests/helpers/process.ts`. Assert `themes/` and `themes/assets/` exist after start and that SIGTERM exits 0. The same start without accounts creates no `themes/`.
  11. `atomicWrite` with a `Uint8Array` writes those exact bytes (one row in `file-theme-store-regressions.test.ts` or a new test file in the owned directory).
- **Entry points:** every `ThemeStore` method on the file store; `createFileThemeStore`'s open path (rebuild, sweep); `main.ts`'s accounts branch and shutdown path; `atomicWrite`'s callers in `file-store/` (they keep passing strings).
- **Invalid inputs:**
  - ids such as `../x`, `A`, an empty string, 300 characters, or `clarity` (built in);
  - a body with a different id;
  - a `version: 2` body;
  - asset ids that aren't hex, or are 63 characters;
  - a corrupt index, or one with unknown keys or negative revisions (rebuild);
  - a theme file that is a symlink;
  - ENOSPC.
- **Mutations:**
  - forget the tombstone, so recreating restarts at revision 1;
  - collect an asset another theme still references;
  - read the body with symlinks followed;
  - check the revision outside the queue (case 7 catches it);
  - leave the default set after deleting that theme.
- **Decisions already made:**
  - files plus a rebuildable index, with no theme data in SQLite except the default;
  - revision floors are lost on an index rebuild (as for charts' remembered removals);
  - the caller's `updatedAt` is kept, because the contract asserts it;
  - no file watcher for themes;
  - every member may edit themes and the default (Open decision 4; see the report's open decision 1).
- **Out of scope:** HTTP routes and the client (lane b); MCP; theme events between members; local and shared-token modes; workspace rename.
- **Done when:** `bun test apps/api/tests/theme-store apps/api/tests/file-store apps/api/tests/accounts-config apps/api/tests/cli.test.ts` passes, plus `bun run typecheck` and `bun run lint`.

#### Lane b brief

- **Goal:** accounts mode serves `/_studio/v1/themes`, `/theme-default` and `/theme-assets` over `AppOptions.themes`, and `createHttpThemeStore` implements `ThemeStore` over them, sharing the chart store's request path (CSRF refresh, `SignedOutError`, `ForbiddenError`).
- **Interface:**
  - `themeRoutes(store: ThemeStore): OpenAPIHono<AppEnv>` in `apps/api/src/routes/themes.ts`. Each route is a `createRoute` with the scaffold's schemas and is registered with `.openapi`.
  - `app.ts` mounts it with `app.route('/_studio/v1', themeRoutes(options.themes))`, only when `options.mode === 'accounts' && options.themes`.
  - `packages/library/src/served-request.ts`: `createServedRequest(base: string, options: { fetch: typeof fetch; token: StoreToken }): { request(path: string, init?: RequestInit): Promise<Response>; readJson<T>(response: Response): Promise<T> }`. This is `checkAccess`, `request` and `readJson` moved out of `http-store.ts` unchanged; `createHttpStore` uses it.
  - `packages/library/src/http-theme-store.ts`: `createHttpThemeStore(base: string, options: { fetch: typeof fetch; token: StoreToken }): ThemeStore & { kind: 'http' }`.
  - `library-boundary.test.ts` forbids the text `fetch(`, so call through an alias as `http-store.ts` does (`const send = options.fetch`).
- **Behavior:**
  - Routes. All are behind the accounts guard, so non-GET requests need the CSRF header. Errors are thrown and mapped by `statusFor`.
    - `GET /themes` (`listThemes`) returns 200 `{ themes: ThemeRecord[] }`.
    - `GET /themes/{id}` (`getTheme`) returns 200 `ThemeRecord`, or 404 `theme_not_found`. An id not matching `/^[a-z0-9-]{1,100}$/` answers 404 `theme_not_found` before any store access, on every `{id}` route.
    - `PUT /themes/{id}` (`putTheme`) takes a JSON `ThemePutSchema` body and calls `store.put({ meta: { id, name: id, revision: 0, updatedAt, status: 'ok', assetIds: [], editable: true }, body }, { expectedRevision })`. The headers set the expected revision:
      - `If-None-Match: *` means `null`;
      - `If-Match: "<n>"` (n a non-negative integer) means `n`;
      - neither header means `undefined`, an unconditional write;
      - both headers, or a malformed one, is 400 `bad_request` (`BadRequestError`).

      It returns 200 `ThemeMeta`. Declared errors: 400, 404 (`theme_not_found`, `theme_asset_missing`), 409 `theme_not_allowed`, 412 `stale_theme`, 415, 422 `invalid_theme`, 507.
    - `DELETE /themes/{id}` (`deleteTheme`) takes an optional `If-Match: "<n>"` and returns 204. Errors: 404, 409, 412, 507.
    - `GET /theme-default` (`getThemeDefault`) returns 200 `{ id }`.
    - `PUT /theme-default` (`putThemeDefault`) takes a `ThemeDefaultSchema` body and returns 204.
    - `POST /theme-assets` (`putThemeAsset`) takes an `application/octet-stream` body, read with `c.req.arrayBuffer()` (zod-openapi validates no binary body). An empty body is 400 `bad_request`. Over `MAX_FONT_BYTES` (`@openstudio/core/theme/files`) it throws `ImportRefusedError('This font is over 2 MB. Choose a file of 2 MB or less.')` (413). Otherwise it returns 200 `{ id }`.
    - `GET /theme-assets/{id}` (`getThemeAsset`): an id that isn't 64-hex, or a missing asset, throws `ThemeAssetMissingError([id])` (404). Otherwise 200 with the bytes, `Content-Type: application/octet-stream` and `Cache-Control: private, max-age=31536000, immutable`.
  - Client:
    - `list` returns `{ themes }`; a malformed page is `StoreUnavailableError('OpenStudio could not read the theme list. Reload the page and try again.')`.
    - `get` maps `ThemeNotFoundError` to null.
    - `put` serializes `{ body, updatedAt }` from `structuredClone(record)` synchronously, before its first await. Headers: `null` sends `If-None-Match: *`, a number sends `If-Match: "<n>"`, `undefined` sends none.
    - `delete` sends `If-Match` only when `expectedRevision` is given.
    - `putAsset` POSTs the Blob with `Content-Type: application/octet-stream` and returns `id`.
    - `getAsset` returns `await response.blob()`, or null on `ThemeAssetMissingError`.
    - `getDefaultId` and `setDefaultId` use `/theme-default`.
    - Every refusal is `errorFor`'s typed error, through the shared request path.
  - `apps/api/docs/api.md` gains a "Theme operations" table in the style of "Chart operations".
- **Test cases:**
  1. `apps/api/tests/http-theme-store/contract.test.ts` runs `describeThemeStore` with `createHttpThemeStore(deps.site.origin, { fetch, token })`. Here `fetch` calls `app.request(url, init)` with Ada's cookie and the site Host added. The app is an accounts-mode `createApp` with `themes: createMemoryThemeStore()`, `accountsDeps()` + `setUp` + `signIn` from `tests/helpers/accounts.ts`, and `token` returning her CSRF value.
  2. In `apps/api/tests/theme-routes/`, for each route: success with its exact status and whole body; each declared error status with `ErrorEnvelope.parse` and the exact code, message, `id`, `current` or `assetIds`; an unknown body key (400); a malformed path id (404 before the store: assert with a store object whose methods throw if called). This follows `apps/api/docs/testing.md`.
  3. Preconditions: `If-Match: "0"` on a missing theme is 412 with `current: null`; `If-None-Match: *` on an existing theme is 412 with its meta; both headers is 400; `If-Match: "x"` is 400; no header overwrites.
  4. Assets: the POST answers the SHA-256 of the bytes; the GET returns the exact bytes with the content type and cache headers; `MAX_FONT_BYTES + 1` bytes is 413; an empty body is 400; `GET /theme-assets/abc` is 404 `theme_asset_missing` with `assetIds: ['abc']`.
  5. Guard: no cookie is 401 `signed_out` on `GET /themes`; a PUT without CSRF is 403 `csrf`; Bea (member) can put a theme and set the default, and Ada reads both.
  6. Local mode (`testApp()`) answers 404 for `/_studio/v1/themes`, and `/openapi.json` in accounts mode lists all eight operation ids.
  7. `http-theme-store.test.ts` (library Vitest, fake fetch, the requests it received asserted in order):
     - a 403 `{ error: { code: 'csrf' } }` on `put` refreshes and retries once;
     - a 401 throws `SignedOutError`;
     - a non-JSON list body throws `StoreUnavailableError` with the sentence above;
     - `put` sends no precondition header for `undefined`;
     - mutating the input after calling `put` doesn't change the request body.
  8. The existing `packages/library/src/http-store.test.ts`, `served-regressions.test.ts` and `apps/api/tests/http-store/*` pass unchanged after the extraction.
- **Entry points:** every route above; `createApp`'s accounts branch (mounting, middleware order unchanged); `createHttpStore` (now through `createServedRequest`); every `createHttpThemeStore` method.
- **Invalid inputs:** path ids `CLARITY`, `a b`, 101 characters and `..`; `updatedAt` given as `"1"` or `NaN`; an extra body key; a missing body; `{ "id": "Bad" }` on `/theme-default`; asset ids that aren't hex; If-Match values `*`, `"-1"`, `"1.5"`; a non-JSON 403.
- **Mutations:**
  - map `ThemeNotAllowedError` to 403 (the csrf retry loop catches it);
  - let `statusFor` see `ThemeFormatError` as `ProjectFormatError`;
  - send `If-Match: *` for `undefined`;
  - read the path id after the store call;
  - serialize the body after an await (the isolation contract case catches it).
- **Decisions already made:**
  - theme routes in accounts mode only;
  - any bytes up to 2 MB are accepted as an asset (the contract stores arbitrary blobs; `uploadFont` checks WOFF2 in the editor);
  - `StaleThemeError` is always 412.
- **Out of scope:** the file store (lane a); the editor's bootstrap and UI (phase 10); MCP.
- **Done when:** `bun test apps/api/tests/theme-routes apps/api/tests/http-theme-store apps/api/tests/http-store apps/api/tests/http-contract.test.ts apps/api/tests/accounts-mode` and `bun run test -- --project library packages/library/src --maxWorkers=4` pass, plus `bun run typecheck` and `bun run lint`.
- **Review:** `lane`, because it adds routes behind the authentication boundary.

### Phase 7: running it


Demo: with `OPENSTUDIO_ACCOUNTS=1` on `/tmp/os`, Ada (admin) calls `GET /_studio/v1/admin/system` and sees the version, the configured and current URLs, storage used and free, and no last backup. `POST /_studio/v1/backups` writes `/tmp/os/backups/<stamp>/` while a chart save is in flight. `bun apps/api/src/main.ts backup /tmp/os` from a second shell makes a second snapshot through the running server. `openstudio restore /tmp/os/backups/<stamp> /tmp/os2`, then starting on `/tmp/os2`, signs Ada in with the same password and lists the same charts. The Docker suite starts the built image in accounts mode, upgrades a 0.1.0 folder, and reports the image size and idle memory.
Scaffold: d3a15f63
Tag: self-hosted-phase-7
Depends on: phase 2

Decisions 2026-12-08 (orchestrator, from the draft's open questions): lane c starts after phase 4 merges so the docs describe the real invite and token screens; live backup only in accounts mode; idle memory is printed and reported, not asserted, until a first measured number sets the budget (Follow-ups); image budget 320,000,000 bytes; backup before setup answers 503. Draft checked against the code: Dockerfile at the repo root, per-chart queues only in the file store, `statfs` under Bun, stale accounts wording in docker.mdx and compare.mdx, `ghcr.io/steamfield/openstudio:0.1.0` pullable anonymously.


Phase 7 scaffold (lanes start from it):

    apps/api/src/backup-format.ts   implemented. BACKUP_FORMAT = 1; MANIFEST_FILE = 'backup.json';
                                    COPIED_ROOTS = ['charts', 'themes', '.openstudio'] (themes/ only when present);
                                    EXCLUDED_STATE = ['server.db', 'server.db-wal', 'server.db-shm', 'token', 'setup-code',
                                      'backup-key', 'lock', 'logs', 'tmp'] (names directly under .openstudio/);
                                    snapshotName(now: number): string   UTC 'YYYY-MM-DDTHH-MM-SSZ', e.g. '2026-12-08T14-03-22Z';
                                    SNAPSHOT_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z(-\d+)?$/;
                                    BackupManifest = { format: 1, app: string, schema: number | null, createdAt: number,
                                      charts: number, deleted: number, files: number, bytes: number } (zod, strict);
                                    readManifest(snapshot: string): Promise<BackupManifest | null>   null for missing or invalid;
                                    lastBackup(directory: string): Promise<(BackupManifest & { name: string; path: string }) | null>
                                      newest SNAPSHOT_NAME entry whose manifest reads; ignores '.<name>.partial' and anything else;
                                    backupDirectory(folder: string, setting: string | undefined): string   setting or <folder>/backups;
                                    BackupKeyFile = { url: string; origin: string; key: string }; backupKeyPath(folder) = <folder>/.openstudio/backup-key
    apps/api/src/backup.ts          stub. interface Holdable { hold<T>(work: () => Promise<T>): Promise<T> }
                                    interface Backups { readonly directory: string; take(): Promise<BackupManifest & { name: string; path: string }> }
                                    createBackups(options: { folder: string; directory: string; db: SqlDatabase | null;
                                      store: Holdable | null; now: () => number; version: string; fs?: BackupFs; logger?: Logger }): Backups
                                    restoreSnapshot(snapshot: string, folder: string, options: { knownSchema: number; fs?: BackupFs }):
                                      Promise<BackupManifest>
                                    class BackupRunningError (message 'A backup is already running. Wait for it to finish.')
                                    class BackupFailedError(directory, { cause }) (message `Cannot write the backup to ${directory}. Check that the folder exists and OpenStudio can write to it.`)
                                    class RestoreRefusedError(message)
                                    full disk: StoreFullError(`There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`)
    apps/api/src/backup-command.ts  stub. runBackupCommand(argv: string[], env: Record<string, string | undefined>, io: CommandIo): Promise<number>
                                    CommandIo = { stdout(line: string): void; stderr(line: string): void;
                                      openDatabase(path: string): (SqlDatabase & { close(): void }) | null   null when the file is missing;
                                      hostname: string; pid: number; isRunning(pid: number): boolean; fetch: typeof fetch; now(): number }
    apps/api/src/file-store/file-store.ts  FileStore gains hold<T>(work: () => Promise<T>): Promise<T> (throws 'not implemented')
    apps/api/src/system.ts          SystemDeps = { startedAt: number; rssBytes(): number; diskSpace(path: string): Promise<DiskSpace | null> };
                                    DiskSpace = { totalBytes: number; freeBytes: number };
                                    readDiskSpace(path): Promise<DiskSpace | null>   implemented with node:fs/promises statfs
                                      (bavail * bsize free, blocks * bsize total), null on any error;
                                    storageWarning(space: DiskSpace | null): 'low' | null   implemented: 'low' when
                                      (total - free) / total >= 0.9, else null (null for null or total 0);
                                    folderBytes(folder: string, exclude: string[]): Promise<number>   stub
    apps/api/src/schemas/system.ts  implemented zod schemas: Backup (BackupManifest & { name, path }), SystemStatus = {
                                      version: string,
                                      url: { configured: string, current: string },
                                      storage: { folder: string, usedBytes: number, disk: DiskSpace | null, warning: 'low' | null },
                                      backups: { directory: string, command: string, last: Backup | null },
                                      database: { schema: number, bytes: number },
                                      process: { startedAt: number, rssBytes: number } }
    apps/api/src/routes/system.ts   createRoute declared: GET /admin/system (operationId systemStatus; 200 SystemStatus, 400, 401, 403, 500, 503);
                                    systemRoutes(deps: { accounts: AccountsDeps; operations: OperationsDeps; folder: string;
                                      folderLabel?: string; version: string }) handler stub
    apps/api/src/routes/backups.ts  createRoute declared: POST /backups (operationId takeBackup; 201 Backup, 401, 403, 409, 500, 503, 507);
                                    backupRoutes(backups: Backups) handler stub
    apps/api/src/app.ts             AppOptions gains operations?: OperationsDeps = { system: SystemDeps; backups?: Backups;
                                      backupDirectory: string; docker: boolean }; accounts mode mounts systemRoutes when operations
                                      is set and backupRoutes when operations.backups is set, both under /_studio/v1; the
                                      non-accounts member middleware also sets backupKey false
    apps/api/src/router.ts          AppEnv Variables gain backupKey: boolean
    apps/api/src/accounts/deps.ts   AccountsDeps gains backupKey?: string
    apps/api/src/accounts/guard.ts  sets backupKey false beside member and session (lane a adds the key branch)
    apps/api/src/errors.ts          rows: backup_running 409 'A backup is already running. Wait for it to finish.',
                                    backup_failed 500 'The backup could not be written.'
    apps/api/src/accounts/http-errors.ts  accountFailure maps BackupRunningError -> backup_running and
                                    BackupFailedError -> backup_failed, each with its own message
    apps/api/src/main.ts            LocalArgs gains backupDir?: string from OPENSTUDIO_BACKUP_DIR; refusals (UsageError):
                                      not absolute 'Set OPENSTUDIO_BACKUP_DIR to an absolute path.';
                                      inside <folder>/charts or <folder>/.openstudio 'Choose an OPENSTUDIO_BACKUP_DIR outside the charts and .openstudio folders.';
                                    run(): argv[0] 'backup' or 'restore' -> process.exitCode = await runBackupCommand(argv, env, io)
                                      (io built from process, bun:sqlite Database opened { strict: true } with busy_timeout 5000, fetch);
                                    accounts mode passes operations = { system: { startedAt: Date.now(), rssBytes: () =>
                                      process.memoryUsage().rss, diskSpace: readDiskSpace }, backups: createBackups({ folder, directory,
                                      db, store, now: Date.now, version: APP_VERSION, logger }), backupDirectory, docker };
                                    logs warn 'disk almost full' { usedFraction } at start and on each daily purge tick when
                                      storageWarning(await readDiskSpace(folder)) is 'low'
    apps/api/biome-plugins/boundaries.grit  node: list gains backup.ts, backup-format.ts, backup-command.ts, system.ts
    apps/api/tests/boundaries.test.ts       permitted node: probes for those four files
    apps/api/tests/accounts-mode/openapi.test.ts  expected paths gain '/_studio/v1/admin/system': { get: [...] } and
                                    '/_studio/v1/backups': { post: [...] } with the status lists above
    AGENTS.md                       Commands row for test:docker: "Builds and runs the image, and pulls the 0.1.0 image for the
                                    upgrade case; needs Docker (`ensure-docker`) and network; outside the gate"

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/backup.ts, apps/api/src/backup-command.ts, apps/api/src/file-store/file-store.ts, apps/api/src/routes/backups.ts, apps/api/src/accounts/guard.ts, apps/api/src/main.ts, apps/api/tests/backup/, apps/api/tests/docker/backup.test.ts, apps/api/tests/release/backup.test.ts | contracts, apps/api/src/file-store/io.ts, apps/api/tests/file-store/fs-seam.ts | | gpt-6.1-sol | merged | foreman/rfc12-7a | backup tests pass |
| b | M | apps/api/src/system.ts, apps/api/src/routes/system.ts, apps/api/tests/system/, apps/api/tests/docker/accounts.test.ts, .github/workflows/docker.yml | contracts, apps/api/src/routes/admin.ts, apps/api/tests/docker/public.test.ts | | gpt-6.1-sol | merged | foreman/rfc12-7b | system tests pass |
| c | M | apps/site/src/content/docs/self-hosting/docker.mdx, apps/site/src/content/docs/self-hosting/back-up-and-upgrade.mdx, apps/site/src/content/docs/choose-how-to-run/compare.mdx, apps/site/src/content/docs/configuration/reference.mdx, apps/site/src/content/docs/configuration/troubleshooting.mdx, docs/agents.md, docs/local-mode.md, docs/testing.md, deploy/compose.yaml, apps/api/tests/docs-flags.test.ts | contracts, apps/api/tests/publish-config.test.ts | | gpt-6.1-terra | merged | foreman/rfc12-7c | docs checks pass |

#### Lane a brief

- Goal: a consistent snapshot of a running server, by a request or by the `openstudio backup` command, and `openstudio restore` into an empty folder. Every signature, sentence and file name comes from the scaffold (`backup-format.ts`, `backup.ts`, `backup-command.ts`, `routes/backups.ts`). Implement them without changing a signature, an error class or a message.
- Interface: the scaffold stubs. `FileStore.hold` (stub in `file-store.ts`). `SqlDatabase` and `schemaVersion` from `db/`. `MIGRATIONS.length` is the known schema. `takeFolderLock` and `FolderLockedError` come from `file-store/folder-lock.ts`. `StoreFullError` comes from `@openstudio/library/errors` and reaches 507 `insufficient_storage` through `statusFor`. `BackupFs` follows `FileStoreFs` (`mkdir`, `readdir`, `lstat`, `copyFile`, `rename`, `rm`, `writeFile`, `readFile`, `chmod`), so tests can inject ENOSPC the way `tests/file-store/fs-seam.ts` does.
- Behavior:
  - `FileStore.hold(work)`: waits for every chart queue in flight and the pending index write. Any `queued` call made during the hold, including the watcher's `changed`, runs after `work` settles. Reads are not held. A failed `work` still releases the hold and rethrows. A hold after `close` runs `work` at once.
  - `Backups.take()`: while a take is in flight, a second call throws `BackupRunningError`. The name is `snapshotName(now())`; if that folder exists, add `-2`, `-3` and so on. The steps, in order:
    1. Create `<directory>/.<name>.partial/`.
    2. Inside `store.hold` (or directly when `store` is null): when `db` is set, `db.prepare('VACUUM INTO ?').run('<partial>/.openstudio/server.db')`.
    3. Copy the `COPIED_ROOTS` that exist, recursively, skipping `EXCLUDED_STATE` names under `.openstudio/`, symlinks (never followed), and the backup directory itself when it sits inside the folder.
    4. Write `backup.json` with the manifest: `schema` is `schemaVersion(db)` or null; `charts` counts `charts/*.studio.json`; `deleted` counts `.openstudio/trash/*.studio.json`; `files` and `bytes` cover everything written, the manifest excepted.
    5. Rename the partial folder to `<name>` and log info `backup taken` with `{ name, charts, bytes }`.
  - On any failure, `take` removes the partial folder. ENOSPC or EDQUOT throws the scaffold's `StoreFullError` sentence; any other filesystem error throws `BackupFailedError(directory, { cause })`. The directory is created when missing.
  - `restoreSnapshot(snapshot, folder, { knownSchema })`, refusals in this order (each a `RestoreRefusedError`):
    - `readManifest` is null: `${snapshot} is not an OpenStudio backup. Choose a folder inside backups/ that holds backup.json.`
    - `manifest.schema > knownSchema`: `This backup was made by a newer OpenStudio. Update this install, then restore it.`
    - `folder` exists and isn't empty: `Restore into a new or empty folder. ${folder} already has files.`
    - Otherwise: create the folder, copy everything except `backup.json` with no symlinks, and return the manifest. On failure, remove what was copied and rethrow, mapped as in take.
  - The key branch in `accountsGuard`: it runs after the setup check (so 503 before setup) and before the session lookup. It applies to `POST /_studio/v1/backups` with `Authorization: Bearer <value>`. When `deps.backupKey` is set and SHA-256 digests match under `timingSafeEqual`, it sets `backupKey` true and `member` null, then calls `next()`. Anything else on that path with a bearer is 401 `signed_out`. The key never authenticates any other path or method.
  - `backupRoutes`: the handler refuses with `ForbiddenError('Only admins can take backups.')` unless `c.get('backupKey')` is true or the member's role is `admin`. It answers 201 with `take()`'s result.
  - `main.ts`, accounts mode: after `startServer`, write `.openstudio/backup-key` (mode 0600) as JSON `{ url: 'http://127.0.0.1:<bound port>', origin: site.origin, key }` with `key` = 32 random bytes as hex. Put the key into the redaction `secrets` and into `AccountsDeps.backupKey`. Remove the file on shutdown before releasing the lock, and on start-up failure. No key file outside accounts mode.
  - `runBackupCommand`:
    - `backup [folder]` (folder as `local` resolves it):
      - Try `takeFolderLock`. When it succeeds, take the backup directly with `io.openDatabase(<folder>/.openstudio/server.db)` and no store, then release the lock and close the database.
      - On `FolderLockedError`, read the key file. When it's missing: `The server using ${folder} doesn't take backups while it runs. Stop it, then run openstudio backup again.` Otherwise `POST <url>/_studio/v1/backups` with the bearer and `Origin`. A network failure gives `Could not reach the server using ${folder} at ${url}. Check that it is running, or stop it and run openstudio backup again.`; an envelope gives its message.
      - Success prints `Backed up <n> chart(s) to <path>`, then `Restore it with: openstudio restore <path> <empty folder>`, and returns 0.
      - The direct path uses `backupDirectory(folder, env.OPENSTUDIO_BACKUP_DIR)` with main's two refusals. Through the server, the server's setting wins.
    - `restore <snapshot> <folder>`: prints `Restored <n> chart(s) to <folder>` and `Start it with: openstudio local <folder>`.
    - Wrong arguments: `Use openstudio backup [folder].` and `Use openstudio restore <backup folder> <new folder>.`
    - Every refusal is one stderr line and returns 1.
- Test cases (`apps/api/tests/backup/`, one file per area; real file store on temp folders, real `bun:sqlite`, `tests/helpers/accounts.ts` for members):
  1. Layout. The folder holds two charts, one deleted chart, an assistant sidecar, `token`, `setup-code`, `backup-key`, `lock`, `logs/server.log`, a `tmp/` file, `themes/t.theme.json`, a stray `notes.txt` at the root, a symlink in `charts/`, and an earlier `backups/<old>/`. The snapshot's sorted file list equals the expected list exactly.
  2. The snapshot's `.openstudio/server.db` opens. `user_version` and the whole `user`, `account`, `setting` and `agent_token` tables equal the live ones. There are no `-wal` or `-shm` files.
  3. The whole manifest object is asserted (fixed `now`, known file sizes).
  4. Consistency under writes. Start ten puts and one delete, then `take()`, then ten more puts. Every put started before `take()` is in the snapshot at its new revision. No later put is in it, and each later put resolves only after `take()` does (recorded order). Every id is in exactly one of `charts/` and `.openstudio/trash/`.
  5. `hold`: work queued before the hold finishes first; a put during the hold waits; a failing hold releases (the next put succeeds) and rethrows.
  6. Two concurrent takes: the second throws `BackupRunningError`. Afterwards a take works, and two takes in one second are named `<stamp>` and `<stamp>-2`.
  7. ENOSPC injected on the third copy gives `StoreFullError` with the sentence, and no `.partial` folder remains. EACCES gives `BackupFailedError` with its sentence and no partial.
  8. Round trip (the RFC's case): save, delete and restore charts while backups run. `restoreSnapshot` into a new folder; `createFileStore` there lists the same metas. `createApp` in accounts mode over the restored database signs Ada in with `PASSWORD` and lists the same members.
  9. Restore refusals, each with its sentence: a folder without `backup.json`, a manifest with `format: 2`, a `.partial` folder, `schema` one past `MIGRATIONS.length`, a non-empty target. `backup.json` is not copied, and no symlink is created.
  10. Route through `createApp`:
      - an admin session with CSRF gets 201, whole body parsed with the scaffold's `Backup` schema
      - a member gets 403 `forbidden` 'Only admins can take backups.'
      - an admin without CSRF gets 403 `csrf`
      - the right key with Origin gets 201; a wrong key gets 401 `signed_out`
      - the right key on `GET /_studio/v1/charts` and on `PUT /_studio/v1/charts/x` gets 401 (the key is not a session)
      - two parallel posts give one 201 and one 409 `backup_running`
      - before setup, 503 `setup_required`
  11. CLI direct path on a stopped accounts folder: exit 0, exact stdout lines, the snapshot holds `server.db`. A folder without `server.db` gives `schema: null`.
  12. CLI against a running accounts server (`bun src/main.ts local <tmp> --public-url http://127.0.0.1:<port> --no-open`, following `tests/accounts-config/process.test.ts`):
      - `backup-key` exists with mode 0600 and the expected `url` and `origin`
      - `bun src/main.ts backup <tmp>` exits 0, and the server log has `backup taken`
      - the key never appears in `server.log`
      - after SIGTERM the key file is gone
  13. CLI against a running local-mode server: the "doesn't take backups" sentence, exit 1. `OPENSTUDIO_BACKUP_DIR=relative` and a path inside `charts/` give their UsageErrors.
  14. Docker, outside the gate (`tests/docker/backup.test.ts`, boundary: the container's exec and bind mount):
      - an accounts container gets set up and a chart is put
      - `docker exec <c> bun /app/main.js backup /data` exits 0, and the host gets `backups/<name>/` owned by the caller's uid
      - `docker run --rm … restore /data/backups/<name> /restored` onto a second mount, then a new container on it: Ada signs in and the chart is listed at its revision
  15. Release, outside the gate (`tests/release/backup.test.ts`, boundary: the compiled binary's bundled SQLite; build as `distribution.test.ts` does): the binary's `backup <folder>` on a stopped accounts folder writes a snapshot whose `server.db` opens.
- Entry points: `createBackups`, `restoreSnapshot`, `FileStore.queued`, `changed`, `close`, `hold`, `accountsGuard`, `backupRoutes`, `run()`, `main()`'s start, shutdown and start-failure paths, `runBackupCommand`.
- Invalid inputs: a backup directory that is a file; a destination inside the folder; a snapshot path that is a file; a manifest with extra keys (strict: invalid); `restore` with one argument; `backup` with two folders; a key file with malformed JSON (treated as missing); a bearer of the wrong length.
- Mutations to catch:
  - copy charts outside `hold`
  - copy the live `server.db` instead of `VACUUM INTO`
  - follow symlinks
  - leave the partial folder after a failure
  - accept the key on any `/_studio` path
  - write the key file in local mode
  - restore into a non-empty folder
- Decisions already made:
  - Snapshots are plain folders that mirror the data folder; no archive.
  - Live backups only in accounts mode.
  - The key lives only in a 0600 file, for the server's lifetime.
  - The token, setup code, logs and lock are never in a snapshot.
  - `OPENSTUDIO_SECRET` is not in the snapshot; keep it with the backup.
  - The 30-day trash is included.
- Out of scope: the System route (lane b), docs (lane c), scheduled backups, retention or rotation of old snapshots, the browser's "Back up all" zip.
- Done when: `bun test apps/api/tests/backup apps/api/tests/file-store apps/api/tests/accounts-mode apps/api/tests/accounts-config apps/api/tests/cli.test.ts apps/api/tests/boundaries.test.ts` passes, plus `bun run typecheck` and `bun run lint`. Outside the gate: `bun test apps/api/tests/docker/backup.test.ts` after `ensure-docker`, and `bun test apps/api/tests/release/backup.test.ts`.
- Review: `lane`, because the guard is the authentication boundary.

#### Lane b brief

- Goal: `GET /_studio/v1/admin/system` answers an admin with the facts the System board will show. The Docker suite proves accounts mode in the real image, the upgrade from the 0.1.0 image, the image-size budget and the idle-memory budget.
- Interface: `systemRoutes` (scaffold-declared route; implement the handler), the `SystemStatus` schema, `SystemDeps`, `readDiskSpace`, `storageWarning`, `folderBytes` (stub, implement), `lastBackup`, `schemaVersion`. `OperationsDeps.docker` and `backupDirectory`.
- Behavior:
  - The handler first refuses a non-admin with `ForbiddenError('Your role does not allow this.')`; it does its own check as well as the admin middleware. The fields:
    - `version`: from the deps.
    - `url.configured`: `site.origin`. `url.current`: `<proto>://<Host header>`, where proto is `x-forwarded-proto` when `site.trustProxy` and the header is `http` or `https`, otherwise the request URL's scheme.
    - `storage.folder`: `folderLabel ?? folder`. `storage.usedBytes`: `folderBytes(folder, [backupDirectory])`. `storage.disk`: `diskSpace(folder)`. `storage.warning`: `storageWarning(disk)`.
    - `backups.directory`: `backupDirectory`. `backups.command`: `docker compose exec openstudio bun /app/main.js backup /data` when `docker`, else `openstudio backup <folder>`. `backups.last`: `lastBackup(backupDirectory)`.
    - `database.schema`: `schemaVersion(db)`. `database.bytes`: `PRAGMA page_count` times `PRAGMA page_size`.
    - `process.startedAt` and `process.rssBytes`: from the deps.
  - `folderBytes`: the sum of regular-file sizes under the folder through `lstat`, without following symlinks, skipping any excluded path and its children.
  - Strict empty query: an unknown key is 400.
  - Docker (`tests/docker/accounts.test.ts`): builds the image once per file (`dockerHarness`). It prints `image size <platform> <bytes>` and `idle memory <platform> <MiB>`, and appends both to `$GITHUB_STEP_SUMMARY` when that variable is set. `docker.yml` changes only if the pull of `ghcr.io/steamfield/openstudio:0.1.0` needs `packages: read` and a login.
- Test cases (`apps/api/tests/system/`, over `createApp` in accounts mode with `tests/helpers/accounts.ts`, a temp folder with known file sizes, and `system` deps of fixed values: `startedAt` 1000, `rssBytes` 52428800, `diskSpace` returning fixed numbers):
  1. As Ada, the whole body for a fixed folder, no backups, schema 1, `warning: null`.
  2. Disk `{ totalBytes: 1000, freeBytes: 100 }` gives `'low'`; `freeBytes: 101` gives null; `diskSpace` returning null gives `disk: null, warning: null`. Plus `storageWarning` unit cases for total 0 and null.
  3. A member gets 403 `forbidden` 'Your role does not allow this.'; no cookie gets 401 `signed_out`; before setup gets 503 `setup_required`; `?x=1` gets 400.
  4. `url.current` over the site host with `trustProxy` and `x-forwarded-proto: https` is `https://studio.example.org`; over `Host: 127.0.0.1:6170` without a proxy it is `http://127.0.0.1:6170`. Assert the configured value beside each.
  5. `backups.last` with two snapshot folders (manifests written per the format), a `.partial`, a folder with a bad manifest and a stray file: the newest valid snapshot, whole object. With none: null.
  6. `folderBytes` excludes `backups/` and a symlinked file, and counts `.openstudio/logs`: exact byte total.
  7. `backups.command` for `docker: true` and `false` (whole string).
  8. `/openapi.json` lists `systemStatus` (the scaffold's pin test passes).
  9. Docker, outside the gate (boundary: the real image):
     - first run in accounts mode: the setup code is in `docker logs` and in host `.openstudio/setup-code` with mode 0600
     - `POST /setup` over the published port, then Ada's `GET /_studio/v1/admin/system` shows `version: APP_VERSION`, `storage.folder: '/data'` and a non-null disk
  10. Upgrade, outside the gate (boundary: deployment wiring across images):
      - `ghcr.io/steamfield/openstudio:0.1.0` in token mode stores a chart through the API
      - the built image in accounts mode on the same folder: setup works, and the chart is listed at the same revision with no author
      - a restart of the built image prints `Members  1 (1 admins)`
  11. Newer database, outside the gate: host `bun:sqlite` sets `PRAGMA user_version = 99` on `server.db`. The container exits 1, and its logs hold 'This data folder was written by a newer OpenStudio. Update this install.'
  12. Image size, outside the gate: `docker image inspect --format '{{.Size}}'` is at most 320,000,000.
  13. Idle memory, outside the gate: after setup, one sign-in and one `GET /`, poll `docker stats --no-stream` once a second until two readings in a row differ by under 2% (at most 60 s). Print the number and append it to the step summary; no assertion until a measured number sets the budget.
- Entry points: `systemRoutes`, `folderBytes`, `storageWarning`, `readDiskSpace`, `lastBackup`; the `main.ts` wiring (scaffold, read-only here).
- Invalid inputs: an `x-forwarded-proto` of `ftp` (ignored); a missing Host; a backup directory that doesn't exist (`last: null`); a folder that vanished mid-walk (the error propagates as 500, logged).
- Mutations to catch:
  - warn at more than 90% instead of at least 90%
  - count the backups folder in `usedBytes`
  - follow symlinks
  - trust `x-forwarded-proto` without `trustProxy`
  - let a member read the route
- Decisions already made:
  - The 90% threshold.
  - Image budget 320 MB (Open decision 6); idle memory reported only, no budget yet.
  - The upgrade source is the 0.1.0 tag.
  - The admin banner and the System page UI are phase 9.
- Out of scope: backups themselves (lane a), docs (lane c), the System page.
- Done when: `bun test apps/api/tests/system apps/api/tests/accounts-mode/openapi.test.ts apps/api/tests/boundaries.test.ts` passes, plus `bun run typecheck` and `bun run lint`. Outside the gate: `bun test apps/api/tests/docker/accounts.test.ts` after `ensure-docker`, with network for the 0.1.0 pull.

#### Lane c brief

- Goal: the docs match accounts mode and the new operations. This covers the Docker page's accounts section, the compare table, the configuration reference, the back-up page, troubleshooting, `docs/agents.md` and `docs/local-mode.md`. Every command, variable and sentence is quoted from this phase's scaffold and from phase 2's code, never invented.
- Interface (facts to quote):
  - Variables: `OPENSTUDIO_ACCOUNTS`, `OPENSTUDIO_SECRET` (at least 32 characters; `openssl rand -hex 32`), `OPENSTUDIO_BACKUP_DIR` (absolute, outside `charts/` and `.openstudio/`; default `<folder>/backups`).
  - Setup: the setup code is in the start lines and `.openstudio/setup-code`; open `/setup`.
  - Commands: `openstudio backup [folder]`; in Docker, `docker compose exec openstudio bun /app/main.js backup /data`; `openstudio restore <backup folder> <new folder>`.
  - Snapshot layout and its exclusions (from `backup-format.ts`).
  - Agent tokens start with `os_`. MCP in accounts mode uses `Authorization: Bearer <agent token>`.
  - The refusal sentences in the scaffold and in `main.ts`'s `accountsOptions`.
- Behavior:
  - `docker.mdx`:
    - Replace the "planned … no accounts" text.
    - "What the server keeps" gains `.openstudio/server.db` (members, sessions, invites, agent tokens, settings).
    - A new section, "Run it for a team (accounts mode)": `.env` with `OPENSTUDIO_PUBLIC_URL`, `OPENSTUDIO_ACCOUNTS=1`, `OPENSTUDIO_SECRET`, `OPENSTUDIO_TRUST_PROXY=1`; the setup code from `docker compose logs openstudio`; setup; signing in. Invites and agent tokens: if phase 4 has merged, the Members page and account menu steps; otherwise one sentence each.
    - "Update and back up" uses the exec backup command, `OPENSTUDIO_BACKUP_DIR` with a second volume, and restore. It says to keep `OPENSTUDIO_SECRET` with backups.
    - The variables table gains the three variables.
    - The compose block stays byte-identical to `deploy/compose.yaml`, which gains `OPENSTUDIO_BACKUP_DIR: ${OPENSTUDIO_BACKUP_DIR:-}`.
  - `back-up-and-upgrade.mdx`: the Docker and local rows say a running accounts server backs up live; other modes still stop first. A restore section. Upgrading keeps the database, and a newer database refuses with its sentence.
  - `compare.mdx`: the Docker column's Accounts row and its shared-library and agent rows say accounts mode exists.
  - `reference.mdx`: the env table gains `OPENSTUDIO_BACKUP_DIR`. A new `## Commands` section after the environment variables lists `backup` and `restore`. The Options section is unchanged.
  - `troubleshooting.mdx`: the accounts start-up refusals and the backup and restore refusals, each quoted, with its fix.
  - `docs/agents.md`: connecting in accounts mode with a member's agent token (the `claude mcp add` line with `--header "Authorization: Bearer os_…"`).
  - `docs/local-mode.md`: the backup section points at the command, and line 68's "(`POST /_studio/v1/me/tokens` until the account menu lands)" becomes "from the account menu (Agent tokens)" (moved here from phase 4 lane c so one lane owns the file).
  - `docs/testing.md`: the Docker row names the accounts, upgrade, budget and backup cases and the network need.
- Test cases: extend `apps/api/tests/docs-flags.test.ts` with these:
  1. The reference's environment table lists exactly the `OPENSTUDIO_*` names `apps/api/src/main.ts` reads (collect `env.OPENSTUDIO_[A-Z_]+` and `process.env.OPENSTUDIO_[A-Z_]+` from the source), plus `OPENSTUDIO_DOCKER`.
  2. The reference's `## Commands` section names `openstudio backup` and `openstudio restore`.
  3. Every backup or restore refusal quoted in `troubleshooting.mdx` appears verbatim in `apps/api/src/backup.ts`, `backup-command.ts` or `main.ts`. Each new test is seen failing once (drop a row).
- Entry points: every page above. `apps/site/tests/docs-guides.test.ts` and `build.test.ts` list pages by id; add no new page.
- Invalid inputs: not applicable. Prose rules: `ce:writer`, no unverified claims, no new pages.
- Mutations to catch: a compose block that differs from `deploy/compose.yaml`; a variable in the docs that `main.ts` doesn't read; a sentence paraphrased instead of quoted.
- Decisions already made: shared-token mode stays documented for one person (Open decision 2). Docs say the image target is tracked in CI, with no number promised.
- Out of scope: product UI copy, new docs pages, the System page.
- Done when: `bun test apps/api/tests/docs-flags.test.ts apps/api/tests/publish-config.test.ts apps/api/tests/public-config-regressions.test.ts` passes, and `(cd apps/site && bun run check && bun run build)` passes, plus `bun run lint`.

### Phase 8: organization assistant keys

Keys, allowlist, policy, weekly dollar limits, the proxy route, the proxy client, pricing and usage (RFC phase 5). User decisions from 2026-12-08, which override the RFC:
- Limits are weekly and in US dollars only. There is no daily cap and no workspace-wide total.
- There's a default weekly limit per member, with per-member overrides. A cleared limit means no limit.
- The week resets at a fixed Monday 00:00 UTC, not on a rolling window.
- A turn already running finishes, so spend can go slightly past the limit.
- Usage is reported cost first, with tokens as detail, priced per model in dollars per 1M input and output tokens.
- `GET /_studio/v1/me/assistant-usage` returns this week's spend, the member's limit and the reset time.
- Provider keys are AES-256-GCM encrypted under a key derived with HKDF from `OPENSTUDIO_SECRET`. A changed secret makes them unreadable, and the admin enters them again.
- Policy switches: assistant on or off, "send sample rows" (advisory) and "members may use their own key" (advisory).

The admin Assistant page waits for phase 9. The editor's use of the proxy waits for phase 10, because its browser tests need this phase's routes on a real server.

Demo: `bun test apps/api/tests/assistant-proxy` and `bun run test -- --project assistant packages/assistant/src/proxy` pass, using fake providers only. By hand, with a real OpenRouter key:
1. Start an accounts server as in phase 2 and sign in as Ada.
2. `curl -X PUT /_studio/v1/admin/assistant/keys/openrouter` with the key.
3. `GET /_studio/v1/admin/assistant/catalog/openrouter` lists hundreds of models with prices.
4. `PUT /_studio/v1/admin/assistant/models` with one model, then `PUT /_studio/v1/admin/assistant` with `enabled: true`.
5. As Bea, `curl -N -X POST /_studio/v1/assistant/turn` streams `data:` frames ending in `done`. `GET /_studio/v1/me/assistant-usage` shows the spend, the limit and next Monday's reset.
6. Ada sets Bea's limit below that spend with `PUT /_studio/v1/admin/assistant/limits/<id>`. Bea's next turn answers 429 `over_limit`.

Depends on: phase 2

Decisions 2026-12-08 (orchestrator, from the draft's open questions): Anthropic, OpenAI and Gemini prices come from a price table shipped beside the tested-model list (the approved board shows prices for those rows), OpenRouter's from its model list; cost is always tokens times the listed price, never a provider's own figure; a stopped turn stops the provider call and records nothing (Follow-ups); a member's limit has 'no limit' (`PUT { weeklyUsd: null }`) apart from 'use default' (`DELETE`); no starting default limit; no organization custom endpoints; turn route caps: 4 MiB body, `maxTokens` at most 4096. Draft checked against the code: only OpenRouter's list carries prices (`perMillion` in `openai-chat.ts`), usage arrives only at the end of a stream, `apps/api` does not yet depend on `@openstudio/assistant`.

Scaffold: 1dc91ec2
Tag: self-hosted-phase-8

Phase 8 scaffold (lanes start from it). It changes existing contracts, so run `bun run typecheck` on it before dispatch.

    apps/api/package.json, bun.lock   `@openstudio/assistant: workspace:*` added to devDependencies (the server bundles it like the others)
    docs/architecture.md              apps/api row: may import `@openstudio/assistant` by name
    apps/api/src/db/migrations.ts     migration `assistant`, appended after whatever migration is last when the scaffold lands:
                                        provider_key(provider text pk check in ('openrouter','openai','anthropic','gemini'), label text not null, nonce blob not null, ciphertext blob not null, updatedAt integer not null, updatedBy text references user(id) on delete set null)
                                        model_allow(provider text not null check (same list), model text not null, label text not null, inputPrice real not null, outputPrice real not null, contextLength integer, position integer not null, primary key (provider, model))
                                        assistant_limit(userId text pk references user(id) on delete cascade, weeklyMicros integer)   -- row = override; null weeklyMicros = no limit
                                        assistant_usage(userId text not null, day integer not null, provider text not null, model text not null, inputTokens integer not null, outputTokens integer not null, costMicros integer not null, turns integer not null, primary key (userId, day, provider, model))   -- no foreign key, so a removed member's spend stays; day = UTC midnight in epoch ms
                                      `setting` rows: assistant.enabled ('1'|'0', absent = off), assistant.sendRows (absent = on), assistant.ownKeys (absent = on), assistant.defaultModel (JSON {provider,id}, absent = none), assistant.defaultWeeklyMicros (integer text, absent = no limit)
    packages/assistant/src/model-client.ts   ProviderErrorKind gains 'organization': a refusal by the server's assistant policy, its message shown as is, never retried
    apps/web/src/assistant/assistant-copy.ts providerErrorCopy: case 'organization' returns error.message; RETRYABLE_PROVIDER_ERRORS unchanged
    packages/assistant/src/adapters/{openai-chat-request,anthropic-request,gemini-request}.ts  gain openAIChatToolResults(provider, results), anthropicToolResults(results), geminiToolResults(provider, results), moved from the inline toolResults in openai-chat.ts, anthropic-messages.ts and gemini.ts, which now call them (behavior unchanged; the existing adapter tests pass as is)
    packages/assistant/src/proxy-wire.ts     implemented:
                                        export const ORGANIZATION_PROVIDERS = ['openrouter', 'openai', 'anthropic', 'gemini'] as const;
                                        export type OrganizationProvider = (typeof ORGANIZATION_PROVIDERS)[number];
                                        export interface TurnBody { provider: OrganizationProvider; request: TurnRequest }
                                        export interface OrganizationModel { provider: OrganizationProvider; id: string; label: string; pricing: { input: number; output: number }; contextLength: number | null }
                                        export interface OrganizationAssistant { enabled: boolean; models: OrganizationModel[]; defaultModel: { provider: OrganizationProvider; id: string } | null; sendRows: boolean; ownKeys: boolean }
                                        export type TurnFrame = TurnEvent | { type: 'error'; kind: ProviderErrorKind; message: string };
                                        export const PROXY_HEARTBEAT = ': ping\n\n';
                                        export function formatTurnFrame(frame: TurnFrame): string            // `data: ${JSON.stringify(frame)}\n\n`
                                        export function readTurnFrames(body: ReadableStream<Uint8Array>, provider: ProviderId, signal: AbortSignal): AsyncGenerator<TurnFrame>
                                          // skips comment lines; @throws ProviderError('network', provider, 'The server sent an assistant event it could not read.') on a frame that is not a TurnFrame; rethrows the abort
                                        export interface ProxyTransport {
                                          /** GET `/_studio/v1/assistant` with the page's credentials. */
                                          get(path: '/assistant', signal: AbortSignal): Promise<Response>;
                                          /** POST JSON to `/_studio/v1/assistant/turn` with the CSRF value; refreshes it once on a csrf 403 and retries (phase 10 implements). */
                                          post(path: '/assistant/turn', body: string, signal: AbortSignal): Promise<Response>;
                                        }
    packages/assistant/src/proxy-wire.test.ts  frames round-trip through format and read, split across chunks; heartbeats skipped; a malformed frame throws the network ProviderError; abort rethrown
    packages/assistant/src/proxy-client.ts   stub: export function createProxyClient(provider: OrganizationProvider, transport: ProxyTransport): ModelClient
    apps/api/src/schemas/assistant.ts         implemented zod schemas, each `.openapi('<Name>')`: TurnBody (strictObject { provider, request: strictObject { model: 1..200 chars, system: ≤ 100,000 chars, messages: ≤ 500 of strictObject { provider: enum(PROVIDER_IDS), message: unknown }, tools: ≤ 200 of strictObject { name 1..128, description ≤ 4,000, input: record }, maxTokens: int 1..4096 } }), AssistantConfig (= OrganizationAssistant, `satisfies z.ZodType<OrganizationAssistant>`), AssistantSettings { enabled, sendRows, ownKeys, defaultModel, defaultWeeklyLimitUsd: number|null, keys: ProviderKeyInfo[], models: AllowedModel[], limits: { memberId, weeklyUsd: number|null }[] }, AssistantPolicyInput (strictObject { enabled, sendRows, ownKeys, defaultModel: {provider,id}|null, defaultWeeklyLimitUsd: number|null }), ProviderKeyInput (strictObject { key: string }), ProviderKeyInfo { provider, label, updatedAt, readable }, AllowedModel (strictObject { provider, id 1..200, label 1..200, pricing: strictObject { input, output } each finite 0..10,000, contextLength: positive int|null }), AllowedModelsInput (strictObject { models: ≤ 500 }), CatalogModel (= ModelInfo), MemberLimitInput (strictObject { weeklyUsd: number|null }), AssistantUsage { weekStart, resetsAt, spentUsd, limitUsd: number|null, inputTokens, outputTokens, turns, models: ModelUsage[] }, ModelUsage { provider, model, spentUsd, inputTokens, outputTokens, turns }, WorkspaceAssistantUsage { weekStart, resetsAt, members: { memberId, name, current: boolean, limitUsd: number|null, limitSource: 'member'|'default', spentUsd, inputTokens, outputTokens, turns, models: ModelUsage[] }[] }
    apps/api/src/assistant-proxy/deps.ts      export interface AssistantDeps { keyring: Keyring; connect(provider: OrganizationProvider, key: string): Promise<ModelClient> }
    apps/api/src/accounts/deps.ts             AccountsDeps gains `assistant: AssistantDeps`
    apps/api/src/main.ts                      accountsDependencies builds `assistant: { keyring: createKeyring(secret), connect: (provider, key) => createModelClient(provider, { key }) }`
    apps/api/src/assistant-proxy/keyring.ts   implemented: createKeyring(secret: string): Keyring, with Keyring { seal(provider, key): Promise<SealedKey>; open(provider, sealed): Promise<string> } and SealedKey { nonce: Uint8Array; ciphertext: Uint8Array }. WebCrypto only (no node: import): HKDF-SHA-256 over the UTF-8 secret, salt 'openstudio', info 'openstudio provider keys v1', to an AES-GCM 256 key, derived once on first use. A 12-byte random nonce per seal; the provider id as additional data. `open` throws KeyUnreadableError(provider) on any decrypt failure.
    apps/api/src/assistant-proxy/week.ts      implemented, pure: DAY_MS, WEEK_MS, weekStart(now) (the latest Monday 00:00 UTC at or before now), weekResetsAt(now) = weekStart(now) + WEEK_MS, dayStart(now), turnCostMicros({ inputTokens, outputTokens }, { inputPrice, outputPrice }) = Math.round(inputTokens * inputPrice + outputTokens * outputPrice) (dollars per 1M tokens are microdollars per token), microsFromUsd, usdFromMicros
    apps/api/src/assistant-proxy/store.ts     implemented reads both lanes use: SETTING keys; readPolicy(db): AssistantPolicy { enabled, sendRows, ownKeys, defaultModel, defaultWeeklyMicros }; readAllowedModels(db) (by position); readAllowedModel(db, provider, model); readProviderKeys(db); readProviderKey(db, provider); readLimitOverrides(db); weeklyLimit(db, userId): { micros: number | null; source: 'member' | 'default' }
    apps/api/src/assistant-proxy/errors.ts    implemented: AssistantOffError(message = 'The assistant is turned off on this server. Ask an admin to turn it on.'), ModelNotAllowedError(model) "This server doesn't offer <model>. Choose another model.", OverLimitError(limitMicros, resetsAt) "You've reached your weekly assistant limit of $<limit with 2 decimals>. It resets Monday at 00:00 UTC.", KeyUnreadableError(provider) "The server can't read its <Label> key. Ask an admin to enter it again.", ProviderUnavailableError(provider, message), AssistantInputError(field: 'key' | 'defaultModel' | 'defaultWeeklyLimitUsd' | 'weeklyUsd' | 'models' | 'week', message); and assistantFailure(error): AppError | null mapping them in that order to assistant_off, model_not_allowed (issue body.request.model), over_limit, key_unreadable, provider_unavailable, invalid_input (issue at the field), each with the error's own sentence
    apps/api/src/errors.ts                    rows: assistant_off 409, model_not_allowed 400, over_limit 429, key_unreadable 503, provider_unavailable 502 ('The provider did not answer. Try again in a minute.'); codeForStatus is unchanged (explicit list)
    apps/api/src/app.ts                       installErrorHandlers: `assistantFailure(error) ?? accountFailure(error) ?? toAppError(error)`; in accounts mode mounts assistantSettingsRoutes(accounts), assistantTurnRoutes(accounts, { logger, heartbeatMs: 15_000 }) and assistantUsageRoutes(accounts) under /_studio/v1
    apps/api/src/routes/assistant-settings.ts  stub: assistantSettingsRoutes(deps: AccountsDeps), every createRoute declared in full (below), handlers throw Error('not implemented')
    apps/api/src/routes/assistant-turn.ts      stub: assistantTurnRoutes(deps: AccountsDeps, options: { logger: Logger; heartbeatMs: number }), declared in full
    apps/api/src/routes/assistant-usage.ts     stub: assistantUsageRoutes(deps: AccountsDeps), declared in full
    apps/api/tests/accounts-mode/openapi.test.ts  pins the new paths and statuses:
                                        /assistant get 200 400 401 500 503
                                        /assistant/turn post 200 400 401 403 409 413 415 429 500 503
                                        /me/assistant-usage get 200 400 401 500 503
                                        /admin/assistant get 200 400 401 403 500 503; put 200 400 401 403 415 500 503
                                        /admin/assistant/keys/{provider} put 200 400 401 403 415 500 502 503; delete 204 400 401 403 404 500 503
                                        /admin/assistant/catalog/{provider} get 200 400 401 403 404 500 502 503
                                        /admin/assistant/models put 200 400 401 403 415 500 503
                                        /admin/assistant/limits/{memberId} put 200 400 401 403 404 415 500 503; delete 204 400 401 403 404 500 503
                                        /admin/assistant/usage get 200 400 401 403 500 503
    apps/api/tests/helpers/accounts.ts         accountsDeps({ secure, now, connect? }) adds `assistant: { keyring: createKeyring(SECRET), connect: connect ?? refuse }` (refuse throws "no provider in this test")
    apps/api/tests/helpers/fake-provider.ts    implemented: fakeProvider() starts Bun.serve on port 0 and answers queued responses per path (SSE frames through sseResponse from @openstudio/assistant/test/sse, or a JSON status); records every request (method, path, headers, body) and whether its client hung up; baseUrl(provider) gives `<url>/api/v1` for openrouter and openai and `<url>` for anthropic and gemini; connectTo(fake) returns AssistantDeps['connect'] calling createModelClient(provider, { key, baseUrl: fake.baseUrl(provider) }); close() in the test's finalizer
    apps/api/tests/assistant-proxy/keyring.test.ts  scaffold-written: a round trip; another secret's keyring throws KeyUnreadableError; a flipped ciphertext byte throws it; a key sealed for openrouter opened as openai throws it; two seals of one key differ in nonce and ciphertext
    apps/api/tests/assistant-proxy/week.test.ts     scaffold-written: Sunday 23:59:59.999 UTC belongs to the Monday six days earlier; Monday 00:00:00.000 is its own week start; resetsAt is exactly 7 days later; turnCostMicros for 1,000,000 input tokens at $3 is 3,000,000; for 1,234 tokens at $0.075 it is 93 (rounded)
    apps/api/docs/api.md                       an "Assistant" table: each route above with its success status and body

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/assistant-proxy/settings.ts, apps/api/src/assistant-proxy/catalog.ts, apps/api/src/routes/assistant-settings.ts, apps/api/tests/assistant-proxy/settings/ | contracts, apps/api/src/routes/admin.ts | | gpt-6.1-sol | merged | foreman/rfc12-8a | settings route tests pass |
| b | M | apps/api/src/assistant-proxy/turn.ts, apps/api/src/assistant-proxy/usage.ts, apps/api/src/routes/assistant-turn.ts, apps/api/src/routes/assistant-usage.ts, apps/api/tests/assistant-proxy/turn/ | contracts, apps/api/src/routes/events.ts | | gpt-6.1-sol | merged | foreman/rfc12-8b | turn and usage tests pass |
| c | S | packages/assistant/src/proxy-client.ts, packages/assistant/src/proxy-client.test.ts, packages/assistant/src/proxy-client-regressions.test.ts | contracts, packages/library/src/http-store.ts | | gpt-6.1-sol | merged | foreman/rfc12-8c | proxy client tests pass |

#### Lane a brief

- **Goal:** implement the assistant settings an admin manages and the read-only view a member gets. This covers policy switches, the default model, the default weekly limit, per-member limits, encrypted provider keys, the allowed-model list with prices, and the provider's model catalog for the picker. Implement the scaffold's declared routes in `routes/assistant-settings.ts` without changing a declared status, schema or operation id.
- **Interface:**
  - Scaffold, read-only: `schemas/assistant.ts`, `assistant-proxy/{store,keyring,errors,deps,week}.ts`, `AccountsDeps.assistant`, `@openstudio/assistant/proxy-wire`.
  - Existing code used: `findMember` and `MemberNotFoundError` (`accounts/users.ts`), `inTransaction` (`db/sqlite.ts`), `ForbiddenError` (`@openstudio/library/errors`), `ProviderError` and `PROVIDERS` (`@openstudio/assistant`).
  - New in `settings.ts`:
    - `assistantConfig(db): OrganizationAssistant`
    - `assistantSettings(db, keyring): Promise<AssistantSettings>`
    - `setPolicy(db, input: AssistantPolicyInput): void`
    - `putProviderKey(deps: AccountsDeps, provider, key, by: string): Promise<ProviderKeyInfo>`
    - `deleteProviderKey(db, provider): boolean`
    - `replaceAllowedModels(db, models): AllowedModel[]`
    - `setMemberLimit(db, memberId, weeklyUsd: number | null): void`
    - `clearMemberLimit(db, memberId): boolean`
  - New in `catalog.ts`: `providerCatalog(deps, provider, signal): Promise<ModelInfo[]>`.
  - Tests use `accountsDeps({ connect: connectTo(fake) })`, `setUp`, `addMember` and `signIn` from `tests/helpers/accounts.ts`, `fakeProvider()`, and `createApp` in accounts mode as `tests/accounts-mode/` does.
- **Behavior:**
  - **Admin check.** Every `/admin/assistant*` route throws `ForbiddenError('Your role does not allow this.')` for a non-admin, as `routes/admin.ts:149` does.
  - **`GET /assistant`** (any member) returns `assistantConfig`.
    - When the policy is off, it returns `{ enabled: false, models: [], defaultModel: null, sendRows, ownKeys }`.
    - Otherwise `models` lists the allowed models, in order, whose provider has a stored key row. The default model is kept only if it is in that list, else null.
    - It never decrypts a key and never returns a label or key.
  - **`GET /admin/assistant`** returns `AssistantSettings`.
    - `readable` is the result of `keyring.open` on each stored key: true, or false on `KeyUnreadableError`.
    - Limits are listed per override row.
    - Dollars are `usdFromMicros`.
  - **`PUT /admin/assistant`** checks the input, stores all five settings in one `inTransaction` and returns the new settings.
    - `defaultModel` must be in the allowed list, else `AssistantInputError('defaultModel', 'Choose a default model from the allowed models.')`.
    - `defaultWeeklyLimitUsd` must be null or finite, 0 to 1,000,000 and in whole cents, else `AssistantInputError('defaultWeeklyLimitUsd', 'Enter a weekly limit in dollars, such as 25.')`. It is stored as `microsFromUsd`; null deletes the row.
    - Turning the assistant on with no key or no allowed model is allowed; the turn route refuses.
  - **`PUT /admin/assistant/keys/{provider}`** sets a provider key.
    - It trims the key. An empty key, or one over 512 characters, gives `AssistantInputError('key', 'Paste the whole API key.')`.
    - It runs `(await deps.assistant.connect(provider, key)).checkKey(signal)`:
      - A `ProviderError` of kind `auth` gives `AssistantInputError('key', '<Label> refused this key: “<provider message>” Check that you copied all of it.')`.
      - Any other `ProviderError` gives `ProviderUnavailableError(provider, <provider message>)`, which answers 502.
    - On success it seals the key and upserts the row, with label `••••<last 4>` (`••••` alone under 12 characters, as the browser vault does), `updatedAt = clock.now()` and `updatedBy`. It returns 200 `ProviderKeyInfo` with `readable: true`.
    - The key text is never logged, returned or kept in memory past the call.
  - **`DELETE /admin/assistant/keys/{provider}`** answers 204, or 404 when there is no row. Allowed models of that provider stay.
  - **`GET /admin/assistant/catalog/{provider}`**:
    - No key row gives 404 `not_found` with "Add a <Label> key first."
    - An unreadable key gives 503 `key_unreadable`.
    - Otherwise it returns `client.listModels(signal)` as is. For OpenRouter that is hundreds of models with `pricing` and `contextLength`; the phase 9 picker searches client-side.
    - A `ProviderError` gives 502 `provider_unavailable` with the provider's message.
  - **`PUT /admin/assistant/models`** replaces the list in one transaction, keeping the given order as `position`.
    - A duplicate `(provider, id)` gives `AssistantInputError('models', 'Each model can be listed once.')`.
    - If the stored default model is no longer listed, it is cleared in the same transaction.
    - Returns the stored list.
  - **`PUT /admin/assistant/limits/{memberId}`** with `{ weeklyUsd }`:
    - An unknown member gives `MemberNotFoundError` (404).
    - The value is validated as the default limit is, with field `weeklyUsd`.
    - null stores an override of "no limit".
    - Returns `{ memberId, weeklyUsd }`.
  - **`DELETE /admin/assistant/limits/{memberId}`** removes the override, so the default applies again. It answers 204, or 404 when there was no override or no member.
- **Test cases** (in `apps/api/tests/assistant-proxy/settings/`, over `createApp` in accounts mode with Ada as admin and Bea as member; whole bodies asserted):
  1. A fresh server's `GET /admin/assistant` is the whole default object: off, rows on, own keys on, no default model, no default limit, no keys, no models, no limits. Bea's `GET /assistant` is `{ enabled: false, models: [], defaultModel: null, sendRows: true, ownKeys: true }`.
  2. Bea on each `/admin/assistant*` route gets 403 `forbidden`, and nothing is written (the `setting` and `provider_key` tables asserted).
  3. `PUT keys/openrouter`:
     - The fake answers `/api/v1/key` with 200, and the response is `{ provider: 'openrouter', label: '••••3f9a', updatedAt, readable: true }`.
     - The stored row holds no column equal to the key text.
     - The fake received exactly one request, carrying `Authorization: Bearer <key>`.
  4. `PUT keys/openrouter` when the fake answers 401 `{ error: { message: 'No auth credentials found' } }` gives 400 `invalid_input` with issue path `key` and the exact sentence. No row is written.
  5. `PUT keys/anthropic` when the fake answers 529 gives 502 `provider_unavailable`. No row is written.
  6. A key sealed under another secret (insert the row with a second keyring): `GET /admin/assistant` shows `readable: false`, and `GET catalog/openrouter` answers 503 `key_unreadable` with the exact sentence.
  7. `GET catalog/openrouter` against a fake `/api/v1/models` with three entries (one without tools, one priced, one `:batch`) returns exactly the one fit model, with `pricing` and `contextLength`. With no key row it answers 404 with "Add an OpenRouter key first."
  8. `PUT models`:
     - A two-model list is stored and returned in order.
     - A duplicate gives 400, issue `models`.
     - A negative price, a price over 10,000 and an empty id are each 400 from the schema.
     - Replacing the list without the default model clears `defaultModel`.
  9. `PUT /admin/assistant`:
     - A default model not in the list gives 400 `defaultModel`.
     - A limit of 25.5 is stored as 25,500,000 micros and read back as 25.5.
     - 25.555, -1 and 1,000,001 are each 400 `defaultWeeklyLimitUsd`.
     - null clears it.
     - An unknown body key is 400.
  10. Limits:
      - `PUT limits/<bea>` 10 and then null; `GET` shows `{ memberId, weeklyUsd: null }`.
      - `DELETE` removes the row (204), then 404.
      - An unknown member id is 404.
      - Removing Bea through `DELETE /admin/members/<id>` removes her limit row by cascade.
  11. Bea's `GET /assistant` after Ada turns the assistant on with an OpenRouter key and two allowed models (one OpenRouter, one Anthropic with no Anthropic key) lists only the OpenRouter model, with pricing and contextLength.
  12. A write without the CSRF header is 403 `csrf`, through the guard.
  13. `DELETE keys/openai` with no row is 404; with a row, 204 and the row is gone.
- **Entry points:** every route the stub declares; `assistantConfig` and `assistantSettings` (phase 10's client and phase 9's page read them); the `setting`, `provider_key`, `model_allow` and `assistant_limit` rows. `store.ts` reads are read-only here; change them through the orchestrator.
- **Invalid inputs:**
  - A provider path parameter outside the four providers (`custom`, `x`): 400 from the schema.
  - An empty, blank or overlong key.
  - Prices that are NaN, negative or strings.
  - A context length of 0.
  - A limit as a string, fractions of a cent, or negative.
  - 501 models.
  - A member id that was never issued.
  - A non-JSON body (415).
- **Mutations to check against:**
  - Store the key before `checkKey`.
  - Return the label from `GET /assistant`.
  - Leave the default model set after its model is removed.
  - Treat `DELETE limits` as "no limit" instead of "default".
  - Let a member read `/admin/assistant`.
- **Decisions already made:** keys are checked before they are stored and are never returned; one key per provider; no `custom` provider for organizations; prices are dollars per 1M tokens; for Anthropic, OpenAI and Gemini the catalog fills them from a price table in `apps/api/src/assistant-proxy/catalog.ts` beside each provider's tested models (orchestrator decision 2026-12-08), and an admin may still edit an allowed row's price; OpenRouter's come from its list; advisory switches are only stored.
- **Out of scope:** the turn route, usage (lane b), the Assistant admin page (phase 9), the editor (phase 10).
- **Done when:** `bun test apps/api/tests/assistant-proxy/settings apps/api/tests/assistant-proxy/keyring.test.ts apps/api/tests/accounts-mode/openapi.test.ts apps/api/tests/routes/accounts` passes, plus `bun run typecheck` and `bun run lint`.
- **Review:** `lane`, because it stores credentials.

#### Lane b brief

- **Goal:** `POST /_studio/v1/assistant/turn` relays one model turn on the organization's key as server-sent `TurnFrame`s, after checking policy, model, provider and the member's weekly limit. It records each turn's usage priced from the allowlist. `GET /me/assistant-usage` and `GET /admin/assistant/usage` report spend for a week.
- **Interface:**
  - Scaffold, read-only: `schemas/assistant.ts`, `assistant-proxy/{store,keyring,errors,deps,week}.ts`, `formatTurnFrame`, `PROXY_HEARTBEAT` and `readTurnFrames` from `@openstudio/assistant/proxy-wire`, and `PROVIDERS` for labels.
  - New in `turn.ts`: `prepareTurn(deps: AccountsDeps, member: Member, body: TurnBody, now: number): Promise<PreparedTurn>`, with `PreparedTurn = { client: ModelClient; price: AllowedModelRow }`. It throws the scaffold's typed errors.
  - New in `usage.ts`:
    - `recordUsage(db, entry: { userId; provider; model; at: number; inputTokens; outputTokens; costMicros }): void` (upsert that adds, and `turns + 1`)
    - `weekSpendMicros(db, userId, now): number`
    - `memberUsage(db, userId, now): AssistantUsage`
    - `workspaceUsage(db, weekStart: number): WorkspaceAssistantUsage`
  - Tests:
    - `fakeProvider()` and `connectTo` from the scaffold helpers.
    - Configuration seeded with plain SQL inside each test: `setting` rows; `provider_key` from `deps.assistant.keyring.seal`; `model_allow`.
    - Response bodies read with `readTurnFrames`.
    - Recordings from `@openstudio/assistant/test/recordings/` served by the fake.
- **Behavior:**
  - **Route.** The route runs `bodyLimit({ maxSize: 4 * 1024 * 1024 })` before validation, and its `onError` throws `AppError('payload_too_large')`.
  - **Checks, in this order, before any provider call.** Each is a JSON envelope, not a stream:
    1. Policy off: `AssistantOffError`, 409.
    2. `(provider, request.model)` not in `model_allow`: `ModelNotAllowedError`, 400.
    3. Any `request.messages[i].provider !== body.provider`: `BadRequestError([{ path: 'json.request.messages.<i>.provider', message: 'Every message must come from the chosen provider.' }])`.
    4. No key row: `AssistantOffError('This server has no <Label> key. Ask an admin to add one.')`.
    5. A limit exists (`weeklyLimit`) and `weekSpendMicros(member, now) >= limit`: `OverLimitError(limit, weekResetsAt(now))`, 429.
    6. `keyring.open` fails: `KeyUnreadableError`, 503.
  - **The stream.**
    - Then `streamSSE`: `client.streamTurn(body.request, upstream.signal)`, where `upstream` is an AbortController aborted on `stream.onAbort`.
    - Writes `PROXY_HEARTBEAT` every `heartbeatMs`, plus one at once.
    - Forwards `text`, `toolCall` and `done` unchanged.
  - **The `usage` event.**
    - On receipt, the route computes `costMicros = turnCostMicros(event, price)` and calls `recordUsage` with `at = clock.now()`, before forwarding.
    - It forwards the event with `costUsd = usdFromMicros(costMicros)`, replacing any provider figure.
    - A turn with no usage event records nothing.
  - **A `ProviderError` from the stream** becomes one `{ type: 'error', kind, message }` frame, and then the stream ends:
    - `auth` becomes kind `organization`, "<Label> refused this server's key. Ask an admin to check it."
    - `credit` becomes kind `organization`, "<Label> declined the request: this server's account is out of credit. Ask an admin."
    - Every other kind keeps its kind and the provider's message.
    - The route logs `warn` with `{ requestId, memberId, provider, model, kind, status }`. It never logs the message, body or key.
    - Any other error is logged like `logUnhandledError` and sends `{ type: 'error', kind: 'network', message: 'The assistant stopped on a server error.' }`.
  - **Client disconnect** aborts the provider request, and nothing more is written. This is open decision 3; flag it in the hand-off if the user decides otherwise.
  - **Usage reports.**
    - `GET /me/assistant-usage` returns `memberUsage(db, member.id, now)`:
      - this week's totals, with `limitUsd` from `weeklyLimit`
      - `models` sorted by spend, then name
      - `weekStart` and `resetsAt` as epoch milliseconds
    - `GET /admin/assistant/usage?week=<ms>` (admin only; `week` defaults to this week):
      - A `week` that is not a Monday 00:00 UTC gives `AssistantInputError('week', 'Choose a week starting Monday 00:00 UTC.')`.
      - Members are every current member (including those with zero spend) plus former members with spend in the week (`name: 'Former member'`, `current: false`, `limitUsd: null`, `limitSource: 'default'`).
      - Sorted by spend descending, then name.
- **Test cases** (in `apps/api/tests/assistant-proxy/turn/`, over `createApp` in accounts mode; Bea signed in; fake timers only for the heartbeat case):
  1. An OpenRouter text turn from the recording:
     - The frames are the recording's text deltas, then usage with `costUsd` from the allowlist price (not the recording's `cost`), then done (the whole list asserted).
     - One `assistant_usage` row has today's UTC day, tokens, `costMicros` and `turns: 1`.
     - The fake received the org key in `Authorization` and the request's model.
  2. An Anthropic tool-call turn and a Gemini turn forward their `toolCall` and `done` frames with `native` unchanged. The second request of a two-turn exchange sends the earlier native message back unchanged.
  3. Each refusal before a provider call returns its exact status and envelope, and the fake receives no request:
     - off (409 `assistant_off`)
     - unlisted model (400 `model_not_allowed`)
     - one message with provider `anthropic` on an OpenRouter turn (400, the issue path asserted)
     - no key (409 with the no-key sentence)
     - over limit (429 with "$1.00" and the reset sentence)
     - unreadable key (503 `key_unreadable`)
     - `maxTokens: 4097` (400)
     - a 4 MiB + 1 byte body (413)
     - a missing CSRF header (403 `csrf`)
  4. **Limit edges:**
     - Spend at $0.99 with a $1.00 limit: the turn runs, and spend may finish at $1.30.
     - The next turn is 429.
     - After the clock passes Monday 00:00 UTC, the turn runs again.
     - A member override of null (no limit) runs even with a default limit of $0.
     - Deleting the override applies the default again.
  5. **Week boundary:** usage recorded at Sunday 23:59:59.999 UTC counts in that week, and usage at Monday 00:00 counts in the next. `GET /me/assistant-usage` on Monday shows `spentUsd: 0`, with `resetsAt` 7 days on.
  6. **Mid-stream errors:**
     - The fake answers 401: one frame `{ type: 'error', kind: 'organization', message: 'OpenRouter refused this server's key. Ask an admin to check it.' }`, and nothing is recorded.
     - The fake answers 402: the credit sentence.
     - 529: `overloaded` with the provider's message.
     - A warn log line holds no key or message text (the log records asserted).
  7. **Abort:** the client aborts after the first text frame. The fake sees its request closed, no usage row exists, and the server logs no error.
  8. **Heartbeat:** with fake timers and a fake provider that holds its response, a `: ping` frame arrives at 0 ms and again after `heartbeatMs`.
  9. **`GET /me/assistant-usage`:** the whole body for two models across two days, with Bea's override of $5. Ada's report doesn't include Bea's spend.
  10. **`GET /admin/assistant/usage`:**
      - the whole body with Ada (zero spend), Bea, and a removed member with spend ("Former member")
      - `week` of a Tuesday gives 400 `week`
      - Bea calling it gets 403 `forbidden`
  11. Two concurrent turns by Bea just under the limit both run, and both are recorded (the accepted overshoot).
- **Entry points:** both route factories; `prepareTurn`; every write to `assistant_usage` (only `recordUsage`); `weeklyLimit` (scaffold) as the one limit rule.
- **Invalid inputs:**
  - A body that is not JSON (415).
  - Unknown keys at either level.
  - A `provider` of `custom`.
  - An empty `model`.
  - 501 messages.
  - A tool without `input`.
  - `maxTokens` of 0, 4097 or a fraction.
  - `week` as text, negative, or not on a Monday boundary.
  - A provider stream that ends without `done` (forwarded as the adapter's `network` error frame).
- **Mutations to check against:**
  - Check the limit with `>` instead of `>=`.
  - Use a rolling 7-day window.
  - Use the provider's `costUsd` instead of the allowlist price.
  - Record usage only at `done`.
  - Call the provider before the limit check.
  - Forward an `auth` error with the browser-key sentence.
  - Keep streaming after the client aborts.
- **Decisions already made:** the turn already running finishes, so the overshoot is accepted; limits are weekly, in dollars, reset Monday 00:00 UTC; there is no workspace total; the heartbeat is 15 s against the 60 s idle timeout (`server.ts:27`); stopped turns record nothing (open decision 3).
- **Out of scope:** settings writes (lane a), the browser client (lane c, phase 10), closing a removed member's running turn (follow-up).
- **Done when:** `bun test apps/api/tests/assistant-proxy/turn apps/api/tests/assistant-proxy/week.test.ts apps/api/tests/accounts-mode/openapi.test.ts` passes, plus `bun run typecheck` and `bun run lint`.
- **Review:** `lane`, because it spends the organization's money.

#### Lane c brief

- **Goal:** `createProxyClient(provider, transport)` is a `ModelClient` whose turns go through the server's proxy. The loop, tools and history work unchanged, and every refusal reaches the loop as a `ProviderError` with a sentence fit to show as is.
- **Interface:**
  - `ProxyTransport`, `TurnBody`, `OrganizationAssistant`, `readTurnFrames` and `ORGANIZATION_PROVIDERS` (scaffold `proxy-wire.ts`, read-only).
  - `ProviderError` with the new `'organization'` kind.
  - The message builders `openAIChatUserMessage`/`AssistantMessage`/`ToolResults`, `anthropic*` and `gemini*` from `adapters/*-request.ts` (SDK-free; never import an SDK module here).
  - Tests use a fake `ProxyTransport` that returns `Response` objects (`sseResponse` from `test/sse.ts` for streams). That is the HTTP boundary, as `http-store.test.ts` does it.
- **Behavior:**
  - **Message builders.** `userMessage`, `assistantMessage` and `toolResults` produce exactly what the direct adapter for `provider` produces (openrouter and openai through the OpenAI chat builders, with their provider id).
  - **`checkKey(signal)`** calls `transport.get('/assistant')`:
    - The assistant off, or no model of this provider: `ProviderError('organization', provider, 'The assistant is turned off on this server. Ask an admin to turn it on.')`.
    - Otherwise it returns.
  - **`listModels(signal)`** returns this provider's models from the same response, in server order, as `ModelInfo`: `{ id, label, tested: PROVIDERS[provider].testedModels.includes(id), pricing, contextLength? }`, with `suggested: true` on the server's default model.
  - **`streamTurn(request, signal)`** posts `JSON.stringify({ provider, request })`:
    - **200:** yields every non-error frame from `readTurnFrames`. An `error` frame throws `ProviderError(kind, provider, message)`. A body that ends without `done` throws `ProviderError('network', provider, 'The connection to the server dropped.')`.
    - **Non-200:** reads the envelope once and maps by `error.code`:
      - `assistant_off`, `model_not_allowed`, `over_limit`, `key_unreadable` and `csrf` become `organization` with the envelope's message (csrf here means the transport's one refresh already failed).
      - `payload_too_large` becomes `contextLength`.
      - `bad_request` and `invalid_input` become `badRequest`.
      - A 401 becomes `organization` with "Signed out. Sign in again to use the assistant."
      - Anything else, or an unreadable body, becomes `network` with "OpenStudio's server is not answering. Try again in a minute."
      - Each carries `status`.
    - **A transport `TypeError`** becomes the same network sentence.
    - **An abort** is rethrown as the abort, never wrapped.
- **Test cases** (`packages/assistant/src/proxy-client.test.ts`):
  1. For each of the four providers, `userMessage`, `assistantMessage` and `toolResults` equal the direct adapter's output for the same input (`createModelClient` with a dummy key, no network).
  2. `streamTurn` posts the exact body for an OpenRouter request and yields the whole event list from frames text, usage, done.
  3. Frames split mid-JSON across chunks, plus heartbeats between them, yield the same list.
  4. An `error` frame `{ kind: 'organization', message }` throws that `ProviderError` after the earlier text events were yielded.
  5. Each status and code mapping above, one case each, with the exact kind, message and status: 409 `assistant_off`, 400 `model_not_allowed`, 429 `over_limit`, 503 `key_unreadable`, 413, 400 `bad_request`, 401, 403 `csrf`, 500 with HTML, and a transport `TypeError`.
  6. A stream that ends without `done` throws the dropped sentence.
  7. Aborting mid-stream rethrows an AbortError and does not throw a `ProviderError`.
  8. `checkKey` and `listModels`:
     - disabled config throws the off sentence
     - a config with only Anthropic models throws for OpenRouter
     - `listModels` returns the whole `ModelInfo` list with `tested` and `suggested` set
  9. `runReply` (`loop.ts`) over the proxy client with a scripted two-turn tool exchange ends `done`. A 429 on the second turn ends `providerError` with kind `organization`, and the first turn's change is kept.
- **Entry points:** `createProxyClient` and every method of the returned client; `readTurnFrames` is read-only.
- **Invalid inputs:**
  - A config response that is not the declared shape: treated as off, with the off sentence.
  - A 200 response with a non-SSE content type: the dropped sentence.
  - A frame with an unknown `type`: `readTurnFrames` throws network.
- **Mutations to check against:**
  - Map `over_limit` to `rateLimit` (it would become retryable).
  - Wrap the abort in a `ProviderError`.
  - Build OpenRouter messages with the Anthropic builder.
  - Swallow the error frame and end quietly.
- **Decisions already made:** one client parameterized by provider, not one per provider; the transport owns the CSRF header and its one refresh (phase 10); organization refusals are never retryable.
- **Out of scope:** the editor transport, session and panel (phase 10), and server code.
- **Done when:** `bun run test -- --project assistant packages/assistant/src/proxy-client packages/assistant/src/proxy-wire packages/assistant/src/adapters --maxWorkers=4` passes, plus `bun run typecheck` and `bun run lint`.

### Phase 9: admin System and Assistant pages

Boards approved 2026-12-08 (https://claude.ai/artifact/WFxYXVHZGjDWg4oHw6B5MZ; copy checked against `project/AdminSystem.dc.html`, `project/AdminAssistant.dc.html` and `project/LibraryAccount.dc.html` at version 1796752625-e2ad). The System page, the 90% disk banner (moved here by phase 7), the account menu's Assistant usage section (moved here by phase 4), and the Assistant page. The user's decisions win over the boards where they differ: weekly dollar limits only (default and per member, reset Monday 00:00 UTC), usage leads with cost per member with tokens as detail, and the allowed-models picker searches and filters the provider's full list with price per 1M tokens and context length per row.

Demo: in the web suite, a spawned accounts server with the fake provider. Ada opens `#/admin/system`: version, the configured URL beside the one in use ("Same as configured."), disk used and free with a meter, "Back up now" writes a snapshot and the line reads "Last backup today at <HH:MM>, <size>", and the command block shows `openstudio backup <folder>`. On `#/admin/assistant` she adds an OpenRouter key (checked against the fake), searches the 300-model catalog for "deepseek", allows two models, picks a default, turns the assistant on, sets a $0.50 default weekly limit and saves. Bea spends $0.45 through the proxy; Ada's Usage table leads with "$0.45" for Bea, "90% of weekly limit", and Ada gives Bea her own $5.00 limit. Bea's account menu reads "This week: $0.45 of $5.00".

Depends on: phase 4, phase 7, phase 8, phase 10

The scaffold builds on phase 5's scaffold (b1b04ac0: `accountsRequest`, `accountsMcp`, `accountMembers`, and `accountsServer().as(email)`) and on 10a's changes to `local-server-commands.ts` and `local-server-process.ts`. Phase 11 starts from this scaffold's commit. Phase 5's scaffold is merged (c3c61ccc), so phase 9 needs it but not phase 5's lanes.
Scaffold: 1a4ade11 (merged as 981e6b79)
Tag: self-hosted-phase-9

Decisions 2026-12-08 (orchestrator, on this draft):
- Three lanes: a System page, the disk banner and the account menu's usage section; b Assistant settings; c Assistant usage and limits. As one lane the Assistant page would be L.
- Phase 11's provider test plumbing lands in this scaffold: the redirect entry under `apps/api/tests/helpers/`, the Node fake, the `provider` and `env` options, `providerQueue` and `providerRequests`. Phase 11 starts from this scaffold's commit and no longer owns those files. Admin and member requests use phase 5's `server.as(email).request(path, init)`; there is no `accountsAdmin`.
- No test rewrites a real server answer (`.claude/rules/testing.md`: fake only what the app doesn't own). The states the harness couldn't reach come from real configuration or from the OS:
  - URL mismatch: the server starts with a public URL that differs from the address the proxy reaches it on.
  - Low disk: the test entry wraps `statfs` from an env value, so the server itself reports 95% used.
  - Lane c's last week: rows seeded in the server's database by the server's own `recordUsage`, as a seeded case with its reason.
- `restart({ env })` in the harness, for the changed-secret case.
- The disk banner shows in the admin area only. The menu's usage section shows only while the server's assistant is on.
- `usageLines` and `tokenCount` (phase 11's spec, word for word) live in the scaffold's `apps/web/src/assistant/usage-words.ts`, shared by the account menu and phase 11's provider menu.
- A `Meter` primitive joins `src/ui/` and DESIGN.md in the scaffold. Three places draw one: disk used, a member's share of their weekly limit, the account menu.
- Where the boards show something the server doesn't report, the page leaves it out and Gaps lists it. No endpoint is added in this phase.
- Sentences marked (unconfirmed) stay marked; the orchestrator takes them to the user at the end and lanes don't wait on them.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/admin/system/, apps/web/src/library/account-menu/AssistantUsage.tsx, apps/web/src/library/account-menu/assistant-usage.browser.test.tsx | contracts, apps/web/src/admin/member-times.ts, apps/web/src/admin/admin-failure.ts, apps/api/src/routes/system.ts, apps/api/src/routes/backups.ts, apps/api/src/schemas/system.ts, apps/api/src/backup.ts | | gpt-6.1-sol | merged | foreman/rfc12-9a | System page, banner and menu usage browser tests pass |
| b | M (upper end) | apps/web/src/admin/assistant/settings/ | contracts, apps/web/src/assistant/model-groups.ts, apps/web/src/admin/member-times.ts, apps/web/src/admin/admin-failure.ts, apps/api/src/routes/assistant-settings.ts, apps/api/src/assistant-proxy/settings.ts, apps/api/src/assistant-proxy/catalog.ts, apps/api/src/schemas/assistant.ts, packages/assistant/src/adapters/openai-chat.ts | | gpt-6.1-sol | merged | foreman/rfc12-9b | Assistant settings browser tests pass |
| c | M | apps/web/src/admin/assistant/usage/ | contracts, apps/web/src/admin/admin-failure.ts, apps/api/src/routes/assistant-usage.ts, apps/api/src/assistant-proxy/usage.ts, apps/api/src/assistant-proxy/settings.ts, apps/api/src/schemas/assistant.ts | | gpt-6.1-sol | merged | foreman/rfc12-9c | Assistant usage browser tests pass |

Why the files beyond the plan's first cut:
- Both pages plug into files phase 4 owns. `AdminScreen.tsx` renders the Assistant and System tabs disabled with empty panels, and `members.browser.test.tsx` lines 46-47 assert that they are disabled. `AccountMenu.tsx`'s Admin section lists only "Members", and `account-menu.browser.test.tsx` lines 19 and 26 pin that list. Both lanes would edit the same four files, so the scaffold makes those edits once (below) and the lanes own only new folders.
- The account menu's usage section isn't in the first cut. Phase 4 deferred it to phase 9 ("lands in phase 9 through the menu's `header` slot"). It goes to lane a, the smallest lane, as one new component that the scaffold mounts.
- The disk banner isn't in the first cut either. Phase 7 lane b says "The admin banner and the System page UI are phase 9", and the `AdminSystem` board draws it above the "Admin" headline. It belongs to lane a, mounted by the scaffold in `AdminScreen`.
- `apps/web/src/admin/assistant/` splits into `settings/` (lane b) and `usage/` (lane c), with the page component that composes them written by the scaffold.
- The request functions go into `apps/web/src/accounts/api.ts` (scaffold). That file holds the envelope reader (`refuse`, not exported) and `AccountError`, which give field refusals their `field` from `issues[0].path`. A second client in each lane folder would copy it. `apps/web` can't import `apps/api`'s zod types (`workspace-boundary.test.ts`), so the response types are restated there, as phase 4 did for `MemberSummary`.
- The test plumbing and shared seed helper live in `apps/web/src/test/` and `apps/api/tests/helpers/`, which no lane may own while two lanes use them.

#### Scaffold

Phase 9 scaffold (written by me; lanes start from it; run `bun run typecheck`, `bun run test -- design-rules`, and the admin and account-menu browser tests on it before dispatch):

    apps/web/src/accounts/api.ts       types restated from apps/api/src/schemas/system.ts and assistant.ts: Backup, SystemStatus, ProviderKeyInfo,
                                         AllowedModel (= OrganizationModel from @openstudio/assistant/proxy-wire), AssistantSettings, AssistantPolicyInput,
                                         ModelUsage, AssistantUsage, WorkspaceAssistantUsage; CatalogModel = ModelInfo (@openstudio/assistant/model-client).
                                       createAccountsApi gains:
                                         systemStatus(): GET /admin/system -> SystemStatus
                                         takeBackup(): POST /backups -> Backup (201)
                                         assistantConfig(): GET /assistant -> OrganizationAssistant
                                         myAssistantUsage(): GET /me/assistant-usage -> AssistantUsage
                                         assistantSettings(): GET /admin/assistant -> AssistantSettings
                                         setAssistantPolicy(input): PUT /admin/assistant -> AssistantSettings
                                         putProviderKey(provider, key): PUT /admin/assistant/keys/{provider} { key } -> ProviderKeyInfo
                                         deleteProviderKey(provider): DELETE /admin/assistant/keys/{provider} (204)
                                         assistantCatalog(provider, signal?): GET /admin/assistant/catalog/{provider} -> ModelInfo[]
                                         replaceAllowedModels(models): PUT /admin/assistant/models { models } -> AllowedModel[]
                                         setMemberLimit(memberId, weeklyUsd: number | null): PUT /admin/assistant/limits/{memberId} -> { memberId, weeklyUsd }
                                         clearMemberLimit(memberId): DELETE /admin/assistant/limits/{memberId} (204)
                                         workspaceUsage(week?: number): GET /admin/assistant/usage[?week=<ms>] -> WorkspaceAssistantUsage
                                       api.browser.test.tsx gains one round trip per new method against accountsServer() (status and whole body).
    apps/web/src/ui/Meter.tsx          Meter({ label, value, max = 100, valueText? }) on react-aria-components' Meter (1.22.1 ships it): an 8px bar with a
                                         line-control edge on canvas and an ink fill (accounts.css `.mk-meter`); role meter with aria-valuenow,
                                         aria-label = label. The fill width is a style prop: design-rules.test.ts gains the exception "the meter's fill",
                                         and DESIGN.md's style-prop "Do not" row names it. The specimen shows 0, 37 and 100.
    DESIGN.md                          Components row "Meter: an 8px bar with a `line-control` edge on `canvas` and an `ink` fill for a share of a known
                                         whole (disk used, a weekly limit). Always beside the numbers it shows; never the only place they appear."
    apps/web/src/assistant/usage-words.ts  usageLines(usage: MemberUsage): string[], tokenCount(tokens: number): string and the MemberUsage type,
                                         exactly as phase 11's brief specifies them; usage-words.test.ts (web-node) holds phase 11's unit cases
                                         for both (all four branches, S = 0.8 L, S = L; 999, 1,000, 999,499, 999,500, 1,840,000, 2,000,000).
    apps/web/src/admin/AdminScreen.tsx tabs: none disabled; TabPanel 'assistant' renders <AssistantPage api={api} />, 'system' renders <SystemPage api={api} />;
                                         <DiskBanner api={api} /> between the top bar and the h1, on every tab.
    apps/web/src/admin/system/SystemPage.tsx, DiskBanner.tsx   stubs rendering null (lane a)
    apps/web/src/admin/assistant/AssistantPage.tsx   implemented: holds `const [saved, setSaved] = useState(0)` and renders
                                         <AssistantSettings api={api} onSaved={() => setSaved((n) => n + 1)} /> then <AssistantUsage api={api} saved={saved} />
    apps/web/src/admin/assistant/settings/AssistantSettings.tsx   stub rendering null (lane b)
    apps/web/src/admin/assistant/usage/AssistantUsage.tsx         stub rendering null (lane c)
    apps/web/src/library/account-menu/AccountMenu.tsx   the Admin section lists "Members", "Assistant", "System" (each sets #/admin/<tab>);
                                         the header renders <AssistantUsage api={api} /> under the role line
    apps/web/src/library/account-menu/AssistantUsage.tsx   stub rendering null (lane a)
    apps/web/src/admin/members.browser.test.tsx   the shell case asserts Assistant and System are enabled tabs
    apps/web/src/library/account-menu/account-menu.browser.test.tsx   Ada's items ['Agent tokens', 'Change password', 'Members', 'Assistant',
                                         'System', 'Sign out'] and the Admin group ['Members', 'Assistant', 'System']; "System" sets #/admin/system
    apps/api/tests/helpers/redirected-provider-main.ts   phase 11's spec (provider-host fetch redirect from OPENSTUDIO_TEST_PROVIDER_URL, then
                                         `await run()`), plus the disk value: when OPENSTUDIO_TEST_DISK_USED is set (a fraction, 0 to 1), the entry
                                         registers a Bun runtime plugin before importing main.ts whose onLoad, for `apps/api/src/system.ts` only,
                                         changes that file's one `from 'node:fs/promises'` to the sibling shim below and throws
                                         "system.ts no longer imports node:fs/promises; update the test entry." when the specifier isn't there exactly
                                         once. Nothing else in system.ts changes: readDiskSpace, storageWarning and the route run as shipped.
                                         Probe 2026-12-08 on Bun 1.4.2: assigning `statfs` on the `node:fs/promises` namespace throws
                                         "Attempted to assign to readonly property"; patching `require('node:fs/promises').statfs` or `fs.promises.statfs`
                                         doesn't reach an `import * as nodeFs` binding; `syncBuiltinESMExports()` doesn't either; a plugin's
                                         `build.module('node:fs/promises', …)` is refused ("cannot be used to override builtin module"), and onResolve
                                         isn't called for a builtin. The onLoad specifier swap did return the faked value.
    apps/api/tests/helpers/disk-shim.ts  `export * from 'node:fs/promises'` and its own `statfs(path, options)`: calls the real statfs and returns it with
                                         `bavail = bfree = Math.floor(blocks × (1 − used))`, keeping `bsize` and `blocks`, so the server's own arithmetic
                                         reports `used` (OPENSTUDIO_TEST_DISK_USED; it throws "OPENSTUDIO_TEST_DISK_USED must be a number from 0 to 1."
                                         for anything else)
    apps/api/tests/helpers/seed-usage.ts  a Bun script: `bun apps/api/tests/helpers/seed-usage.ts <server.db> <json>` where json is
                                         `{ userId, provider, model, weeksAgo, inputTokens, outputTokens }[]`. It opens the database as main.ts does
                                         (bun:sqlite, busy_timeout 5000), computes `at = weekStart(Date.now()) − weeksAgo × WEEK_MS + DAY_MS` (the Tuesday
                                         of that week) with week.ts, reads the price with store.ts's `readAllowedModel`, and writes each entry through
                                         usage.ts's `recordUsage(db, { userId, provider, model, at, inputTokens, outputTokens,
                                         costMicros: turnCostMicros(...) })`: the same writer and the same week rule real turns use. It refuses a model
                                         that isn't allowed ("<provider>/<model> is not an allowed model.").
    apps/web/src/test/fake-provider.ts   phase 11's spec, unchanged (Node, node:http)
    apps/web/src/test/local-server-process.ts   startLocalServer options gain `env` (phase 11's spec) and `publicUrl?: 'localhost'`.
                                         - With `publicUrl: 'localhost'` the server is spawned with `--public-url http://localhost:<port>`, and
                                           LocalServer gains `publicOrigin` (`http://localhost:<port>`; equal to `origin` otherwise). `origin` stays
                                           `http://127.0.0.1:<port>` for every fetch target, the health poll and the proxy's target and Host header.
                                           Every Origin header the harness sends (accountForm, accountsRequest, the proxy) uses `publicOrigin`, because
                                           the server's originGuard compares Origin to the public URL. The server accepts Host 127.0.0.1 because
                                           publicHostGuard lets any loopback host through. So `url.configured` is `http://localhost:<port>` and
                                           `url.current` is `http://127.0.0.1:<port>`, from real configuration. Links the server builds
                                           (invites) name localhost, so `useLink` isn't supported with this option (it throws
                                           "useLink needs the default public URL.").
                                         - `restart(options?: { folder?; env? })`: `env` is merged over the spawn env for that start and later ones,
                                           so OPENSTUDIO_SECRET can change.
    apps/web/src/test/local-server-commands.ts
                                         - accountsStart(options?: { provider?: true; publicUrl?: 'localhost'; env?: Record<string, string> }); with provider,
                                           phase 11's spec (the fake first, then the redirect entry with OPENSTUDIO_TEST_PROVIDER_URL); with env alone
                                           (OPENSTUDIO_TEST_DISK_USED) the redirect entry with that env and no fake.
                                         - providerQueue(key, path, response), providerRequests(key) (phase 11's spec).
                                         - accountsRequest (phase 5): body is parsed JSON when the response's content-type is application/json, else
                                           the text, else null for an empty body (a turn's SSE answer is text; phase 5's callers all get JSON and are
                                           unchanged).
                                         - accountsSeedUsage(key, entries: { email; provider; model; weeksAgo; inputTokens; outputTokens }[]):
                                           resolves each email to its member id through `GET /admin/members` as the admin, then runs seed-usage.ts on
                                           `<folder>/.openstudio/server.db`, and throws with its stderr on a non-zero exit.
                                         - localRestart(token, env?) passes env through; a restart drops that server's cached member sessions and
                                           agent tokens (phase 5's maps), since a new secret ends them.
    apps/web/src/test/local-server.ts  accountsServer(options?: { as?; provider?: true; publicUrl?: 'localhost'; env? }) keeps phase 5's as(email) and
                                         returns, with provider, provider: { queue, requests }; seedUsage(entries); and restart({ env }), which
                                         restarts, signs the page's member in again and replaces the page's openstudio-server meta with the new tag
    apps/web/src/test/organization-assistant.ts   seed helpers both assistant lanes, lane a and phase 11 use (`admin` is
                                         `server.as(server.accounts.admin.email)`; `json(method, body)` returns
                                         `{ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }`):
                                         OPENROUTER_KEY = 'sk-or-v1-' + 'a'.repeat(64); json(method, body);
                                         enableAssistant(server, { models?, defaultModel?, defaultWeeklyLimitUsd?, sendRows?, ownKeys? }) runs phase 11's
                                           four seed steps through admin.request and asserts each status;
                                         textFrames(text, promptTokens, completionTokens): OpenAI chat chunks as phase 11 describes;
                                         spend(server, email, model, promptTokens, completionTokens): queues textFrames on
                                           /openrouter.ai/api/v1/chat/completions and posts one turn through server.as(email).request('/assistant/turn',
                                           json('POST', body)), asserting 200 and that the text holds a `done` frame.
    apps/web/src/test/local-server.browser.test.tsx   one case per new option, each seen failing once:
                                         - provider: a queued /openrouter.ai/api/v1/key answer makes admin.request('/admin/assistant/keys/openrouter',
                                           json('PUT', { key })) answer 200, and provider.requests() holds exactly that request with
                                           `authorization: Bearer <key>`;
                                         - the entry without OPENSTUDIO_TEST_PROVIDER_URL refuses to start with "OPENSTUDIO_TEST_PROVIDER_URL is not set."
                                           (only when provider is asked for; env-only starts don't need it);
                                         - env { OPENSTUDIO_TEST_DISK_USED: '0.95' }: admin.request('/admin/system') has `warning: 'low'` and
                                           `Math.round((total − free) / total × 100)` 95;
                                         - publicUrl 'localhost': `url` is `{ configured: 'http://localhost:<port>', current: 'http://127.0.0.1:<port>' }`,
                                           and a write (`POST /me/tokens`) as Ada still answers 201;
                                         - seedUsage one entry a week ago: admin.request('/admin/assistant/usage?week=<last week>') lists it with the
                                           allowlist price, `turns: 1`, and this week's report doesn't;
                                         - restart({ env: { OPENSTUDIO_SECRET: <new> } }): the page's member is signed in again and
                                           `GET /admin/assistant` shows the stored key `readable: false`.

Phase 11's row then drops `apps/web/src/test/fake-provider.ts`, `local-server.ts`, `local-server-commands.ts`, `local-server-process.ts` and `apps/api/tests/helpers/redirected-provider-main.ts` from Owns, moves them to Reads, and imports `usageLines`/`tokenCount` from `usage-words.ts`. The revised phase 11 section is in phase11-brief-v2.md.

Why the redirect entry and not another fake, for phase 9 and 11 alike: the `apps/api` tests fake providers by injecting `connect` into `AccountsDeps` (`connectTo(fake)` in `tests/helpers/fake-provider.ts`), which a spawned server can't take. `main.ts` builds `connect: (provider, key) => createModelClient(provider, { key })` per call (line 538) and has no base-URL setting, and adding one would be a product change for tests. The entry replaces `globalThis.fetch` before calling `run()` (exported at line 991; `if (import.meta.main)` at 1020 stays false when imported), so the real server, guard, keyring and usage code all run. Only the provider host is fake. The Bun fake can't be reused because the browser suite's Node side runs on Node. The disk shim uses the same entry: `statfs` is the OS's, and the shim changes only what it returns.

Every lane's brief: copy marked **(unconfirmed)** is not on the approved boards; the orchestrator gets the user's sign-off or replaces it before merge. Every other quoted string is the board's, used exactly. Formats: dates "7 December" (en-GB, `memberDate`), times 24-hour `HH:MM` (`memberTime`), in the browser's time zone except the usage week's start, which is a UTC date.

#### Lane a brief

- **Goal:** an admin sees the server's state on `#/admin/system` and takes a backup there; every admin tab shows the disk banner while the data folder's disk is at least 90% full; a member's account menu shows this week's assistant spend when the workspace assistant is on.
- **Interface:**
  - Scaffold, read-only: `AccountsApi.systemStatus`, `takeBackup`, `assistantConfig`, `myAssistantUsage`; `SystemStatus`, `Backup`, `AssistantUsage`; `Meter`; `usageLines`, `tokenCount`; `adminFailure`; `memberDate`, `memberTime`; `Notice`, `Button`, `CodeBlock`, `Badge`, `Working`.
  - Implement the stubs `SystemPage({ api })`, `DiskBanner({ api })` and `AssistantUsage({ api })` (the menu's, in `library/account-menu/`).
  - New in `admin/system/`: `sizes.ts` with `bytesLabel(bytes: number): string` and `uptimeLabel(startedAt: number, now: number): string`, and `pastLabel(timestamp, now)` ("today at HH:MM", "yesterday at HH:MM", "on <d Month> at HH:MM"); `use-system-status.ts` shared by the page and the banner.
- **Behavior:**
  - **Loading.** `SystemPage` and `DiskBanner` each call `systemStatus()` on mount (two requests on the System tab; accepted). The page shows the `Working` indicator "Reading the server's status" **(unconfirmed)** until it answers.
  - **Refusals.** The page shows `adminFailure(cause)` as a danger notice and no sections: `ForbiddenError` "Your role does not allow this.", `SignedOutError` "Signed out. Sign in again to save.", anything else the fixed sentence (logged). The banner renders nothing on any failure and logs only unexpected ones (not `ForbiddenError` or `SignedOutError`).
  - **Sections** (each an `h2` with its help under it, as the board's two-column section):
    - Version: `status.version` in `type-data`.
    - Address: help "The configured public URL comes from OPENSTUDIO_PUBLIC_URL." Rows "Configured" `url.configured` and "In use by this page" `url.current`, both mono. Equal: "Same as configured." Different: the "In use" value in `warning`, and a warning `Notice` titled "This page is open at a different address" with body "Invite and reset links, and sign-in, use <configured>. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it."
    - Storage: help "The data folder holds charts, themes, the database and, unless OPENSTUDIO_BACKUP_DIR is set, backups." With `disk`: "<total − free> used of <total> on the disk holding <storage.folder>" in `ink` 600, then "<free> free" in `muted`, then `Meter` labelled "Disk used" at `Math.round((total − free) / total × 100)`. Then "The data folder holds <usedBytes>, not counting backups." **(unconfirmed; the board's breakdown table is a gap)**. With `disk: null`: "Disk space can't be read on this system." **(unconfirmed)** and no meter.
    - Backups: help "A snapshot of the database, charts, themes and settings. Restore one by unpacking it into an empty data folder." (board; see Gaps: snapshots are plain folders and restore is `openstudio restore`, so the user should confirm a corrected sentence). Then the primary "Back up now" with, beside it, "Last backup <pastLabel(last.createdAt)>, <bytesLabel(last.bytes)>", or "No backups yet." **(unconfirmed)** when `last` is null. Then "Snapshots go to <backups.directory>. Set OPENSTUDIO_BACKUP_DIR to keep them on a second volume." with the directory in mono. Then a `CodeBlock` titled "From the command line on the host" holding `backups.command` exactly (the board's sample `openstudio backup /mnt/backups/openstudio` is wrong: the argument is the data folder, and the server already sends the right command, Docker or not).
    - Health: a table `aria-label` "Health" **(name unconfirmed)** with rows `[name, badge, detail]`:
      - "Database", `Badge` done "OK", "server.db, <bytesLabel(database.bytes)>, schema version <database.schema>"
      - "Disk", `Badge` done "OK" (or warning "<p>% used" when `warning === 'low'`, or neutral "Unknown" **(unconfirmed)** when `disk` is null), "<free> free" (or empty)
      - "Running since", no badge, "<memberDate(startedAt)> at <memberTime(startedAt)>, <uptimeLabel>"
  - **Back up now.** Pressing it disables the button and shows `Working` "Backing up. Saves wait until the copy is done, about a minute." (board; "about a minute" is the board's guess, not something the server reports). On 201 it reloads the status, so the last-backup line moves to the new snapshot. A refusal shows `adminFailure`'s message as a danger notice under the button row and re-enables it: `backup_running` "A backup is already running. Wait for it to finish.", `backup_failed` "Cannot write the backup to <directory>. Check that the folder exists and OpenStudio can write to it.", `insufficient_storage` "There is not enough space for the backup in <directory>. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk." (all three are typed refusals whose message reaches the envelope: `accountFailure` and `statusFor`).
  - **Disk banner** (`DiskBanner`): only when `storage.warning === 'low'` and `disk` is set. The page itself never computes the threshold; the server's 90% rule is the only rule. A warning `Notice` titled "The data folder's disk is <p>% full" with body "<free> free on the disk holding <storage.folder>. Saves stop when it is full. Delete old snapshots in <backups.directory>, or move backups to a second volume with OPENSTUDIO_BACKUP_DIR. Only admins see this." `p` is computed as for the meter. It shows on every admin tab.
  - **`bytesLabel`** (decimal units): under 1,000 "<n> bytes"; under 1,000,000 `Math.round(n / 1e3)` "KB"; under 1e9 `Math.round(n / 1e6)` "MB"; under 1e12 one decimal of `n / 1e9` with a trailing ".0" dropped, "GB" ("18.4 GB", "50 GB"); else the same for "TB". Rounding up across a unit boundary moves to the next unit (999,600 is "1 MB", not "1000 KB").
  - **`uptimeLabel`**: under an hour "<n> minutes" ("1 minute"), under a day "<n> hours" ("1 hour"), else "<n> days" ("1 day"); floors. Only "2 days" is on the board; the other bands are **(unconfirmed)**.
  - **Account menu usage** (`library/account-menu/AssistantUsage`, rendered by the scaffold inside the menu's header):
    - On mount, `assistantConfig()` then, when `enabled`, `myAssistantUsage()`. It renders nothing while loading, when the assistant is off, or on any failure (logged once with `console.warn('Could not read assistant usage.', cause)` for unexpected failures only).
    - It renders a `type-label-strong` "Assistant", then `usageLines(usage)[0]`, then, when `limitUsd` is not null, `Meter` labelled "<p>% of this week's limit" (`p = limitUsd === 0 ? 100 : Math.min(100, Math.round(spentUsd / limitUsd × 100))`), then the remaining lines in `type-caption text-muted`.
- **Every user-visible sentence:**
  - Board: "Admin", "System", "Version", "Address", "The configured public URL comes from OPENSTUDIO_PUBLIC_URL.", "Configured", "In use by this page", "Same as configured.", "This page is open at a different address", "Invite and reset links, and sign-in, use <configured>. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it.", "Storage", "The data folder holds charts, themes, the database and, unless OPENSTUDIO_BACKUP_DIR is set, backups.", "<used> used of <total> on the disk holding <folder>", "<free> free", "Disk used" (meter label), "Backups", "A snapshot of the database, charts, themes and settings. Restore one by unpacking it into an empty data folder.", "Back up now", "Last backup <today at HH:MM>, <size>", "Backing up. Saves wait until the copy is done, about a minute.", "Snapshots go to <dir>. Set OPENSTUDIO_BACKUP_DIR to keep them on a second volume.", "From the command line on the host", "Copy", "Health", "Database", "OK", "server.db, <size>, schema version <n>", "Disk", "<p>% used", "Running since", "<d Month> at <HH:MM>, <n> days", "The data folder's disk is <p>% full", "<free> free on the disk holding <folder>. Saves stop when it is full. Delete old snapshots in <dir>, or move backups to a second volume with OPENSTUDIO_BACKUP_DIR. Only admins see this.", and in the account menu "Assistant", "<p>% of this week's limit" and the `usageLines` sentences (board, as phase 11 lists them).
  - Unconfirmed: "Reading the server's status", "The data folder holds <size>, not counting backups.", "Disk space can't be read on this system.", "No backups yet.", "Unknown", "Health" as the table's accessible name, "yesterday at" and "on <d Month> at" in the last-backup line, uptime in minutes and hours.
  - Server sentences shown as is: the three backup refusals above, "Your role does not allow this.", "Signed out. Sign in again to save.", "OpenStudio could not complete the request. Try again, or reload the page."
- **Test cases** (`admin/system/system.browser.test.tsx` with `accountsServer()` and `renderStudio({ hash: '#/admin/system' })`; menu cases in `library/account-menu/assistant-usage.browser.test.tsx`; units in `admin/system/sizes.test.ts`, web-node, as `member-times.test.ts` is):
  1. **The whole page from the real server.** Read `server.request('/admin/system')` first for the values that drift (disk, sizes). Assert:
     - the tab System selected;
     - the version equals the tag's `version`;
     - Configured and In use both `http://127.0.0.1:<port>` with "Same as configured." (by default the proxy's Host is the public URL's host);
     - the storage line matches `^\d+(\.\d)? (bytes|KB|MB|GB|TB) used of \d+(\.\d)? (KB|MB|GB|TB) on the disk holding <folder>$`;
     - "No backups yet.";
     - the directory line with `<folder>/backups`;
     - the code block's text exactly `openstudio backup <folder>`;
     - the Health table's three rows (sizes by pattern, schema exactly the body's `database.schema`).
     - No banner, asserted after the page has rendered.
  2. **Back up now, held then released.** Wrap `fetch` so `POST /_studio/v1/backups` waits on a promise the test resolves; the real request then goes through. This holds the request, not a fake answer. Press "Back up now": the button is disabled and the working sentence shows. Release. The line reads `Last backup today at HH:MM, <size>` (pattern), the button is enabled, and `commands.localRead(server.key, 'backups/<name>/backup.json')` parses with the `name` from a fresh `server.request('/admin/system')`.
  3. **A failed backup shows the server's sentence.** `commands.localWrite(server.key, 'backups', 'not a folder')` turns the backup directory into a file. Press: the danger notice reads exactly "Cannot write the backup to <folder>/backups. Check that the folder exists and OpenStudio can write to it.", "No backups yet." still shows, and the button is enabled.
  4. **A member is refused.** `accountsServer({ as: 'member' })`, `#/admin/system`: "Your role does not allow this." and no "Version" heading; no banner.
  5. **Signed out.** `server.signOut(ada)`, then press "Back up now" on a page that rendered first: "Signed out. Sign in again to save."
  6. **Address mismatch, from configuration.** `accountsServer({ publicUrl: 'localhost' })`: the server's public URL is `http://localhost:<port>` and the proxy reaches it at `127.0.0.1:<port>`.
     - Configured `http://localhost:<port>`, In use `http://127.0.0.1:<port>` in `warning`.
     - The notice's exact title "This page is open at a different address" and body "Invite and reset links, and sign-in, use http://localhost:<port>. Open the server there, or set OPENSTUDIO_PUBLIC_URL to the address people use and restart it."
     - No "Same as configured.", asserted after the notice shows.
  7. **The low disk, from the server.** `accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } })`. The disk total is the host's, so read `admin.request('/admin/system')` once for `total` and `free`, which the shim fixes at 95% used.
     - The banner's exact title "The data folder's disk is 95% full" and body "<free> free on the disk holding <folder>. Saves stop when it is full. Delete old snapshots in <folder>/backups, or move backups to a second volume with OPENSTUDIO_BACKUP_DIR. Only admins see this.", with `<free>` matching the size pattern.
     - It shows on `#/admin/system`, and after clicking the Members tab, on Members too.
     - The Health Disk badge reads "95% used"; the meter is named "Disk used" at 95.
     - **Near miss:** `OPENSTUDIO_TEST_DISK_USED: '0.89'`: the server sends `warning: null`. No banner, asserted after the Storage line has rendered, and the badge reads "OK".
  8. **Menu usage, near the limit.** `accountsServer({ provider: true })`, `enableAssistant(server, { defaultWeeklyLimitUsd: 0.5, models: [Kimi at $3 / $15], defaultModel: Kimi })`, `spend(server, ada, kimi, 100000, 10000)` ($0.45; Ada's turn through `server.as(ada).request`, a real turn). Open the account menu. The header's text after the role line is exactly "Assistant", "This week: $0.45 of $0.50", then a meter named "90% of this week's limit", then "$0.05 left, 110k tokens. Resets Monday 00:00 UTC."
  9. **Menu usage at the limit, then no limit.** After case 8's turn, `spend(server, ada, kimi, 20000, 0)` ($0.06; total $0.51 exactly, since the server sums integer microdollars). Reopen the menu: "This week: $0.51 of $0.50", a meter named "100% of this week's limit", "130k tokens this week." and "You've used this week's assistant budget. It resets Monday 00:00 UTC.", in that order; this is the transition from case 8's near state. Then `admin.request('/admin/assistant', json('PUT', { …the seeded policy, defaultWeeklyLimitUsd: null }))`; reopen: "This week: $0.51", no meter, "No weekly limit. 130k tokens. The week starts again Monday 00:00 UTC."
  10. **Assistant off means no section.** A fresh server (never turned on): the header is exactly name, email, role, asserted after the menu opens. A member (`as: 'member'`) on an enabled server sees the section and no Admin group.
  11. **Units** (web-node): `bytesLabel` at 0, 999, 1,000, 999,499, 999,600, 1,000,000, 18,400,000,000, 50,000,000,000 and 1.2e12; `uptimeLabel` at 59 s, 60 s, 59 min, 1 h, 23 h 59 min, 24 h and 2 days; `pastLabel` today, yesterday across midnight and a date earlier this year, with a pinned `now`.
- **Entry points:** `SystemPage`, `DiskBanner` on each admin tab, "Back up now", the account menu's header, `bytesLabel`, `uptimeLabel`, `pastLabel`.
- **Invalid inputs:** a status with `disk: null`; `last: null`; `total` 0 (treated as null: no meter, no banner); a backup refused while another is running (409 sentence shown); a `systemStatus` answer that isn't JSON (`StoreUnavailableError`, the fixed sentence); `/me/assistant-usage` failing while `/assistant` is on (no section, one warn).
- **Mutations the tests must catch:**
  - the banner computes its own threshold instead of reading `warning` (case 7's near miss passes a computed 89%, so also check by inverting the condition);
  - the banner shows only on the System tab (case 7);
  - the command block shows a made-up command instead of `backups.command` (case 1);
  - the last backup line isn't refreshed after a backup (case 2);
  - the button stays disabled after a refusal (case 3);
  - "Same as configured." shown when the URLs differ (case 6);
  - the menu section shows while the assistant is off (case 10), or the meter is drawn without a limit (case 9);
  - `bytesLabel` prints "1000 KB" (case 11).
- **Decisions already made:**
  - The banner is in the admin area only (orchestrator, 2026-12-08).
  - The menu's usage section shows only while the server's assistant is on (orchestrator, 2026-12-08).
  - The page shows only what `SystemStatus` holds; image tag and platform, the per-kind storage table, "Data folder: Writable" and "Live connections" are gaps, not drawn.
  - `process.rssBytes` isn't shown (the board draws no memory line).
- **Out of scope:** new server fields; restore from the browser; listing or deleting snapshots; scheduled backups; the editor's out-of-space notice.
- **Done when:** `bun run test -- --project web-browser src/admin/system src/admin/members.browser.test.tsx src/library/account-menu --maxWorkers=4`, `bun run test -- --project web-node src/admin/system/sizes.test.ts` and `bun run test -- design-rules` pass, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900: the sections sit in the board's two columns; the meter spans the right column; the banner sits above "Admin" and reserves no space when absent; a long folder path or command wraps or scrolls inside the code block without widening the page; the working sentence sits beside the disabled button without moving it; the menu's usage block lines up under the role line.
- **Review:** phase.

#### Lane b brief

- **Goal:** on `#/admin/assistant`, an admin manages the organization's provider keys, chooses which models members may use from each keyed provider's full catalog (searchable, filterable, with prices per 1M tokens and context length), picks the default model, sets the three policy switches and the default weekly limit, and saves them.
- **Interface:**
  - Scaffold, read-only: `AccountsApi.assistantSettings`, `setAssistantPolicy`, `putProviderKey`, `deleteProviderKey`, `assistantCatalog`, `replaceAllowedModels`; the restated types; `AccountError` (field from `issues[0].path`); `adminFailure`; `Meter` is not used here.
  - Existing, read-only: `modelRow`, `matchesQuery`, `contextLabel` (`apps/web/src/assistant/model-groups.ts`); `PROVIDERS` labels; `ORGANIZATION_PROVIDERS`; `memberDate`; `ui` `TextField` (password type), `Button`, `Checkbox`, `Switch`, `Select`, `NumberField`, `Notice`, `Badge`, `Working`.
  - Implement the stub `AssistantSettings({ api, onSaved })`. New files only in `admin/assistant/settings/`.
- **Behavior:**
  - **Load.** `assistantSettings()`, then `assistantCatalog(p)` for each provider whose key is `readable`, in parallel, each with its own state (loading, loaded, failed with message). A provider key saved in this session starts its catalog load at once.
  - **Provider keys** (help "Members' assistant requests go through this server with these keys. A saved key is encrypted and never shown again."). One row per provider in the board's order: Anthropic, OpenAI, OpenRouter, Google Gemini (`PROVIDERS[p].label`).
    - No key: "No key", button "Add key".
    - Saved and readable: "Saved <memberDate(updatedAt)>", buttons "Replace key" and "Remove".
    - Unreadable: status "Can't be decrypted" then the date, same buttons. Plus a warning `Notice` above Provider keys, per unreadable key: title "The <Label> key can't be decrypted", body "OPENSTUDIO_SECRET changed after the key was saved, so this server can't read it. Members can't use <Label> models until you enter the key again with Replace key."
    - Add or Replace opens an inline form in the row: a password `TextField` labelled "<Label> key", "Save key", "Cancel", and the help "The key is encrypted on this server when you save it. Nobody can see it again, you included; to change it, replace it." Save calls `putProviderKey`. A refusal with `field === 'key'` shows under the field and the form stays open (the provider's own refusal, "<Label> refused this key: “…” Check that you copied all of it.", or "Paste the whole API key."). Any other refusal (502 `provider_unavailable` with the provider's message, "<Label> did not answer in 15 seconds.") shows as a danger notice in the row. On success the form closes, the settings reload and that provider's catalog loads. The typed key is cleared from state on close.
    - Remove calls `deleteProviderKey` at once (no confirm; the board draws none), then reloads. Allowed models of that provider stay listed (the server keeps them) and keep their stored prices.
  - **Models** (help "Members can choose only allowed models. The server refuses a request for any other. Prices are per million tokens, from each provider's list; they are what the weekly limit counts.").
    - The list is every loaded catalog model plus every allowed model not in a loaded catalog (with its stored label and prices), grouped by provider in the key order above, in catalog order within a provider.
    - Row columns: an "Allowed" checkbox labelled "Allow <name>", "Model" (`modelRow(model).name`, with the id under it in mono), "Provider" (the organization provider's label, see Decisions), "Input per 1M" and "Output per 1M" as "$" + `toFixed(2)`, "Context" as `contextLabel` or empty. A catalog model without `pricing` can't be allowed: its checkbox is disabled and its price cells read "No price" **(unconfirmed)**.
    - Allowing a model stores `{ provider, id, label: modelRow(model).name, pricing, contextLength: model.contextLength ?? null }`.
    - Controls above the table: a search field labelled "Search models" (`matchesQuery`, all tokens across name and id); a `Select` labelled "Provider" with "All providers" and each provider in the list; a `Checkbox` "Allowed only"; and the count "<a> of <n> allowed", or "<a> allowed" while any catalog is loading or failed.
    - Under the table: "Allow all <k> shown" (allows every shown row that can be allowed; "Allow all shown" and disabled when none), "Clear shown" (un-allows every shown row), and "Showing <k> of <n>".
    - No match while searching: `No models match "<query>". The search looks at names and model ids across all <n> models.` with "Clear search", which empties the field and focuses it.
    - A loading catalog: `Working` "Loading models from <Label>" in the table's place for that provider's rows.
    - A failed catalog: a warning `Notice` titled "<Label>'s model list can't be fetched" with body "<server message> Models you already allowed keep working. To allow others, try again." **(the body is unconfirmed; the board's "in 20 seconds" and "at prices from the list fetched <date>" don't match the server, see Gaps)** and "Try again", which reloads that catalog. While any catalog failed, the footer reads "Showing <k> of <k> allowed. The rest of the list shows once it loads" (board text, no full stop as drawn).
    - The list can hold hundreds of rows (OpenRouter); render it as a plain table like `MembersTable`. Virtualization is out of scope unless the by-eye check finds the page slow.
  - **Default model:** a `Select` labelled "Default model" listing the currently allowed models (form state) by name, placeholder "No default model" **(unconfirmed)**. Un-allowing the default clears it.
  - **Policy** (help "Applies to every member. Two of these are followed by the editor but can't be enforced by the server yet."): `Switch` "Assistant on" with "Members see the assistant and use it with the keys above. Off, the panel says the assistant is turned off for this workspace."; `Switch` "Send sample rows", `Badge` "Advisory in this version", "The editor won't send rows from a member's data to the model. The server can't check this: requests reach it already built for the provider, so it can't tell rows apart from the rest."; `Switch` "Members may not use their own key", same badge, "The editor hides the option to add a personal key. It can't stop a browser from calling a provider directly." This switch is the inverse of `ownKeys`: on means `ownKeys: false`.
  - **Weekly limit** (help "Optional. Spend counts input and output tokens at each model's price, across models. The week resets Monday 00:00 UTC, a fixed time rather than a rolling window, so members know when their budget comes back."): "Per member", a `NumberField` labelled "Weekly limit per member, US dollars" (`minValue` 0, `step` 0.01, optional: empty is null), followed by "USD a week, the default for every member. Resets Monday 00:00 UTC", and the help "Clear it for no limit. A member can spend it in one day or spread it over the week. At the limit, the assistant tells them the weekly limit is used up and that it resets Monday 00:00 UTC. A turn that is already running finishes, so spend can go a little past it. Give one member a different limit under Usage."
  - **Save changes** (the screen's primary): models, default model, switches and default limit are one form. "Unsaved changes" shows beside the button while the form differs from the last loaded settings, and the button is disabled when it doesn't.
    - On press: when the allowed list changed, `replaceAllowedModels` with the allowed rows in list order (that order becomes members' picker order). Then `setAssistantPolicy` with all five fields (the route takes all five every time). Then reload the settings and call `onSaved()`.
    - Refusals: `field` `defaultWeeklyLimitUsd` ("Enter a weekly limit in dollars, such as 25.") under the limit field; `defaultModel` ("Choose a default model from the allowed models.") under the select; `models` ("Each model can be listed once.") and anything else as a danger notice above the button.
    - When the models PUT succeeds and the policy PUT fails, the page reloads the settings so it shows what the server holds, and keeps the form's unsaved policy values with "Unsaved changes" **(the two writes aren't one transaction; see Decisions)**.
- **Every user-visible sentence:**
  - Board: "Provider keys", "Members' assistant requests go through this server with these keys. A saved key is encrypted and never shown again.", "Anthropic", "OpenAI", "OpenRouter", "Google Gemini", "Saved <d Month>", "No key", "Add key", "Replace key", "Remove", "<Label> key" (field name), "Save key", "Cancel", "The key is encrypted on this server when you save it. Nobody can see it again, you included; to change it, replace it.", "Can't be decrypted", "The <Label> key can't be decrypted", "OPENSTUDIO_SECRET changed after the key was saved, so this server can't read it. Members can't use <Label> models until you enter the key again with Replace key.", "Models", "Members can choose only allowed models. The server refuses a request for any other. Prices are per million tokens, from each provider's list; they are what the weekly limit counts.", "Search models", "Provider", "All providers", "Allowed only", "<a> of <n> allowed", "<a> allowed", "Allowed", "Model", "Input per 1M", "Output per 1M", "Context", "Allow <name>", "Allow all <k> shown", "Allow all shown", "Clear shown", "Showing <k> of <n>", "No models match "<q>". The search looks at names and model ids across all <n> models.", "Clear search", "Loading models from <Label>", "<Label>'s model list can't be fetched", "Try again", "Showing <k> of <k> allowed. The rest of the list shows once it loads", "Default model", "Policy", "Applies to every member. Two of these are followed by the editor but can't be enforced by the server yet.", "Assistant on", "Members see the assistant and use it with the keys above. Off, the panel says the assistant is turned off for this workspace.", "Send sample rows", "Advisory in this version", "The editor won't send rows from a member's data to the model. The server can't check this: requests reach it already built for the provider, so it can't tell rows apart from the rest.", "Members may not use their own key", "The editor hides the option to add a personal key. It can't stop a browser from calling a provider directly.", "Weekly limit", "Optional. Spend counts input and output tokens at each model's price, across models. The week resets Monday 00:00 UTC, a fixed time rather than a rolling window, so members know when their budget comes back.", "Per member", "Weekly limit per member, US dollars", "USD a week, the default for every member. Resets Monday 00:00 UTC", "Clear it for no limit. A member can spend it in one day or spread it over the week. At the limit, the assistant tells them the weekly limit is used up and that it resets Monday 00:00 UTC. A turn that is already running finishes, so spend can go a little past it. Give one member a different limit under Usage.", "Save changes", "Unsaved changes".
  - Unconfirmed: "No price", "No default model", the failed-catalog body.
  - Server sentences shown as is: the key refusals above, "<Label> did not answer in 15 seconds.", "Add an <Label> key first." (a catalog asked for after its key was removed in another tab), "The server can't read its <Label> key. Ask an admin to enter it again.", the three field sentences above, "Your role does not allow this.", "Signed out. Sign in again to save.", "Resource not found." (removing a key another tab removed).
- **Test cases** (`admin/assistant/settings/*.browser.test.tsx`, each `accountsServer({ provider: true })` and `renderStudio({ hash: '#/admin/assistant' })`; catalog fixture: a local `openRouterModels(n)` that builds `n` tool-capable entries with `pricing` strings and `context_length`, plus one without tools and one `:batch`, as `apps/api/tests/assistant-proxy/settings/catalog.test.ts` shapes them):
  1. **A fresh server.** Every key row reads "No key" with "Add key" (whole row list in order). The Models table holds no rows and the count reads "0 allowed". The three switches are off, off and off: assistant off, rows sent (so "Send sample rows" on), own keys allowed (so "Members may not use their own key" off). Assert the exact checked set. The limit field is empty and "Save changes" is disabled.
  2. **Adding a key loads its catalog.** Queue `/openrouter.ai/api/v1/key` 200, then `/openrouter.ai/api/v1/models` with `openRouterModels(300)`. "Add key" on OpenRouter, type the key, "Save key".
     - The row reads "Saved <today>" with "Replace key" and "Remove", and no element holds the key text.
     - The count reads "0 of 300 allowed".
     - `provider.requests()` is exactly the key check then the model list, each with `authorization: Bearer <key>`.
  3. **A refused key keeps the form open.** Queue a 401 `{ error: { message: 'No auth credentials found' } }`. The field's error reads exactly "OpenRouter refused this key: “No auth credentials found” Check that you copied all of it." The row still reads "No key", and `admin.request('/admin/assistant')` lists no keys.
  4. **Search, filter and allow.**
     - Search "deepseek": exactly the fixture's DeepSeek rows show, "Showing <k> of 300".
     - "Allow all <k> shown". Search "kimi" and allow one row by its checkbox. "Allowed only" with an empty search shows exactly those rows, in list order.
     - Choose Default model "DeepSeek V4.1 Flash". Turn "Assistant on" on and "Members may not use their own key" on. Type 0.5 in the limit field. "Unsaved changes" shows; "Save changes".
     - `admin.request('/admin/assistant')`'s whole body: the models in list order with names as labels, prices and context lengths; `defaultModel`; `enabled: true`, `sendRows: true`, `ownKeys: false`; `defaultWeeklyLimitUsd: 0.5`.
     - Remount the page: the same state shows, and "Unsaved changes" is gone.
  5. **No match.** Search "deepsek-v5": the exact no-match sentence with 300, "Allow all shown" disabled, "Showing 0 of 300". "Clear search" empties and focuses the field.
  6. **Merged providers.** With OpenRouter keyed, also key Anthropic: queue `/api.anthropic.com/v1/models` for the check and again for the catalog with the tested ids. The Provider select lists "All providers", "Anthropic" and "OpenRouter". Choosing "Anthropic" shows only Anthropic rows, priced from the server's table (`claude-sonnet-5-5` at $2.00 / $10.00, with an empty Context cell).
  7. **A model without a price can't be allowed.** An OpenRouter entry with no `pricing`: its checkbox is disabled and its cells read "No price".
  8. **A failed catalog keeps the allowed models.** Seed with `enableAssistant` (two allowed OpenRouter models). Queue the catalog as 529. The warning title and body show, the two allowed rows still show with their stored prices, and the footer reads "Showing 2 of 2 allowed. The rest of the list shows once it loads". "Try again" with a queued good list shows the full count.
  9. **An unreadable key.** Seed the OpenRouter key with `enableAssistant`, then `server.restart({ env: { OPENSTUDIO_SECRET: <another 64 hex characters> } })`: the real way a key becomes unreadable (phase 8's keyring derives from the secret). Then `renderStudio`.
     - The notice "The OpenRouter key can't be decrypted" and its exact body show, and the row reads "Can't be decrypted".
     - `provider.requests()` holds no catalog request, asserted after the notice shows.
     - "Replace key" with a queued key check makes the row "Saved <today>" and loads the catalog.
  10. **Save refusals.** The limit field can't send an invalid value through `NumberField` clamping, so send a policy `PUT` with 25.555 through `admin.request('/admin/assistant', json('PUT', …))` first as the positive control for the server's sentence. Then, in the page, allow a model, choose it as default, un-allow it in another tab via `admin.request('/admin/assistant/models', json('PUT', { models: [] }))`, and press Save: the stale default yields "Choose a default model from the allowed models." under Default model. (If the page's own models PUT runs first and re-allows it, this case instead asserts that the save succeeds with the page's list; decide at lane start and say which in the handback.)
  11. **Removing a key keeps its allowed models.** "Remove" on OpenRouter: the row reads "No key"; Models still lists the allowed rows with stored prices; the server's settings list no key and the same models.
  12. **A member is refused.** `as: 'member'`: "Your role does not allow this." and no "Provider keys" heading.
- **Entry points:** `AssistantSettings`; every button, field, switch and select above; the catalog loads and retries.
- **Invalid inputs:** a blank or 513-character key (the server's "Paste the whole API key."); a catalog with duplicate ids across providers (both rows show; allowing both is legal, since the key is `(provider, id)`); a catalog entry with `pricing` but no `contextLength`; a 404 "Add an OpenRouter key first." when another tab removed the key mid-load (shown in that provider's failure notice); a settings reload that fails after a save (the fixed sentence, the form kept).
- **Mutations the tests must catch:**
  - the own-key switch not inverted (case 4's `ownKeys: false`);
  - the policy PUT sent before the models PUT, so a newly allowed default is refused (case 4);
  - search on name only, not id (case 4 uses an id fragment);
  - "Allow all shown" acting on every row instead of shown rows (case 4's whole list);
  - the key kept in the DOM after save (case 2);
  - a failed catalog hiding the allowed rows (case 8);
  - catalogs loaded for unreadable keys (case 9);
  - a removed key's models dropped from the list (case 11).
- **Decisions already made:**
  - Keys save on their own; everything else saves with "Save changes".
  - The Provider column and filter use the organization provider (whose key pays), not the model's vendor. The board shows the vendor ("DeepSeek") for OpenRouter rows; the vendor stays visible in the id.
  - Context reads `contextLabel`'s "200K", matching the editor's picker, not the board's "200k".
  - The models then policy writes aren't atomic. A failure between them leaves the new list with the old policy; the page shows what the server holds.
  - No price editing (the server allows it; no board draws it): Gaps.
- **Out of scope:** usage and per-member limits (lane c); the editor (phase 11); organization custom endpoints.
- **Done when:** `bun run test -- --project web-browser src/admin/assistant/settings src/admin/members.browser.test.tsx --maxWorkers=4` and `bun run test -- design-rules` pass, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900: the key rows line up as on the board; the inline key form doesn't shift other rows; a 300-row catalog scrolls with the page and the search stays usable; long model ids truncate with the full id on hover; "Unsaved changes" sits beside the button without moving it; one primary button on the page.
- **Review:** phase.

#### Lane c brief

- **Goal:** the Usage part of `#/admin/assistant` shows this week's spend per member, cost first and tokens as detail, against each member's weekly limit, lets the admin give one member their own limit or put them back on the default, and breaks spend down by member and model for this week and last.
- **Interface:**
  - Scaffold, read-only: `AccountsApi.workspaceUsage`, `assistantSettings` (for model labels and the default limit), `setMemberLimit`, `clearMemberLimit`; `WorkspaceAssistantUsage`; `Meter`; `tokenCount`; `adminFailure`; `NumberField`, `Button`, `Segmented`, `Notice`.
  - Implement the stub `AssistantUsage({ api, saved })`. It reloads when `saved` changes (lane b saved a new default limit or model list). New files only in `admin/assistant/usage/`.
- **Behavior:**
  - **Load.** In parallel: `workspaceUsage()` (this week), `workspaceUsage(thisWeek.weekStart − 7 days)` once this week's answer gives `weekStart`, and `assistantSettings()`. A failure shows `adminFailure`'s message as a danger notice and no tables.
  - **Heading** "Usage", then "This week, from Monday <d Month of weekStart, UTC>: $<sum of members' spentUsd, toFixed(2)> spent across the workspace. Resets Monday 00:00 UTC."
  - **Members table** (`aria-label` "Usage" **(unconfirmed)**), in the server's order (spend descending, then name). Columns:
    - "Member": the name.
    - "Mostly uses": the label of `models[0]` (from the settings' allowed models by provider and id, else the id), empty with no spend.
    - "This week": "$" + `toFixed(2)`.
    - "Tokens": `tokenCount(inputTokens + outputTokens)`.
    - "Weekly limit":
      - `limitSource` default with a number: "$<x> default";
      - default with null: "No limit" **(unconfirmed)**;
      - member override with a number: "$<x> for <first name>";
      - member override null: "No limit for <first name>".
    - "Used": a `Meter` labelled "<p>% of weekly limit" when the limit is a number (`p` as in lane a, capped at 100); empty otherwise.
    - "Actions":
      - default: "Set limit";
      - override with a number: "Change" and "Use default";
      - override null: "Use default" (as drawn).
      - Former members (`current: false`) read "Former member" with no limit cell content and no actions.
  - **Setting a limit.** "Set limit" or "Change" replaces that row's limit, used and action cells with an inline editor:
    - a `NumberField` labelled "<name>'s weekly limit, US dollars" (`minValue` 0, `step` 0.01, empty is null), followed by "USD a week, for <first name> only";
    - "Save limit" and "Cancel";
    - the help "Clear the field for no limit. Use default puts <first name> back on the $<default> default." With no default limit: "…back on the default, no limit." **(unconfirmed)**.
    - Save calls `setMemberLimit(id, value)` and reloads this week's usage. "Use default" calls `clearMemberLimit(id)` and reloads.
    - A `field === 'weeklyUsd'` refusal ("Enter a weekly limit in dollars, such as 25.") shows under the field. A `not_found` ("That member is no longer on this server.") shows above the table, then reloads. Anything else shows `adminFailure`'s message above the table.
  - **By model** (the board's "By day and model", without the day columns, which the server can't give; see Gaps):
    - Heading "By model" **(unconfirmed)** and the caption "Cost in US dollars", or "Tokens, input and output" **(unconfirmed)** in Tokens view.
    - A `Segmented` labelled "Show usage as": "Cost" (default) and "Tokens".
    - A table `aria-label` "By model" **(unconfirmed)** with "Member", "Model", "Last week", "This week", "Tokens this week".
    - One row per (member, provider, model) with any spend or tokens in either week, sorted by member name then model label.
    - Cost view: values `toFixed(2)` without "$". Tokens view: `tokenCount`. "Tokens this week" is always `tokenCount`.
- **Every user-visible sentence:**
  - Board: "Usage", "This week, from Monday <d Month>: $<x> spent across the workspace. Resets Monday 00:00 UTC.", "Member", "Mostly uses", "This week", "Tokens", "Weekly limit", "Used", "Actions", "$<x> default", "$<x> for <first name>", "No limit for <first name>", "<p>% of weekly limit", "Set limit", "Change", "Use default", "<name>'s weekly limit, US dollars", "USD a week, for <first name> only", "Save limit", "Cancel", "Clear the field for no limit. Use default puts <first name> back on the $<x> default.", "Cost in US dollars", "Show usage as", "Cost", "Tokens", "Model", "Last week", "Tokens this week".
  - Unconfirmed: "No limit", "…back on the default, no limit.", "By model", "Tokens, input and output", "Usage" and "By model" as table names. "Former member" is the server's name for removed members.
  - Server sentences shown as is: "Enter a weekly limit in dollars, such as 25.", "That member is no longer on this server.", "Your role does not allow this.", "Signed out. Sign in again to save."
- **Test cases** (`admin/assistant/usage/*.browser.test.tsx`, each `accountsServer({ provider: true })`, `enableAssistant(server, { models: [DeepSeek $0.20 / $0.80, Kimi $3 / $15], defaultModel: Kimi, defaultWeeklyLimitUsd: 0.5 })` before `renderStudio({ hash: '#/admin/assistant' })`; spend through `spend()`):
  1. **Cost first, whole table.** Bea spends 100,000 / 10,000 on Kimi ($0.45). Ada spends 10,000 / 1,000 on DeepSeek ($0.0028, shown "$0.00"). Assert the heading sentence with the server's `weekStart` date and "$0.45 spent across the workspace". The whole Usage table:
     - `["Bea", "Kimi K3.1 Pro", "$0.45", "110k", "$0.50 default", <meter>, "Set limit"]`
     - then Ada's row: "DeepSeek V4.1 Flash", "$0.00", "11k", "$0.50 default", "Set limit";
     - Bea's meter named "90% of weekly limit".
  2. **Give Bea her own limit, then a no-limit override, then back to default.**
     - "Set limit" on Bea, type 5, "Save limit": her limit cell reads "$5.00 for Bea", the meter "9% of weekly limit", and actions "Change" and "Use default". `admin.request('/admin/assistant')`'s `limits` is exactly `[{ memberId: bea, weeklyUsd: 5 }]`.
     - "Change", clear the field, "Save limit": "No limit for Bea", no meter, only "Use default".
     - "Use default": "$0.50 default" and "Set limit" again; `limits` is `[]`. Each step asserts the transition from the previous cell text.
  3. **The edit help names the default.** "Set limit" on Bea shows "Clear the field for no limit. Use default puts Bea back on the $0.50 default." "Cancel" restores the row unchanged.
  4. **The table follows a saved default.** Change the default to 1 through the page's lane-b form (or `admin.request` plus a `saved` bump, if lane b isn't merged; the orchestrator re-runs with the real form at landing): Bea's row reads "$1.00 default" and "45% of weekly limit" without a reload.
  5. **By model, both views, two weeks (seeded).** Last week can't come from a turn: the clock is real and the server dates usage at the turn. This case seeds it with `server.seedUsage([{ email: bea, provider: 'openrouter', model: kimi, weeksAgo: 1, inputTokens: 200000, outputTokens: 20000 }, { email: ada, provider: 'openrouter', model: deepseek, weeksAgo: 1, inputTokens: 50000, outputTokens: 5000 }])` before `renderStudio`. That writes through the server's own `recordUsage` with its week rule and allowlist price, the same rows a real turn writes. This week's spend comes from case 1's real turns.
     - Cost view, whole table: `[["Ada", "DeepSeek V4.1 Flash", "0.01", "0.00", "11k"], ["Bea", "Kimi K3.1 Pro", "0.90", "0.45", "110k"]]` (last week's Ada: 50,000 × $0.20 + 5,000 × $0.80 per 1M = $0.014).
     - "Tokens": the same rows with "55k", "11k" and "220k", "110k" in the two week columns.
     - The Usage table above still shows only this week's figures (the seeded week doesn't leak into it).
  6. **A refused limit value.** NumberField clamps negatives, so send `admin.request('/admin/assistant/limits/<bea>', json('PUT', { weeklyUsd: 25.555 }))` as the server control (400 `weeklyUsd`). Then, in the page, remove Bea through `admin.request('/admin/members/<bea>', { method: 'DELETE' })` while her editor is open, and press "Save limit": "That member is no longer on this server." shows and, after the reload, Bea's row is "Former member" with her $0.45 and no actions.
  7. **A member is refused.** `as: 'member'`: "Your role does not allow this." and no Usage table.
- **Entry points:** `AssistantUsage`; "Set limit", "Change", "Use default", "Save limit", "Cancel"; the "Show usage as" control; the `saved` reload.
- **Invalid inputs:** a member with zero spend (row shown, empty Mostly uses); a limit of 0 (meter 100%); a former member with spend; a usage model id no longer allowed (shown by id); last week's request failing while this week's succeeds (the By model table shows this week, "Last week" cells empty, one danger notice **(unconfirmed)**).
- **Mutations the tests must catch:**
  - rows sorted by name instead of spend (case 1);
  - "Use default" sending `weeklyUsd: null` instead of DELETE (case 2's `limits: []`);
  - a cleared field sent as 0 (case 2's "No limit for Bea");
  - the table not reloading after `saved` (case 4);
  - the meter uncapped past 100 or dividing by a zero limit (invalid inputs);
  - the week heading in local time instead of UTC (case 1 under a non-UTC zone: the test project's zone is pinned, so assert the date against the UTC date of `weekStart`).
- **Decisions already made:** server order (cost first) over the board's alphabetical order; no week picker; the day columns are a gap; one member's limit is edited inline, as drawn.
- **Out of scope:** settings (lane b); member removal (Members page); a CSV export of usage.
- **Done when:** `bun run test -- --project web-browser src/admin/assistant/usage --maxWorkers=4` and `bun run test -- design-rules` pass, plus `bun run typecheck` and `bun run lint`. By eye (orchestrator) at 1280x900: the Usage table's columns line up as on the board with numbers right-aligned in mono; the inline editor fits the row without wrapping the member name; the meters share one width; the Cost and Tokens toggle doesn't change the table's width.
- **Review:** phase.

#### Gaps: on the boards, not offered by the server

None is built in this phase. Each needs a server field or route first, then a board check.

- System, Version: "Image ghcr.io/steamfield/openstudio:0.2.0, linux/arm64". `SystemStatus` has `version` only; the image tag and platform aren't reported.
- System, Storage: the "In the data folder" table (charts with file count and size, themes and fonts with theme count, database, backups with snapshot count and size). The server reports one `usedBytes` without backups, plus `database.bytes`.
- System, Health: "Data folder: Writable" and "Live connections: 6 editor tabs, 2 agents". There is no writability probe in `SystemStatus`; the presence registry's counts aren't exposed.
- System, Backups help: "Restore one by unpacking it into an empty data folder." Snapshots are plain folders (phase 7 decision), restored with `openstudio restore <backup folder> <new folder>`. Proposed **(unconfirmed)**: "A snapshot of the database, charts, themes and settings. Restore one with openstudio restore into a new, empty folder."
- System, the board's command sample `openstudio backup /mnt/backups/openstudio` passes a backup folder where the command takes the data folder. The page shows the server's `backups.command`.
- Assistant, key rows: "Saved 2 December, Maya Okafor". `ProviderKeyInfo` has `updatedAt` but not who saved it (`provider_key.updatedBy` is stored and not returned).
- Assistant, usage: "At limit since Tue 14:52". The server keeps daily totals, not when a limit was reached.
- Assistant, "By day and model": the Mon/Tue day columns. `GET /admin/assistant/usage` returns weekly totals per member and model; the daily rows exist (`assistant_usage.day`) but aren't returned.
- Assistant, the failed catalog's "didn't answer in 20 seconds" and "prices from the list fetched 8 December at 09:12". The server's deadline is 15 s and its sentence is "<Label> did not answer in 15 seconds."; catalogs aren't cached, so there is no fetch time.
- Assistant, context lengths for Anthropic, OpenAI and Gemini rows (the board shows "200k"). Only OpenRouter's catalog carries `contextLength`; the price table in `catalog.ts` has no context column.
- Assistant, price editing for an allowed row (phase 8 says "an admin may still edit an allowed row's price"): no board draws it.
- Disk banner outside the admin area: decided against (admin area only).

#### Still open for the orchestrator

1. The disk shim swaps one import specifier in `apps/api/src/system.ts` as Bun loads it, inside the test entry only. The product source doesn't change, and only the OS call is faked, but it is a load-time source edit. The probe found no other way to fake `statfs` for a namespace import under Bun 1.4.2 without a product seam. If that is too close to "mocking our module", the alternative is dropping the banner's browser case to a by-eye check (the 90% rule stays tested in phase 7's `apps/api/tests/system/`).
2. `accountsRequest` changes in a phase 5 file (text for non-JSON answers). Phase 5's scaffold callers get JSON and are unaffected, but if a phase 5 lane is still open on those files, land this after it.
3. Lane c case 4 depends on lane b's form. The lanes run in parallel, so lane c uses `admin.request` plus a `saved` bump, and the orchestrator reruns the case with the real form after both merge.
4. Lane b case 10's path depends on how the page orders its two writes (the brief says models first); the lane reports which branch it took.
5. The (unconfirmed) sentences and the board deviations (the Provider column shows the organization provider, "200K", server spend order, the Backups help sentence) go to the user at the end.

### Phase 10: themes in the editor

Demo: in the web suite, a spawned accounts-mode server. Ada's browser holds two themes in IndexedDB; the theme screen offers "Copy this browser's themes to 127.0.0.1:<port>" once; after copying, the server lists both; and a new chart starts in the workspace default Ada set.
Scaffold: da9e4899 (none of its own: one lane on phase 6's contracts)
Tag: self-hosted-phase-10
Depends on: phase 3, phase 6

Decisions 2026-12-08: the copy offer shows on the theme screen only, once per browser per server; it never copies the browser's default; on a server a zip import never sets the workspace default (change `restoreThemeEntries`' adoption for the http store and test it).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/charts/bootstrap.ts, apps/web/src/charts/bootstrap.test.ts, apps/web/src/charts/served-regressions.test.ts, apps/web/src/themes/browser-theme-copy.ts, apps/web/src/themes/theme-words.ts, apps/web/src/theme-editor/BrowserThemesOffer.tsx, apps/web/src/theme-editor/ThemeEditorScreen.tsx, apps/web/src/theme-editor/theme-failure.ts, apps/web/src/theme-editor/ImportThemeDialog.tsx, apps/web/src/theme-editor/DeleteThemeDialog.tsx, apps/web/src/steps/visualize/layout/ThemeSection.tsx, apps/web/src/library/backup-notice.ts, apps/web/src/test/local-server-commands.ts, apps/web/src/test/local-server-process.ts, apps/web/src/themes/server-themes.browser.test.tsx | contracts, apps/web/src/themes/theme-backup.ts | | gpt-6.1-sol | merged | foreman/rfc12-10a | server theme browser tests pass |

#### Lane a brief

- **Goal:** in accounts mode, the editor reads and writes themes on the server, offers a one-time copy of the browser's own themes, and words theme notices for the server.
- **Interface:**
  - `BootstrapDeps` gains `createHttpThemeStore?: typeof createHttpThemeStore`.
  - `browser-theme-copy.ts`:
    - `browserThemesToCopy(open = openThemeStore): Promise<{ store: ThemeStore; count: number } | null>`;
    - `copyBrowserThemes(from: ThemeStore, to: ThemeStore)`, which returns `restoreThemeEntries`'s result;
    - `themeCopySettled(host: string): boolean` and `settleThemeCopy(host: string): void`, over the localStorage key `openstudio.themeCopy.<host>`.
  - `theme-words.ts`: `themeWords(location: StoreLocation)` holds every sentence listed below. For `browser` and `folder` it returns today's text unchanged.
  - New browser commands: `accountsThemes(key)` (GET `/themes`, `/theme-default`) and `accountsPutTheme(key, theme)`.
- **Behavior:**
  - Bootstrap: when `opened.location.kind === 'server'` and `opened.token` is set, it returns `themes: createHttpThemeStore(globalThis.location.origin, { fetch, token: opened.token })` and `themesUnavailableReason: null`, and doesn't call `openThemeStore`. Every other location is unchanged. All consumers read `useThemeStore()`, so this one branch covers the theme screen, the Theme section, new charts, find data, paste, zip import, recovery, exports and fonts.
  - The offer:
    - When the chart location is `server`, the copy isn't settled for that host, and the browser's IndexedDB holds at least one stored theme with status `ok`, the theme screen shows a notice.
    - Title: "Copy this browser's themes to <host>?"
    - Body: "This browser has <n> theme(s) that are not on the server. Copying shares them with everyone who signs in to <host>."
    - Buttons: "Copy themes" and "Don't copy".
  - Copy themes:
    - copies through `themeBackupEntries(from)`, without `themes/default.json`, then `restoreThemeEntries(to, entries)`;
    - settles the host and refreshes the list;
    - shows "Copied <n> theme(s) to <host>." with the existing identical, copied-as and failed reasons;
    - doesn't change the workspace default.
  - Don't copy settles the host. In both cases the offer doesn't come back in this browser for this host.
  - Server wording (`themeWords` for `server`):
    - stale theme: "This theme was changed by someone else."
    - full disk: "The theme was not saved. <host> is out of disk space."
    - unavailable: "<host> is not answering. Try again in a moment."
    - signed out: `SignedOutError`'s own message
    - "This theme is not on <host>."
    - "Theme not on <host>", and "This chart uses “<name>”, which is not on <host>. …"
    - "No charts on <host> use <name>." and "<name> is used by <n> chart(s) on <host>. …"
    - "“<name>” is already on <host>." and "“<name>” is already on <host> with different settings."
    - the backup-notice identical line
- **Test cases** (`server-themes.browser.test.tsx` with `accountsServer()`; bootstrap cases in web-node):
  1. Bootstrap with a `server` location and a token gives an `http` theme store and no `openThemeStore` call (whole result asserted); `folder` is unchanged.
  2. Two IndexedDB themes give the offer with its exact text. Copy themes puts both on the server (`accountsThemes`, whole list with bodies). The offer is gone, and the success notice reads exactly as specified.
  3. After a copy, remounting with the same IndexedDB shows no offer, asserted after the list has rendered "Clarity".
  4. Don't copy leaves the server list empty, and the offer stays gone after a remount.
  5. Collisions: the server holds a different `herald` (seeded with `accountsPutTheme`) and an identical `ledger`. The copy gives "Copy of Herald" and reports "“Ledger” is already on <host>."
  6. No browser themes means no offer.
  7. The browser's default `herald` isn't copied: the server default stays null.
  8. Setting Herald as the default on the theme screen makes the server default `herald`, and New chart starts in Herald.
  9. Editing a theme while the server copy changed shows "This theme was changed by someone else."
  10. The existing folder-mode and browser theme tests pass unchanged.
- **Entry points:** `bootstrapLibrary`; the theme screen's load and refresh; every sentence listed above; `useLibraryBackup`'s zip restore, which now reaches the server store.
- **Invalid inputs:** IndexedDB unavailable or newer (no offer, no settle); a browser theme that is damaged (reported as failed, the others copied); a copy that fails part way (the notice lists the failures, and the copy is still settled).
- **Mutations:** open IndexedDB as the store in accounts mode; settle before the copy finishes; copy the browser default; show the offer in folder mode.
- **Decisions already made:**
  - the copy reuses the backup restore path;
  - once per browser per host;
  - workspace default untouched by the copy;
  - no live theme events between members.
- **Out of scope:** MCP and the workspace default; theme events over the server stream; workspace rename.
- **Done when:** `bun run test -- --project web-browser src/themes/server-themes.browser.test.tsx src/test/accounts-server.browser.test.tsx --maxWorkers=4` and `bun run test -- --project web-node src/charts/bootstrap.test.ts src/charts/served-regressions.test.ts src/store src/themes --maxWorkers=4` pass, plus `bun run typecheck` and `bun run lint`.

### Phase 11: the editor on the organization key

Tag: self-hosted-phase-11
In accounts mode, the assistant panel connects through `createProxyClient` when the server's assistant is on. It shows the organization's models with prices and the member's weekly spend from `GET /me/assistant-usage`. Organization refusals show as is. The rows switch and the own-key option follow the advisory switches.

Depends on: phase 3, phase 8, phase 9, phase 10

This lane starts from phase 9's scaffold commit, which lands the test plumbing below (the redirect entry, the Node fake, the `provider` and `env` options, the provider commands), the shared seed helpers in `apps/web/src/test/organization-assistant.ts`, and `usageLines`/`tokenCount` in `apps/web/src/assistant/usage-words.ts`. Phase 5's scaffold (b1b04ac0) already gives `accountsServer()` the `as(email).request(path, init)` helper used here for Ada's seeding. The lane owns no file in `apps/web/src/test/` or `apps/api/tests/helpers/`.

Decisions 2026-12-08 (orchestrator): browser tests reach a fake provider through a test entry that redirects the provider hosts' `fetch` and then calls `run()`, with no product-code change; the organization key wins at restore when the server's assistant is on, and a member's own key is used only after they choose it through Change provider in that tab, and only when the policy allows own keys; panel copy follows the approved boards (`AdminAssistant`, `LibraryAccount`), with every sentence no board shows marked (unconfirmed) for the user's sign-off; `ProviderError` kind `organization` shows its message as is, `over_limit` and `too_many_turns` included; "send sample rows" off means the editor sends no rows; "members may not use their own key" hides the own-key option; the server's over-limit and off sentences change to the approved boards' wording (one wording, server and panel), so the lane owns those messages too.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M (upper end) | apps/api/src/errors.ts, apps/api/src/assistant-proxy/errors.ts, apps/api/src/errors.test.ts, apps/api/tests/assistant-proxy/turn/usage.test.ts, apps/api/tests/assistant-proxy/turn/refusals.test.ts, packages/assistant/src/proxy-client.test.ts, packages/assistant/src/proxy-client-regressions.test.ts, apps/web/src/assistant/organization.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/useAssistant.ts, apps/web/src/assistant/ProviderMenu.tsx, apps/web/src/assistant/SetupCard.tsx, apps/web/src/assistant/SentPopover.tsx, apps/web/src/assistant/Composer.tsx, apps/web/src/assistant/AssistantPanel.tsx, packages/assistant/src/proxy-wire.ts, packages/assistant/src/proxy-client.ts, apps/web/src/assistant/organization.browser.test.tsx, apps/web/src/assistant/organization.test.ts | contracts, packages/library/src/served-request.ts, apps/web/src/store/open-store.ts, apps/api/src/routes/assistant-settings.ts, apps/api/src/routes/assistant-turn.ts, apps/api/src/routes/assistant-usage.ts, apps/api/tests/helpers/fake-provider.ts, apps/web/src/test/assistant.ts, apps/web/src/test/local-server.ts, apps/web/src/test/fake-provider.ts, apps/web/src/test/organization-assistant.ts, apps/api/tests/helpers/redirected-provider-main.ts, apps/web/src/assistant/usage-words.ts | | gpt-6.1-sol | running | foreman/rfc12-11a | organization browser tests and the existing assistant browser tests pass |

Why the files beyond the plan's first cut:
- `SentPopover.tsx`, `Composer.tsx` and one prop in `AssistantPanel.tsx`: the rows switch has to say why it is off. Without them the switch would show off and ignore presses.
- `proxy-wire.ts` and `proxy-client.ts`: the config guard (`isConfig`) moves to `proxy-wire.ts` as the exported `isOrganizationAssistant`, so `organization.ts` reads `GET /assistant` with the same check instead of a copy. A move only; the proxy tests pass unchanged.
- The test plumbing (`apps/api/tests/helpers/redirected-provider-main.ts`, `apps/web/src/test/fake-provider.ts` and the `local-server*.ts` options and commands) was this lane's in the first draft. It moved to phase 9's scaffold because phase 9's lanes need it first; the spec below is what that scaffold implements, kept here so this brief reads alone.

#### Lane a brief

- **Goal:** on an accounts server whose assistant is on, a member's assistant panel connects through the server's proxy on the organization key without any key of their own. It lists the organization's models with prices, shows this week's spend against their weekly limit, and shows organization refusals as the server words them. The rows switch and the own-key path follow the workspace's advisory switches. Local mode, shared-token mode and the browser library work exactly as today.

- **Interface:**
  - Read-only: `createProxyClient`, `ProxyTransport`, `OrganizationAssistant`, `OrganizationModel`, `OrganizationProvider`, `ORGANIZATION_PROVIDERS` (`@openstudio/assistant/proxy-client`, `proxy-wire`); `StoreToken` (`@openstudio/library/served-request`); `useChartStore()` (`location`, `token`); `PROVIDERS`.
  - `packages/assistant/src/proxy-wire.ts` gains `export function isOrganizationAssistant(value: unknown): value is OrganizationAssistant`, moved from `proxy-client.ts` (`isConfig` and its `isModel`/`isProvider`/`finite` helpers). `proxy-client.ts` imports it. No behavior change.
  - New `apps/web/src/assistant/organization.ts`:
    - `interface OrganizationTransport extends ProxyTransport { usage(signal: AbortSignal): Promise<Response> }` (`GET /_studio/v1/me/assistant-usage`).
    - `createOrganizationTransport(token: StoreToken, fetch: typeof globalThis.fetch): OrganizationTransport`.
    - `readOrganization(transport, signal): Promise<{ kind: 'ready'; config: OrganizationAssistant } | { kind: 'failed'; message: string }>`. Never throws except an abort.
    - `interface MemberUsage { weekStart: number; resetsAt: number; spentUsd: number; limitUsd: number | null; inputTokens: number; outputTokens: number; turns: number }` (the wire's `AssistantUsage`, `models` ignored) and `readUsage(transport, signal): Promise<MemberUsage | null>`.
    - `usageLines` and `tokenCount` are imported from `apps/web/src/assistant/usage-words.ts` (phase 9 scaffold, same spec as below, with its unit cases); `organization.ts` doesn't redefine them. `MemberUsage` is that file's type, re-exported.
    - `organizationModels(config): ModelInfo[]` and `modelProvider(config, id): OrganizationProvider | undefined`.
    - `readOrganizationModel(host): string | undefined` and `writeOrganizationModel(host, id): void` over localStorage key `openstudio.assistant.organizationModel.<host>`, refused storage ignored as `model-choice.ts` does.
  - `assistant-session.ts`:
    - `SessionDeps` gains `organization?: { host: string; transport: OrganizationTransport }`.
    - The `connected` variant of `Connection` gains `organization?: true`. An organization connection carries `key: { provider: <the chosen model's provider>, label: '', remembered: false }`, so every reader of `connected.key.provider` (picker, preview, find data, Sent dialog) keeps working.
    - `AssistantView` gains `organization?: OrganizationView`:

          interface OrganizationView {
            host: string;
            /** 'on': the workspace key is usable. Otherwise `notice` says why. */
            status: 'on' | 'off' | 'noModels' | 'unavailable';
            notice?: string;
            /** False hides Change provider and the own-key setup. */
            ownKeys: boolean;
            /** False: no rows are sent, whatever the chart's switch says. */
            rows: boolean;
            usage?: MemberUsage;
          }

    - `AssistantSession` gains `useOrganization(): Promise<void>` (back to the workspace key from an own key).
  - `useAssistant.ts` builds `deps.organization` when `useChartStore().location.kind === 'server'` and `token` is set: `host = location.host`, `transport = createOrganizationTransport(token, (input, init) => globalThis.fetch(input, init))` (a late-bound fetch, so tests' spies see the traffic). Anything else passes no `organization`.
  - Test plumbing (implemented in phase 9's scaffold; read-only here):
    - `apps/api/tests/helpers/redirected-provider-main.ts`: reads `OPENSTUDIO_TEST_PROVIDER_URL` (throws "OPENSTUDIO_TEST_PROVIDER_URL is not set." without it). It replaces `globalThis.fetch` with a function that sends any request whose host is the host of `PROVIDERS[p].baseUrl` for `p` in `ORGANIZATION_PROVIDERS` (`openrouter.ai`, `api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com`) to `${OPENSTUDIO_TEST_PROVIDER_URL}/${host}${pathname}${search}` as `new Request(target, request)`, keeping method, headers, body and signal, and passes every other request to the real fetch. Then it does `await run()`. `main.ts`'s own `if (import.meta.main)` stays false when imported, so the server starts once.
    - Why this reaches every SDK: the server builds a new client per call (`connect: (provider, key) => createModelClient(provider, { key })`), after the entry replaced the global. OpenAI's SDK is given `fetch: globalThis.fetch` at construction, Gemini calls `globalThis.fetch` per request, and Anthropic's SDK takes the global fetch when constructed (no `fetch` option). Test case 9 confirms the Anthropic path.
    - `apps/web/src/test/fake-provider.ts` (Node): `startFakeProvider(): Promise<FakeProvider>` on `127.0.0.1:0`, with `url`, `queue(path, response)`, `requests(): ProviderRequest[]` and `close()`. `path` is `/<host><pathname>`, for example `/openrouter.ai/api/v1/chat/completions`. `ProviderRequest` is `{ method, path, headers (lower-case names), body (parsed JSON or null), hungUp }`. A response is `{ status: number; json: unknown }` or `{ frames: string[]; status?: number; hold?: boolean }`. Frames are written as `text/event-stream`; `hold` keeps the stream open until the client hangs up, which sets `hungUp`. An unqueued path answers 500 `{ error: { message: 'No queued response for <path>' } }`.
    - `local-server-process.ts`: `startLocalServer` options gain `env?: Record<string, string>`, merged into the spawn environment, and kept on restart.
    - `local-server-commands.ts`:
      - `accountsStart` takes `options?: { provider?: true }`. With it, it starts the fake first, then spawns with `entry: 'apps/api/tests/helpers/redirected-provider-main.ts'` and `env: { OPENSTUDIO_TEST_PROVIDER_URL: fake.url }`. `localDispose` closes that fake.
      - New `providerQueue(key, path, response)` and `providerRequests(key)`.
      - No admin command: seeding as Ada uses phase 5's `accountsRequest` through `server.as(adminEmail).request(path, init)`, a Node-side session that never touches the browser's cookie jar, so the browser can stay signed in as Bea. `init` crosses the command boundary as JSON, so headers are plain objects.
    - `local-server.ts`: `accountsServer(options?: { as?: 'admin' | 'member'; provider?: true })` declares the new commands and keeps phase 5's `as(email)` and, with `provider`, returns `provider: { queue(path, response), requests() }`.

- **Behavior:**
  - **Transport** (`createOrganizationTransport`):
    - Every request, GET included, carries `X-OpenStudio-Token: token.currentToken()`, as `createServedRequest` does. The test proxy also routes by that header.
    - POST adds `Content-Type: application/json` and `Origin: location.origin`. Requests go to `${location.origin}/_studio/v1${path}` with the caller's signal.
    - On a 403, it reads `response.clone()`. When the envelope code isn't `forbidden` (csrf, or an empty or non-JSON body, as `checkAccess` treats it), it calls `token.refreshToken(rejected, signal)` once. With a new value it sends once more and returns that response. When the refresh returns null or throws (other than an abort, which it rethrows), it returns the original 403, which the proxy client maps to `organization` with the envelope's sentence.
    - Every other response, 401 included, is returned as is for the proxy client to map. A fetch `TypeError` propagates, and the proxy client turns it into its network sentence.
    - It doesn't use `createServedRequest`: that throws `SignedOutError` and `StoreStoppedError`, which the proxy client passes through as unexpected errors ("The assistant stopped on an unexpected error.").
  - **Reading the workspace's assistant** (`readOrganization`):
    - A 200 that passes `isOrganizationAssistant` is `ready`.
    - A 401 fails with "Signed out. Sign in again to use the assistant."
    - A 200 that isn't the shape, or isn't JSON, fails with "OpenStudio's server sent assistant settings it can't read. Reload the page."
    - Anything else (other statuses, a `TypeError`) fails with "OpenStudio's server is not answering. Try again in a minute."
    - The three sentences are the proxy client's own; import them if it exports them, otherwise keep them equal.
  - **Models.** `organizationModels` maps `config.models` in server order to `ModelInfo { id, label, tested: PROVIDERS[provider].testedModels.includes(id), pricing, contextLength? }`, with `suggested: true` on `config.defaultModel`. When two providers list the same id, the first in server order wins, and `modelProvider` answers with its provider.
  - **Restore** (`restore()` with `deps.organization`), in the existing epoch and signal:
    1. `readOrganization`.
    2. If it's ready, `enabled` and `models` isn't empty, and this tab hasn't chosen an own key for this host (see below), or the policy forbids own keys: connect on the workspace key and stop. It never reads the key vault on this path.
       - The model is the tab's last organization choice if still listed, else `readOrganizationModel(host)` if listed, else `config.defaultModel.id`, else `''` (the existing "Choose a model to send").
       - `activeClient = createProxyClient(modelProvider(config, model) ?? config.models[0].provider, transport)`.
       - `connection = { state: 'connected', organization: true, key: { provider, label: '', remembered: false }, models, model }`.
       - No `checkKey` or `listModels` call: the config just read is the check.
       - Then it reads usage.
    3. Otherwise it restores from the vault exactly as today.
    - `view.organization` is set from what was read:
      - `on`: enabled with models.
      - `off`: `enabled: false`, notice "The assistant is turned off for this workspace. Ask an admin to turn it on."
      - `noModels`: enabled with no models, notice "This workspace's assistant has no models yet. Ask an admin to add one."
      - `unavailable`: the read failed, notice = its message, `ownKeys: true` and `rows: true` (policy unknown; both switches are advisory).
  - **Own key only through Change provider, per tab.**
    - A module-level `ownKeyHosts: Set<string>` (in memory, like `lastChoice`) records the hosts where this tab connected an own key.
    - `connect()` adds `deps.organization.host` on success. `useOrganization()` and `forget()` remove it.
    - Restore uses an own key on an `on` server only when the host is in the set and `config.ownKeys` is true.
    - Keyed by host so test files that share the module don't leak into each other, and because the choice belongs to the server.
  - **`useOrganization()`** removes the host, stops any reply and runs the organization path of restore. A failed read leaves the current connection and sets `connectError` to the read's message. The own key stays in the vault.
  - **`forget()`** on an own connection works as today, then, when `view.organization.status === 'on'`, connects on the workspace key. On an organization connection it does nothing; the menu doesn't offer it there.
  - **`chooseModel(id)`** on an organization connection:
    - It writes `writeOrganizationModel(host, id)` and the tab choice instead of `writeModelChoice`.
    - When the model's provider differs, it replaces `activeClient` with `createProxyClient(newProvider, transport)` and `key` with a new object for that provider.
    - The existing conversation reset on a model switch stays. The server refuses messages from another provider, so a reset is required.
  - **Rows.**
    - When `view.organization?.rows === false`, every request sends no rows: `send`, `retry`, `suggestCharts`, `preview` and find data's turn messages use `sendRows && rows`.
    - `view.sendRows` is that effective value, and `setSendRows` is ignored. The chart's own record keeps its value, so when the switch is back on, the chart's choice returns at the next restore.
    - `SentPopover` gets `rowsBlocked`. The switch "Send rows for this chart" is disabled and off, and the caption reads "This workspace doesn't send rows to the assistant." The trigger reads "What is sent: no rows".
    - `Composer` passes the prop. `AssistantPanel` passes `view.organization?.rows === false`. That is its only change.
  - **Usage.**
    - `readUsage` runs after an organization connect, and after every reply or suggestion on an organization connection settles (done, refused or failed).
    - Failure leaves the last usage in place and logs `console.warn('Could not read assistant usage.', { status })` once per failure.
    - A body that isn't `MemberUsage` (finite numbers, `limitUsd` number or null) counts as a failure.
  - **`usageLines`** (S = `spentUsd`, L = `limitUsd`, T = `tokenCount(inputTokens + outputTokens)`, dollars as `$` + `toFixed(2)`):
    - No limit: [`This week: $S`, `No weekly limit. T tokens. The week starts again Monday 00:00 UTC.`]
    - S ≥ L: [`This week: $S of $L`, `T tokens this week.`, `You've used this week's assistant budget. It resets Monday 00:00 UTC.`]
    - S ≥ 0.8 × L: [`This week: $S of $L`, `$<L − S> left, T tokens. Resets Monday 00:00 UTC.`]
    - Otherwise: [`This week: $S of $L`, `T tokens. Resets Monday 00:00 UTC.`]
    - `tokenCount`: under 1,000 the plain number (`303`); under 999,500 `Math.round(n / 1000)` + `k` (`110k`, `729k`); else millions to two decimals with trailing zeros dropped + `M` (`1.84M`, `2M`).
  - **Provider menu** (`ProviderMenu`, organization connection):
    - The heading `type-body-strong` reads "Assistant".
    - A caption reads "Through <host>, on this workspace's key."
    - Then one `type-caption text-muted` line per `usageLines` entry, when usage was read.
    - Then the existing "This conversation: $x.xxx".
    - "Change provider" shows only when `ownKeys`. There is no "Forget key".
    - The own-key menu is unchanged.
  - **Setup card** (`SetupCard`, reading `view.organization`):
    - When `status !== 'on'` and the notice is set, the notice shows at the top of setup as a `Notice`.
    - With `ownKeys` false, the card shows only that notice: no sign-in, paste or endpoint path, no remember control.
    - In `change` intro while the connection is an own key and the status is `on`, a button "Use this workspace's assistant" sits under the "Change provider" heading and calls `session.useOrganization()`.
    - Outside accounts mode the card is unchanged.
  - **Refusals.** Nothing new in `assistant-copy.ts`: `providerErrorCopy`'s existing `organization` case returns the message as is, and `organization` stays out of `RETRYABLE_PROVIDER_ERRORS`, so those replies show no Retry. The vault's `discardRejectedKey` runs only on `auth`, which the proxy never yields (the server maps a provider `auth` to `organization`).

- **Every user-visible sentence** (board = in the approved boards, version 1796752625-e2ad):
  - "Assistant" (menu heading; board: the account menu's section)
  - "Through <host>, on this workspace's key." (unconfirmed)
  - "This week: $S of $L" / "This week: $S" (board)
  - "T tokens. Resets Monday 00:00 UTC." (board)
  - "$R left, T tokens. Resets Monday 00:00 UTC." (board text; the 80% point where "left" appears is unconfirmed)
  - "No weekly limit. T tokens. The week starts again Monday 00:00 UTC." (board)
  - "T tokens this week." (board)
  - "You've used this week's assistant budget. It resets Monday 00:00 UTC." (board)
  - "The assistant is turned off for this workspace. Ask an admin to turn it on." (board says the panel tells members it is "turned off for this workspace"; the second sentence is unconfirmed)
  - "This workspace's assistant has no models yet. Ask an admin to add one." (unconfirmed)
  - "Use this workspace's assistant" (button, unconfirmed)
  - "This workspace doesn't send rows to the assistant." (unconfirmed)
  - Reused as is, already shipped: "Signed out. Sign in again to use the assistant.", "OpenStudio's server is not answering. Try again in a minute.", "OpenStudio's server sent assistant settings it can't read. Reload the page.", "The connection to the server dropped."
  - Server refusals shown as is, not drafted here:
    - over limit, changed in this lane to the board's words: "You've used this week's assistant budget. It resets Monday 00:00 UTC." (`OverLimitError` in `apps/api/src/assistant-proxy/errors.ts` and the `over_limit` fallback in `apps/api/src/errors.ts`; the limit amount leaves the sentence, since the panel's usage line already shows it)
    - too many turns: "You have two answers running. Wait for one to finish."
    - off, changed in this lane to the board's words: "The assistant is turned off for this workspace. Ask an admin to turn it on." (`AssistantOffError`, the `assistant_off` fallback, and `OFF` in `packages/assistant/src/proxy-client.ts`)
    - unlisted model: "This server doesn't offer <model>. Choose another model."
    - unreadable key: "The server can't read its <Label> key. Ask an admin to enter it again."
    - refused key: "<Label> refused this server's key. Ask an admin to check it."
    - no credit: "<Label> declined the request: this server's account is out of credit. Ask an admin."
    - stale page: "This page is out of date. Reload it and try again."

- **Test cases** (`organization.browser.test.tsx`, each on `accountsServer({ as: 'member', provider: true })` then `renderStudio()`, so Bea opens the revenue sample on the server; seeding as Ada through `const ada = server.as(server.accounts.admin.email)` and `ada.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })`):
  - **Shared seed** (`enableAssistant(server, options)` from `apps/web/src/test/organization-assistant.ts`, phase 9 scaffold, which runs these steps):
    1. Queue `/openrouter.ai/api/v1/key` with `{ status: 200, json: { data: { label: 'test' } } }`.
    2. `PUT /admin/assistant/keys/openrouter { key: 'sk-or-v1-' + 'a'.repeat(64) }`. Expect 200 with label `••••aaaa`.
    3. `PUT /admin/assistant/models` with:
       - `{ provider: 'openrouter', id: 'deepseek/deepseek-v4.1-flash-1017', label: 'DeepSeek V4.1 Flash', pricing: { input: 0.2, output: 0.8 }, contextLength: 128000 }`
       - `{ provider: 'openrouter', id: 'moonshotai/kimi-k3.1-pro', label: 'Kimi K3.1 Pro', pricing: { input: 3, output: 15 }, contextLength: 256000 }`
    4. `PUT /admin/assistant { enabled: true, sendRows, ownKeys, defaultModel, defaultWeeklyLimitUsd }`. Defaults: rows on, own keys on, default DeepSeek, no limit.
    - Assert each seed answer's status. Bea's member id comes from Ada's `GET /admin/members`.
  - **Frames:** `textFrames(text, promptTokens, completionTokens)`, from the same helper file, writes OpenAI chat chunks: a content delta, a `finish_reason: 'stop'` chunk, a usage chunk with `prompt_tokens` and `completion_tokens`, and `data: [DONE]`. Tool replies reuse `@openstudio/assistant/test/recordings/openai/session-set-title.json`'s two exchanges' frames unchanged: `text_set`, title "Assistant title", usage 125/18 and 155/5.

  1. **Bea connects on the workspace key with the allowed models and prices.**
     - Open the assistant.
     - The composer's model control reads "Model: DeepSeek V4.1 Flash".
     - No "Connect a provider", "Sign in with OpenRouter" or "Paste a key" in the panel, asserted after the composer is visible.
     - The picker's options are exactly, in order, "Kimi K3.1 Pro" with "256K · $3 / $15", then "DeepSeek V4.1 Flash" with "128K · $0.20 / $0.80" (both tested, so Suggested, in OpenRouter's suggested order).
     - `provider.requests()` is exactly the one key check.
     - A fetch spy shows `GET /_studio/v1/assistant` and no request to `openrouter.ai`.
  2. **A request on the workspace key edits the chart and shows this week's spend.**
     - Queue the two set-title exchanges at `/openrouter.ai/api/v1/chat/completions`. Send "Retitle it".
     - The chart's title becomes "Assistant title". The reply lists its change and the recording's final text.
     - The fake's two chat requests carry `authorization: 'Bearer sk-or-v1-aaaa…'` (the whole key), `model: 'deepseek/deepseek-v4.1-flash-1017'`, `stream: true`, and no `cookie` header.
     - The fetch spy shows exactly two `POST /_studio/v1/assistant/turn` with body `provider: 'openrouter'`, and nothing to `openrouter.ai`.
     - The provider menu's full text, in order: "Assistant", "Through 127.0.0.1:<port>, on this workspace's key.", "This week: $0.00", "No weekly limit. 303 tokens. The week starts again Monday 00:00 UTC.", "This conversation: $0.000", and the one button "Change provider".
  3. **The weekly limit: near, then reached, and the refusal shows as is.**
     - Seed default Kimi and a default limit of 0.5. Queue `textFrames('Revenue rose each year.', 100000, 10000)`. Send. The cost is $0.45.
     - The menu reads "This week: $0.45 of $0.50" and "$0.05 left, 110k tokens. Resets Monday 00:00 UTC."
     - Ada sets Bea's limit to 0.4 (`PUT /admin/assistant/limits/<bea>`). Send again.
     - The reply ends with exactly "You've reached your weekly assistant limit of $0.40. It resets Monday at 00:00 UTC.", with no Retry, and the fake received no second chat request.
     - The menu now reads "This week: $0.45 of $0.40", "110k tokens this week." and "You've used this week's assistant budget. It resets Monday 00:00 UTC." This is the transition from the near state.
  4. **Organization refusals mid-session show as is and keep the connection.**
     - The fake answers a chat request 401 `{ error: { message: 'No auth credentials found' } }`. The reply ends "OpenRouter refused this server's key. Ask an admin to check it." with no Retry. The composer stays enabled and no setup card shows.
     - Then Ada turns the assistant off. The next send ends "The assistant is turned off on this server. Ask an admin to turn it on."
     - Neither changes the key vault: `keyLines()` is `[]` before and after.
  5. **Two answers already running.**
     - Queue two held responses. Start two turns directly with `server.request('/assistant/turn', { method: 'POST', … })` on abort controllers aborted in `onTestFinished`, and wait until the fake holds both.
     - The panel's send ends "You have two answers running. Wait for one to finish."
  6. **Stop on the workspace key.** Queue one held stream with a first text delta. Send, wait for the delta, press Stop. The reply ends with the stopped sentence, and `provider.requests()` shows that chat request `hungUp: true` (polled).
  7. **Rows follow the workspace switch.**
     - Rows allowed: turn "Send rows for this chart" on, send, and the chat request's messages contain a value from the revenue sample's first row. That is the positive control.
     - Close the assistant. Ada sets `sendRows: false`. Reopen.
     - The trigger reads "What is sent: no rows". In its dialog the switch is disabled and unchecked, with the caption "This workspace doesn't send rows to the assistant."
     - A send's messages don't contain that value; scope the check to the last request's user message.
     - Close. Ada sets `sendRows: true`. Reopen. The trigger reads "What is sent: rows" again, which is the chart's own choice coming back.
  8. **Own key only through Change provider, for this tab.**
     - Spy `fetch` for `http://localhost:11434/` (models list and a text reply), passing everything else through.
     - From the workspace connection, go through Change provider, "Use an endpoint" and Connect. The menu shows the existing custom-endpoint lines.
     - A send goes to `localhost:11434`, and the fake gets no chat request.
     - Close and reopen the assistant. It is still the own endpoint, because the tab chose it.
     - Change provider, then "Use this workspace's assistant". The menu heading is "Assistant".
     - Close and reopen. It is still the workspace key.
  9. **Choosing a model from another provider switches the proxy client.**
     - Also seed an Anthropic key: queue `/api.anthropic.com/v1/models` with `{ data: [], has_more: false, first_id: null, last_id: null }`, then `PUT keys/anthropic`. Add `{ provider: 'anthropic', id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', pricing: { input: 3, output: 15 }, contextLength: 200000 }`.
     - Bea picks Claude Sonnet 5.5. Queue `/api.anthropic.com/v1/messages` with 529 `{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }`. Send.
     - The reply ends "Anthropic is not answering right now. Try again in a minute, or choose another model."
     - The fake's last request is `/api.anthropic.com/v1/messages` with `x-api-key` the Anthropic key and `model: 'claude-sonnet-5-5'`.
     - The browser's turn body has `provider: 'anthropic'`.
  10. **A remembered own key doesn't replace the workspace key at restore.**
      - Before `renderStudio`, `keepKey('custom', '', { remember: true, baseUrl: 'http://localhost:11434/v1', hostname: location.hostname })`. That's the product API, standing in for a key remembered on an earlier page load, which Vitest can't reload.
      - Spy `fetch` for `localhost:11434`. Open the assistant. The menu heading is "Assistant", and the spy received no request.
  11. **Members may not use their own key.**
      - Seed `ownKeys: false`. The menu holds no buttons at all (no "Change provider", no "Forget key"), asserted after "Assistant" shows.
      - Then Ada turns the assistant off. Close and reopen. The panel shows "The assistant is turned off for this workspace. Ask an admin to turn it on." Asserted after that notice shows, "Sign in with OpenRouter", "Paste a key" and "Use an endpoint" are absent in the panel.
  12. **Off with own keys allowed keeps today's setup.** A fresh server (assistant never turned on) shows today's first-run setup ("Ask for a change in plain words", "Sign in with OpenRouter") and no organization notice.
  13. **A stale page value refreshes once** (transport alone over `(await openStore()).token`, no editor mounted, as `accounts-server.browser.test.tsx` does it):
      - Queue a text reply. Sign Bea out and in again (`server.signOut`, `server.signIn`).
      - `transport.post('/assistant/turn', body)` answers 200, and a fetch spy shows exactly `[POST /_studio/v1/assistant/turn 403, ./ 200, POST /_studio/v1/assistant/turn 200]`.
      - `transport.get('/assistant')` carries `X-OpenStudio-Token` equal to the fresh value.
      - In the editor: signed out, a send ends "Signed out. Sign in again to use the assistant."
  - **Unit cases** in `organization.ts`'s neighbor `organization.test.ts` (web-node, pure): `organizationModels` with a duplicate id across providers. `usageLines` and `tokenCount` boundaries are already in `usage-words.test.ts` (phase 9 scaffold).
  - **Watch each fail once:** for each case, name in the handback which mutation below made it fail.

- **Entry points:**
  - `restore`, `connect`, `forget`, `useOrganization`, `chooseModel`, `send`, `retry`, `suggestCharts`, `preview` and find data's turn on an organization connection.
  - `createOrganizationTransport`'s `get`, `post` and `usage`.
  - The provider menu, the setup card, the Sent popover.

- **Invalid inputs:**
  - `GET /assistant` that isn't JSON, a wrong shape (for example `models` not an array), a 500, or a 401: the matching notice. Own-key setup stays available, because the policy is unknown.
  - `GET /me/assistant-usage` with a missing field or a string number: no usage lines, one warn, no throw.
  - A stored organization model id no longer listed: the default, else `''`.
  - A refresh that returns null or throws: the original 403's sentence. An abort during refresh: rethrown.
  - A chart switch while the config read is pending: the old read is dropped (epoch), with no state change.
  - The same model id under two providers: the first in server order.
  - A redirect entry started without `OPENSTUDIO_TEST_PROVIDER_URL`: it refuses to start.

- **Mutations the tests must catch:**
  - Restore reads the vault before the workspace (case 10).
  - The own-key choice is kept in localStorage or not keyed by host (case 8, last reopen).
  - Own keys allowed while `ownKeys` is false: Change provider or Forget key shows (case 11).
  - Rows sent while the workspace switch is off, or the chart's record overwritten (case 7).
  - The transport omits `X-OpenStudio-Token` on GET (case 1 fails at routing), refreshes on `forbidden`, refreshes twice, or doesn't refresh (case 13).
  - Organization errors passed through provider copy ("OpenRouter no longer accepts this key…") or made retryable (cases 3, 4).
  - The proxy client built for the default model's provider instead of the chosen model's (case 9).
  - Usage not re-read after a reply (case 3's second menu), or the 80% and limit boundaries off by one (unit cases).
  - The browser calls the provider directly on the workspace path (case 2's traffic).
  - The abort signal not passed to fetch (case 6).

- **Decisions already made:**
  - The orchestrator's five above.
  - Made in this brief:
    - The transport is written in `organization.ts`, not on `createServedRequest`, for the error reason given.
    - An organization connection reuses `Connection` with `organization: true` and a synthesized `key`.
    - Model choice is remembered per host.
    - Off with own keys allowed shows today's setup with no notice, so a server that never turned the assistant on behaves as today (unconfirmed with the user).
    - "Send sample rows" off applies to own-key requests on that server too, because it is about the member's data, not the key.
    - The policy is read when the panel restores, not before every send; the server enforces off, models and limits on every turn anyway.

- **Out of scope:**
  - The account menu's usage section and the admin Assistant page (phase 9).
  - Contextual "ask the assistant" shortcuts (`key-present.ts`, publish checks): they still key off a browser key, so they stay hidden on the workspace key until the panel has been opened. This needs a follow-up.
  - Server copy beyond the over-limit and off sentences.
  - `assistant-copy.ts`'s network wording for a proxy failure ("<Provider> is not answering" when OpenStudio's server is the one not answering). This needs a follow-up.
  - Organization custom endpoints.
  - Live policy changes without reopening the panel.

- **Done when:**
  - `bun run test -- --project web-browser src/assistant/organization.browser.test.tsx src/assistant/setup-card.browser.test.tsx src/assistant/assistant-panel.browser.test.tsx src/assistant/assistant-session.browser.test.tsx src/assistant/one-composer.browser.test.tsx src/assistant/no-auto-run.browser.test.tsx src/assistant/new-chart-suggest.browser.test.tsx src/assistant/find-data-setup.browser.test.tsx src/assistant/model-picker.browser.test.tsx src/assistant/keys src/steps/publish/fix-with-assistant.browser.test.tsx src/test/accounts-server.browser.test.tsx src/themes/server-themes.browser.test.tsx --maxWorkers=4` passes
  - `bun run test -- --project web-node src/assistant/organization.test.ts src/assistant/usage-words.test.ts src/test/workspace-boundary.test.ts --maxWorkers=4` passes
  - `bun run test -- --project assistant packages/assistant/src/proxy-client packages/assistant/src/proxy-wire --maxWorkers=4` passes
  - `bun test apps/api/src/errors.test.ts apps/api/tests/assistant-proxy` passes, asserting the two new sentences whole
  - `bun run typecheck` and `bun run lint` pass

- **Review:** phase.

## Log

- 2026-12-08: plan critique skipped; the RFC was reviewed by `ce:devils-advocate` today (user confirmed).
- 2026-12-08: design boards delegated to a background design agent (new artifact, `ce:design`); the user reviews and approves them before phases 4 and 9.
- 2026-12-08: auth spike started on Codex (`rfc12-spike`, gpt-6.1-sol).

- 2026-12-08: spike verdict: Better Auth 1.7.30 passes all seven items (report on branch `foreman/rfc12-spike`, `apps/api/spike/REPORT.md`; reran its 7 tests). Adopted. Two consequences: a revoked session passes the 5-minute signed-cookie cache, so `Sessions.accessChanged` makes the guard read the database for that member until the cache window ends; and `BETTER_AUTH_TELEMETRY` in the environment can re-enable telemetry, so `main.ts` clears it before creating the auth instance (phase 2 lane a). Bundle grows by about 800 KB.
- 2026-12-08: scaffold split in two commits: 6ce958e6 (client and request contracts; lanes c and d) and 9b270efd (Better Auth, migration 1, accounts stubs; lanes a and b start there). A stray "wip" commit (e7bf2eb1's successor) holds part of the second scaffold; harmless.
- 2026-12-08: lane 1/c merged. Accepted choices: `checkAccess` reads a 403 body once and treats non-JSON or unknown codes as csrf; `open-theme-store.ts` does not read the tag (phase 6 handles themes).
- 2026-12-08: lane 1/d merged. Changed at landing: removed the lane's router-local `onError` that rewrote a refused `If-Match: *` to 409; the shared handler answers 412 `precondition_failed`, which the client maps to the same `StaleWriteError`. Accepted: tabs keyed by `[member, tab]`; the `open` event still carries only the tab id. Added the `forbidden` row to `apps/api/src/errors.ts`'s error table, which the lane flagged.
- 2026-12-08: boards drawn in https://claude.ai/artifact/WFxYXVHZGjDWg4oHw6B5MZ (six boards: the RFC's five plus `LibraryAccount`); sent to the user for approval.
- 2026-12-08: lane 1/b merged after its lane review: `resolveAgentToken` returns null unless the stored role is `admin` or `member`; code, id and hash rules live once in `links.ts`.
- 2026-12-08: lane 1/a merged after its lane review (2 block, 3 follow-up, all fixed by the lane): sign-in counts the attempt before the password verify and caps three concurrent checks per email; an empty setup code is refused and the code file is written by rename; every session check reads the database for the first cookie-cache window after start; a concurrent duplicate email maps to `EmailTakenError`; the workspace name is stored before the admin is created.
- 2026-12-08: phase 1 tagged `self-hosted-phase-1` after the gate (lint, typecheck, site check, test:server 917 pass, test:e2e 175, site e2e, assemble-deploy, build:deploy, routes 49) and `rr vitest-ci` (six shards green). Handoff: the accounts kernel (Better Auth over migration 1, setup, members, sessions with per-session CSRF, backoff, invite and reset links, agent tokens) exists as library code with no HTTP surface; the served client knows `SignedOutError`, `ForbiddenError` and the `server` location; chart routes are member-aware (purge admin-only, `requireRevision`), presence is member-scoped. Nothing is reachable in accounts mode until phase 2 wires the guard, pages, routes and start-up.
- 2026-12-08: phase 1 review (opus): 2 block, 3 follow-up. Fixed at landing: Better Auth runs with `transaction: false` through Kysely's `SqliteDialect` over our handle, because its `bun:sqlite` path held BEGIN across awaits on the connection our synchronous `inTransaction` shares (accepted cost: a failure between Better Auth's user and account inserts can leave a user with no password row; an admin removes and re-invites); presence `open` events reach only the tab owner's streams. Moved to phase 2: `codeForStatus` by explicit list (scaffold), enveloped 403s logged, two-member events stream test, member-scope envelope cases through `createApp` (lane a). Decided for phase 5: attribution stores ids and reads names on answer, instead of `renameMember` calling `accessChanged` (which phase 2 wires to closing event streams).
- 2026-12-08: phase 2 tagged `self-hosted-phase-2` after the gate (lint, typecheck, site check, test:server, test:e2e 126, site e2e 98, assemble-deploy, build:deploy, routes 49) and `rr vitest-ci` (five shards green; shard 1's one failure was the landing publish flake in Follow-ups, 6 of 6 alone on prod). Gate fix at landing: lane 2/d's compose and flag-row changes had left the Docker docs' compose block and the `--public-url` row out of step. Handoff: a member signs in to a server, shares one library, admins manage members and invites, members create agent tokens for `/mcp`.
- 2026-12-08: phase 2 review (opus): 0 block, 5 follow-up, all fixed in Codex run rfc12-2-fix (merged 1c06ed9d): MCP chart links use the public origin; account-route refusals tested through `createApp`; a short new password is reported on `next`; guard refusals declared in OpenAPI and pinned for accounts mode; accounts docs and reference corrected; the Docker accounts process test reaches `/mcp` with a member token, telemetry checked against a listener, two test-only exports dropped.
- 2026-12-08: phase 3 scaffold merged (Codex run rfc12-3-scaffold, ab985563): the proxy namespaces session cookies per server and routes by session tag; `accountsServer()` routes the client's `./` tag refresh to the server's page inside the test iframe.
- 2026-12-08: lane 3/b merged. Brief error: the editor has no Deleted view or purge UI, so case 3 checks a member's purge refusal through Bea's own session against the server; the missing UI is in Follow-ups. Case 4 asserts the 401 until lane 3/a's notice lands.
- 2026-12-08: the user approved the boards (artifact version 1796752617-5983, after the comment round: weekly dollar limits, cost-first usage, the searchable model picker, member search). Phases 4 and 9 are no longer held.

## Follow-ups
- Shutdown doesn't abort running assistant turns: a turn streaming at SIGTERM meets the 5 s close deadline, the process exits 1 and the turn's usage is not recorded. Pass the events shutdown signal into `assistantTurnRoutes` and abort `state.upstream` on it (final review).
- Adapters emit a usage event with 0 tokens when a provider omits usage, so such a turn costs $0 against the weekly limit; not seen with the four supported providers. Emit usage only when reported and charge the estimate otherwise (final review).
- `backup-command.ts` and `main.ts` import each other, and `main.ts` is 1045 lines: move argument parsing to `cli-args.ts` and the accounts start-up wiring to `accounts/start.ts` (final review).
- The admin check is written in five routers with two different refusals; one `requireAdmin` middleware in `accounts/guard.ts` (final review).
- `decorate` in `attribution/authors.ts` also deletes rows for reused ids, and two callers call it only for that; split out `forgetReusedIds` (final review).
- `throwIfRequestEnded` says "15 seconds" while the routes set `AbortSignal.timeout(15_000)` separately; share one constant (final review).
- `turn.ts` and `catalog.ts` throw HTTP-layer errors directly; add typed domain errors mapped in `assistantFailure` (final review).
- The theme editor repeats the theme-load failure wording five times and logs each failure twice; one `themeWords` sentence and one log (final review).
- `organization.browser.test.tsx` (lane 11a) still fakes `GET /assistant` answers our server never sends (not JSON, wrong shape, 500), against phase 9's decision that no test rewrites a real server answer; move those cases to unit tests of `readOrganization` or delete them.
- A theme read that lands just as another save's rename completes can still pair the old revision with the new body; the next save is then refused as stale (safe direction), and a reload clears it.
- Flaky on main, not this branch: `apps/site/src/components/landing/tables/tables-load-failure.browser.test.tsx` "a failed renderer releases settle and leaves the still and failure note" timed out on its `chunk.held` poll in `rr vitest-ci` shard 5 for phase 11; 5 of 5 alone on prod. Proposed as its own session.
- Account failures are worded and logged two ways: lane 4b's `adminFailure` and lane 4c's copied `accountFailure` in `PasswordDialog.tsx` and `TokensDialog.tsx` (different fallback sentence, different logging); `LinkDialog.tsx` sends a clipboard failure through `adminFailure`. One `accountFailure` in `apps/web/src/accounts/` and one copy-failure sentence.
- `createServedRequest` gained an `allowErrorResponse` flag instead of the scaffold's separate `createServerRequest`; move `errorFor` to the store's callers and drop the flag before more callers use it.
- `AdminScreen.tsx` and `AccountMenu.tsx` each call `useAccount()` and fetch `/me` separately, so a demotion shows in one and not the other until a reload; load the profile once in a provider.
- `TokenList.tsx` builds "Created ..." and "Last used ..." with `editedLabel(...).replace('Edited', ...)`; give it a verb-free time label.
- `MembersPage.tsx` renders the table only when `/me` loaded, with no notice when it failed.

- Assistant price table (`apps/api/src/assistant-proxy/catalog.ts`), checked 2026-12-08: it holds one price per model, so OpenAI's long-context rate (over 272K input tokens) and Claude Haiku 5.5's rate over 100K tokens are not modeled, and Gemini 3.8 Flash doubles on 2027-01-01 ($1.50 / $7.50). Update the table before then; admins can edit prices meanwhile. gemini-2.5-flash's $0.30 / $2.50 came from secondary sources because Google's pricing page no longer lists it.

- Flaky on main: `apps/site/src/components/landing/themes/themes-carousel.browser.test.tsx` "holds while keyboard focus is inside it" failed once in the phase 3 gate on macOS while four Codex runs loaded the machine (hover took 900 ms, the carousel moved on); it passed 5 of 5 on the Linux host and in `rr vitest-ci`. Needs the flaky-test procedure in `.claude/rules/testing.md`.

- Sign-out and session expiry don't close that session's events stream; it ends when the tab disconnects (lane 2/a review). The registry already receives `sessionId`, so a `closeSession` called from `Sessions.signOut`'s caller would close it.
- OIDC sign-in and SMTP (RFC 12 phase 6) are out of this run by decision 2026-12-08 and tracked as their own Phase 2 row in plans/README.md. Accounts mode keeps Better Auth so its OIDC support can be added there without replacing sessions.
- Flaky on main, not this branch: `apps/site/src/components/landing/publish/publish.browser.test.tsx` "after widening a measured narrow column, Replay uses the edge script ending on Desktop" failed once in `rr vitest-ci` (phase 2, Replay button not found) and passed 6 of 6 alone on prod. Needs the flaky-test procedure in `.claude/rules/testing.md`.
- The editor has no Deleted view or purge UI; the server's purge route (admins only) has no caller in the interface. Decide whether phase 4's library work adds one.
- Set the idle-memory budget for the accounts image from the first numbers `tests/docker/accounts.test.ts` reports, then assert it.
- MCP's `create_chart` and `render` don't see stored themes or the workspace default (`apps/api/src/mcp/chart-tools.ts`, `mcp/render.ts`).
- A colleague's theme change reaches open theme screens only on reload; theme events are `BroadcastChannel` only (`apps/web/src/themes/theme-events.ts`).
- A stopped turn without provider usage is charged an estimate (characters / 4), so spend for stopped turns is approximate.
- Anthropic, OpenAI and Gemini prices are a table in code; it needs updating when providers change prices.
- 2026-12-08: lane 8b review decisions (orchestrator, reversible): a member runs at most two turns at once, and a third is refused with `too_many_turns` (429) before any provider call; a stopped turn records usage that already arrived, else an estimate (input ceil(request JSON length / 4), output ceil(streamed characters / 4)) priced from the allowlist, while upstream is still aborted. A provider that sends nothing for 120 s ends the turn with an `overloaded` error frame. Provider error text reaching members has the key replaced and is capped at 300 characters.
- 2026-12-08: phase 6 tagged at c1f2aea0 (gate green; `rr vitest-ci` green on 42f63289, later changes server-only). Phase review: 11 findings, all fixed in `phase 6: review fixes` (unindexed bodies, filename ids, no-follow assets, index-before-body write order, close refusals, 100-character ids, backups hold the theme store, daily upload sweep, HTTP-over-file contract test).
- 2026-12-08: phase 8 tagged at b41ffccf (gate and `rr vitest-ci` green). Phase review: no blocking findings, three follow-ups. Taken: a provider stall now records no usage, like every other provider failure (a member's own stop is still charged its estimate). Kept, deviating from lane 8c's brief: a config of the wrong shape says "OpenStudio's server sent assistant settings it can't read. Reload the page." and a provider with no models says "This server offers no <Label> models. Choose another model.", in place of the off sentence, because both are more accurate. Deferred: the shared provider-refusal helper (Follow-ups).
- 2026-12-08: phases 4 and 7 tagged at 4c1d3b22 (gate and `rr vitest-ci` green). 7c's Docker page backs up a stopped non-accounts server through `docker compose run`, since the host may have no openstudio CLI. The token and password dialogs open on their first field.
- 2026-12-08: lane 10a merged. Startup keeps both browser stores opening at once on pages without a server tag; a tagged page opens charts first and, on an accounts server, uses the HTTP theme store without opening the browser's. 10a also changed `useLibraryBackup.ts` (server wording for identical themes) and `theme-backup.ts` (a zip restore on a server never sets the workspace default). By-eye on an accounts server at 1024x768: the copy offer shows once above the theme panels, copying lists both themes on the server, and after a reload the offer is gone and reserves no space.
- 2026-12-08: phase 10 tagged at 479d9f8b (gate and `rr vitest-ci` green).
- 2026-12-08: phase 4 review: one block, five follow-ups. Fixed: sign-out no longer spends or meets the shared form budget (a NAT's 30 posts could leave a session alive behind the sign-in page), and the menu treats only the server's redirect as signed out; a role refusal raised in a member dialog keeps the page notice after Cancel. The rest are in Follow-ups. A pre-existing flake surfaced while checking: the token, invite-link and code-block copy tests raced through the one system clipboard in parallel files; `apps/web/src/test/browser-setup.ts` now gives each test page its own clipboard.
- 2026-12-08: phase 7 review: two blocks, four follow-ups, all taken in one fix lane (rfc12-7fix): backup failures keep their cause and only destination failures are worded as one; Docker restore runs in a one-off container; the System page's command is shell-quoted; a failed index write no longer fails every later hold; the foreign-lock refusal is in troubleshooting; abandoned `.partial` snapshots are removed at the next backup. Orchestrator corrections: `SQLITE_FULL` from `VACUUM INTO` is the space refusal, and file copies stream.
- 2026-12-08: phase 7 review fixes merged (47c8059b). `VACUUM INTO` maps `SQLITE_FULL` to the full-store refusal; copies stream instead of buffering whole files.
- 2026-12-08: phase 10 review: one block, four follow-ups, all taken in one fix lane (rfc12-10fix): the server wording in the Layout tab's missing-theme notice and the import dialog gets tests; font upload words its failures for the server; the browser-themes offer stays when nothing reached the server, agrees in number and counts only themes not already there; a folder change while editing themes reads as the folder-change refusal, not a timeout. Checked and kept: the settle key is per host (port included), the offer's IndexedDB connection closes on `versionchange`, and a tagged page's fallback opens browser themes.
- 2026-12-08: lane 5b merged (042956ee). The orchestrator moved the row's on-disk caption into `rowEditedLabel` instead of a string replace in both rows. Its one surviving mutation (the generic conflict title) waits on landing test L4.
- 2026-12-08: phase 9 scaffold merged (981e6b79). The scaffold writes no product code under `apps/api/src`; the disk shim swaps only `system.ts`'s `node:fs/promises` import in a spawned test server. The scaffold's helper files run past the size guide (`local-server-commands.ts` 544 lines, `local-server-process.ts` 428): logged as a follow-up.
- 2026-12-08: lane 5a merged (5a2fdd7e). `describeChartStore` takes an optional expected attribution, so the attributed store's derived-meta cases compare exactly with no third variant. Follow-ups: `decorate` reads all of `chart_author` for one chart's meta, and every chart route repeats the `storeFor` choice.
- 2026-12-08: phase 10 review fixes merged. The offer's count uses `planThemeImport` against the server; a browser with only identical themes settles without an offer. Font 503s and the folder change are driven through controlled responses on the real token-refresh path, as the library's folder tests do.
- 2026-12-08: phase 5 landing test merged (28ea65c2): four browser tests cover L1-L6 and fail under each named mutation except a chart-route `get` reading the sidecar, which the panel never reads (5a's server tests cover it). By eye at 1280x900 on an accounts server: a 40-character name wraps inside both columns without moving the actions button. A disk chart beside attributed charts used the old row layout and its time sat out of line, so every row now takes the attribution columns when any chart names a member (`namesPeople`). `accounts-server.browser.test.tsx` now expects Lin's saved meta to name her.
- 2026-12-08: phase 5 gate green; the first `rr vitest-ci` failed `overwrite-retry.browser.test.tsx` (it expected the generic conflict sentence; it now expects the named one), the second failed landing case L4 on time: typing a 17-character title with the clock held took 18 s on a loaded shard, one chart redraw per key. Ada now appends one character; the case runs in 5.4 s on prod (was 12.5 s), five of five, and still fails under the generic-title mutation.
- 2026-12-08: phase 9 lanes a, b and c merged together (64874c8f). By eye at 1280x900: System (disk shim at 95%, long data folder) matches the board; assistant settings against a 300-model catalog put Save 16,000 px down, so the catalog now scrolls in its own 480 px region under a sticky header (deviation from the brief's "scrolls with the page", for sign-off); usage keeps cost first and the inline limit editor inside its row. Integration found a member seeing the role refusal twice (Settings and Usage); Usage now stays out on a role refusal. Lane c case 4 now saves the default through lane b's form. Follow-ups: the usage table truncates long member names at about 9 characters; no project-wide browser time zone pin, so the UTC-heading mutation is caught only on hosts off UTC.
- 2026-12-08: phases 5 and 9 tagged (`self-hosted-phase-5` at 58bad58e, `-9` at fb8ef41a); the gate's first run failed `e2e/assistant-lazy.spec.ts`: admin settings import `PROVIDERS` eagerly, so Vite now splits the SDK-free `openai-chat-request` and `gemini-request` shapers (about 700 bytes, no `dangerouslyAllowBrowser`) out of the panel chunk; the check's chunk pattern now skips `-request` chunks and the body check still rules out SDK code. Phase 11 lane a running (rfc12-11a).
- 2026-12-08: phase 9 review: two blocks, four follow-ups, all taken in rfc12-9fix: the System and assistant settings headings used undefined `type-section`/`type-title` (design-rules gains a defined-utility rule); tests that rewrote our server's answers are removed or moved to real states; Back up now awaits its refresh and the banner shares the page's status; a signed-out load shows one notice; the failed-catalog footer counts allowed rows; `accountsServer().restart()` keeps `server.token` current.
- 2026-12-08: phase 5 review: no blocks, six follow-ups. Taken in rfc12-5fix: prune removes only purged ids (a chart created during a purge kept losing its author row); the file store's sidecar skip gets its own option instead of riding on `editor`; same-named agents from two members don't merge into one Undo label; the attribution failure logs once with its class; `chart_author` stores `createdAt` so a reused id doesn't inherit old attribution or conversations. For the user: "Edited on disk, …" also shows after an index rebuild or a saved file whose attribution write failed, where nobody edited on disk.
- 2026-12-08: lane 11a merged (37cb4088). Approved scope changes: `useAssistant(isOpen)` re-reads policy on a closed-to-open transition (the dock keeps the panel mounted), skipped during a running reply. The off and over-limit sentences changed to the workspace wording. `providerText` in `assistant-proxy/errors.ts` now cleans provider error text for the key check, the catalog and turns (5dc92e71); a key echoed in a refusal is masked as `••••`.
- 2026-12-08: phase 11 tagged at 5dc92e71 (gate green; `rr vitest-ci` five shards green, shard 5 failed only the landing tables load-failure test, which this branch doesn't touch and which passed 5 of 5 alone on prod; see Follow-ups).
- 2026-12-08: final review, split over three opus reviewers (server accounts; proxy, attribution, stores and packages; editor): two blocks, sixteen follow-ups. Fixed in rfc12-ffs and rfc12-ffw (merged d8b8bbfc, f21213c4): Better Auth now gets our 12 to 256 password limits (129 to 256 characters crashed setup and invites and locked members out after a reset or password change); removing or demoting an admin deletes their unused invites; theme reads report the entry matching the body on disk during a publish (a put could pass If-Match against a revision whose body it never saw); a workspace model choice no longer overwrites the own-key provider's remembered model; a failed policy read on reopen keeps the workspace connection; the account menu checks the usage body; the usage refresh test signs out instead of faking our server. Kept as is: SetupCard shows no off notice when own keys are allowed, because `enabled: false` can't tell "never turned on" from "turned off". The rest are in Follow-ups.
- 2026-12-08: the final `rr vitest-ci` failed once in shard 2 on the new signed-out usage refresh case (the last Assistant click closed a panel the close click hadn't closed yet); not reproduced in about 40 prod runs. The case now waits for each panel state and restores its fetch spy (700eeb75). The user approved the merge to main and the push.
- 2026-12-08: the admin models Clear search case timed out twice in shard 2: reading 300 rows with a locator per row took 12.5 s. `modelRows` now reads the cells in one query (09ddb09e); `rr vitest-ci` then passed all six shards.
