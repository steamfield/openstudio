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
<studio>/#/open?spec=<payload>
<studio>/#/open?src=<https URL>
<studio>/#/open?json=<percent-encoded JSON>
```

`<studio>` is the address the editor opens at: `https://studio.steamfield.io/app` for the hosted one, or the origin of a self-hosted or local install.

| Form | Value | Use it for |
| --- | --- | --- |
| `spec` | The document's JSON as UTF-8, raw deflate, base64url. The same bytes as the OpenChart playground's `#spec=` | Tools. The default |
| `src` | An absolute `https:` address of a JSON document the browser can read across origins | Large data, stored charts, and openers that cut long addresses |
| `json` | `encodeURIComponent(JSON)`. Everything after `json=` is the document, so it comes last | Links written by hand or by a language model |

The document is one of the three JSON documents Studio's paste and file import already read: an OpenChart spec with its rows, a Studio project, or an OpenData chart result. CSV is not a link document yet.

When a link has more than one form, Studio reads `spec`, then `json`, then `src`. It ignores parameters it does not know, so new ones can be added without breaking old Studios.

A link has no version. Studio reads the spec as OpenChart 10 or earlier, with the repairs it makes on import. When Studio adopts an OpenChart major that changes what a valid spec means, it adds an `openchart=<major>` parameter, and a link without one keeps the reading it has today.

### Why both forms

A chart in the address needs no storage, no account, no expiry and no CORS, and the data never reaches a server, because browsers do not send the fragment. Measured on OpenData's 42 recorded Ask charts, `spec` payloads run 554 to 1,720 characters. A made-up scatter with random values takes 1,408 characters at 24 rows, 5,354 at 120 and 40,067 at 1,000.

Length is the limit. Browsers accept far more than these, but some openers do not: Electron documents a 2,081-character maximum for `shell.openExternal` on Windows, and chat and mail apps cut long links. `src` covers those cases. It also covers the stored-id design OpenData uses today, without putting any platform's ids or API into Studio: the platform stores the chart however it likes and links to the address that returns it. A Studio-hosted store was rejected, since the hosted demo would then hold strangers' data, and self-hosted and local installs would each need their own.

### In scope

- The `#/open` route on hosted, self-hosted and local Studio, with all three forms.
- A screen that shows the chart and creates it only when the person presses the button.
- A typed, readable refusal for every way a link can fail.
- Links that survive sign-in on a server with accounts or an access token.
- A public docs page with the contract, limits, and tested JavaScript, Node and Python recipes.

### Out of scope

- Studio making links to its own charts (a Share link).
- CSV or workbook links, a target project, a starting step or tab, and theme parameters.
- Saving an edited chart back to the platform it came from.
- Live data. `src` is read once, when the link opens. Plan 14 owns refresh.
- An npm package for building links, and a badge image for other sites.
- `http:` sources, same-origin paths and sources that need credentials.

### Assumptions

- Opening a link never writes to the library. On a server with accounts, a write on arrival would let any page add charts to a member's library. In the browser, every reload would add a copy.
- The person gets their own copy. Following the same link twice and pressing the button twice makes two charts.
- The new chart opens on Visualize, Refine, as a library chart does. The Data step is where an import with columns to check opens, and a linked chart is already drawn.
- A chart result marked truncated is refused, as it is on paste. A platform that wants to hand over a sample sends the plain spec with the rows it drew.
- A spec keeps the look it carries. Studio does not add the author's default theme, as with a pasted spec.

### Error model

`ChartLinkError` (in `packages/core/src/chart-link/errors.ts`) covers the link itself and its message is shown as written. Its `reason` is for branching: `empty`, `base64`, `deflate`, `utf8`, `too-large`, `json`, `address`, `network`, `timeout`, `status`. A document that decodes but is not usable throws what import throws today: `ProjectFormatError`, `ImportRefusedError`, `NewerProjectError` or `ProjectUpgradeError`. Anything else shows the fixed sentence "Something went wrong while opening this link." and is logged with its cause.

