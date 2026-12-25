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
<studio>/#/open?openchart=10&json=<percent-encoded JSON>
```

`<studio>` is the address the editor opens at: `https://studio.steamfield.io/app` for the hosted one, or the origin of a self-hosted or local install.

| Form | Value | Use it for |
| --- | --- | --- |
| `spec` | The spec's JSON as UTF-8, raw deflate, base64url. The same bytes as the OpenChart playground's `#spec=` | Tools. The default |
| `json` | `encodeURIComponent(JSON)`. Everything after `json=` is the spec, so it comes last | Links written by hand or by a language model |

The spec is one OpenChart spec with its rows in `data`. Links carry nothing else in this release: no Studio project, chart result or CSV. A project can hold things the reader would not see before accepting it, such as a source address and query shown under Studio's own OpenData label, columns chosen for publishing, and a reference to one of the reader's themes. Accepting more later is easy. Taking something away would break published links.

`openchart` is the OpenChart major version the spec was written for. Studio reads it first and refuses a version newer than its own with a message that says to update Studio, rather than misreading the chart. Without it, the spec is read as version 10 or earlier, with the repairs import makes. It is in the first release because an install that did not know the parameter would ignore it, and those installs stay around.

When a link has more than one form, Studio reads `spec`, then `json`. It ignores parameters it does not know.

One mistake is common enough to handle. `URLSearchParams` and Python's `urlencode` write a space as `+`, so when a `json` value starts with `%7B`, or with escaped whitespace or a byte-order mark before it, `+` is read as a space. A real plus is `%2B` in that encoding.

A link may be up to 500,000 characters. That is the supported length, tested in Chromium, Firefox and WebKit, and the docs say so.

### Why the chart goes in the link

A chart in the address needs no storage, no account, no expiry and no CORS, and the data never reaches a server, because browsers do not send the fragment. Measured on OpenData's 42 recorded Ask charts, `spec` payloads run 554 to 1,720 characters. A made-up scatter with random values takes 1,408 characters at 24 rows, 5,354 at 120 and 40,067 at 1,000.

Length is the limit. Browsers take links far longer than these, but some openers do not: Electron documents a 2,081-character maximum for `shell.openExternal` on Windows, and chat and mail apps cut long links. A platform whose links go through one of those offers a way to copy the link instead, as OpenData's MCP App does.

A third form, `src`, would carry the address of a stored chart for Studio to fetch. It is deferred until a platform has charts that do not fit in a link, because none does today and it would let any link name an address for the reader's browser to request. Adding it later breaks no published link. The rules it has to follow are under Follow-ups. A Studio-hosted store was rejected, since the hosted demo would then hold strangers' data, and self-hosted and local installs would each need their own.

### In scope

- The `#/open` route on hosted, self-hosted and local Studio, with both forms.
- A screen that shows the chart and creates it only when the person presses the button.
- A typed, readable refusal for every way a link can fail.
- Links that survive sign-in on a server with accounts or an access token.
- A public docs page with the contract, limits, the chart types Studio can fully edit, and tested JavaScript, Node and Python recipes.

### Out of scope

- Studio making links to its own charts (a Share link).
- Studio projects, OpenData chart results, CSV and workbooks in links, a target project, a starting step or tab, and theme parameters.
- Saving an edited chart back to the platform it came from.
- Fetching a chart from an address (`src`), and live data. Plan 14 owns refresh.
- An npm package for building links, and a badge image for other sites.

### Assumptions

- Opening a link never writes to the library. On a server with accounts, a write on arrival would let any page add charts to a member's library. In the browser, every reload would add a copy.
- The person gets their own copy. Following the same link twice and pressing the button twice makes two charts.
- A linked chart or map opens on Visualize, Refine. A table opens on Chart type, where the suggestions and gallery are, because the person often came with a query result to chart. A chart Studio files as custom opens on Annotate, because Refine has no settings for it.
- A spec keeps the look it carries. Studio does not add the author's default theme, as with a pasted spec. Dark mode and size outside the spec do not travel.

### Error model

`ChartLinkError` (in `packages/core/src/chart-link/errors.ts`) covers the link itself and its message is shown as written. Its `reason` is for branching: `empty`, `base64`, `deflate`, `utf8`, `too-large`, `json`, `version`. A spec that decodes but is not usable throws what import throws today: `ProjectFormatError` or `ImportRefusedError`. Anything else shows the fixed sentence "Something went wrong while opening this link." and is logged with its cause.

