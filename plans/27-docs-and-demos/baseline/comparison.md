# Baseline comparison

Retaken on 2026-12-06 after the mobile-landing merge, from branch HEAD `a73ac05b89b35f6290aeb89648e538496de395aa` (the retained WIP commit), against current `main` at capture start, `bf081d93ac957434a7ae2c0085ce43377bda6b11`. Both builds ran on the same Mac with the settings in [README.md](README.md).

**53 of 62 images match main pixel for pixel; 50 of 62 match the same-build repeat.** All image sizes and filename sets match. All 16 server-rendered stills and all eight mobile ends match main exactly. Refine's initial desktop selection state now matches main and the repeat exactly; the previously reported selection-outline regression is gone.

The nine main differences are rendering noise described below. Side-by-side images and enlarged crops show the same chart state, data, labels and controls. Themes' desktop chart has a small placement/raster difference also present in the same-build repeat. No additional visible product change was found, although this is not a pixel-identical capture set.

## Comparison method

The copied capture script had the same SHA-256 in both worktrees: `954b0034759b2bc38a0b03dfbdc58cd81a5ee044c8dcc82599e71734973498a8`. Each original PNG was decoded to RGBA using the installed `sharp`, then every pixel and image dimension was compared. Different PNG encodings with identical pixels count as identical. Baseline PNGs were neither resized nor recompressed.

The temporary worktree was detached at the recorded main hash because `main` was already checked out. It was installed and built independently; the exact support script and separate config were copied into it. Its PNGs remain at `/private/tmp/claude-501/s/281821523121/scratchpad/baseline-main-v2/`. The copied files were deleted and the temporary worktree removed with `git worktree remove` after capture.

The second complete branch capture is at `/private/tmp/claude-501/s/281821523121/scratchpad/baseline-repeat-v2/`. Machine-readable comparisons and side-by-side review images are in the parent scratchpad directory, `/private/tmp/claude-501/s/281821523121/scratchpad/`, as `retake-main-comparison.json`, `retake-repeat-comparison.json`, `retake-main-diffs/` and `retake-repeat-diffs/`.

## Difference types

- **A:** minor glyph or border antialiasing, at most two levels in an 8-bit channel. Agents' still differs by 30 pixels in the repeat; Refine's right input border differs by four pixels in the indicated frames. No text or layout changed.
- **R:** the paused press/tap ring differs in opacity or rasterization at the same target. Desktop differences are confined to the roughly 28 by 28 pixel ring; mobile Annotate and Publish use a roughly 92 by 92 device-pixel ring. The underlying chart, field values, selection and controls match. This also occurs in same-build captures.
- **R+A:** Refine step 4 combines its ring difference with four input-border pixels differing by one channel level.
- **T:** Themes ends on the same Broadsheet chart, names and Play state, with about one pixel of SVG placement/raster variation after the desktop flex transition. The 23,564 changed pixels are within `(32,555)..(709,834)`. The same difference occurs in the repeat; main and that repeat match each other. Mobile Themes' mid-run and end images match both comparisons exactly.

## Every image

Each non-identical cell gives `type, changed pixels / largest channel difference`. Counts refer to original device-resolution pixels. The repeat column lists every image that differs between the two complete runs of this build.

