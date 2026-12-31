# OpenStudio roadmap

Updated 26 December 2026 in the [organization hosting merge](archive/34-enterprise-hosting.md). [Completed plans and delivery records](archive/README.md) · [Original roadmap and research](archive/roadmap-2026-12-19.md)

A newsroom can run OpenStudio in Docker, invite members, sign in with an organization and publish a chart at a stable address. Corrections keep the same embed code. The default installation serves reader files from disk. No cloud account is required.

## What to work on next

Verify the optional public deployment before opening the demo to visitors. **Live data is the next product milestone.** It can use the same publishing path as a manual correction.

| Order | Plan | Next delivery |
| --- | --- | --- |
| 1 | [28 · Storage and demo](28-publishing-to-cloudflare.md#phases) | The private Docker trial passed through access approval, chart transfer, publishing and sign-out. Verify the public host, cost and onboarding before launch. |
| 2 | [14 · Live data](14-live-data.md) | Refresh from a spreadsheet or CSV URL. Keep the last good version online if a refresh fails. |
| 3 | [22 · Datawrapper import](22-import-from-datawrapper.md) | Import a desk’s existing charts and report which settings need attention. |
| 4 | [15 · Teams and collaboration](15-teams-and-collaboration.md) | Build sharing permissions, roles, locking and history on the existing library and projects. |
| 5 | [16 · API, CLI and MCP](16-api-and-automation.md) | Extend the existing local server and MCP tools with the public API, automation CLI and remote publishing workflow. |

### Charts an agent makes for a site

Two phases, both drafts. They share the agent's calls, the chart ids and the line in the page.

| Phase | Plan | At its end |
| --- | --- | --- |
| 1 | [35 · Charts in a site's repository](35-charts-in-a-repo.md) · [RFC](technical/35-charts-in-a-repo.md) | An agent and a person make a chart in a folder of the site's repository, and the site draws the file. OpenData Labs is the first user. Lands first. |
| 2 | [36 · Live charts](36-live-charts.md) · [RFC](technical/36-live-charts.md) · [architecture](technical/36-architecture.md) | The chart is published from OpenStudio and embedded, and a republish updates every page. Adds agent publishing, including updates to live charts, embeds that follow the page, previews and restore. Its last stage finishes plan 28's public host. |

Live data, import and teams follow phase 2 for a full alternative to Datawrapper. Live data can start sooner, since it needs only today's publishing path.

[Plan 13](archive/13-publish-and-hosted-embeds.md) and plan 28 share a [delivery record](archive/deliver-hosted-publishing.md). The [access and account boards](design/mocks/AccountPublishing.dc.html) accompany [Publish](design/mocks/PublishHosted.dc.html). A public rollout needs a hostname. Whoever runs an instance pays for its readers, and [plan 36's RFC](technical/36-live-charts.md#cost-and-cdn) compares CDNs.

## Other open work

| Plan | Progress and remaining work |
| --- | --- |
| [39 · Assistant tray follow-ups](archive/39-assistant-tray/delivery.md#follow-ups) | All 21 findings are fixed. Checking the facts in prose answers, chart ideas on monthly tables, a real OpenData consent on Docker and four code splits remain open. |
| [37 · Embed performance](37-embed-performance/README.md) | Measure reader downloads and compare OpenChart packaging, font and fallback changes before rollout. |
| [11 · Export and embed](11-export-and-embed-bundle.md) · [RFC](technical/11-export-and-embed-bundle.md#phases) | Downloads, dark mode and theme fonts shipped. Hosted tables include an HTML fallback. Downloaded tables still use PNG. Static HTML tables remain open. |
| [21 · OpenChart engine](21-openchart-engine-work.md) and [23 · Animated changes](23-animated-chart-changes.md) | Land engine changes before their consumers. Check ordinary transitions against the installed OpenChart version. Timed playback shipped separately. |
| [27 · Docs and demos](27-docs-and-demos/README.md) | All seven implementation phases landed. The five-tester session remains open. |
| [33 · Chart link follow-ups](archive/33-chart-links.md#follow-ups) | Links that open an OpenChart spec in Studio shipped. The four new statistics functions for the assistant and MCP tools, links opened before server setup finishes, and links to stored charts remain open. |
| [34 · Hosting follow-ups](archive/34-enterprise-hosting.md#follow-ups) | On main; 0.2.0 isn't released yet and waits for npm publishing to be set up. Trying Entra ID, Okta and the AWS template on live accounts, CloudFront purge, a way to recover a sole admin without a password, and unlinking a member's organization sign-in remain open. |
| [Blog articles](blog-seo-articles.md) | Eight published. Posts 2 and 4 remain drafts. |
| [29 · Timed sequence follow-ups](archive/deliver-animation-sequences.md#follow-ups) | Timed line charts shipped. Author and reader studies, provider trials and a physical phone measurement remain open. |

Phase 3 includes [17 · Stories and scrollytelling](17-stories-and-scrollytelling.md), which builds on timed steps and hosted publishing, and [18 · Flow, race and seat charts](18-flow-network-and-animated-templates.md), which needs further engine work.

## Recent deliveries

- **30 December** · Follow-ups to the editor audit: tables of states, counties or countries suggest a map, a type switch that only drops line styles goes ahead with an Undo notice, the assistant reopens after a reload, and an unreadable saved conversation says so.
- **30 December** · Hands-on editor audit: notes typed on a new chart stay, and colors, highlights, line styles and notes follow a renamed column, a corrected value and a trip through Table or Percent. Replacing data and swapping rows name what they drop, and publishing says which columns leave. Split bars share one scale, and a Percent axis takes the percentages it shows. A note position being typed survives picking another note, and a drag wins over it. Each fix has a regression test. OpenChart moved to 10.1.0.
- **29 December** · [Assistant tray repairs](archive/39-assistant-tray/delivery.md): connecting OpenData returns to the waiting draft, row sharing can be allowed once, imports keep the author’s request, chart ideas can fetch a trend, claims are checked against their source, and risky color edits wait for approval.
- **29 December** · [Editing recovery and large charts](archive/safer-reloads.md) keeps reload warnings active for unsaved work and upgrades OpenChart to 10.0.2.
- **26 December** · [Chart links that open well](archive/deliver-link-friction.md): years in linked tables get line, area and column suggestions, phones can copy the link, and the sign-in page says a chart is waiting.
- **25 December** · [Hosting for an organization](archive/34-enterprise-hosting.md), version 0.2.0: staff sign in with the organization's account, charts publish to its own bucket and CDN, backups and an audit log run on their own, and the docs cover a team server, Kubernetes and AWS. A hosted service, where offered, is [one instance per customer](../docs/hosting-for-customers.md).
- **25 December** · [Chart links](archive/33-chart-links.md) open an OpenChart spec in Studio from any site, and survive sign-in. OpenChart moved to 10.0.0-rc.4.
- **20 December, local main** · [Self-hosted accounts](archive/12-self-hosted-server.md) now support optional organization sign-in and SMTP. Passwords and manual links still work without either service. [Hosted embeds](archive/13-publish-and-hosted-embeds.md) include version links, correction and takedown.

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