| What happened | The person sees |
| --- | --- |
| No form in the link, or an empty value | "This link has no chart in it. Go back to where you found it and open it again." |
| `spec` is cut or altered | "This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again." |
| Inflates or downloads past 5 MB | "This link's chart is larger than 5 MB, the most Studio opens from a link." |
| Decodes to text that is not JSON | "This link does not hold a chart in JSON." |
| `src` is not an absolute `https:` address, or carries a user name or password | "Studio opens charts only from https addresses without a user name or password." |
| Fetch rejected (offline, DNS or no CORS header, which a browser reports alike) | "Studio could not read the chart from <host>. The site may be offline, or may not allow other sites to read this file." with Try again |
| No answer in 10 seconds | "<host> did not answer within 10 seconds." with Try again |
| Status outside 200 to 299 | "<host> answered <status> instead of the chart. The link may have expired." with Try again |
| Valid OpenChart that Studio does not edit (layers, sankey, graph) | "Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic." |
| Invalid spec, too many rows, newer project | The import message as it is today |
| The library cannot save | The message `useStartChart` gives today, on the same screen, with the chart still shown |

Every failure screen has a link to the library. None leaves a blank page or falls back to another chart.

### Security and privacy

- The payload is untrusted. It is decoded under a size cap that stops inflating at the limit, then goes through the same validation as an import. OpenChart refuses unsafe `href` and image addresses in validation.
- The preview is the static SVG thumbnail in an `<img>`, so nothing in a linked spec runs, loads or links before the person presses the button.
- `src` is fetched with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`. The host sees the reader's address, as with any link. The screen names the host.
- No part of a link is logged, sent to an API or put in analytics. The site's script that forwards `/#/…` to `/app/#/…` runs before analytics loads, and the site's analytics already drops fragments.
- After the chart is created the address is replaced, so the payload leaves the address bar and that history entry.

## Contracts (scaffold commit)

```ts
// packages/core/src/chart-link/errors.ts
export type ChartLinkReason =
  | 'empty' | 'base64' | 'deflate' | 'utf8' | 'too-large' | 'json'
  | 'address' | 'network' | 'timeout' | 'status';
export class ChartLinkError extends Error {
  constructor(readonly reason: ChartLinkReason, message: string, options?: ErrorOptions);
}

// packages/core/src/chart-link/read-link.ts
export type ChartLink =
  | { form: 'spec'; payload: string }
  | { form: 'json'; payload: string }
  | { form: 'src'; url: URL };
/** The form a link's parameters carry. @throws {ChartLinkError} `empty` or `address`. */
export function readChartLink(parameters: string): ChartLink;

// packages/core/src/chart-link/payload.ts
export const MAX_LINK_BYTES = MAX_IMPORT_BYTES;
/** @throws {ChartLinkError} `base64`, `deflate`, `utf8` or `too-large`. */
export function decodeSpecPayload(payload: string): Promise<string>;
export function decodeJsonPayload(payload: string): string;
/** Reads a stream as UTF-8, cancelling past MAX_LINK_BYTES. @throws {ChartLinkError} `utf8` or `too-large`. */
export function readLinkText(stream: ReadableStream<Uint8Array>): Promise<string>;

// packages/core/src/chart-link/linked-chart.ts
export interface LinkedChart { project: StudioProject; snapshot?: ChartSnapshot }
/** @throws {ChartLinkError} `json`, and every error an import of the same text throws. */
export function linkedChart(text: string): LinkedChart;

// apps/web/src/app/routes.ts
| { name: 'open'; parameters: string }   // everything after `#/open?`, undecoded

// apps/web/src/library/open-link.ts
export interface OpenedLink extends LinkedChart { host?: string }
export function openLink(parameters: string, options: { fetch: typeof fetch; signal: AbortSignal }): Promise<OpenedLink>;

