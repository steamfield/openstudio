# Plan: Open a chart in Studio from a link

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-25. Timebox: none. Landing branch: deliver/chart-links.
Gate: `bun run gate` or the repository's distributed `rr gate`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Any site, tool or agent that has an OpenChart spec can build a link that opens it in Studio for editing. The person who follows the link sees the chart, presses one button and is in the editor with their own copy. OpenData is the first platform to use it: its Ask page and its MCP App replace their own figure editor with these links (`plans/2026-12-25-replace-figure-editor-with-openstudio.md` in the OpenData repository).

The link carries the chart. Studio learns nothing about the platform that made it, keeps no record of links and needs no account or API key from it.

### The link

```text
<studio>/#/open?openchart=10&spec=<payload>
<studio>/#/open?openchart=10&src=<percent-encoded https address>
<studio>/#/open?openchart=10&json=<percent-encoded JSON>
```

`<studio>` is the address the editor opens at: `https://studio.steamfield.io/app` for the hosted one, or the origin of a self-hosted or local install.

| Form | Value | Use it for |
| --- | --- | --- |
| `spec` | The spec's JSON as UTF-8, raw deflate, base64url. The same bytes as the OpenChart playground's `#spec=` | Tools. The default |
| `src` | `encodeURIComponent` of an absolute `https:` address that returns the spec as JSON and lets other origins read it | Large data, stored charts, and openers that cut long addresses |
| `json` | `encodeURIComponent(JSON)`. Everything after `json=` is the spec, so it comes last | Links written by hand or by a language model |

The spec is one OpenChart spec with its rows in `data`. Links carry nothing else in this release: no Studio project, chart result or CSV. A project can hold things the reader would not see before accepting it, such as a source address and query shown under Studio's own OpenData label, columns chosen for publishing, and a reference to one of the reader's themes. Accepting more later is easy. Taking something away would break published links.

`openchart` is the OpenChart major version the spec was written for. Studio reads it first and refuses a version newer than its own with a message that says to update Studio, rather than misreading the chart. Without it, the spec is read as version 10 or earlier, with the repairs import makes. It is in the first release because an install that did not know the parameter would ignore it, and those installs stay around.

When a link has more than one form, Studio reads `spec`, then `json`, then `src`. It ignores parameters it does not know.

Two mistakes are common enough to handle. `URLSearchParams` and Python's `urlencode` write a space as `+`, so when a `json` value starts with `%7B`, `+` is read as a space; a real plus is `%2B` in that encoding. An address in `src` that was not percent-encoded loses everything after its first `&`, so a `src` value with a raw `?` is refused with a message that says to encode it.

A link may be up to 500,000 characters. That is the supported length, tested in Chromium, Firefox and WebKit, and the docs point to `src` above it.

### Why both forms

A chart in the address needs no storage, no account, no expiry and no CORS, and the data never reaches a server, because browsers do not send the fragment. Measured on OpenData's 42 recorded Ask charts, `spec` payloads run 554 to 1,720 characters. A made-up scatter with random values takes 1,408 characters at 24 rows, 5,354 at 120 and 40,067 at 1,000.

Length is the limit. Browsers take links far longer than these, but some openers do not: Electron documents a 2,081-character maximum for `shell.openExternal` on Windows, and chat and mail apps cut long links. `src` covers those cases. It also covers the stored-id design OpenData uses today, without putting any platform's ids or API into Studio: the platform stores the chart however it likes and links to the address that returns it. A Studio-hosted store was rejected, since the hosted demo would then hold strangers' data, and self-hosted and local installs would each need their own.

### In scope

- The `#/open` route on hosted, self-hosted and local Studio, with all three forms.
- A screen that shows the chart and creates it only when the person presses the button.
- A typed, readable refusal for every way a link can fail.
- Links that survive sign-in on a server with accounts or an access token.
- A public docs page with the contract, limits, the chart types Studio can fully edit, and tested JavaScript, Node and Python recipes.

### Out of scope

