# Plan: A chart link opens well, on any screen

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-25. Timebox: none. Landing branch: deliver/link-friction.
Gate: `rr gate`. Filtered tests: `bun run test -- <path>`, server `cd apps/api && bun test <path>`. Typecheck: `bun run typecheck`.
Runner: `rr` for the orchestrator's runs; lanes run filtered tests locally.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Someone who follows a chart link gets sensible chart suggestions, can carry the link from a phone to a computer, and is told on the sign-in page that their chart is waiting. Found while testing links from OpenData end to end on 2026-12-25.

In scope:

- A linked table with a year column gets the suggestions pasting the same table gets: line, area and column, not scatter and histogram.
- The link screen offers Copy link in a window too narrow for the editor.
- The sign-in page says a chart is waiting when one is held.
- The browser tab says "OpenStudio". It says "OpenStudio · OpenChart authoring demo" today.
- The contrast warning never reads "NaN:1".
- A link can name where it came from (`source=opendata-ask`), and the hosted editor counts opened links by source in PostHog. Asked for on 2026-12-25: "support post hog source tracking so we can see where inbound deeplinks come from".

Out of scope: a chart default that draws every metric, reading other date formats in links, a phone editor, the link format, and any change to pasted or imported data.

Assumptions, which the user can override:

- Only a linked table is changed. A linked chart already says what its columns are.
- On a transparent background there is no contrast to report, so the warning is left out. Theme checks already do this.

- The editor stays free of the PostHog SDK, as `plans/archive/deliver-landing-site.md` decided. It sends one request of its own per opened link, only when the key is in the build and the page's origin is `https://studio.steamfield.io`. A self-hosted, local or npm editor sends nothing, even one packaged from a hosted build with `--reuse-web` or built with the variable set.
- This changes a published promise: the launch post says "the editor has no analytics". The post, the README and the configuration reference are corrected in the same change.
- The event stores nothing on the device and carries no visitor id, so it is sent whatever the visitor chose in the site's banner, as the site's own cookieless events are. It holds the source label, the form, the outcome and the referring host. It never holds the address, the spec, a title, a column name or an error message. PostHog sees the sender's IP address, as any server does, and the project discards it: none of the 1,585 web events stored in the three days before 2026-12-25 kept one.
- Ad blockers will hide some opens, so the counts are for comparing sources.

Error model: a failed or blocked analytics request changes nothing the person sees and is not logged. Otherwise no new failures. A column that does not read as years is left as it came. A clipboard refusal is shown on the link screen.

## Contracts (scaffold commit)

None shared: no lane calls another's code.

    packages/core/src/chart-link/linked-years.ts   gives a linked table's year columns the reading pasting gives them; pure
    packages/core/src/chart-link/link-source.ts    reads the source label from a link's parameters; pure
    apps/web/src/app/link-analytics.ts             sends the one event about an opened link; the only analytics in the editor

## Phases

### Phase 1: links open well

Scaffold: 53c90bbe
Tag: link-friction-phase-1
Demo: open a linked table of year and three metrics and see line, area and column suggested; open the same link at 390 pixels wide and copy it; open it on a signed-out server.
Test cases: in each lane's brief.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-link/linked-years.ts, packages/core/src/chart-link/linked-years.test.ts, packages/core/src/chart-link/linked-chart.ts, packages/core/src/chart-link/linked-chart.test.ts | packages/core/src/reading/detect.ts, packages/core/src/new-chart.ts, packages/core/src/chart-types/suggest.ts | packages/core/src/chart-types | opus | merged | deliver/link-friction-1a | its filtered tests, lint and typecheck pass |
| b | M | apps/web/index.html, apps/web/src/steps/visualize/refine/ContrastNote.tsx, apps/web/src/steps/visualize/refine/ShouldControls.browser.test.tsx, apps/web/src/library/OpenLinkScreen.tsx, apps/web/src/library/OpenLinkScreen.browser.test.tsx, apps/web/src/library/LinkCopy.tsx, e2e/open-link.spec.ts | apps/web/src/admin/LinkDialog.tsx, packages/core/src/theme/checks.ts | apps/web/src/app | opus | merged | deliver/link-friction-1b | its filtered tests, lint and typecheck pass |
| c | M | packages/core/src/chart-link/link-source.ts, packages/core/src/chart-link/link-source.test.ts, packages/core/src/chart-link/read-link.ts, packages/core/src/chart-link/read-link.test.ts, apps/web/src/app/link-analytics.ts, apps/web/src/app/link-analytics.test.ts, apps/web/src/library/open-link.ts, apps/web/src/library/open-link.test.ts, apps/web/src/vite-env.d.ts, apps/web/package.json, package.json, apps/site/e2e/routes.spec.ts, apps/site/e2e/routes.test-support.ts, apps/site/src/content/docs/share/open-from-a-link.mdx, apps/site/src/content/docs/configuration/reference.mdx, apps/site/src/content/blog/introducing-openstudio.md, apps/site/AGENTS.md, apps/site/tests/docs/chart-link-recipes.test.ts, README.md, docs/architecture.md, docs/test-map.md | packages/core/src/chart-link/errors.ts, apps/site/src/lib/analytics.ts, apps/site/e2e/analytics.spec.ts, apps/web/vite.config.ts | apps/web/src/library/OpenLinkScreen.browser.test.tsx | opus | merged | deliver/link-friction-1c | its filtered tests, lint and typecheck pass |
| d | S | apps/api/src/pages/credentials.ts, apps/api/src/pages/scripts.ts, apps/api/src/sign-in.ts, apps/api/tests/pages/sign-in.test.ts, apps/api/tests/public-mode/, apps/api/tests/pages/fixtures.ts, e2e/open-link-sign-in.spec.ts | apps/web/src/app/link-after-sign-in.ts | apps/web/src/app | opus | merged | deliver/link-friction-1d | its filtered tests, lint and typecheck pass |