// apps/web/src/library/link-source.ts
/** @throws {ChartLinkError} `network`, `timeout`, `status`, `utf8` or `too-large`. */
export function fetchLinkSource(url: URL, options: { fetch: typeof fetch; signal: AbortSignal }): Promise<string>;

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
      linked-chart.ts    turns a link's text into a project, through import's own readers
    apps/web/src/library/
      OpenLinkScreen.tsx the #/open screen: opening, chart, failure
      open-link.ts       reads a link end to end; the only caller of the core modules above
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
- `readChartLink`: each form alone; `spec` before `json` before `src`; an unknown parameter before and after a form; `json` holding a raw `&` and `=`; standard base64 with `+`, `/` and `=`; `spec=` empty; no parameters; `src` with its own encoded query.
- `src` addresses refused: `http:`, `data:`, `javascript:`, `//host/x`, `/x`, `spec.json`, `https://user:pass@host/x`.
- `decodeSpecPayload`: every fixture vector; text with emoji and accents; each error reason, including a payload cut by one character and by half; a small payload that inflates past 5 MB stops at the cap.
- `decodeJsonPayload`: fully encoded; partly encoded; a bare `%` in "100%"; `%FF`.
- `linkedChart`: a spec, a v1 and a v5 project, a chart result, a truncated chart result, a table, a map; not JSON; a CSV; a JSON number, array and null; an unknown field; layers and a sankey; 20,001 rows; a newer project; an unsafe `chrome.source.href`.
- Screen: the chart, its title, row count and credit are shown and the library is unchanged; Edit chart creates one chart, opens Visualize, and replaces the history entry; pressing it twice makes one chart; reload after creating stays on that chart; a second link in the same tab shows the second chart; leaving while it opens changes nothing; a table and a map show their type drawing or excerpt; a chart result shows its datasets and completeness.
- Screen failures: one per message in the error table that phase 1 can reach; a full library keeps the chart on screen and shows the store's message; a browser that keeps no charts shows the standing notice.
- The site root's forwarding script carries `/#/open?spec=…` whole.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-link/ | contracts, packages/core/src/new-chart.ts | | opus | pending | | chart-link tests and typecheck pass |
| b | M | apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx, apps/web/src/library/open-link.ts, apps/web/src/library/use-start-chart.ts, apps/web/src/shared/SnapshotReview.tsx | contracts, apps/web/src/library/ChartIntake.tsx | | opus | pending | | screen tests and typecheck pass |

#### Lane a brief

- Goal: decode the compressed form under the size cap, and pin the whole link contract with tests, including the scaffold's modules.
- Interface: the four `packages/core/src/chart-link/` modules in the contracts. Pure: no `fetch`, no `window`. `DecompressionStream`, `Blob` and `TextDecoder` are available in browsers, Node and Bun.
- Behavior: write `decodeSpecPayload` and `readLinkText`, and correct the scaffold's modules where a test shows them wrong. `readChartLink` splits on `&` and the first `=` by hand and decodes only a `src` value; `spec` is passed on as written. A `json` value runs to the end of the string. `payload.ts` follows `site/src/scripts/playground/link-codec.ts` in the OpenChart repository, including base64 with or without padding and a leading byte-order mark. `linkedChart` parses JSON once to tell "not JSON" from "not a chart", then uses `chartSnapshot` and `parseProject` in the order `newChartFromText` does; it never reads delimited text. A document that OpenChart validates and `supportedSpec` refuses throws `ProjectFormatError` with the "single charts, tables and maps" sentence.
- Entry points: none exist today. `newChartFromText` keeps its behavior and signature.
- Invalid inputs: every one in the `readChartLink`, decode and `linkedChart` test cases, each with the reason and sentence in the error table.
- Mutations: use `URLSearchParams` for `spec`; check the size after inflating everything; let a CSV through `linkedChart`; read `src` before `spec`.
- Decisions already made: the 5 MB cap is `MAX_IMPORT_BYTES`; no encoder in product code, tests use Node's zlib.
- Out of scope: fetching, UI, an encoder, new import formats.
- Done when: `bun run test -- packages/core/src/chart-link` and `bun run typecheck` pass.
- Review: `lane`, because this is a public contract other platforms will build links to.

#### Lane b brief

