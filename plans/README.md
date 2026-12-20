# OpenStudio roadmap

Updated 19 December 2026 against `main` at `718436aa`. [Completed plans and delivery records](archive/README.md) · [Original roadmap and research](archive/roadmap-2026-12-19.md)

A newsroom can run OpenStudio in Docker, invite members, organize charts into projects and download images, data and interactive embeds. **The next milestone is hosted publishing.** A reporter should be able to paste an embed into a story once and correct the chart later without changing the story.

## What to work on next

Follow the Phase 2 order below. The accounts release covered RFC 12 phases 1–5. Phase 6 is next in the roadmap. The publishing design already has the accounts, embed runtime and server rendering it needs.

| Order | Plan | Next delivery |
| --- | --- | --- |
| 1 | [12 · Self-hosted server](12-self-hosted-server.md) · [RFC phase 6](technical/12-self-hosted-server.md#phases) | Add OIDC sign-in, the Sign-in admin page and SMTP for invitations and password resets. Keep link-based setup available. |
| 2 | [13 · Publish and hosted embeds](13-publish-and-hosted-embeds.md) · [28 · Technical design](28-publishing-to-cloudflare.md#phases) | Follow the [delivery plan](deliver-hosted-publishing.md). Ship publish, republish and unpublish on a self-hosted server with disk storage and stable URLs. Then add R2 storage, followed by the invitation-only public demo. |
| 3 | [14 · Live data](14-live-data.md) | Refresh from a spreadsheet or CSV URL. Keep the last good version online if a refresh fails. |
| 4 | [22 · Datawrapper import](22-import-from-datawrapper.md) | Import a desk’s existing charts and report which settings need attention. |
| 5 | [15 · Teams and collaboration](15-teams-and-collaboration.md) | Build sharing permissions, roles, locking and history on the existing library and projects. |
| 6 | [16 · API, CLI and MCP](16-api-and-automation.md) | Extend the existing local server and MCP tools with the public API, automation CLI and remote publishing workflow. |

Plans 13 and 28 describe one delivery. Before interface work, add the request-access, admin requests and browser-only Publish boards alongside [PublishHosted](design/mocks/PublishHosted.dc.html). Review the isolation of published pages before release. The [Tunnel hostname and reporting channel](28-publishing-to-cloudflare.md#open-decisions) are still open for the demo.

## Other open work

| Plan | Progress and remaining work |
| --- | --- |
| [11 · Export and embed](11-export-and-embed-bundle.md) · [RFC](technical/11-export-and-embed-bundle.md#phases) | Downloads, dark mode and theme fonts shipped. Tables still use a PNG fallback. Static HTML tables remain open. |
| [21 · OpenChart engine](21-openchart-engine-work.md) and [23 · Animated changes](23-animated-chart-changes.md) | Land engine changes before their consumers. Check ordinary transitions against the installed OpenChart version. Timed playback shipped separately. |
| [27 · Docs and demos](27-docs-and-demos/README.md) | All seven implementation phases landed. The five-tester session remains open. |
| [Blog articles](blog-seo-articles.md) | Eight published. Posts 2 and 4 remain drafts. |
| [29 · Timed sequence follow-ups](archive/deliver-animation-sequences.md#follow-ups) | Timed line charts shipped. Author and reader studies, provider trials and a physical phone measurement remain open. |

Phase 3 includes [17 · Stories and scrollytelling](17-stories-and-scrollytelling.md), which builds on timed steps and hosted publishing, and [18 · Flow, race and seat charts](18-flow-network-and-animated-templates.md), which needs further engine work.

## Recent deliveries

- **19 December** · [Library and projects](archive/32-library-and-projects/delivery.md) passed browser and Docker acceptance checks. Search, filing, project navigation, bulk actions, Trash and first-run examples are available. Chart and table previews followed in `f4955868`.
- **17–19 December** · The assistant gained [follow-up fixes](archive/assistant-followups.md), [usage and progress](archive/assistant-usage.md) and [chart review](archive/assistant-chart-review.md). [Social sizes and per-size edits](archive/deliver-social-sizes.md) shipped. The [friction tracker](archive/friction-improvements/README.md#progress-and-next-work) closed all 36 findings.
- **15 December** · [Timed line charts](archive/29-timed-chart-sequences.md#what-works-today) shipped with step editing, agent previews and portable playback.
- **8–9 December** · [Docker image v0.1.0](archive/26-docker-image-and-self-hosting.md), [accounts and workspace administration](archive/deliver-self-hosted.md) and [maps](archive/deliver-maps.md) shipped.

The [archive index](archive/README.md) also covers the editor foundation, data, chart types, themes, the assistant, local mode, MCP, site work and testing.

## How to maintain the plans

Keep a product plan here while it has unfinished scope. Link its [technical RFC](technical/README.md), execution plan and design boards from the header. Update the status and roadmap at each landing. Move completed records to [the archive](archive/README.md) with their supporting files, update incoming links and list any open follow-ups here. Leave shared design assets in [design](design/).

## Design assets

[DESIGN.md](../DESIGN.md) sets the visual rules. Use the [design system](https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr), [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) and [local boards](design/mocks/). The app uses [tokens.css](../apps/web/src/styles/tokens.css) and [shared fonts](../packages/fonts/files/).

Before interface work, match each control to an operation, route or command in the plan. Keep pending engine features off the board. Use the spec’s copy, mark proposed copy and record the state and RFC section on each board. Resolve disagreements between the board and the plan before implementation.

## Rules that apply to every spec

- OpenChart draws the chart. Add missing rendering capabilities in the engine first.
- Every chart edit goes through the same validated operations for people, the assistant and external tools. Follow the [project format and save rules](../AGENTS.md#invariants).
- Publish only the data the reader needs and show authors what will be shared. Reject stale server writes visibly.
- Keep browser-only editing available. Support the author’s own assistant key and the workspace’s managed providers where configured.
- Cover changes through the real interfaces using the [testing guide](../docs/testing.md) and [test map](../docs/test-map.md).

The [product decisions](archive/roadmap-2026-12-19.md#decisions-already-made) and [scope exclusions](archive/roadmap-2026-12-19.md#not-planned) remain the background for new plans. Later decisions in a feature’s own plan take precedence.