- Studio making links to its own charts (a Share link).
- Studio projects, OpenData chart results, CSV and workbooks in links, a target project, a starting step or tab, and theme parameters.
- Saving an edited chart back to the platform it came from.
- Live data. `src` is read once, when the link opens. Plan 14 owns refresh.
- An npm package for building links, and a badge image for other sites.
- `http:` sources, same-origin paths and sources that need credentials.

### Assumptions

- Opening a link never writes to the library. On a server with accounts, a write on arrival would let any page add charts to a member's library. In the browser, every reload would add a copy.
- The person gets their own copy. Following the same link twice and pressing the button twice makes two charts.
- A linked chart or map opens on Visualize, Refine. A table opens on Chart type, where the suggestions and gallery are, because the person often came with a query result to chart. A chart Studio files as custom opens on Annotate, because Refine has no settings for it.
- A spec keeps the look it carries. Studio does not add the author's default theme, as with a pasted spec. Dark mode and size outside the spec do not travel.

### Error model

`ChartLinkError` (in `packages/core/src/chart-link/errors.ts`) covers the link itself and its message is shown as written. Its `reason` is for branching: `empty`, `base64`, `deflate`, `utf8`, `too-large`, `json`, `version`, `address`, `network`, `timeout`, `status`. A spec that decodes but is not usable throws what import throws today: `ProjectFormatError` or `ImportRefusedError`. Anything else shows the fixed sentence "Something went wrong while opening this link." and is logged with its cause.

| What happened | The person sees |
| --- | --- |
| No form in the link, or an empty value | "This link has no chart in it. Go back to where you found it and open it again." |
| `spec` is cut or altered | "This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again." |
| Inflates or downloads past 5 MB | "This link's chart is larger than 5 MB, the most Studio opens from a link." |
| Decodes to text that is not a JSON object | "This link does not hold a chart in JSON." |
| `openchart` is newer than this Studio, or not a whole number | "This chart was made for a newer OpenChart than this Studio reads. Update Studio, or open the link in the hosted one." |
| The JSON is a Studio project or a chart result | "Links hold a single OpenChart spec. Import this file from New chart instead." |
| `src` has a raw `?` | "This link's address is not encoded, so part of it is missing. Whoever made the link needs to percent-encode the src address." |
| `src` is not an absolute `https:` address, carries a user name or password, or redirects to one that is not `https:` | "Studio opens charts only from https addresses without a user name or password." |
| Fetch rejected (offline, DNS or no CORS header, which a browser reports alike), or the download stops partway | "Studio could not read the chart from <host>. The site may be offline, or may not allow other sites to read this file." with Try again |
| No answer in 10 seconds | "<host> did not answer within 10 seconds." with Try again |
| Status outside 200 to 299 | "<host> answered <status> instead of the chart. The link may have expired." with Try again |
| Valid OpenChart that Studio does not edit (layers, sankey, graph) | "Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic." |
| Invalid spec, or too many rows | The import message as it is today |
| The library cannot save | The message `useStartChart` gives today, on the same screen, with the chart still shown |

Every failure screen has a link to the library. None leaves a blank page or falls back to another chart.

### Security and privacy

- The payload is untrusted. It is decoded under a size cap that stops inflating at the limit, then goes through the same validation as an import. OpenChart refuses unsafe `href` and image addresses in validation.
- The preview is the static SVG thumbnail in an `<img>`, so nothing in a linked spec runs, loads or links before the person presses the button.
- `src` is fetched with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. The host sees the reader's address, as with any link. The screen names the host the chart came from after redirects (`response.url`).
- No part of a link is logged, sent to an API or put in analytics. The site's script that forwards `/#/…` to `/app/#/…` runs before analytics loads, and the site's analytics already drops fragments.
- After the chart is created the address is replaced, so the payload leaves the address bar and that history entry.

## Contracts (scaffold commit)

