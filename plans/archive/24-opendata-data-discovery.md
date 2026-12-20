# 24. Find public data with the assistant

> **Status:** Done 2 December 2026. See the [subsequent OpenData checks](friction-improvements/10-opendata.md).
> **Progress:** Done, merged to main 2026-12-02. Search, the data-plan flow and the one-click connection handoff are built (phases 1 to 3 of the delivery plan), with manual QA fixes and the final review's findings. Still to check live: the connect handoff and a model-driven data plan with a signed-in OpenData account.
> **Author:** Riley Hilliard
> **Date:** 2026-12-02
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 03, 04, 19, 20; OpenData's API contract
> **Product plan:** this document
> **Technical RFC:** technical notes below
> **Execution plan:** [deliver-opendata-discovery.md](deliver-opendata-discovery.md)
> **Design boards:** none

## TL;DR

An author can search OpenData's public datasets on the new-chart screen, choose a result and ask the assistant to shape it for a chart. The assistant previews a query and presents a data plan for review. An OpenData account and the author's own model key are needed to use the data.

## Problem

Newsroom graphics editors often start with a story and no dataset. Finding the source, choosing the right geography and period, and reshaping a large table can take longer than making the chart. The author needs to see the source, query and limitations before trusting the result. The time estimate in the original proposal is unvalidated; test the workflow with five authors.

**Job:** When I know what my story needs to show but don't have the numbers, help me find a public source and shape it for a chart so I can inspect and explain where the numbers came from.

## Experience

### Search on the new-chart screen

