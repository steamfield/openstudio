# Writing tests in OpenStudio

These rules apply to anyone adding or changing tests here, people and agents alike. `docs/testing.md` covers the harness (`renderStudio`, commands, the Playwright keep list). This file covers which test to write and what makes it count.

`bun run lint` rejects the mechanical mistakes in any test file: fixed sleeps, timeouts under 5 s, retries, repeated user actions, focused or skipped tests, releasing a held clock mid-test, a replaced `fetch`, mocks of our own modules, test ids and snapshots (`biome-plugins/test-style.grit`), a promise nobody awaits (everywhere, not only in tests), and Playwright's `waitForTimeout` and `networkidle`. `scripts/test-layout.test.ts` rejects `biome-ignore` and `@ts-expect-error` in test files. Fix the test. Don't suppress the rule.

## Pick the layer

1. Browser integration test (`apps/web/src/**/*.browser.test.tsx`) is the default for anything a user does or sees. Mount the real app with `renderStudio`, drive it with `studio.userEvent`, and assert with `await expect.element(...)`. The editor targets laptop screens and wider (the default 1280 by 900 viewport). Don't add phone-viewport cases for editor UI. Responsive behavior of the charts being built (note visibility, label thinning, fit at chart widths) is still tested, at the chart widths that matter.
2. Node unit test (`*.test.ts`) is for pure logic whose input combinations are too many to run through the UI: parsers, migrations, recipe and operation math, validators, ranking, formatting, mapping a status to a sentence. It lives beside the code in any package or app: `packages/core/{src,test}/`, an exported helper in `apps/web/src` (the `web-node` project), and `apps/api` and `apps/site` in their own node projects. Call the public function. Don't add one that repeats what a browser test already covers.
3. Playwright (`e2e/*.spec.ts`) is only for what needs the built app across a boundary: a real reload or a second page load, two tabs, a real file download or upload, deployment wiring, layout measured at a specific viewport (overflow, fit, press-target size), or touch behavior in WebKit. Every new Playwright case names its boundary in the lane brief or the commit message. If the case would pass just as well in Vitest browser mode, it goes there.

### Where a new case goes

- Find the folder in `docs/test-map.md` first: it lists every folder that holds tests and what each covers. A new folder of tests gets a row there in the same change.
- A regression case goes in the feature's own test file. Don't add a `*-regressions` file.
- No test file passes 800 lines, so an agent can open one without loading cases it doesn't need. When a feature's file would pass the cap, split it by behavior group into files that keep the feature's name as a prefix (`assistant-session-edits`, `assistant-session-keys`), and put setup they share in `<feature>.test-support.ts(x)` beside them. Never split by line count, and never copy a helper into each part.
- A test file is named for the module or feature it covers. Its basename is unique within its app or package. Outside the editor, a test named for a module beside it (`operations/columns.test.ts`) may repeat another such name in a different folder. `scripts/test-layout.test.ts` checks the cap, the names and the map.
- A pure helper an editor feature calls gets a node test beside it. The browser test proves the UI calls it, with one row per path.
- A loop or `.each` over rows that take the same path in the UI keeps one row per path. The variation belongs in a node test of the function that varies.
- Before adding a test, search for the behavior's visible text and its operation name across `apps/web/src`, `packages/*`, `apps/api/tests`, `apps/site` and `e2e/`. If something asserts it, extend that test. `docs/test-map.md` names the folders that own each area.

## Make it real

