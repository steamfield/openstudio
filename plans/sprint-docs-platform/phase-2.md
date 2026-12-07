# Phase 2 Briefs

Same opening rules as phase-1-mvp.md: read the 03 doc section, `experience.md`, `apps/site/AGENTS.md`, `.claude/rules/testing.md`, `DESIGN.md` "Site"; tests real, by role and text, seen failing once; no attribution lines.

## Lane 2/a: W1 live on its page

- **Goal:** W1 plays inside the walkthrough on `/docs/get-started/make-your-first-chart/`, and the page is rewritten as phase 5's reference page.
- **Contract:** `FirstChart`'s body becomes `<WalkthroughIsland demoId="docs/get-started/make-your-first-chart" title=... {...useFirstChart()} />` (lane 1/b's component, lane 1/c's hook). Wire the id in `Walkthrough.astro` per the spike result recorded in phase 1's log. Rewrite `src/content/docs/get-started/make-your-first-chart.mdx` per `plans/27-docs-and-demos/writing-guide.md` and experience.md "A product page": title, one-sentence lede, the walkthrough, "What happens when you paste", "If your chart doesn't come out right" (symptom, cause, fix table), "Next". Educator persona (`ce:writer` `references/educator.md`), then an ai-slop-writing pass; every label in the prose is the editor's exact label.
- **Key behaviors:** the page hydrates exactly one island (`FirstChart`); `tests/build.test.ts`'s policy rules now see a real walkthrough page. `tests/walkthrough-build.test.ts` (new): on every page whose MDX names a walkthrough, `not-prose` and `data-pagefind-ignore` on the wrapper, captions outside the ignored region, no `[data-copy-inline]` in the frame, `chapters × 2` still files present, at most three walkthroughs per page, and at least one walkthrough page exists. Axe on the W1 page in light and dark, with and without reduced motion, in `apps/site/e2e/site.spec.ts`.
- **Quick proof:** `bun run --cwd apps/site build`, `bun run --cwd apps/site e2e -- site.spec.ts`, `bun run test -- apps/site/src/docs-demos`.
- **Out of scope:** the Markdown export (2/c), D6 (2/b).

## Lane 2/b: D6 drift check

- **Goal:** 03 section 5 "The drift check (D6)": `e2e/docs-demo-labels.spec.ts` in `bun run test:e2e`.
- **Contract:** reads walkthrough entries from `apps/site/src/demo/registry.ts` metadata (pure modules only). For each walkthrough and chapter: seed the built editor with the project the chapter's checkpoint calls produce (helper in `e2e/support/docs-demos.ts`, reusing `openEditor` in `e2e/support/shell.ts` and the existing seeding pattern in `e2e/support/fixtures.ts`), go to the route and tab the checkpoint `ui` names, assert `getByRole(role, { name })` for each non-proxy target (failure names demo id, chapter and `role "name"`), and save a side-by-side capture to `test-results/docs-demo-drift/<demo>/<k>.png`. A self-test renames a target in a fixture demo and expects that failure message. Root `AGENTS.md` Code Review Rules gains: "An editor change that fails `e2e/docs-demo-labels.spec.ts` updates the demo's script or lookalike in the same PR."
- **Quick proof:** `bun run build && bunx playwright test e2e/docs-demo-labels.spec.ts`.
- **Out of scope:** any `apps/site` source; a missing editor label is reported to me, not worked around.

## Lane 2/c: Markdown export and the agent entry point

- **Goal:** 03 section 4 "Markdown export", plus a good entry point for agents (Riley: most docs readers are desktop or agents, and agents matter more than phones). Read `src/pages/llms.txt.ts`, `llms-full.txt.ts`, `docs/[...slug].md.ts` and `BaseLayout.astro` (it already links each page's `.md` as `rel="alternate"`).
- **Contract:** `mdxToMarkdown` parses string props and multi-line JSX (including the wrapping form), passes props to renderers; a `Walkthrough` renderer in a new `src/lib/walkthrough-markdown.ts`, registered in `GENERATED_COMPONENTS` (`src/lib/docs.ts`), writes `**Walkthrough: <title>**` and the numbered captions from the demo's pure metadata; a missing demo throws typed `UnknownDemoError` naming the page. The `.md` export carries the "Last updated" line when the HTML page does (`src/lib/last-updated.ts`). `llms.txt` follows the new tracks: Use, Run, Reference, each opening with its audience sentence (`docsHome` in `src/lib/docs.ts`), with Run first-listed pages naming how an agent connects (`agents/connect-an-agent`). No `.md` export or `llms*.txt` contains leftover JSX, an import line, or a relative link.
- **Quick proof:** `mdx-markdown.test.ts` (props, multi-line wrapping form, unknown component still fails, missing demo `UnknownDemoError`); `tests/walkthrough-markdown.test.ts` (new): the W1 page's `.md` and `llms-full.txt` list the seven steps and the last-updated line; every link in `llms.txt` resolves to a file in `dist/` served as Markdown; `llms.txt` groups by the three areas in order with their audience sentences; no export contains `<[A-Z]`, `import ` lines or relative links.
- **Out of scope:** page content, the walkthrough UI.
