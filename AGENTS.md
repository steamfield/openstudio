# OpenStudio agent notes

Before writing or changing any test, read `.claude/rules/testing.md` and follow it. The test harness is described in `docs/testing.md`.

Source layout and import direction: `docs/architecture.md`. The editor is in `apps/web`,
the pure domain in `packages/core`, and cross-package imports use package names.
Run the root scripts from the worktree root; Vitest covers core, web-node and web-browser.