| Image | Current main | Same-build repeat |
| --- | --- | --- |
| [agents-end-desktop.png](agents-end-desktop.png) | identical | identical |
| [agents-end-mobile.png](agents-end-mobile.png) | identical | identical |
| [agents-step-1-mobile.png](agents-step-1-mobile.png) | identical | identical |
| [agents-still-desktop.png](agents-still-desktop.png) | identical | A, 30 / 2 |
| [agents-still-mobile.png](agents-still-mobile.png) | identical | identical |
| [annotate-end-desktop.png](annotate-end-desktop.png) | identical | identical |
| [annotate-end-mobile.png](annotate-end-mobile.png) | identical | identical |
| [annotate-step-1-desktop.png](annotate-step-1-desktop.png) | identical | identical |
| [annotate-step-1-mobile.png](annotate-step-1-mobile.png) | R, 6,613 / 26 | R, 1,165 / 17 |
| [annotate-step-2-desktop.png](annotate-step-2-desktop.png) | identical | identical |
| [annotate-step-3-desktop.png](annotate-step-3-desktop.png) | R, 466 / 14 | R, 466 / 14 |
| [annotate-step-4-desktop.png](annotate-step-4-desktop.png) | identical | identical |
| [annotate-step-5-desktop.png](annotate-step-5-desktop.png) | identical | identical |
| [annotate-still-desktop.png](annotate-still-desktop.png) | identical | identical |
| [annotate-still-mobile.png](annotate-still-mobile.png) | identical | identical |
| [data-end-desktop.png](data-end-desktop.png) | identical | identical |
| [data-end-mobile.png](data-end-mobile.png) | identical | identical |
| [data-step-1-desktop.png](data-step-1-desktop.png) | R, 531 / 22 | R, 531 / 22 |
| [data-step-1-mobile.png](data-step-1-mobile.png) | identical | identical |
| [data-step-2-desktop.png](data-step-2-desktop.png) | identical | identical |
| [data-step-3-desktop.png](data-step-3-desktop.png) | identical | identical |
| [data-step-4-desktop.png](data-step-4-desktop.png) | identical | R, 536 / 18 |
| [data-step-5-desktop.png](data-step-5-desktop.png) | R, 189 / 9 | identical |
| [data-step-6-desktop.png](data-step-6-desktop.png) | identical | identical |
| [data-step-7-desktop.png](data-step-7-desktop.png) | identical | identical |
| [data-step-8-desktop.png](data-step-8-desktop.png) | identical | identical |
| [data-still-desktop.png](data-still-desktop.png) | identical | identical |
| [data-still-mobile.png](data-still-mobile.png) | identical | identical |
| [hero-desk-end-desktop.png](hero-desk-end-desktop.png) | identical | identical |
| [hero-desk-end-mobile.png](hero-desk-end-mobile.png) | identical | identical |
| [hero-desk-step-1-desktop.png](hero-desk-step-1-desktop.png) | R, 187 / 7 | R, 527 / 10 |
| [hero-desk-step-1-mobile.png](hero-desk-step-1-mobile.png) | identical | identical |
| [hero-desk-step-2-desktop.png](hero-desk-step-2-desktop.png) | identical | R, 511 / 8 |
| [hero-desk-step-3-desktop.png](hero-desk-step-3-desktop.png) | identical | identical |
| [hero-desk-step-4-desktop.png](hero-desk-step-4-desktop.png) | identical | identical |
| [hero-desk-still-desktop.png](hero-desk-still-desktop.png) | identical | identical |
| [hero-desk-still-mobile.png](hero-desk-still-mobile.png) | identical | identical |
| [publish-end-desktop.png](publish-end-desktop.png) | identical | identical |
| [publish-end-mobile.png](publish-end-mobile.png) | identical | identical |
| [publish-step-1-mobile.png](publish-step-1-mobile.png) | R, 6,740 / 21 | R, 6,731 / 16 |
| [publish-still-desktop.png](publish-still-desktop.png) | identical | identical |
| [publish-still-mobile.png](publish-still-mobile.png) | identical | identical |
| [refine-end-desktop.png](refine-end-desktop.png) | identical | A, 4 / 1 |
| [refine-end-mobile.png](refine-end-mobile.png) | identical | identical |
| [refine-step-1-desktop.png](refine-step-1-desktop.png) | identical | identical |
| [refine-step-1-mobile.png](refine-step-1-mobile.png) | identical | identical |
| [refine-step-2-desktop.png](refine-step-2-desktop.png) | identical | identical |
| [refine-step-3-desktop.png](refine-step-3-desktop.png) | A, 4 / 1 | identical |
| [refine-step-4-desktop.png](refine-step-4-desktop.png) | R+A, 197 / 6 | R+A, 197 / 6 |
| [refine-step-5-desktop.png](refine-step-5-desktop.png) | identical | A, 4 / 1 |
| [refine-still-desktop.png](refine-still-desktop.png) | identical | identical |
| [refine-still-mobile.png](refine-still-mobile.png) | identical | identical |
| [tables-end-desktop.png](tables-end-desktop.png) | identical | identical |
| [tables-end-mobile.png](tables-end-mobile.png) | identical | identical |
| [tables-step-1-mobile.png](tables-step-1-mobile.png) | identical | identical |
| [tables-still-desktop.png](tables-still-desktop.png) | identical | identical |
| [tables-still-mobile.png](tables-still-mobile.png) | identical | identical |
| [themes-end-desktop.png](themes-end-desktop.png) | T, 23,564 / 246 | T, 23,564 / 246 |
| [themes-end-mobile.png](themes-end-mobile.png) | identical | identical |
| [themes-step-1-mobile.png](themes-step-1-mobile.png) | identical | identical |
| [themes-still-desktop.png](themes-still-desktop.png) | identical | identical |
| [themes-still-mobile.png](themes-still-mobile.png) | identical | identical |