- Goal: the `#/open` screen, from arriving at a link to editing the new chart.
- Interface: `openLink` and `OpenLinkScreen({ parameters })`. `useStartChart`'s `start` options gain `open?: EditorRoute` (default the Data step) and `replace?: boolean`. Tests use `json` links. `spec` links work once lane a merges, and the landing check opens one. `src` links reach `fetchLinkSource`'s stub, and no test covers them until phase 2.
- Behavior: opening shows `StudioActivity`; ready shows the title as the heading, the preview, "<n> rows", the reader credit, and for a chart result the details `SnapshotReview` shows. One primary button, "Edit chart", and a secondary link to the library. The preview is `thumbnailFor` in an `<img>` through `svgDataUrl`, with the type drawing when there is none (a chart passes a 720 by 450 size; a table passes none, since a size turns table previews off). A failure shows a `Notice` with the message. Creation goes through `useStartChart`, so its lock, filing and failure text apply; with `replace` it uses `location.replace`.
- Entry points: arriving with the link, a `hashchange` to another link while the screen is mounted (the scaffold keys it by `parameters`), unmounting mid-read (abort and ignore the result), and the four existing callers of `start`, whose behavior does not change.
- Invalid inputs: every failure in the error table reachable without `src`; an unexpected error shows the fixed sentence and is logged without the link's text.
- Mutations: create on arrival; assign `location.hash` instead of replacing; drop the abort on unmount; let the default step change for existing callers.
- Decisions already made: follow `DESIGN.md`; `SnapshotReview.tsx` exports its details component rather than being copied.
- Out of scope: choosing a project, editing on this screen, remembering that a link was opened before.
- Done when: `bun run test -- apps/web/src/library/OpenLinkScreen.browser.test.tsx`, the existing intake and snapshot tests, and `bun run typecheck` pass.

### Phase 2: Fetched charts, sign-in and the public contract

Demo: open a link whose `src` is a spec on `raw.githubusercontent.com`. On a local accounts server, sign out, open a `spec` link, sign in and see the chart. Read the docs page and run its three recipes.
Depends on: phase 1
Test cases:
- `fetchLinkSource`: success; the request's credentials, referrer policy and signal; 404 and 500; a rejected fetch; a body that stalls past the timeout; a body past 5 MB with a false `Content-Length`; a response that is HTML.
- The screen names the host while it reads and after; Try again repeats the request and can succeed; leaving aborts it.
- A `spec` link of 100,000 characters survives password sign-in, a wrong password then a right one, organization sign-in, and token sign-in; no request, redirect or cookie carries it.
- A chart link (`#/chart/<id>`) still survives sign-in as it does today.
- A link held for sign-in is used once, is dropped when the person lands on another chart, and is dropped without error when session storage is denied or full, with the `empty` message.
- The three recipes and every example link on the docs page decode to the page's example spec.
- Playwright, on the built editor at its nested base: a `spec` link through to an edited, reloaded chart under the production CSP; the same after signing in.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/library/link-source.ts, apps/web/src/library/link-source.test.ts, apps/web/src/library/open-link.ts, apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx | contracts, packages/core/src/chart-link/payload.ts | | opus | pending | | src tests pass |
| b | M | apps/api/src/pages/scripts.ts, apps/api/src/pages/credentials.ts, apps/api/src/sign-in.ts, apps/api/tests/pages/sign-in.test.ts, apps/api/tests/pages/organization-sign-in.test.ts, apps/web/src/app/link-after-sign-in.ts, apps/web/src/app/link-after-sign-in.browser.test.ts, apps/web/src/main.tsx, e2e/open-link.spec.ts | contracts, apps/web/src/app/preload-reload.ts | | opus | pending | | sign-in tests and the Playwright spec pass |
| c | S | apps/site/src/content/docs/share/open-from-a-link.mdx, apps/site/tests/chart-link-recipes.test.ts | contracts | | sonnet | pending | | recipe tests and check:site pass |

Lane b's approach: the sign-in pages' script writes a hash that starts with `#/open?` to `sessionStorage` and leaves `next` alone, because `next` travels in a form body, a `Location` header and the organization sign-in state. When Studio starts with an empty hash or `#/`, `resumeLinkAfterSignIn` takes the held link and puts it in the address before the first render. This works the same for passwords, organization sign-in and the token page, which drops every hash today. Session storage stays in the tab and origin.

(Full briefs for phase 2 are written while phase 1 runs.)

## Release order

Phase 2 is merged, pushed and live on studio.steamfield.io before OpenData switches its links. The check is one real OpenData Ask link opened against production Studio. Self-hosted and local installs get the route with their next release; an older install opens its library for an `#/open` link, which is what it does with any address it does not know.

## Log

## Follow-ups

- Copy a link to a Studio chart, using this format, when Studio needs one.
- CSV documents in links, with a parameter that says so.
- A small npm package for building links, if a second platform copies the recipe.