On `#/new`, a small public-data card beside the import box accepts a question and offers example searches; it sends nothing and opens `#/new/find?q=…`. That page runs the search (available without an account, subject to OpenData's anonymous limit; the question is sent to OpenData) and lists up to ten datasets as rows: name, agency or provider, row count, granularity, geography, a two-line description, the first column names and a coverage bar on a shared axis. A dataset over 20,000 rows is marked too large to chart directly. The selected row (a `panel` fill and a caret) shows its full detail beside the list: every limitation, the columns with types and sample values, a link to OpenData and “Use this dataset”. Back and Forward move between searches without sending them again. Pasting a multiline tab-separated table into the search field, or on the page, still takes the table import path.

A successful anonymous search with one search remaining shows a caption. A sign-up prompt appears when OpenData returns `signup_required`; earlier cards remain visible. A search with no matches offers a dataset request link. Paste, drop and samples remain available.

### Setup and data plan

Choosing a card creates a placeholder table chart named for the dataset, opens it on Data and queues the question in the assistant panel. Leaving setup can leave that chart in the library. The panel shows two steps: connect OpenData first, then connect a model using the existing assistant setup. Steps already satisfied are skipped. The request resumes after setup. The panel explains that the question and dataset names go to OpenData, and the question, schema and preview rows can go to the model provider.

“Connect OpenData” opens OpenData's sign-in or sign-up and a consent page in a popup, falling back to this tab when the popup is blocked (the pending request, or the last search on `#/new/find`, survives the round trip). OpenData returns a single-use code that the app exchanges, with its PKCE verifier, for a read-only app key labelled with the account email when OpenData sends one. The panel then shows “Connected to OpenData as <email>” (or “Connected to OpenData” without one) and a Disconnect control. “Paste a key instead” keeps the key form as a fallback. At the anonymous search cap, “Sign up free” starts the same handoff and reruns the last search with the key. Remembering the key is on by default where the origin permits it; otherwise it lasts for the tab session. The OpenData key has a separate vault slot from model keys.

The assistant searches and inspects datasets, then writes SQL to filter and aggregate the data to a chartable grain. It can calculate derived values in SQL. Progress shows descriptions of its work, with SQL behind “Show query.” A data plan shows the title, description, row and column counts, first eight rows, source and available coverage and update date, a link to OpenData, the first known limitation, and an app-generated outline of filters, grouping, ordering and limit. The author can accept it or ask for a change; the previous plan remains available while a revision runs.

“Use this data” imports the prepared result as one undoable edit, records provenance and credits the agency or provider with a link to the OpenData dataset page. The assistant then starts chart suggestions for the original question, without sending data rows for that suggestion. The author can choose a candidate and continue editing. Provenance is stored with the project; this version does not display it in the Data step or rerun the query.

### Errors

| Case | What happens | Recovery |
| --- | --- | --- |
| No search results | The screen says OpenData has nothing on this yet and offers a request link | Rephrase or import data |
| Anonymous cap | A sign-up prompt appears; earlier cards stay | Sign up, then search again |
| OpenData unreachable | The screen offers retry or paste/drop | Retry or import data |
| Query or input refused | The tool returns the error to the model so it can correct its request | Retry or ask for a change if the reply stops |
| Empty, truncated or invalid proposal result | The tool refuses the proposal and returns the reason to the model | Refine the query |
| Expired or rejected key | The key is forgotten and the connection-expired message appears | Reconnect; a rejected search is not retried automatically |
| Model or assistant limit | The panel reports the failure or limit | Retry or narrow the question |

## Scope

### Must have

- Anonymous search with result cards, limit notice and sign-up prompt.
- A chart created from a card, with OpenData and model setup and a queued find-data request.
- Four assistant tools, a reviewable data plan, validated import, source credit and provenance.
- Chart suggestions after import. Static and local mode offer the feature.

### Should have

- Find data from an existing chart and replace its data.
- Show provenance in Data and rerun the query.

### Won't have

- A manual OpenData browse, filter, download or use-as-is import path.
- OpenData as a model provider or free inference; a paid hosted inference service is outside this scope.
- Joining uploaded data with OpenData, scheduled refresh, or an MCP client.
- A self-hosted server admin toggle in this version; the server described in RFC 12 is not built yet.

## Success criteria

OpenStudio has no analytics. Use a moderated five-author test and OpenData's server-side counts to assess the workflow.

| Measure | Target |
| --- | --- |
| Authors who reach a sourced chart from a search without help | 4 of 5 |
| Search to three candidates with setup complete | Under 90 seconds median |
| Authors who can name the source, period and one limitation | 5 of 5 |
| First-time authors who finish setup after choosing a card | 3 of 5 |
| Sign-ups from OpenStudio | Track through the OpenData connect flow |

## Risks

| Risk | Response |
| --- | --- |
| OpenData coverage misses newsroom questions | Check searches against real headlines and collect dataset requests |
| Models produce incorrect SQL or choose the wrong grain | Preview the query, show its outline and limitations, and evaluate with representative questions |
| Two connections deter authors | Show both steps up front and measure setup completion |
| A source changes or a query is misleading | Keep the query and retrieval time in the project; the author reviews the plan before import |
| OpenData API or cross-origin access is unavailable | Show a recoverable error and retain the ordinary import paths |

## Decisions

The source proposal placed the panel on `#/new`; the built flow creates a placeholder chart and opens the panel in the editor. The proposal's full query runs and is validated before the plan appears, not after acceptance. Derived values are computed in SQL rather than added as recipe steps. The plan displays the first limitation and an outline of filters, grouping, ordering and limit, rather than every limitation and all SQL structure. Credit links to the OpenData dataset page, not the agency page.

The accepted import opens Data with rows disabled, clears the conversation and puts the original question back in the composer; suggestions run only when the author presses “Suggest charts”. Nothing in the flow sends a request to a model until the author has picked a model and pressed Send: once OpenData and a model are connected the panel waits with the question in the composer. The import it does not open Visualize with the discovery transcript or use the per-chart row switch. Provenance contains a title and a list of datasets as well as SQL, parameters, retrieval time and URL; the Data step does not yet show it. A no-match search offers a request link rather than two closest results. Rejected searches are not automatically retried, and query failures have no fixed one-retry rule. Metadata uses the dataset metadata endpoint without a separate views request, and preview results sent to the model omit the total row count. Server-mode controls are not built.

## Technical notes

The browser client and host executors live in `apps/web/src/opendata/`. Tool descriptors and input validation live in `packages/core/src/assistant/find-data.ts`; `packages/assistant/src/loop.ts` offers injected host tools in `find-data` mode. The four tools are:

| Tool | Work |
| --- | --- |
| `find_datasets` | Search OpenData discover in batches and return dataset summaries and join hints |
| `describe_dataset` | Fetch metadata for a dataset |
| `preview_query` | Run SQL with a 50-row limit; at most 50 rows reach the model |
| `propose_data` | Run and validate the proposed query with a 10,000-row limit, then present the result to the app |

The full proposal result stays in the app. Truncated, empty and invalid results are refused for correction. `data.importOpenData` applies the accepted rows, credit and `dataOrigin` through the operation path; project parsing validates the optional origin. Keys are not part of provenance.

Direct REST avoids a browser MCP client, another cross-origin and authentication path, and OpenData MCP tools that overlap the editor. It also avoids sending the OpenData key to a model provider for hosted MCP. Tool descriptions must be maintained in OpenStudio as the service changes.

The OpenData-side contract provides anonymous capped discovery, authenticated metadata and queries, browser CORS including readable rate-limit responses, and the connection handoff. The planned handoff uses a consent page and code exchange for a read-only app key, with expiry and rotation per user, app and callback origin. Anonymous discovery returns metadata rather than query rows. These service changes are a dependency, not an OpenStudio server feature.
