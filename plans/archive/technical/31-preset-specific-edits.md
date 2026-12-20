# RFC 31 · Global and size-specific chart edits

> **Implemented · 2026-12-17**\
> [Product plan](../31-preset-specific-edits.md) · [Technical RFC](31-preset-specific-edits.md) · [Delivery record](../deliver-social-sizes.md) · [Design board for preview and export only](../../design/mocks/SocialSizes.dc.html)\
> Depends on [RFC 30](30-social-sizes.md) for target definitions, exact rendering and downloads. Written against `8563035a` and OpenChart 9.18.1. The [delivery record](../deliver-social-sizes.md) documents the final interfaces.

## Summary

Keep `project.spec` authoritative for the shared chart. Save a small, validated set of layout choices per adjusted target alongside it. Derive a complete OpenChart spec for each render. A named preset supplies a frame, the chart owns the edits, and the current UI supplies the editing scope. Neither storage nor export consults whichever tab happens to be active.

This supersedes RFC 30’s preview-only Visualize surface, unchanged project format, mutable preset geometry and global-only inspector. Retain 30’s real PNG proof, layout measurements, exact-size checks, device isolation, image limits and batch contract. Integrate both designs before shipping edits.

## Current state

Paths are relative to the repository root. Engine line numbers refer to the installed packages’ `dist/index.d.ts` or `dist/index.js`.

| Evidence | Consequence |
| --- | --- |
| `packages/core/src/project-format/types.ts:77–110`, `saved-text.ts:11–46,81–88` and `parse.ts:122–135,150–193` | Runtime `StudioProjectV2` holds one spec. The saved envelope may already be v2, v3 or v4. A newer version is refused. Both writers share the envelope and compact size cap. |
| `packages/core/src/project-format/annotation-ids.ts:11–31,62–97` and `edit.ts:103–138` | IDs survive reordering but uniqueness is per annotation list. Repair can assign new IDs. A path index alone cannot identify the authored note. |
| `packages/core/src/operations/annotate.ts:179–255`, `refine-legend-labels.ts:101–152`, `apply.ts:65–80,93–160` | Existing calls change the base. Validation covers the base spec and serialized size. Theme edits can detach a theme reference. Batches are atomic. |
| `apps/web/src/editor/state/selectors.ts:86–111,203–211`, `canvas/Preview.tsx:150–159` and `canvas/useCanvasParts.ts:15–31,66–70` | A derived preview currently becomes read-only. Canvas handling identifies a target from the first edit. Device diagnostics depend on base spec identity. A merged social spec needs a separate edit path. |
| `packages/core/src/export-frame.ts:12–30`, `export-options.ts:87–114`, `packages/mount/src/index.ts:28–76` and `apps/web/src/editor/commands/image-export.ts:74–175` | Export derives and clones a spec, then draws through a common mount. The mount has broad interaction modes. RFC 30’s fractional PNG density remains a prerequisite. |

## Design

### Modules and boundaries

Follow the [architecture](../../../docs/architecture.md). Put the target and recipe registry proposed in 30, the closed layout types, parser, field eligibility checks, reconciler and pure resolver in `packages/core`. Reuse them from project parsing and operations. Keep the resolver independent of DOM, browser storage, agent context and UI state. Avoid a cycle by importing project types only in leaf modules. Keep `packages/mount` responsible for drawing and engine interaction. The editor selects a view and owns events, job lifetime and browser preferences. Publish consumes editor selectors and commands. Stores persist one chart body under the existing revision and access rules.

### Project format and identity

Example of the **additional project field** after moving the text annotation with ID `peak` and placing the legend in Instagram portrait. The shared spec, source, theme and recipe remain in their usual fields.

```json
{
  "socialLayouts": [
    {
      "target": {
        "id": "builtin:instagram-portrait",
        "name": "Instagram portrait",
        "width": 1080,
        "height": 1350,
        "recipe": "instagram-portrait-v1"
      },
      "noteOffsets": [
        { "annotationId": "peak", "dx": 8, "dy": -16 }
      ],
      "legendPosition": "bottom"
    }
  ]
}
```

