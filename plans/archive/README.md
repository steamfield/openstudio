# Completed plans

[Active roadmap](../README.md) · [Roadmap before the 19 December 2026 update](roadmap-2026-12-19.md)

These records describe what shipped and how it was checked. Earlier proposals, estimates, review notes and checklists reflect the time they were written. Where a release covered part of a larger plan, the unfinished product plan stays on the active roadmap.

## Product plans

| Plan | Technical design | Delivery |
| --- | --- | --- |
| [01 · Design system](01-design-system.md) and [02 · Editor workflow](02-editor-workflow.md) | [Design rules](../../DESIGN.md) | [Editor shell](sprint-editor-shell.md) |
| [03 · Local library](03-chart-library.md) and [20 · Project format and operations](20-project-format-and-operations.md) | [Operation and evaluation contract](sprint-operations-library/phase-5-scaffold-contract.md) | [Operations and library](sprint-operations-library.md) |
| [04 · Data input and grid](04-data-input-and-grid.md) | In the sprint | [Data grid](sprint-data-grid.md) |
| [05 · Chart catalog](05-chart-catalog.md) | [RFC 05](technical/05-chart-catalog.md) | [Catalog](sprint-chart-catalog.md) |
| [06 · Refine](06-refine-controls.md) and [07 · Annotations](07-annotations-and-text.md) | [RFC 06](technical/06-refine-controls.md) and [RFC 07](technical/07-annotations-and-text.md) | [Refine and annotate](sprint-refine-annotate.md) |
| [08 · Maps](08-maps.md) | [RFC 08](technical/08-maps.md) | [Choropleth and symbol maps](deliver-maps.md) |
| [09 · Tables](09-tables.md) | In the sprint | [Tables](sprint-tables.md) |
| [10 · Themes and branding](10-themes-and-branding.md) | [RFC 10](technical/10-themes-and-branding.md) | [Themes, locale and dark mode](sprint-themes.md) |
| [12 · Self-hosted server](12-self-hosted-server.md) | [RFC 12](technical/12-self-hosted-server.md) | [Accounts, backups and assistant proxy](deliver-self-hosted.md) and [OIDC and SMTP](deliver-hosted-publishing.md) |
| [13 · Hosted embeds](13-publish-and-hosted-embeds.md) | [Storage and demo](../28-publishing-to-cloudflare.md) | [Publishing and corrections](deliver-hosted-publishing.md) |
| [19 · Assistant](19-ai-assistant.md) | [RFC 19](technical/19-ai-assistant.md) | [Initial release](sprint-assistant.md), [follow-ups](assistant-followups.md), [usage](assistant-usage.md) and [chart review](assistant-chart-review.md) |
| [24 · OpenData discovery](24-opendata-data-discovery.md) | In the product plan | [Discovery](deliver-opendata-discovery.md) and [new chart](sprint-new-chart.md) |
| [25 · Derived data](25-derived-data.md) | [RFC 25](technical/25-derived-data.md) | [Derived data](deliver-derived-data.md) |
| [26 · Docker image](26-docker-image-and-self-hosting.md) | In the delivery plan | [Public URL mode and GHCR release](deliver-docker-image.md) |
| [29 · Timed sequences](29-timed-chart-sequences.md#what-works-today) | In the product plan | [Timed line charts](deliver-animation-sequences.md) |
| [30 · Social sizes](30-social-sizes.md) and [31 · Size-specific edits](31-preset-specific-edits.md) | [RFC 30](technical/30-social-sizes.md) and [RFC 31](technical/31-preset-specific-edits.md) | [Preview, edits and export](deliver-social-sizes.md) |
| [32 · Library and projects](32-library-and-projects/proposal.md) | [Boards and renders](32-library-and-projects/mocks/README.md) | [Three phases and acceptance checks](32-library-and-projects/delivery.md) |
| [33 · Chart links](33-chart-links.md) | In the product plan | [Two phases, reviews and checks](33-chart-links.md#log) and [links that open well](deliver-link-friction.md) |
| [34 · Hosting for an organization](34-enterprise-hosting.md) | In the product plan | [Four phases, reviews and checks](34-enterprise-hosting.md#log) |
| [38 · Editing recovery and large charts](38-editing-recovery.md) | [RFC 38](technical/38-editing-recovery.md) | [Reload safeguards and rendering checks](safer-reloads.md) |
| [39 · Assistant tray repairs](39-assistant-tray/README.md) | [Six RFCs](39-assistant-tray/README.md) | [Five phases, reviews and staging tests](39-assistant-tray/delivery.md) |

## Completed parts of active plans

- [11 · Export and embed](../11-export-and-embed-bundle.md) — [export and embed sprint](sprint-export-embed.md), [theme integration](sprint-themes.md) and [table output](friction-improvements/06-table-output.md).
- [16 · API and automation](../16-api-and-automation.md) — [local mode RFC](technical/16-local-mode.md), [local server](sprint-local-mode.md) and [MCP](sprint-mcp.md).
- [27 · Docs and demos](../27-docs-and-demos/README.md) — [docs platform](sprint-docs-platform/README.md), [setup and data](sprint-docs-setup-and-data/README.md), [chart, style and sharing](sprint-docs-chart-style-share/README.md).

## Improvements and supporting work

- **Editor** — [Bug sweep](sprint-bug-sweep/README.md), [chart size and zoom](sprint-chart-size/README.md), [friction audit](friction-report.md), [all 36 fixes](friction-improvements/README.md), [final verification](deliver-friction-close.md) and [editing and chart handoffs](qa-repairs.md).
- **Site** — [Initial site](deliver-landing-site.md), [landing demos](sprint-landing-polish.md), [mobile layouts](deliver-mobile-landing.md), [OpenChart and OpenStudio positioning](landing-pages-openchart-and-openstudio.md), [docs home](docs-home-redesign.md) and [landing interactions](landing-polish.md).
- **Architecture** — [Refactor brief](architecture-refactor-brief.md), [cleanup](architecture-cleanup-brief.md), [error model](error-handling-brief.md) and [December refactor](deliver-refactor.md).
- **Testing** — [Consolidation proposal](test-suite-consolidation.md), [delivery and measurements](deliver-test-consolidation.md) and [test layout](test-layout.md).
