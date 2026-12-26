# RFC 36 technical design: live charts

> **Status:** DRAFT, 26 December 2026, revised after review
> **Product plan:** [36 Live charts](../36-live-charts.md)
> **System diagram:** [36 architecture](36-architecture.md). Read it first. This document holds the contracts
> **Design boards:** none yet. Needed before S1's permissions, S3's preview link and S4's review
> **Depends on:** RFC 35 for the folder settings, the stdio command, the reader package and `changedParts`. RFC 28 for publishing
> **Written against:** main at `a8edf4cc`, OpenChart 10.0.0-rc.4

## Summary

Publishing keeps its shape: a numbered immutable version, stable files that point at it, a journal and an expected version. This adds permissions on agent tokens, one MCP tool, a small bearer API, a link file in the site's repository, a page theme for the embed, private previews, and restore. No project format change and no new service.

## Current state

- `createPublishing` (`apps/api/src/publish/service.ts:67`) serializes publish, takedown and delete. Publish takes the chart's revision and the expected public version, and rolls back from `publish_journal` on failure.
- A republish passes no `purge` keys to `commitFiles` (`service.ts:143`). Only takedown does (`service.ts:201`). Stable files carry `max-age=60` (`packages/core/src/published-layout.ts:14`), so an edge copy and a browser copy can add up to two minutes.
- `chart_publish_version` keeps the runtime, keys and size of the last 20 versions (`publish/records.ts:21`), not the project. Takedown deletes them all.
- `resolveAgentToken` returns only the member (`accounts/agent-tokens.ts:80`). A bearer token is accepted on `/mcp` alone. Everything under `/_studio` needs a session and a CSRF value (`accounts/guard.ts:46`).
- The reader page redraws on the device's color scheme when the chart is on `auto`, and `?dark` forces dark (`packages/embed/src/runtime.ts:44,89`). It posts its height to the parent and listens to nothing.
- The loader swaps the div's children for a frame at once, with no lazy loading, and copies four query parameters (`packages/embed/src/loader.ts:33-43`).
- One fallback PNG is drawn, light unless the chart is always dark (`publish/render.ts`, `exportDarkMode`).
- Every chart carries its own loader at `c/<id>/embed.js`, replaced only when that chart is republished. The first loader to run mounts every chart on the page (`loader.ts:22-43`).
- Every response outside `/p/` gets `frame-ancestors 'none'` and loses its CORS headers (`apps/api/src/guards.ts:169`, `app.ts:139`).
- `publishedFingerprint` answers "has it changed", not "what changed".
- Published pages on disk are served in a sandbox with a null origin (`publish/serve.ts:89`). Cloudflare is set to drop query strings from the cache key (plan 28, "Serving on Cloudflare").

## Modules

| Module | Holds | May import |
| --- | --- | --- |
| `packages/core/src/chart-link-file.ts` (new) | Type and parser of `<id>.link.json` and `embed.json` | `core` |
| `packages/core/src/embed-heights.ts` (new) | Heights at fixed widths through a supplied measurer | `core` |
| `packages/embed` | Page theme, placeholder, lazy frames | as today |
| `packages/reader` | `resolveChart`, `embedHTML`, and `previewHTML` under `/dev` | `core`, Node built-ins |
| `apps/api/src/accounts/permissions.ts` (new) | The closed list, defaults, `requirePermission` | none |
| `apps/api/src/publish/` | `restore.ts`, `snapshots.ts`, purge on republish, the new stable files | as today |
| `apps/api/src/previews/` (new) | Preview links, their page and its assets | `core`, `publish/render.ts`, `assets.ts` |
| `apps/api/src/routes/v1/` (new) | The bearer API | services, never stores |
| `apps/api/src/stdio/` | Forwarding to a remote server, writing link files | as in RFC 35. No store |
| `apps/api/src/cli/` | `login`, `push`, `link` | the v1 client |

`docs/architecture.md`, `biome-plugins/boundaries.grit` and `docs/test-map.md` change with them.

## S1: agents publish

### Permissions

A token carries a set from a closed list.

| Permission | Allows | For a new connection |
| --- | --- | --- |
| `read` | List, read, draw | On |
| `edit` | Create and change charts and projects | On |
| `preview` | Make a link that shows one draft without signing in, for up to 24 hours | On |
| `publish` | Publish a chart, and republish a live one | On |

