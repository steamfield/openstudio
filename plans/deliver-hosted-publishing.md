# Plan: Accounts and hosted publishing

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-19. Timebox: none. Landing branch: deliver/hosted-publishing.
Base: 718436aa649dc0a6a7e9692a93d6aa75103ae660
Gate: `bun run gate`. Filtered tests: `bun test apps/api/tests/<path>` and `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr for remote verification.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Finish [12](technical/12-self-hosted-server.md#phases) and deliver [13](13-publish-and-hosted-embeds.md) through [28](28-publishing-to-cloudflare.md). Preserve the requirements, tests and error table in 28. All setup is opt-in outside accounts mode. The first installation uses an isolated loopback Docker service on prod-local with disk storage. No change to production DNS, public routing, paid infrastructure or external email during tests.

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

- Goal: build reader files and fingerprints with the pure public contract in packages/core/src/published-folder.ts. Read plans/28-publishing-to-cloudflare.md lines 197–297 and plans/13-publish-and-hosted-embeds.md Must have. No I/O. Preserve the defaults of the download, preview and existing snippets exactly.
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

### Phase 3: Store published versions safely on disk

Depends on: phase 2
Demo: compare a chart, table and bundled map with a downloaded embed and inspect reader data and fallback images.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| c | M | apps/api/src/publish/disk.ts, apps/api/src/publish/records.ts | db/sqlite.ts | apps/api/tests/accounts/publish-storage.test.ts | opus | pending | | Quotas and safe file storage survive restart |

### Phase 4: Publish and correct on disk

Depends on: phase 3
Demo: Publish from the editor, republish to the same URL, unpublish from admin and restore. Check after restart.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/publish/service.ts, apps/api/src/routes/publish.ts, apps/api/src/publish/serve.ts | app.ts | apps/api/tests/accounts/publish.test.ts | opus | pending | | Conditional version and file writes recover after failure |
| b | M | apps/web/src/editor/commands/publish.ts, apps/web/src/steps/publish/HostedPublish.tsx | PublishStep.tsx | apps/web/src/steps/publish/hosted.browser.test.tsx | opus | pending | | Editor shows status, snippets and recoverable failures |
| c | M | apps/web/src/admin/PublishedPage.tsx, apps/web/src/library/ | AdminScreen.tsx | apps/web/src/admin/published.browser.test.tsx | opus | pending | | Badges, takedown and controls work |

### Phase 5: Serve published files from optional R2 storage

Depends on: phase 4
Demo: exercise the S3 adapter against a local compatible service, including purge and cost limits with the origin stopped.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/publish/r2.ts, apps/api/src/publish/purge.ts, deploy/publishing/ | publish/service.ts | apps/api/tests/accounts/r2.test.ts | opus | pending | | R2 is opt-in, bounded and documented |

### Phase 6: Approve requests and connect the demo

Depends on: phase 5
Demo: request access, approve, sign in, copy a browser chart with fonts, publish and sign out. Probe the isolated Docker service from prod-local.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/access-requests/, apps/api/src/routes/access-requests.ts, apps/web/src/admin/Requests.tsx | pages/link-pages.ts | apps/api/tests/pages/access-requests.test.ts | opus | pending | | Requests become one-time invites |
| b | M | apps/web/src/store/, apps/web/src/charts/, apps/web/src/themes/theme-events.ts | store/server-tag.ts | apps/web/src/store/demo.browser.test.tsx | opus | pending | | Switching libraries preserves both copies and isolates events |
| c | M | deploy/edge/, wrangler.jsonc, apps/api/src/guards.ts, apps/api/src/token-limit.ts | accounts/guard.ts | apps/site/e2e/ | opus | pending | | Only server routes reach the protected origin |

## Log

- 19 December. Both RFCs previously reviewed. Recheck the new sign-in and mail contracts during delivery. Baseline gate started on the archive worktree before code changes. Preserve OpenStudio’s project-specific tests and naming rules.
- Cloudflare Containers require Workers Paid. Use Docker on prod-local with loopback binding and isolated storage. No public changes or billable resources for verification.

- Plan review, 19 December. Accepted findings 1–5. Phase 2 uses openid-client and a private Better Auth session-creation endpoint available only in-process. Use a short-lived Lax state cookie, one-use state, a same-origin landing page before the first Strict navigation, a binding with unique (issuer, subject) and (issuer, member) and cascading member removal. The scaffold owns settings, migration and admin routes. Lane a requires auth review. Test changed email, competing identities, unverified email, replay, expiry, removal, disabled-in-flight, discovery failure and password fallback.
- Accepted findings 6–8. Validate SMTP in the CLI before migrations, dependencies in scaffold. Use a bounded transport, avoid retries and log only the operation and fixed failure category. On delivery failure preserve the link for manual use, including addresses unsuitable for SMTP. Verify bundles and compiled output.

- Lane 1 review. Added a real STARTTLS refusal and bad-recipient test, verified red and green. Reset success now names the address. The failure log allows only fixed reason codes. The result dialog retains the original link-only copy. Before submission the forms explain both possibilities because the server only reports delivery status after creating a link. The scaffold installed openid-client for the next phase.
- Verified successful and refused delivery with a local TLS relay. Verified a loopback-only accounts container on prod-local. The local gate hit the existing disk warning at 91% use. Run the distributed gate for clean disk-space conditions.

- Phase 1 integration. Fixed the two gate failures. Retained the expiry sentence in its own paragraph and included the SMTP parser in the configuration reference check. Addressed all four phase findings. Whole-app tests now create real reset and invite links, exercise an unreachable relay and add only the success field on the real HTTP response. Dropping the invitation delivery or naming the wrong reset recipient failed them. The route test catches unauthorized and missing reset targets, the process logger also redacts the relay password, and mailbox rules belong to accounts.

- The fix review confirmed all four SMTP corrections. Moved the two mail cases alongside member actions and checked the complete expiry text. Both failed when the sentence was suppressed. Independent pure page generation and fallback rendering now run alongside sign-in so the rendering spike informs the disk phase.

## Follow-ups

- Phase 2 integration. Start disk storage and HTTP publishing inline while the renderers are in progress, so phase 3 can use real publication routes. The folder lock and an in-process queue serialize writers. A durable undo journal protects stable objects. The service records the previous version before spending quota, swaps the stable index last and commits the new inventory with its cleanup list. The transport recognizes publish_off as a typed refusal and never retries it.
- Organization sign-in review. Added coverage for a disappearing member, session storage failure and a disable during discovery. Preserved a validated chart hash on refused sign-ins. The timeout is bounded by openid-client. A non-answering issuer needs an integration check. Trust the ID token for first verified email only. A known state is consumed even with the wrong cookie.
- Accepted the admin's server-confirmed toggle and retry on failed read. Added the malformed-response and expired-session cases. Reader pages use the stable canonical address, versioned social image, a sandbox and CORS on public resources. The unavailable panel loads its own pinned runtime. Shared fallback font resolution now lives in the library. Updated the download cases for 640 px by default and kept the oversized table large enough to exercise its 1x fallback.