#### Lane a brief

- Goal: a linked table whose column holds years is read the way the same table is when pasted.
- Interface: `withLinkedYears(project: StudioProject): StudioProject` in `linked-years.ts`. `linkedChart` calls it on what `parseProject` returned, so the import limits still measure the link's own text. It returns the same project when nothing changes.
- Behavior:
  - For a project whose spec is a table and has no authored `transform`. A column is years when `readColumn(heading, values)` (`reading/detect.ts`), given the cells as text, reads it as a date in the `YYYY` pattern. That brings paste's own rules: a heading that names a time, years 1000 to 2999, trimming, placeholders counted as empty, and no all-empty columns.
  - Pasting leaves such a column as text cells (`"2020"`), `spec.fields.year.type` of `date`, and `project.columns.year` of `{ format: { type: 'date', date: 'YYYY' }, importedAs: 'year' }`. Match all three in the spec and in the project's own source rows, since editing a cell to `2024` is refused without the column's format. Set the type in `project.sourceFields` too: `newProject` copies it from the spec before this runs, and every later edit rebuilds `spec.fields` from it, so without it the first cell edit turns the years back into numbers.
  - Each cell is stored as `readValue(text, format)`, so a placeholder such as `n/a` becomes null, as it does when pasted. A column is considered only when every cell is a string, a number, null or missing. Any other cell leaves the column alone, and nothing here may throw.
  - A project built from the link suggests `['line', 'area', 'column']` for year plus three numbers.
  - Left alone: a column whose type the spec sets in `fields`; the table's `rowKey` or identity column; a column the spec formats or decorates as a number (heatmap, bar, sparkline, number format, total); other names and other values.
- Entry points: `linkedChart` only. Importing a spec file and reading a paste do not change. `linked-chart.test.ts` has a case saying a linked spec opens as the project importing it gives; it has no years, so it holds.
- Invalid inputs: a column where one value is not a year stays a number. A row without the column stays without it. Cells holding an array, an object, a boolean or `NaN`.
- Mutations the tests must catch: values converted but the type or the format not set; the source rows left as numbers; `sourceFields` left without the type; a chart (not a table) changed; one non-year value ignored.
- Prove it through what a person does next: the suggestions, the suggestions again after editing a cell while it is still a table, a chart drawn from Line, a cell edited to another year, and saving and reopening the project.
- Out of scope: other date formats, multi-metric defaults, `assign.ts` and `suggest.ts`.
- Done when: `bun run test -- packages/core/src/chart-link packages/core/src/reading packages/core/src/chart-types`, `bun run lint` and `bun run typecheck` pass.

#### Lane b brief

- Goal: three small fixes where a person following a link meets the editor.
- Behavior:
  - Tab: `<title>` is `OpenStudio`. Reword the meta description so it no longer says "OpenChart authoring demo"; keep the facts in it. Check that nothing else repeats the phrase.
  - Contrast: `ContrastNote` shows nothing when either color is not opaque, using OpenChart's `isOpaqueColor` as `theme/checks.ts` does. The warning still shows for a faint color on an opaque background.
  - Link screen: below the editor's width (the `lg` breakpoint, where `EditorWidthNote` shows), a Copy link button sits with the other actions and copies the page's full address, so the chart opens on a computer. After copying it says so. A refused clipboard shows a notice. The sentence beside it says to open the link on a computer. At `lg` and wider nothing changes. `EditorWidthNote` is shared with the new-chart screen, so do not change it there.