Migration: `ALTER TABLE agent_token ADD COLUMN permissions TEXT NOT NULL DEFAULT '["read","edit"]'`. Existing tokens keep what they can do today and gain neither `preview` nor `publish`. An unknown name in the column grants nothing.

`resolveAgentToken` returns `{ member, token: { id, name, permissions } }`, and the guard sets both. A member's own rights still apply: a permission narrows a token and never widens the member. Every MCP tool declares the permission it needs beside its schema, and `runTool` checks it once. A test fails if a tool declares none.

A token can't publish a person's waiting changes by accident. For a chart that is live, `publish()` takes the parts that differ between the live snapshot and the draft (`changedParts`), and keeps those RFC 35's record says a person set. If any is left and isn't in `accept`, it refuses with their names. This runs under the writer, so an edit that lands meanwhile is covered by the revision check. A first publish has nothing to compare and skips it. A live version from before S1 has no snapshot, so a token is refused: "This chart was published before OpenStudio kept copies. The author should republish it once."

What these don't protect against: an agent with `read`, `edit` and either `publish` or `preview` can read private rows in one chart, make a second chart from them and put that at a public address. Column rules live on a chart, not on the data. Both are therefore listed when a connection is made, and the dialog says it plainly: "Can put data it can read on the public web." Every publish by a token appears in the publisher's name, the audit line and the library.

### `publish_chart`

```text
publish_chart { id, revision, expectedVersion?, accept? }
```

`revision` is required, so an agent publishes what it last looked at. The reply gives the version, address, alt text, columns readers receive (`publicationSummary`), and open checks. Refusals are typed and worded in the product plan. `chart_publish` gains `publisherToken`, and `published` audit entries gain `detail: { version, token }`. Tokens can't unpublish or restore.

A token may use 20 of its member's 50 publishes a day, so a looping agent can't use up the author's.

A refusal includes the review link, and nothing is queued. A queue would be a second draft state to explain. A republish by a token shows its name in the library and the editor.

### Snapshots and addresses

Two records arrive in S1, because later stages can't be added to versions that were published without them.

