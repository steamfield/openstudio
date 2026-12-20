# RFC 30 · Social sizes

> **Status** · Implemented · 2026-12-17 · revision after devil’s-advocate review\
> [Product plan](../30-social-sizes.md) · [Technical RFC](30-social-sizes.md) · [Delivery record](../deliver-social-sizes.md) · [Design board](../../design/mocks/SocialSizes.dc.html)\
> Depends on the shipped image, theme, map and sizing work. Written against main `8563035a`, OpenChart 9.18.1.

> **Editing extension** · [RFC 31](31-preset-specific-edits.md) and its [PRD](../31-preset-specific-edits.md) take precedence for live Visualize editing, target identity, operations and project persistence. Keep this RFC’s rendering measurements, final proof and download contract.

## Summary

Use the exact PNG as the Social preview. Render one target at a time with the same command used to produce the files. Keep the existing interactive device preview mounted, and keep social dimensions out of the document, ordinary image settings and embed. A single checked target downloads directly. Multiple targets produce one flat ZIP.

## Current state

Paths below are relative to `apps/web/src/` unless they name a package or app.

| Evidence at the base commit | Consequence |
| --- | --- |
| `editor/CanvasToolbar.tsx:23–84,152` derives width segments from core. Height calls `layout.setHeight`. `editor/Canvas.tsx:150–218,268–284,452–485` measures the paper, scales its wrapper and owns handles. | Writing both fields to simulate a preset would save an edit and change responsive output. The existing zoom ladder bottoms out at 25% in `editor/canvas/ZoomControl.tsx:5`. |
| `editor/state/overlayReducers.ts:48–54` copies an in-range single-image width into `state.width`. `editor/commands/downloads.ts:74–88,134–165` uses measured `previewWidth` for images and `width` for embed and Test locally. | Both values must remain device dimensions. Social never dispatches `imageOptionsChanged`, `widthChanged` or `previewWidthChanged`. |
| `packages/core/src/export-options.ts:17–65,87–114` defines preset IDs, default 2× scale, `imageSize` and `imageSpec`. `packages/core/src/export-frame.ts:12–30` resolves the host and static table path. `apps/api/src/mcp/inspect-tools.ts:187` builds its input enum from `SIZE_PRESETS`. | Preserve the existing preset union and wire IDs. Add a resolved fixed-size input below that UI and API contract. |
| `editor/state/selectors.ts:86–145,166–184` chooses the year or sequence base, effective table options and primary action. `steps/publish/PublishStep.tsx:15–77` mounts Checks, FontNotice, Embed, Image and StepFooter. `steps/publish/ImageSection.tsx:79–138` measures the single output. | Reuse the source selector, section navigation and primary action rules. Stop single-image measurement while that branch is absent. |
| `editor/commands/image-export.ts:74–175,234–279` owns the isolated mount, deadline, font registration and direct download. `editor/commands/embed-download.ts:183–214` packages a folder with fflate. `editor/EditorProvider.tsx:269–288` aborts chart exports on cleanup. | Separate rendering from download, and reuse the cancellable ZIP pattern. No new dependency, server or permission. |

## Design

### Modules and boundaries

Follow [the folder map](../../../docs/architecture.md). Keep UI out of core and storage out of the reducer. Steps may import editor code. The toolbar must never import Publish.