- Entry points: `ContrastNote` is used in `ColorsSection.tsx` (twice) and `HighlightRows.tsx` (twice).
- Invalid inputs: `#/open` with no link; a clipboard that is missing or refuses; a transparent, partly transparent or unreadable color.
- Mutations the tests must catch: Copy link shown at editor width; the copied address missing its hash; a refusal that says it copied; the warning gone for two opaque colors.
- Follow `DESIGN.md` and `.claude/rules/ux-polish.md` for the look, and `.claude/rules/testing.md` for where each test goes. Phone-width layout of the link screen is a Playwright case, since the browser project runs at 1280 pixels.
- Done when: the filtered tests for the touched folders, `bunx playwright test e2e/open-link.spec.ts`, `bun run lint` and `bun run typecheck` pass.

#### Lane c brief

- Review: lane, because it documents a public link parameter and changes what the hosted editor sends.
- Goal: we can see which places send people to Studio through a chart link, without the editor learning or sending anything about the chart.
- Interface:
  - `linkSource(parameters: string): string | undefined` returns the link's `source` when it matches `^[a-z0-9][a-z0-9._-]{0,63}$`, else undefined. It shares `read-link.ts`'s parameter splitting, so `json=` still runs to the end.
  - `linkForm(parameters: string): 'spec' | 'json' | 'none'` is exported from `read-link.ts`, never throws, and `readChartLink` picks its form with it. Without it a refused link has no form to report, since `readChartLink` throws first.
  - `reportLinkOpened({ source, form, outcome, includeReferrer })` in `link-analytics.ts` sends the event. `openLink` calls it once per call, when the link has settled either way, without waiting for it.
- Behavior:
  - Event `chart_link_opened`, to `<host>/i/v0/e/` as PostHog's capture API documents it (check the current documentation), with `site: "openstudio"`, `link_source` (`none` when the link has no valid source), `link_form` (`spec`, `json` or `none`), `outcome`, and `referrer_host` when `document.referrer` has another host. `outcome` is `opened`, a `ChartLinkError` reason, or one fixed word each for a refused spec, a passed limit and an unexpected failure.
  - A random id per event, `$process_person_profile: false`, and location lookup off. Nothing read from or written to storage. `keepalive`, no credentials, no referrer header.
  - `link_form` for a link refused before a form is chosen (`version`, `empty`) comes from `linkForm`: `spec` before `json`, `none` with neither.
  - `referrer_host` goes only with the link the page loaded on, and never when it is this site's own host. A second link pasted into an open editor did not come from the first one's referrer. A link forwarded from the old address has none, because the forwarder replaces the page; its `link_source` still says where it came from.
  - Off when the build has no key, and off on any origin but the hosted one. `build:deploy` passes `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST` to the editor's build under Vite names; the plain `build` does not set them. The host defaults to the site's.
- Entry points: `openLink` is the only reader of a link. Its thrown errors and results do not change.
- Invalid inputs: an uppercase, spaced, empty, over-long or percent-encoded source; `source` after `json=`, which is part of the spec; `source` given twice (the first counts); a referrer that is not a URL; `fetch` that rejects or throws.
- Mutations the tests must catch: the event sent without a key; the event sent from another origin with a key; the address or an error message in the body; a refused link not reported; a second link sent with the first one's referrer; a forwarded link that names Studio as its referrer; an unmatched source passed through as text.
- Test at the network with MSW, asserting the whole request body. The assembled-deploy Playwright spec opens a chart from a link, one forwarded from the old address, and a refused link, and checks every request to PostHog's hosts: one event each, with no part of the payload in its address, headers or body. Its request log keeps only method and address today, so extend it.
- Docs: `docs/architecture.md`'s row for `app/` and the event list in `apps/site/AGENTS.md` name the new module and event. `chart-link-recipes.test.ts` expects two `text` blocks in the guide, so show `source` in inline code or extend that test. `open-from-a-link.mdx` documents `source` (a label the hosted editor counts, up to 64 lowercase letters, digits, dots, dashes and underscores, placed before `json`), says what is counted and that self-hosted editors send nothing, and in a sentence says a table's year column (named like a year, holding four-digit years) is read as dates. README's deployment section says the key now reaches the editor build and why the editor still loads no SDK, and corrects "A forwarded visit sends no analytics". `reference.mdx` says the static build reads three variables; correct the count and list. In `introducing-openstudio.md`, replace "the editor has no analytics" with what is true: it counts charts opened from links and where the link came from, never the chart.
- Out of scope: PostHog's SDK in the editor, a consent banner in the editor, events for anything but opening a link.
- Done when: the filtered tests for the touched folders, `bun run lint` and `bun run typecheck` pass, and a `build:deploy` with a probe key puts the key in the editor bundle while `bun run build` does not.

