# Plan: 12 Self-hosted server, accounts mode

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/shared/scripts/plan_graph.py
Started: 2026-12-08. Timebox: none. Landing branch: deliver/self-hosted.
Gate: the AGENTS.md full gate (measured once before phase 1 lands). Filtered tests: `bun test apps/api/tests/<path>` for the server, `bun run test -- --project <library|web-node|web-browser> <files> --maxWorkers=4` for Vitest. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Runner: plain commands. Before merging a phase, `rr vitest-ci` (CI's six shards on the Linux host).
Worktree setup: `bun install --frozen-lockfile`.
Lanes: Codex through the foreman CLI (user, 2026-12-08: "Delegate execution work to codex subagents"). `gpt-6.1-sol` for judgment lanes, `gpt-6.1-terra` for mechanical ones; never 6.2. Branch per lane: `foreman/self-hosted-<phase><lane>`, cut by `foreman start --new-worktree --from <phase base>`. I orchestrate, write contracts and the scaffold, check each lane, run the gate and merge. Every contract: AGENTS.md and `.claude/rules/testing.md` (plus `apps/api/docs/api.md` and `apps/api/docs/testing.md` for server lanes) are binding; run only its own filtered tests, once per change (rerunning after a fix is expected); no in-run Codex review; moves only with `git mv`. Lanes write their own tests from the brief's test-case list (the Codex flow in `~/.claude/commands/execute/codex.md`); I read them against the list at landing. Reviews are opus `ce:code-reviewer` agents at phase ends and the final. Each `foreman wait` is its own background Bash call.

Progress: phases 1 and 2 of 9 tagged (`self-hosted-phase-1`, `self-hosted-phase-2`, 2026-12-08); phase 3 running; boards approved 2026-12-08.

Design source: RFC `plans/technical/12-self-hosted-server.md` (reviewed by `ce:devils-advocate` 2026-12-08, 16 findings folded in; the deliver critique step is skipped, user confirmed 2026-12-08).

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

    apps/web/src/test/local-server-process.ts   startLocalServer(devProxy?, { assets?, entry?, accounts?: true }): accounts mode sets OPENSTUDIO_ACCOUNTS=1, a fresh OPENSTUDIO_SECRET and --public-url http://127.0.0.1:<port>, completes setup over HTTP (Ada, admin of "Metro Desk") and adds Bea (member) through an invite; returns `accounts: { admin, member }` credentials (email, password) and `signIn(email)` returning a cookie header
    apps/web/src/test/local-server-commands.ts  browser commands `accountsStart()`, `accountsSignIn(token, email)` (sets the session cookie for the Vite origin through the proxy), `accountsSignOut(token, email)` (ends that member's sessions server-side, as removal or expiry would), `accountsCharts(token)`; the Vite proxy for `/_studio` (and `/sign-in`) rewrites Host and Origin to the server's public origin for accounts servers
    apps/web/src/test/local-server.ts            `accountsServer()`: starts it, signs Ada in, puts the page tag in the document the way the served page would, disposes it in `onTestFinished`
    e2e/support/accounts.ts                      Playwright fixture `accounts` over the built editor: one accounts server per test and `signIn(context, email)` through the real sign-in page
    apps/web/src/test/accounts-server.browser.test.tsx  smoke: Ada lists charts through the proxy; a request without the session is 401 `signed_out`

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/EditorNotice.tsx, apps/web/src/editor/state/overlayReducers.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/state/state-ui.test.ts, apps/web/src/editor/autosave.ts, apps/web/src/charts/store-words.ts, apps/web/src/editor/signed-out.browser.test.tsx | contracts | | gpt-6.1-sol | running | foreman/rfc12-3a | signed-out browser tests pass |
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

Boards approved 2026-12-08 (https://claude.ai/artifact/WFxYXVHZGjDWg4oHw6B5MZ, version 1796752617-5983). Styled setup, sign-in, invite and reset pages; the admin area shell and the Members page; the account menu (agent tokens, change password, sign out).
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/pages/styles.ts, apps/api/tests/pages-style/ | contracts | | gpt-6.1-sol | pending | | page style tests pass |
| b | M | apps/web/src/admin/ | contracts | | gpt-6.1-sol | pending | | Members page browser tests pass |
| c | M | apps/web/src/library/account-menu/ | contracts | | gpt-6.1-sol | pending | | account menu browser tests pass |

### Phase 5: people on charts

`chart_author`, author and last editor in the library, the named conflict notice and Undo label, the per-member assistant record (RFC phase 2). Attribution stores member ids and reads names from the `user` table when it answers; the session's `member.name` can be up to 5 minutes stale after a rename (cookie cache) and is never written into a record.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/attribution/ | contracts | | gpt-6.1-sol | pending | | attribution tests pass |
| b | M | apps/web/src/library/attribution/ | contracts | | gpt-6.1-sol | pending | | library attribution browser tests pass |

### Phase 6: themes and workspace settings on the server

`ThemeStore` in `packages/library`, the file and HTTP theme stores, the default theme, the one-time copy from a browser (RFC phase 3).
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/theme-store/ | contracts | | gpt-6.1-sol | pending | | theme store contract tests pass |
| b | M | packages/library/src/http-theme-store.ts | contracts | | gpt-6.1-sol | pending | | HTTP theme store tests pass |

### Phase 7: running it

Backup and restore, the System route, disk warnings, the upgrade job, idle memory and image size in CI, the docs (RFC phase 4).
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/backup.ts | contracts | | gpt-6.1-sol | pending | | backup tests pass |
| b | M | docs/accounts.md | contracts | | gpt-6.1-terra | pending | | docs checks pass |

### Phase 8: organization assistant keys

Keys, allowlist, policy, cap, the proxy route, the per-provider proxy clients, usage (RFC phase 5). Limits (user, board comment 2026-12-08): weekly spend limits in dollars only, no daily cap (user, board comment 2026-12-08: bursty days must not be blocked): a workspace weekly limit, a default weekly limit per member with per-member overrides, weeks reset at a fixed Monday 00:00 UTC, not a rolling window; usage is reported as cost first with tokens as detail, priced per model; at a limit the proxy refuses that member (or everyone) with a typed refusal until the reset; `GET /_studio/v1/me/assistant-usage` returns this week's spend, the member's limit and the reset time for the account menu.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/assistant-proxy/ | contracts | | gpt-6.1-sol | pending | | proxy tests pass |
| b | M | packages/assistant/src/proxy-client/ | contracts | | gpt-6.1-sol | pending | | proxy client tests pass |

### Phase 9: admin System and Assistant pages

Board comments 2026-12-08: the Assistant page's usage chart leads with cost per member, tokens as detail; the allowed-models picker searches and filters the provider's full list (OpenRouter returns hundreds) and shows price per million tokens and context length per model; the Members page (phase 4) gets a name/email filter, a role filter and a live count.

Held until the user approves the boards.
Depends on: phase 4, phase 7, phase 8

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/admin/system/ | contracts | | gpt-6.1-sol | pending | | System page browser tests pass |
| b | M | apps/web/src/admin/assistant/ | contracts | | gpt-6.1-sol | pending | | Assistant page browser tests pass |

(Owned files for phases 2 to 9 are first cuts; each phase's rows are settled with its briefs.)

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

- Sign-out and session expiry don't close that session's events stream; it ends when the tab disconnects (lane 2/a review). The registry already receives `sessionId`, so a `closeSession` called from `Sessions.signOut`'s caller would close it.
- OIDC sign-in and SMTP (RFC 12 phase 6) are out of this run by decision 2026-12-08 and tracked as their own Phase 2 row in plans/README.md. Accounts mode keeps Better Auth so its OIDC support can be added there without replacing sessions.
- Flaky on main, not this branch: `apps/site/src/components/landing/publish/publish.browser.test.tsx` "after widening a measured narrow column, Replay uses the edge script ending on Desktop" failed once in `rr vitest-ci` (phase 2, Replay button not found) and passed 6 of 6 alone on prod. Needs the flaky-test procedure in `.claude/rules/testing.md`.
- The editor has no Deleted view or purge UI; the server's purge route (admins only) has no caller in the interface. Decide whether phase 4's library work adds one.