| What happened | The person sees |
| --- | --- |
| No form in the link, or an empty value | "This link has no chart in it. Go back to where you found it and open it again." |
| `spec` is cut or altered | "This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again." |
| Inflates or decodes past 5 MB | "This link's chart is larger than 5 MB, the most Studio opens from a link." |
| Decodes to text that is not a JSON object | "This link does not hold a chart in JSON." |
| `openchart` is newer than this Studio, or not a whole number | "This chart was made for a newer OpenChart than this Studio reads. Update Studio, or open the link in the hosted one." |
| The JSON is a Studio project or a chart result | "Links hold a single OpenChart spec. Import this file from New chart instead." |
| Valid OpenChart that Studio does not edit (layers, sankey, graph) | "Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic." |
| Invalid spec, or too many rows | The import message as it is today |
| The library cannot save | The message `useStartChart` gives today, on the same screen, with the chart still shown |

Every failure screen has a link to the library. None leaves a blank page or falls back to another chart.

### Security and privacy

- The payload is untrusted. It is decoded under a size cap that stops inflating at the limit, then goes through the same validation as an import. OpenChart refuses unsafe `href` and image addresses in validation.
- The preview is the static SVG thumbnail in an `<img>`, so nothing in a linked spec runs, loads or links before the person presses the button.
- Opening a link requests nothing beyond Studio itself. The chart comes only from the link. After the person presses the button, pictures a spec names, such as a table's image column, load in the editor as they do for any imported chart.
- No part of a link is logged, sent to an API or put in analytics. The site's script that forwards `/#/…` to `/app/#/…` runs before analytics loads, and the site's analytics already drops fragments.
- After the chart is created the address is replaced, so the payload leaves the address bar and that history entry.

## Contracts (scaffold commit)

```ts
// packages/core/src/chart-link/errors.ts
export type ChartLinkReason =
  | 'empty' | 'base64' | 'deflate' | 'utf8' | 'too-large' | 'json' | 'version';
export class ChartLinkError extends Error {
  constructor(readonly reason: ChartLinkReason, message: string, options?: ErrorOptions);
}

// packages/core/src/chart-link/read-link.ts
export interface ChartLink { form: 'spec' | 'json'; payload: string }
/** The OpenChart major this Studio reads. A test holds it to the installed engine's version. */
export const LINK_OPENCHART_MAJOR = 10;
/** The form a link's parameters carry. @throws {ChartLinkError} `empty` or `version`. */
export function readChartLink(parameters: string): ChartLink;

// packages/core/src/chart-link/payload.ts
export const MAX_LINK_BYTES = MAX_IMPORT_BYTES;
/** Stops inflating at MAX_LINK_BYTES. @throws {ChartLinkError} `base64`, `deflate`, `utf8` or `too-large`. */
export function decodeSpecPayload(payload: string): Promise<string>;
export function decodeJsonPayload(payload: string): string;

// packages/core/src/chart-link/linked-chart.ts
/** The new project a link's spec opens as. @throws {ChartLinkError} `json`, and what importing the same spec throws. */
export function linkedChart(text: string): StudioProject;

// apps/web/src/app/routes.ts
| { name: 'open'; parameters: string }   // everything after `#/open?`, undecoded

// apps/web/src/library/open-link.ts
/** The step a linked chart opens on: Chart type for a table, Annotate for a custom chart, else Refine. */
export function linkedChartRoute(project: StudioProject): EditorRoute;
/** @throws {ChartLinkError}, and what importing the same spec throws. */
export function openLink(parameters: string): Promise<StudioProject>;