```ts
// packages/core/src/chart-link/errors.ts
export type ChartLinkReason =
  | 'empty' | 'base64' | 'deflate' | 'utf8' | 'too-large' | 'json' | 'version'
  | 'address' | 'network' | 'timeout' | 'status';
export class ChartLinkError extends Error {
  constructor(readonly reason: ChartLinkReason, message: string, options?: ErrorOptions);
}

// packages/core/src/chart-link/read-link.ts
export type ChartLink =
  | { form: 'spec'; payload: string }
  | { form: 'json'; payload: string }
  | { form: 'src'; url: URL };
/** The OpenChart major this Studio reads. A test holds it to the installed engine's version. */
export const LINK_OPENCHART_MAJOR = 10;
/** The form a link's parameters carry. @throws {ChartLinkError} `empty`, `version` or `address`. */
export function readChartLink(parameters: string): ChartLink;

// packages/core/src/chart-link/payload.ts
export const MAX_LINK_BYTES = MAX_IMPORT_BYTES;
/** @throws {ChartLinkError} `base64`, `deflate`, `utf8` or `too-large`. */
export function decodeSpecPayload(payload: string): Promise<string>;
export function decodeJsonPayload(payload: string): string;
/** Reads a stream as UTF-8, cancelling past MAX_LINK_BYTES. Lets a stream's own error through for the caller to name. @throws {ChartLinkError} `utf8` or `too-large`. */
export function readLinkText(stream: ReadableStream<Uint8Array>): Promise<string>;

// packages/core/src/chart-link/linked-chart.ts
/** The new project a link's spec opens as. @throws {ChartLinkError} `json`, and what importing the same spec throws. */
export function linkedChart(text: string): StudioProject;

// apps/web/src/app/routes.ts
| { name: 'open'; parameters: string }   // everything after `#/open?`, undecoded

// apps/web/src/library/open-link.ts
export interface OpenedLink { project: StudioProject; host?: string }
/** The step a linked chart opens on: Chart type for a table, Annotate for a custom chart, else Refine. */
export function linkedChartRoute(project: StudioProject): EditorRoute;
export function openLink(parameters: string, options: { fetch: typeof fetch; signal: AbortSignal }): Promise<OpenedLink>;

// apps/web/src/library/link-source.ts
/** @throws {ChartLinkError} `address`, `network`, `timeout`, `status`, `utf8` or `too-large`. */
export function fetchLinkSource(url: URL, options: { fetch: typeof fetch; signal: AbortSignal }): Promise<{ text: string; host: string }>;

