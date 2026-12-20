# Plan: Accounts and hosted publishing

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-19. Timebox: none. Landing branch: deliver/hosted-publishing.
Base: 718436aa649dc0a6a7e9692a93d6aa75103ae660
Gate: `bun run gate`. Filtered tests: `bun test apps/api/tests/<path>` and `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr for remote verification.
Worktree setup: `bun install --frozen-lockfile`.

Completed 20 December 2026 in local merge `d3e958df`.

## Spec

Finish [12](technical/12-self-hosted-server.md#phases) and deliver [13](13-publish-and-hosted-embeds.md) through [28](../28-publishing-to-cloudflare.md). Preserve the requirements, tests and error table in 28. All setup is opt-in outside accounts mode. The first installation uses an isolated loopback Docker service on prod-local with disk storage. No change to production DNS, public routing, paid infrastructure or external email during tests.

- SMTP delivers admin invitations and resets when configured. Link-only installs keep their HTTP contracts. Request approvals never send email.
- OIDC uses a trusted, operator-configured provider, enabled by an admin. Sign in existing members only, with verified email and durable issuer/subject binding. Keep passwords available. No open registration or SAML.
- Self-hosted publishing comes before R2 and the invitation-only demo. No anonymous publishing. Keep demo access requests off ordinary installs.
- Assumptions for deployment examples are origin.steamfield.io and private reporting instructions. R2 is optional because public reads can incur charges outside the server's control. Leave billing and public cutover to the owner.
- Error model follows apps/api/docs/api.md and the refusal table in plan 28. Keep secrets out of diagnostics. Invalid optional configuration fails startup with UsageError. Storage failures leave the previous version readable. Never retry a non-idempotent mail or publish implicitly.

## Contracts (scaffold commit)

- apps/api/src/cli/mail.ts validates before opening the database and apps/api/src/accounts/mail.ts delivers using OPENSTUDIO_SMTP_HOST, PORT, FROM and optional USER and PASSWORD (all with OPENSTUDIO_SMTP_ prefix). Use Nodemailer, TLS on 465, mandatory STARTTLS elsewhere, bounded connection and response times. Accept only one plain mailbox per address. No file or URL content. main.ts supplies the optional transport to AccountsDeps. No network until admin action.
- apps/api/src/routes/admin.ts sends the newly committed link once to its bound address. Its existing 201 body gains optional delivery ('sent' or 'failed') only when configured. LinkDialog reports the outcome and keeps Copy link available. A failed send cannot undo a password reset or create a second link.
- apps/api/src/accounts/oidc/ owns provider discovery, PKCE, nonce, verified claims and a short-lived browser-bound state. Server pages handle the redirect and callback. Sign-in admin routes enable the configured provider, without returning secrets. Use a maintained OIDC library and Better Auth sessions.
- packages/core/src/published-folder.ts and embed-folder.ts share the renderer and CSV projection per 28. packages/library resolves faces. apps/api/src/publish/ owns version records, quota reservations, storage adapters and recovery. Serialize conflicting writes including delete, check revision and expected version, record staged keys before upload, and recover interrupted stable-page swaps. apps/api/src/routes/publish.ts is the authenticated surface. Public files use allowlisted keys and isolated responses.
- apps/web/src/editor/commands/publish.ts flushes saves and handles typed failures. The library and editor read published state outside chart metadata. apps/api/src/access-requests/ handles approvals. deploy/edge/router.ts forwards only server paths. Keep local, static and direct accounts installs working.

## Phases

### Phase 1: Email an invite or reset while keeping a recovery link (MVP)
Scaffold: a7d8b8815a360d72064d18d9338ae21ddb60c667
Tag: hosted-publishing-phase-1

Demo: Create an invitation and a reset with a local mail sink. Open the mailed link and repeat with the sink unavailable.
Test cases: absent configuration preserves both existing responses. Reject missing host or sender, invalid port, partial credentials, malformed or multiple recipients and header injection. Assert both delivered URLs, recipients, deadlines and link type. A rejected delivery leaves a usable link, ends reset sessions and discloses no transport details. Unauthorized and invalid requests send nothing. Verify both dialog outcomes and unchanged copy without SMTP.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/mail.ts, apps/api/src/cli/mail.ts, apps/api/src/main.ts, apps/api/src/cli/args.ts, apps/api/src/accounts/deps.ts, apps/api/src/routes/admin.ts, apps/web/src/accounts/api.ts, apps/web/src/admin/CreateInviteDialog.tsx, apps/web/src/admin/MemberActionDialog.tsx, apps/web/src/admin/LinkDialog.tsx | accounts/links.ts, routes/admin.ts | apps/api/tests/routes/accounts/mail.test.ts | opus | merged | | Both types of link can be emailed and copied |

#### Lane a brief

- Goal: let an admin deliver one new invitation or password reset by email. This is a single capability implemented inline.
- Interface: smtpSettings(env) returns optional configuration. createLinkMailer(settings, logger) returns a link mailer. Its send method receives kind, address, URL and expiresAt. Delivery status is optional on the wire.
- Behavior: validate configuration before starting. Read the reset destination from the member. Report acceptance or delivery failure only after creating the link. Keep link-only installs unchanged.
- Entry points: parseLocalArgs, main, adminRoutes resetRoutes and inviteRoutes, createInvite and createReset in the accounts client and both link dialogs. Automatic request-access invites bypass these admin endpoints.
- Invalid inputs: missing pairs, address list, control characters, port outside 1 to 65535 or non-integer. Never interpret mail content as an attachment or fetch.
- Mutations: send reset to the actor, omit invite delivery, return sent on refusal, include delivery when disabled.
- Decisions already made: use server environment settings and authenticated TLS. Keep link copy and existing expiry, backoff and revocation.
- Out of scope: email sign-up, marketing mail, notifications and mail to demo requesters.
- Done when: bun test apps/api/tests/routes/accounts, the admin browser tests and bun run typecheck pass. Verify with a local SMTP listener.
- Review: lane, one-time account credentials cross an external boundary.

### Phase 2: Organization sign-in and buildable reader files
Scaffold: 2256c6cd9980f444eb35ff55e86d522124d67acc
Tag: hosted-publishing-phase-2

Depends on: phase 1
Demo: configure an issuer, enable it in Sign-in, sign in an existing member and refuse a stranger. Render a saved project with real bundled faces and inspect the numbered and stable pages.

Test cases: each lane below names its edge cases. The scaffold pins the public contracts. Additional integration cases live in the feature tests named in Owns. Follow .claude/rules/testing.md and docs/test-map.md including mutation checks, no regression files. The layouts are in plans/design/mocks/AccountPublishing.dc.html and PublishHosted.dc.html.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/oidc/, apps/api/src/pages/oidc.ts, apps/api/src/accounts/auth.ts, apps/api/src/accounts/guard.ts, apps/api/src/pages/index.ts, apps/api/src/pages/credentials.ts, apps/api/src/accounts/sessions.ts, apps/api/tests/pages/oidc-flow.test.ts, apps/api/tests/pages/oidc-provider.ts | apps/api/src/accounts/oidc/settings.ts, apps/api/tests/pages/fixtures.ts | apps/api/tests/pages/organization-sign-in.test.ts | opus | merged | t3/oidc-authentication-flows | Verified members can start and end a real session |
| b | M | apps/web/src/admin/SignInPage.tsx, apps/web/src/admin/AdminScreen.tsx, apps/web/src/accounts/api.ts, apps/web/src/app/routes.ts, apps/web/src/app/routes.test.ts | apps/web/src/admin/MembersPage.tsx, apps/api/src/routes/sign-in.ts | apps/web/src/admin/sign-in.browser.test.tsx | opus | merged | t3/implement-lane-2b | Admin can enable or disable sign-in |
| c | M | packages/core/src/published-folder.ts, packages/core/src/published-layout.ts, packages/core/src/published-page.ts, packages/core/src/published-fingerprint.ts, packages/core/src/embed-folder.ts, packages/core/src/published-pages.test.ts, packages/embed/src/runtime.ts, packages/embed/src/published-footer.browser.test.ts | packages/core/src/embed-document.ts, packages/core/src/shipped-data.ts | packages/core/src/published-folder.test.ts | opus | merged | t3/implement-lane-2c | Versioned and stable pages draw only reader data |
| d | M | packages/library/src/published-fonts.ts, packages/library/src/published-fonts.test.ts, apps/api/src/publish/render.ts, apps/api/src/publish/fallback.ts, apps/api/tests/accounts/publish-fallback.test.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/downloads.ts, apps/web/src/themes/theme-library.ts, apps/web/src/editor/commands/embed-width.browser.test.tsx | apps/api/src/mcp/render.ts, packages/core/src/published-folder.ts | apps/api/tests/accounts/publish-render.test.ts | opus | merged | t3/implement-lane-2d-rendering | Server and editor share the face and width rules |

#### Lane a brief

- Goal: secure organization sign-in alongside passwords. Use openid-client 6 and a private in-process Better Auth session creation endpoint. Never mount the auth handler. No signups, provider tokens or auto-linking.
- Interface: POST /sign-in/oidc with same-origin and shared form budget. GET /sign-in/oidc/callback public after setup. Discovery only on demand, with bounded timeout. Trusted deps.oidc and signInSettings(deps).enabled. Use table oidc_identity(issuer, subject, userId) with both uniqueness constraints and cascade in migration 5. Keep settings.ts contract. Existing org sign-in test is read-only.
- Behavior: verify signatures (enableNonRepudiationChecks), issuer, audience, PKCE, state, nonce and verified email. Bind first verified email to existing member only. Subsequent issuer and subject identify that member even after provider email change. Refuse any competing subject. Use a bounded expiring store for single-use state bound to a short lived HttpOnly SameSite=Lax cookie and Secure when HTTPS. Do not relax Strict session cookies. End with a 200 same-origin landing document then navigate to / with safe chart hash, preserving password form behavior. Do not reflect provider text or log secrets. HTTP issuer only for CLI-validated loopback, prevent other insecure outbound URLs.
- Entry points: guard publicPage, accountPages, signInPage, sessions and auth. Split provider, identity binding and browser state into files under accounts/oidc. Sign-in control says Sign in with your organization. Retain password fallback and page CSP. Check enabled again after async work.
- Invalid inputs and tests: add real local test OIDC server, signed token and code flow with real session resolution and sign-out. Test stranger, changed email, duplicate subject for same email, absent/false verification, tampered signature, replay, expired or missing state cookie, wrong nonce, disabled in flight, member removal, discovery failure. No mocks of our code.
- Mutations: skip state cookie binding, accept unverified email, directly redirect callback. Verify failures and restore.
- Done when: bun test apps/api/tests/pages apps/api/tests/accounts/mode plus bun run typecheck pass. Review: lane, session creation from third-party identity.

#### Lane b brief

- Goal: Admin Sign-in tab per the design board. Use existing server and admin patterns. Password sign-in is always available. Show callback and issuer and one immediate switch with labeled disabled state when unconfigured.
- Interface: GET and PUT /admin/sign-in on AccountsApi. Body { enabled: boolean }, result { enabled: boolean, issuer: string | null, callback: string }. No secrets. SignInPage receives api.
- Entry points: ADMIN_TABS and ADMIN_TAB_LABELS, route test table, AdminScreen, accounts API. Report reads and writes through adminFailure. Handle loading, busy, failed and retry states without stale updates.
- Invalid inputs: unavailable or malformed response never enables a switch. No configured issuer disables switching. Signed-out refusal keeps last known value.
- Mutations: omit the PUT and reverse the switch. Verify the real app tests fail and restore.
- Done when: bun run test -- apps/web/src/admin/sign-in.browser.test.tsx apps/web/src/app/routes.test.ts and bun run typecheck pass.

#### Lane c brief

- Goal: build reader files and fingerprints with the pure public contract in packages/core/src/published-folder.ts. Read plans/28-publishing-to-cloudflare.md lines 197–297 and plans/archive/13-publish-and-hosted-embeds.md Must have. No I/O. Preserve the defaults of the download, preview and existing snippets exactly.
- Interface: implement publishedVersion and publishedFingerprint as scaffolded. Add publishedLayout for the public keys. Shared runtime keys runtime/<hash>/<file> stripping any leading runtime/ in manifest paths. Shared bundled fonts fonts/<bundledHash>.woff2. Uploaded font files, fonts CSS, optional CSV and fallback under c/<publicId>/v/<n>/. Also copy fallback.png and embed.js under c/<publicId>/ so stable snippets never contain a version. Stable index.html and numbered page point at numbered assets and the pinned shared runtime. Return files including MIME types and cache class. Use the absolute base given to you. No nested page URL based on the chart title. Include a static unavailablePage(height) with the exact plan message and responsive height reporting, no untrusted executable content.
- Behavior and entry points: extend embedFolder, use embedDocument, shippedData().getTheData, injected CSV, spec.width or DEFAULT_EMBED_WIDTH. Include escaped title, description, social and noindex metadata, optional demo report link and branding in #openstudio-embed surviving runtime mount and height updates, image fallback with alt and accessible HTML fallback for tables. Avoid inline executable script on public pages. Ensure responsive loader works inside sandbox with opaque origin. Flag loader changes to integrator if needed. Keep publishedFingerprint synchronous and compact over saved reader inputs ignoring incidental metadata, runtime, bundled boundary attachment and preview dimensions. Exclude raw source, assistant and editor state.
- Invalid inputs and tests: reject unsafe keys, ensure escaping of titles, neutralize font CSS injection, keep CSV off when disabled, private columns and region keys absent, exercise table, map, runtime pinning and changed fingerprints through public functions. Add coverage in published-pages.test.ts. No change to existing tests.
- Mutations: use raw project rows or omit versioned assets. Confirm failures and restore.
- Done when: bun run test -- packages/core/src/published packages/core/src/embed-folder packages/embed/src and bun run typecheck pass. Report any boundary or build issues.

#### Lane d brief

- Goal: render every server publication from the saved project with its real fonts. See plans/28-publishing-to-cloudflare.md lines 212–235. Do not call publishedVersion yet. Your public contract is renderPublish in apps/api/src/publish/render.ts.
- Interface: resolve ServerGeography through attachedCopy. Return attached project, fonts with lowercase SHA256 bundledHash only on bundled faces, fallback with CSS dimensions and PNG bytes, and a CSV writer using OpenChart exportCSV. Share face resolution in packages/library with the browser. No Bun or node imports in publish. Apply imageSpec alongside embedDocument, OpenChart static renderer and theme dark setting, retain uploaded face precedence, omit unused faces, raster area limits, smaller scale when oversized (10 MB PNG cap), support tables incl excerpt and maps. No user data to logs.
- Entry points: browser makeEmbedFolder, downloads, themeAssets, server renderPublish. Use spec.width ?? DEFAULT_EMBED_WIDTH for both Download embed and publish. Leave ordinary image export, test locally and MCP behavior unchanged. Keep folder boundaries and test contracts. Tests in scaffold are read only.
- Invalid inputs and tests: add tests for chart, table, bundled map, missing asset, theme upload and font collision, width, geometry and size guard. Compare render output with browser download where possible. Refuse rather than silently changing a missing font.
- Mutations: strip uploaded face, force a fixed width. Check failures and restore.
- Done when: bun test apps/api/tests/accounts/publish and bun run test -- packages/library/src/published-fonts apps/web/src/editor/commands/embed plus bun run typecheck pass.

### Phase 3: Publish from the editor, review requests and support an optional bucket
Scaffold: 7f886f2693eb549cb890c02c6ec9788f6df98b93
Tag: hosted-publishing-phase-3

Depends on: phase 2
Demo: Publish and correct a chart from the editor. Inspect both versions, take the live chart down as an admin, request an invitation, compare the disk and object backends.

Test cases: exercise the real server and app. The following briefs supplement read-only cases. Follow DESIGN.md, plans/design/mocks/PublishHosted.dc.html, AccountPublishing.dc.html and the test rules. Add feature-named tests in owned folders. Build on 28's error and test tables and 13's Must have. The disk service and HTTP client are complete. The shared surfaces are AccountsApi.publishing, packages/library/src/publishing.ts, and Site.editorPath for the demo. The integrator owns server config, registration, migration 7, routing the server behind the Worker, admin tab registration, documentation and live storage verification.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/, apps/web/src/steps/publish/, apps/web/src/charts/chart-session.ts, apps/web/src/accounts/use-publication.ts | packages/library/src/http-publishing.ts, apps/web/src/editor/autosave.ts | apps/web/src/steps/publish/hosted.browser.test.tsx | opus | merged | t3/implement-lane-3a | Publish shows real links, states and failures |
| b | M | apps/web/src/library/, apps/web/src/admin/PublishedPage.tsx, apps/web/src/admin/published-actions.browser.test.tsx, apps/web/src/admin/system/, apps/web/src/charts/library-actions.ts | packages/library/src/http-publishing.ts, apps/web/src/admin/SignInPage.tsx | apps/web/src/admin/published.browser.test.tsx | opus | merged | t3/implement-lane-3b | Manage published charts and delete safely |
| c | M | apps/api/src/access-requests/, apps/api/src/pages/access.ts, apps/api/src/pages/index.ts, apps/api/src/routes/access-requests.ts, apps/api/tests/pages/request-decisions.test.ts, apps/api/tests/routes/accounts/request-admin.test.ts | apps/api/src/accounts/links.ts, apps/api/src/db/migrations.ts | apps/api/tests/pages/access-requests.test.ts | opus | merged | t3/implement-lane-3c | Approve, decline and redeem a private request |
| d | M | apps/api/src/publish/r2.ts, apps/api/src/publish/purge.ts, apps/api/tests/accounts/object-storage.test.ts, apps/api/tests/accounts/cache-purge.test.ts, deploy/publishing/ | apps/api/src/publish/storage.ts, apps/api/tests/accounts/publish-storage-contract.ts | apps/api/tests/accounts/r2.test.ts | opus | merged | t3/implement-lane-3d | S3 storage honors the contract and purge is bounded |

#### Lane a brief

- Goal: implement the accounts-mode Publish card and editor top bar state per plans 28 and 13. Use the real signed-in app with accountsServer and renderStudio. The server serves /embed/ from the Vite dev proxy in tests. If the test harness needs a change outside your files report it immediately. Do not change other lanes' files or the read-only scaffold.
- Interface: useAccountsApi()?.publishing.status(id), publish(id,revision,{expectedVersion,noindex}), unpublish(id,version). Use @openstudio/core/published-folder publishedFingerprint on the current saved-form project. API URLs and snippets are from the server. No changes to the saved project or ChartMeta. Reuse the existing checks, Get the data and dark mode options. Show what is shared and the hide-from-search option. Demo noindex forced by server. No browser-only account card in this phase.
- Behavior: accounts only, hidden when disabled, above Image and Embed. Use Publish then Republish, Unpublish with confirmation when permitted, first-publication visibility warning before the button (no second click), progress, busy, success, retryable failure, exact server refusal text when safe, version and view links, all three snippets with copy (responsive default), link, named time, fixed-height change notice where appropriate. No version restoration yet. Avoid duplicate publication and misleading success. Keep current state after failures and refresh on stale version. Do not allow disabled, viewer, stale or conflict actions.
- Entry points: PublishStep, editor provider or commands, TopBar, chart changes, undo, save, remote writes and chart switching. Flush autosave and obtain this tab's acknowledged revision, never fetch latest meta as a shortcut. A 412 must show the normal conflict notice. Avoid stale results across charts or async edits. All buttons including the separate top bar step must be accessible. Preserve the existing chart controls and library boundary.
- Invalid inputs and tests: test successful publish, republish and takedown, copy, toggles, changed state, a pending save, stale version and revision, a server failure with retry and disabled publishing through the real app. No mock of our modules.
- Mutations: skip flush, send wrong version, keep a stale badge. Verify failures and restore.
- Done when: bun run test -- apps/web/src/steps/publish/hosted apps/web/src/editor/commands/publish apps/web/src/editor/TopBar and bun run typecheck pass.

#### Lane b brief

- Goal: show published state in the library, keep live charts out of Trash, and give admins the Published tab plus a publishing on/off switch on System. See plans 28 and 13 and design mocks. The admin route and tab are registered. Do not edit the read-only scaffold tests.
- Interface: useAccountsApi()?.publishing.list() supplies summaries of live charts, list(true) for admins. status(id) includes changed computed on the server, plus canUnpublish. unpublish(id,version) and configure(enabled). Use the returned publisher, title, public link, date and version. Do not fetch full chart files for library badges. Compare a local body if already present, otherwise request a status only for visible published rows, refresh on revision changes. No schema changes.
- Behavior: Draft, Published and Unpublished changes in the accounts library. Avoid text or controls in browser and folder mode. Explain and require unpublish before deletion (single or bulk, including clear examples) with no accidental partial deletes. The publisher and admins may confirm unpublish, others get clear guidance, failures stay visible. Server rejects any attempt to delete a live chart. Admin can unpublish even a manually removed file. Accessible empty, busy, failure, retry and disabled states. The switch waits for server success. Keep takedown available when publishing is off.
- Entry points: ChartRow, ChartList or LibraryScreen, selection and chart item deletion, list changes and app refreshes, PublishedPage and SystemPage. No change to chart meta.
- Invalid inputs and tests: cover live and changed statuses, single and batch deletion, takedown by admin, switch persistence and failed request. Use real signed-in browser app, real chartFixture() bodies and server.request. Tests in owned files other than scaffold.
- Mutations: suppress list, omit confirmation, reverse toggle. Verify failures and restore.
- Done when: bun run test -- apps/web/src/admin/published apps/web/src/library/LibraryAccounts apps/web/src/library/publication apps/web/src/admin/system and bun run typecheck pass.

#### Lane c brief

- Goal: demo-only access requests, with approval by an authenticated administrator and a private requester status page. Plans/28-publishing-to-cloudflare.md lines 79-89 and 236-265. The scaffold mounts accessRoutes under adminRoutes only when deps.site.editorPath is /app/, opens the public page paths in the guard only then, and creates access_request. Use the existing form boundary on both POSTs. Leave ordinary installs unchanged.
- Interface: GET and POST /request-access, GET and POST /request/:token outside the guard after setup. Form fields name, email, organization, note and honeypot website. Redirect to /request/<random token> on success. Remember only the validated private path in localStorage key openstudio:access-request on the private page. GET /admin/access-requests returns {requests:[{id,name,email,organization,note,createdAt,status}]} pending only. POST /admin/access-requests/{id}/approve or /decline with no body returns {id,status} (approved or declined). Follow createRoute conventions, use requireAdmin already mounted. Authenticated writes require CSRF.
- Behavior: escape user data, validate lengths/email/name, 500 pending server cap, form budget, honeypot, no tokens in logs, no-referrer and no-store. Hash request token with sha256Hex. No mail at any stage. Show Pending, Declined or Approved and a Create your account action. Approve records the decision only. POST from a private approved page mints a single RFC 12 invite with role member via createInvite, redirects to /invite/:code. Keep only hashes. Reissue only after expiry, prevent duplicate or reused redemption including after revocation or consumption. Declined and expired requests and PII deleted after 30 days, periodic cleanup on access. Retain no permanent authorizing tokens. Preserve accessible page conventions.
- Entry points: pages/index.ts and access.ts, routes/access-requests.ts, separate domain storage module under access-requests. Test through the real accounts app and SQLite including an unauthorized admin action, unauthenticated pages, setup guard and rate limit. No changes to credentials or invite page needed.
- Invalid inputs and tests: bad token, empty/oversized fields, honeypot, disallowed origin, non-admin, duplicate action, expiry, cap, revocation and consumed link. No external requests.
- Mutations: ignore status or issue invite on approval, allow bad origin, bypass duplicate prevention. Verify failures and restore.
- Done when: bun test apps/api/tests/pages apps/api/tests/routes/accounts and bun run typecheck pass. Review: lane, granting an invite.

#### Lane d brief

- Goal: optional R2 adapter and purge for approved installations per plans/28-publishing-to-cloudflare.md lines 265-320. Use aws4fetch (already installed) with explicit S3 region, path style endpoint/bucket/key, no retries. No bucket listing. See scaffold types and read-only test. Integrator owns main and CLI and runs the external storage exercise separately. No real service activation, credentials, Docker or SSH.
- Interface: implement r2Publications(settings) returning PublishStorage. Use checkKey and publicationCache for every request. Send Content-Type and Cache-Control metadata per file (R2 supports cache-control). Test with a loopback local HTTP listener accepting S3 object requests and checking signed headers and bytes, run describePublishStorage against it. Use safe typed or generic errors without raw storage text, secrets or query strings. DELETE missing is success, GET missing null. Bound calls with AbortSignal.timeout and refuse redirects. Only HTTP loopback for tests. Keep endpoint/credentials server-only.
- Behavior: optional purge(keys) via separate purge module, zone-scoped Cloudflare API purge by URL batches with absolute URLs including chart directory URLs, respect response success and avoid dropping partial failures. Omit when not configured. Integrator handles journal and env. Under deploy/publishing/ add reproducible zone rule settings (not mutations of a live account) plus read-only verification command for stable and version rewrites, CSP, nosniff, CORP, font/module CORS, noindex, cache headers and 404. Mention any free-tier limitations. No zone-wide overwrites. No paid rules required.
- Entry points: object writes, reads, removal and optional purge. No Node or Bun global in src/publish. No new dependencies.
- Invalid inputs and tests: invalid key, refusal/timeout, redirect, purge refusal and split batches. Test against real loopback or network boundary only. Do not contact a remote bucket.
- Mutations: ignore failed response, drop cache header or omit purge batch. Verify failures and restore.
- Done when: bun test apps/api/tests/accounts/r2.test.ts apps/api/tests/accounts/object-storage.test.ts apps/api/tests/accounts/cache-purge.test.ts and bun run typecheck pass.

### Phase 4: Connect the static demo and transfer a browser chart
Scaffold: 0098b9c0fb453bbfe439b7890f31ae22996b24c2
Tag: hosted-publishing-phase-4

Depends on: phase 3
Demo: request access, approve, sign in, copy a browser chart with fonts, publish and sign out. Probe the isolated Docker service from prod-local.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/store/, apps/web/src/charts/, apps/web/src/themes/theme-events.ts, apps/web/src/app/, apps/web/src/editor/EditorNotice.tsx, apps/web/src/editor/autosave.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/src/test/chart-lock.ts | store/server-tag.ts | apps/web/src/store/demo.browser.test.tsx | opus | merged | t3/implement-lane-4a | Switch libraries without mixing them |
| b | M | apps/web/src/library/, apps/web/src/themes/transfer.ts | charts/library-actions.ts | apps/web/src/library/demo-transfer.browser.test.tsx | opus | merged | t3/implement-lane-4b | A member can copy a local chart with fonts |
| c | M | apps/web/src/admin/, apps/web/src/accounts/api.ts, apps/web/src/editor/TopBar.tsx, apps/web/src/editor/TopBar-demo.browser.test.tsx, apps/web/src/steps/publish/ | admin/MembersPage.tsx | apps/web/src/admin/requests.browser.test.tsx | opus | merged | t3/implement-lane-4c | Signed-out card and Requests work |
| d | M | deploy/edge/, wrangler.jsonc, apps/site/e2e/, apps/site/playwright.routes.config.ts | apps/api/src/guards.ts | deploy/edge/router.test.ts | opus | merged | t3/optional-cloudflare-routing | Only server routes reach the protected origin |

#### Lane a brief

- Goal: switch from browser-only to the demo server only after a confirmed sign-in. See plan 28 lines 339–356 and 380–398. Keep ordinary static, folder and direct accounts behavior intact. No change to lane b's openBrowserStore contract.
- Interface: store/demo-mode.ts demoEnabled(), memberHint(), forgetMember(), test/demo.ts demoMember() and renderStudio beforeMount. On a static page without openstudio-server but with the demo opt-in and a member hint only, GET /_studio/v1/me (same origin, no-store), require id, name, email, role, workspace, csrf and version matching APP_VERSION. Build the same accounts ServerTag as a direct install with the public host. A valid injected tag always wins. 401 clears the hint and opens the browser library. A failure, 429, malformed answer or version mismatch must stop, explain, offer Retry and Continue signed out (forget hint). Never silently save to a different library. Retry reads the server anew. No storage access needed on an ordinary install.
- Behavior: refresh the demo token by me, never by fetching ./, and refuse switching identities across a refresh. bootstrapLibrary uses the same discovery result for charts and themes. No automatic import of examples or local storage into a server. Isolate chart locks, flush channels, library and theme notifications by active location so two demo tabs cannot touch each other's data even if one signs out. Existing non-demo lock names and test helpers must keep working. Adjust location parameters in editor if needed. Sign out itself is already in AccountMenu.
- Entry points: openStore, server-tag, bootstrapLibrary, App, StoreProvider, session and signed-out notice, theme-events, library-events and chart locks. Use real app browser tests. For a stopped server seed beforeMount with demoMember(), then stop it or intercept me via MSW. Test no hint, signed-out, stopped, mismatched, retry, continue, token rotation on real save, distinct lock/channel scopes. Do not change the scaffold tests. Add other tests in owned paths.
- Invalid inputs: unusable storage, wrong or missing member fields, stale hint, stale credentials. Keep calls bounded and avoid storing a token outside memory.
- Mutations: bypass me, skip validation, refresh via ./ or collide a channel. Verify failures and restore.
- Done when: bun run test -- apps/web/src/store/demo apps/web/src/charts/bootstrap apps/web/src/charts/chart-lock apps/web/src/charts/library-events apps/web/src/themes/theme-events and bun run typecheck pass.

#### Lane b brief

- Goal: signed-in demo members can copy each local project into their account. The library top bar also needs a Sign in link to /sign-in for demo visitors only. See plan 28 lines 79–99, 351–356. Follow DESIGN.md. No server changes or automatic uploads.
- Interface: demoEnabled() in store/demo-mode.ts, useChartStore(), useAccount(), openBrowserStore() and openThemeStore() in store. demoMember(true) in test/demo.ts adds an established session tag with the static demo marker, independent of lane a. renderStudio beforeMount runs after seeding an isolated local chart library. Read-only test demo-transfer.browser.test.tsx.
- Behavior: an unobtrusive In this browser area on the signed-in demo library page shows each local non-trash chart and a Move to my account button. Explain the copy includes the theme and uploaded fonts and leaves the browser original in place. On success show Moved for the member and source revision, keep the browser original editable and deletable, show the new project in the shared library with a new id and announce it. Use the existing import path, newChartMeta or recordFor and announceChartWrite. No private assistant records, no changes to saved chart formats. Transfer themes and font bytes without clobbering server data. Check how import and theme conflict handling work. Don't mutate either chart outside the project's existing operations/import rules. An incompatible same-id theme can be refused with a clear useful reason if a safe copy is impossible. Wait for confirmed saves. A failed transfer leaves the source available and can be retried without duplicate projects.
- Entry points: LibraryScreen, browser chart store and theme store, copy action, library top bar, busy, empty and retry states. Test whole real app with an uploaded face and theme, missing font, failed copy, duplicate click and hidden outside demo. Feature-named tests in your owned folders. Respect library writes and import boundaries. If a helper is needed in charts/library-actions.ts report it to the integrator.
- Invalid inputs: malformed or no longer present chart, unavailable browser database, missing or conflicting theme. Never upload without an explicit press.
- Mutations: drop theme, drop asset, keep original id, mark moved before the write. Verify failures and restore.
- Done when: bun run test -- apps/web/src/library/demo apps/web/src/library/LibraryScreen apps/web/src/library/LibraryAccounts and bun run typecheck pass.

#### Lane c brief

- Goal: signed-out visitors can request access and demo admins can approve or decline requests. See plans/28-publishing-to-cloudflare.md lines 79–100, plans/design/mocks/AccountPublishing.dc.html and DESIGN.md. Ordinary installs stay unchanged.
- Interface: app/demo.ts exports demoEnabled for admin, store/demo-mode.ts exports rememberedRequest() for the card, tests use test/demo.ts demoPage() or demoMember(true) plus renderStudio. The account menu handles sign-out, lane b does library Sign in. Lane a handles discovery. Existing accounts server routes GET /admin/access-requests and POST /admin/access-requests/{id}/approve or /decline. See apps/api/src/routes/access-requests.ts. Add typed client methods with full validation and normal adminFailure propagation. Never show or log private request tokens to admins.
- Behavior: add a Requests tab within Members only on the demo, showing pending name/email/organization/note, approval or decline, no mail. Handle empty state "No pending requests.", loading, busy, stale decisions, retry on failure and invalid responses. Offer bulk decline with confirmation if practical. Keep existing member/invite views. Signed-out static demo only: editor top bar Sign in link with safe chart hash. Publish step card says "Publishing needs an account. Request access, or run OpenStudio yourself." with Request access /request-access and Run OpenStudio /docs/self-hosting/docker/. Show Check request using rememberedRequest when present. Never imply the browser library uploads automatically. On the signed-in demo make Hide from search engines always checked and disabled, because the server forces it. Keep ordinary installs' checkbox interactive.
- Entry points: MembersPage, accounts/api, editor/TopBar, steps/publish. Read-only tests requests.browser.test.tsx and request-access.browser.test.tsx. Add browser tests for approve, decline, signed out, failure and malformed responses, remembered path, safe sign-in link and direct install unchanged. Use real accounts server and MSW only at HTTP boundary if needed for seeding requests. No mocks of our modules.
- Invalid inputs: unsafe remembered links, wrong status or response shape and lost session during a decision.
- Mutations: reverse the decision, suppress one link, show private request controls on a direct install. Verify failures and restore.
- Done when: bun run test -- apps/web/src/admin/request apps/web/src/admin/member apps/web/src/steps/publish/request apps/web/src/steps/publish/hosted apps/web/src/editor/TopBar and bun run typecheck pass.

#### Lane d brief

- Goal: the demo stays free static assets except for the explicit server paths. Implement optional Worker forwarding in deploy/edge/router.ts and wrangler.jsonc following plan 28 lines 322–356. No deployment, no public DNS or API, no secrets, no paid dependencies. Never point tests at a live server. Read-only contract deploy/edge/router.test.ts. Integrator owns runbook and end-to-end exercise.
- Interface: RouterEnv as scaffolded, binding ASSETS, OPENSTUDIO_ORIGIN e.g. https://origin.steamfield.io and secret OPENSTUDIO_ORIGIN_SECRET. assets.run_worker_first for /_studio/*, /mcp, /setup, /sign-in, /sign-in/*, /sign-out, /_pages/*, /invite/*, /reset/*, /request-access, /request/* plus /p/* for optional disk setup. Ordinary static hits and 404s must still work, unconfigured server routes fail closed. No origin fallback to the live site. Forward exactly server paths only, avoid absolute or protocol-relative URL confusion and never reflect or log private paths/secrets.
- Behavior: refuse missing secrets with 503 no-store, refuse non-HTTPS origin except loopback dev. Replace X-OpenStudio-Origin and X-OpenStudio-Client-IP with the configured secret and CF-Connecting-IP, stripping untrusted forwarded values. Preserve path/query, method, Origin, session/CSRF, SSE streaming, CSP, multiple Set-Cookie and redirects without following them. A dropped origin yields 503 no-store. No caching of authenticated or capability-bearing responses.
- Entry points: router, deployment assets config and apps/site/playwright.routes.config.ts with new real wrangler dev tests in apps/site/e2e/routes.spec.ts. The routes suite already runs HTTPS against a local loopback port via chromium host resolver. Use a local ephemeral stub to check forwarding and redirect/hash handoff, body, spoof prevention, secrets, headers, SSE, dynamic routes and static bypass. Add extra tests in deploy/edge/ as needed. Do not change the root scripts or existing test assertions. No requests to any public account.
- Invalid inputs: unconfigured or malformed origin, spoofed headers, deceptive path, redirects, missing IP, upstream 429 and down server. Test actual worker routing. Never add an externally accessible debug route.
- Mutations: drop secret, forward a static path, follow an upstream redirect. Verify failures and restore.
- Done when: bun test deploy/edge && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts and bun run typecheck pass. Review: lane, routing credentials and forwarding to an authenticated server.

## Log

- 19 December. Both RFCs previously reviewed. Recheck the new sign-in and mail contracts during delivery. Baseline gate started on the archive worktree before code changes. Preserve OpenStudio’s project-specific tests and naming rules.
- Cloudflare Containers require Workers Paid. Use Docker on prod-local with loopback binding and isolated storage. No public changes or billable resources for verification.

- Plan review, 19 December. Accepted findings 1–5. Phase 2 uses openid-client and a private Better Auth session-creation endpoint available only in-process. Use a short-lived Lax state cookie, one-use state, a same-origin landing page before the first Strict navigation, a binding with unique (issuer, subject) and (issuer, member) and cascading member removal. The scaffold owns settings, migration and admin routes. Lane a requires auth review. Test changed email, competing identities, unverified email, replay, expiry, removal, disabled-in-flight, discovery failure and password fallback.
- Accepted findings 6–8. Validate SMTP in the CLI before migrations, dependencies in scaffold. Use a bounded transport, avoid retries and log only the operation and fixed failure category. On delivery failure preserve the link for manual use, including addresses unsuitable for SMTP. Verify bundles and compiled output.

- Lane 1 review. Added a real STARTTLS refusal and bad-recipient test, verified red and green. Reset success now names the address. The failure log allows only fixed reason codes. The result dialog retains the original link-only copy. Before submission the forms explain both possibilities because the server only reports delivery status after creating a link. The scaffold installed openid-client for the next phase.
- Verified successful and refused delivery with a local TLS relay. Verified a loopback-only accounts container on prod-local. The local gate hit the existing disk warning at 91% use. Run the distributed gate for clean disk-space conditions.

- Phase 1 integration. Fixed the two gate failures. Retained the expiry sentence in its own paragraph and included the SMTP parser in the configuration reference check. Addressed all four phase findings. Whole-app tests now create real reset and invite links, exercise an unreachable relay and add only the success field on the real HTTP response. Dropping the invitation delivery or naming the wrong reset recipient failed them. The route test catches unauthorized and missing reset targets, the process logger also redacts the relay password, and mailbox rules belong to accounts.

- The fix review confirmed all four SMTP corrections. Moved the two mail cases alongside member actions and checked the complete expiry text. Both failed when the sentence was suppressed. Independent pure page generation and fallback rendering now run alongside sign-in so the rendering spike informs the disk phase.



- Phase 2 integration. Start disk storage and HTTP publishing inline while the renderers are in progress, so phase 3 can use real publication routes. The folder lock and an in-process queue serialize writers. A durable undo journal protects stable objects. The service records the previous version before spending quota, swaps the stable index last and commits the new inventory with its cleanup list. The transport recognizes publish_off as a typed refusal and never retries it.
- Organization sign-in review. Added coverage for a disappearing member, session storage failure and a disable during discovery. Preserved a validated chart hash on refused sign-ins. The timeout is bounded by openid-client. A non-answering issuer needs an integration check. Trust the ID token for first verified email only. A known state is consumed even with the wrong cookie.
- Accepted the admin's server-confirmed toggle and retry on failed read. Added the malformed-response and expired-session cases. Reader pages use the stable canonical address, versioned social image, a sandbox and CORS on public resources. The unavailable panel loads its own pinned runtime. Shared fallback font resolution now lives in the library. Updated the download cases for 640 px by default and kept the oversized table large enough to exercise its 1x fallback.

- Desktop QA. The accounts container on prod-local saved two editions (0.36 and 0.26 seconds) under the same public address. Chromium rendered the corrected chart from an article on another origin. Its iframe resized to 540 × 567 with an opaque origin. All publication files were served without authentication.
- Phase 2 verification. Fixed the end-to-end PNG width, the reader CSS and the lists of checked reader calls and refusal types. The desktop disk warning and another job’s lock required rerunning the server tests on m1-mini and Vitest shard 2 locally. The embed build passed all five checks.
- Phase 3 folds in requests and optional bucket storage. Keep demo UI and router integration in phase 4. Plan 28 moves draft restoration to plan 15. Keep the version list here. User approval is still needed before merging to main or making public routing and billing changes.

- Phase 2 review. All three findings accepted. Journal rollback now protects only uncommitted writes. Failed retirement or cache purge stays pending and cannot refuse a committed version. Quota accounting lives separately. Unexpected renderer and storage failures log the request ID and safe category, and ordinary chart deletion keeps its store errors. Real HTTP tests exercise mid-upload changes, partial swaps, cleanup outages and the 20-edition limit.

- Recovery recheck. Startup must finish undo before listening. A failure here propagates. Post-commit cleanup warnings retain the error class. The startup interruption and warning tests failed before the correction.
- Bucket integration. The direct-object contract passed against a separate local S3-compatible server. check-lane flagged process.exit as a test suppression, so the verifier uses process.exitCode. Purge batches use 30 URLs, below the current Free limit of 100. Strip query strings in the transform phase. The adapter derives directory URLs from each index, so remove the invalid directory key from the service. The integrated takedown test failed with no URLs before this fix.

- Editor and library. Publish waits for the current tab’s save and compares the open project with the published fingerprint. Preserve the links and takedown when publishing is stopped. The library checks live rows by revision and rechecks before trashing any selection, examples or project. Added a viewer lock test and updated the System test to click the visible switch label. The account menu follows the full Admin tab list.
- Private requests. Keep revocation on removal of an approving administrator, consistent with all unused invitations from that administrator. Do not silently reissue a revoked invitation. Use neutral withdrawal text and let the visitor request again. Tighten the guarded invite update, explain undecided expiry and test the private page under rate limiting. Pending requests expire after 30 days. Decisions expire 30 days after the decision. Membership requires a separate private claim and no mail.

- The built-editor article test exposed a second asset root spelling on macOS. Resolve the embed root before the containment check, like the editor route. Chromium now checks two widths and the opaque origin. Relaxing the sandbox failed the origin assertion.
- Operator requirement, 20 December. Cloudflare is optional. Keep ordinary accounts installs on disk. Use S3-compatible endpoint, bucket, region and credentials for remote files with an R2 account shortcut. Separate cache invalidation from storage. The static demo router is not part of any ordinary installation.

- Verified disk and an independent S3-compatible server with no Cloudflare settings. After the editor stopped, the bucket served the page and assets. After restart, republishing kept the public address and takedown removed both numbered editions. Forcing a disk URL broke this check.

- Phase 3 review. Accepted both findings. A republish requires a fresh decision in the admin, library and editor. A peer takedown lets the library continue deletion. Require a configured origin secret for loopback peers too, since a local proxy relays external requests. Only health is exempt. All four new browser cases and the loopback test failed before these corrections.

- Review recheck. A peer may publish again between a 404 and the follow-up read. Display the live version returned by the fresh read. The real-server race test failed before the correction. The sign-in test with an unresponsive issuer also failed without the timeout and passed with the five-second limit, including the retry after discovery recovers.

- Demo integration. Account discovery uses the session hint and confirms the member and version before selecting storage. Shared library channel names include the demo host. Explicit transfer copies a chart and its available theme to a new ID, refuses missing fonts and reports a missing theme. Moved status follows source revision. Requests live alongside People, and Decline all stops at the first refusal.
- Direct CLI backups must still work when the proxy requires a secret. The private server-issued bearer authenticates just POST /_studio/v1/backups. No other request or incorrect key passes without the proxy secret except health. The real CLI test failed without this correction.

- The Worker only forwards allowlisted paths. The router review found no blockers. Added a safe log of the failure class, split the forwarding suite and included all deployment TypeScript in lint and typecheck. The local forwarding check failed when the log was absent.

- Final accounts review. Check both complete mail messages and a second administrator's approval, invitation and withdrawal. Share the origin and backup credential checks and document the OIDC settings. The TLS sink also checked the actual messages.
- Final publishing review. Exercise the version byte limit for a chart and a map, daily quota, missing index during takedown, pending purge after configuration removal and disk reads during a swap. Keep prior disk bytes visible until commit. Check revision and publishing availability after immutable uploads and before switching stable objects. A save after that point counts as the next correction. Extract the inventory and setting writes.
- Final demo review. A signed-out editor link now opens the account library after sign-in. This supersedes the chart hash in the brief because the browser chart belongs to a different store. Keep the transfer destination through retries while the list is open and check the stored body after a lost reply. Close temporary stores when leaving or retrying the list. Report how many declines succeeded before an interruption.
- Rejected the claim that a failed change check displays only Published. PublicationStatus already adds “changes not checked”. A new browser test failed when the suffix was removed.
- Final reader review. Verify forced dark PNG output and footer position during playback. Report unknown font families by name. Share the saved width rule across server, reader and download. Strengthen the invalid ID test and HTTP request and response checks. The new assertions caught the corresponding mutations.

- Fix review confirmed the reviewed changes and found two more issues. A damaged upload no longer blocks publication if a later theme or a bundled font supplies the family. The fallback test failed before this correction. Removed the test-only edition size option. Real saved chart and map fixtures now expand past 50 MB in the reader. Both HTTP tests failed when the limit was doubled.
- Private deployment exercise. A browser with no session made no profile requests. A second session approved the visitor, who claimed an invitation, copied a browser chart, published, signed out and reopened the original. Sign in from that chart opened the member library. The separate self-hosted Docker trial covered a correction, a cross-origin embed, a takedown and a restore from a live backup.

- The distributed gate passed all ten tasks, including both Vitest halves, server, editor, site and router. All 15 Docker cases, 31 release cases and five embed build checks passed. MCP matched the existing baseline. The final private restore checked seven charts and every byte of 58 published files.
- The concurrent Linux run exposed a race in the revision test. The empty library and New chart both offer the same sample. Clicking through the actual links and waiting for the Steps navigation proves the screen changed before returning. Ignoring the revision broke the updated assertion. The transfer suite and the Linux rerun passed without any timeout changes.

- Linux verification. The concurrent six-shard run failed under load. Twelve affected files passed separately at the original 512 MiB Node heap setting (107 tests). Shard 4 hit its Node heap ceiling and passed all 2,133 tests with a temporary 768 MiB ceiling. The shard 1 rerun passed 160 files before competing with another project's Playwright run. The remaining four files passed in a local Linux container using development React. All cases passed across runs. The concurrent invocation remains red.
- The direct SSH rerun bypassed runner scheduling. Use the lock-aware retry in docs/testing.md. The shared account crossed its 14 GiB reclaim threshold without hitting its 16 GiB hard limit. No host limits changed. The private application container used about 158 MiB at idle.

- On the private prod-local service, signed in, published a fresh sample, republished it with noindex and checked the reader. Fixed a clipped code selector and verified all three formats in image `0f435efe`. After takedown the stable page showed the unavailable notice and both editions returned 404. A fresh restore verified eight charts and all 60 stored publication files.

## Follow-ups

- Profile the high-water mark of the Linux test workers and check for shared Vite cache collisions before tuning concurrent runs.
- Before inviting public traffic, choose a hostname and storage budget, then verify the live proxy, cache, purge and usage. The private trial used Docker over SSH, a local Worker and an independent S3 test server. Do the five-person publishing exercise in plan 28.
- Draft restoration belongs to plan 15. Keep oEmbed, SVG links and publishing through the automation API for later work.