// apps/web/src/app/link-after-sign-in.ts
export const LINK_AFTER_SIGN_IN = 'openstudio:link-after-sign-in';
export function resumeLinkAfterSignIn(target: Window): void;
```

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
      use-start-chart.ts gains options for the step to open and replacing the address
    apps/web/src/app/
      routes.ts          parses and writes the route
      link-after-sign-in.ts  puts a link held across sign-in back in the address
    apps/api/src/pages/scripts.ts   the script that holds a link while someone signs in

The scaffold implements `errors.ts`, `readChartLink`, `decodeJsonPayload` and `linkedChart`, which are short and which the screen needs, so lane b can test real `json` links while lane a writes the compressed form. It also adds the route (parse, format and its cases in `routes.test.ts`), the `LibraryRoute` case and `RouteBoundary` key in `App.tsx`, stubs for the other modules above, the shared fixture vectors, and the rows in `docs/architecture.md` and `docs/test-map.md`. The route is checked before any `URLSearchParams` work in `parseAppRoute`, which would otherwise parse a megabyte payload and turn `+` into a space.

Fixture vectors live in `packages/core/test/fixtures/chart-links.json`: a document and its `spec` payload as made by the playground, by Node's zlib and by Python's zlib. They hold this codec to the playground's. The two are not shared as a package because core imports no site code, and the format is a published contract.

## Phases

### Phase 1: Open a chart that is in the link (MVP)

Scaffold: 1e5abeaa362752ee10dcd39e85d4476a5262749a
Tag: 33-chart-links-phase-1
Demo: `bun run dev`, open `/#/open?json=…` and `/#/open?spec=…` from the playground docs with the prefix changed, see the chart, press Edit chart, change its title, reload, and find one chart in the library.
Test cases:
- `readChartLink`: `openchart` as 9, 10, 11, `x` and missing, before each form; each form alone; `spec` before `json`; an unknown parameter before and after a form; `json` holding a raw `&` and `=`; standard base64 with `+`, `/` and `=`; `spec=` empty; no parameters; only parameters it does not know.
- `decodeSpecPayload`: every fixture vector; text with emoji and accents; each error reason, including a payload cut by one character and by half; a small payload that inflates past 5 MB stops at the cap.
- `decodeJsonPayload`: fully encoded; partly encoded; a bare `%` in "100%"; `%FF`; the output of `URLSearchParams` and of Python's `urlencode` with spaces and a real plus; a `+` in a value that starts with a raw `{` stays.
- `linkedChart`: a chart, a table and a map; not JSON; a CSV; a JSON number, array and null; a Studio project; a chart result; an unknown field; layers and a sankey; 20,001 rows; an unsafe `chrome.source.href`.
- Screen: the chart, its title, row count, credit and where the copy will be kept are shown and the library is unchanged; the width note shows in a narrow window; Edit chart creates one chart and replaces the history entry; a chart opens on Refine, a table on Chart type, and a waffle on Annotate after the screen says it has fewer settings; pressing it twice makes one chart; reload after creating stays on that chart; a second link in the same tab shows the second chart; leaving while it opens changes nothing; a table shows its excerpt and a map its type drawing.
- Screen failures: one per message in the error table; a full library keeps the chart on screen and shows the store's message; a browser that keeps no charts shows the standing notice.
- The site root's forwarding script carries `/#/open?spec=…` whole.
- A 500,000-character link opens in Chromium, Firefox and WebKit.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-link/, apps/site/e2e/routes.spec.ts | contracts, packages/core/src/new-chart.ts | | opus | merged | deliver/chart-links-1a | chart-link tests and typecheck pass |
| b | M | apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx, apps/web/src/library/open-link.ts, apps/web/src/library/use-start-chart.ts, apps/web/src/library/SavedWhere.tsx, apps/web/src/library/ChartIntake.tsx, e2e/open-link.spec.ts | contracts, apps/web/src/library/NewChartTopBar.tsx | | opus | merged | deliver/chart-links-1b | screen tests and typecheck pass |

#### Lane a brief

- Goal: decode the compressed form under the size cap, and pin the whole link contract with tests, including the scaffold's modules.
- Interface: the four `packages/core/src/chart-link/` modules in the contracts. Pure: no `fetch`, no `window`. `DecompressionStream`, `Blob` and `TextDecoder` are available in browsers, Node and Bun.
- Behavior: write `decodeSpecPayload`, and correct the scaffold's modules where a test shows them wrong. `readChartLink` splits on `&` and the first `=` by hand and passes `spec` on as written. A `json` value runs to the end of the string. `payload.ts` follows `site/src/scripts/playground/link-codec.ts` in the OpenChart repository, including base64 with or without padding and a leading byte-order mark. `linkedChart` parses JSON once, refuses anything but an object, refuses a Studio project (`format`) and a chart result (a nested `spec`) with the sentence in the error table, then uses `parseProject`. A spec that OpenChart validates and `supportedSpec` refuses throws `ProjectFormatError` with the "single charts, tables and maps" sentence. The forwarding case goes beside the two in `routes.spec.ts`.
- Entry points: none exist today. `newChartFromText` keeps its behavior and signature.
- Invalid inputs: every one in the `readChartLink`, decode and `linkedChart` test cases, each with the reason and sentence in the error table.
- Mutations: use `URLSearchParams` for `spec`; check the size after inflating everything; let a Studio project through `linkedChart`; read `json` before `spec`; ignore `openchart`.
- Decisions already made: the 5 MB cap is `MAX_IMPORT_BYTES`; no encoder in product code, tests use Node's zlib.
- Out of scope: UI, an encoder, new import formats.
- Done when: `bun run test -- packages/core/src/chart-link` and `bun run typecheck` pass.
- Review: `lane`, because this is a public contract other platforms will build links to.

