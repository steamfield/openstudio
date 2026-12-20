# 16. API, CLI and MCP

> **Status:** Local mode and MCP shipped 1–2 December 2026. Accounts mode added member tokens. The public API, automation CLI and remote publishing work remain open.
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 for local mode, 2 for the multi-user API and remote MCP
> **Depends on:** 20 (operations), 03 (store interface). The local mode shell ships first (since 2026-11-30 the assistant holds its key in the browser, so RFC 19 no longer waits on it); the MCP tools follow the assistant and use its evaluation set; the multi-user API and remote MCP also need 12 and 13.
> **Technical RFC:** [Local mode and MCP](archive/technical/16-local-mode.md)
> **Size:** L
> **Execution plan:** [Local mode](archive/sprint-local-mode.md) and [MCP](archive/sprint-mcp.md)
> **Design boards:** `LocalMode` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) (local mode). The connection, token and tool-result screens get boards before that interface work starts.

## TL;DR

Give OpenStudio three programmatic surfaces over one set of chart operations: an MCP server so an AI agent can create and iterate on a chart, a REST API for scripts and pipelines, and a CLI that wraps it. None of it is metered. A chart made by an agent or a script opens in the editor like any other, so a person can always finish the job by hand.

## Problem

### Who

Three people. An author who works in an AI tool (Claude, Cursor, ChatGPT) and wants to say "chart this" where the data already is. A data journalist or analyst with a notebook or a nightly script that produces numbers. A developer wiring charts into a CMS or a build.

### What

A chart in OpenStudio can only be made by a person clicking in a browser. An agent cannot see or change a chart, a script cannot update one, and a pipeline cannot publish one, so recurring and AI-assisted work happens in other tools.

### Evidence

- OpenStudio has no API, CLI or agent interface of any kind.
- Flourish shipped an official MCP connector in July 2026. Its API is an Enterprise bolt-on.
- Datawrapper has no first-party AI or MCP; a community MCP server exists. Its API has been metered since 2026-10-01: 500 chart creations, 1,000 publishes and 3,000 exports free per month, then $0.008 to $0.04 per operation.
- Datawrapper's documented automation examples (updating a chart from a script, bulk creation from a template) are the standard uses, and they are now the ones that cost money at volume.
- OpenChart already ships what an agent needs to work on a figure: `validateSpec`, `applySpecPatch`, `diagnoseChart`, `recommendCompositions`, and `renderStaticSVG` for rendering without a browser.

### Why now

RFC 20 defines the chart operations and the assistant (RFC 19) proves them against real requests. Exposing the same operations to outside agents and scripts is mostly transport, and it is one of the two AI integrations the product is meant to lead with.

## Solution

### Jobs to be done

When I am working with an AI agent on an analysis, I want it to make the chart and show it to me, so I can steer by looking instead of describing settings.

- **Functional:** Create, see, adjust, hand off.
- **Emotional:** I stay in control of what gets published.

When my numbers come from a script, I want the script to update the chart, so no person has to.

### Core experience

#### Entry point

For agents, "Connect an AI tool" in a member's settings shows the server URL to paste and leads to the approval screen. For scripts, "Access tokens" sits on the same page. Both link to the documentation. In local mode the command prints the address to paste into the AI tool.

#### For agents (MCP)

An author adds the OpenStudio server to their AI tool by pasting a URL and approving access in the browser. From then on the agent has a small set of tools: list chart types and themes, create a chart from data, read a chart, change a chart, replace its data, check it, render it, and list and search the library.

Every tool that creates or changes a chart returns three things: a rendered image of the result, the design checks that are open, and a link that opens the chart in the editor. For a table, until OpenChart can render tables to an image (RFC 21), the result carries the first rows as text in place of the image. The image is what makes iteration work, because the agent can look at what it made and the author can see it inline in the conversation.

The agent works with the same operations the editor's controls perform (set chart type, assign columns, change a setting, add an annotation), not raw JSON, so its changes always produce a chart the editor can open and a person can continue.

Publishing is separate. By default an agent can create and edit drafts only. The author can grant publishing when connecting, and even then each publish names the chart and version in the tool result.

