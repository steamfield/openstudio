# 28. Publishing to Cloudflare, and the public demo on a self-hosted server

> **Status:** READY FOR EXECUTION PLANNING (2026-12-11). Rewritten after the user's decisions (below) and reviewed twice by `ce:devils-advocate`, with both reviews folded in. Before interface lanes start it still needs the three design boards listed below. The first draft designed an anonymous publish Worker for the browser-only demo; `ce:devils-advocate` reviewed it against the code the same day, and the findings that still apply are folded in here (see Review notes). The anonymous design is kept, condensed, under "Deferred: anonymous publishing".
> **Author:** Riley Hilliard
> **Date:** 2026-12-11
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 11 (done: `embedDocument`, `embedFolder`, the embed runtime), 12 (done: accounts mode, invites, the admin area, SQLite), 21 (done: browser-free PNG). This is the technical design for RFC 13's server publishing, plus Cloudflare R2 storage and the demo deployment.
> **Size:** L
> **Design boards:** `PublishHosted` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) (local mirror `plans/design/mocks/PublishHosted.dc.html`) covers Publish on a server. New boards are needed before the interface lanes: `RequestAccess` (the form and the request page), `AdminRequests` (the admin's list), and a `Publish` variant for the browser-only editor that says publishing needs an account.
> **Written against:** main at `7bc1cb96`, OpenChart 9.16.1. Cloudflare limits checked on 2026-12-11.

## TL;DR

A signed-in member of a self-hosted OpenStudio presses Publish and gets a stable public link and an embed code, the way Datawrapper's Publish & Embed step works. Republishing corrects every page that embeds the chart.

The server builds the published files itself and writes them through a storage adapter. The adapter is either the server's own disk (the default for any Docker install) or Cloudflare R2. With R2, published charts are served from Cloudflare's edge for free and stay up when the server is down.

The public demo becomes one of these installs. It runs on the `prod-local` box behind a Cloudflare Tunnel, in accounts mode, and stays at studio.steamfield.io: the editor's files remain free static assets, and a small Worker sends only the server's paths to the box. Signed out, the editor is today's browser-only editor. Signed in, it uses the demo server's library. Publishing needs an account, which visitors get through a request-access flow that you approve.

## Decisions taken (2026-12-11, by the user)

| Decision | Decided |
| --- | --- |
| A hosted service run by the project | Yes, in a narrow form: the demo server and its published charts. `plans/README.md` amended in both places that ruled it out |
| Order | Self-hosted publishing first. Anonymous publishing from the browser-only editor is deferred |
| Who publishes on the demo | Invited accounts only, through RFC 12's accounts mode. Visitors ask to be onboarded through a request-access flow |
| Demo host | The `prod-local` box (Ubuntu 26.04, 18 cores, 30 GB RAM, Docker and `cloudflared` installed) |
| Demo hostname | studio.steamfield.io, one origin for visitors and members. The editor's files stay static; a Worker with `run_worker_first` routes only server paths to the box (option 2 of three, chosen 2026-12-11) |
| Publish domain | `cdn.steamfield.io`, the distribution host. Published charts live under `c/`, runtimes under `runtime/` and bundled fonts under `fonts/`, so other static files can share the host later without colliding. Anything else served there shares its reputation and its zone rules (`noindex`, the embed CSP) |
| Cloudflare plan | Workers Free |
| Takedown owner | Riley Hilliard |
| DMCA agent | Not registered for now. Register one (US Copyright Office, $6) on the first copyright notice |

## Problem

### Who

The author from RFC 13: a reporter or producer who needs a chart in an article within the hour and has a CMS field that takes an embed code. Here that author is either a member of a desk's own OpenStudio install, or someone who tried the public demo and wants to publish from it.

### What

After RFC 11 an author can download an embed folder, but someone still has to host it. Most authors can't, so the chart goes out as a static PNG and loses its interactivity, and every correction means re-uploading the image into each article. RFC 12 gave desks a server, but that server can't publish yet. The public demo has no server at all, so anyone evaluating OpenStudio never sees the publish-and-correct loop, which is the reason newsrooms use Datawrapper.

### Evidence

- Datawrapper's core loop is Publish, copy the embed code, paste, and republish to correct. Its files are static and versioned, on a separate CDN domain (`datawrapper.dwcdn.net/<id>/<version>/`). RFC 13 decided to copy that model exactly.
- RFC 13's success criteria include "Published charts load while the application container is stopped, when files are on object storage or behind a cache". R2 behind Cloudflare's cache meets that at no cost.
- Datawrapper requires an account to publish, even on its free plan. A request-access gate on the demo matches what evaluators expect.
- The embed folder already supports shared hosting. `embedFolder` takes a `runtimeBase` and an `assetURL` hook (`packages/core/src/embed-folder.ts:53-55`), so every chart can point at one copy of the 1.2 MB runtime (about 350 KB gzipped).

### Why now

RFC 12 is done: the server has accounts, invites, SQLite and an admin area. RFC 21 is done: the server can render PNGs without a browser (`apps/api/src/mcp/render.ts` already does it for MCP). Plan 26 is done: the image runs anywhere Docker does. Publishing is the next thing the server is for (RFC 13, "Why now").

## Solution

### Jobs to be done

For authors, the same job as RFC 13: when my chart is ready, I want to press Publish and paste a code into my article, so readers see a live chart and I can fix it later without touching the article.

For demo visitors: when I like what I made in the demo, I want to ask for publishing access without a sales call, so I can try the real loop on a real page.

### Core experience

This is RFC 13's experience; the differences are stated here.

#### Members publishing (any accounts-mode install, the demo included)

The Publish step's aside gains a primary Publish button above Image and Embed. Pressing it shows progress for a second or two, then the card changes to "Published · version 1" with:

- The public link: a standalone page with the chart, its title and description in the metadata, and the fallback image as the social card.
- Embed code from `embedSnippets` with the published address: responsive (the default), iframe, and an image link.
- The per-chart options that already exist as project settings: Get the data, and dark mode.

After publishing, any edit shows "Unpublished changes" in the top bar and on the library card. Republish keeps the link and embed code and bumps the version number in the card. Unpublish replaces the chart wherever it is embedded with a "This chart is no longer available" panel at the chart's last height. An unpublished chart can be published again under the same link.

Admins see every published chart and can unpublish any of them. That is the takedown path; no separate script is needed.

#### Demo visitors (signed out at studio.steamfield.io/app/)

Signed out, the editor at `/app/` is today's browser-only editor, with charts in the browser's storage, plus a Sign in entry in the top bar. The Publish button is shown. Pressing it opens a card: "Publishing needs an account. Request access, or run OpenStudio yourself." It links to Request access and to the Run OpenStudio docs.

Request access opens a page at `/request-access`, served by the demo server, with a short form: name, email, organization, and what they want to publish. Submitting it shows a request page at a private link, which the browser remembers. The page says "Pending" until an admin decides.

The admin sees requests in a Requests tab on the Members page and approves or declines each one. Approving records the decision. The requester's page then shows "Approved: create your account". Pressing it creates the RFC 12 invite there and then (a POST authenticated by the request token) and opens the invite page. Invite codes are stored only as hashes and expire after 7 days (`accounts/links.ts:30,95-96`), so the invite can't be created at approval time and shown later. Pressing again after the invite expires issues a new one.

No email is sent at any point. The request link carries the result, so the demo needs no mail setup. A requester who closes the tab gets back to the request page through the editor's card, which reads the remembered link.

Signing in switches the same page to the server's library. The charts the visitor made signed out stay in the browser's storage, on the same origin, and are not pushed to the server (RFC 12's rule). The library offers "Move to my account" on each of them, which reads the project from the browser's storage and imports it into the server's library in one step, with no download. Signing out switches back to the browser's charts.

#### Entry point

The Publish button. Signed in on a server with publishing on, it publishes. Signed out on the demo, it opens the account card. In a browser-only build with no server behind it, it is not shown. A server with publishing off does not show it.

#### Happy path (demo)

1. A visitor makes a chart in the browser-only demo and presses Publish. The card offers Request access.
2. They fill in the form and see "Pending".
3. The admin approves the request on the Members page. The visitor's page shows "Approved", and they create their account.
4. They press "Move to my account" on the chart, open it, and press Publish. Within five seconds they have the embed code.
5. They paste it into their CMS. A label is wrong, so they fix it and press Republish. The article shows the correction within 60 seconds.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Publishing failed (render or storage) | "Not published. The previous version is still live." with the reason | Retry; the live version is untouched |
| Someone republished first (another member or tab) | "Republished elsewhere as version 4. Republish again to replace it." | Republish |
| The member's publish quota is used up | "You've reached today's publishing limit on this server." | Wait, or an admin raises it |
| The server's storage cap is reached | "Publishing is full on this server. Ask an admin." | An admin prunes or raises it |
| Chart too large to publish | The cap and what is over it, with a map-specific sentence when boundaries are the cause | Filter rows, drop Get the data columns, or simplify boundaries |
| R2 unreachable | "Not published: the storage service didn't answer." | Retry |
| Too many access requests from one address | "Too many requests from your network. Try again tomorrow." | Wait |
| The request was declined | The request page says so; no reason is required | None |
| Chart deleted while published | Deleting asks to unpublish first. If the chart's file is deleted outside the editor, the chart stays live and an admin unpublishes it from the list | Confirm, or an admin unpublishes |
| The CMS strips script tags | As in RFC 13: the iframe alternative | Use the iframe code |

### What this is not

- Not anonymous publishing. Only signed-in members publish (see "Deferred: anonymous publishing").
- Not a hosted editor for everyone. Demo members are people you approved; the browser-only demo stays the open one.
- Not email. Requests and invites work through links.
- Not search-indexed on the demo. The publish host sends `noindex`; a self-hosted desk can turn that off.
- Not reader analytics, scheduled publishing or private links (RFC 13's Won't list).
- Not paid infrastructure. The box is already running, and R2, the Tunnel and the cache are free at this size. Every metered limit is guarded by the server and fails closed.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Free account required. Publish writes static files to a separate CDN domain, and the embed code stays the same across versions | Charts stay up when the app is down, and abuse stays off the app's domain | Files live on Datawrapper's CDN unless you pay for Enterprise |
| Datawrapper Enterprise | Publish to your own S3, GCS or SFTP | Data stays with the organization | Enterprise-only |
| Flourish | Account required. Free projects are public and duplicable | Simple | Data exposure |
| Waitlisted betas (early Linear, many AI tools) | Request access, then an invite | Controls growth and abuse | A wait before first real use |

### User expectations

Authors expect Datawrapper's loop. Desks expect to choose where published files live, which Datawrapper charges Enterprise prices for; here a storage adapter makes it a setting. Evaluators expect a free tool's demo to let them try things without signing up, which the browser-only demo keeps. They also accept an account step before publishing, because Datawrapper and Flourish both ask for one.

## Scope

### Must have (v1)

- [ ] Publish, Republish and Unpublish for members of an accounts-mode server
- [ ] One server build path: the server builds every published version from the stored project, with `embedDocument`, `shippedData`, `imageSpec`, OpenChart's static PNG renderer and the theme store's fonts
- [ ] A stable public URL per chart, with numbered versions behind it; embed codes never contain a version
- [ ] A standalone page with title, description and social image, and embed codes for responsive, iframe and image link
- [ ] Each version pins its runtime hash, and runtimes are never deleted
- [ ] A `PublishStorage` adapter with two implementations: the server's disk (default) and S3-compatible storage (R2)
- [ ] Publish records in SQLite, never in the project file or `ChartMeta`. Republish is conditional on the expected version
- [ ] "Unpublished changes", plus Published and Draft badges
- [ ] An admin list of published charts with Unpublish, which purges the cache when R2 and a purge token are configured
- [ ] A per-member daily publish quota, a server storage cap, and a publishing on/off setting
- [ ] Request access: the form, the request page, the admin's Requests tab, approve-to-invite, and the signed-out account card
- [ ] Signed-in or signed-out at runtime: the editor asks the server who it is instead of reading a tag in the page, so one static editor build serves both
- [ ] "Move to my account" for charts made signed out, in one step on the same origin
- [ ] The routing Worker for studio.steamfield.io, and the demo deployed on `prod-local` behind a Cloudflare Tunnel, publishing to R2 at `cdn.steamfield.io`, with a runbook

### Should have

- [ ] A version list with view links (RFC 13); restoring a version as the working draft follows in RFC 15's history
- [ ] An oEmbed endpoint
- [ ] Publishing from the MCP server and the API, through the same build path
- [ ] An SVG image link

### Won't have (this version)

- [ ] Anonymous publishing from the browser-only editor. Deferred, with its design kept below.
- [ ] Email for requests, invites or notifications.
- [ ] Open sign-up on the demo. Every account is approved.
- [ ] A separate registrable domain for published charts. The subdomain is enough while every publisher is approved.

## Architecture

### Shape

```
visitors and members ──► studio.steamfield.io
                              │  site, docs, editor files: static assets (free, no Worker)
                              │  /_studio/*, /mcp, /sign-in, /setup, /invite/*, /reset/*,
                              │  /request-access, /request/*: Worker (run_worker_first)
                              ▼
                      Worker ──► origin hostname ──Cloudflare Tunnel──► prod-local: Docker,
                                                                         accounts mode
                                                                         │ builds published files
                                                                         │ S3 API (R2 keys)
                                                                         ▼
readers ──► cdn.steamfield.io ── Cloudflare cache ── R2 bucket (custom domain)
```

Readers never reach the box. Published charts are static files in R2 behind Cloudflare's cache, so they load when the box is down, rebooting, or busy with rr runs. Visitors using the editor signed out never reach it either: the editor's files are static, and a signed-out editor makes one `me` request and then works from the browser's own storage. Only members and requesters reach the box, through the Worker and the Tunnel, which needs no open ports. If the box is down, the site, the docs and the signed-out editor keep working.

A desk running the Docker image gets the same publishing. Its files go either on its own disk, served at `/p/` on the same hostname (RFC 13's sandbox decision), or in its own R2 or S3 bucket.

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `packages/core/src/published-folder.ts` (new) | `publishedVersion(project, deps)`, the pure part of a publish: every file of a version and the stable page, built with `embedDocument`, `shippedData` and `embedFolder`. Also `publishedLayout(id, n, runtime)`: every key and its cache class | `core` |
| `packages/core/src/embed-folder.ts` | Gains two options whose defaults keep Download embed's output unchanged. `runtime` by reference passes paths to the stylesheet and loader instead of their bytes; today it throws without the stylesheet (`:97-98`) and inlines the loader (`:130`). `page` carries the description, social image URL, robots and footer. One page builder serves both | `core` |
| `apps/api/src/publish/` (new) | The routes, the build that adds the rendered PNG and fonts to `publishedVersion`, the quotas, the SQLite records, the `PublishStorage` interface with its filesystem and S3 implementations, and cache purge | `core`, `db`, `accounts`, the renderer `mcp/render.ts` uses |
| `apps/api/src/access-requests/` (new) | The request form and page (server-rendered, like `pages/`), the admin routes, approve-to-invite | `db`, `accounts` |
| `apps/web/src/editor/commands/publish.ts` | Calls the routes and shows the result; builds nothing itself | `library`, `shared` |
| `apps/web/src/steps/publish/` | The Publish card, the version line, and the signed-out account card | as today |
| `apps/web/src/store/open-store.ts` | Gains a runtime check: when the build is configured with a server path (the demo build), it asks `GET /_studio/v1/me` before choosing a store. A member gets the server location, signed out gets the browser location. Pages the server itself serves keep the `openstudio-server` tag, so Docker installs don't change | as today |
| `deploy/edge/router.ts` (new), the root `wrangler.jsonc` | The routing Worker: `assets.run_worker_first` lists the server paths, and the Worker forwards those requests to the origin hostname with a shared secret header. Everything else stays a static asset | nothing from the workspace |

The S3 client comes from the runtime: Bun's built-in S3 client works with R2's endpoint. `apps/api` allows `bun` imports only in `main.ts` and `server.ts` (`biome-plugins/boundaries.grit`), so the client is created in `main.ts` and injected as the S3 `PublishStorage`.

### The build

The server builds each published version from the stored project. A publish from the editor, the API, MCP or RFC 14's live-data refresh therefore all take the same path (RFC 13, Must have).

The pure part, `publishedVersion`, uses:

- `embedDocument` for the chart document.
- `shippedData(project).getTheData` for `data.csv`, never the document's rows. A symbol map's `spec.data` is empty, and a keyed map's rows carry `Region id`, which must never reach a CSV (`embed-document.ts:119-125,149`).
- `imageSpec` for the fallback.
- `embedFolder` for the pages, with the runtime by reference at `runtime/<hash>/` and bundled fonts by content hash at `fonts/<sha256>.woff2`.

The server part renders the fallback PNG with OpenChart's static PNG renderer (`apps/api/src/mcp/render.ts`). It attaches maps first with `attachedCopy` (`apps/api/src/geography.ts`), using the one `ServerGeography` instance the app creates, which MCP and publishing are both handed (today it is created inline for MCP, `app.ts:308`). The page records the PNG's CSS size and its scale.

Four differences from today's code have to be closed for the server's output to match the editor's Download embed:

- Width. Download embed draws at the session's preview width (`editor/commands/downloads.ts:125-132`, from `state.width`), which the stored project doesn't have. A published chart is drawn at `spec.width ?? DEFAULT_EMBED_WIDTH` (`embed-folder.ts:18`), and Download embed changes to the same rule, so the two match. The responsive embed redraws at the reader's width anyway; this width only sizes the fallback and the iframe snippet.
- Fonts. MCP's render deps are built once at start from the bundled faces only (`apps/api/src/main.ts:620-635`), and the code that picks a chart's uploaded and bundled faces lives in `apps/web` (`themeAssets`, `theme-library.ts:396`; the bundled selection, `embed-download.ts:69-85`). Face resolution moves into `packages/library`, which both the editor and the server call with bytes injected. The server builds render deps per publish from the bundled faces plus the theme store's.
- CSV. The editor writes the CSV with OpenChart's `exportCSV` (`embed-download.ts:2,126`), which core may not import (`core-boundary.test.ts:13-14,37`). `publishedVersion` takes the CSV writer in its `deps`.
- Errors. `embedDocument` throws `EmbedRefusedError`, or a `ProjectFormatError` for an unattached map (`embed-document.ts:174-175`). Both, and `GeographyLoadError` from loading boundaries, now reach an HTTP route, so they get wire mappings (see Invariants).

Because the server builds from its own stored project, there are no uploaded documents, images or fonts to validate. The trust boundary is the session, the same as for saving a chart.

The runtime comes from the server's own build (`apps/web/dist/embed/files.json` in the image). On the first publish after an upgrade, the S3 adapter puts any runtime and bundled-font files the bucket doesn't have yet, each with its `Content-Type`. Old runtimes stay, so old versions keep drawing as they did.

### Routes and records

These go under `/_studio/v1`, each one a `createRoute` following `apps/api`'s server-route conventions:

| Route | Who | Does |
| --- | --- | --- |
| `POST /charts/{id}/publish` | a member who can edit the chart | Publishes version 1, or republishes with `expectedVersion`; a stale version gets `StaleVersionError` naming the current one. The request also carries `If-Match: "<revision>"` for the chart. The editor flushes autosave first, and a mismatch (a colleague's save this tab hasn't seen) gets `StaleWriteError`, which shows the existing conflict notice, so a publish never ships something the author hasn't seen |
| `DELETE /charts/{id}/publish` | a member who can edit it, or an admin | Unpublishes: writes the unavailable panel, deletes the version files, purges |
| `GET /charts/{id}/publish` | member | Status, versions, snippets, and whether the stored project differs from the published one |
| `GET /admin/published` | admin | Every published chart, with who published it and when |
| `GET/POST /admin/access-requests`, `POST .../{id}/approve`, `.../decline` | admin | The Requests tab |

The request form and request page are server-rendered pages outside the session guard. They share the sign-in pages' per-address budget (RFC 12, "Limits"), and add a cap of 500 pending requests and a hidden honeypot field.

SQLite tables, added to RFC 12's migration list:

- `chart_publish(chart_id, public_id, status, current_version, published_fingerprint, last_height, published_by, published_at)`
- `chart_publish_version(chart_id, n, runtime, bytes, keys, created_at)`
- `publish_usage(member_id, day, publishes)`
- `access_request(id, token_hash, name, email, organization, note, status, invite_id, created_at, decided_at)`

`public_id` is 10 characters of base-58, generated with a uniqueness check, so the public URL doesn't reveal the chart's library id.

"Unpublished changes" compares fingerprints. `publishedFingerprint(project)` is a pure core function over the saved-form inputs that shape the output: the spec, the published settings and the theme reference. It leaves out the runtime hash and the width, so a server upgrade doesn't mark every chart changed, and it needs no boundary set, so a library badge never loads one. The server stores the fingerprint at publish, and the editor computes it locally after each save. Revisions are not compared, because metadata writes, deletes and restores move them without changing what readers see.

The record is server data, beside `chart_author` and `chart_assistant`. It is never in the project file or in `ChartMeta`, where autosave's `recordFor` rebuilds meta and would wipe it (`chart-session.ts:302-305`). The backup already copies `server.db`, so it covers these tables. Declined and expired requests, with their email addresses, are deleted after 30 days.

A republish writes the new version's files under a fresh prefix, then commits with `UPDATE chart_publish SET current_version = n + 1 WHERE chart_id = ? AND current_version = n`, then overwrites the stable page. If two republishes race, the loser deletes its own files. A sweep removes any prefix with no row.

### Storage layout

The keys are the same on disk and in R2:

| Key | Cache-Control |
| --- | --- |
| `runtime/<hash>/...` | `public, max-age=31536000, immutable` |
| `fonts/<sha256>.woff2` | immutable |
| `c/<public_id>/v/<n>/index.html`, `fallback.png`, `data.csv`, `fonts.css`, uploaded theme fonts | `public, max-age=86400`. Written once but not `immutable`, so an unpublish clears browser caches within a day |
| `c/<public_id>/index.html` (stable page), `embed.js` | `public, max-age=60` |

A publish writes six objects, plus one for `data.csv` and one per uploaded theme face. Nothing lists the bucket: each version row records its keys, and deletes come from that list. The newest 20 versions per chart are kept, and older ones are deleted on republish. Nothing links to a version.

### Serving on Cloudflare (the demo, or any desk using R2)

The bucket is attached to `cdn.steamfield.io` as an R2 custom domain. The zone needs three kinds of rule:

- A Cache Rule makes the hostname cacheable (Cloudflare doesn't cache HTML by default) and drops the query string from the cache key. RFC 11's URL parameters are read in the browser, so the cache never needs them.
- A URL Rewrite Rule maps `/c/<id>/` to `index.html`, because R2 has no index document.
- Response Header Transform Rules add the content security policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and, on the demo, `X-Robots-Tag: noindex`.

The policy starts from Test locally's (`apps/web/src/editor/commands/test-embed.ts:49`). It allows `style-src 'unsafe-inline'`, because the page has an inline `<style>` and OpenChart sets styles. It adds `frame-ancestors *`, `base-uri 'none'`, `object-src 'none'` and `img-src 'self' data: https:`. The rules are kept in the repo (Terraform or `wrangler`), and a script checks them against the live hostname after each change.

On a self-hosted disk, the server sets the same headers itself when it serves `/p/`. On one hostname that includes the sandbox, with `allow-scripts` and without `allow-same-origin`. The page's origin is then opaque, so the runtime's module scripts are fetched with `Origin: null`, and `/p/runtime/` has to answer with `Access-Control-Allow-Origin: *`.

Today's middleware would block all of this, so phase 1 changes it. `securityHeaders` sets `frame-ancestors 'none'` and `Cross-Origin-Resource-Policy: same-origin` on every response and deletes every `access-control-*` header (`apps/api/src/guards.ts:156-166`). That would stop a CMS iframe, a cross-origin `embed.js` and the fallback image. The accounts guard would also redirect `/p/*` to sign-in (`accounts/guard.ts:65-67`), and the assets catch-all would answer an unknown `/p/` path with the editor. `/p/` is mounted ahead of the assets routes, outside the session guard, with its own header middleware in place of `securityHeaders`, and it answers a missing file with a 404.

`embedSnippets` builds its URL from the title slug (`embed-folder.ts:152-164`); it takes the published address instead. The iframe snippet's height is fixed when it is copied (`:163`), so after a republish that changes the chart's height the iframe code has to be pasted again; the Publish card says so when the height changed. The responsive code follows the height on its own.

The page footer and the unavailable panel sit inside `#openstudio-embed`, because the runtime reports that element's height (`packages/embed/src/runtime.ts:22`). The iframe snippet's height includes the footer. The panel reports `last_height`, so a responsive embed keeps its size after an unpublish.

When a zone token is configured, Unpublish purges every key of the chart through Cloudflare's purge-by-URL API. Without one, unpublished files leave the edge within a day.

### Cost guards

Cloudflare has no spending cap for R2. Budget alerts only notify, and spending limits cover only Workers and Durable Objects. So the server enforces the limits itself and refuses before anything could bill. Only approved members can write, which removes the scripted-flood case the anonymous design had to defend against.

| Guard | Default | Protects |
| --- | --- | --- |
| Per-member daily publish quota (`publish_usage`) | 50 | One account using up the month |
| Storage cap (all version bytes plus runtimes) | 8 GB | R2's free 10 GB |
| Monthly R2 write budget (counted puts) | 800,000 | R2's free 1 M Class A operations |
| Size caps | Set by measuring the demo kit and the largest bundled map. The PNG is capped by area at `MAX_CANVAS_AREA` and drops to 1x when it goes over the byte cap | Storage per publish |
| Publishing switch (the admin System page) | on | Anything unexpected |
| Budget alert (Billing, Billable Usage) | $1 | An early warning |

The read path has one exposure the server can't cap. Every cache miss on the custom domain is an R2 Class B read, and requests for distinct nonexistent paths always miss. The first 10 M a month are free; after that they cost $0.36 per million.

Mitigations, all on the free plan:

- Cloudflare's DDoS protection.
- The free plan's one WAF rate-limiting rule, on the hostname.
- Cached 404s, if the free plan allows a TTL by status code.
- A runbook step that detaches the custom domain.

The only Worker is the router on studio.steamfield.io, which handles members' and requesters' requests (see "The demo deployment"). Readers of published charts never invoke it. The Tunnel, the cache and the custom domain are free.

### The demo deployment

The demo runs on `prod-local` from `deploy/compose.yaml`, in accounts mode:

- Published files go through the S3 adapter, with R2 keys scoped to one bucket.
- The Cloudflare purge token is scoped to the zone.
- `cloudflared` runs a named Tunnel from the box to the demo server's hostname, so the box opens no inbound port and Cloudflare terminates TLS.
- RFC 12's backup command runs nightly to a second disk or bucket.

The box also runs rr test loads, at a load average of around 10 on 18 cores. The server itself is light, and readers of published charts never touch the box, so the load only affects members while they edit. If it does become a problem, the compose file gets CPU limits on the rr side.

studio.steamfield.io stays one Workers deploy and gains a script. The root `wrangler.jsonc` gets a `main` (`deploy/edge/router.ts`) and an `assets.run_worker_first` list of the server's paths: `/_studio/*`, `/mcp`, `/setup`, `/sign-in`, `/invite/*`, `/reset/*`, `/request-access` and `/request/*`. Requests on those paths run the Worker. Everything else (the site, the docs and the editor's files) is still served as static assets, which are free and uncounted. Three options were weighed on 2026-12-11. A separate hostname for the server would have meant two origins and a download-and-import to move charts. Moving the whole site to the box would have taken the site down with the box. This one keeps one origin and keeps the site independent of the box.

The Worker forwards each request to the Tunnel's origin hostname, and the setup has five parts:

- A secret header. The Worker adds it, and `apps/api` checks it first, so the origin hostname refuses requests that didn't come through the Worker. Loopback requests and `/_studio/v1/health` are exempt, so Docker's health check (`Dockerfile:22-23`) still works.
- The Host header. The server's Host check compares the raw `Host` header and ignores forwarded headers (`guards.ts:41-55`), and a Worker `fetch` to the origin sends the origin's name. The cloudflared ingress therefore sets `originRequest.httpHostHeader: studio.steamfield.io`, so the server sees its public host. The public URL is `https://studio.steamfield.io`, and the `__Host-` cookie with `SameSite=Strict` and the Origin check on writes apply as on a direct install.
- The visitor's address. With `trustProxy`, the server takes the last `X-Forwarded-For` entry (`token-limit.ts:46-55`), which behind the Worker and the Tunnel is a proxy, so every visitor would share one sign-in and request budget. The Worker copies `CF-Connecting-IP` into its own header, and the server reads that header only after the secret checks out.
- The full path list. Besides the routes above: `POST /sign-out`, which the account menu calls (`library/account-menu/AccountMenu.tsx:29`), and `/_pages/*`, where the server's pages load their fonts (`pages/styles.ts:6-18`).
- Redirects. Sign-in and invite completion redirect to `/` or `/${next}` (`pages/credentials.ts:100`, `pages/link-pages.ts:191`), which on studio.steamfield.io is the landing page. A new setting, `OPENSTUDIO_EDITOR_PATH=/app/`, is used by every redirect back to the editor, so a chart link survives sign-in. `/request-access` and `/request/*` join the guard's public pages (`accounts/guard.ts:100-107`), so they aren't sent to sign-in.

On the Workers Free plan these Worker requests count toward 100,000 a day. Only members and requesters make them. Signing in sets a non-HttpOnly hint (a `localStorage` flag), and an editor load without the hint skips `me` altogether, so visitors never reach the Worker or the box. If the count were ever passed, server paths would get 429s until midnight UTC. Members would see the existing stopped-server state, and visitors and the site wouldn't notice. The Worker does little CPU work (it forwards bytes), so the 10 ms CPU limit isn't a concern. The events stream is a long-lived response the Worker passes through, which the spike confirms works on Free.

When the box is down, or the Worker returns a 429 past the daily limit, a member's `me` request fails. Because the hint is set, the editor shows RFC 12's stopped-server state with "Continue signed out" rather than switching libraries silently.

The runtime switch needs the server to hand the editor what the injected tag carries today. In accounts mode every non-GET `/_studio` request needs the session's CSRF value in `X-OpenStudio-Token` (`accounts/guard.ts:77-83`). Today that value reaches the editor only through the tag (`app.ts:351-362`), and the store refreshes it by re-reading the tag from `./` (`store/server-tag.ts:18-25`), which on the demo is the static `/app/index.html`. So `GET /me` returns `{ member, workspace, csrf, version }`. `openStore` builds the store token from it, `refreshToken` calls `me` instead of `./`, and `bootstrapLibrary` builds the HTTP theme store from it (today it needs `opened.token`, `bootstrap.ts:111-120`).

The editor at `/app/` deploys on every push to main, while the box's image is updated by hand, so the two can be different versions. `me` returns the server's version, and the editor hides server features (and says so) when they don't match. The runbook updates the image as part of the deploy.

Both libraries live on one origin, so they must not talk over each other:

- The library and theme BroadcastChannels are global (`charts/library-events.ts:9,27-45`, `themes/theme-events.ts:20`), and chart locks are named by chart id alone (`charts/chart-lock-state.ts:92`). The signed-out notice opens sign-in in a new tab (`editor/EditorNotice.tsx:231`), so a browser-library tab and a server-library tab will exist side by side. Channel and lock names are namespaced by location kind.
- "Move to my account" goes through the existing import path, with a new id from `newChartMeta`, and is announced with `announceChartWrite`. A new id keeps the old tab's lock from making the server copy a viewer, and keeps two members' copies of the shared sample (`revenue-sample`, `bootstrap.ts:23,62`) from colliding. A signed-in tab opens the browser store separately to read the chart; `bootstrapLibrary` opens only one store (`bootstrap.ts:105-121`).
- The move copies the chart's theme and uploaded fonts into the server's theme store, and says so, so a moved chart doesn't publish without its fonts.
- The browser copy stays where it is, marked "Moved", and can be deleted from the browser's library as usual.

The editor's content security policy is a meta tag in its build (`apps/web/vite.config.ts:34`) with no `connect-src`, so same-origin requests to the server paths are allowed. The changes to `wrangler.jsonc` and the router are deploy changes, so they come with tests in the same commit: the routes Playwright suite under `wrangler dev` (`apps/site/playwright.routes.config.ts`) gains cases for a server path reaching a stub origin with the secret header, a static path not invoking the Worker, and a missing secret refused at the origin.

### Testing

Following `.claude/rules/testing.md`.

`bun test` in `apps/api`:

- A `describePublishStorage` contract suite runs against the filesystem adapter, and against the S3 adapter on a local S3-compatible server (MinIO, in the style of the release and Docker suites, outside the default gate).
- The route tests run over `createApp` in accounts mode. They cover:
  - publish
  - republish, and the stale refusal when two start from the same version
  - unpublish, then republish to the same `public_id`
  - the stable page moving while the old version's files stay
  - each quota at its limit and one over
  - a CSV that never carries `Region id`, and a symbol map's CSV with its rows
  - an admin unpublishing another member's chart, and a member refused
  - `/p/` answering a cross-origin embed with its own headers, and a 404 for an unknown path
  - two addresses behind the secret header getting separate budgets
  - an uploaded theme face drawn in the PNG and listed in `fonts.css`
  - the request form's budget and honeypot
  - approval producing a working invite, decline, and the 30-day deletion

A pure `core` test covers `publishedVersion`'s files for a chart, a table and a map. It also checks that `embedFolder`'s new options leave Download embed's output byte-identical.

Browser tests in `apps/web`, on the spawned-server harness, cover:

- the Publish card's whole result
- "Unpublished changes" appearing after an edit to a published chart that had none
- Republish clearing it
- the signed-out account card
- the editor choosing the server's library after `me` answers with a member and the browser's library when it answers signed out, starting from a page that showed the other
- "Move to my account" moving a chart made signed out into the server's library, whole, under a new id, with its theme
- a save after the CSRF value rotates still landing, starting from the static page
- Publish pressed during the autosave delay (`holdAutosave()`) shipping the edit, and a colleague's unseen save refused with the conflict notice
- a chart link surviving sign-in on the demo layout (Playwright, under `wrangler dev`)

One Playwright case embeds the published responsive code in a page on another origin and checks that the chart draws and resizes. Its boundary is a real cross-origin load.

A runbook check stops the demo container and loads a published chart from `cdn.steamfield.io`.

### Invariants this touches

- One mount path: published pages draw through the embed runtime, so `mountVisualization` changes reach them at the next republish, and pinned runtimes keep old versions drawing as they were.
- Published output derives from `imageSpec` and `shippedData`. The server build calls them, and nothing else builds published data. `Region id` never reaches a CSV.
- A bundled map's boundaries are attached before drawing: the build goes through `attachedCopy`, the path the MCP picture uses.
- Library writes: publishing writes none; publish records live in server tables. "Move to my account" is a library write and goes through the import path (`newChartMeta`, `announceChartWrite`), which `AGENTS.md`'s list of writers names.
- Expected refusals are typed. `PublishRefusedError` (with reason codes for quota, storage, size and off), `StaleVersionError`, `EmbedRefusedError` and the unattached-map `ProjectFormatError` join `wire.ts` (`statusFor`, `errorFor`), the editor's refusal lists and `thrownFailure`. The publish route loads boundaries, so `GeographyLoadError` now reaches an HTTP route: `wire.ts` maps it, and `AGENTS.md`'s sentence that no HTTP route loads boundaries changes.
- Per-chart editor state: the publish card's state is reset in `chartOpened` and `imported`.
- Saved projects: no format change.

## Phases

Each phase is usable on its own.

1. Publish on a self-hosted server.
   - Contents: `publishedVersion` and the two `embedFolder` options; face resolution moved into `packages/library`, per-publish render deps and the shared geography instance; the width rule shared with Download embed; `publishedFingerprint`; the server build, routes (with the chart revision) and tables; the filesystem adapter at `/p/` with its own middleware, outside the session guard and ahead of the assets routes; the Publish card, "Unpublished changes", the badges and the admin's published list.
   - It opens with a spike that compares the server's fallback PNG with the editor's on the demo kit's charts, a table and a bundled map.
   - At the end, any desk on the Docker image can publish and correct.
2. R2.
   - Contents: the S3 adapter, the runtime upload, purge, the zone rules in the repo, and docs for a desk using its own bucket.
   - Demo: stop the container, and published charts still load.
3. The public demo.
   - Server changes: CSRF and version in `me`; the secret header with the health and loopback exemption; the client-address header; `OPENSTUDIO_EDITOR_PATH`; `/request-access` and `/request/*` as public pages; lazy invite creation.
   - Editor changes: the signed-in hint and the runtime switch; `refreshToken` and the theme store through `me`; namespaced channels and locks; the version check; "Move to my account" through import, with its theme and fonts.
   - Also: request access, the signed-out account card, the routing Worker (with `/sign-out` and `/_pages/*` in its list) and its tests, the Tunnel with `httpHostHeader`, the compose setup on `prod-local`, and the runbook.
   - It opens with a spike: the Worker passing the events stream through on Free.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Publish time | Under 5 s from button to embed code for a typical chart | Browser test, and a timed check on the demo |
| Correction loop | Republish visible in an embedding page within 60 s | Playwright with a real reload |
| Durability | Published charts load with the demo container stopped | Runbook check |
| Monthly cost | $0 beyond the box already running, at up to 2,000 publishes a day and 5 million chart loads a month | Cloudflare's Billable Usage page, monthly |
| Onboarding | Once approved, a requester gets from the account card to a published chart without help | The five-tester session |
| Self-service | 5 of 5 testers publish and embed into a test CMS page without help | Moderated test, run with RFC 13's |

## Cloudflare facts this design relies on

Checked against Cloudflare's docs on 2026-12-11. Re-check before phase 2 and once a year after that.

| Fact | Source |
| --- | --- |
| R2 free tier: 10 GB-month of storage, 1 M Class A and 10 M Class B operations a month. Past that, $0.015 per GB-month, and $4.50 and $0.36 per million operations. Egress is free | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| R2 custom domains: the cache and the WAF work only there, and HTML needs a Cache Rule to be cached | [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/), [R2 and cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/) |
| R2 has no spending cap. Budget alerts are informational, and spending limits cover only Workers and Durable Objects | [Spending limits and alerts](https://developers.cloudflare.com/billing/manage/spend-management/), [Budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/) |
| Workers Free: 100,000 requests a day, with errors past that. Static asset requests are free and don't count; with `run_worker_first`, the listed paths always run the Worker and get a 429 past the limit (why only server paths are listed) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| The server's static PNG matches the editor's preview closely enough for a fallback and a social card, for charts, tables and maps with theme fonts | Medium | Phase 1 spike on the demo kit. If a kind falls short, the editor uploads that kind's PNG through the same route, as a recorded exception |
| Transform and Rewrite Rules apply to responses from an R2 custom domain, cached ones included | Medium | Phase 2, on a test hostname first |
| Purge by URL is available on the free plan at the rate unpublishes need | Medium | Phase 2 |
| A Worker on the Free plan can pass through the editor's long-lived events stream from the origin without being cut off | Medium | Phase 3 spike. If not, the events stream gets its own path that reconnects, which it already does after a drop |
| `run_worker_first` with a path list runs the Worker only for those paths, leaving every other request a free static asset | High | Phase 3, read from the Workers analytics after a day of traffic |
| Bun's S3 client works against R2 for put, delete and content types | High | Phase 2: run the contract suite against R2 itself, once |
| Evaluators accept waiting for approval | Medium | Watch how long requests stay pending. If it's long, decide whether to open sign-up |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The box is down or rebooting | Medium | Low for readers, medium for members | Published charts are in R2, a backup runs nightly, and the Tunnel reconnects on its own |
| rr loads slow the demo | Medium | Low | CPU limits in compose |
| An approved member publishes abusive content | Low | Medium (the subdomain shares steamfield.io's reputation) | Admin Unpublish with purge; removing the member revokes their sessions (RFC 12) |
| Spam through the request form | Medium | Low | Per-address budget, pending cap, honeypot, bulk decline |
| R2 terms change | Low | Medium | The caps are settings, and the filesystem adapter is the fallback |

## Open decisions

1. The Tunnel's origin hostname, which only the Worker uses (for example `origin.steamfield.io`). Any name works, since it refuses requests without the secret header.
2. Where reports about published charts go. Since every publisher is approved, a GitHub issue template ("Report a published chart") is enough, and no abuse address is needed. Recommendation: the issue template, whose text asks reporters not to post links to illegal content and to contact the maintainer directly instead.

## Deferred: anonymous publishing

The first draft of this RFC designed publishing for signed-out visitors, and `ce:devils-advocate` reviewed it. If anonymous publishing comes back, these conclusions still stand:

- Writes go through a Cloudflare Worker, because without a server that is the only place limits can be enforced. The Worker accepts a validated document plus a PNG, a CSV and fonts, and never HTML.
- Ownership is a key the editor generates. The editor sends its hash on create along with an idempotency id, so a dropped response can't orphan a chart.
- The key lives in a store side record, never in `ChartMeta`. A backup carries it by entry name, a key file exports it, and the editor calls `storage.persist()`.
- Quotas are per IPv6 /64 per day, plus a monthly count of R2 puts.
- Status is served as a static object.
- Unpublish and takedown purge the cache, and the domain is `noindex`.
- Uploaded font weight and style are validated, because `fonts.css` interpolates them (`embed-folder.ts:108`).
- The binding constraint is Workers Free's 10 ms CPU limit, which has to be measured before document caps are set.
- Room for accounts: one `authorize` function, a nullable `owner_id`, and claiming anonymous charts by presenting their keys.
- With strangers publishing, a separate registrable domain becomes the stronger choice, and takedown needs an abuse address.
- Turnstile can't load in the editor, because studio.steamfield.io allows no third-party scripts.

## Review notes

`ce:devils-advocate` reviewed the first, anonymous draft on 2026-12-11. Findings that still apply here:

- RFC 12 is done, which reshaped the order of work.
- `embedFolder` needs runtime-by-reference and page options.
- `data.csv` comes from `shippedData`'s Get the data, not the document, which handles `Region id` and symbol maps.
- Publish records stay out of `ChartMeta`.
- Republish is conditional on the version.
- Unpublish purges, and version files are not `immutable`.
- R2 puts are counted, and bundled fonts are content-addressed.
- The PNG is capped by area, with a fallback to 1x.
- Maps with uploaded boundaries get their own refusal.
- The CSP starts from Test locally's policy.
- A rewrite rule covers the bare share link.
- The footer and the unavailable panel sit inside the measured container.
- The sandboxed `/p/` serves the runtime with `Access-Control-Allow-Origin: *`.
- The PostHog cookie argument was wrong and is gone.

Findings that applied only to anonymous publishing are kept in "Deferred: anonymous publishing".

A second `ce:devils-advocate` pass reviewed this rewrite the same day: 7 critical findings and 8 concerns. The critical ones were spot-checked against the code and hold. All are folded in:

- The static editor had no CSRF value, so `me` now returns it, and refresh goes through `me`.
- The Worker's path list gains `/sign-out` and `/_pages/*`, and redirects back to the editor use `OPENSTUDIO_EDITOR_PATH`.
- Behind the Worker every visitor shared one address, fixed by a client-address header trusted after the secret.
- The Host check ignores forwarded headers, so cloudflared sets `httpHostHeader`.
- The server build differed from Download embed on width, fonts and CSV, and the build section now closes each difference.
- Publish now carries the chart revision after an autosave flush.
- `/p/` was blocked by `securityHeaders` and the session guard.
- "Unpublished changes" uses a fingerprint that leaves out the runtime and the width.
- The signed-in hint keeps visitors off the box.
- Channels and locks are namespaced, and Move assigns a new id and brings the theme.
- Invites are created when the requester asks.
- Version skew between the editor and the server is detected.
- The new refusals get wire mappings, and the `AGENTS.md` geography sentence changes.
- The iframe height is fixed at paste time.
- The CSP citation is corrected.

## Handoff

### For technical planning

**Problem:** finished charts can't reach a web page unless someone hosts files, and the public demo can't show the publish loop at all.
**Goal:** members of a self-hosted server publish, republish and unpublish to stable, versioned, static URLs, stored on the server's disk or on Cloudflare R2. The public demo runs as one such server, with approved members.
**Scope:** the Must have list, bounded by the Won't have list and "Deferred".
**Success criteria:** the table above.

Technical constraints:

- The server builds every published version from the stored project.
- Published files are plain static files.
- With R2, readers never reach the application server.
- The server enforces every metered limit itself and fails closed.

Dependencies: RFC 11's embed functions and runtime; RFC 12's accounts, invites and SQLite; RFC 21's static PNG; and Cloudflare R2, Cache Rules, Transform Rules, Tunnel and purge.

### For design (ce:design)

Experience qualities: obvious, safe, honest about limits.
Reference products: Datawrapper's Publish & Embed step, and waitlist request pages.
Key interactions: the Publish button and its state change, the version line, "Unpublished changes", copying an embed code, the browser-only account card, the request form and request page, and the admin's Requests tab.