#### Lane d brief

- Review: lane, because it changes the sign-in pages and where a sign-in form leads.
- Goal: someone sent to sign in by a chart link is told their chart is waiting.
- Behavior:
  - Sign-in: when signing in will open a held chart link, the accounts sign-in page and the access token page both say `Sign in to open the chart from your link.` It is announced, not only seen. The editor uses a held link only when it lands with no other destination (`resumeLinkAfterSignIn`), so the page makes the same check: the accounts page shows it only when its `next` field is empty or `#/`, and the token page only when its form does not lead to `#/open`. With no held link, or when the browser refuses storage, the page is as it is today.
  - Token page: `keepLink` points the form at `/sign-in#/open` when a link was lost and never points it back. A valid link that follows on `hashchange` resets it, so the message and the destination agree. The message comes from the page's own script, since the server never sees the link, and no part of the link is put in the page.
- Entry points: the accounts page is reached three ways: directly with the link (it holds the link, then goes to the editor), back from the editor signed out with no hash (this is when the message must show), and after a wrong password or a wait. The token page holds the link and stays, also on `hashchange`.
- Invalid inputs: a stored value that is not a chart link; `#/open` with no link; storage that throws; a held link together with another chart in `next`, after a wrong password or a refused organization sign-in.
- `apps/api/tests/pages/fixtures.ts` repeats the page script and pins the page's HTML, and its fake storage has no `getItem`. Extend it rather than working around it.
- Mutations the tests must catch: the message shown on every sign-in; the message shown when another destination wins; the message missing after a wrong password; the form left pointing at `#/open` after a valid link follows.
- Follow `DESIGN.md` for the look and `.claude/rules/testing.md` for where each test goes.
- Done when: the filtered tests for the touched folders, `bunx playwright test e2e/open-link-sign-in.spec.ts`, `bun run lint` and `bun run typecheck` pass.

## Log

- 2026-12-25: plan critique (Astra), 10 findings, all applied: years are read after `parseProject` with paste's own reader and format, so they stay editable and no import limit moves; analytics is gated on the hosted origin as well as the key; the sign-in message follows the editor's rule for when a held link is used; the token form is pointed back; the form of a refused link is defined; the fixtures, blog post, reference and README are owned.
- 2026-12-25: second plan critique (opus), 8 findings, all applied: `sourceFields` carries the date type, so an edit keeps the years; the cells a column may hold are defined; `linkForm` serves refused links; the referrer is sent only when it is true of that link; the sign-in work is its own lane, and it and lane c get a lane review; three files gained an owner; the project's IP setting was checked.
- 2026-12-25: lanes a, b and c merged. Lane c's review (opus) had 2 follow-ups, both fixed before the merge: a link pasted into an open editor took the page's referrer, and a default only tests used claimed it. `check-lane` refuses lane c's one-line change to the root `build:deploy` script, which the plan gives it; accepted, since no dependency changed. Lane b words the narrow-window note itself, because `EditorWidthNote` says nothing about copying.
- 2026-12-25: lane d merged. Its review (opus) had 2 follow-ups. Fixed: the first sign-in field now describes itself with the message, because a live region filled while the page loads is usually not announced. Rejected: the page stays silent for a malformed `next` such as `#foo` that the server drops, which is rare and promises nothing false. `public-mode/` in lane d's Owns needed its trailing slash.
- 2026-12-25: opening real links showed that an unpaged table of 3,000 rows takes 27 seconds to open in the editor and 5,000 takes over a minute, nearly all of it in OpenChart's `getAnimations({ subtree: true })`. OpenData now pages its tables, which open in 0.3 seconds, and the link docs tell other apps to. The slow path itself belongs to OpenChart.
- 2026-12-25: final review (opus), 4 findings, all fixed: a test holds the analytics request open to show that a link never waits for it; a column with a unit, measure or interval is not read as years; a proxied PostHog host keeps its path; a `send` parameter only a test used is gone.
