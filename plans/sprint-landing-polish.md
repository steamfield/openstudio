# Sprint: landing demo polish

Branch: `sprint/landing-polish` off `main`. Three Codex lanes (gpt-6.1-sol, through foreman), each in its own worktree with disjoint files; each lane gets an opus `ce:code-reviewer` pass before it lands. The orchestrator runs the site gate once after all three land, checks the page in the browser, then merges to `main` and pushes (Cloudflare deploys `main`).

## Causes found

1. Hero desk snaps open. `use-demo-pointer` resets the desk to its start state as soon as GSAP loads, which is usually while the hero is still fading in. `HeroDesk` shows the build-time still only for the end-state project, so the reset hides it; `useLiveChart` refuses to mount until the hero's entrance has finished. For the rest of the fade the paper is an empty 1.5rem box, then the chart draws and the desk jumps to full height.
2. Typed titles appear only when typing ends. `HeroDesk`, `DataDemo` and `RefineDemo` keep typed text as a draft and redraw the chart only on the `complete` keystroke (and on Enter/blur for readers). The editor redraws on every keystroke.
3. The data demo stops after one pick and a title.
4. The refine demo's stacked area plots renewables (10 to 14%) as a thin band on a 0 to 100 axis, so the change its title claims barely shows.

## Lanes

| Lane | Fixes | Owns |
| --- | --- | --- |
| A hero | 1, and 2 for the desk | `apps/site/src/components/landing/desk/`, `apps/site/src/landing/desk.ts`, `apps/site/src/components/shared/use-live-chart.ts` |
| B data | 3, and 2 for the data demo | `apps/site/src/components/landing/data/`, `apps/site/src/landing/data.ts` |
| C refine | 4, and 2 for refine | `apps/site/src/components/landing/refine/`, `apps/site/src/landing/refine.ts`, `apps/site/src/landing/copy.ts` (refine words only), `apps/site/src/components/shared/demo-desk.css` |

A: mount the hero's live chart without waiting for the entrance (an opt-out option on `useLiveChart`, default unchanged), and keep the still on the paper until the live chart has drawn whatever state the desk is in, so the paper is full height from first paint. The Title field's text redraws the chart's title on every keystroke; committing still records one Undo step.

B: the script becomes: Use the sample table, pick Bar, edit two cells in the paste box (seats move between two parties so the total stays 300 and the title stays true), the chart redraws with each edited value, pick Column, pick Donut, then type Title, Subtitle and Source, each redrawing per keystroke. New Subtitle and Source fields commit through the editor's operations. Editing the table no longer drops the title. The end state (server render and stills) is the script's end.

C: replace the stacked area with a chart where the renewables change reads at a glance (expected: the same data as a line chart with Renewables highlighted; the lane renders and compares). Title and axis title redraw per keystroke. Copy that says "area" follows the new marks.

## Progress

- [x] A hero (97bbf7d), plus settle waits for the first draw (pre-existing race that broke refine and annotate scripts)
- [x] B data (b24d624)
- [x] C refine (c49bdc2), line chart with Renewables highlighted
- [x] Gate (lint, typecheck, site and site-browser Vitest, build:deploy, routes and site Playwright) and browser check on the built site