#### Lane b brief

- Goal: the `#/open` screen, from arriving at a link to editing the new chart.
- Interface: `openLink` and `OpenLinkScreen({ parameters })`. `useStartChart`'s `start` options gain `open?: EditorRoute` (default the Data step) and `replace?: boolean`. Tests use `json` links. `spec` links work once lane a merges, and the landing check opens one.
- Behavior: opening shows `StudioActivity`; ready shows the title as the heading, the preview, "<n> rows", the reader credit, `SavedWhere` and `EditorWidthNote`. For a custom chart it adds one sentence: "Studio can add notes and change the size of this kind of chart, but has no settings for its marks." One primary button, "Edit chart", and a secondary link to the library. The preview is `thumbnailFor` in an `<img>` through `svgDataUrl`, with the type drawing when there is none (a chart passes a 720 by 450 size; a table passes none, since a size turns table previews off). A failure shows a `Notice` with the message. Creation goes through `useStartChart`, so its lock, filing and failure text apply; with `replace` it uses `location.replace`.
- Entry points: arriving with the link, a `hashchange` to another link while the screen is mounted (the scaffold keys it by `parameters`), unmounting mid-read (ignore the result), and the four existing callers of `start`, whose behavior does not change.
- Invalid inputs: every failure in the error table; an unexpected error shows the fixed sentence and is logged without the link's text.
- Mutations: create on arrival; assign `location.hash` instead of replacing; use a result that arrives after unmount; let the default step change for existing callers.
- Decisions already made: follow `DESIGN.md`; `SavedWhere` is moved out of `ChartIntake` unchanged, not copied; the Playwright spec holds the length test, with `json` links so it does not wait on lane a.
- Out of scope: choosing a project, editing on this screen, remembering that a link was opened before.
- Done when: `bun run test -- apps/web/src/library/OpenLinkScreen.browser.test.tsx`, the existing intake tests, `e2e/open-link.spec.ts` and `bun run typecheck` pass.

### Phase 2: Sign-in and the public contract

Scaffold: d3ade46010c288f48029aae0d5f728e0e55830ac
Tag: 33-chart-links-phase-2
Demo: on a local accounts server, sign out, open a `spec` link, sign in and see the chart. Read the docs page and run its three recipes.
Depends on: phase 1
Test cases:
- A member who is already signed in follows a link from another origin and gets the chart without signing in again. The test clicks a link on a second origin, since `page.goto` sends Strict cookies and would hide the fault.
- A `spec` link of 500,000 characters survives password sign-in, a wrong password then a right one, organization sign-in, and token sign-in; no request, redirect or cookie carries it.
- A chart link (`#/chart/<id>`) still survives sign-in as it does today.
- A link held for sign-in is used once, is dropped when the person lands on another chart, and gives the `empty` message when session storage is denied or full.
- The three recipes and every example link on the docs page decode to the page's example spec and carry `openchart=10`. The page's list of fully editable marks matches the ones `deriveType` names.
- Playwright, on the built editor at its nested base: a `spec` link through to an edited, reloaded chart under the production CSP; the same after signing in.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/pages/scripts.ts, apps/api/src/pages/credentials.ts, apps/api/src/sign-in.ts, apps/api/src/guards.ts, apps/api/tests/pages/sign-in.test.ts, apps/api/tests/pages/organization-sign-in.test.ts, apps/api/tests/pages/oidc-flow.test.ts, apps/api/tests/pages/fixtures.ts, apps/api/tests/pages/countdown.test.ts, apps/api/tests/public-mode/, apps/api/tests/local-mode/token-flag.test.ts, apps/api/tests/docker/image.test.ts, docs/local-mode.md, apps/web/src/app/link-after-sign-in.ts, apps/web/src/app/link-after-sign-in.browser.test.tsx, apps/web/src/main.tsx, e2e/open-link-sign-in.spec.ts, e2e/open-link.spec.ts | contracts, apps/web/src/app/preload-reload.ts | | opus | merged | deliver/chart-links-2a | sign-in tests and the Playwright specs pass |
| b | S | apps/site/src/content/docs/share/open-from-a-link.mdx, apps/site/tests/docs/chart-link-recipes.test.ts, apps/site/tests/docs/docs-guides.test.ts, apps/site/tests/build/build.test-support.ts | contracts | | sonnet | merged | deliver/chart-links-2b | recipe tests and check:site pass |