// apps/web/src/app/link-after-sign-in.ts
export const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';
export function resumeLinkAfterSignIn(target: Window): void;
```

`readLinkText` reads both the inflated payload and a response body, so the cap and the UTF-8 rule have one implementation.

Layout:

    packages/core/src/chart-link/
      errors.ts          the link failure type and its reasons
      read-link.ts       picks the form out of a link's parameters; pure
      payload.ts         decodes a payload to text under the size cap
      linked-chart.ts    turns a link's spec into a project, through import's own reader
    apps/web/src/library/
      OpenLinkScreen.tsx the #/open screen: opening, chart, failure
      open-link.ts       reads a link end to end and picks the step it opens on; the only caller of the core modules above
      SavedWhere.tsx     where this Studio keeps charts, moved out of ChartIntake
      link-source.ts     fetches a src address; the only network call for links
      use-start-chart.ts gains options for the step to open and replacing the address
    apps/web/src/app/
      routes.ts          parses and writes the route
      link-after-sign-in.ts  puts a link held across sign-in back in the address
    apps/api/src/pages/scripts.ts   the script that holds a link while someone signs in

The scaffold implements `errors.ts`, `readChartLink`, `decodeJsonPayload` and `linkedChart`, which are short and which the screen needs, so lane b can test real `json` links while lane a writes the compressed form. It also adds the route (parse, format and its cases in `routes.test.ts`), the `LibraryRoute` case and `RouteBoundary` key in `App.tsx`, stubs for the other modules above, the shared fixture vectors, and the rows in `docs/architecture.md` and `docs/test-map.md`. The route is checked before any `URLSearchParams` work in `parseAppRoute`, which would otherwise parse a megabyte payload and turn `+` into a space.

Fixture vectors live in `packages/core/test/fixtures/chart-links.json`: a document and its `spec` payload as made by the playground, by Node's zlib and by Python's zlib. They hold this codec to the playground's. The two are not shared as a package because core imports no site code, and the format is a published contract.

## Phases

### Phase 1: Open a chart that is in the link (MVP)

Demo: `bun run dev`, open `/#/open?json=…` and `/#/open?spec=…` from the playground docs with the prefix changed, see the chart, press Edit chart, change its title, reload, and find one chart in the library.
Test cases:
- `readChartLink`: `openchart` as 9, 10, 11, `x` and missing, before each form; each form alone; `spec` before `json` before `src`; an unknown parameter before and after a form; `json` holding a raw `&` and `=`; standard base64 with `+`, `/` and `=`; `spec=` empty; no parameters; `src` with its own encoded query; `src` with a raw `?`.
- `src` addresses refused: `http:`, `data:`, `javascript:`, `//host/x`, `/x`, `spec.json`, `https://user:pass@host/x`.
- `decodeSpecPayload`: every fixture vector; text with emoji and accents; each error reason, including a payload cut by one character and by half; a small payload that inflates past 5 MB stops at the cap.
- `decodeJsonPayload`: fully encoded; partly encoded; a bare `%` in "100%"; `%FF`; the output of `URLSearchParams` and of Python's `urlencode` with spaces and a real plus; a `+` in a value that starts with a raw `{` stays.
- `linkedChart`: a chart, a table and a map; not JSON; a CSV; a JSON number, array and null; a Studio project; a chart result; an unknown field; layers and a sankey; 20,001 rows; an unsafe `chrome.source.href`.
- Screen: the chart, its title, row count, credit and where the copy will be kept are shown and the library is unchanged; the width note shows in a narrow window; Edit chart creates one chart and replaces the history entry; a chart opens on Refine, a table on Chart type, and a waffle on Annotate after the screen says it has fewer settings; pressing it twice makes one chart; reload after creating stays on that chart; a second link in the same tab shows the second chart; leaving while it opens changes nothing; a table shows its excerpt and a map its type drawing.
- Screen failures: one per message in the error table that phase 1 can reach; a full library keeps the chart on screen and shows the store's message; a browser that keeps no charts shows the standing notice.
- The site root's forwarding script carries `/#/open?spec=…` whole.
- A 500,000-character link opens in Chromium, Firefox and WebKit.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-link/, apps/site/e2e/routes.spec.ts | contracts, packages/core/src/new-chart.ts | | opus | pending | | chart-link tests and typecheck pass |
| b | M | apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx, apps/web/src/library/open-link.ts, apps/web/src/library/use-start-chart.ts, apps/web/src/library/SavedWhere.tsx, apps/web/src/library/ChartIntake.tsx, e2e/open-link.spec.ts | contracts, apps/web/src/library/NewChartTopBar.tsx | | opus | pending | | screen tests and typecheck pass |

#### Lane a brief

