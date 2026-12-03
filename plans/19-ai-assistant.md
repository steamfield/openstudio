# 19. AI assistant

> **Status:** RFC SIGNED OFF (2026-11-30). Technical RFC: [technical/19-ai-assistant.md](technical/19-ai-assistant.md), reviewed (devil's-advocate) and signed off 2026-11-30 with its recommended defaults. Revised 2026-11-30: the author's key is held in the browser first; server-held keys come with RFC 12
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1, AI track, in every build including the static one. Server-held keys and the model allowlist are phase 2, with RFC 12
> **Depends on:** 20 (operations), 02 (editor frame), 05 (chart catalog), 06 (refine controls), 07 (annotations). Server mode depends on 12. Its evaluation set feeds the MCP tools in 16.
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Assistant` (Assistant panel: connect a provider, OpenRouter sign-in, pasted keys, endpoint, rejected key and endpoint states, replies with the key-in-use line, selection as context, what is sent, fixes, 1280 px laptop; redrawn 2026-11-30 for browser-held keys); `AssistantNewChart` (Describe what you want to show, with three candidates).

## TL;DR

Add an assistant to the editor that makes and changes charts from plain requests: "show this as stacked bars by region", "highlight Portugal", "write a title that states the finding". It ships in two steps. First, the author brings their own key (OpenRouter, OpenAI or Anthropic, or any OpenAI-compatible endpoint), the browser holds it, and requests go straight from the browser to the provider. That works in every build, the static one included, needs no backend, and leaves inference costs with the author. Second, with the self-hosted server (RFC 12), an admin stores the organization's provider keys on the server and allowlists models, and every member gets the assistant with no setup and never holds a key. The assistant acts through the same operations as the editor's controls, which means everything it does is visible in the panels, editable by hand and undoable in one step. Those operations are also what the MCP server in RFC 16 exposes to outside agents.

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

It belongs in phase 1 beside the features it operates, and with the key in the browser it needs no backend at all. It is one of the two AI integrations the product leads with, and because it calls the operations layer from RFC 20, the MCP server and API in RFC 16 are a second transport over the same thing. It should start once the catalog and refine controls exist, since an assistant can only do what the editor can.

## Solution

### Jobs to be done

When I know what I want the chart to say, I want to ask for it in my own words, so I spend my time on the story and not on finding settings.

- **Functional:** Ask, see the change, keep or undo.
- **Emotional:** I am still the author; nothing happens to my chart or my data that I cannot see and reverse.

### Core experience

#### Entry point

A single button in the top bar opens the panel. The contextual entry points ("Describe what you want to show" on the new-chart screen, "Fix with assistant" on a design check, and asking about a selected element) appear only after the assistant has been set up. “Use this dataset” on `#/new/find` also creates a chart and opens the panel with a find-data request, which waits in the composer until the author sends it. Its setup shows OpenData first, then the model; already connected steps are skipped. The assistant uses `find-data` mode alongside `edit` and `candidates` for this request. See [OpenData discovery](24-opendata-data-discovery.md). On a server, an admin can hide the assistant entirely.

#### Setup

The assistant opens from a button in the top bar as a panel docked to the left of the canvas, so the inspector on the right stays visible. Below 1440px wide, where two 320px panels would leave the chart too little room (about 590px at 1280), the open panel takes the inspector's column instead, so the chart keeps its width; closing it brings the inspector back. The first time, the panel explains in three sentences what it is, what it sends and to whom, and asks the author to connect a provider. "Sign in with OpenRouter" is the first choice: it fetches a key without copy and paste through OpenRouter's PKCE flow, and asks for a spend limit and an expiry on the key by default. Pasting an OpenRouter, OpenAI, Anthropic or Google Gemini key, or setting the base URL of any OpenAI-compatible endpoint (a local model server included), are the alternatives.

#### Where the key lives

Browser first. The key stays in the author's browser and requests go directly from the browser to the provider; OpenStudio has no server in the path and the project never sees the key or the requests. This is the default in the static build, in local mode and on a self-hosted server that has no organization key configured.

No storage in a browser is safe from a script running on the editor's own page, so the design limits how long the key exists, who can run script on that origin, and what a stolen key is worth:

- Session only by default. The key is held in memory for the tab and gone when it closes. "Remember on this device" is an explicit opt-in, and the setup card says what it means in one sentence.
- When remembered, the key is stored in IndexedDB encrypted with a non-extractable WebCrypto key generated on that device. That keeps it out of plain-text storage, browser sync, backups and a casual look in developer tools. It does not stop a script running in the page, which is why the next points exist.
- A strict Content Security Policy on the editor: scripts only from the editor's own files, no inline script, no third-party scripts or analytics. On a server, `connect-src` is limited to the editor's own origin, the provider hosts and configured endpoints. The static build sets no `connect-src` (decided 2026-11-30 at RFC sign-off): a fixed list would break the table image check, and it adds little once script runs on the page.
- The editor gets its own origin. Browser storage is per origin, so an editor hosted on a shared origin (a path on a site that serves other pages, such as a user's `github.io` root) shares its storage with every page there. The deployment docs say so, and published pages on a server are already sandboxed without `allow-same-origin` (decision in `plans/README.md`).
- The key is never written into a project file, export, embed, backup zip, library sync, error report or log, and never sent anywhere but the provider it belongs to. A test checks every output path.
- Limited keys are the default. OpenRouter sign-in requests a spend limit and an expiry; for pasted keys the setup card links to the provider's page for creating a key with a spend limit. "Forget key" is one click in the panel, and the panel shows which key (provider and last four characters) is in use.
- Providers differ in how they accept browser calls. Anthropic requires an explicit opt-in header for direct browser access; OpenAI-compatible endpoints need CORS from the endpoint. The technical RFC verifies each provider and lists only the ones that work from a browser.

Server mode, with RFC 12. An admin stores the organization's provider credentials on the server (encrypted at rest), chooses an allowlist of models, and turns the assistant on for members. Members then see the assistant with no setup: the browser sends requests to the server, which checks the model against the allowlist, adds the key and forwards the request. The key never reaches a member's browser. The admin AI policy from the Must have list applies here, and an admin setting decides whether members may still use their own browser key alongside the organization's.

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

On the Data step of a chart with data, the panel's one composer offers "Suggest charts" beside Send; the assistant returns up to three candidate charts as thumbnails above the composer, and picking one opens it in Visualize. The panel has one composer at its foot in every state, holding the model picker, what is sent, and the actions. No model is preselected: the author picks one, and the choice is remembered per provider in this browser.

Selecting an element on the canvas (a series, an annotation, an axis) adds it to the request as context, so "make this dashed" works.

#### What is sent

By default a request includes the chart's settings, the column names and types, numeric ranges, and the distinct values of category columns up to a small limit, which the assistant needs in order to act on "highlight Portugal". No rows are sent. A line under the input says so, and "See what is sent" shows the exact payload. A per-chart switch, off by default, allows sending sample rows or the full dataset for requests that need them. Computation happens in the browser, so most questions about the data never require sending it.

A footer shows the model in use and the running cost of the conversation, where the provider reports it (OpenRouter does; for others the footer shows token counts).

#### Happy path

1. An author pastes a table of unemployment rates by country and year, opens the assistant and types "line chart, one line per country, highlight Portugal and grey out the rest".
2. The chart appears. The change list shows the type, the column roles and the highlight.
3. They type "add a note where Portugal peaked". The assistant computes the peak (2013, 16.2%) and places an annotation there.
4. They type "suggest a title". Three options appear, each stating a finding with its number. They pick one and edit two words in the title field.
5. They notice the y axis starts at 4. They fix that by hand in the Axis section and move on to Publish.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| No key, or the key is rejected | The setup card with the reason from the provider | Enter a valid key |
| A custom endpoint refuses browser requests (no CORS) | The setup card says the endpoint does not accept requests from a browser, and names the setting on common local model servers that allows it | Allow the editor's origin on the endpoint, or use a listed provider |
| The organization's key is configured on the server and the requested model is not on the allowlist | The model is not offered in the picker; a stale request is refused with "This model is not available on this server" | Choose an allowed model |
| Out of credit or rate limited | "OpenRouter declined the request: out of credit" (naming the provider), with a link to the account | Add credit, or switch model |
| The assistant produces a change that fails validation | It retries with the error; after a third failure the reply stops, keeps the changes that worked, and says in plain words what it could not do | Try again, Undo and try again, rephrase, or do it by hand |
| The request is for something the editor cannot do (a treemap, a custom font size per label) | A direct answer that it is not available, with the nearest thing that is | Accept the alternative |
| The request is ambiguous ("fix the colors") | One clarifying question, or a best guess with the change list making the guess obvious | Answer, or undo |
| The chosen model does not support tool use | The model is not offered in the picker | Choose a listed model |
| The author is offline | The input is disabled and a short "Connect again" setup sits above the conversation, without the first-run introduction | Reconnect |

### What this is not

- Not a hosted AI service. The project pays for no inference and sees no requests. Requests go to the provider from the author's own browser, or from the organization's own server.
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

People now expect to type a request and see the artifact change, with undo. They expect to be told what leaves their machine. No chart tool offers an assistant that works with the author's own key from the author's own browser or the organization's own server, computes locally and sends no rows by default. For organizations that chose self-hosting to keep data in house, that is the version of AI they can say yes to.

## Scope

### Must have (v1)

- [ ] Assistant panel with setup, conversation, change list per reply and one-step undo
- [ ] "Describe what you want to show" on the new-chart screen, returning up to three candidate charts
- [ ] Bring-your-own key held in the browser (OpenRouter, OpenAI, Anthropic, Google Gemini), with requests sent directly to the provider, in every build including the static one
- [ ] Key handling as "Where the key lives" sets it: session-only by default, opt-in "Remember on this device" encrypted with a non-extractable WebCrypto key, a strict CSP with script only from the editor's own files (`connect-src` limited to the provider hosts on servers; the static build sets none, decision 2026-11-30 in the technical RFC), "Forget key", and a test that the key reaches no project file, export, embed, backup or log
- [ ] "Sign in with OpenRouter" that requests a spend limit and an expiry on the key by default
- [ ] Any OpenAI-compatible endpoint (a local model server included) by setting a base URL, where the endpoint accepts browser requests; model picker limited to models that support tool use
- [ ] Tool definitions generated from the operations in RFC 20, covering chart type, column roles, refine settings, annotations, text fields and recipe steps
- [ ] Local computation tool on the full dataset
- [ ] Every change validated before it is applied; one silent retry on failure
- [ ] Default payload of settings, schema, numeric ranges and category values, with no rows; "See what is sent"; a per-chart switch for sample rows or full data
- [ ] Title, description and alt text drafting with computed figures
- [ ] Selected canvas element as request context
- [ ] On a self-hosted server (shipping with RFC 12, not before): organization provider keys stored on the server and encrypted at rest; an admin allowlist of models that members can use with no setup, proxied through the server so members never hold a key; an admin AI policy (off, organization keys only or members' own keys allowed too, sample rows allowed or not)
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
| OpenRouter's PKCE sign-in completes in the browser and its API accepts cross-origin browser requests | High | OpenRouter documents a PKCE sign-in for browser apps that returns a user-controlled key with an optional spend limit and expiry (checked 2026-11-27). Verify CORS on chat completions with streaming in the RFC's first spike |
| OpenAI and Anthropic accept direct browser requests with streaming and tool calls | Medium | Anthropic needs its direct-browser-access header; OpenAI's CORS behavior must be checked. A provider that refuses is left out of the browser list and stays available in server mode |
| Named operations give better results than letting the model write spec patches | Medium | Run the test set both ways in week one. A validated raw-patch tool may be needed as a fallback for coverage |
| Schema, ranges and category values, together with local computation, are enough context for most requests without any rows | Medium | Measure on the test set; note which requests needed rows |
| Authors accept apply-then-undo over approve-then-apply | Medium | Prototype test; the fallback is a "review changes first" setting |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The assistant states a number that is wrong | Medium | High | Text drafting must call the computation tool; generated figures are checked against the data before display, and a mismatch blocks the suggestion |
| A script running on the editor's origin reads the browser-held key (an XSS bug, a malicious dependency, or another app sharing the origin) | Low | High | Session-only by default; remembered keys encrypted with a non-extractable key; strict CSP with no third-party script and `connect-src` limited to provider hosts; a dedicated origin per deployment; keys with a spend limit and expiry by default; "Forget key". Encryption at rest does not stop script in the page, so CSP and origin isolation carry most of the weight |
| An organization key is read from the server's disk | Low | High | Encrypted at rest on the server (RFC 12), never sent to a browser, and usable only for allowlisted models |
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
**Goal:** an assistant on the author's own key, held in the browser, that edits charts through a shared, validated operations layer; then organization keys and a model allowlist on the self-hosted server.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** request success, never broken, hand-editable, honest numbers, speed, occasional authors, privacy clarity (targets in the table above).

Where to start:

1. Start from the operations package in RFC 20, which the controls from RFCs 05, 06 and 07 already call. Add the operations the assistant needs that no control has, such as the computation tool.
2. Route every operation through `validateProjectSpec` in `src/project.ts` and commit through the existing `editDocument` history in `src/document.ts`, so an assistant reply is one history entry.
3. Add the computation tool on top of `runTransforms` (already used by `prepareRows` at `src/project.ts:85`), returning small result tables.
4. Generate tool definitions for the model from the operation schemas. Build the chat loop with tool calling and streaming behind a small provider interface: one adapter for the OpenAI chat completions shape (OpenRouter, OpenAI, compatible endpoints) and one for Anthropic's Messages API. The loop runs in the browser and tool calls execute against the open chart. In server mode the same loop points its adapter at the server's proxy, which checks the allowlist, adds the key and forwards the request.
5. Extend the evaluation runner from RFC 20 with model-driven cases before building the panel, and use it to decide between named operations and raw patches.
6. Build the panel last, reusing the change summary from the existing patch sheet (`src/Workbench.tsx:890-928`).

Technical constraints: a browser-held key goes only to the provider it belongs to and is never written into a project file, export, embed, backup or log; the editor's CSP allows no third-party script and limits `connect-src` to its own origin and the configured provider hosts; an organization key on the server never reaches a browser; the operations package must run on a server for RFC 16.

Dependencies: a provider that accepts browser requests (OpenRouter first), the operations package from RFC 20, and RFCs 05, 06 and 07 for operations worth calling. Server mode depends on RFC 12.

### For design (ce:design)

Experience qualities: effortless, transparent, safe.
Reference products: Cursor's apply and undo loop, Figma's on-canvas selection as context, Linear's restraint in where AI entry points appear.
Key interactions: the first-run card with what is sent, the reply with its change list and Undo, selection as context, the payload viewer, and the candidate thumbnails on the new-chart screen.