Lane a's approach: the sign-in pages' script writes a hash that starts with `#/open?` to `sessionStorage`, because `next` travels in a form body, a `Location` header and the organization sign-in state. It sets `next` to `#/open`, so someone whose browser refuses storage is told to open the link again. When Studio starts with an empty hash or `#/`, `resumeLinkAfterSignIn` takes the held link and puts it in the address before the first render. This works the same for passwords, organization sign-in and the public token page, which drops every hash today. Session storage stays in the tab and origin.

The session cookie is `SameSite=Strict` (`accounts/auth.ts`), so a signed-in member who clicks a link on another site reaches `/sign-in` as if signed out. After holding the link, the script does one `location.replace` to the editor's root. That navigation starts on Studio's own origin, so it carries the cookie, as `pages/landing.ts` already relies on. Someone who really is signed out comes back to `/sign-in` with no hash, so the script does nothing and the form shows. The local `--token` cookie in `guards.ts` is Strict too, and its refusal page has no script, so it becomes `Lax`, as the public token cookie is. Writes there need the token header, not the cookie.

#### Lane a brief (sign-in)

- Goal: a chart link opens after signing in, on every kind of server that asks for it, and for a member who is already signed in.
- Interface: `resumeLinkAfterSignIn(target)` and `LINK_AFTER_SIGN_IN` in the contracts. `SIGN_IN_SCRIPT` needs the editor's root (`deps.site.editorPath ?? '/'`), so it becomes a function of it.
- Behavior: as in "Lane a's approach" above.
  - Accounts page, hash starts with `#/open?`: store it under `LINK_AFTER_SIGN_IN`, then `location.replace` to the editor's root, and do nothing else. If storing throws, set both `next` fields to `#/open` and leave the form up. Any other hash goes in `next` as it does today, in both forms.
  - Token page (`apps/api/src/sign-in.ts`): served in place at the editor's address, and its cookie is Lax, so it stores the link and stays put. If storing throws, the link still has to end at `#/open` after signing in; giving the form's action the fragment `#/open` does that, since a redirect without a fragment inherits the request's.
  - `resumeLinkAfterSignIn` always takes the held value out of storage. It puts it in the address with `history.replaceState` only when the current hash is empty, `#` or `#/` and the value starts with `#/open?`. Denied storage resumes nothing. `main.tsx` calls it before the first render.
  - The local `--token` cookie becomes `SameSite=Lax`.