- Goal: decode the compressed form under the size cap, and pin the whole link contract with tests, including the scaffold's modules.
- Interface: the four `packages/core/src/chart-link/` modules in the contracts. Pure: no `fetch`, no `window`. `DecompressionStream`, `Blob` and `TextDecoder` are available in browsers, Node and Bun.
- Behavior: write `decodeSpecPayload` and `readLinkText`, and correct the scaffold's modules where a test shows them wrong. `readChartLink` splits on `&` and the first `=` by hand and decodes only a `src` value; `spec` is passed on as written. A `json` value runs to the end of the string. `payload.ts` follows `site/src/scripts/playground/link-codec.ts` in the OpenChart repository, including base64 with or without padding and a leading byte-order mark. `linkedChart` parses JSON once, refuses anything but an object, refuses a Studio project (`format`) and a chart result (a nested `spec`) with the sentence in the error table, then uses `parseProject`. A spec that OpenChart validates and `supportedSpec` refuses throws `ProjectFormatError` with the "single charts, tables and maps" sentence. The forwarding case goes beside the two in `routes.spec.ts`.
- Entry points: none exist today. `newChartFromText` keeps its behavior and signature.
- Invalid inputs: every one in the `readChartLink`, decode and `linkedChart` test cases, each with the reason and sentence in the error table.
- Mutations: use `URLSearchParams` for `spec`; check the size after inflating everything; let a Studio project through `linkedChart`; read `src` before `spec`; ignore `openchart`.
- Decisions already made: the 5 MB cap is `MAX_IMPORT_BYTES`; no encoder in product code, tests use Node's zlib.
- Out of scope: fetching, UI, an encoder, new import formats.
- Done when: `bun run test -- packages/core/src/chart-link` and `bun run typecheck` pass.
- Review: `lane`, because this is a public contract other platforms will build links to.

#### Lane b brief

- Goal: the `#/open` screen, from arriving at a link to editing the new chart.
- Interface: `openLink` and `OpenLinkScreen({ parameters })`. `useStartChart`'s `start` options gain `open?: EditorRoute` (default the Data step) and `replace?: boolean`. Tests use `json` links. `spec` links work once lane a merges, and the landing check opens one. `src` links reach `fetchLinkSource`'s stub, and no test covers them until phase 2.
- Behavior: opening shows `StudioActivity`; ready shows the title as the heading, the preview, "<n> rows", the reader credit, `SavedWhere` and `EditorWidthNote`. For a custom chart it adds one sentence: "Studio can add notes and change the size of this kind of chart, but has no settings for its marks." One primary button, "Edit chart", and a secondary link to the library. The preview is `thumbnailFor` in an `<img>` through `svgDataUrl`, with the type drawing when there is none (a chart passes a 720 by 450 size; a table passes none, since a size turns table previews off). A failure shows a `Notice` with the message. Creation goes through `useStartChart`, so its lock, filing and failure text apply; with `replace` it uses `location.replace`.
- Entry points: arriving with the link, a `hashchange` to another link while the screen is mounted (the scaffold keys it by `parameters`), unmounting mid-read (abort and ignore the result), and the four existing callers of `start`, whose behavior does not change.
- Invalid inputs: every failure in the error table reachable without `src`; an unexpected error shows the fixed sentence and is logged without the link's text.
- Mutations: create on arrival; assign `location.hash` instead of replacing; drop the abort on unmount; let the default step change for existing callers.
- Decisions already made: follow `DESIGN.md`; `SavedWhere` is moved out of `ChartIntake` unchanged, not copied; the Playwright spec holds the length test, with `json` links so it does not wait on lane a.
- Out of scope: choosing a project, editing on this screen, remembering that a link was opened before.
- Done when: `bun run test -- apps/web/src/library/OpenLinkScreen.browser.test.tsx`, the existing intake tests, `e2e/open-link.spec.ts` and `bun run typecheck` pass.

### Phase 2: Fetched charts, sign-in and the public contract

