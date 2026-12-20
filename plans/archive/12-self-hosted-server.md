# 12. Self-hosted server

> **Status:** Complete on the hosted publishing branch, 20 December 2026. [Accounts and backups](deliver-self-hosted.md) covered phases 1–5. [Organization sign-in and email](../deliver-hosted-publishing.md) complete phase 6.
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 03 (store interface), 20 (shared project package). Blocks 13, 14, 15, 16, 22, and RFC 19's server mode (organization keys and the model allowlist).
> **Size:** L (cut down from XL: one shared library, no offline sync)
> **Technical RFC:** [Self-hosted server](technical/12-self-hosted-server.md#phases)
> **Design boards:** The original five boards were approved 8 December. The Sign-in admin page belongs to phase 6.

## TL;DR

Add a server so an organization can run OpenStudio for its whole team with one command: `docker compose up`. One container, one data folder, sign-in, and charts that are stored centrally instead of in each person's browser. The browser-only mode keeps working for the public demo and for people who want no backend.

## Problem

### Who

The person who sets it up: a newsroom developer, an IT generalist at an NGO, or a technically comfortable editor. They have 30 minutes and a VM or a spare machine. They are not a Kubernetes operator.

And the authors who then use it, who should never know or care where it runs.

### What

"Self-hostable" today means "you can serve the static files yourself." Each author's charts live in their own browser, nobody can see a colleague's work, nothing has a public URL, and a cleared browser cache deletes everything. An organization cannot adopt that as its chart tool.

### Evidence

- No backend exists. `docs/authoring.md`: "The demo has no accounts, cloud persistence, collaborative editing, hosted share links, publish/revoke service or embed service."
- Storage is browser-only (`src/drafts.ts`), with the loss risks described in RFC 03.
- Datawrapper's editor cannot be self-hosted on any plan. Its "self-hosting" is Enterprise-only and covers only where the published files are stored.
- The closest open-source precedent, NZZ's Q, was archived in March 2026. RAWGraphs is browser-only with no hosting or teams. There is no maintained open-source tool in this position.
- A Hacker News thread on Datawrapper pricing and reviews on OMR cite the lack of on-premise hosting below Enterprise as a reason to look elsewhere (research pass, 2026-11-27).

Why organizations want this, in their words from that research: data that cannot go to a third-party SaaS, embeds that must not depend on a vendor staying in business or keeping its prices, and no per-seat cost.

### Why now

Phase 1 makes the editor worth using. Publishing with hosted URLs, live data, teams and the API all need somewhere to run. This RFC is the foundation for all four and should contain as little as possible beyond that.

## Solution

### Jobs to be done

When my organization decides to run its own chart tool, I want it running in half an hour and to stay running without attention, so I am not the person who gets paged about charts.

- **Functional:** Install, configure sign-in, back up, upgrade.
- **Emotional:** This will not become my second job.

For authors: when I sign in from any computer, I want my charts there.

### Core experience

Installation is a `docker-compose.yml` of about ten lines and one command. The container serves the editor, the API and published charts. Data lives in one mounted folder: a database file and a directory of files. Backing up is one command, `openstudio backup`, which writes a consistent snapshot of that folder while the server keeps running.

On first visit the server shows a setup page: create the first admin account, name the workspace, and optionally configure single sign-on. After that the admin sees the same library as in RFC 03, now with the strip reading "Stored on studio.example.org", and an Admin area with four pages: Members (invite by link, remove), Sign-in (password, OpenID Connect), Assistant (below), and System (version, storage used, backup instructions, a health indicator).

The Assistant page is how an organization gives every member the AI assistant (RFC 19) without anyone handling a key. The admin adds one or more provider credentials (OpenRouter, OpenAI, Anthropic, or an OpenAI-compatible base URL, such as a model server inside the organization's network), picks an allowlist of models from those providers, chooses a default model, and sets the AI policy: assistant off or on, whether members may also use their own browser-held key, and whether sample rows may be sent. Members then open the assistant and it works: the editor sends model requests to the server, which refuses any model not on the allowlist, adds the organization's key and forwards the request, and the key never reaches a browser. Keys are encrypted at rest under a secret from the environment, shown afterwards only as provider and last four characters, and replaced rather than read back. The System page shows assistant usage per member as token counts, kept on the instance and sent nowhere.

Authors get a sign-in page, then the library. Everything in Phase 1 works identically. Charts created in the browser-only version can be imported with "Import project files", singly or as the backup zip from RFC 03.

Because the library is shared, two people can open the same chart. The server never lets one silently overwrite the other: every save names the version it started from, and a save against an outdated version is refused with "Dana changed this chart 2 minutes ago" and the choice to reload or save a copy. Live data (RFC 14), locking (RFC 15) and the API (RFC 16) all build on this one rule.

Upgrading is pulling a new image and restarting. The server migrates its database on start and refuses to start, with a clear message, if the data folder is from a newer version.

#### Entry point

For the installer, the entry point is the documentation page that holds the compose file. For authors it is the instance's URL, which shows a sign-in page, or an invite link from a colleague.

#### Happy path

1. A developer copies the compose file from the docs, sets a public URL and a secret, and runs `docker compose up -d`.
2. They open the URL, create the admin account and name the workspace "Herald Graphics".
3. They copy an invite link into the team chat.
4. A reporter opens the link, sets a password and lands in an empty library with a "New chart" button.
5. A week later the developer adds the backup command to a nightly job.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Data folder is not writable | The container exits with one line naming the path and the fix | Fix permissions |
| Public URL misconfigured (links and embeds point to the wrong host) | The System page shows the configured URL beside the URL the browser is using, with a warning if they differ | Correct the setting |
| Disk nearly full | A banner for admins at 90%; saves fail with a clear message at 100% and nothing is corrupted | Free space |
| Sign-in provider misconfigured | Password sign-in for admins always remains available | Fix the provider settings |
| Author loses connection while editing | "Not saved: reconnecting." Edits stay in the browser and save when the connection returns; if the chart changed on the server meanwhile, the author's version is kept as a copy | None needed |
| A member forgets their password and email is not configured | "Ask an admin for a reset link" on the sign-in page | An admin issues a link from Members |

### What this is not

- Not a hosted service run by the project. No signup page, no billing, no multi-tenant isolation.
- Not high availability. One container, one node. An organization that needs more can put Postgres and object storage behind it later.
- Not real-time co-editing (see RFC 15).
- Not a requirement. The static, browser-only build remains a supported way to run OpenStudio.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | SaaS only; Enterprise can push published files to its own S3, GCS or SFTP | Nothing to run | The editor and your drafts stay on Datawrapper's servers |
| Plausible, Umami | One compose file, one database, env-var configuration | The standard for "self-hosted in an afternoon" | Plausible needs two databases, which users complain about |
| Gitea, Miniflux, PocketBase | A single binary or container with an embedded database and a first-run setup page | Lowest possible operating burden | Scaling up is a later migration |
| Outline, Mattermost | Compose with Postgres, Redis and object storage | Scales | Three services to run and back up before the first user signs in |

### User expectations

Self-hosters expect one compose file, configuration by environment variables, a first-run setup page, a documented backup, and upgrades by image tag. The products people praise for self-hosting start with an embedded database. Follow that pattern.

## Scope

### Must have (v1)

- [x] One published container image and a documented compose file
- [x] Embedded database and a single data folder; a backup command that is safe while the server runs, and a documented restore
- [x] Password reset by an admin-issued link, so nothing depends on email
- [x] An optional compose profile with a reverse proxy that obtains TLS certificates automatically
- [x] First-run setup page
- [x] Accounts with password sign-in; invite links; admin and member roles
- [x] One shared library that every member sees, showing each chart's author and last editor. Private space, folders and roles arrive with RFC 15
- [x] One rule for every writer: a save carries the version it started from, and a stale save is refused, never merged
- [x] Server implementation of the chart and theme store from RFCs 03 and 10
- [x] Import of project files and backup zips from the browser-only version
- [x] Automatic database migration on start; version guard
- [x] Health endpoint; System page
- [x] A save that fails keeps the author's work in the browser and retries, and the editor says so
- [x] The static browser-only build still produced and deployed to Pages
- [x] Organization AI keys (decision 2026-11-30): provider credentials stored on the server and encrypted at rest, an admin allowlist of models and a default, a proxy endpoint that checks the allowlist and adds the key, and the AI policy from RFC 19. Members get the assistant with no setup and never hold a key

### Should have

- [x] OpenID Connect sign-in
- [ ] Postgres as an alternative database; S3-compatible object storage for files
- [x] Email for invites and password reset when SMTP is configured
- [x] Rate limiting on sign-in
- [ ] Full offline editing with a sync queue

### Won't have (this version)

- [ ] SAML. OIDC covers most identity providers.
- [ ] Helm chart, clustering, zero-downtime upgrades. One container on one node is the supported shape.
- [ ] Usage analytics of any kind sent anywhere. A self-hoster must be able to trust that the instance is silent.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Time to running | From a clean VM with Docker to a signed-in admin over HTTPS in under 15 minutes, following only the docs | Timed by someone who has not seen the project |
| Backup and restore | Run the backup command while the server is taking writes, restore on a new machine, all charts and accounts present | Scripted test in CI |
| Upgrade | Every release upgrades from the previous one with no manual steps | CI job that starts the prior image, seeds data, then starts the new image |
| Footprint | Idle memory under 150 MB; image under 200 MB | Measured in CI |
| Parity | The full Phase 1 e2e suite passes against the server build | CI |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| An embedded database is enough for a team of up to a few hundred | High | Chart saves are small and infrequent; load test with 100 simulated authors |
| Self-hosters accept password sign-in for v1 if OIDC follows | Medium | Ask the first five organizations |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Authentication is written by hand and has a vulnerability | Medium | High | Use a maintained auth library and the runtime's built-in password hashing; get a security review before the first release |
| Running a server becomes the project's main support burden | High | Medium | Keep the surface tiny: one container, one folder, a handful of env vars, a System page that diagnoses the common mistakes |
| Two code paths (browser-only and server) drift | Medium | High | One store interface, and the same e2e suite run against both in CI |
| Published charts served from the same origin as the editor expose sessions to author-supplied content | Medium | High | With one hostname, published pages are served sandboxed so they cannot use the editor's session. A second hostname for published charts is the documented hardening. See RFC 13 |

## Open questions

- [ ] Server framework. The repo is TypeScript on Bun, so a Bun server keeps one language and can share the project logic. Choose between a small router (Hono) and Effect's HTTP API, based on what the rest of the OpenData stack uses. Local mode (RFC 16) is the first server code, so its RFC makes this choice and this RFC adds accounts to that server.
- [x] Repo layout. Decided 2026-11-30 in the local-mode RFC (`technical/16-local-mode.md`, phase 0): `apps/web` (the editor) and `apps/api` (the server), `packages/core`, `packages/library` and `packages/embed` (RFC 11), a root with no product code. This RFC adds accounts to `apps/api`.
- [ ] Local mode, a no-accounts server bound to one machine, is specified in RFC 16 for agent use. Should it also be the recommended way for one person to run OpenStudio with files on disk?

## Handoff

### For technical planning

**Problem:** no shared, durable home for charts; nothing an organization can adopt.
**Goal:** a one-container deployment with accounts and central storage that runs the Phase 1 editor unchanged.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** time to running, backup and restore, upgrade, footprint, parity (targets in the table above).

Where to start:

1. Restructure the repo into workspaces. Move `src/project.ts`, `src/document.ts` and `src/composition.ts` into a shared package. `project.ts` imports `isSupported` from `src/Preview.tsx`, a React file; move that function first (RFC 05 already calls for it).
2. Implement the `ChartStore` interface from RFC 03 over HTTP on the client and over SQLite on the server. Validate every saved project on the server with the same `parseProject`.
3. Add accounts, sessions and invites using an auth library. Add the setup page.
4. Write the Dockerfile and compose file, and a CI job that builds the image, runs the e2e suite against it and runs the backup and upgrade tests. The existing workflow is `.github/workflows/ci.yml`.
5. Keep the Pages deploy building the static app with the local store.

6. Add the assistant proxy: the provider adapters from RFC 19 run server-side behind one endpoint that streams the provider's response back, checks the model against the allowlist and the caller's session, and never returns the key. The browser's assistant loop is unchanged apart from its adapter pointing at this endpoint.

Technical constraints: a single process; all state under one directory; configuration by environment variables with safe defaults; no outbound network calls unless a feature the admin enabled needs them (the assistant proxy calls only the providers the admin configured); the key-encryption secret comes from the environment, never from the data folder.

Dependencies: the store interface from RFC 03, a maintained auth library, and Docker for packaging.

### For design (ce:design)

Experience qualities: obvious, safe.
Reference products: Gitea and PocketBase for first-run setup, Plausible for docs.
Key interactions: the setup page, the invite link, the System page, the Assistant page (provider keys, model allowlist, AI policy).