- **Core** · Add a pure `social-sizes.ts` with the six records in [catalog order](../30-social-sizes.md#starting-sizes), label and dimension validation, ratio formatting and a file planner. Built-ins have permanent namespaced IDs. Reuse the Square dimensions. Keep Social card 1200 × 630 separate from LinkedIn 1200 × 628. Define a validated `FixedImageOptions` variant with `size: {preset: 'fixed', width, height}` in logical units and literal PNG, positive finite raster scale, theme background, chartOnly false. Carry final pixel dimensions and any inset separately in the resolved target. Widen only the rendering inputs of `imageSize`, `imageSpec`, `exportFrame`, `withImage` and `withDrawing` to accept this alongside `ImageOptions`. Pass the two numbers through the existing fixed branch with `chromeLayout: 'subtract'`. Keep the format picker, iframe, `effectiveImageOptions`, site and MCP on their existing types. Reject tables before resolving a social frame.
- **Browser** · Add `editor/state/social-presets.ts` following `browser-settings.ts:55–132` for a cached external store, same-tab notification and storage events, including clear. Use `openstudio.social-sizes.v1` containing a versioned ordered array of custom `{id,name,width,height}` records, IDs from crypto.randomUUID with a custom prefix. Never persist chart IDs, user IDs, previews, selection or files. Shared browser profiles on this origin see the same names. Make this explicit in the dialog.
- **Editor** · Own `SocialSizeDialog`, toolbar and proof in editor. The provider shares a single catalog snapshot and actions with `steps/publish/SocialImageControls`. `editor/commands/social-export.ts` orchestrates rendering. Expose export and cancel via `commands/commands.ts:57–66` and the existing command factory. Pure functions receive values, never the store.

### Project format and operations

No new project fields, operations, undo labels, server routes, publish payloads or migrations. A preset is a browser preference. An inspector change still follows the usual operation and `applyOperationResult`. Neither ZIP nor preview writes the prepared spec back. Versions 2–4, chart backup, assistant, MCP render presets, embed, CSV and thumbnail contracts stay intact. An agent can already request explicit dimensions via MCP subject to its own picture limits. Browser preset management and bulk downloads are local UI actions.

### State transitions

Add one per-chart `social` field with `mode: 'devices' | 'social'`, `activeId`, `checkedIds: string[] | null`. Start in devices, first catalog ID, null. Keep social fit/zoom local to the proof. Keep transfer state separate from the selection. A null checklist means uninitialized and [] means deliberately empty.

| Event | Result |
| --- | --- |
| Toolbar Social or Image → Social sizes | Same action. Enter Social, retain active ID. When Social and Publish first coincide, seed null with just the active ID. Cover both `routeChanged` and in-route toggles with `routeStep` (`editor/state/state.ts:583–595`). Initialize once even under remount or panel displacement. |
| Picker or Preview | Set active only, reset proof to Fit. Checkboxes toggle by stable ID only. Never infer inclusion from matching width, ID order or focus. |
| Save new / edit / delete | New activates and, on Publish with fewer than eight checked, appends its ID. An edit preserves ID and position. Delete confirms, drops its check and chooses the first checked survivor in catalog order or first built-in if active was removed. Null stays null. |
| Devices or Single image | Restore the interactive desk, regular zoom and existing single-image options. Keep social choices on this chart through Data, step navigation and inspector hide/show. |
| Chart open, ownership reload or import | Reset via `perChartReset` (`editor/state/per-chart.ts:5`, `state.ts:411–441,497`). Keep browser presets. On undo, redo, external replacement, type change or assistant batch, reconcile in `editorReducer` (`state.ts:599`). Preserve on eligible changes, invalidate proof on changes to its inputs. Return to Devices and reset selection when switching to table or losing data. No automatic re-entry. |
| External catalog change | Resolve IDs against the new snapshot synchronously before display or export. Reconcile removals as above, announce changed or removed checked targets and invalidate stale feedback. A changed record in an open dialog requires reopening it before overwrite. |

Validate all user input and persisted values. Normalize names with NFKC, trim and collapse whitespace. Reject empty, over 48 Unicode code points, control/bidi formatting characters and duplicates after locale-independent lowercasing. Width and height must be finite integers in [320, 2400], rejecting null, strings and unknown types in storage. Validate on dialog commit, read and command entry. Validate ID format and uniqueness. Keep the first valid record per name and ID. Missing key means no custom sizes. Invalid JSON or shape gives built-ins and a warning. Preserve valid siblings, disclose skipped entries. Never overwrite an unknown newer version. On denied reads/writes or failed quota, retain a page-local snapshot with a persistent warning. Re-read latest before merging a mutation by ID, notify subscribers only after applying it. Same-instant multi-tab writes are last-writer-wins, as for other browser preferences.

### Layout and raster experiment

The [phone comparison](../../design/mocks/SocialSizes.dc.html#compare) uses actual OpenChart 9.18.1 exports. I bundled the worktree’s `packages/core/samples/patterns.ts:25,71` revenue and map examples with `mountVisualization` in Chromium and WebKit, loaded the built editor CSS and Inter, applied `imageSpec` and supplied explicit width, height and subtract layout. I inspected the SVG text and decoded the PNGs. Both browsers produced the exact six starter dimensions, and both dropped credits in the short LinkedIn trials. This was a browser experiment with no edit to the application or the mount package.

| Example | Layout in CSS px | Raster density | Decoded PNG | Finding |
| --- | --- | --- | --- | --- |
| [Original](../../design/renders/SocialSizes/os-full.png) | 1080 × 1350 | 1 | 1080 × 1350 | 12 px ticks shrink to 4.3 px at 390 px wide. |
| [Portrait](../../design/renders/SocialSizes/os-portrait.png) and [map](../../design/renders/SocialSizes/os-map.png) | 432 × 540 | 2.5 | 1080 × 1350 | Same chart ticks read at 10.8 px. Map title and legend render. |
| [Square](../../design/renders/SocialSizes/os-square.png) | 432 × 432 | 2.5 | 1080 × 1080 | Full subtitle, source and footer on the sample. |
| LinkedIn trial | 480 × 251.2 | 2.5 | 1200 × 628 | Failed content check. Only the title survived. A 600 × 314 layout also lost the source. |
| [LinkedIn](../../design/renders/SocialSizes/os-linkedin.png) | 800 × 418⅔ | 1.5 | 1200 × 628 | Measured height 418.65625. Full credits and 21 px ticks, 10.2 px at 390. |
| [Reddit](../../design/renders/SocialSizes/os-reddit.png) | 480 × 360 | 3 | 1440 × 1080 | Full credits and 13 px ticks. |
| [Story](../../design/renders/SocialSizes/os-story.png) | 432 × 540 | 2.5 | 1080 × 1920 | Place 1080 × 1350 at (0, 285). |
| [TikTok](../../design/renders/SocialSizes/os-tiktok.png) | 432 × 534 | 1.5 | 720 × 1280 | Place 648 × 801 at (0, 192), leaving space on the right and below. |
| [Weekend newsletter](../../design/renders/SocialSizes/os-newsletter.png) | 640 × 360 | 2.5 | 1600 × 900 | Full credits and 17 px ticks. |

Use the above layout recipes for built-ins. For custom W × H, trial density d = min(W / 432, H / 360) and logical size W/d × H/d. Custom sizes have no placement margins. Bound unusual ratios and scales by testing the full 320–2400 range, including odd dimensions, both extremes and small multiples. Compute from original integers, never the rounded ratio. Use the smallest representable safe upward correction for floating-point truncation if needed. Verify both axes after encoding. Refuse any remaining mismatch. Do not round the layout height to an integer.

For the three wide examples the spike used a derived theme with axisTick = ceil(10 × layout width / 390), small = max(12, round(0.8 × axisTick)), endpointLabel = max(13, round(0.84 × axisTick)) and title = max(24, round(0.042 × layout width)). These are candidate lower bounds for the cloned export theme. Preserve larger authored sizes, fonts, colors and explicit element styles. Check dense labels and maps before adopting the bounds across custom shapes. A 720 px LinkedIn trial with enlarged labels triggered lost credits. Treat 10 px tick size at 390 px as a starter-chart design target, not a legibility guarantee for every label. Add a small-type notice when rendered key text falls below that target.

OpenChart’s `ThemeLogo` documentation (9.18.1 core declarations, lines 4631–4638) describes compact chrome through **350 px of height** and possible further reduction for space. A 360 × 640 chart retained the subtitle here. Use logical size for breakpoints. Check the actual layout too. Compare requested nonempty chrome fields against `ChartLayout.chrome` and `ResolvedChrome` (core declarations, lines 669–690), including the fallback title and credits. For map exports where the shared mount has no chart layout, verify the exported SVG text or require an engine-provided report before shipping that path. Refuse omissions with the target and missing field. No guessing from dimensions alone.

The JS spike passed fractional dpi at runtime. The installed vanilla export options allow a number but `packages/mount/src/index.ts:64–69` currently types scale as 1, 2 or 3. Widen the PNG request for this use only and validate the actual target dimensions and area. Keep `ImageOptions.scale` unchanged. Guard final and inner sizes independently. Do not compare fractional density to the integer `largestScale` result, which would reject feasible images above 3×. Preserve its existing callers. For vertical presets copy the engine PNG once at native pixels onto the resolved theme background with the margins above, with no stretching or additional chart marks. Verify theme color in forced dark mode. Use the same finished blob for the proof path. These provisional margins require device checks and make no promise about platform overlays.

### Engine work and proof

Use `mountVisualization`, `MountedVisualization.whenDrawn/size/export` (`packages/mount/src/index.ts:63–110`) and the existing 9.18.1 chart/map instance `export('png', {dpi: density, fonts})` path in `packages/mount/src/export.ts:7–33`. No upstream change required for the examples. Verify exact dimensions early with growing notes, small multiples, map legends, text wrapping and a non-default height. If the engine cannot fit a requested frame, refuse it by name. Escalate a repeatable engine gap under plan 21. Never crop, stretch, hide content or silently rename an oversized raster.

1. Extract the body of the existing image reader into a blob-returning function. Keep `downloadImageFile` as the single-image wrapper. Preserve table verification, SVG, JPG and WebP behavior, theme assets, canvas area checks, the unattached-map refusal, timeout and cleanup. Use `selectImageSource(state)` once per snapshot, including preview-year subtitle and the full sequence base. Supply `exportDarkMode` and the same resolved fonts to proof and output. Compare measured layout to logical dimensions within 0.05 CSS px to allow subpixel quantization. Validate decoded inner and final PNG sizes exactly against the layout recipe above. Close any ImageBitmap in finally. Do not trust CSS dimensions or a filename.
2. In `Canvas`, keep the ordinary desk in place with the same measured device width, hidden, inert, without duplicate landmarks or keyboard/zoom listeners while Social is active. Keep the interactive mount current for the existing device diagnostics. Social has its own sibling scroll area, zoom and image with meaningful alt text. Its width never reaches the device observer. Retain Data’s lazy/hidden behavior. Disable resize, replay, playback, reader interactions and on-canvas placement for the still. Release any armed placement tool in state and on the mount, clear pins, cancel draft drag and suppress canvas focus transfers. Guard `PlacementTools.tsx:52`, `AnnotationList.tsx:22`, `RefineSections.tsx:83` and related hints. Restore normal interaction on exit. Ordinary inspector edits and undo remain available.
3. Render the active image only, once fonts and current rows are ready. Reuse the memoized preview from `EditorProvider.tsx:165–189` and the font snapshot from `editor/useThemeFonts.ts:11–56` in both places. Pass that preview to `selectImageSource` so a filtered year does not produce a fresh object every render. Use an effect keyed by source, active dimensions, resolved theme assets and export dark mode, independent of checklist and zoom. Cancel superseded work with AbortController, ignore late results and revoke object URLs on replacement, hide, unmount and error. On edits to the same target, retain the prior still marked “Updating preview…” and coalesce changes for 350 ms. Disable download until current. Clear immediately for a target, chart, size or data-access change, never showing an older chart’s pixels. Render the first frame and explicit switches immediately. Mirror the stale-result guard of `steps/publish/useImageMeasurement.ts:20–90`. Skip work while on Data. Show a working state and then the full PNG. Local proof errors never set the document's render error. Keep actual recipe, missing-font and geography notices reachable.
4. For Fit use min(1, available width / W, available height / H) with room for zoom controls. Recompute on panel or window resize. Allow Fit below 25% for tall frames. Keep manual zoom and pan, including 100%, independent of image pixels. A fresh target starts in Fit.

### Interface

Follow the local [SocialSizes board](../../design/mocks/SocialSizes.dc.html). The spike opens in Social for review. The real editor opens in Devices. The compact stacked review view, fitted samples for arbitrary custom frames and simulated file list are board-only. Use existing React Aria controls, tokens, 28/44 px targets, ink checks, one primary action and visible focus per [DESIGN.md](../../../DESIGN.md).

| Board state | Implementation |
| --- | --- |
| [Devices](../../design/mocks/SocialSizes.dc.html#devices) and [Social picker](../../design/mocks/SocialSizes.dc.html#picker) | `CanvasToolbar` uses Segmented “Preview mode”. Keep all existing device fields. In Social use Select “Preview size” with name and pixel metadata, an adjacent ratio readout and, only for custom rows, Edit size. Put New size beside the picker on Visualize and above the checklist in Publish. Wrap control groups at narrow desk widths. Retain year where it affects the output and history buttons. |
| [New size](../../design/mocks/SocialSizes.dc.html#new) | Shared Dialog with TextField for the name and two mono TextFields seeded from the active frame, computed ratio, inline errors and Save size. Keep raw strings and validate decimal digits on change and submit. The current NumberField clamps or reverts on blur (`ui/NumberField.tsx:1–26`). TextField reports each keystroke (`ui/TextField.tsx:16–27`). Focus first invalid field. Escape cancels. Restore focus to the trigger or surviving picker. Confirm delete by name. |
| [Publish](../../design/mocks/SocialSizes.dc.html#publish) | Add a segmented choice inside Image. Use the existing destination/focus mechanism to reveal Image on social entry. Defer the reveal if the assistant has displaced the panel, then consume it on the first visible render. Preserve the viewer’s inert canvas and inspector (`editor/Shell.tsx:96–124,313–316`). Keep real section order, navigation, Checks, FontNotice, Embed and footer. The board condenses neighboring sections. Scroll rows independently if needed. Keep the summary below a height-limited scrolling row list inside the Image section, above StepFooter. Use available aside height after the toolbar, summary and footer, falling back to normal aside scrolling if two rows cannot fit. Give Social download a distinct primary action in `selectPrimaryAction` under the existing recovery and setup guards. `EmbedSection.tsx:143` becomes secondary while Social is active. Keep ordinary Publish precedence otherwise. Label Checks with “Devices · 768 px” using the current device width. Label any issues found in a still separately inside Image. |
| [Selection or failure](../../design/mocks/SocialSizes.dc.html#failure) | Checkbox accessible name includes platform and pixels. Preview buttons include target name. Show In view in text. Keep focus at the selected row. Announce count and work progress politely. Show refusal and retry beside the list. Disable Social with a described reason for tables or no rows. |

### Download contract

- Extend `reportExport` (`editor/commands/downloads.ts:90–133`) with a social failure path, preserving warning precedence and the shared busy gate. Use the existing busy guard. `EditorProvider.tsx:220–230` updates latestState synchronously during dispatch, so a second start sees exportStarted even before React paints. Keep the cancel handle on the provider-owned chart export session while a social job runs. Use a local AbortController combined with `chartExports.signal`. Cancel stops just this job and yields `exportStopped`. Release the handle and progress in finally. Ignore stale completions.
- Capture the immutable project, source, year, export mode, current catalog entries in display order and resolved fonts once. Run `requireCurrentRows`, validate eligibility, ID membership, uniqueness, 1–8 files, dimensions, area per file and safe names before rendering. Do not silently drop unknown targets. Guard the command even on retry. Freeze size controls during work. Cancel on chart close, import, project/source replacement, selected preset or font change, and leaving Publish. Tie cancellation to provider state, independent of collapsing Image. Check the signal and snapshot again before download.
- Extract the slugging portion of core `fileName` (`packages/core/src/export-options.ts:117`) so the two empty-stem fallbacks can be chart for the title and size for the preset. Preserve all existing filename behavior. Limit each normalized stem to 80 UTF-8 bytes without splitting code points. Compose `<chart>--<preset>--<width>x<height>.png` and `<chart>--social.zip`. Reject path components. Reserve unique names after sanitization, truncation and case folding with `-2`, `-3` before extension. No directories, chart data, metadata file or duplicate archive keys. Equal dimensions still yield one entry per ID.
- Render sequentially through the proof renderer. Announce target and ordinal. Release each mount before starting the next. Retain only encoded results. Enforce a proposed 64 MiB total encoded budget before appending the next entry. For multiple images use the existing abortable fflate `zip` pattern with level 0 for PNGs. Check cancellation after reads and compression. Call `downloadBlob` exactly once when all succeed. Drop partial buffers on failure. Retry restarts from the current selection. One image skips compression.
- Measure peak memory and elapsed time with all six starters, eight maximum-size frames, dense maps and repeated cancellations on Chromium and WebKit. Eight files and 64 MiB are trial limits. ZIP assembly can temporarily duplicate retained bytes. Reduce limits before release if these runs exhaust memory.

### Errors

| Condition | Handling |
| --- | --- |
| Bad draft or catalog | Field message or persistent storage warning in both surfaces. Preserve the draft on validation failure. Log unexpected storage errors with context. |
| Missing data, stale recipe, unattached geography, render failure | Use existing recovery UI and command guards. Preserve typed refusal text. Keep any target name separate from the refusal. Device checks are never a claim that each social size is legible. |
| Image too large, wrong pixels, exhausted budget | Typed refusal naming the target, with actual and requested size for mismatch. Show a smaller-size or fewer-files remedy. No ZIP. |
| Timeout or unexpected draw/ZIP failure | Stop the batch. Show a fixed sentence with target or stage and Try again. Log unexpected failures once. Cancelled jobs produce no failure notice. Save conflicts retain priority. |

## Testing

Start at [test map](../../../docs/test-map.md) and [testing rules](../../../.claude/rules/testing.md). Use real renderers, storage and downloads. Run each new case alone, deliberately break the behavior, see that case fail and restore it.

- **Core and web-node** · Full catalog and options, malformed input, collisions and hostile paths, old preset parity, no mutation, table refusal, storage versioning and selection reconciliation. Extend `per-chart.test.ts` for open/import and cover outside change, ownership, undo and redo.
- **Web-browser** · Drive the real toolbar, named dialog, keyboard and Publish section. Verify the complete checklist after preview switches, unchecked previews, CRUD and empty selection. Check device geometry, handles, year, sequence, inspector edits, authored height, history, embed width, table fallback, map attachment, font fallback, long labels and stale proof suppression. Verify cancellation, retry, progress, wrong dimensions, quota and no partial downloads. Include legacy single formats, export error paths and primary action precedence.
- **Built boundary** · Playwright reload, tab changes, actual single PNG and ZIP. Unzip and assert all paths, decode each PNG and compare pixels with its proof for a deterministic fixture. Verify differing aspect ratios, two equal dimensions with different names, same-slug names and a map. At 1440 × 900 and 1024 × 768, then 560 px of desk with 280 px inspector, inspect the wrapped toolbar, open picker, long names, focus, footer, 100% scroll and full tall frame. Check 44 px coarse-pointer controls and no double zoom.
- **Before landing** · Update image docs, walkthrough and editor lookalike with the toolbar. Run impacted core, web, mount, embed, MCP and docs cases including `e2e/docs-demo-labels.spec.ts`, then `bun run gate`. Record actual resource measurements and visual checks.

## Phases

1. Before UI implementation, repeat the layout spike in Chromium and WebKit with decoded dimensions, complete credits, 10 px apparent portrait ticks at 390 px and both tall placements checked on devices. Prove exact render and single PNG on a chart and map. Land the core resolver, blob reader and built-in Social preview with single-target download.
2. Save, rename, resize, delete and reopen personal presets across both steps. Verify storage failure and tab reconciliation.
3. Add checklist, progress, cancellation, collision-safe ZIP and full acceptance coverage. Ship the complete flow after the resource and usability checks.

## Review record

The ce:devils-advocate review on 2026-12-17 identified two blockers in the draft. The first was unreadably small type at 1×. The second was the mock’s hand-drawn chart masking that risk. The [experiment](#layout-and-raster-experiment) replaces that drawing and the proposed 1× rule. Browser coverage, optical checks on real feeds and failure handling still gate implementation.

- **Placement and responsiveness** · Added vertical margins, retained the last good still during same-target edits, and named the device width beside Checks.
- **Workflow** · Kept personal sizes local and batch choices per chart for the reasons in the product plan. Kept Social card in Single image for existing users. It has different pixels from LinkedIn.
- **Board** · Restored real section order, made social download primary, aligned the listbox and deletion order and specified where to edit a custom row. The mock previews the three-file result and a retry. These revisions have not had a second independent review.

## Alternatives, risks and open decisions

A dropdown mixing Phone and TikTok would conceal the difference between a responsive width and an exact frame. Editing saved height to switch shapes would produce unwanted undo entries. A live editable social mount would need separate handling for placement, diagnostics, reader state and export-only styling. The still costs an extra draw but lets an author inspect the actual PNG. Check latency on complex maps and guard against stale proofs.

Recommended defaults pending validation are browser-local names, an exact pixel pair with derived ratio, exact PNG with automatic render density, no fixed-height tables, and eight targets per job. Product review should revisit these only if the walkthrough or resource checks show a gap.
