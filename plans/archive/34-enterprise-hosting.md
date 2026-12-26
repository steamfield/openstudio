# Plan: Hosting for an organization

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-25. Timebox: none. Landing branch: deliver/enterprise-hosting.
Gate: `rr gate` (about 90s), plus `bun run test:docker` for phases that touch the image. Filtered tests: `bun test <path> -t '<name>'` (server), `bun run test -- <path>` (Vitest). Typecheck: `bun run typecheck`.
Runner: plain commands for filtered tests.
Worktree setup: `bun install --frozen-lockfile`.
Suppressions: biome-ignore, @ts-expect-error, .skip, .only, test.fixme

## Spec

A newsroom's IT team can run OpenStudio for their staff with the tools they already use: their identity provider, a load balancer or Kubernetes, a secrets store, a log collector, and their own bucket and CDN. The same settings let the project run one isolated instance per enterprise customer without anyone pasting a setup code.

Audit evidence (25 December 2026, published `0.1` and `edge` images): the default `0.1` image predates accounts and ignores `OPENSTUDIO_ACCOUNTS=1`; `/_studio/v1/health` answers 421 to any Host but the public one; a second container on the same folder takes the first one's lock and both run; sign-in needs `email_verified: true` in the ID token, which Entra ID doesn't document and Okta's docs put in UserInfo for the code flow; request logs only go to files; secrets only come from plain variables.

Decisions by the user, 25 December 2026:

- A hosted offer is one instance (container, volume, bucket, domain) per customer. No multi-tenant server. This changes the "no hosted service" line in plans 12 and 26.
- A first organization sign-in creates a member when the verified email's domain is on the operator's list. Off unless set. Passwords can be turned off. No group-to-role mapping.
- Kubernetes gets one tested single-replica manifest and docs. No Helm chart.
- v0.2.0 is released after the merge is approved. Changed at the merge: the release waits until npm publishing is set up, and the setup docs use the `edge` image until then ([Releasing](../../docs/releasing.md)).

In scope:

- Health probes from any Host. Request logs on stdout in the image. An audit trail in the logs.
- A folder lock that holds across containers.
- `_FILE` variants for secrets. A start-up warning for `OPENSTUDIO_*` variables this version doesn't read.
- Entra ID, Okta and Google sign-in; member creation by domain or open invite; organization-only sign-in; a session length cap; an unattended first admin.
- S3 key prefix, a publication URL with a path, and AWS role credentials.
- Scheduled backups with a retention count.
- Kubernetes manifest, AWS publishing template, `.env.example`, docs for IT and agents, an operator runbook, the 0.2.0 version bump and changelog.

Out of scope: multi-tenancy, Postgres, more than one replica, SAML, SCIM, LDAP, group mapping, a Helm chart, an audit screen (plan 15), a metrics endpoint, CloudFront or other CDN purge, moving existing publications between backends, billing or a customer control plane.

Assumptions:

- The audit trail is structured log lines, since these teams ship logs to a collector. Plan 15 keeps the screen.
- An admin removing a member is final until someone invites them again, even when their domain is allowed.
- Agent tokens keep working under organization-only sign-in. Removing the member ends them.

Error model: every bad setting is a `UsageError` printed as one sentence naming the variable, exit 1, before the database opens. A held folder is a `FolderLockedError`, printed and exit 1. Sign-in refusals show the existing sign-in page with a fixed sentence and never the provider's text. Storage and credential failures stay `PublicationStorageError` with the cause, shown to authors as `publish_failed`. A failed scheduled backup is logged as an error and tried again at the next interval. An audit write follows the logger's rules and never fails the request.

## Contracts (scaffold commit)

    apps/api/src/
      cli/environment.ts        resolves _FILE secrets; lists unread OPENSTUDIO_ variables
      cli/admin.ts              validates the unattended admin settings (phase 2)
      cli/oidc.ts               validates provider settings, including the new ones (phase 2)
      file-store/folder-lock.ts claims, refreshes and releases the folder lock
      accounts/oidc/provider.ts talks to the provider; returns a VerifiedIdentity
      accounts/oidc/identity.ts matches, links or creates the member for an identity
      accounts/removed.ts       remembers removed members so sign-in can't recreate them (phase 2)
      accounts/first-admin.ts   creates the first admin from settings (phase 2)
      publish/credentials.ts    supplies S3 credentials: static keys or the AWS chain (phase 3)
      backup-schedule.ts        runs backups on an interval and prunes old ones (phase 3)
      audit.ts                  the typed audit events and their one log line shape (phase 3)

Phase 1 signatures:

```ts
// cli/environment.ts
export const SECRET_SETTINGS: readonly string[];
/** @throws {UsageError} both forms set, unreadable file, or empty file */
export function withSecretFiles(env: Environment, readFile: (path: string) => string): Environment;
/** Sorted names of non-empty OPENSTUDIO_ variables this version doesn't read. */
export function unreadSettings(env: Environment): string[];

// file-store/folder-lock.ts, added to LockOptions
/** Told once when another process has replaced this owner's lock. */
onLost?: () => void;
/** Test seam and defaults: refresh every 5 s, call a foreign lock abandoned after 20 s unchanged. */
heartbeatMs?: number; abandonedMs?: number;
```

## Phases

### Phase 1: Runs safely behind a load balancer or orchestrator (MVP)

Demo: `docker build` the image, then `curl -H 'Host: 10.0.0.1' .../_studio/v1/health` answers 200, `docker logs` shows request lines, a second container on the same folder exits 1, and `OPENSTUDIO_SECRET_FILE` starts accounts mode.
Scaffold: 32fae1d5eeb5611bf7f756069755f98ed81a4044
Tag: 34-enterprise-hosting-phase-1
Test cases:

- Health answers 200 to a foreign Host, with `X-Forwarded-Proto: http` on an https site, and with an origin secret set. Every other path still answers 421 to a foreign Host. Local mode's Host rule is unchanged.
- With `OPENSTUDIO_LOG_STDOUT=1` each request is one JSON line on stdout, a warning appears once across stdout and stderr, and secrets are redacted there. Unset or `0` keeps today's output. Any other value is refused.
- A lock from another host that keeps changing is refused with a sentence naming that host; the owner's file is untouched. One that stays unchanged for the whole window is claimed. A clean release lets another host start at once.
- Two hosts racing for one abandoned lock leave one owner.
- A lock with our own hostname and pid but another owner id (two containers sharing a hostname, both pid 1) is watched like a foreign one: held while it is refreshed, claimed when it isn't.
- An owner whose lock was replaced is told once and doesn't remove the new owner's lock. The server then exits 1 at once and leaves the new owner's lock and `backup-key` in place.
- The live backup command in the same container still works while the lock is being refreshed.
- Each secret setting is read from its `_FILE` path, with one trailing newline removed. Both forms, an unreadable file and an empty file are refused by name, without the contents. An empty `_FILE` counts as unset. A `_FILE` form of a setting that isn't secret is reported as unread.
- A misspelled variable is named in one start-up warning and doesn't stop the server. Every variable the configuration reference documents for the server is known.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/guards.ts, apps/api/src/main.ts, apps/api/src/cli/args.ts, Dockerfile, apps/api/tests/public-mode/public-mode-guards.test.ts, apps/api/tests/mcp/guards.test.ts, apps/api/tests/logs/log-stdout.test.ts, apps/api/tests/docker/public.test.ts | contracts, apps/api/src/logging.ts, apps/api/tests/logs/log-files.test-support.ts | | opus | merged | deliver/enterprise-hosting-1a | health and stdout cases pass |
| b | M | apps/api/src/file-store/folder-lock.ts, apps/api/src/file-store/lock-watch.ts, apps/api/tests/file-store/folder-lock.test.ts, apps/api/tests/file-store/folder-lock-hosts.test.ts, apps/api/tests/backup/command.test.ts, apps/api/tests/backup/backup-process.test.ts | contracts, apps/api/src/backup-command.ts | | opus | merged | deliver/enterprise-hosting-1b | lock cases pass |
| c | M | apps/api/src/cli/environment.ts, apps/api/tests/cli/environment.test.ts, apps/api/tests/cli/environment-process.test.ts, apps/site/src/content/docs/configuration/reference.mdx | contracts, apps/api/tests/accounts/config/accounts-config-process.test.ts | | opus | merged | deliver/enterprise-hosting-1c | environment cases pass |

#### Lane a brief

- Goal: probes and log collectors work with the image's defaults.
- Interface: `hostGuard` in guards.ts; `processLogger` in main.ts; `LocalArgs.logStdout?: true` parsed in args.ts from `OPENSTUDIO_LOG_STDOUT` (`1`, `0` or unset).
- Behavior: `publicHostGuard` passes `HEALTH_PATH` on before the Host, origin-secret and https-redirect checks. With `logStdout`, the process logger writes every record at the configured level to stdout, redacted, and stops writing warnings to stderr so nothing is logged twice. Startup lines stay plain text. The Dockerfile sets `ENV OPENSTUDIO_LOG_STDOUT=1`.
- Entry points: `publicHostGuard`, `limitGuard`, `tokenGuard`, `accountsGuard` (the last three already exempt health; confirm), `processLogger`, `logFailure`'s fallback (stays on stderr).
- Invalid inputs: `OPENSTUDIO_LOG_STDOUT=yes` is refused with `Set OPENSTUDIO_LOG_STDOUT to 1 or 0.`
- Mutations: exempting every `/_studio` path instead of health; redacting only the file streams; leaving the stderr stream on.
- Decisions already made: health in local mode keeps the loopback Host rule. Health requests log at debug, as now.
- Out of scope: a readiness route, metrics, log format options, compose.yaml.
- Done when: `bun test apps/api/tests/public-mode apps/api/tests/logs apps/api/tests/cli` passes.

#### Lane b brief

- Goal: one writer per data folder, even when each container has its own hostname.
- Interface: `takeFolderLock` with `onLost`, `heartbeatMs`, `abandonedMs`.
- Behavior: the owner refreshes the lock file's mtime every `heartbeatMs` on an unref'd timer. A claimer that finds a lock from another hostname watches it; any change of mtime or text within `abandonedMs` means it is held: throw `FolderLockedError`, whose message for a foreign host is `Another OpenStudio on <host> is using this folder. Stop it first. Only one server can use a data folder.` Unchanged for the whole window means abandoned: reclaim through the existing guard, which must also recheck that mtime hasn't moved. Compare observed values only, never the file's time with this host's clock, since network volumes disagree. On each refresh the owner rereads the text; if it differs or the file is gone, stop refreshing and call `onLost` once. `release` stops the timer first.
- Owner id: the lock text gains a random `id`, so two owners never write the same text. Same hostname with our own pid and another id is watched for the window instead of claimed at once. A lock without an `id` is an older version's and follows the same rules; it is never refreshed, so it can't be told from an abandoned one (the upgrade docs say to stop the old server first).
- Server exit: the scaffold wires `onLost` in main.ts to print a sentence and `process.exit(1)` without `releaseFolder` or `forceExit`, both of which delete `backup-key`. Test it with a real process.
- Entry points: `takeFolderLock`, `reclaimLock`, `release`, `refuseForeignLock` (the backup command keeps refusing foreign hosts at once), `checkFolderLockHost`.
- Invalid inputs: a lock with no hostname, a non-string hostname or invalid JSON follows today's rules. A failed refresh other than a missing file is retried at the next beat.
- Mutations: comparing mtime with `Date.now()`; skipping the recheck in the guard; `release` removing a lock that isn't ours; `onLost` firing every beat.
- Decisions already made: same host with a different pid keeps today's process check. A container that was killed without a clean stop waits up to 20 s when it starts again.
- Out of scope: flock, a database lock, leader election.
- Done when: `bun test apps/api/tests/file-store apps/api/tests/backup` passes.

#### Lane c brief