Local mode needs no accounts and no setup. One command starts OpenStudio on the author's own machine, serving the editor and an MCP endpoint together, with charts stored as project files in a folder they choose. The agent's link opens the chart in that local editor, and the author watches it change as the agent works. It listens on that machine only. Local mode's shell (the editor and the file store) ships first. It holds no provider key: since 2026-11-30 the assistant (RFC 19) keeps the author's key in the browser, and server-held keys come with RFC 12. The MCP endpoint follows the assistant. None of it needs the multi-user server.

#### For scripts (API and CLI)

Members create access tokens in their settings, each with a name, an expiry and scopes: read, write, publish. The API covers charts, data, folders, themes, exports and publishing, and is described by an OpenAPI document served by the instance.

The CLI wraps the API for the common jobs:

```bash
openstudio chart set-data 8fK2p results.csv --publish
```

A webhook can be registered to fire when a chart is published, republished or unpublished, so a CMS can clear its cache or a channel can be notified.

#### Happy path (agent)

1. In an AI tool with a CSV attached, the author says "show how turnout changed by age group".
2. The agent creates a chart. A line chart appears in the conversation with a link.
3. The author says "make it bars, and highlight under-30s". The agent changes the type and applies Highlight; the new image appears.
4. The checks say the title is missing. The agent proposes one computed from the data; the author edits the wording.
5. The author opens the link, nudges an annotation by hand in the editor and presses Publish.

#### Happy path (script)

1. An analyst creates a token with write and publish scopes.
2. Their nightly job runs the CLI command above.
3. The chart's data is replaced, the recipe replays, the checks pass and a new version is published.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| The agent sends a change that would produce an invalid chart | The tool returns the validation message in plain terms and leaves the chart unchanged | The agent corrects and retries |
| New data does not fit the chart | The same messages as "Replace data" in the editor: which column is missing or mistyped | Fix the data or remap |
| Token lacks the scope | "This token cannot publish. Create one with the publish scope." | New token |
| A person is editing the chart | Data updates follow the rule in RFC 14: they publish from the last published version and reach the draft when it is free. Other changes are refused with the name of who is editing | Retry, or the author closes the chart |
| An agent asks for a chart type that does not exist | The tool lists the available types and the closest matches | Choose one |

### What this is not

