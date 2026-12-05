# Writing tests in OpenStudio

These rules apply to anyone adding or changing tests here, people and agents alike. `docs/testing.md` covers the harness (`renderStudio`, commands, the Playwright keep list). This file covers which test to write and what makes it count.

## Pick the layer

1. Browser integration test (`apps/web/src/**/*.browser.test.tsx`) is the default for anything a user does or sees. Mount the real app with `renderStudio`, drive it with `studio.userEvent`, and assert with `await expect.element(...)`. The editor targets laptop screens and wider (the default 1280 by 900 viewport). Don't add phone-viewport cases for editor UI. Responsive behavior of the charts being built (note visibility, label thinning, fit at chart widths) is still tested, at the chart widths that matter.
2. Node unit test (`packages/core/{src,test}/**/*.test.ts`) is for pure logic in `packages/core/src/` whose input combinations are too many to run through the UI: parsers, migrations, recipe and operation math, validators. Call the public function. Don't add one that repeats what a browser test already covers.
3. Playwright (`e2e/*.spec.ts`) is only for what needs the built app across a boundary: a real reload or a second page load, two tabs, a real file download or upload, deployment wiring, layout measured at a specific viewport (overflow, fit, press-target size), or touch behavior in WebKit. Every new Playwright case names its boundary in the lane brief or the commit message. If the case would pass just as well in Vitest browser mode, it goes there.

## Make it real

- Use the real store, operations, recipe engine, OpenChart and React Aria. Never mock modules from `apps/web/src/` or `packages/core/`. The only things to fake are ones the app doesn't own: time (`vi.useFakeTimers`), randomness, and network calls outside the app.
- Reach the starting state the way a user would: click, type, import a file. Seed a `project` through `renderStudio` only when replaying the steps would be impractical, and make the seeded data look like what those steps would produce.
- Query by role, accessible name, label and visible text. Never by CSS class, test id, component state or markup structure.
- Press a radio or `Segmented` option by its visible text inside the named radiogroup (`getByRole('radiogroup', { name }).getByText(label, { exact: true }).click()`). React Aria's radio input is visually hidden, so clicking it by role times out. Assert the checked state with `getByRole('radio', { name })`. Checkboxes and switches work the same way: click the visible label text, scoped to its section, and assert with `getByRole('checkbox', { name })` or `getByRole('switch', { name })`.
- Wait on a condition (`expect.element`, `expect.poll`, Playwright auto-wait). Never sleep for a fixed time.
- Leave waits on the browser project's 5 s default (`apps/web/vitest.config.ts`), or use `RENDERED_DOWNLOAD` for image and embed downloads. Never pass a shorter timeout: CI runs the suite in four small Linux runners, and real work (a save, a render) takes longer there than on the rr hosts.
- When the behavior is about one of the app's own delays, such as autosave's, hold the clock (`holdAutosave()` in `apps/web/src/test/autosave.ts`) and check the state before the delay ends before you await anything. `expect.element` and `expect.poll` advance held timers each time they check, so a held delay still runs during a wait. So do `click`, `hover`, `fill` and the other commands that wait for an element: Vitest moves held timers on in real time until the command lands, so a slow host runs more of the held work during it. To act while something is held, press from the keyboard (`keyboard` acts at once), and step the clock yourself when the test needs it to stop on an exact point (`typedUpTo` in `demo-pointer.browser.test.tsx`).
- A result must not depend on the host's platform. When a test passes on macOS and fails on Linux CI (or the reverse), find the environment difference (scrollbars, fonts, device scale, locale, time zone) and pin it once for the whole project, in its browser setup file or provider config, the way `apps/site/src/test/browser-setup.ts` turns scrollbars off. Never resize, restyle or branch inside one test to step around it. Reproduce on the Linux rr host (`rr run --host prod "bun run test -- <path>"`) and show the test failing there without the pin.
- No test-only exports or branches in product code. Helpers go in `apps/web/src/test/`, `packages/core/test/` or `e2e/support/`.

## Make it able to fail

- Assert the whole observable result: the full row list, the full CSV contents, every edited field together, the exact set of warnings. A count, a substring or the first row passes when the rest is wrong.
- Check transitions, not only end states. When a behavior is "X updates after Y", do Y on a state where X was already correct before, so a stale X fails.
- Negative checks must be able to catch the thing they rule out. `not.toHaveTextContent('foo')` on a container passes if `foo` sits somewhere you didn't mean. Scope the locator to where the text would appear, and assert it was there first when the test removes it.
- Watch each new test fail once: break the behavior it covers (revert the fix, delete the rule, invert the condition), see the expected failure, then restore the code. Say in the commit or handback what you broke.
- When moving or deleting a test, list what the old one asserted and make sure the new one still asserts all of it, including viewport, persistence and round-trip checks.

## Keep it small and fast

- One case per rule, branch or contract, plus one near miss per kind of false positive. Don't repeat a case across viewports or browsers unless the behavior differs there.
- Name each test for the behavior ("Undo after a failed draw restores the title"), not the function.
- No new `.skip`, `.only`, `test.fixme`, `biome-ignore` or `@ts-expect-error`. The exception is the existing per-project `test.skip(info.project.name ...)` filter in Playwright specs.