- Goal: secrets can come from mounted files, and a setting this version ignores is visible at start.
- Interface: `withSecretFiles`, `unreadSettings`, `SECRET_SETTINGS` as in the contracts. The scaffold wires both in main.ts.
- Behavior: secret settings are `OPENSTUDIO_SECRET`, `_TOKEN`, `_OIDC_CLIENT_SECRET`, `_SMTP_PASSWORD`, `_ORIGIN_SECRET`, `_S3_ACCESS_KEY_ID`, `_S3_SECRET_ACCESS_KEY`, `_CF_PURGE_TOKEN`. `withSecretFiles` returns a new environment with the values filled in and the `_FILE` names removed. Messages: `Set OPENSTUDIO_SECRET or OPENSTUDIO_SECRET_FILE, not both.`, `Could not read OPENSTUDIO_SECRET_FILE at <path>.`, `OPENSTUDIO_SECRET_FILE at <path> is empty.` Add a "Secrets from files" section and `OPENSTUDIO_LOG_STDOUT` to the configuration reference.
- Entry points: `main` and `runBackupCommand` both read the environment; backup needs no secret, so it only must not fail on a `_FILE` variable.
- Invalid inputs: a directory path, a file with inner newlines (kept; the setting's own check refuses it), CRLF ending.
- Mutations: trimming all whitespace; warning on empty variables; stopping the server on an unread variable.
- Decisions already made: compose passes every variable, often empty, so empty means unset everywhere. Compose-only names (`OPENSTUDIO_VERSION`, `_PORT`, `_UID`, `_GID`) aren't passed to the container and count as unread.
- Out of scope: secrets managers, reloading.
- Done when: `bun test apps/api/tests/cli apps/api/tests/docs` passes.

### Phase 2: Staff sign in with the organization's account

Demo: against a local provider shaped like Entra ID and Okta, a new colleague signs in and appears under Members; with organization-only sign-in there is no password form and the first admin comes from settings.
Depends on: phase 1
Scaffold: dbefa53c07ed50f981a29ad6aa3f44e3ed472260
Tag: 34-enterprise-hosting-phase-2

Each phase's scaffold registers its new settings in `cli/environment.ts` (known names, and `SECRET_SETTINGS` for secrets), in main.ts's redaction list and in `cli/args.ts`. `OPENSTUDIO_ADMIN_PASSWORD` is a secret.

Settings, validated in the scaffold: `OPENSTUDIO_OIDC_TRUST_EMAIL` (`1`: accept an email the provider sends with no `email_verified` claim), `OPENSTUDIO_OIDC_ALLOWED_DOMAINS` (comma-separated, exact match), `OPENSTUDIO_OIDC_ONLY` (`1`), `OPENSTUDIO_SESSION_HOURS` (1 to 720, an absolute cap), `OPENSTUDIO_ADMIN_EMAIL`, `OPENSTUDIO_ADMIN_PASSWORD`, `OPENSTUDIO_WORKSPACE`.

Rules:

- `email_verified: false` is always refused, whatever the settings. When the ID token has no email or no `email_verified`, read UserInfo, whose subject must match. Its `email_verified` counts only when its email equals the ID token's, or the ID token had none.
- Order for an identity: linked subject, then a member with that verified email, then an unused unexpired invite for it (its role, and the invite is used up in the same transaction), then an allowed domain (role `member`), else refused. A removed email or subject is refused at the domain step only, so an invite is the way back in. Old removal rows can stay: once someone is a member again, they match before that step.
- Creating a member from an identity is a new synchronous `insertMember(db, …)` in `accounts/users.ts`, so the member, the link and the used invite commit in one `inTransaction`. `createMember` awaits Better Auth and needs a password, so it can't be used. Such a member has no `account` row; `setPassword` must create one when it is missing, so a later reset link works.
- The scope gains `profile`, and `VerifiedIdentity` gains `name` (string or null). The member's name is that claim, else the email's local part, cut to 100 characters.
- Two callbacks at once for one new person leave one member and two sessions.
- Organization-only: provider settings are required and organization sign-in is on without the admin switch. The password form is gone and `POST /sign-in`, password change, reset links and setting a password through an invite are refused on the server. An invite page offers organization sign-in. Refusals in `pages/oidc.ts` drop "Sign in with your email and password instead" in this mode (lane a, reading `organizationOnly(deps)` from `accounts/oidc/settings.ts`, implemented in the scaffold). The first start in this mode ends every existing session, recorded in `setting` so later starts don't.
- First admin: with no admin yet, `ADMIN_EMAIL` and `WORKSPACE` plus either `ADMIN_PASSWORD` or organization-only create the admin at start and no setup code is made. Once an admin exists these settings do nothing. Organization-only with no admin and no `ADMIN_EMAIL` is refused at start.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/oidc/claims.ts, apps/api/tests/pages/oidc.test-support.ts, apps/api/src/accounts/oidc/provider.ts, apps/api/src/accounts/oidc/identity.ts, apps/api/src/accounts/removed.ts, apps/api/src/accounts/users.ts, apps/api/src/pages/oidc.ts, apps/api/tests/pages/oidc-provider.ts, apps/api/tests/pages/oidc-members.test.ts, apps/api/tests/pages/oidc-flow.test.ts, apps/api/tests/accounts/identity/users.test.ts | | | opus | merged | deliver/enterprise-hosting-2a | |
| b | M | apps/api/src/accounts/first-admin.ts, apps/api/src/accounts/existing-sessions.ts, apps/api/tests/accounts/identity/start.test-support.ts, apps/api/src/accounts/bootstrap.ts, apps/api/src/accounts/auth.ts, apps/api/src/accounts/sessions.ts, apps/api/src/accounts/oidc/settings.ts, apps/api/src/pages/credentials.ts, apps/api/src/pages/link-pages.ts, apps/api/src/pages/index.ts, apps/api/src/routes/accounts.ts, apps/api/src/routes/admin.ts, apps/api/src/routes/sign-in.ts, apps/api/tests/accounts/identity/first-admin.test.ts, apps/api/tests/pages/organization-only.test.ts, apps/api/tests/accounts/identity/sessions.test.ts | | | opus | merged | deliver/enterprise-hosting-2b | |
| c | S | apps/web/src/admin/SignInPage.tsx, apps/web/src/admin/MemberMenu.tsx, apps/web/src/admin/MembersPage.tsx, apps/web/src/admin/MembersTable.tsx, apps/web/src/accounts/api.ts, apps/web/src/library/account-menu/, apps/web/src/admin/sign-in.browser.test.tsx, apps/web/src/admin/member-actions.browser.test.tsx | | | sonnet | merged | deliver/enterprise-hosting-2c | |

Contracts, implemented in the scaffold: `OidcSettings` gains `trustEmail?: true`, `allowedDomains?: string[]` (lowercase) and `only?: true`. `organizationOnly(deps): boolean` in `accounts/oidc/settings.ts`. `LocalArgs.accounts` gains `sessionHours?: number` and `firstAdmin?: { email; workspace; password? }`. Migration `removed-members` creates `removed_member (email text not null, issuer text, subject text, removedAt integer not null)`, whose time SQLite fills in. `AccountProfile` gains `passwords: boolean` and `SignInSettings` gains `only: boolean`, on the wire and in `apps/web/src/accounts/api.ts` types.

Test cases (each through the pages or routes unless noted):

- An existing member signs in when the ID token has the email but only UserInfo says `email_verified: true` (Okta's shape), and when the ID token has no email at all. UserInfo with another subject, or with a different email, is refused. UserInfo failing or missing from discovery is refused as unavailable or unverified, never a crash. A complete ID token makes no UserInfo request.
- With no claim anywhere (Entra ID's shape): refused by default, accepted with trust on. `email_verified: false` in either place is refused with trust on.
- A new colleague at an allowed domain becomes a member with the provider's name, or the local part without one. Near misses are refused: a subdomain, a lookalike suffix (`evil-example.org`), an unverified email, no list set. A Unicode or over-long name is cut to 100 characters.
- An open admin invite makes an admin and is used up; expired, used or revoked invites don't count. The invite's own link then shows as used.
- A removed member with an allowed domain is refused, also after their email changed at the provider (same subject). A new invite lets them back in by either way of accepting it, and later removals block again.
- Two callbacks at once for one new person: one member, both signed in.
- A member created without a password can be given one by a reset link once passwords are on, and signs in with it.
- Organization-only: the sign-in page has no password form and organization sign-in works with the admin switch never touched; `POST /sign-in`, `/me/password`, admin reset, an existing reset link and an invite's password form are refused without changing anything; an invite page shows the organization button and that sign-in creates the member; the refusals don't mention passwords; sessions from before the first start end and later ones survive a restart; turning the mode off brings passwords back.
- Session cap: with 8 hours, a session active all day still ends 8 hours after sign-in, cookie cache included. Unset keeps the 30-day slide.
- First admin: created with a password, or without one under organization-only and then linked at first sign-in; no setup code file or line; ignored once an admin exists, even with a different email; a bad email, short password or missing workspace is refused before the database opens; organization-only with no admin and no email is refused with its fix; a start that failed halfway can be started again.

#### Lane a brief

- Goal: Entra ID, Okta and Google accounts sign in, and new colleagues get a member account by invite or domain.
- Interface: `OidcProvider.verify` returns `VerifiedIdentity` with `name: string | null` and an `emailVerified` that already accounts for UserInfo and `trustEmail`. `matchMember(db, identity, { now, newId, allowedDomains })` keeps its result kinds. `insertMember(db, member, at)` in users.ts. `removed.ts` exports `rememberRemoval` and `isRemoved`.
- Behavior: the Phase 2 rules on verification, order, creation, removal and concurrency. Ids and dates match what Better Auth writes, so sessions, the members list and `createMemberSession` treat the new row like any other.
- Entry points: `verify`, `matchMember`, `removeMember` (remembers email and every linked subject), `setPassword` (creates a missing credential row), `memberFor` in pages/oidc.ts, and the REFUSALS wording under `organizationOnly`.
- Invalid inputs: non-string `email`, `name` or `email_verified`; `"true"` as a string is not verified; an email that fails `checkEmail` is unverified; UserInfo over plain HTTP follows the existing `assertAllowed` rule.
- Mutations: trust accepting `false`; matching a domain with `endsWith` on the whole address; skipping the subject check on UserInfo; creating the member outside the invite's transaction; forgetting the removed subject.
- Decisions already made: exact domains only. Role from a domain is always `member`. No group claims. No new refusal copy beyond dropping the password sentence.
- Out of scope: settings parsing, organization-only enforcement on password routes, UI.
- Done when: `bun test apps/api/tests/pages apps/api/tests/accounts/identity` passes.

#### Lane b brief

- Goal: an operator can require organization sign-in, cap session length and start a server without a setup code.
- Interface: `organizationOnly(deps)`, `sessionHours`, `firstAdmin` from the contracts; `createFirstAdmin(deps, settings)` in first-admin.ts called from `accountsStartState` before `ensureSetupCode`. It uses `createMember` with a password, and `insertMember` (stubbed in the scaffold, written by lane a and therefore implemented in the scaffold) without one.
- Behavior: the Phase 2 rules for organization-only, sessions, first admin, and the test cases above. A refused password route answers 403 with `Passwords are turned off here. Sign in with your organization.` `signInSettings.enabled` is true and the switch write is refused under organization-only.
- Entry points: `signInPage`, `passwordSignIn`, `postSetup`, `linkPage`, `postLink`, `limitedPage`, `/me/password`, `/admin/members/{id}/reset`, `setSignInEnabled`, `createAuth` session options, `SESSION_CACHE_SECONDS`' cookie cache, `accountsStartState`.
- Invalid inputs: covered by the settings parsing in the scaffold; the start-time refusal that needs the database throws `UsageError`.
- Mutations: hiding the form without refusing the POST; ending sessions on every start; the cap sliding with activity; creating a second admin when one exists.
- Decisions already made: agent tokens are unaffected. The invite link still works as the way in; its email must match the identity.
- Out of scope: provider and identity logic, UI, idle timeouts.
- Done when: `bun test apps/api/tests/pages apps/api/tests/accounts apps/api/tests/routes` passes.

#### Lane c brief

- Goal: the editor doesn't offer password controls the server refuses.
- Interface: `AccountProfile.passwords`, `SignInSettings.only`.
- Behavior: with `passwords: false`, the account menu has no Change password item and a member's menu has no Create reset link. The Sign-in admin page under `only` shows the switch on and disabled, described by `Turned on by the server's settings.`, and its password section reads `Password sign-in is turned off by the server's settings.` The introduction says that people at an allowed domain or with an open invite get an account the first time.
- Entry points: `AccountMenu`, `MemberMenu` through `MembersTable` and `MembersPage`, `SignInPage`.
- Invalid inputs: a server without the new fields (an older version during an upgrade) reads as passwords on and `only` false.
- Mutations: hiding the item from admins only; leaving the switch enabled.
- Decisions already made: copy as written above.
- Out of scope: new settings screens.
- Done when: `bun run test -- apps/web/src/admin apps/web/src/library/account-menu apps/web/src/accounts` passes.

### Phase 3: Publishes to the organization's bucket and looks after itself

Demo: publish through a prefix in a loopback S3 bucket with temporary credentials; a server with a short backup interval keeps the last two snapshots; signing in and publishing each write one audit line.
Depends on: phase 2
Scaffold: 7cba244bd8b5b1a8a55bb52a9afb7e5a5b57fac7
Tag: 34-enterprise-hosting-phase-3

Settings: `OPENSTUDIO_S3_PREFIX`, `OPENSTUDIO_S3_AUTH` (`keys`, the default, or `aws` for the AWS provider chain), a path allowed in `OPENSTUDIO_PUBLISH_URL`, `OPENSTUDIO_BACKUP_HOURS`, `OPENSTUDIO_BACKUP_KEEP` (default 7).

Rules:

- Scheduled snapshots go in `<backup directory>/scheduled/` and only that folder is pruned, so the snapshot format doesn't change and manual snapshots are never deleted. The interval counts from the newest completed snapshot there, not from process start.
- The storage location (disk, or endpoint, bucket and prefix) is recorded in `setting` with the first publication. A start with publications and a different location logs one warning naming both, then records the new one, because an unpublish would otherwise report success while the old file stays public.
- Temporary AWS credentials and session tokens never reach a log line: storage errors carry only the action, key and status.
- Audit lines go to their own `audit.log` and to stdout when that is on, whatever `OPENSTUDIO_LOG_LEVEL` says. `silent` included.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/publish/credentials.ts, apps/api/src/publish/s3.ts, apps/api/src/publish/service-url.ts, apps/api/tests/accounts/s3.test.ts, apps/api/tests/accounts/s3-credentials.test.ts, deploy/publishing/bucket.test.ts, deploy/publishing/check-storage.sh | | | opus | merged | deliver/enterprise-hosting-3a | |
| b | M | apps/api/src/backup-schedule.ts, apps/api/src/backup.ts, apps/api/src/backup-format.ts, apps/api/tests/backup/backup-schedule.test.ts | | | opus | merged | deliver/enterprise-hosting-3b | |
| c | M | apps/api/src/audit.ts, apps/api/src/accounts/, apps/api/src/access-requests/, apps/api/src/pages/, apps/api/src/routes/, apps/api/src/publish/service.ts, apps/api/tests/accounts/mode/audit.test.ts, apps/api/tests/accounts/mode/audit-sign-in.test.ts, apps/api/tests/accounts/mode/audit-access.test.ts, apps/api/tests/accounts/mode/audit.test-support.ts | | | opus | merged | deliver/enterprise-hosting-3c | |

Contracts, implemented in the scaffold unless a lane is named:

- `BucketSettings` gains `prefix?: string` (no leading or trailing slash) and replaces its two key fields with `credentials: { accessKeyId; secretAccessKey } | 'aws'`. main.ts's redaction list follows.
- `bucketCredentials(settings): () => Promise<{ accessKeyId; secretAccessKey; sessionToken? }>` in `publish/credentials.ts` (lane a).
- `Backups.take(options?: { scheduled?: true })`. `startBackupSchedule({ backups, everyMs, keep, now, taken, setTimeout, logger }): { stop(): void }` in `backup-schedule.ts` (lane b), started in main.ts after the server listens and stopped with the daily purge. `LocalArgs.accounts` gains `backupSchedule?: { hours: number; keep: number }`.
- `Audit = { record(entry: AuditEntry): void }` in `audit.ts`, on `AccountsDeps` as `audit`. `openLogFiles` returns an `audit` destination for `audit.log`, rotated like the others; main.ts builds the audit logger from it and stdout. `AuditAction` is the closed list in the lane c brief.
- `storageLocation(settings, folder): string` and the start-up check in `publish/location.ts`, called from `localServices` before `recoverFiles`.

Test cases:

- A prefix is part of every signed object path and of none of the public keys or URLs; `team/charts` and `charts` work, and `/x`, `x/`, `../x`, `x//y`, a space and an over-long prefix are refused at start. `OPENSTUDIO_PUBLISH_URL=https://cdn.example.org/charts/` gives readers `https://cdn.example.org/charts/c/<id>/`, and the page's own runtime and font links resolve under that path. A missing trailing slash is accepted.
- With `OPENSTUDIO_S3_AUTH=aws`, requests are signed with the session token as `x-amz-security-token`; credentials that are near expiry are fetched again before the next request; two publishes at once fetch them once; a provider that fails turns into a `PublicationStorageError` whose message and logged fields hold no credential. Static keys together with `aws` are refused. The endpoint defaults to the region's S3 endpoint and the region is required.
- Existing key-based R2 and S3 settings parse to the same requests as before.
- A server with a schedule and no snapshot takes one soon after start; one whose newest scheduled snapshot is younger than the interval waits for the remainder, also after a restart. Only completed scheduled snapshots beyond `keep` are deleted, oldest first, and only after a new one completed. Manual snapshots, other files and links in the folder are left alone.
- A failed scheduled backup (full disk, unwritable folder) logs one error and is tried again at the next interval at the latest; the server keeps serving. One that meets a running manual backup is retried shortly. Stopping the server during one leaves no completed-looking snapshot.
- The System page's last backup is the newest of both kinds.
- Each audited action writes exactly one line with who, what and from where, after it succeeded; a refused one writes none, except failed sign-ins. No line contains a password, token, link code, setup code or session id. Lines are written at `--log-level silent`, and `server.log` doesn't repeat them.
- A start with publications and another storage location warns once, naming both; the same location, a first start and an install from before this setting stay quiet.

#### Lane a brief

- Goal: publish into part of an organization's bucket with the credentials its platform hands out.
- Interface: `s3Publications(settings)`, `bucketCredentials(settings)`. The settings are parsed and refused in the scaffold (`cli/publishing.ts`), so this lane only uses them.
- Behavior: the prefix goes between the bucket and the key in the signed URL only; `checkKey` still sees the bare key. `aws` uses the default Node provider chain from `@aws-sdk/credential-providers`, imported only when selected (the scaffold adds the dependency), so web identity (EKS), container credentials (ECS, EKS Pod Identity), instance metadata and `AWS_*` variables all work. Cache until five minutes before expiration, and share one in-flight fetch. A credentials fetch is bounded by the request timeout.
- Entry points: `signedSender`, `guarded`, the `aws` refusal the scaffold left in `s3.ts`, `withCachePurge` (its URLs come from the base, so check a base with a path), `check-storage.sh` (add a prefix run).
- Invalid inputs: a provider with no credentials, a provider that hangs, and credentials with no expiration.
- Mutations: the prefix leaking into the reader's URL; a cached credential never refreshed; the cause of a provider failure logged with its message.
- Decisions already made: path-style addressing stays. Fake AWS at the HTTP boundary (container credentials endpoint on loopback through `AWS_CONTAINER_CREDENTIALS_FULL_URI`), not by mocking the package. The release build bundles the package; check `bun build` output still starts.
- Out of scope: ACLs, KMS headers, assuming another role, CloudFront purge, other clouds' native APIs.
- Done when: `bun test apps/api/tests/accounts` and `bash deploy/publishing/check-storage.sh` pass.

#### Lane b brief

- Goal: a server backs itself up without cron.
- Interface: `Backups.take({ scheduled: true })` writing to `<directory>/scheduled/`, `startBackupSchedule`, and `lastBackup` reading both folders where the System page uses it.
- Behavior: the Phase 3 rules. One `running` flag covers both kinds. A scheduled snapshot excludes the whole backup directory from the copy, not only `scheduled/`. The wait is computed from the newest completed snapshot's `createdAt`; a time in the future counts as now. Delays above the timer limit are split.
- Entry points: `createBackups`, `removePartials`, `lastBackup` and its callers, `EXCLUDED_STATE`, the restore command (a path inside `scheduled/` restores as any other).
- Invalid inputs: an unreadable manifest isn't a snapshot, so it is neither counted nor deleted.
- Mutations: counting the interval from process start; pruning before the new snapshot completes; pruning the manual folder; pruning by directory time instead of name.
- Decisions already made: accounts mode only, off unless `OPENSTUDIO_BACKUP_HOURS` is set (1 to 720), `OPENSTUDIO_BACKUP_KEEP` 1 to 365. `taken` runs once after each saved scheduled snapshot; main.ts records the audit line from it. Copying snapshots off the machine stays the operator's job and the docs say so.
- Out of scope: uploading to S3, encryption, cron expressions, UI.
- Done when: `bun test apps/api/tests/backup` passes.

#### Lane c brief

- Goal: an administrator can answer who signed in, who changed access and who published.
- Interface: `Audit.record({ action, actor, target?, detail?, address, requestId })`. A line is `{ level: 'info', time, event: 'audit', action, actor: { id, email } | null, target?, detail?, address, requestId, msg: 'audit' }`.
- Actions: `sign_in`, `sign_in_failed` (detail: method and reason; the typed email only when it is a valid address), `sign_out`, `setup`, `member_joined` (detail: how, from `joined` on `matchMember`'s result: invite, domain or link), `member_removed`, `role_changed` (detail: from and to), `password_changed`, `reset_link_created`, `invite_created`, `invite_revoked`, `agent_token_created`, `agent_token_revoked`, `access_request_decided`, `sign_in_settings_changed`, `publishing_settings_changed`, `assistant_settings_changed` (detail: which setting, never its value), `published`, `unpublished`, `backup_taken`.
- Behavior: one line per completed action, recorded where the action is committed so pages, routes and MCP tools can't miss it. `address` is the client address the guards already derive under trust proxy.
- Entry points: every non-GET route in `routes/{accounts,admin,publish,access-requests,backups,sign-in,assistant-settings}.ts`, the forms in `pages/index.ts`, the organization callback, and the first admin from settings (actor null). No MCP tool publishes. Lane b and main.ts record scheduled backups, so this lane records only the ones a member starts.
- Invalid inputs: a failing audit write follows the log files' rule: report once, never fail the request.
- Mutations: recording before the commit; recording a refused request; dropping lines at `silent`; a link code in `target`.
- Decisions already made: chart edits aren't audited; attribution already records them. No table, no UI, no retention beyond rotation.
- Out of scope: shipping logs anywhere, a viewer.
- Done when: `bun test apps/api/tests/accounts/mode apps/api/tests/pages apps/api/tests/logs` passes.

### Phase 4: An IT team or an agent can set it up from the docs

Demo: a fresh agent given only the docs' Markdown sets up a team server; the manifest runs on a local k3s; `cfn-lint` passes on the AWS template.
Depends on: phase 3
Scaffold: 89ef4362
Tag: 34-enterprise-hosting-phase-4

Rules:

- `deploy/compose.yaml` stops listing every setting. The service reads `.env` through `env_file`, so a new setting never needs a Compose change. The four settings Compose itself uses (`OPENSTUDIO_VERSION`, `OPENSTUDIO_PORT`, `OPENSTUDIO_UID`, `OPENSTUDIO_GID`) are blanked under `environment`, or the server would warn about them.
- One replica everywhere: `Recreate` in Kubernetes, stop-then-start elsewhere. The data volume is block storage or a local disk, never NFS or EFS, because of SQLite and the folder lock.
- Docs state what was tried and what comes from a vendor's documentation. Entra ID, Okta and a live AWS account weren't tried.
- Nothing in `deploy/` contains a usable secret. A placeholder is a value the server refuses.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | deploy/kubernetes/, deploy/aws/, deploy/publishing/README.md, deploy/publishing/verify.ts, apps/api/tests/deploy/kubernetes-manifest.test.ts, apps/api/tests/deploy/aws-template.test.ts | | | opus | merged | deliver/enterprise-hosting-4a | |
| b | M | apps/site/src/content/docs/self-hosting/set-up-for-a-team.mdx, apps/site/src/content/docs/self-hosting/organization-sign-in.mdx, apps/site/src/content/docs/self-hosting/docker.mdx, apps/site/src/content/docs/self-hosting/back-up-and-upgrade.mdx, apps/site/src/content/docs/configuration/, apps/site/src/lib/docs.ts, apps/site/src/lib/docs.test.ts | | | opus | merged | deliver/enterprise-hosting-4b | |
| c | M | apps/site/src/content/docs/self-hosting/kubernetes.mdx, apps/site/src/content/docs/self-hosting/aws.mdx, apps/site/src/content/docs/self-hosting/publish-to-your-cdn.mdx, apps/site/src/content/docs/choose-how-to-run/compare.mdx, apps/site/src/content/docs/share/embed-on-your-site.mdx, docs/hosting-for-customers.md, README.md | | | opus | merged | deliver/enterprise-hosting-4c | |

Contracts, implemented in the scaffold:

- `deploy/compose.yaml` with `env_file`, `deploy/.env.example` (every group of settings, commented out except the ones a team server needs), and the copy of the compose file in docker.mdx, since a test compares the two byte for byte.
- `apps/api/tests/deploy/publish-config.test.ts`: the compose default tag is the package's minor version; every name in `.env.example` is a setting the server or Compose reads.
- The six self-hosting pages exist with frontmatter, title and order, so links between lanes b and c resolve: static-build 1, set-up-for-a-team 2, docker 3, organization-sign-in 4, publish-to-your-cdn 5, kubernetes 6, aws 7, back-up-and-upgrade 8.
- File names lane c's pages link to: `deploy/kubernetes/openstudio.yaml`, `deploy/aws/publishing.yaml`.

Facts the lanes rely on, true in the scaffold:

- Health: `GET /_studio/v1/health` answers 200 with `{"version":"0.2.0"}` for any Host header.
- `OPENSTUDIO_ADMIN_EMAIL` with `OPENSTUDIO_WORKSPACE` and a password, or with organization-only sign-in, creates the first admin at start. Then no setup code is printed.
- Secrets take a `_FILE` form. The full list is `SECRET_SETTINGS` in `cli/environment.ts`.
- The image logs to stdout as JSON lines, with start-up text in between. Audit lines have `"event":"audit"`, contain member emails, and also go to `/data/.openstudio/logs/audit.log`, which keeps six files of 20 MB. Attempts past the form budget aren't audited.
- Scheduled backups go to `<backup directory>/scheduled/`, the first one 10 seconds after start. They hold the folder's charts and database, but not a bucket's files.
- With `OPENSTUDIO_S3_AUTH=aws` the server uses AWS's default provider chain. A failed publication logs `Publication failed` with `storage`, `causeName` and `causeCode`.
- Moving publication storage: charts published before stay where they were and can't be taken down until the server is set back. The start logs a warning naming both places. New publications work in the new place.
- An upgrade stops the old server first. A new container on the same folder waits for the old one's lock for up to 20 seconds, then refuses to start.
- `.env` values with `$` or `#` need single quotes.
- The unpublished page in a CDN is cached for a minute, numbered versions for a day.

Test cases:

- The manifest parses; every `OPENSTUDIO_` name in it is one the server reads; it has one replica, `Recreate`, `enableServiceLinks: false`, a non-root user that owns the volume, a read-only root, and probes on the health path. Its settings, with the placeholders filled in, pass the server's own argument parser; with the placeholders left in, the server refuses to start.
- The CloudFront function in the template, run as code: `/c/<id>/` and `/c/<id>/v/3/` get `index.html`, `/runtime/x.js` and an unknown path are unchanged. The template's policy equals the one in `rules/response-headers.json` with the hostname replaced. The role policy grants get, put and delete on the prefix only.
- `llms.txt` lists set-up-for-a-team first for whoever runs a server, and every internal link resolves (the site's existing check).

Inline: version 0.2.0 in every workspace, CHANGELOG, docs/releasing.md, docs/test-map.md, plans/README.md.

#### Lane a brief

- Goal: an IT team applies one file for Kubernetes and one for S3 with CloudFront, and both are right the first time.
- Interface: `deploy/kubernetes/openstudio.yaml` (ConfigMap, Secret with refused placeholders, PersistentVolumeClaim, Deployment, Service, Ingress) and `deploy/aws/publishing.yaml` (CloudFormation: private bucket, origin access control, bucket policy, cache policy, viewer-request function, response headers policy, distribution, and a managed policy for the server's role).
- Behavior: secrets reach the pod as mounted files through the `_FILE` settings. `/tmp` is an `emptyDir`. Template parameters are the reader hostname and certificate (both optional), the key prefix, and whether search engines may index. The distribution ignores query strings, honors the objects' `Cache-Control`, and answers 404 for a missing object. Outputs are the exact `OPENSTUDIO_` lines to paste into `.env`.
- Entry points: `deploy/publishing/README.md` gets an AWS section and says what each file needs; `verify.ts` must accept a base URL with a path if it doesn't already.
- Invalid inputs: a certificate without a hostname, or the reverse, is refused by the template's rules.
- Mutations: a second replica; `RollingUpdate`; the role policy on the whole bucket; the function rewriting `/runtime/`; granting the reader a bucket listing without a default root object.
- Decisions already made: CloudFormation, not Terraform. No Helm. No load balancer or instance in the template; the AWS page describes those.
- Out of scope: running against a live account, CloudFront purge, Ingress controllers' own annotations beyond a comment.
- Done when: `bun test apps/api/tests/deploy` passes and `uvx cfn-lint deploy/aws/publishing.yaml` is clean.

#### Lane b brief

- Goal: someone who has never seen OpenStudio, or an agent, goes from an empty Linux server to staff signing in, reading one page and following links only for their provider.
- Interface: set-up-for-a-team is the path: what you need (server size, DNS, ports, outbound hosts), files to download with `curl`, `.env`, start, check with a command and its expected output, first admin by setup code or by settings, invite or organization sign-in, backups, then where to publish. organization-sign-in covers Entra ID, Okta and Google, each with the callback URL, the values to copy and the settings that provider needs, then joining, organization-only and what removing a member does.
- Behavior: every step has a command and a way to see it worked. docker.mdx keeps the image, the compose file, proxies and variables, and stops being the team guide. The reference page stays the one full list of settings; other pages link to it instead of repeating it.
- Entry points: `START_PAGES` in docs.ts, the troubleshooting page (421, held folder, unread setting, disk full, sign-in refusals with the exact sentences), back-up-and-upgrade (scheduled snapshots, stop the old server before upgrading, copies off the machine).
- Invalid inputs: quote error sentences from the source, never from memory.
- Mutations: not applicable to prose. Run every command shown against the built image and report which ones ran.
- Decisions already made: Entra ID needs `OPENSTUDIO_OIDC_TRUST_EMAIL=1`, with the reason. Token mode takes no live backup. Tests that read docker.mdx (`public-config-startup.test.ts`, `publish-config.test.ts`) stay passing.
- Out of scope: Kubernetes, AWS and CDN pages, screenshots.
- Done when: `bun run check:site` and `bun test apps/api/tests/deploy apps/api/tests/docs apps/api/tests/public-mode` pass.

#### Lane c brief

- Goal: a team on Kubernetes or AWS finds its page, a team with any CDN knows what that CDN must do, and the project's own operator can run one instance per customer.
- Interface: three pages and `docs/hosting-for-customers.md` (what to create per customer, unattended settings, isolation, upgrade order, backup and restore, moving a customer out, what the project doesn't have yet).
- Behavior: publish-to-your-cdn starts with the built-in `/p/` address, then a bucket with any CDN as a list of requirements, then AWS and Cloudflare, then the plain folder download for a CMS. aws.mdx covers one EC2 instance with an EBS volume behind an ALB, or ECS on EC2 with the same volume; it says Fargate with EFS isn't supported and why. compare.mdx and embed-on-your-site.mdx stop saying hosted publishing isn't available.
- Entry points: README "Deployment" and its self-hosting link; the ALB health check path; IMDSv2 hop limit 2 for role credentials from a container.
- Invalid inputs: not applicable.
- Mutations: not applicable to prose. Check each vendor claim against the vendor's current page and link it.
- Decisions already made: one instance per customer. State the limits plainly: one replica, a short stop during an upgrade, no SAML or SCIM, no metrics endpoint.
- Out of scope: pricing, contracts, a control plane.
- Done when: `bun run check:site` passes.

## Log

- Plan critique, 25 December. All eight findings held and are folded in: member creation path, lock owner id, exit on a lost lock, snapshot retention, organization-only wording and sessions, setting registration, changed storage location, audit level.
- Lanes write their own tests from the case lists instead of the scaffold. The user's standing rule is one review per phase and none per lane, so auth lanes carry no `review: lane`.
- Lane 1a put its public health cases in `tests/mcp/guards.test.ts`; they moved to `tests/public-mode/public-mode-guards.test.ts` when it landed, since they test public mode.
- Lane 1b: a missing `.openstudio` folder is retried rather than reported as a lost lock, so the "served folder is gone" message still appears. The abandoned window is counted in looks, not elapsed time.
- Phase 1 review: six findings, all fixed. `bun --watch` waited 20 s for its own lock, Kubernetes service variables were reported as unread settings, a failing refresh was silent, a server that had lost its folder could delete the new owner's backup key, the wait at start was silent and ignored SIGTERM, and one test depended on disk space.
- Lane 2c read the profile a second time for the member menu; the admin screen now passes it down. Its test helper moved to `test/network/studio-server.ts`.
- Lane 2b: turning passwords off ends every session once, at the first such start. A member who already has the configured admin email is promoted and takes the configured password. The first admin's role is granted last, so an interrupted start finishes on the next one.
- Lane 2a: removing a member also deletes open invites for their email, or an old one would undo the removal. An email that differs between the ID token and UserInfo is refused even when the operator trusts the provider's emails.
- Phase 2 review: six findings, all fixed. An approved access request that never created an invite could undo a later removal, a member without a password was offered Change password and had their sign-in attempts spent by it, and emails Better Auth refuses passed our own check. `matchMember` now says how a member joined, which phase 3 lane c records and tests. The review found no way past the sign-in rules.
- Lane 3b: an overdue backup waits 10 s after start and one that meets a manual backup retries after 30 s. The snapshot just taken is never pruned, even when a wrong clock dated older ones later. A backup folder reached through a link was copied into itself, so the copy compares real paths.
- Lane 3a: the server bundle's browser condition picked AWS's browser code, which can't read a role, so `aws` worked only from source. Every server build now goes through `apps/api/scripts/bundle.ts`. A storage failure's cause keeps only its name and code. The server logs which bucket request failed and why, since `publish_failed` alone doesn't tell an operator that a role is missing.
- Lane 3c: attempts past a network's form budget, and callbacks with no sign-in under way, leave no audit line, or anyone could rotate the history out of `audit.log`. The backup command's snapshots are recorded with no actor.
- Phase 3 review: four findings, all fixed. After a move to another disk, bucket or prefix, new charts pointed at a runtime and fonts that were never uploaded there, and pending deletions ran against the wrong place. Each stored file and each pending deletion now carries its location (migration 9), and one that belongs elsewhere waits until the server is set back. Role credentials that still work outlast a failed renewal. The review found nothing blocking in backups, the audit trail or the bundling. A publication race test assumed which of two requests won; it failed one run in ten before this phase's fixes too.
- Writing the docs turned up product problems, fixed before the final review: setting a bucket broke every chart embedded from `/p/` (the server now keeps serving them and redirects a chart once it is published again); Microsoft's shared issuers were accepted, so another tenant's admin could claim an admin's email here; a failed organization sign-in logged no cause; the accounts database was readable by other users of the machine; a restore refused a new ext4 volume; the server closed idle connections at the same 60 seconds as an ALB; and the author's message said storage "did not answer" when it had refused.
- The release job ran the whole suite on one runner with a 30 minute limit, and had never run. It now checks that CI passed on the commit and tests only the packed builds.
- Docs trial: an agent given only the Markdown set up a team server over HTTPS, with a first admin from settings, a daily backup and a restore, and one command failed on the way (a sign-in by `curl` without an `Origin` header). It had to read ahead for the admin settings, which now come before the start step.
- Final review: eight findings, all fixed. A chart taken down or corrected on a bucket came back in its old form when the server was set back to its disk; backups held a world-readable copy of the accounts database; upgrading and moving to a bucket in one restart lost the disk's charts; the page that replaces a chart could name a runtime that wasn't in the bucket; the header that stops proxies buffering had no test; a second bucket move redirected to the wrong bucket; the image could be released from a commit CI had failed; and a server that doesn't own its database file couldn't start.
- Fix review: the eight fixes hold, and it found two regressions in them, both fixed. Upgrading a server that had already moved to a bucket put its old disk copies back in front of readers, takedowns included; and a chart taken down on the disk after moving back lost its `embed.js`, so articles loading it got a 404.

## Follow-ups

- CDN purge for CloudFront. The stable page is cached for one minute, so an unpublished embed goes away quickly; numbered versions can stay cached for a day.
- A sole admin without a password is locked out if the provider is lost and no mail is set up. The docs say to create the first admin with a password. A recovery command would remove the trap.
- Replacing an Entra app registration changes everyone's subject, so each member has to be removed and invited again. An admin action to unlink a member's organization sign-in would do.
- Files published on the server's disk stay there after a chart is taken down from a server that has moved to a bucket. Readers can't reach them, on the disk or after moving back.
- A numbered version published to one bucket redirects to the next bucket once its chart is published again there, where that version may not exist.