- Use the real store, operations, recipe engine, OpenChart and React Aria. Never mock modules from `apps/web/src/` or `packages/core/`. The only things to fake are ones the app doesn't own: time (`vi.useFakeTimers`), randomness, and network calls outside the app.
- Reach the starting state the way a user would: click, type, import a file. Seed a `project` through `renderStudio` only when replaying the steps would be impractical, and make the seeded data look like what those steps would produce. Take seeded projects, tables and libraries from the fixture generator (`packages/core/test/generate`, `studioSetup` in `apps/web/src/test/studio-setup.ts`; see "Fixtures" in `docs/testing.md`) and pin through its options what the test asserts on, rather than writing a literal.
- Query by role, accessible name, label and visible text. Never by CSS class, test id, component state or markup structure.
- Press a radio or `Segmented` option by its visible text inside the named radiogroup (`getByRole('radiogroup', { name }).getByText(label, { exact: true }).click()`). React Aria's radio input is visually hidden, so clicking it by role times out. Assert the checked state with `getByRole('radio', { name })`. Checkboxes and switches work the same way: click the visible label text, scoped to its section, and assert with `getByRole('checkbox', { name })` or `getByRole('switch', { name })`.
- Wait on a condition (`expect.element`, `expect.poll`, Playwright auto-wait). Never sleep for a fixed time, and never put a click or other user action inside `expect.poll` or `vi.waitFor`: wait for what makes it work, then act once. Browser tests run on React's production build, where `render` and `rerender` return before the commit: wait for the rendered element before reading it.
- Leave waits on the browser project's 5 s default (`apps/web/vitest.config.ts`), or use `RENDERED_DOWNLOAD` for image and embed downloads. Never pass a shorter timeout: CI runs the suite in four small Linux runners, and real work (a save, a render) takes longer there than on the rr hosts.
- When the behavior is about one of the app's own delays, such as autosave's, hold the clock (`holdAutosave()` in `apps/web/src/test/autosave.ts`) and check the state before the delay ends before you await anything. `expect.element` and `expect.poll` advance held timers each time they check, so a held delay still runs during a wait. So do `click`, `hover`, `fill` and the other commands that wait for an element: Vitest moves held timers on in real time until the command lands, so a slow host runs more of the held work during it. To act while something is held, press from the keyboard (`keyboard` acts at once), and step the clock yourself when the test needs it to stop on an exact point (`typedUpTo` in `apps/site/src/demo/test/demo-pointer.test-support.tsx`).
- Keep a held clock held until the test ends; `holdAutosave()` and `holdClock()` release it in cleanup. `vi.useRealTimers()` mid-test throws away every timer the app scheduled while it was held, such as the events stream's reconnect, and the test then waits for something that will never run. To discard a held save on purpose, call `dropHeldAutosave()` and say in a comment what the test rules out.
- When playback depends on how much of a demo is in view, use `scrollIntoView({ block: 'center', behavior: 'instant' })` before pressing Play. During a smooth scroll Playwright can realign the button at the top and leave the demo paused offscreen.
- In Playwright, a `client:visible` island's server-rendered controls are on the page before it hydrates, and a click on them does nothing. Wait for its `astro-island` to lose the `ssr` attribute first, as `apps/site/e2e/support/landing-shift.ts` does.
- A result must not depend on the host's platform. When a test passes on macOS and fails on Linux CI (or the reverse), find the environment difference (scrollbars, fonts, device scale, locale, time zone) and pin it once for the whole project, in its browser setup file or provider config, the way `apps/site/src/test/browser-setup.ts` turns scrollbars off. Never resize, restyle or branch inside one test to step around it. Reproduce on the Linux rr host (`rr run --host prod "bun run test -- <path>"`) and show the test failing there without the pin.
- No test-only exports or branches in product code. Helpers go in `apps/web/src/test/`, `packages/core/test/` or `e2e/support/`.

## Faking the network

- Fake HTTP with Mock Service Worker (MSW) only. Never `vi.stubGlobal('fetch', …)`, `vi.spyOn(globalThis, 'fetch')` or an assignment to `globalThis.fetch`. Every Vitest project that makes requests has the network wired in its setup file (`docs/testing.md` says where), so a test only adds handlers.
- Add a test's handlers with `network.use(...)`; they are dropped after the test. Import `network` from `apps/web/src/test/network/browser.ts` in browser tests, and from `@openstudio/test-network/node` in Node tests.
- Build handlers from the upstream's module, one per service the app doesn't own: `apps/web/src/test/network/opendata.ts` for OpenData, `models.ts` for custom model endpoints and real providers, and `studio-server.ts` for the app’s server, and a new file beside it for the next upstream. Helpers that answer one upstream for many tests (`stubOpenData`, `stubFindDataModel`) sit on those modules. Don't write a URL-matching handler inline when the upstream's module has one.
- A request no handler answers is refused and fails the test, even when the app catches the failure. The app's own server is the exception: same-origin requests in the browser and loopback requests in Node reach the real server unless a handler answers them, so a test can still fail one save or read with `network.use(http.put(path, () => …, { once: true }))`.
- To assert what was sent, read a request log (`logRequests` in `packages/test-network/src/request-log.ts`, or the upstream's own, such as `logOpenData`): `expect(await log.sent()).toEqual([...])` over method, URL, the headers the code set and the parsed body. An upstream helper may return its own list instead (`stubOpenData`'s `requests`). Either way, never spy on `fetch` to see a request.
- A handler that throws answers 500, not a failed connection. Return `HttpResponse.error()` to fail the request the way a dropped connection does.
- When MSW can't produce a response (a body that breaks after its headers in Node, a `Response` whose methods throw, or an exact transport error object), give the code under test its own `fetch` where it takes one, or, only where it doesn't, call `replaceFetch` (`packages/test-network/src/replace-fetch.ts`). Say in a comment why MSW can't serve it.

