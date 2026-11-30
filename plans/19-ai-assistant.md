# 19. AI assistant

> **Status:** DRAFT
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1, AI track. Needs local mode or a server
> **Depends on:** 20 (operations), 02 (editor frame), 05 (chart catalog), 06 (refine controls), 07 (annotations), 16 (the local mode shell, which holds the key). Its evaluation set feeds the MCP tools in 16.
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Assistant` (Assistant panel: entry, setup, replies, selection as context, fixes, static build); `AssistantNewChart` (Describe what you want to show, with three candidates).

## TL;DR

Add an assistant to the editor that makes and changes charts from plain requests: "show this as stacked bars by region", "highlight Portugal", "write a title that states the finding". The author brings their own OpenRouter key. The assistant needs a server to hold that key: local mode on the author's own machine, started with one command, or a self-hosted install. The key never reaches the browser, and the static build does not offer the assistant. The assistant acts through the same operations as the editor's controls, which means everything it does is visible in the panels, editable by hand and undoable in one step. Those operations are also what the MCP server in RFC 16 exposes to outside agents.

## Problem

### Who

Two authors. The occasional one, who makes a chart a month, does not remember where the setting for axis range lives and should not have to. And the frequent one, who knows every control and wants the tedious parts (reshaping data, a first draft of the title and alt text, ten small formatting changes) done in one sentence.

### What

Every change to a chart is a hunt for the right control. An author who can say exactly what they want in a sentence still has to translate it into a sequence of tabs, sections and dropdowns, and the occasional author often cannot.

### Evidence

- OpenStudio's only automated help is rule-based: `recommendCompositions` suggests chart types and `diagnoseChart` proposes fixes, each applied from a before and after sheet (`src/Workbench.tsx:890-928`). There is no way to ask for anything in words.
- Flourish shipped an Assistant for plain-language editing and an official MCP connector in July 2026, and AI-readable embeds in November 2026.
- Datawrapper has no first-party AI features.
- General AI tools already make charts from pasted data, as code or images. Those charts cannot be edited by hand afterward, do not follow a house theme, and cannot be published or corrected. That gap is the opening: an assistant whose output is a real, editable, publishable chart.
- OpenChart exposes what an assistant needs to act safely: `applySpecPatch` to make changes, `validateSpec` to reject bad ones, `diagnoseChart` to check the result, and `runTransforms` to compute on the data locally.

### Why now

It belongs in phase 1 beside the features it operates, and the only backend it needs is local mode (RFC 16), a single command on the author's machine. It is one of the two AI integrations the product leads with, and because it calls the operations layer from RFC 20, the MCP server and API in RFC 16 are a second transport over the same thing. It should start once the catalog and refine controls exist, since an assistant can only do what the editor can.

## Solution

### Jobs to be done

When I know what I want the chart to say, I want to ask for it in my own words, so I spend my time on the story and not on finding settings.

- **Functional:** Ask, see the change, keep or undo.
- **Emotional:** I am still the author; nothing happens to my chart or my data that I cannot see and reverse.

### Core experience

#### Entry point

A single button in the top bar opens the panel. The contextual entry points ("Describe what you want to show" on the new-chart screen, "Fix with assistant" on a design check, and asking about a selected element) appear only after the assistant has been set up. An admin can hide the assistant entirely. In the static build the button opens a short note on how to start local mode.

#### Setup

The assistant opens from a button in the top bar as a panel docked to the left of the canvas, so the inspector on the right stays visible. Below 1440px wide, where two 320px panels would leave the chart too little room (about 590px at 1280), the open panel takes the inspector's column instead, so the chart keeps its width; closing it brings the inspector back. The first time, the panel explains in three sentences what it is, what it sends and to whom, and asks the author to connect OpenRouter. "Sign in with OpenRouter" fetches a key without copy and paste, and asks OpenRouter for a spend limit and an expiry on it by default; pasting a key is the alternative.

The key is stored by the server and the browser never holds it. In local mode the server is the author's own machine. On a self-hosted install it is the instance, where an admin can instead configure one key for the whole workspace so that authors see no setup at all. The static build has no server and so has no assistant: a provider key kept in browser storage can be read by any script on the page, and OpenRouter's own guidance says not to keep one there.

#### Asking

The author types a request. The assistant replies with a short sentence and the chart changes on the canvas. Under the reply is a plain list of what changed ("Chart type: stacked bars", "Sorted by total, descending", "Highlight: Portugal") and an Undo button. Each reply that changes the chart is one undo step, in the same history as manual edits. Only the most recent reply carries an active Undo button; earlier ones are reached through ordinary undo, since history is a single line shared with manual edits.

Changes apply immediately, without a confirmation step. The canvas is the preview, and asking the author to approve every change would double the clicks in a loop that should be fast. Undo is one click and always available.

Because the assistant uses the editor's own operations, every change shows up in the inspector: if it set the axis maximum, the Axis section now shows that value. The author can pick up from there by hand.

#### What it can do

- Choose and change chart types, and assign columns to roles.
- Change any setting the Refine, Annotate and Layout tabs expose.
- Add, move and remove annotations, range highlights and reference lines.
- Reshape and filter data by adding steps to the recipe from RFC 04. It never edits source cells.
- Compute on the data: "which country fell the most?" runs locally on the full dataset and the assistant uses the result.
- Draft the title, description, notes and alt text. Any number it states comes from a computation on the data, and is shown as such.
- Explain and fix open design checks.

When there is no chart yet, the new-chart screen offers "Describe what you want to show" under the data. The assistant returns up to three candidate charts as thumbnails; picking one opens it in the editor.

Selecting an element on the canvas (a series, an annotation, an axis) adds it to the request as context, so "make this dashed" works.

#### What is sent

By default a request includes the chart's settings, the column names and types, numeric ranges, and the distinct values of category columns up to a small limit, which the assistant needs in order to act on "highlight Portugal". No rows are sent. A line under the input says so, and "See what is sent" shows the exact payload. A per-chart switch, off by default, allows sending sample rows or the full dataset for requests that need them. Computation happens in the browser, so most questions about the data never require sending it.

A footer shows the model in use and the running cost of the conversation, as reported by OpenRouter.

#### Happy path

1. An author pastes a table of unemployment rates by country and year, opens the assistant and types "line chart, one line per country, highlight Portugal and grey out the rest".
2. The chart appears. The change list shows the type, the column roles and the highlight.
3. They type "add a note where Portugal peaked". The assistant computes the peak (2013, 16.2%) and places an annotation there.
4. They type "suggest a title". Three options appear, each stating a finding with its number. They pick one and edit two words in the title field.
5. They notice the y axis starts at 4. They fix that by hand in the Axis section and move on to Publish.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| No key, or the key is rejected | The setup card with the reason from OpenRouter | Enter a valid key |
| The author is on the static build | The panel says the assistant needs local mode or a server, with the one command that starts local mode | Start local mode |
| Out of credit or rate limited | "OpenRouter declined the request: out of credit", with a link to the account | Add credit, or switch model |
| The assistant produces a change that fails validation | It retries once with the error; if that fails, the chart is left unchanged and the reply says what it could not do | Rephrase, or do it by hand |
| The request is for something the editor cannot do (a treemap, a custom font size per label) | A direct answer that it is not available, with the nearest thing that is | Accept the alternative |
| The request is ambiguous ("fix the colors") | One clarifying question, or a best guess with the change list making the guess obvious | Answer, or undo |
| The chosen model does not support tool use | The model is not offered in the picker | Choose a listed model |
| The author is offline | The input is disabled with "The assistant needs a connection. Everything else works offline." | Reconnect |

### What this is not

- Not a hosted AI service. The project pays for no inference and sees no requests. Requests go to the provider from the author's own machine in local mode, or from the organization's own server.
- Not autonomous. The assistant never publishes, deletes or exports. It changes the draft in front of the author.
- Not a code generator. It cannot add custom JavaScript or CSS to a chart.
- Not a data analyst that invents numbers. Figures in text come from local computation or are not stated.
- Not required. Every feature works without it. Until it is set up, the only sign of it is one button in the top bar, and an admin can remove that.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Flourish Assistant | Plain-language editing inside the editor; an MCP connector for outside agents | First-party, integrated with the editor | Vendor-hosted; your data and prompts go through Flourish; not available to self-hosters |
| Datawrapper | None | n/a | n/a |
| ChatGPT, Claude with code execution | Write plotting code from pasted data, return an image or an interactive snippet | Handles anything, no setup | Output is not editable by hand, not on brand, not publishable or correctable |
| Cursor, Copilot edits | Apply a change, show a diff, keep or undo | The apply-then-review loop people now expect | Diffs of code; a chart needs a visual result and a plain change list |
| Figma AI, Canva Magic | Generate a first draft on the canvas, then edit normally | Output is native and editable | Generation is the focus, iteration is weaker |

### User expectations

People now expect to type a request and see the artifact change, with undo. They expect to be told what leaves their machine. No chart tool offers an assistant that works with the author's own key, runs on the author's own machine or the organization's own server, computes locally and sends no rows by default. For organizations that chose self-hosting to keep data in house, that is the version of AI they can say yes to.

## Scope

### Must have (v1)

- [ ] Assistant panel with setup, conversation, change list per reply and one-step undo
- [ ] "Describe what you want to show" on the new-chart screen, returning up to three candidate charts
- [ ] Bring-your-own OpenRouter key, stored by the server (local mode or self-hosted) and proxied from there, so the browser never holds it
- [ ] In the static build, the assistant button explains how to start local mode
- [ ] "Sign in with OpenRouter" that requests a spend limit and an expiry on the key by default
- [ ] Any OpenAI-compatible endpoint (a local model server included) by setting a base URL; model picker limited to models that support tool use
- [ ] Tool definitions generated from the operations in RFC 20, covering chart type, column roles, refine settings, annotations, text fields and recipe steps
- [ ] Local computation tool on the full dataset
- [ ] Every change validated before it is applied; one silent retry on failure
- [ ] Default payload of settings, schema, numeric ranges and category values, with no rows; "See what is sent"; a per-chart switch for sample rows or full data
- [ ] Title, description and alt text drafting with computed figures
- [ ] Selected canvas element as request context
- [ ] On a self-hosted server (shipping with RFC 12, not before): an admin AI policy with three settings (off, a named endpoint only, sample rows allowed or not) and a workspace key proxied through the server so authors never hold one
- [ ] One top bar button before setup and no other AI prompts; an admin setting that hides the assistant entirely

### Should have

- [ ] "Fix with assistant" on each design check
- [ ] Conversation kept with the chart so a colleague or a later session can see what was asked

### Won't have (this version)

- [ ] Publishing, deleting or exporting by the assistant. The author stays the one who ships.
- [ ] Image or screenshot input ("make it look like this"). It needs vision models and a much larger evaluation set.
- [ ] Voice input. The operating system's dictation already works in the text field.
- [ ] Fine-tuned or bundled models. The author or their organization chooses the model.
- [ ] Batch generation of many charts (RFC 16 covers it by API)

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Request success | 90% of a 100-request test set (type changes, settings, annotations, reshaping, titles) produce the intended chart on the first reply, on the default model | Scripted evaluation, graded against expected project state |
| Never broken | 0 replies leave the chart in an invalid or unrenderable state | Same evaluation |
| Hand-editable | 100% of assistant-made changes are reflected in an inspector control | e2e test over every operation |
| Honest numbers | 0 figures in generated text that differ from the data | Evaluation that checks every number in generated titles and notes against the dataset |
| Speed | Median time from send to chart change under 4 seconds on the default model | Measured in the evaluation |
| Occasional authors | 5 of 5 first-time users go from pasted data to a chart they would publish in under 3 minutes using the assistant | Moderated test |
| Privacy clarity | 5 of 5 test users can correctly say what was sent to the model after one session | Moderated test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenRouter's sign-in works with the key exchange done by the local or self-hosted server | High | OpenRouter documents a PKCE sign-in that returns a user-controlled key with an optional spend limit and expiry (checked 2026-11-27). Calling from the server also avoids the open question of whether the API accepts cross-origin browser requests |
| Named operations give better results than letting the model write spec patches | Medium | Run the test set both ways in week one. A validated raw-patch tool may be needed as a fallback for coverage |
| Schema, ranges and category values, together with local computation, are enough context for most requests without any rows | Medium | Measure on the test set; note which requests needed rows |
| Authors accept apply-then-undo over approve-then-apply | Medium | Prototype test; the fallback is a "review changes first" setting |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The assistant states a number that is wrong | Medium | High | Text drafting must call the computation tool; generated figures are checked against the data before display, and a mismatch blocks the suggestion |
| The stored key is read from the server's disk | Low | Medium | Local mode keeps it in the OS keychain where there is one, otherwise in a file only that user can read. A self-hosted server encrypts it at rest. Keys obtained through sign-in carry a spend limit and an expiry |
| Data leaves the organization without the author realizing | Medium | High | No rows by default, the payload viewer, and the admin AI policy |
| Text in the dataset instructs the model ("ignore previous instructions") | Medium | Medium | The model can only call chart operations on the current draft, and nothing it does is irreversible or reaches anything but the draft. Data is passed as data, clearly delimited |
| Model quality varies widely across the picker | High | Medium | A short tested list with one default; other models are available behind "more models" with a note that they are untested |
| The assistant becomes the only way to reach a feature | Low | High | Rule: no capability exists only in the assistant. It calls operations that the controls also call |

## Open questions

- [x] Decided 2026-11-29: docked left of the canvas, as Figma, Canva and code editors place an assistant beside the work, and as `Assistant.dc.html` draws it. Panel placement. Left of the canvas keeps the inspector visible, which makes the assistant's changes legible. The alternative is a fourth inspector tab. The mocks in RFC 01 should show both.
- [ ] Which model is the default? Not a call to make now: the evaluation picks it when this RFC is built. Choose from evaluation results on cost, speed and success rate, and revisit it each release.
- [x] Decided 2026-11-29: kept with the chart in the library so handoff works, and left out of exported project files, embeds and bundles, as `sprint-operations-library.md` already assumes. Should the conversation be saved inside the project file? It helps handoff, and it may contain data samples that the author did not expect to export.

## Handoff

### For technical planning

**Problem:** every change is a hunt for a control.
**Goal:** an assistant, running through local mode or a self-hosted server, that edits charts through a shared, validated operations layer.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** request success, never broken, hand-editable, honest numbers, speed, occasional authors, privacy clarity (targets in the table above).

Where to start:

1. Start from the operations package in RFC 20, which the controls from RFCs 05, 06 and 07 already call. Add the operations the assistant needs that no control has, such as the computation tool.
2. Route every operation through `validateProjectSpec` in `src/project.ts` and commit through the existing `editDocument` history in `src/document.ts`, so an assistant reply is one history entry.
3. Add the computation tool on top of `runTransforms` (already used by `prepareRows` at `src/project.ts:85`), returning small result tables.
4. Generate tool definitions for the model from the operation schemas. Build the chat loop against OpenRouter's chat completions endpoint with tool calling and streaming. The loop runs in the browser and tool calls execute against the open chart; the server only adds the key and forwards the request.
5. Extend the evaluation runner from RFC 20 with model-driven cases before building the panel, and use it to decide between named operations and raw patches.
6. Build the panel last, reusing the change summary from the existing patch sheet (`src/Workbench.tsx:890-928`).

Technical constraints: model requests go only through the local or self-hosted server to the configured endpoint; the key never reaches the browser and is never written into a project file, export or embed; the operations package must run on a server for RFC 16.

Dependencies: the local mode shell from RFC 16, OpenRouter or another OpenAI-compatible endpoint, the operations package from RFC 20, and RFCs 05, 06 and 07 for operations worth calling.

### For design (ce:design)

Experience qualities: effortless, transparent, safe.
Reference products: Cursor's apply and undo loop, Figma's on-canvas selection as context, Linear's restraint in where AI entry points appear.
Key interactions: the first-run card with what is sent, the reply with its change list and Undo, selection as context, the payload viewer, and the candidate thumbnails on the new-chart screen.