## Checks and recordings

- `bun install --frozen-lockfile`: passed in both worktrees.
- `bun run --cwd apps/site build`: passed in both worktrees, including 41 build-acceptance tests on the branch and 40 on main.
- `bun run lint`: passed, with two existing `noImportantStyles` warnings at `apps/site/src/components/landing/desk/desk.css:290` and `apps/site/src/styles/global.css:196`.
- `bun run --cwd apps/site check`: passed, with 0 errors, 0 warnings and 0 hints across 45 Astro files.
- Primary capture and both recordings: **2 passed, 9.2 minutes**. Command: `PORT_E2E=4342 bunx playwright test -c apps/site/playwright.baseline.config.ts --output=/private/tmp/claude-501/s/281821523121/scratchpad/retake-baseline-results`.
- Complete branch repeat: **2 passed, 4.9 minutes**. Command: `PORT_E2E=4344 LANDING_BASELINE_DIR=/private/tmp/claude-501/s/281821523121/scratchpad/baseline-repeat-v2 LANDING_BASELINE_VIDEO=off bunx playwright test -c apps/site/playwright.baseline.config.ts --output=/private/tmp/claude-501/s/281821523121/scratchpad/retake-repeat-results`.
- Complete main capture: **2 passed, 4.9 minutes**. Command, in the temporary main worktree: `PORT_E2E=4346 LANDING_BASELINE_DIR=/private/tmp/claude-501/s/281821523121/scratchpad/baseline-main-v2 LANDING_BASELINE_VIDEO=off bunx playwright test -c apps/site/playwright.baseline.config.ts --output=/private/tmp/claude-501/s/281821523121/scratchpad/retake-main-results`.
- Normal gate discovery: `bunx playwright test -c apps/site/playwright.config.ts --list` listed 152 tests in five files, excluding this support capture.
- Inventory regeneration: all 28 requested browser-test files are listed. Source hand checks on UndoButton (2, 1, 2) and CheckRow (5, 9, 3) agree.
- PNG comparison: both sets contain exactly the same 62 filenames and dimensions; all 124 image pairs were compared.
- Desktop video: VP9, 1280 by 800, 133.040 seconds. Sampled frames and the final footer were inspected.
- Phone video: VP9, 412 by 838, 127.160 seconds. The Pixel 7 browser viewport and requested video size were 412 by 839; Playwright encodes an even height. Sampled frames and the final footer were inspected.
- `git diff --check`: passed.

## Look closer and open

The 12 non-identical repeat images in the table are the noise list for phase 2. Themes' desktop end deserves the closest visual comparison because its placement difference covers the chart rather than only the ring or a few border pixels. Mobile mid-run Annotate and Publish retain tap-ring noise; every mobile end is stable across both comparisons.

Agents' end was initially hard to reach because stacked layouts contain both the actual playback container and a hidden static fallback. Selecting the nonstatic visibility gate and keeping it in view resolves the capture. Both complete branch image runs and the main run reached Replay.

Publish has no shared Demo controls group; its native Tablet toolbar/readout is the mid-run target. Themes uses its own Pause and a full cycle instead of Replay. These product-specific controls are documented in [README.md](README.md).

During script development, the mobile probe failed when it expected a shared playbar on Publish, then a tail probe failed on Agents' duplicate static/live selector. The corrected Agents-only probe passed, followed by both complete image comparison runs. No product changes were needed.

Open: none. The WIP commit is retained; all follow-up changes are uncommitted. No product code, existing test or normal Playwright config changed, and nothing was pushed.
