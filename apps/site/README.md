# OpenStudio site

The landing page, docs and blog for OpenStudio, served at https://studio.steamfield.io. Static, built with [Astro](https://astro.build).

```bash
bun install --frozen-lockfile   # at the repository root
cd apps/site
bun run dev                     # http://localhost:4321
```

A Markdown file in the repository's `docs/` becomes a page when its frontmatter declares `section`, `slug` and `order`; site-only pages are `.mdx` files under `src/content/docs/<section>/`. Posts are Markdown files under `src/content/blog/`. Search is a [Pagefind](https://pagefind.app) index written by every build, so try it with `bun run build && bun run preview`.

`AGENTS.md` has the commands, layout and conventions.
