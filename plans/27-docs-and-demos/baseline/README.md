# Landing page parity capture

This is the phase 2 capture of `feat/demo-kit` at `8e1cbe14fa39796e27b29e6a91669e6f46f0f9a0` plus the uncommitted Annotate fix, taken on 2026-12-06 and compared with main at `3b3cc0db`. The task worktree is named `foreman/demo-p2-baseline`; its starting commit is the merged demo-kit commit above. The ten Annotate PNGs were retaken after the fix; the other 52 retain the initial phase 2 capture. These replace the older pre-kit and intermediate phone captures.

**46 of 62 pairs are pixel-identical.** The Annotate tick-label regression is fixed: its ten recaptured pairs differ only in the accepted radio controls. Other differences are minor border, line or pointer rasterization.

[comparison.md](comparison.md) contains the per-pair pixel results, visual explanations, local analytics payloads and commands. [test-inventory.md](test-inventory.md) is generated from the branch's browser test sources. `differences/` contains paired main and branch crops for every differing image, plus a difference mask and the before/after axis detail. `axis-transition-evidence.json` records the diagnosis. Videos remain outside the repository.

From the worktree root:

```sh
bun install --frozen-lockfile
bun run --cwd apps/site build
LANDING_BASELINE_DIR=/absolute/capture/directory \
LANDING_BASELINE_VIDEO=/absolute/landing-played.webm \
LANDING_BASELINE_PHONE_VIDEO=/absolute/landing-played-phone.webm \
PORT_E2E=4433 \
bunx playwright test -c apps/site/playwright.baseline.config.ts \
  --output /absolute/playwright-artifacts
```

Set `LANDING_BASELINE_VIDEO=off` to skip both videos. Use a separate Playwright output directory for each run. The support config inherits the site's desktop and Pixel 7 projects and serves the built site with Astro preview. Normal e2e discovery excludes this script.

The branch recordings were retaken after the Annotate fix:

- Desktop: `/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played.webm`.
- Phone: `/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played-phone.webm`.

Both builds ran on the same Mac: macOS 27.2.1 (26B131), arm64, Bun 1.4.2, Playwright 1.65.1 and Chromium 159.0.8154.6. Desktop uses 1280 by 800 at scale 1. Pixel 7 uses 412 by 839 at scale 2.625, touch and a coarse pointer. PNG coordinates in the comparison are device pixels. Phone video encoding rounds the odd viewport height down to an even number.

| Island | Still and end, both viewports | Desktop settle frames | Phone mid-run | PNGs |
| --- | ---: | ---: | ---: | ---: |
| HeroDesk | 4 | 4 | 1 | 9 |
| DataDemo | 4 | 8 | 1 | 13 |
| RefineDemo | 4 | 5 | 1 | 10 |
| AnnotateDemo | 4 | 5 | 1 | 10 |
| TablesDemo | 4 | 0 | 1 | 5 |
| PublishFrame | 4 | 0 | 1 | 5 |
| ThemesCarousel | 4 | 0 | 1 | 5 |
| AgentsDemo | 4 | 0 | 1 | 5 |
| Total | 32 | 22 | 8 | 62 |

Stills disable JavaScript and reduce motion to retain the server-rendered SVG. Played screenshots load every declared font before releasing the island modules. They use the real playback pace, observe cancellation of the real 5000 ms settle deadlines, pause through the public controls, and resume through Play. No product module, fast timing or Vitest helper is injected.

Each screenshot waits for fonts, finite CSS transitions and a cleared OpenChart transition flag and two consecutive identical decoded pixel frames; the saved PNG retains Playwright's original bytes.

Whole-section stills and ends use fixed document clips. Phone mid-run frames retain the viewport and show the current controls. Compact HeroDesk, RefineDemo and AnnotateDemo center the whole island for their 85% visibility gate; DataDemo and TablesDemo position their chart stage. The touch arrow is present on the current main and branch. Publish retains its own toolbar and responsive frame.

| Phone frame | Paused state |
| --- | --- |
| HeroDesk | Settle 1, Grouped column |
| DataDemo | Settle 2, Conservatives |
| RefineDemo | Settle 3, Title |
| AnnotateDemo | Settle 2, Highlight Amazon |
| TablesDemo | Settle 2, Search |
| PublishFrame | Settle 2, Tablet radio and width readout |
| ThemesCarousel | Quarterly focus |
| AgentsDemo | First completed OpenData import, imported table loaded |

Desktop settles follow every redraw and selection boundary: hero (4), data (8), refine (5), annotate (5). Themes loops, so its end is a complete Broadsheet, Quarterly, Loud, Broadsheet cycle paused at the final focus change. Other demos end at Replay. Agents targets its live, nonstatic container and keeps it centered as the transcript grows.

The inventory parses all 41 `*.browser.test.tsx` files under `src/components/landing/` and `src/demo/`. Counts are literal assertion call sites, with shared helpers listed separately; they are not executed assertion totals.
