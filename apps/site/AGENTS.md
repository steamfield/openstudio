# OpenStudio site

The marketing and documentation site at https://studio.steamfield.io: the landing page at `/`, guides under `/docs/`, the blog at `/blog/` with an RSS feed, and search over docs and posts. The editor itself is `apps/web`; from phase 4 of `plans/archive/deliver-landing-site.md` it is served from `/app/` on the same host. Built with Astro 7, static React islands and Tailwind 4. The site began as a copy of the OpenChart site and keeps its structure.

Repository-wide rules still apply: the root `AGENTS.md`, `.claude/rules/testing.md` and `DESIGN.md` (its Site section covers this app).

## Commands

Run from `apps/site/` after `bun install --frozen-lockfile` at the repository root.

| Command                                 | What it does                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `bun run dev`                           | Astro dev server on 4321 (no search index; build and preview to try search)                                                    |
| `bun run check`                         | The workspace `tsc` over `.ts` and `.tsx`, then `astro check` over `.astro` (through `tsconfig.astro.json`)                    |
| `bun run build`                         | Static build into `dist/`, then the acceptance tests in `tests/` (`tests/build/`, `tests/docs/`, `tests/walkthrough/`) over it |
| `bun run preview`                       | Serve `dist/`                                                                                                                  |
| `bun run e2e`                           | Playwright against `dist/`, building first when `dist/index.html` is missing                                                   |
| `bunx vitest run --project site <file>` | One unit test file, from the repository root                                                                                   |
| `bunx playwright test e2e/<file>`       | One browser spec, after a build                                                                                                |

Biome runs from the root (`bun run lint`) and skips `.astro` files.

## Where things live

```
src/config.ts          name, URLs, nav, footer, docs areas and sections, blog tags
src/demo/registry.ts   demo entries and their hydrating island names; metadata loads lazily
src/landing/copy.ts    landing words: headline, lede, section headings in page order, run options
src/content/docs/      site-only docs pages (.mdx), grouped by section
src/content.config.ts  collections: site docs, the repository's docs/*.md that declare a `section`, blog posts
src/content/blog/      posts; the file name is the slug; a lead image lives in public/blog/
src/lib/               docs navigation and Markdown exports, Markdown plugins, blog, search areas, analytics, consent
src/components/        landing sections, docs chrome, blog parts, the search dialog
src/components/docs/home/  the docs home's words (home-copy), area and step data (home-data) and build-time charts (home-charts); its page is src/pages/docs/index.astro
src/layouts/           BaseLayout (head, CSP-hashed inline scripts, analytics), DocsLayout, BlogLayout
src/pages/             landing, docs and their .md exports, blog, llms files, social cards, robots, 404
src/scripts/           browser code: theme, copy buttons, outline spy; inline/ holds the scripts that run before paint
src/integrations/      pagefind.ts writes dist/pagefind/ at the end of every build
tests/                 acceptance tests over dist/, by domain: build/ (the built pages, CSP and analytics), docs/, walkthrough/; helpers/ and fixtures/ are shared
e2e/                   Playwright and axe
```

## Conventions

- To dock an island, pass `dock` to `useDemo`, render `<DemoPlaybar>` last in the chart's block, and render the panel's `<DemoControl>` only while `!player.docked`, so the island keeps one demo control. Test captions with `recordBarCaptions` from `src/demo/test/landing-demo.ts`. The contract is in `src/demo/react/use-demo.ts`.
- Nothing lists pages by hand. A repository doc becomes a page when its frontmatter declares `section` (and `slug`, `order`); navigation, pager, Markdown exports, `llms.txt`, sitemap and social cards derive from the collections. Contributor docs (`docs/architecture.md`, `docs/testing.md`, `docs/authoring.md`, `docs/mcp-architecture.md`) stay unpublished; links to them go to GitHub.
- `src/lib/collection.ts` is the only `astro:content` import outside routes. `src/lib/analytics.ts` is the only `posthog-js` import.
- Only components named in `src/demo/registry.ts` hydrate. A docs page hydrates exactly the islands of the demos its MDX names with `<Walkthrough demo="...">` (zero until a page uses one), and `src/docs-demos/**` metadata modules (the `.ts` files) import no React, GSAP or DOM-only module; `tests/build/` and `src/site-boundary.test.ts` enforce both. A blog post hydrates nothing unless its MDX places a figure (`<BlogFigure figure={...} />`, `<AnnotateTry />` from `src/components/blog/demos/`, contract in `figure-types.ts`), and then only islands registered as `blog` kind plus `PublishFrame` and `AnnotateDemo`.
- No third-party script runs. Astro's `security.csp` writes a CSP meta tag that hashes every script and style it emits; scripts and styles written `is:inline` are hashed through `src/scripts/inline/hashes.ts`. Add an inline script or style there or the browser blocks it; `tests/build/build-blog-csp-analytics.test.ts` fails on one without its hash. Style attributes are allowed (Shiki colors code with them).
- PostHog loads nothing from its CDN (`disable_external_dependency_loading`). An extension it needs, such as web vitals, is imported into the bundle in `analytics.ts`.
- Colors are tokens in both theme blocks of `src/styles/global.css`. Motion uses `@steamfield/ui/reveal` roles; without JavaScript or under reduced motion nothing starts hidden.
- Component stylesheets (such as `landing/desk/desk.css`) are Tailwind: `@reference` global.css, then `@apply` inside `@layer components`, with a plain declaration only where no utility exists. The `site-browser` Vitest project runs `@tailwindcss/vite` as the build does, and a browser test imports `src/styles/global.css` (and the fonts its section loads) so an island lays out at its real size.

## Errors

Content mistakes fail the build with a typed error that names the file: `DuplicatePageError`, `UnknownSectionError`, `InvalidRepoDocError`, `PageLocationError`. The landing demos' build-time data does the same: `UnknownThemeError` (src/landing/themes.ts names a built-in theme core lacks), `ThemeRefusedError` (`theme.apply` refuses a section theme, naming its `.theme.json` file) and `MissingPresetError` (core lacks a width the publish section offers). A production build (`WORKERS_CI_BRANCH` or `CF_PAGES_BRANCH` is `main`) without `PUBLIC_POSTHOG_KEY` fails in `astro.config.mjs`. Analytics is otherwise optional: a blocked SDK leaves it off without rejecting.

## Analytics

Without `PUBLIC_POSTHOG_KEY` the SDK never loads (dev, tests, previews). Consent comes from the shared Steamfield banner (`sf-consent`). Until Accept, PostHog runs cookieless: pageviews, autocapture clicks without input values and web vitals. After Accept it keeps a cookie on this host only and adds heatmaps. There is no session recording. Every event carries `site: "openstudio"`.

- `outbound_clicked` records an activation of a link to OpenStudio on GitHub, with the repository, page surface and link kind.
- `cta_clicked` records an activation of a same-origin editor link, with the page surface.
- `install_copied` records a successful copy of the Git clone command in Run Options, with the method and section.
- `chart_link_opened` comes from the hosted editor's `apps/web/src/app/link-analytics.ts`, which posts directly without the SDK or storage. It reports the source label, form and outcome, plus the referring host when the page was opened from a link on another site. It never sends the address, chart or error message.