- Entry points: `/sign-in` arrived at from the guard's 303 (which keeps the fragment), the same page rendered again by a wrong password, a wait, an address limit and an organization refusal; both forms on it; the organization callback's landing page; the token page at first visit, after a wrong token and when limited; a full reload of the editor. The editor's own links to `/sign-in` carry no hash and must keep reaching the form.
- Invalid inputs: storage that throws on read or write; a held value that is not an open link; a hash of exactly `#/open`.
- Mutations: put the link in `next`; skip the `location.replace`; leave the held link in storage after using it; resume over a `#/chart/<id>` address; set the cookie back to Strict.
- Tests: page HTML and the scripts run in `node:vm` stay in `apps/api/tests/pages`, as the existing ones do; the resume cases in the browser test; `e2e/open-link-sign-in.spec.ts` for real cookies and redirects (boundary: another origin's page, SameSite, and form redirects). It clicks a link on a second origin. Because SameSite ignores ports, the second origin needs another site (`localhost` beside `127.0.0.1`), and the test first shows that the cookie is missing from that request. It records every request and checks none holds the payload. `e2e/open-link.spec.ts` gains a `spec` link through to an edited, reloaded chart on the built editor.
- Decisions already made: `next` and `chartLanding` keep their rules; one held link per tab, the last one wins; no server route changes.
- Out of scope: holding `#/chart` links the same way (Follow-ups), the session cookie's own SameSite.
- Done when: `bun test apps/api/tests/pages apps/api/tests/public-mode apps/api/tests/local-mode/token-flag.test.ts`, the browser test, both Playwright specs and `bun run typecheck` pass.
- Review: `lane`, because it changes sign-in.

#### Lane b brief (docs)

- Goal: a docs page a platform's developer or agent can build links from without reading our source.
- Interface: `docs/share/open-from-a-link`, titled "Open a chart from a link", section `share`, order 3.
- Behavior: the link's two forms and when to use each; `openchart=10`; what the person sees and that nothing is saved until they press Edit chart; limits (500,000 characters, 5 MB decoded, 20,000 rows) and what shortens links on the way (Electron on Windows, chat and mail apps); what a link can't carry; which charts Studio fully edits, and that others open with notes and size only; privacy (the fragment never reaches a server, but anyone with the link has the data); every refusal message with what to do; recipes for the browser, Node and Python under ten lines each. State the behavior of a self-hosted or older install.
- Invalid inputs: none; it is a page.
- Mutations: drop `openchart=10` from a recipe; change one character of an example payload; list a mark `deriveType` calls custom.
- Tests: `chart-link-recipes.test.ts` lifts each recipe out of the page and runs it (Python through `python3`), and decodes the result and every example link with core's own modules to the page's example spec. The list of editable marks is compared with what `deriveType` names. The page is added to the two lists of docs pages.
- Decisions already made: no walkthrough demo; example links use `https://studio.steamfield.io/app/`; plain wording per the site's other pages.
- Out of scope: an npm package, a badge, Vega-Lite conversion.
- Done when: the recipe test, `bun run check:site` and the site's docs tests pass.

## Release order

Phase 2 is merged, pushed and live on studio.steamfield.io before OpenData switches its links. The check is one real OpenData Ask link opened against production Studio. Self-hosted and local installs get the route with their next release; an older install opens its library for an `#/open` link, which is what it does with any address it does not know.

## Log

- 2026-12-25, plan critique (`devils-advocate`, two reviews: the contract, and what people experience). Every finding checked against the code and applied. The ones that changed the format: `openchart` from the first release, plain specs only, handling for `+`, and a supported length.
- 2026-12-25, owner's decision: `src` is deferred. No platform needs it yet, and without it a link can't make the reader's browser fetch an address just by being opened.

- 2026-12-25, owner's request at the start of the run: OpenChart moves to 10.0.0-rc.4 in its own commit before the scaffold.
- 2026-12-25, scaffold: Playwright gains a `studio-firefox` project, and WebKit runs `open-link.spec.ts` too, because no configured project covered Firefox. CI and `rr gate` install it. The first form present decides, so an empty `spec` beside a `json` is an empty link.
- 2026-12-25, lane 1/a accepted choices: the `json` fallback decodes one escaped character at a time, since a run such as `%22%FF` left the quote escaped; a failed cancel after the size limit still reports `too-large`; `openchart=` with no value is `version`. Lane review: no `block` findings, five follow-ups, all fixed before the merge.
- 2026-12-25, OpenChart rc.4 gate: type errors only, in core and two site demos. All fixed.
- 2026-12-25, lane 1/b accepted choices: `SavedWhere` draws nothing when the browser keeps no charts, since the standing notice covers it; link refusals are never logged, because their cause can quote the link; the reload case runs in Chromium only. `check-lane` flags that project filter, which the test rules allow. A thumbnail that fails to draw still warns in the reader's own console, as it does for every chart.
- 2026-12-25, owner's request during the run: agent work is shared with Codex Astra. Astra reviews phase 1 and lane 2/a, and builds lane 2/b.
- 2026-12-25, phase 1 review (Astra): two `block` findings, both missing tests (a damaged compressed link on the screen, and no picture requested before Edit chart), and a follow-up on when the library baseline is read. All three fixed. Rejected: parsing the JSON once by opening up `parseEnvelope`. `parseProject` takes text and is the one door every import uses, so a second parse of at most 5 MB keeps a link and an import refusing the same things.
- 2026-12-25, lane 2/b accepted choices: a two-day rides chart as the page's example; the browser recipe is tested in Node, whose Blob, streams and `CompressionStream` are the same web APIs, and was run once in Chromium; the page also names the bar and arc shapes that open as custom charts.
- 2026-12-25, lane 2/a accepted choices: one script fills both `next` fields; the token page also listens for a new hash, since a second link pasted there loads no page; a link that does not fit in storage clears an earlier one; denied storage logs a warning without the link.
- 2026-12-25, lane 2/a review (Astra): one `block`, fixed. A bare `#/open` resumed an earlier held link, as this plan said it should; it is now a destination that says the link is empty. Also fixed: the privacy check reads page headers and every `Set-Cookie`, and the resume tests run in a real tab.
- 2026-12-25, tried by hand: all 42 charts in OpenData's recorded Ask answers open from `spec` links (577 to 1,753 characters) and reach Refine as editable copies, with no console errors.
- 2026-12-25, final review (Opus): one `block`, in the OpenChart bump and not in links. rc.4 adds `stack: 'group'` and `'overlay'` for bars, and Studio read both as stacked. Fixed: `'group'` is grouped, and overlaid series are a custom chart, since no gallery type draws them.
- 2026-12-25, fix review (Astra): grouped bars confirmed fixed. Rejected: overlaid bars with a `column` facet should be custom. Panels define split bars, which already keep that type for every other stack setting, and Refine shows no stack control for them.
- 2026-12-25, first full gate on the finished branch: three failures, none in product code. The Playwright specs imported by path across workspaces, the docs page named OpenChart without linking it, and Firefox can't launch on one gate host (macOS there refuses it a profile folder). `rr gate` now runs Firefox as its own task on the hosts where it launches.
- 2026-12-25, checks on the finished branch (`098bb6e9`): 10 of `rr gate`'s 11 tasks pass. The server tests ran on a laptop whose disk is 96% full, where the server logs a warning that 22 tests don't expect; all 2,497 pass on Linux, as do the 31 release tests. MCP conformance and the Docker tests pass.
- 2026-12-25, owner approved the merge to main and the push.

## Follow-ups

- `AGGREGATES` in `recipe/transform-parse.ts` leaves out rc.4's `variancep`, `stdevp`, `sampleVariance` and `sampleStdev`, so the assistant and MCP tools can't ask for them. A chart that already uses one still opens. Offering them is a change to those tools' schemas, so it is its own piece of work.
- Refine says "Low contrast, NaN:1 on the background" beside a bar color when the theme's background is OpenChart's default, `transparent`. It predates this plan, and a linked chart with its own bar color and no theme shows it.
- When the browser denies session storage and an address passes the sign-in limit, the limit page drops `next`, so signing in later opens the library instead of the empty-link message. Chart links lose their place there too.
- A link opened on a new server before `/setup` is finished is lost.
- The OpenChart playground's `#json=` fallback leaves a quote escaped beside a byte that is not UTF-8 (`%22%FF`), which this codec fixes. File it on tryopendata/openchart.
- `src`, a link that holds the address of a stored chart, when a platform has charts that do not fit in a link. Installs from before it ignore the parameter and say the link has no chart. It has to follow these rules:
  - The reader's browser fetches it. No Studio server ever does, and there is no proxy for sites that block cross-origin reads, since that would let a link aim Studio's server at private addresses.
  - Nothing is requested on arrival. The screen shows "Load chart from <host>" and waits for a press.
  - Only absolute `https:` addresses without a user name or password, checked again after redirects. The request sends no credentials and no referrer.
  - The 5 MB cap applies while downloading, with a 10-second timeout, and the response goes through the same validation as a chart in the link. The screen names the host the chart came from after redirects.
  - The address is percent-encoded, and one with a raw `?` is refused, because it has lost everything after its first `&`.
- Copy a link to a Studio chart, when Studio needs one. This is when to decide whether links carry projects, and which fields.
- CSV documents in links, with a parameter that says so.
- A `#/chart/<id>` link clicked on another site also sends a signed-in member to the sign-in page. The same script could hold any hash.
- A small npm package for building links, if a second platform copies the recipe.
