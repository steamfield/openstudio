# 20. Project format and chart operations

> **Status:** DONE (2026-11-28), merged to main with the operations sprint (`plans/archive/sprint-operations-library.md`, tags `ops-phase-1` to `ops-phase-3`, `ops-phase-5`, `ops-phase-7`); final review fixes merged 2026-11-29
> **Technical RFC:** none; the technical design is in the execution plan
> **Execution plan:** [sprint-operations-library.md](sprint-operations-library.md) (done)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 0 (foundation)
> **Depends on:** nothing. Runs beside 01 and 02. Blocks 04, 05, 06, 10, 16, 19.
> **Size:** M
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Data` (Data, column menu open); `Publish` (Publish, browser only); `PublishHosted` (Publish, on a server); `DataRecipe` (Data, a recipe step broken after a replace); `PublishVariants` (Publish variants: iframe, progress, refusals).

## TL;DR

Define two things once, before the features that depend on them: the project file (version 2), and the operation, which is the single way any change is made to a chart. A person using a control, the assistant and an outside agent all make the same named, validated, undoable change. This is what keeps an AI-made chart editable by hand, and it stops six later specs from each changing the file format on their own.

## Problem

### Who

Every author, indirectly. And the three things that will change a chart on an author's behalf: the editor's controls, the in-app assistant (RFC 19), and agents and scripts (RFC 16).

### What

An author's chart is changed today by about 25 pieces of component state and setters scattered through the interface code, so there is no single definition of "a change". Anything other than the existing controls that wants to edit a chart would have to write the chart's JSON directly, which produces charts the controls cannot represent, undo steps that mean nothing, and project files that stop opening.

### Evidence

- Chart edits are spread across `src/Workbench.tsx` (about 25 `useState` calls), `src/Inspector.tsx`, `src/ChartControls.tsx:143-476` and `src/TableMapControls.tsx`. None is callable outside React.
- The project envelope is at version 1 and `parseProject` rejects anything else (`src/project.ts:218`). RFCs 04, 05, 08, 10, 14, 17 and 18 each need to add to it.
- The project does not record what kind of chart it is. A stacked bar and a grouped bar share a mark, so the type cannot always be inferred from the spec. The gallery (RFC 05), per-type controls (RFC 06) and "read chart" for agents (RFC 16) all need to know it.
- The first draft of these plans defined an operation three different ways: a getter and setter over the spec (RFC 06), a function from project to project (RFC 19), and recipe steps over data (RFC 04). The review of the plans caught it.
- Embeds are built from `spec.data`, which carries every column of the prepared rows (`src/project.ts:43`), including columns the author has hidden. Nothing in the project says what should ship.
- Undo exists and works (`editDocument` in `src/document.ts`, 100 steps), but steps have no names.

### Why now

It has to land before RFC 06 builds forty new controls and before RFC 04 changes the file. Retrofitting an operations layer under finished controls is the expensive order.

## Solution

### Jobs to be done

When something changes my chart, whether I clicked a control, asked the assistant or ran a script, I want it to behave the same way, so I can always see what happened, undo it and carry on by hand.

- **Functional:** One kind of change, one history, one file format.
- **Emotional:** Nothing about my chart is out of my reach or silently different.

### Core experience

This spec has no screen of its own. Authors meet it in four places.

Every change has a name. Undo and redo say what they will do ("Undo: change chart type to stacked bars"). The assistant's change list (RFC 19), the History panel (RFC 15) and API results (RFC 16) show the same names, because they are the same operations.

A chart knows what it is. The gallery shows the selected tile and Refine shows the right controls for every chart, including one made by an agent or imported as JSON. A spec that matches no known type opens as "Custom chart": it renders, text and theme controls work, and a notice explains that type-specific controls are unavailable until a type is chosen.

Files keep opening. A version 1 project opens and is upgraded without a prompt. A project from a newer version of OpenStudio opens read-only with a message saying which version wrote it.

What gets published is defined. A project records which columns ship with a published chart or embed. By default that is only the columns the chart uses, after filters. The Publish step states it in a sentence ("This chart publishes 3 of 9 columns and 48 of 212 rows") and "Get the data" is a separate, opt-in list of columns.

#### Entry point

None. This is the foundation under the editor's controls. Its visible surface is named undo steps, the "Custom chart" notice, the version message on open, and the published-data sentence in Publish.

#### Happy path

1. An author changes a bar chart to stacked bars from the gallery. The undo button's tooltip reads "Undo: change chart type to stacked bars".
2. They ask the assistant to sort by total. The change list shows "Sort by total, descending". Refine's Sort control now shows that value.
3. A colleague's script replaces the data through the API. The History panel lists "Replace data (API token: nightly)".
4. The author opens a project file saved a year earlier. It opens, upgraded, with no message.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| An operation would produce an invalid chart | The change is refused with the engine's validation message in plain terms; the chart is unchanged | Adjust the request or control |
| A project file is from a newer version | "Saved by OpenStudio 3.2. Open read-only, or update this install." | Update, or view |
| A version 1 file fails to migrate | The file is left untouched and the error names the part that failed, with a "Download original" button | Report it; the original is never overwritten |
| An imported spec matches no chart type | It opens as "Custom chart" with the notice above | Choose a type, or keep it custom |
| A recipe step created by a Visualize control is the cause of a broken chart | The step is shown in the recipe as owned by "Columns" and cannot be deleted from the Data step | Change it in Columns |

### What this is not

- Not a plugin system. Operations are defined by OpenStudio.
- Not real-time merging of concurrent edits. An operation applies to one project at a time.
- Not a second chart grammar. The chart itself remains an OpenChart spec; the project wraps it.
- Not the assistant. This is what the assistant calls.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Figma | Every edit is a named, undoable action available to the UI, plugins and its agent interface alike | Anything made by a plugin or AI is ordinary, editable content | Large surface to maintain |
| Datawrapper | Chart metadata is a JSON document with a `type` field, edited by the UI and the API | The API can do what the UI does | The API patches raw metadata, so invalid combinations are possible |
| Flourish | Settings defined per template in a settings file; data bindings as column ranges | Uniform settings panel | Bindings by column letter break when data changes shape |
| ProseMirror, Excel | A document changes only through transactions or commands | Undo, collaboration and automation all follow from one mechanism | Up-front design cost |

### User expectations

Authors expect undo to work the same no matter what made the change, and expect old files to open. Developers expect a chart made through the API to look and behave like one made by hand. The pattern to follow is Figma's: one set of actions under every surface.

## Scope

### Must have (v1)

- [ ] Project format version 2 with automatic migration from version 1, and a refusal that explains itself for newer versions
- [ ] `chartType` recorded in the project, with "derive from the spec, else Custom" for imports
- [ ] Room in the format, designed now and filled in by later specs, for: column metadata and the recipe (04), a theme reference with snapshot (10), a geography reference (08), a linked source (14), story steps (17) and named tables (18)
- [ ] The published-data policy: which columns and rows ship, and a separate list for "Get the data"
- [ ] One operation shape: a name, typed input, a plain-language label, and a function from project to new project or error, covering the spec, the recipe and text fields
- [ ] Every existing inspector control rewritten to call an operation
- [ ] One stable way to refer to parts of a chart (a series by name, an annotation by id, an axis), shared by canvas selection (RFC 02), the assistant and the API
- [ ] Named history entries and named undo and redo
- [ ] Recipe steps carry an owner, so a step created by a Visualize control is managed there
- [ ] An evaluation runner with a first set of fixture projects and expected results, which RFC 19 and RFC 16 extend with model-driven cases

### Should have

- [ ] A published JSON Schema for project files
- [ ] An operation log exportable for debugging

### Won't have (this version)

- [ ] Third-party operations. No extension point until the built-in set is stable.
- [ ] Automatic merge of two people's operations. RFC 15 uses locking.
- [ ] Downgrading a project to an older format. Old installs open newer files read-only.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| No file left behind | Every version 1 fixture and all eight sample documents open in version 2 and render identically | Screenshot comparison in CI |
| One path | 100% of chart changes in the editor go through an operation | A test that fails on any direct spec write outside the operations package |
| Format stability | RFCs 04, 05, 08, 10, 14, 17 and 18 land without another version bump | Checked as each lands; additions only |
| Named history | Every operation has a label that a tester can match to what changed | Review of the full list |
| Portable | The operations package runs with no browser | Its tests run in a plain runtime in CI |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| The format can reserve room for later specs without knowing their final shape | Medium | Each of those specs contributes its fields to this design before it is frozen |
| Named operations can cover what authors need without a raw-patch escape hatch | Medium | The evaluation in RFC 19 runs both ways; a validated raw patch can be added as one more operation |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| This becomes an abstraction project that delays visible work | Medium | High | Scope is the existing controls only. New operations arrive with the specs that need them |
| Operation granularity is wrong (too fine for the assistant, too coarse for controls) | Medium | Medium | Start from what controls do today; let operations compose into one history entry |
| "Custom chart" becomes a dumping ground for agent output | Medium | Medium | Agents work through named operations by default, so their charts keep a type |
| Published-data policy is skipped by an export path | Low | High | One function produces shipped data; embed, publish and API all call it, with a test per path |

## Open questions

- [ ] Is the assistant's conversation part of the project file? It helps handoff, and it can contain data samples the author did not expect to share. Recommendation: stored beside the chart in the library, excluded from exported project files.
- [ ] Should hidden columns be removed from the saved project on publish, or only from what ships? Recommendation: only from what ships; the draft keeps everything.

## Handoff

### For technical planning

**Problem:** no single definition of a change or of a chart's type, and a file format seven specs are about to alter.
**Goal:** one project format and one operation shape under every surface.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** no file left behind, one path, format stability, named history, portable (targets in the table above).

Where to start:

1. Move `src/project.ts`, `src/document.ts` and `src/composition.ts` into a package with no React dependency. `project.ts` imports `isSupported` from `src/Preview.tsx`; move that function first.
2. Write the version 2 type with every later spec's fields sketched in, then `migrateV1`. Change `parseProject` (`src/project.ts:218`) to migrate instead of reject.
3. Define the operation type and a registry. Port the setters in `src/ChartControls.tsx:143-476`, `src/Inspector.tsx` and `src/TableMapControls.tsx` one section at a time, each validated through `validateProjectSpec` and committed through `editDocument` with its label.
4. Add `chartType`, set by `compose()` in `src/composition.ts`, and a `deriveChartType(spec)` for imports.
5. Add `shippedData(project)` and route every export through it. `prepareProject` (`src/project.ts`) is the place it reads from.
6. Write the evaluation runner: a fixture project, a list of operations, an expected project.

Technical constraints: the package has no DOM, React or network dependency; every operation is a pure function; nothing bypasses `validateSpec`.

Dependencies: OpenChart's `validateSpec` and `applySpecPatch`.

### For design (ce:design)

Experience qualities: transparent, safe.
Reference products: Figma's named undo history.
Key interactions: the undo tooltip, the "Custom chart" notice, the published-data sentence in Publish.