| Lifetime | Contents | Retrieval |
| --- | --- | --- |
| App catalog and browser preference | RFC 30 built-ins and reusable personal frames, e.g. `custom:<uuid>` with `custom-v1` | Read once through 30’s subscribed catalog. Never require a preference record to open a project. |
| Project | Optional `socialLayouts` with one immutable target snapshot and at least one adjustment per entry | Index by target ID within this chart. Persist on first local change. No copies of base rows, styles, image bytes, checks or generated specs. |
| Editor session | Active ID, scope, checked IDs, selected part, draft, zoom, render generation and job | Start in Devices. Reset on open and import. Persist none of these with the project. |

Use permanent namespaced IDs. A target binds one immutable pixel pair and one versioned rendering recipe. The recipe determines density, logical size, margins and typography policy from [RFC 30’s measurements](30-social-sizes.md#layout-and-raster-experiment). Pin those rules in code. A changed recipe or dimensions requires a new ID. Retain old recipes for saved charts. Pinning the recipe cannot freeze browser fonts or future engine layout, so proof after upgrades.

Join catalog and chart by ID in catalog order, then append chart-only targets in saved order. For matching IDs the chart snapshot wins, including its export name. Show an alias for a renamed browser entry in size management. Persisting a personal rename never writes to a chart. A resize is Save as new size, with a fresh ID and distinct name. A deleted template with adjustments remains in this chart. A same-ID geometry conflict quarantines the preference here, warns and offers to save it under a fresh ID. Never apply edits by equal name, ratio or pixels. Disambiguate name collisions with origin and dimensions, then a short unique ID if needed. Use RFC 30’s filename collision handling.

Reset of the last field removes that layout. Omit the entire key when empty. If the target survives only in the chart, offer to save a personal copy before removal. Preserve its ID if free, otherwise allocate a fresh one and disclose the change. Reconcile checks by surviving IDs only. If active disappears, choose first checked in catalog order or first built-in. Never silently substitute a checked file. Keep Undo available even when no browser entry survives.

### Values and validation

1. **Strict shape.** Parse plain data, reject unexpected keys inside the new records, nulls, missing fields, wrong types, malformed identifiers and duplicate target or note IDs. Use arrays and transient Maps, never user-supplied property paths. Require exactly the five target fields in the example. Each layout has a required target, an optional nonempty noteOffsets list and an optional legendPosition. Require at least one of those optional fields. Each note entry requires all three fields shown. Require canonical RFC 30 names and integer dimensions 320–2400 per side. Check built-in IDs, dimensions and recipes against the immutable registry and custom UUIDs against the custom recipe. When loading a project, validate the stored name and use the current catalog label for a built-in so a copy change does not break old charts. New operations still require the entire current definition. Reject arbitrary scale, CSS, transforms, scripts and unknown recipes. Name uniqueness belongs to personal preferences. Chart snapshots can legitimately share a name.
2. **Bound work.** Proposed initial limits are 32 adjusted targets per chart and 256 text offsets per target, independent of 30’s eight files per download. Retain the compact 20 MB ceiling. Require nonempty exact annotation IDs and finite logical offsets within plus or minus the logical frame width and height respectively. Do not coerce strings or clamp. Test these bounds with dense charts before sign-off.
3. **Resolve references.** On v5 load, check the raw base list before ID repair and verify again after normalization. Require one match with `type: "text"` per referenced ID. Reject dangling, duplicated or incompatible saved references with the target and ID. No index guessing. Keep legacy ID repair for unreferenced notes. Existing maps and tables cannot own these chart adjustments.
4. **Apply a closed set of fields.** Missing means inherit. A stored `{dx,dy}` replaces the complete OpenChart offset relative to the computed label position in logical CSS pixels. It never changes x, y, anchor, content or connector. A zero pair explicitly pins. `legendPosition` accepts the same six values as `legend.setPosition` plus `auto`. For Auto remove the position on the derived clone. Retain visibility, labels, offset and other settings. A reset deletes the local choice. A drag with no movement is a no-op. Once an exception exists, a later equality with the base cannot erase intent.
5. **Check compatibility separately from file integrity.** Use OpenChart 9.18.1 `getBreakpoint` on logical width and verify the active branch against the actual mount. `ChartSpecOverride` (core declarations 5156–5193) and `applyBreakpointOverride` (engine JS 25871–25925) allow a replacement annotation list and merged legend. For v1 refuse new note placements when that branch defines annotations, even with matching IDs. Likewise guard an explicit conflicting responsive legend position. Keep existing blocked choices visible and resettable. Do not silently write into responsive overrides. A hidden legend keeps a dormant position, labeled “Legend hidden globally”. Reject new legend placements until shown. Skip the dormant field when checking visible output.
6. **Validate the result.** Use `validateSpec` on the base and each changed effective spec before accepting an edit. Validate every distinct affected layout on read and shared edits, one transient spec at a time. Check shape and limits before expanding. Reuse checks for identical inputs. A structurally invalid result aborts the whole change. A valid chart with a missing data point, unavailable font or clipped note can still open for repair. Report these at render time. Avoid DOM or network work in parsing.

### Compatibility and storage

Propose **envelope v5 only while adjustments exist**. This is an explicit exception to the old v2-only roadmap guidance, following the live map and sequence precedent. An older editor could otherwise keep an unknown field and invalidate its references while editing the base. Keep runtime version 2. Add shape checks in `checkProjectExtensions` (`packages/core/src/project-format/fields.ts:37–45`) and perform reference checks after validating the spec in `parse.ts:129–135`. Extend `LATEST_FORMAT_VERSION`, `savedFormatVersion`, `parseEnvelope` and the saved-shape checks together. v5 requires a nonempty valid field. Reserve the key and reject it on older Studio envelopes with a clear version error. Check for preexisting extension collisions before adopting the name. v1 migration, plain OpenChart import and ordinary v2–v4 files stay unchanged. Future unsupported versions raise `NewerProjectError`. After the last reset, the next save uses the existing minimum version, including v4 for a sequence.

- Read through `parseProject` and write through `serializeProject` or `projectFileText`. Preserve unknown unrelated fields, map boundary stripping and the size check. Check `packages/library/src/read-chart.ts:24`, `chart-record.ts:33–34`, `derive-meta.ts:33–35`, `apps/api/src/routes/charts.ts:26–46`, `file-store/file-store.ts:588–589` and `mcp/chart-target.ts:42,83`. Make the HTTP version and raw-body fast paths honor the validated shape. Verify reported version and byte counts, including attributed saves.
- Reopen, download project, backup and restore, duplicate, local folder change, in-chart import and IndexedDB, HTTP and file store round trips retain the same layouts. Trace `apps/web/src/charts/library-actions.ts:41–55,134`, `chart-session.ts:266–300`, `editor/autosave.ts:64` and `editor/commands/commands.ts:229`. A replacement project brings only its own adjustments. Copying a chart preserves IDs within the independent copy. Imports of raw specs start clean.
- No second database, preference sync, parallel revision or per-size lock. Keep current viewer restrictions, revision checks and autosave ownership. A stale writer reloads under the existing conflict flow. Never merge two unknown revisions by timestamp. Do not send target names, offsets or catalog data to embeds, CSV, thumbnails, public specs, logs or analytics. Editors with project access can read the saved names.

### Operations and history

Add `operations/social-layout.ts` to the registry at `packages/core/src/operations/registry.ts:37–48,97–110`. Keep ordinary operations global. The new inputs explicitly name the target. Setters carry the complete checked snapshot for first use and must agree with any existing snapshot. Reset uses the saved ID. Labels below use the saved display name.

| Call | Additional input | Example undo label |
| --- | --- | --- |
| `social.setNoteOffset` | `target, annotationId, dx, dy` | Move note on Instagram portrait |
| `social.setLegendPosition` | `target, position` | Move legend on Instagram portrait |
| `social.reset` | `targetId` and exactly one of `{field:"note", annotationId}`, `{field:"legend"}`, `{field:"all"}` | Reset note position on Instagram portrait / Reset legend on Instagram portrait / Reset Instagram portrait |

Reuse the legend parser and eligibility check in `packages/core/src/operations/refine-legend-labels.ts:101–127`. Validate against the current project on every invocation. A stale target, ineligible field or absent reset must return a typed refusal. Never change `spec.theme`, `theme.ref`, source, recipe, sequence or shared annotation when applying a local operation.

Route all UI changes through `applyOperationResult` and the existing batch path (`apps/web/src/editor/commands/run-operation.ts:110–151,346`). One completed drag or repeated keyboard gesture produces one entry. Include chart, scope, target, property and note ID in any group key. Close it on scope or selection changes. Keep global labels intact and surface their scope in history UI. For offscreen Undo/Redo derive the changed target by comparing layout records before and after, never by parsing the label (`packages/core/src/history.ts:11–16,55–78`). A batch touching several sizes announces the affected list.

**Destructive global edits.** Have a common impact check in `applyOperation` compare the old and proposed note identities and capabilities before validation. Reorder and text changes retain references. A deletion, identity replacement, conversion to map/table or incompatible type change with losses returns a refusal identifying the resets required. The UI previews the exact losses. On confirmation submit those targeted resets followed by the original operation as one atomic batch with the original action label. Recheck revision and impact. Undo restores the note and placements together. A failed batch leaves both intact. Never infer continuity across wholesale replacements, even if IDs are reused. Data refresh with an unplaceable point keeps the linked adjustment for recovery.

Expose the typed calls and a bounded read of target definitions, adjusted fields and status through authorized assistant and MCP inspection and tool schemas. Current raw `canvas.edit` is excluded (`packages/core/src/assistant/tools.ts:32–54`), and MCP checks `assistantTools` (`apps/api/src/mcp/change-tools.ts:117,278–292`). Keep raw transactions excluded. Global-only calls always disclose Global in proposals. Never infer a target from an open browser. Require explicit resets in destructive automation batches and respect existing write authorization. API project writes validate the same envelope. For a requested social proof, require an explicit target and the same resolver or return unsupported. Default MCP pictures remain shared.

### Resolution and retrieval

Proposed pure entry point `resolveSocialFrame(project, source, target, view)` returns a checked target, logical frame, derived spec, field origins and issues. `view` is explicitly `global` for the shared editing canvas or `final` for This size, proof and export. Do not default it from session state.

1. Capture one immutable chart revision, current rows, `selectImageSource`, fonts, export appearance and target definitions. Match any stored layout by stable ID. Verify its descriptor. Compute the frozen recipe before resolving positions.
2. Start from the selected shared image source each time. In `final` only, replace matched text offsets and the requested legend position on an immutable copy. Never use the previous target’s result as input. Respect the active responsive branch. Return an issue if it would mask an adjustment. Obtain each field’s source from the presence of a choice, never from value equality.
3. Use RFC 30’s fixed frame through `exportFrame` and `imageSpec`, with derived type floors, theme and placement insets. Validate the resulting spec and pass a structured clone to `mountVisualization`. Preserve the authored project and responsive definitions. Live Canvas and the proof use the same logical dimensions, resolved spec and fonts.
4. Run layout checks on the target mount. `unplacedAnnotationIds` (`packages/core/src/annotation-placement.ts:4–10`) maps indexes back to the actual drawn list. Check each adjusted note is rendered as expected and its bounds fit the inner frame. Verify legend support, content and placement against engine layout. Unexpected omissions, ambiguous correspondence or clipping fail the target. Warn separately about possible collisions. If the engine lacks sufficient geometry, require upstream support before enabling that field.
5. Publish resolves **every checked ID** in final view from the same frozen inputs. Use RFC 30’s sequential rendering, cancellation, stale-result guard, PNG decoding, byte limit, name planning and all-or-nothing delivery. Invalidate on project, selected year, resolved appearance, font, access, frame or selection changes during a job. Cancel before handoff and ask for retry. Proof cache keys must also distinguish scope, input revision and target recipe. Scope, Fit and zoom never affect exported positions. Keep only the active proof. Never fall back to an unadjusted image on failure.

Example for the JSON above using RFC 30’s portrait recipe. A shared offset of `(3, 5)` resolves to `(8, -16)` for portrait and stays `(3, 5)` for LinkedIn. The portrait displacement from the computed position is `(20, -40)` output pixels at 2.5×. A later global move to `(-4, 2)` leaves portrait unchanged. Resetting that one note yields `(-4, 2)` and preserves the Bottom legend. The offsets are independent of output margins and zoom.

### Engine work

OpenChart 9.18.1 `TextAnnotation.offset` and `AnnotationOffset` (core declarations 4401–4406, 4455–4503) describe displacement from a computed position. `isAutoPlacement` and `hasExplicitOffset` (engine JS 1647–1679) treat a present offset specially. A drag starting from automatic placement can jump if the application merely adds a pointer delta to zero. `LegendPosition` and `LegendConfig` (core declarations 42, 4873–4877) describe the other supported choice.

**Gate before implementation.** Capture real `EditTransaction` events for a text drag starting in automatic and manual placement. The fixture at `packages/core/src/canvas-edit.test.ts:12–32` demonstrates one possible path. A real drag may produce a compound transaction. Verify that the new label stays at the release point when recompiled with the original anchor and the saved offset. Test clipping, zoom, placement margins, touch, keyboard nudges and dragging across another point.

Translate only a verified, complete move of one eligible label into `social.setNoteOffset`. Validate every operation, expected ID, source list and captured generation. Reject mixed edits, text, connector, point, array replacement, unknown paths and index drift as a unit. Never forward a rejected local transaction to `canvas.edit`. Redraw from the committed spec on cancel or refusal. Use engine-provided logical coordinates once. For raw pointer coordinates invert the canvas transform, subtract the inner origin and divide by density exactly once. No adjustment for screen pixel ratio.

In Global, resolve gestures back to shared IDs and allow only edits that round-trip through the original operation on the base spec. Never write the fixed social dimensions, generated type floors or injected chrome to the base. Offer Devices for actions without an unambiguous mapping.

The existing broad `MountOptions.interaction` cannot by itself restrict handles to label moves. Require a verified capability to suppress misleading handles and keyboard actions. If an offset-only drag or matching bounds cannot be expressed reliably, file the engine requirement under [21](../../21-openchart-engine-work.md). Keep the release blocked on the drag requirement unless the PRD is explicitly narrowed. Never draw substitute note marks in the editor.

### Interface and lifecycle

Follow [DESIGN.md](../../../DESIGN.md). Retain the [picker](../../design/mocks/SocialSizes.dc.html#picker) and [Publish checklist](../../design/mocks/SocialSizes.dc.html#publish) from 30. Before review add board states for the scope control, inherited versus adjusted property, global comparison, reset and recovery. The old board cannot validate drag behavior.

- **Visualize.** Add `editScope` to 30’s per-chart social state. Route changes and size selection follow the [PRD](../31-preset-specific-edits.md#visualize). Scope changes never write to history. Show the shared inspector in Global with the same frame and a hidden-adjustment count. In This size gate actions before dispatch, including shortcuts, assistant entry, context menus, paste, placement tools and delayed input. Global-only UI requests switch and focus via Edit globally. Proposals from the assistant explicitly disclose the scope before application. Data remains a shared step.
- **Canvas.** Keep the inert Devices desk and isolate its resize observer and diagnostics (`apps/web/src/editor/Canvas.tsx:151–204,268–284`). Use one additional active social surface, live during editing and replaced by the final still for proof. Isolate selection, tick reports, unplaced notes and focus. Enable only eligible chart actions on the full source. Preserve the existing read-only guard for filtered years, sequence playback, fix previews, stale rows, viewer tabs and unsupported kinds. Never relax the base identity guard for every derived preview. Make Reset reachable from the adjustment list even when a note cannot be drawn.
- **Transitions.** Capture chart identity, revision, target, generation, scope and field at gesture start. Finish valid fields before changing context, keep invalid fields focused, cancel unfinished drags, disarm tools and ignore late callbacks. Invalidate on undo, redo, replacement, ownership loss, route exit and unmount. Reset through `perChartReset` (`apps/web/src/editor/state/per-chart.ts:5–26`) and reconcile external change, undo, redo, import and chart open in `state.ts:411–467,497,599`. Rebuild the catalog from the new present. Restore active ID only if valid. Cancel pending proofs and revoke URLs. A theme refresh or completed geography attachment also invalidates dependent renders.
- **Publish.** Keep the real section order, device-labeled Checks and action priority in 30. Derive row adjustment counts from the project. Distinguish unverified from checked and failed. Edit layout carries a target ID and return focus, independent of the checklist. Publish has no scope switch. Its proof always uses final. Single image, device diagnostics, embed, sequence playback and ordinary exports read the global spec only.

### Errors

| Failure | Response |
| --- | --- |
| Invalid field, nonfinite coordinate or malformed call | `OperationInputError` at the field. Retain the valid chart and history. |
| Stale gesture, missing identity, responsive conflict or destructive impact | Cancel stale work. For an attempted change show `OperationRefusedError` in the active control with the affected size and recovery. |
| Malformed project, unsupported version or excess bytes | Use `ProjectFormatError`, `NewerProjectError` or `ImportRefusedError` through existing import and store paths. Keep original bytes untouched and the prior chart open. Never silently drop bad adjustments. |
| Valid project, failed frame | Show Needs review by that size, preserve checks, offer reset, repair or uncheck. Keep other charts and global editing usable. |
| Unexpected failure | Log once with operation and stage, without chart data. Show a fixed sentence on the owning surface. Dispose the mount, release pending work and allow retry. |

## Testing

Start with the [test map](../../../docs/test-map.md) and [testing rules](../../../.claude/rules/testing.md). Test through public interfaces with real operations, stores and OpenChart. Observe each new case fail before accepting it.

| Boundary | Required evidence |
| --- | --- |
| Core | Walk the PRD’s complete two-target example and compare resolved specs and original project. Include equal pixels with distinct IDs, automatic versus zero, explicit Auto versus inheritance, shared theme reference, no-op, reordering, duplicate and repaired IDs, breakpoint replacements, missing anchors, type conversion, stale batches, exact labels and atomic undo. |
| Format and stores | Round-trip v1–v5, older-reader refusal, last reset, sequences, malformed fields and limit edges. Exercise both writers, HTTP PUT, all chart store contracts, attributed revision conflicts, project downloads, duplicate, restore, outside change and a new browser with empty preferences. Verify assistant and MCP discovery, input refusal and explicit targeting. |
| Web browser and mount | Attempt both scopes by pointer, keyboard and touch. Cover Fit, 100%, insets, automatic placement, legend changes, viewer mode, failed gesture rollback, late callbacks after switching, active checklist reconciliation and reset from a failed proof. Check that no local change reaches the device mount, theme, embed or ordinary image. |
| Download boundary | In Chromium and WebKit check real project reopen and a two-file ZIP from Global with one unchecked active size. Decode filenames and pixels. Compare approved stills to extracted images and label bounds to live positions within one logical pixel. Include missing credit, failed inactive selection, stale job and cancellation with no partial download. |

## Phases and approval gates

1. Validate the PRD with authors and a revised board. Prove automatic-to-manual drag, capability gating, actual label bounds and legend placement on the real engine. Measure parsing and operation latency on the maximum layout set and a near-limit chart. Reduce caps if required.
2. Establish the schema, resolver, impact preview and operations. Show a portable edited chart through all writers and readers and verify older builds refuse it safely. Update format, architecture and authoring guidance together.
3. Connect the scoped inspector and live frame, then final proof and multi-file export. Require the PRD walkthrough, accessibility checks, browser fidelity comparison, store contracts and repository gate before release. No execution work is included in this draft.

## Alternatives, risks and open decisions

- **Save a full spec per edited dimension.** Simple standalone rendering and convenient to inspect. A later theme or data correction requires merging every copy, distinguishing intentional differences from stale values. Rows also multiply against the project limit. Generate a complete spec at read time instead. An ephemeral cache can be added after profiling.
- **Generic JSON patches or diffs.** Arbitrary paths can override data, introduce unsafe keys or retarget a reordered array. A typed choice records intent, including explicit Auto. The cost is a deliberate design decision for each new field.
- **Use OpenChart breakpoints alone.** Two independent targets can resolve to the same logical width, including Story and portrait in 30. Breakpoints also affect the embed. Preserve them for responsive output, keep social choices separate.
- **Compatibility and product tradeoffs.** Recommend v5 on first adjustment to protect work from unaware editors. Confirm older-client impact before release. Confirm the first two fields, Global comparison behavior and saved-name rule with authors. Recipe pinning protects frame geometry but cannot guarantee identical reflow after engine upgrades. Repeat the proof fixtures on upgrades.