## Make it able to fail

- Assert the whole observable result: the full row list, the full CSV contents, every edited field together, the exact set of warnings. A count, a substring or the first row passes when the rest is wrong.
- Check transitions, not only end states. When a behavior is "X updates after Y", do Y on a state where X was already correct before, so a stale X fails.
- Negative checks must be able to catch the thing they rule out. `not.toHaveTextContent('foo')` on a container passes if `foo` sits somewhere you didn't mean. Scope the locator to where the text would appear, and assert it was there first when the test removes it.
- Watch each new test fail once: break the behavior it covers (revert the fix, delete the rule, invert the condition), see the expected failure, then restore the code. Say in the commit or handback what you broke.
- Run each new or changed case alone once (`-t '<name>'`). One that passes only after the cases before it depends on what they left behind: loaded modules, fonts, a warmed cache, stored data.
- When moving or deleting a test, list what the old one asserted and make sure the new one still asserts all of it, including viewport, persistence and round-trip checks.

## Make it prove the right behavior

An audit on 2026-12-29 found tests that required bugs: a paste that erased the conversation, a visible choice that vanished on Stop, a refusal naming a control that didn't exist. Each was green and copied from what the code did. Decide what the author should get before you read what the product does.

- When a test expects something to be cleared, disabled, refused, reset or left unsaid, its name or a comment says why an author would want that, or cites the decision (`plans/…`, a commit). If you can't write that sentence, you've found a bug. Fix the product.
- A test of a refusal, warning or error does what the message says and reaches a working state. A sentence that names a control proves the control is there. Pinning the exact words isn't enough.
- An action that rewrites the project (replace data, change type, change a column, apply a theme, reread the header) starts from a finished chart: notes, colors, formats, alternative text, height, source and social layouts. Compare the whole project before and after, except for the paths the action should change. A plain chart can't show what was lost.
- Ask what else the action could damage, and assert that too: the conversation, filing, sharing, the other choices on screen, unsaved text. A removal or restore test lists every record attached to the thing and brings the thing back.
- Follow the task past the first success. An approval test continues to the end of the request, a repair test ends with a drawn chart, and a reopened conversation gets a follow-up.
- Use data with more than one bad case, and one that isn't the first row. A single malformed cell can't show a message that only counts one.
- When something is dropped on purpose, assert that the author is told what, and that Undo brings it back.
- After a write succeeds, a failed refresh must not read as a failed write. Test the two failures separately.
- Write expected values as literals or take them from an independent source. An expectation built with the product function under test agrees with any bug in it.
- A core operation's cases include a chart, not only a table.

## Keep it small and fast

- One case per rule, branch or contract, plus one near miss per kind of false positive. Don't repeat a case across viewports or browsers unless the behavior differs there.
- One test, one behavior. A test that walks through several independent behaviors (edit five fields, then undo each) is several tests: split it so each case sets up what it needs, asserts its whole result and names its behavior, and a failure says which one broke. Keep steps in one test only when a later step depends on state an earlier step left, and say so in a comment. A browser test that takes more than a few seconds on its own is the usual sign; it is also what times out first on a loaded CI runner.
- Name each test for the behavior ("Undo after a failed draw restores the title"), not the function.
- No new `.skip`, `.only`, `test.fixme`, `biome-ignore` or `@ts-expect-error`. The exception is the existing per-project `test.skip(info.project.name ...)` filter in Playwright specs.

## Flaky tests

A test that fails some runs and passes others on the same code is broken, even when the failure is in the test rather than the product. None of these fix it, so don't do them: rerunning until it passes, adding retries, lengthening a wait, or skipping it.

1. Load the `ce:writing-tests` skill before touching the test.
2. Reproduce it on the Linux rr host in a loop (`rr run --host prod "for n in 1 2 3 4 5; do bun run test -- <path> -t '<name>' || break; done"`) and read the failure until you can name the cause: a race with the script or the held clock, order between tests, shared state, or a host difference.
3. If the cause is a product bug, fix the product and keep the test.
4. Otherwise refactor or rewrite the test so the race can't happen, or remove it when another test already asserts everything it did (list what it asserted and where each one is covered now). A rewrite may move it to the layer "Pick the layer" names.
5. Show the fixed test passing in the same loop where it failed before, and say the cause in the commit message.

Example: docs walkthrough W1 failed contract case 6 on Linux about half the time. The case's `slow` timing only slowed typing, and Vitest advances held timers in real time while `userEvent.click` waits to land. W1's first step clicks New chart 40 ms in, so on a slow host the script got there first and the reader's click waited for a link that was gone. The fix made `slow` slow every step kind.
