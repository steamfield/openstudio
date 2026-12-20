# RFC 02 · Replace data without publishing stale figures

[Execution order and status](README.md) · QA 1 · QA 11 · QA 2 · QA 14

**Done · 2026-12-17.** The [preparation check](../../../packages/core/src/preparation.ts) keeps the last good picture available for editing and blocks stale output. The [refresh delivery](../deliver-friction-refresh.md) added replacement previews, heading choices and playback checks. See [the MCP example](../../../docs/agents.md#replace-source-data) for the confirmation flow.

## Verification

All three live replays passed in local mode on OpenChart 9.18.1, first on `f74a9e97` and again on `cd1c4dde` after review.

- QA 11 · In live local mode the one-call update saved revision 2 and disclosed the ignored year. Preview and refusing a dropped filter input left the file unchanged. A confirmed broken draft blocked all four Publish actions and refused compute, render and check in fresh MCP sessions. Mapping Area to Region in the editor restored A 120 and C 180 in the downloaded CSV, embedded data and PNG. MCP computed 300.
- QA 2 · At 1024 and 1280 pixels, mapping 2025 to 2024 showed Maryland 109,500. The committing button stayed disabled until a heading was chosen. MCP refused a rename that acknowledged only the alias. Cancel kept revision 1. Keeping the extra 2025 column left it out of the reader CSV. Renaming changed the binding and preserved the title for review. Each change saved once and Undo restored the full project.
- QA 14 · A live preview named east and back when both selected a missing series. The saved broken sequence permitted a labeled base PNG and refused a settled step. One sequence edit repaired both filters without changing the step IDs or timing. Both settled views rendered. In the downloaded embed, Replay reached the final back step at four seconds and displayed North.

## QA 1

The [last good rows](../../../packages/core/src/last-good-rows.ts) deliberately keep the chart drawable when a recipe fails. Derive readiness on every load and candidate change from [brokenSteps](../../../packages/core/src/recipe/broken.ts). Report missing reads and conflicting output names separately. A revision check alone cannot detect a newly saved but broken recipe.

| Surface | When Region disappears |
| --- | --- |
| Data, canvas and Publish | Keep the reference picture labeled "Showing previous data". Link to the filter that needs Region. Keep source repair, project backup and Undo available. |
| CSV for readers, embed, image and local embed test | Block at the command as well as the button. Recheck the snapshot being exported. Leave the working source download available. |
| MCP and assistant | Report stale preparation before any diagnosis. Withhold stale prepared samples, summaries and calculations, including `compute_rows`. Refuse a current render and omit write pictures. A successful save still reports its revision. |
| Repair preview | Check the candidate. A valid repair can be previewed even when the saved chart is broken. |

Add one pure readiness decision in core with two consumers. The reader path must take a checked project before it can build the CSV projection, [embed](../../../packages/core/src/embed-document.ts) or [image](../../../apps/web/src/editor/commands/image-export.ts). The agent path uses the same decision inside [buildAssistantContext](../../../packages/core/src/assistant/context.ts) and [computeRows](../../../packages/core/src/assistant/compute.ts), and before raw step reads, reports and static pictures. Return diagnosis only where stale data could leak through statistics, sequence summaries or a render. Keep raw column-policy inspection and styling of already published specs possible. A spec alone cannot reveal that preparation failed.

Exercise every entry point above and add a caller enumeration check patterned on [one-path](../../../apps/web/src/editor/commands/one-path.test.ts) to catch an unguarded route. Preserve typed refusals and redact private fields. Never erase the recipe or invent the revision that last produced the rows.

### Repair after reopening

The resolver and dialog share [replacementTargets](../../../packages/core/src/replace-source.ts), including missing recipe inputs. MCP refuses unknown targets and row identifiers before writing. Verified a second import after reopening by mapping Area to Region and computing 300. Preserve the operation's mapping direction, for example `{"Region":"Area"}`. A name that is absent from the current source is eligible only if it resolves a specific missing recipe input. Exclude identity keys, generated fields, outputs of earlier steps and name collisions. Restore source metadata and order where known. Require the replacement file again if the incoming column was discarded. Show "Use Area for Region" before rerunning the whole recipe.

## QA 11

Change the committing button in [Import](../../../apps/web/src/steps/data/ImportDialog.tsx) to "Replace data". While the dialog is open, list incoming fields, destinations, ignored extras, dropped columns and downstream problems. Let the author retain 2025 in Data without adding it to the chart or reader policy. Show what will leave via [RFC 03](03-publishing.md). Cancel discards the candidate.

```mermaid
flowchart LR
  A[Import dialog] --> C[Evaluate replacement on a copy]
  B[MCP replace_data] --> C
  C --> D[Field choices and recipe and playback checks]
  D --> E[Cancel without writing]
  D --> F[Recheck original and choices]
  F --> G[One operation and one save]
```

Add optional `preview: true` to [replace_data](../../../apps/api/src/mcp/change-tools.ts). Require ID and revision for preview and for explicit confirmation of a risky write. Return the same field decisions and issues as the dialog without exposing withheld values. Keep `data.replaceData` outside the general agent allowlist. Add optional `keepExtra` for selected incoming names and `renameMapped` for existing names that take their incoming heading. Validate unique names, reserved names and destinations in core.

Evaluate the same operation on preview and commit, including workbook imports and accepted OpenData replacements. Share the parsed choices between `data.replaceData` and `data.importOpenData` while keeping their distinct credit and origin rules. A preview has no history, file write or event. Invalidate it on changed inputs, local edits or outside updates.

| MCP replacement | Commit rule |
| --- | --- |
| Matching headings, extra incoming fields or removal of unused source fields | Preserve one-call writes. Return a notice naming ignored and removed fields. Explain how to retain incoming fields with `keepExtra`. |
| A dependent field disappears, a period or unit changes, or preparation or playback breaks | Return affected fields and step IDs with scoped consequence codes before writing. Require explicit ID, revision and `accept` with the exact current codes to proceed. |
| Missing plotted field, duplicate mapping or invalid numeric axis | Keep the existing refusal. Acknowledgment cannot bypass it. |

For example, a confirmed alias can acknowledge `period:2024<-2025`. Recompute consequences on the submitted data and compare the full set, including the affected IDs. Reject stale or mismatched acknowledgments. The acknowledgment covers those effects only. A client must resubmit the reviewed rows unchanged if it wants that exact candidate. This avoids server session state and random row identities in confirmation tokens. Pin accepted writes with the store revision guard. If an unpinned retry reads a newer project, rerun the assessment before applying. Document the narrower breaking change for risky scripts. A deliberate broken draft stays recoverable under QA 1.

Check a matching-name update with one unused extra column in an existing script. It should save once and name the omission. Repeat with a dependency loss. The first call must leave the revision intact. Confirm once, then repeat with an outdated revision and mismatched issue codes. Both invalid attempts must leave the project unchanged.

## QA 2

Show "Values from 2025 will appear under 2024" with Maryland's 109,500 before accepting the mapping. Preserve ordinary aliases. Require an explicit keep or rename for different year tokens or recognized unit changes. Show both headings for all other mappings, since no heuristic can infer every editorial meaning.

Use the existing [rename logic](../../../packages/core/src/rename-column.ts) inside the same transaction for an accepted heading change. Update references, recipe, table settings, sequence and publication policy. Flag the old year in authored text for review. Leave prose under the author's control.

## QA 14

Return independent answers for preparation, drawing and playback. For a drawable base with a broken story, allow a clearly labeled static base image and block timed output. If preparation is stale, it takes precedence. Preserve the existing privacy check before inspecting any predicate.

[Sequence reporting](../../../packages/core/src/sequence.ts) can receive only the first diagnostic from the engine. Inspect the intro and every step for lost series references, including referenced point notes, then run the engine's whole-story validation at both sizes. Distinguish a suspect reference from a confirmed playback failure. If the engine stops early, list remaining affected IDs from the reference scan and mark unverified steps as such. Preserve the [targeted repair path](../../../packages/core/src/operations/sequence.ts) that can validate one broken view at a time. Validate the complete repaired sequence in one `sequence.set` when intermediate edits would fail. Never assume North means East.

## Release checks

- In the [loans replay](../friction-report.md#loans-refresh), deliberately save the broken draft. Reopen in Publish and a new MCP session. Neither can deliver 20 and 80 or a sum of 100 as current. Supply the file again and map Area to Region. CSV, embed and rendered bars show A 120 and C 180. The sum is 300.
- Run the [two-state replay](../friction-report.md#two-state-comparison) once adding 2025 and once replacing 2024. Prove cancel preserves revision, confirm saves once and Undo restores the full project. Check an ordinary District alias, a hidden field, a conflicting heading and a concurrent edit.
- In the [sequence replay](../friction-report.md#sequence-replay), give `back` the same East filter as `east`. Replace East with North. See both IDs before saving. Repair both and compare authored times, notes and IDs with the original. Verify actual playback as well as the static proof.