`chart_publish_version` gains `project BLOB` (the saved project, gzipped), `title`, `height`, `snippets`, `embed` (the version's public description), `fingerprint`, `noindex`, `publisher` and `restoredFrom`. The project is private: it stays in `server.db`, is never written to the public store, and goes when its version does. S1 measures its size with the demo charts, and keeps 10 snapshots instead of 20 if a hundred charts pass 100 MB.

`chart_address (chartId PRIMARY KEY, publicId UNIQUE)` reserves a chart's public id when its link is first made. The link file then knows the address before anything is there, and a person can publish from the editor without the repository hearing about it. `/link` and `publish()` use the id in `chart_publish` if there is one, then the reserved one, and only then make a new one. `newPublicId` checks both tables. The row outlives the chart. An id that was ever public, or has a reserved address, can't be used for a new chart, because purging leaves the publish record behind and the new chart would appear in the old one's articles.

### `/api/v1`

Bearer only, with the token's permissions, JSON, and the error envelope of `apps/api/docs/api.md`. The session guard never applies here, and cookies are ignored, so no CSRF value is needed. The Host check applies as on `/mcp`. It holds what the command and a build need, and nothing else. Plan 16 extends it.

| Route | Permission | Does |
| --- | --- | --- |
| `GET /api/v1/connection` | `read` | Member, token name, permissions, server version, whether publishing is on |
| `GET /api/v1/charts/{id}/link` | `read` | The link file's content, with its reserved address before the first publish |
| `PUT /api/v1/charts/{id}` | `edit` | Creates from a project file, with the record of what a person set. `If-None-Match: *` is required, so it never overwrites. A refusal returns a SHA-256 of the whole project it holds |
| `POST /api/v1/charts/{id}/publish` | as the tool | The same service call |
| `POST /api/v1/charts/{id}/previews` | `preview` | A preview link for the chart, at most five per token |

### The link file

`charts/<id>.link.json` is written by the command and read by the site. It holds nothing private.

```json
{
  "version": 1,
  "server": "https://studio.example.org",
  "id": "budget--by-year",
  "url": "https://cdn.example.org/c/Ab3dEfGh9k/",
  "status": "published",
  "published": {
    "version": 3,
    "publishedAt": "2026-12-26T18:04:00Z",
    "by": "agent",
    "title": "Spending doubled in ten years",
    "alt": "Line chart. Spending rises from ...",
    "width": 720,
    "heights": { "320": 512, "480": 468, "640": 440, "800": 424, "1000": 424, "1200": 424 },
    "images": { "light": "fallback.png", "dark": "fallback-dark.png" },
    "source": { "name": "Texas Education Agency", "url": "https://tea.texas.gov/" },
    "csv": "v/3/data.csv"
  }
}
```

`status` is `draft`, `published` or `unpublished`. `by` is `person` or `agent`, never a name, so a site can flag what an agent changed. `heights`, `images.dark`, `source` and `csv` are optional, and S2 fills the first two. After a takedown `published` keeps its last height, so the panel fits.

`embed.json` in the chart's stable folder has the same shape without `server` and `id`. `openstudio link --refresh` fetches it from the address, so it needs no token, whoever published and from wherever. That lets a site's scheduled job run without a secret. A 404 leaves a draft's link file a draft. For any other status it is an error and the file isn't touched, since a chart published before S1 has no `embed.json` until its next publish. Takedown deletes the version rows, so it first copies the last public description onto `chart_publish`.

`resolveChart(folder, id)` in the reader returns `{ kind: 'file', chart }` or `{ kind: 'link', link }`, and refuses when both files or neither exist. `embedHTML(link)` returns the snippet, from the same builder the Publish step uses. A draft fails a production build, with "budget--by-year isn't published. If you published it in OpenStudio, run openstudio link --refresh". In development it draws a labeled box until S3 brings previews. An unpublished chart doesn't: its live page already says so, and a takedown shouldn't block a site's next deploy. The build warns.

### A folder that points at a server

`openstudio.json` gains `server`. When set, `openstudio mcp <folder>`:

1. Reads the token for that origin from `OPENSTUDIO_TOKEN` or `~/.config/openstudio/credentials.json` (mode 0600).
2. Calls `GET /api/v1/connection` once. A server too old to answer is refused by version, naming both.
3. Forwards tool calls to `<server>/mcp`, except for charts that are still files. `dataFile` is still read locally and sent as rows.
4. After `create_chart` and `publish_chart`, fetches the link and writes the file. If the write fails, the reply says the chart is safe and gives the command to run.

A folder can hold both kinds, and the command routes by id. If `<id>.studio.json` is there, the call goes to the folder's local server as in phase 1. Otherwise it goes to the remote one. `list_charts` merges the two and marks each. New charts go to the server unless `create_chart` gets `"home": "file"`, which exists only on stdio and only when the folder has a server. An id used on either side is refused on both.

Some tools have no single id. In a folder with a server, chart tools require `id`, because "the open chart" could be in either editor. Project tools go to the server, and `move_charts` refuses ids that are files.

The folder's look has to travel. The command sends the page width, and the theme by its server id. `openstudio init --server` asks an admin to install the folder's theme, or matches one of the same name, and records `"serverTheme": "<id>"`. `create_chart` gains `theme` and `reportWidth`, which the command fills.

`openstudio push <id>` reads the file, `PUT`s it, writes the link file, then reads the file again and deletes it only if its digest is what was sent. An edit saved in between stops the push with "The chart changed while it was being moved. Run it again", and the link file is removed. A failure between any two steps leaves the chart file in place, and running it again continues. A `PUT` refused because the id exists carries on only if the returned digest matches the file's, over the whole project. The published fingerprint won't do: it leaves out source rows and the recipe, so a file with newer data could look identical and be deleted.

Two limits to document. Ids are unique per server, so two sites that share one need a prefix, and the refusal suggests it. A draft has no branches, so two worktrees editing one server chart see each other's edits.

### `openstudio login`

First version: `login <server>` prompts for a pasted token, checks it with `/connection` and stores it. Browser approval follows the usual loopback flow for command-line tools: a listener on `127.0.0.1`, a `state` value, PKCE, and an approval page on the server that lists the permissions, with the two public ones ticked and worded as above. The code lasts 60 seconds and works once. It ends in the same token row.

## S2: the embed belongs to the page

### Page theme

A chart follows the page only when its dark setting is `auto`. Otherwise its author chose.

The loader decides the page's theme in this order: `data-theme="light"` or `"dark"` on the div, then the div's computed `color-scheme` when that names one scheme, then the reader's device. It watches attributes on `html`, `body` and the div, and the device setting, and recomputes at most once a frame. A page with its own switch usually needs one line of CSS: `html.dark { color-scheme: dark }`.

It passes the answer twice: `?theme=dark` in the frame's address, so the first draw is right, and `{ type: 'openstudio:theme', theme }` posted to the frame on change and on the frame's first message. The runtime accepts it only from `window.parent`, only those two values. The message can change a color and nothing else, so any embedding page may send it.

Browsers paint an opaque backdrop behind a frame whose color scheme differs from its document's, and a page's own `color-scheme` is inherited by the frame element. A published page declares none, which counts as light. So the loader sets `color-scheme: light` on every frame, and changes it to dark only after a new runtime reports that it has set the same on its own document. This comes from the specification and hasn't been tried. S2's trial checks it in Chrome, Safari and Firefox.

Browsers are starting to do this alone: the CSS working group resolved that `prefers-color-scheme` in a frame follows the frame element's scheme, and Firefox did it. A WebKit bug from December 2024 ([284973](https://bugs.webkit.org/show_bug.cgi?id=284973)) says Safari didn't, and its state today wasn't checked. The message works everywhere. Drop it when it is redundant.

Versions carry their runtime, so a chart published before S2 follows the device until it is republished.

### One loader

New embeds load `<base>embed/v1.js`, one file for every chart, and mark their div `data-openstudio-chart`. Old loaders look for `data-openstudio` and leave it alone. Without this, one chart that hasn't been republished could mount every chart on the page with old behavior, and which one won would vary by page load.

The shared loader is a stable file with the stable files' cache life, written by any publish that finds the current storage without this build's copy, which covers upgrades and a move to a bucket. Snippets are built from the version's record each time they are shown. Today's stored ones are rewritten by a pattern that knows only the old attribute (`publish/records.ts:89`). It must keep working with every runtime ever published, so its tests hold a copy of each. The per-chart `embed.js` stays for snippets already placed. Storage keys gain the `embed/` prefix (`publish/storage.ts`, `checkKey`).

### Placeholder, height and loading

```html
<div data-openstudio-chart="https://cdn.example.org/c/Ab3dEfGh9k/" title="Spending doubled in ten years"
     data-heights="320:512 480:468 640:440 800:424 1000:424 1200:424">
  <a href="https://cdn.example.org/c/Ab3dEfGh9k/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.example.org/c/Ab3dEfGh9k/fallback-dark.png">
    <img src="https://cdn.example.org/c/Ab3dEfGh9k/fallback.png" alt="Line chart. ..." width="720" height="424" loading="lazy">
  </picture></a>
</div>
<script async src="https://cdn.example.org/embed/v1.js"></script>
```

The loader sets the div's height for its width, places the frame over the picture with `loading="lazy"`, and shows it on its first height message after drawing. If that never comes, the picture stays. It returns for `beforeprint`. It is always the light picture there.

The runtime posts a `state` beside `height`:

| State | The loader |
| --- | --- |
| `drawing` | Keeps the picture |
| `drawn` | Shows the frame |
| `failed` | Keeps the picture |
| `unavailable` | Shows the frame, which holds the panel for an unpublished chart. The panel follows the page's theme |
| None, from an older runtime | Shows the frame at its first message, as today |

Heights come from laying out the published spec at six widths, 320 to 1200, footer and data link included. Between two widths the loader uses the larger one, and beyond 1200 the last. A component in the site's build can write the same heights as container queries, so the space is right before any script runs. With the plain snippet, a phone shows the picture at its own proportions until the loader arrives. Layout shift under 0.01 is therefore promised for the component, and measured for the snippet. The promise covers a page whose link file is current. A republish that changes the height moves the page once per visit until the site refreshes and deploys, and the Publish step already warns when a height changed.

The picture has the same problem as the frame: `prefers-color-scheme` follows the device. `embedHTML` takes the site's own dark selector, such as `html.dark`, and writes both pictures with the rule that picks one. The plain snippet follows the device until the loader runs.

`fallback-dark.png` is drawn when the setting is `auto`. It adds one render and about one more image per version. Takedown replaces both images with a small neutral one and writes `embed.json` with `status: "unpublished"`.

### oEmbed

A static `oembed.json` sits in the stable folder, linked from the page's head, with the iframe code and the published size. A static file can't honor `maxwidth`, so narrow consumers get the iframe at full width and its published height. WordPress filters discovered providers down to an iframe it sandboxes, so the chart has to work under `sandbox="allow-scripts"`. It already runs with a null origin on disk installs, which send CORS headers on every file. The CDN's rule covers only `/runtime/` and `/fonts/` (`deploy/publishing/rules/response-headers.json`), so uploaded fonts under `/c/` need it too. A bare iframe or an oEmbed has no loader, so it follows the device and not the page. Test WordPress, Ghost and Notion by hand and list the results.

### Freshness

`publish` passes the stable keys to `commitFiles` as `purge`. On an installation with purge set up, readers then wait only for their own browser's copy, at most 60 seconds. A failed purge doesn't fail the publish. It is retried, and the edge copy expires on its own.

## S3: drafts in place

```sql
CREATE TABLE chart_preview (
  id TEXT PRIMARY KEY, tokenHash TEXT NOT NULL UNIQUE, chartId TEXT NOT NULL,
  createdBy TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  tokenId TEXT REFERENCES "agent_token"("id") ON DELETE CASCADE,
  label TEXT NOT NULL, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL
);
```

`GET /preview/<token>/` answers outside the session guard. The token is 256 random bits, stored as a hash, and the only way in. An unknown, expired and revoked link give one 404 page. A member's link lasts 1 hour to 30 days, 7 days by default, at most 50 a chart. A token's lasts at most 24 hours, and revoking the token ends it. A token has up to five per chart, and a sixth ends the oldest. Worktrees share a developer's token, so one link would let two dev servers cut each other off.

Members use session routes: `GET` and `POST /_studio/v1/charts/{id}/previews`, and `DELETE /_studio/v1/charts/{id}/previews/{previewId}`. Creating and revoking are audited.

The page is the published page built from the current save: `embedDocument`, so it holds only the columns a publish would, with a "Draft" mark and no index, footer image or download. A chart that couldn't be published, for example with a broken recipe, shows the sentence the editor shows.

`/preview/*` is exempt from the general security headers as `/p/` is, and sets its own: the sandbox policy of `publish/serve.ts` with scripts from `/preview/_assets/` only, `frame-ancestors *`, `no-referrer` and CORS for the null origin. Pages and revisions are `no-store`. The runtime, a small polling script and bundled fonts come from `/preview/_assets/<hash>/`. They are the server's public build files, cached for a year and listed in the router's `PUBLIC_PATHS`, or every reload would pull the runtime through the tunnel again. An uploaded font is served under the link's token. One render per revision is kept in memory, up to 50.

The page asks `/preview/<token>/revision` every 3 seconds while visible, slows to 30 when nothing changes for five minutes, and reloads on a new revision. A stream would hold a connection per chart through the tunnel, and a draft article may have ten.

In a site's development server, `previewHTML(link)` from `@opendata-ai/openstudio-reader/dev` asks for a 24-hour link with the developer's token and keeps it in memory. The token stays in the Node process, and the browser gets the link. It returns the same markup as `embedHTML`, pointed at the preview, so the draft gets the page's theme and height too. The server answers `/preview/<token>/index.html` for the loader and serves the loader from `/preview/_assets/`. Without a token it returns the published chart, or a box saying to run `openstudio login`. With a token that lacks `preview`, the box says which permission to allow. A site's preview deployment sets `OPENSTUDIO_DRAFTS=placeholder` to show a labeled box instead of failing. Nothing puts a preview link in a built page: `embedHTML` refuses one.

`/preview/*` and `/api/*` join `SERVER_PATHS` in `deploy/edge/server-paths.ts` and `wrangler.jsonc`. The request log already records route patterns and never raw addresses. The tunnel's and Worker's logs need the same check in S5.

## S4: what changed, and undo

The records are in place since S1. This stage adds what people do with them.

**Review.** `GET /_studio/v1/charts/{id}/publish/changes` runs `changedParts(liveSnapshot, draft)` from RFC 35 and returns part names with their old and new text where they have any. The interface shows the live version and the draft side by side. A live version from before S1 has no snapshot, so only the pictures are shown. The Publish request already carries `If-Match`, so what was reviewed is what goes out.

**Restore** makes version N+1 from the files of version K, not from a new render:

1. `POST /_studio/v1/charts/{id}/publish/restore` with `{ version: K, expectedVersion }`. The writer refuses if someone published since.
2. Read K's files. Copy each to `v/N+1/`. In `index.html` and `fonts.css`, replace the exact prefix `<base>c/<id>/v/K/` with N+1's, in the attributes and `url()` values that `embedFolder` writes and nowhere else. `readerBytes` in `publish/serve.ts` shows how to find those, but it only swaps a server's base address. A missed one would break the live page later, when K is retired and its files go.
3. Build `embed.json` and `oembed.json` from K's record, with the new version number and time. Write the stable page and pictures from the copy.
4. Commit through the same stage, journal and record steps, with `restoredFrom: K` and K's snapshot and fingerprint. The editor then compares the draft with what is live, and shows it as changed.

A new render could differ from what readers saw, because the engine and fonts move on. Copying gives the same picture and keeps its runtime, which shared storage never deletes. A version from before S1 has no record to restore from, so it is view-only. If the version was published to another place, its page also names that place's runtime and fonts. Restoring it as is would leave readers loading them from the Studio server. In that case every generated address is rewritten and the runtime and fonts are copied across. If its files can't be read, the refusal says so. Takedown still deletes every version, and there is nothing to restore after one.

**Use as draft** loads the snapshot through the normal save path as one Undo step. It fails like any stale save.

Any member who can republish can restore, since "Use as draft" and Republish would get them there anyway. Tokens can't. Limiting who publishes is plan 15's.

## S5: live

This runs plan 28's remaining phase and adds what a real reader audience needs. `deploy/publishing/README.md` is the runbook.

- The server runs on `prod-local`, which serves OpenData first: `mem_limit` 2 GB, `oom_score_adj` 500, and its own data volume.
- Reader files go to R2 behind `cdn.steamfield.io`. Prove that a chart draws, restores its cache and follows a page's theme with the server stopped.
- `embed.json`, `oembed.json`, `fallback-dark.png` and `embed/v1.js` join the files the zone's rules cover. Confirm that a purge clears copies requested with a query string.
- Backups to a second place daily, and one restore rehearsed on an empty box.
- Alerts: health from outside, publish failures, a purge owed for over ten minutes, backup age, disk, and R2 operations at 50% of the free allowance.
- Edge caching for an hour, tiered cache and purge retries, as below. Measure misses with one busy page for a day before Labs depends on it.
- Takedown rehearsed once from a report link to a purged edge.

### Cost and CDN

Whoever runs an instance pays for its readers. OpenStudio's part is to keep that near zero, make it visible, and not tie anyone to a provider.

**Where the cost comes from.** On R2 the only charge for reading is a cache miss, at $0.36 a million after 10 million a month. Traffic is free. Today's settings would waste that: the stable files live 60 seconds at the edge, so a chart that is being read is fetched again every minute. With about four stable files that is some 173,000 reads a month for each chart in constant use, and 58 such charts reach the allowance. That already assumes one upper cache. Without it, each data center counts separately.

**The change.** On an instance with purge set up:

- The edge keeps stable files for an hour and browsers keep them for a minute. This is a second rule in `rules/cache.json` for `/embed/` and for paths under `/c/` without `/v/`, because an `s-maxage` on the file would reach other shared caches that nobody can purge. The same chart then costs about 2,900 reads a month, and some 3,500 charts in constant use fit in the allowance.
- Smart Tiered Cache is on. It is on the free plan and works with an R2 custom domain.
- A republish must purge, so a failed purge now matters. Today it waits for the next publish or a restart. It gets its own retry every minute, and the Publish step says "Live. Some readers may see version 3 until 15:02" while one is owed. An hour is the worst case, which is why it isn't a day.

An instance without purge keeps the 60 seconds.

**Choices.** Prices read on 26 December 2026. The last column is an estimate for a million views of an article with eight charts, about 1.5 TB if every reader arrives with an empty cache. It uses the measured sizes of a first chart (about 950 KB) and later ones (about 79 KB), and leaves out taxes and the bucket's own storage.

| Option | Charges | Purge in OpenStudio | A million views |
| --- | --- | --- | --- |
| Cloudflare and R2 | No traffic charge. Misses as above. No spending cap | Yes | $0, if misses stay under 10 million |
| CloudFront flat rate | [Free, $15 or $200 a month](https://aws.amazon.com/cloudfront/pricing/), "no overage charges". 1, 10 or 125 million requests | No, an open follow-up | Likely past the $15 plan's requests. What happens then wasn't checked |
| CloudFront by use | [1 TB and 10 million requests free](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/), then from $0.085 a GB in the US | No | About $45, plus requests |
| Bunny | [$0.01 a GB in Europe and North America](https://bunny.net/pricing/cdn/), up to $0.06 elsewhere, $1 a month minimum. Lists monthly bandwidth limits | No | About $15 |
| The server's own disk | The server's own connection. No CDN | Not needed | Nothing extra, and charts stop when the server does |

**Recommendation for the project's instance:** Cloudflare with R2. The zone, the rules and the purge code exist, traffic costs nothing, and the change above removes most of what is metered. Its weakness is that R2 has no spending cap. Requests for made-up addresses always miss, so a flood of a billion would cost about $360. The guards are the zone's rate-limiting rule, an alert at 50% of the allowance, and a rehearsed step that takes the reader host off the bucket. Articles keep their text and titles when that happens. Cloudflare's terms also let it limit a site that serves "a disproportionate percentage of pictures, audio files, or other large files" ([terms](https://www.cloudflare.com/service-specific-terms-application-services/)). Charts are pages, scripts and small pictures, so this is unlikely to apply.

**Swapping the CDN.** The CDN is a setting, and three things make it one:

1. The reader hostname belongs to the operator, and embeds hold only that. Moving to another CDN is a DNS change, and no article is touched.
2. Files carry ordinary `Cache-Control` headers, so any CDN in front of the bucket works with no OpenStudio code. The hour at the edge is a rule in the CDN's own configuration. `deploy/publishing/` ships that rule for Cloudflare and states it in words for the others.
3. Clearing the cache is the only step that calls the CDN. It is already one optional function on the storage adapter, `purge(keys)` (`publish/storage.ts`). A setting picks who does it:

| `OPENSTUDIO_CDN` | Purges through | Also needs |
| --- | --- | --- |
| unset | Nothing. Edge copies expire after 60 seconds | |
| `cloudflare` | Cloudflare's API, the code in `publish/purge.ts` | The zone id and token |
| `webhook` | A signed POST to the operator's own address | `OPENSTUDIO_CDN_WEBHOOK_URL`, `OPENSTUDIO_CDN_WEBHOOK_SECRET` |

A named provider is one file with one function that takes absolute URLs, plus its settings. Bunny, Fastly and CloudFront get one each when someone runs an instance on them. The existing `OPENSTUDIO_CF_*` variables without `OPENSTUDIO_CDN` keep meaning `cloudflare`.

The webhook is for custom logic: an unlisted CDN, two CDNs at once, or a company's own purge service. It sends `{ "type": "cache.purge", "urls": [...] }`, signed the way [Standard Webhooks](https://www.standardwebhooks.com/) describes, so a receiver can check it with an existing library. Any 2xx answer counts as done. Anything else is a failed purge and goes through the same retry as Cloudflare's. A URL may arrive more than once, and purging twice is harmless. Following Cloudflare's code, the secret and the response body are never logged.

Loading an operator's JavaScript into the server was the alternative. It would run with the database and every secret in reach, wouldn't work in the compiled binary, and would make internal modules a public API. A webhook does the same job in any language.

The purge contract is tested once and run against each provider: every URL is sent, one failed batch doesn't stop the rest, a timeout counts as a failure, and no secret reaches a log. `verify.ts` already checks any reader host.

**What the operator sees.** The System page shows files, storage and writes, which the server knows. It can't see reads, so it links to the provider's usage page and says who is charged. The setup guide gains the table above, without the recommendation.

## Security

| Threat | Answer |
| --- | --- |
| A stolen agent token | Permissions, expiry, last use shown. Revoking it ends its preview links too. It can't manage members, tokens, themes or takedowns |
| An agent is talked into publishing or previewing private rows | Stated when the connection is made, can be unticked, named in the audit log, one press to take down. Not prevented |
| A preview link leaks | It shows one chart's reader view, expires, can be revoked, is never cached or indexed |
| A hostile page embeds a chart | It can set light or dark. The frame has no session, storage or private address |
| A hostile chart in a trusted page | A frame with a null origin on disk installs. On a CDN it has the CDN's own origin, which holds no session. `embedHTML` escapes title and alt |
| A link file edited by hand | `parseLink` accepts https addresses only, and `localhost` in development. A site can pin the allowed origins |
| Credentials on a laptop | Mode 0600, outside the repository, never in `openstudio.json` or a reply |

## Errors

Expected refusals are values with the product plan's sentences. New codes: `publish_not_allowed`, `person_changes_waiting`, `id_was_public`, `preview_gone`, `version_not_restorable`, `connection_removed`, `server_too_old`. Storage and render failures keep `publish_failed` and `publish_render` with a cause in the log.

## Testing

- **Permissions:** every tool and v1 route against each permission alone. A person's edit saved just before an agent's republish, one they undid, and one already live.
- **Command, as a real process against a real accounts server:** create, publish, link file written, server down, token revoked mid-session, `push` stopped after each step, the file's rows edited, and run again. A person publishing in the browser, then `link --refresh` with no token. A folder with both kinds of chart.
- **Embed in a browser:** a host page with its own switch, in light, dark, switching during load, reduced motion, no scripts, blocked frame, print, a runtime from before S2 under the new loader, and an old chart with its old loader beside a new one, in both load orders. Record layout shift at 320, 390 and 720 px for both the component and the snippet.
- **Previews:** a hidden column never appears in the response. Expired, revoked and wrong tokens look alike. Removing a member ends their links.
- **Restore:** the restored picture matches byte for byte. Restore version K, publish until K is retired, and load the page. Failure at each stage leaves the live version. Across disk and bucket.
- **Purge:** republish purges the stable keys, and a failed purge leaves the publish in place.
- **Outage, in S5:** a page with eight charts, with the server stopped.

## Stages

| Stage | At its end | Lanes that can run together | Size |
| --- | --- | --- | --- |
| S1 | An agent makes and publishes a chart into a repository from a local accounts server | permissions, tool and v1 · snapshots and addresses · link file, reader and command · dialog and pages | L |
| S2 | A real Labs article looks right in both modes, with a mixed set of charts | runtime and loader · heights, images and stable files | M |
| S3 | A save shows in a draft article in under 5 seconds | server · reader `/dev` · Publish step | M |
| S4 | A bad correction is undone in 30 seconds | restore · review and versions UI | M |
| S5 | Two Labs articles are live on it | hosting · Labs | M, mostly operations |

S2 starts with a trial before its contracts are fixed: one Labs article with eight charts in frames, measured on a phone for load, main-thread time and shift. If eight frames cost too much there, S2 stops and the answer goes to `plan/embed-performance` first.

S1 needs `changedParts` from RFC 35's third milestone. S1 and S2 both change `published-folder.ts`, takedown and the snippet builder, so the new stable files land first in one commit, and the rest can run at once. S3 needs S2's runtime. Until S3, a server draft shows as a box in a development page, which is worse than a phase 1 file. Sites should switch after S3. A chart can't move between servers, so articles meant to stay live wait for S5.

## Alternatives considered

- **Draw the chart in the page from published JSON, with no frame.** It would fit the page perfectly. It puts OpenChart's version in every site's hands, so a republish could break a page nobody touched, and it only serves sites with a build. Phase 1 is this option for sites that want it.
- **A web component.** The chart's styles and scripts would share the page with everything else. The frame's limits are the point.
- **Sync the chart file back to the repository on publish.** Two copies that both look editable.
- **Agents publish to a waiting room that a person approves.** The unpublished draft already is one.
- **Restore by rendering the old project again.** The picture could change on the way back.
- **Preview by pushing drafts to the bucket at a secret address.** Revoking would depend on a cache, and every save would cost writes.
- **Full OAuth for agents now.** Hosted agents need it, and it is in plan 16. A token covers the command.

## Risks

- **Eight frames on a phone.** Unmeasured, and the largest unknown here. S2 begins with it.
- **Heights are computed by the static measurer and drawn by the browser.** They can differ by a line. The loader corrects on the first message, so the cost is a small shift. The test records it.
- **Old runtimes live forever.** A flaw in one stays in versions that pin it. Republish every affected chart from its draft or snapshot, with an admin command written when it is first needed.
- **An agent republishes something wrong at night.** It is named, and Restore takes one press. Restore is S4 and public readers arrive in S5, so keep that order.

## Decisions

- Agents may publish and republish. Decided 26 December.
- Whoever runs an instance pays for its readers. Decided 26 December.
- The CDN is configurable, with a webhook for custom logic. Decided 26 December. Built in S5 with hosting.
- Cloudflare and R2 for the project's own instance. Very likely, and needed before S5.
