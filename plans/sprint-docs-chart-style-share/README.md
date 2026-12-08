# Sprint: chart, style, share and assistant docs (plan 27 phases 6 and 7)

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 1796651668. Timebox: none given (user: be efficient). Landing branch: sprint/docs-chart-style-share.
Gate: the full gate in root `AGENTS.md`, plus the six Linux Vitest shards on rr prod.
Filtered tests: `bun run test -- <paths>`; build acceptance: `bun run --cwd apps/site build`; D6: `bun run test:e2e -- e2e/docs-demo-labels.spec.ts -g "<demo id>"`. Typecheck: `bun run typecheck && (cd apps/site && bun run check)`.
Worktree setup: `bun install --frozen-lockfile`.
Demo: `bun run --cwd apps/site build && bun run --cwd apps/site preview`, then /docs/make-the-chart/choose-a-chart-type/ and the other new pages.

## Spec

Plan 27 phase 6 and phase 7 (`plans/27-docs-and-demos/05-product-docs.md`, walkthroughs W7 to W15 in `walkthrough-catalog.md`). Lanes are Codex runs through foreman (gpt-6.1-sol), reviewed by opus ce:code-reviewer after landing. Contracts live in the session scratchpad (`contracts/p6/`).

- Shared wiring is the orchestrator's, done at landing: `apps/site/public/_redirects`, `apps/site/e2e/routes.spec.ts`, `USE_PAGES` in `apps/site/tests/docs-guides.test.ts`, the pins in `apps/site/tests/build.test.ts`, `START_PAGES`, deleting the six old `editor/*.mdx` pages and the transitional `editor` section in `apps/site/src/config.ts`, and inserting the captures lane's images into the W8, W14 and W15 pages.
- Scaffold: shared `SelectRow` and `SwitchRow` lookalikes, so lanes don't each write a select.
- Not in this sprint: the five-tester session (needs people; phase 7 ships before it, by the user's call).

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 | Committed | Plan 27 phases 6 and 7: nine lanes in parallel | contracts in the session scratchpad |

### Cut line: Deferred (ask before starting)

- **The five-tester session** - Deferred because it needs five people using the docs.

## Phases

### Phase 1: Make the chart, Style, Share, The assistant

Demo: /docs/make-the-chart/choose-a-chart-type/ and the ten other new pages
Scaffold: 75a2b8fb

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/site/src/docs-demos/make-the-chart/choose-a-chart-type/, apps/site/src/content/docs/make-the-chart/choose-a-chart-type.mdx, apps/site/src/demo/editor-look/TypeGrid.tsx, apps/site/src/demo/editor-look/SuggestionRow.tsx, apps/site/src/demo/player/ | gpt-6.1-sol | merged | foreman/docs6-w7 | describeDemo, D6, scrollWithin tests |
| b | M | apps/site/src/docs-demos/make-the-chart/highlight-and-color/, apps/site/src/content/docs/make-the-chart/highlight-and-color.mdx | gpt-6.1-sol | merged | foreman/docs6-w8 | describeDemo, D6 |
| c | M | apps/site/src/docs-demos/make-the-chart/axes-labels-sorting/, apps/site/src/content/docs/make-the-chart/axes-labels-sorting.mdx | gpt-6.1-sol | merged | foreman/docs6-w9 | describeDemo, D6 |
| d | M | apps/site/src/docs-demos/make-the-chart/notes-and-text/, apps/site/src/content/docs/make-the-chart/notes-and-text.mdx, apps/site/src/demo/editor-look/ToolButtons.tsx | gpt-6.1-sol | merged | foreman/docs6-w10 | describeDemo, D6 |
| e | M | apps/site/src/docs-demos/make-the-chart/tables/, apps/site/src/content/docs/make-the-chart/tables.mdx, apps/site/src/demo/editor-look/ShowAsRow.tsx | gpt-6.1-sol | merged | foreman/docs6-w11 | describeDemo, D6 |
| f | M | apps/site/src/docs-demos/style/use-a-theme/, apps/site/src/content/docs/style/use-a-theme.mdx, apps/site/src/demo/editor-look/ThemeList.tsx | gpt-6.1-sol | merged | foreman/docs6-w12 | describeDemo, D6 |
| g | L | apps/site/src/docs-demos/share/, apps/site/src/content/docs/share/, apps/site/src/demo/editor-look/EmbedPanel.tsx | gpt-6.1-sol | merged | foreman/docs6-share | describeDemo, D6 for W13 and W14 |
| h | M | e2e/support/docs-captures.ts, e2e/docs-captures.spec.ts, apps/site/src/assets/docs-captures/, apps/site/src/content/docs/style/make-your-house-theme.mdx | gpt-6.1-sol | merged | foreman/docs6-captures | captures regenerate, build passes |
| i | M | apps/site/src/docs-demos/assistant/, apps/site/src/content/docs/assistant/ | gpt-6.1-sol | merged | foreman/docs6-assistant | describeDemo, D6 for W15; diagram page builds |

## Log
- Scaffold: shared `SelectRow` and `SwitchRow` lookalikes with browser tests (mutations: name order and inert open caught; the switch's inert guard is redundant with native `disabled`).
- 2026-12-07: all lanes merged; stills purge (D7) across W1 to W15; opus final review returned 22 findings, all fixed in lane docs6-fixes. Linux shards found two cost timeouts this sprint caused (site boundary walk, walkthrough contract case 4), both fixed. Merged to main as b76bfd62; site e2e then caught Pagefind matching the lone "Z" on the sorting page (fixed in 11be3027, and the AGENTS.md gate now runs the site's Playwright suite). CI green on 11be3027, deployed and checked live. Pre-existing on main under six concurrent shards: landing data demo "after a full play" and hero desk "stacked panels" time out; they pass on CI's separate runners.