- Not a metered or rate-priced API. Limits exist only to protect the instance and are set by its admin.
- Not arbitrary code execution. Agents and scripts can only perform chart operations.
- Not a second chart format. API-made charts are ordinary projects.
- Not an SDK for custom chart templates (Flourish's model). Chart types come from OpenChart.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | REST API v3 with tokens; publish webhooks; community MCP | Mature, well documented, widely scripted | Metered since October 2026; no first-party agent interface |
| Flourish | Official MCP connector and in-app Assistant (July 2026); API on Enterprise | First-party agent access | API gated to Enterprise; closed platform |
| Figma, Linear MCP servers | A small set of tools that return links back into the product | The handoff link keeps the person in control | Agents see structure, not always the rendered result |
| Vega-Lite, Plotly in notebooks | The agent writes chart code | Unlimited flexibility | The result is code or an image, not an editable, publishable, on-brand chart |

### User expectations

Developers expect tokens with scopes, an OpenAPI document and a CLI. Agent users expect to connect with a URL and see results inline. The opening against both incumbents is an agent interface that returns a rendered image on every call and hands off to a real editor, on a server the organization runs, with no meter.

## Scope

### Must have (v1)

- [ ] Local mode: one command, or one `docker run`, that serves the editor and the MCP endpoint on one machine with charts as files in a folder. It holds no assistant key; the assistant's key lives in the browser (RFC 19, decision 2026-11-30)
- [ ] Chart operations exposed as MCP tools: list types and themes, create, read, change, replace data, check, render, list and search
- [ ] Rendered image, open checks and an editor link in every create and change result
- [ ] MCP over HTTP on the server with browser approval, and draft-only access by default
- [ ] REST API for charts, data, folders, themes, export and publish, with an OpenAPI document
- [ ] Access tokens with name, expiry and read, write and publish scopes; revocation
- [ ] CLI for create, set data, export and publish
- [ ] Publish webhooks
- [ ] Admin-set rate limits

### Should have

- [ ] Template charts: create a chart as a copy of another with new data and text, for bulk production
- [ ] A Python client generated from the OpenAPI document

### Won't have (this version)

- [ ] Custom template SDK. Chart types come from OpenChart; a second extension system would split the catalog.
- [ ] GraphQL. One REST API with an OpenAPI document is enough surface to maintain.
- [ ] Agent-initiated deletion of published charts. Too destructive to hand to an agent; a person unpublishes.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Agent first chart | From a connected agent and a CSV to a valid, rendered chart in one tool call, 9 times in 10 across a 30-prompt test set | Scripted evaluation against two models |
| Iteration | An agent applies 5 successive requested changes without producing an invalid chart, 9 times in 10 | Same evaluation |
| Handoff | Every agent-made chart in the test set opens in the editor with all controls reflecting its state | e2e test |
| Script update | Replace data and republish in one CLI command in under 5 seconds for a 5,000-row file | Timed in CI |
| Setup | A developer makes a first successful API call within 5 minutes of reading the docs | Timed with someone new |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Named operations give agents better results than raw spec editing | Medium | Run the test set both ways before fixing the tool list; keep a raw-patch tool behind validation if it wins on coverage |
| Images can be produced on the server without a browser | Medium | `renderStaticSVG` gives SVG; a rasterizer is needed for PNG. Confirm fonts and maps render correctly |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| An agent publishes something wrong | Medium | High | Draft-only by default; publish is a separate scope; every publish is a version that can be rolled back |
| The tool list grows until agents choose badly | Medium | Medium | Hold it under about a dozen tools; put variety in arguments, not in tool count |
| Data pasted through an agent passes through the model provider | High | Medium | State it in the connection screen; offer upload by reference (a file or URL the server fetches) so rows need not enter the conversation |
| API and editor behavior drift | Medium | High | Both call the same operations package; contract tests run each operation through both paths |

## Open questions

- [ ] Should local mode also come as a desktop download, for authors who will not open a terminal?
- [ ] Which rasterizer for server-side PNG, and does it handle uploaded theme fonts?
- [ ] Should tokens belong to people or to the workspace (service accounts)? Pipelines outlive employees.

## Handoff

### For technical planning

**Problem:** no programmatic or agent access to charts.
**Goal:** one operations layer with MCP, REST and CLI in front of it, unmetered, with a rendered image in every result.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** agent first chart, iteration, handoff, script update, setup (targets in the table above).

Where to start:

1. Take the operations package from RFC 20, which already runs without a browser. Each operation is a named function with a typed input that returns a new project or a validation error.
2. Add REST routes that load a project, apply operations, save through the store and return the result. Generate the OpenAPI document from the route definitions.
3. Add server-side rendering with `renderStaticSVG` from `@opendata-ai/openchart-vanilla/static`, plus a rasterizer for PNG.
4. Add the MCP endpoint as a thin adapter that maps tools to operations and attaches the image, `diagnoseChart` results and the editor link.
5. Build the CLI on the generated client.
6. Build the evaluation set early and run it in CI against recorded model responses.

Technical constraints: local mode is the same server binary with accounts off, a file-backed implementation of the store from RFC 03, and a listener bound to 127.0.0.1 only; tokens are stored hashed; the MCP endpoint uses the protocol's standard authorization flow; no operation bypasses `validateSpec`.

Dependencies: the operations package from RFC 20; for local mode, the workspace split and Bun server skeleton this spec's local-mode RFC builds first (RFC 12 adds accounts to the same server later); for the multi-user API and remote MCP, the server from RFC 12 and publishing from RFC 13; an MCP server library and a rasterizer.

### For design (ce:design)

Experience qualities: obvious, safe.
Reference products: Linear's and Figma's MCP servers for tool shape, Datawrapper's API docs for task-based examples.
Key interactions: the connection approval screen with its scope choice, the token creation screen, and the tool result as it appears in an AI client.
