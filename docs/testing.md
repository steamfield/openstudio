# Testing OpenStudio

| Test | Where it goes | What it covers |
| --- | --- | --- |
| Unit | `src/**/*.test.ts`, for example `src/__tests__/history.test.ts` | Pure logic and edge cases in Node. |
| Browser integration | `src/**/*.browser.test.tsx`, for example `src/editor/history.browser.test.tsx` | App behavior in Chromium. Use this for new UI cases by default. |
| End to end | `e2e/*.spec.ts`, for example `e2e/studio.spec.ts` | Journeys and browser boundaries against the built app. |

## Browser integration

Import `renderStudio` from `src/test/studio.tsx`. Call it once per test. It mounts the real app with its providers and styles, clears local storage before mounting, and cleans up the app, storage and hash after the test.

- `hash` defaults to `''`, which opens Visualize on Refine. Pass a route such as `#/data` to open a specific step.
- `project` takes a `StudioProject` and saves it in the editor's draft slot before mounting. Omit it to start with the default example.
- `viewport` takes `{ width, height }` and defaults to 1280 by 900 pixels. Pass `{ width: 390, height: 844 }` for the phone layout.

Start with `const studio = await renderStudio()`. Query by role and name with `studio.getByRole(...)`, send keyboard input with `studio.userEvent`, and use `await expect.element(locator)` to wait for the UI to update.

Install Chromium with `bunx playwright install chromium`. `bun run test` runs the `core` and `app` projects. Run one browser file headless, or open Chromium and watch it rerun on edits.

```sh
bun run test -- src/editor/history.browser.test.tsx
bunx vitest --watch --project app --browser.headless=false src/editor/history.browser.test.tsx
```

## Playwright keep list

Add a Playwright case only when it needs a reload, a second tab, a real download or upload, deployment wiring, or layout measurements such as overflow at a specific viewport. Test phone interactions in Vitest with a phone viewport. Name the boundary in the migration lane's brief. [Phase 7 plan](../plans/sprint-operations-library.md#phase-7-tests-on-the-trophy-runs-between-phases-2-and-3)

- `studio.spec.ts` keeps the import, correction, recommendation, edit, undo, reload and export journey, invalid imports, malformed and failed draft recovery, and map PNG export.
- `shell.spec.ts` keeps step and tab restoration on reload, back and forward navigation, and horizontal overflow across steps.
- `phone.spec.ts` keeps chart fit above the collapsed sheet and sheet overflow at the narrowest width.
- `specimen.spec.ts` keeps the Page checks for 320px overflow and 44px press targets.
- `project-format.spec.ts` keeps the version 2 project download check.

Set `STUDIO_TEST_PORT` to an unused port when running Playwright. The `studio-narrow` profile runs the shell and phone fit and overflow checks.