Demo: open a link whose `src` is a spec on `raw.githubusercontent.com`. On a local accounts server, sign out, open a `spec` link, sign in and see the chart. Read the docs page and run its three recipes.
Depends on: phase 1
Test cases:
- `fetchLinkSource`: success; the request's credentials, referrer policy and signal; 404 and 500; a rejected fetch; a body that stalls past the timeout; a body past 5 MB with a false `Content-Length`; a connection dropped partway; a redirect to another host, which is the one named; a redirect to `http:`; a response that is HTML.
- The screen names the host while it reads and after; Try again repeats the request and can succeed; leaving aborts it.
- A member who is already signed in follows a link from another origin and gets the chart without signing in again. The test clicks a link on a second origin, since `page.goto` sends Strict cookies and would hide the fault.
- A `spec` link of 500,000 characters survives password sign-in, a wrong password then a right one, organization sign-in, and token sign-in; no request, redirect or cookie carries it.
- A chart link (`#/chart/<id>`) still survives sign-in as it does today.
- A link held for sign-in is used once, is dropped when the person lands on another chart, and gives the `empty` message when session storage is denied or full.
- The three recipes and every example link on the docs page decode to the page's example spec and carry `openchart=10`. The page's list of fully editable marks matches the ones `deriveType` names.
- Playwright, on the built editor at its nested base: a `spec` link through to an edited, reloaded chart under the production CSP; the same after signing in.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/library/link-source.ts, apps/web/src/library/link-source.test.ts, apps/web/src/library/open-link.ts, apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx | contracts, packages/core/src/chart-link/payload.ts | | opus | pending | | src tests pass |
| b | M | apps/api/src/pages/scripts.ts, apps/api/src/pages/credentials.ts, apps/api/src/sign-in.ts, apps/api/src/guards.ts, apps/api/tests/pages/sign-in.test.ts, apps/api/tests/pages/organization-sign-in.test.ts, apps/api/tests/pages/oidc-flow.test.ts, apps/api/tests/pages/fixtures.ts, apps/api/tests/public-mode/public-mode.test-support.ts, apps/web/src/app/link-after-sign-in.ts, apps/web/src/app/link-after-sign-in.browser.test.ts, apps/web/src/main.tsx, e2e/open-link-sign-in.spec.ts | contracts, apps/web/src/app/preload-reload.ts | | opus | pending | | sign-in tests and the Playwright spec pass |
| c | S | apps/site/src/content/docs/share/open-from-a-link.mdx, apps/site/tests/docs/chart-link-recipes.test.ts, apps/site/tests/docs/docs-guides.test.ts, apps/site/tests/build/build.test-support.ts | contracts | | sonnet | pending | | recipe tests and check:site pass |

Lane b's approach: the sign-in pages' script writes a hash that starts with `#/open?` to `sessionStorage`, because `next` travels in a form body, a `Location` header and the organization sign-in state. It sets `next` to `#/open`, so someone whose browser refuses storage is told to open the link again. When Studio starts with an empty hash, `#/` or `#/open`, `resumeLinkAfterSignIn` takes the held link and puts it in the address before the first render. This works the same for passwords, organization sign-in and the public token page, which drops every hash today. Session storage stays in the tab and origin.

The session cookie is `SameSite=Strict` (`accounts/auth.ts`), so a signed-in member who clicks a link on another site reaches `/sign-in` as if signed out. After holding the link, the script does one `location.replace` to the editor's root. That navigation starts on Studio's own origin, so it carries the cookie, as `pages/landing.ts` already relies on. Someone who really is signed out comes back to `/sign-in` with no hash, so the script does nothing and the form shows. The local `--token` cookie in `guards.ts` is Strict too, and its refusal page has no script, so it becomes `Lax`, as the public token cookie is. Writes there need the token header, not the cookie.

(Full briefs for phase 2 are written while phase 1 runs.)

## Release order

Phase 2 is merged, pushed and live on studio.steamfield.io before OpenData switches its links. The check is one real OpenData Ask link opened against production Studio. Self-hosted and local installs get the route with their next release; an older install opens its library for an `#/open` link, which is what it does with any address it does not know.

## Log

- 2026-12-25, plan critique (`devils-advocate`, two reviews: the contract, and what people experience). Every finding checked against the code and applied. The ones that changed the format: `openchart` from the first release, plain specs only, handling for `+` and an unencoded `src`, and a supported length.

## Follow-ups

- Copy a link to a Studio chart, when Studio needs one. This is when to decide whether links carry projects, and which fields.
- CSV documents in links, with a parameter that says so.
- A `#/chart/<id>` link clicked on another site also sends a signed-in member to the sign-in page. The same script could hold any hash.
- A small npm package for building links, if a second platform copies the recipe.
