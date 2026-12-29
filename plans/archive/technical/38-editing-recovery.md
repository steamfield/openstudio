# RFC 38 · Editing recovery and large charts

> **Status** Reviewed by Claude Opus 5.6 with independent reproduction, 29 December 2026. See the [delivery record](../safer-reloads.md) for the approved changes and keyboard investigation.
> **Product plan** [38 · Editing recovery and large charts](../38-editing-recovery.md)
> **Baseline** OpenStudio `3415ccdc`, OpenChart vanilla 10.0.0 (`118a599e` in OpenChart). [Prior measurements and tests](../qa-repairs.md)
> **Dependencies** OpenChart release for the renderer change. No new interface has design approval. Use existing notices for the first experiment.

## Decision after independent review

Split this into two independent fixes. The biggest delay occurs when reopening a saved Bar chart with a full page reload. The remaining unwarned losses occur when a user leaves a cell editor or a chart and then reloads. Address those paths without introducing draft storage or increasing write frequency.

| Case | Evidence | Severity | Decision |
| --- | --- | --- | --- |
| A. Kept cell text | A normal reload erased the recovery notice and its contents without warning | Moderate | Keep the existing warning active while the text is at risk |
| B. Chart edits | No acknowledged loss observed. Library reload interrupted a final save or removed the only download without warning | Moderate for library exit, lower for an explicitly accepted reload | Protect the handoff to the library. Keep current save timing |
| C. Numeric Bar | Reloading the original 1,200-row chart took about 86 seconds before Refine responded on Linux | High for a narrow workload | Fix SVG measurement in OpenChart first |
| D. Grid timing | Only synthetic input with a guard removed changed the wrong row | No shipped defect demonstrated | Keep both checks |
| E. MCP | All 96 baseline failures classified. No failure exercised an OpenStudio tool | No client defect demonstrated | Document what the suite covers |

The independent reviewer ran built Chromium 159.0.8154.6 on disposable libraries through rr. The review covered the unchanged product code while this document evolved from `293ae685` to `f443301c`. The author ran the accounts and save-timing experiments separately. The reviewer did not repeat those experiments. No reviewer runs used a deployed service, a real browser crash, Firefox or WebKit. Reproduction counts describe these exercises only. Production incidence and time lost per author remain unknown.

## Reproduction setup

Use a disposable checkout at the baseline or this docs-only branch, a temporary browser profile and a new empty library. Run `bun install --frozen-lockfile`. For manual testing run `bun run dev` and open the printed editor URL. For a folder, also run `bun run dev:local "$folder"` with `folder=$(mktemp -d)` and use the local server URL. Stop both processes after testing. Never point fault injection at a real library. Automated runs use rr with timeouts. The rr host named prod is the Linux test runner. Do not use the deployed Docker service.

Create a chart by pasting this table, name it **City trips**, wait for **Saved**, then reopen it and verify the two values. Start each destructive experiment from a fresh copy. Record the SHA, OS, browser build, store, steps, prompt, last observed save status, actual stored data after reopen, and attempts versus reproductions. For a failed reproduction say which condition was missing. A source inspection or simulated beforeunload event alone cannot prove reload behavior.

```csv
Month,Bus
Jan,1200
May,1590
```

## A. Does the only copy of a cell edit survive reload?

1. On Data, double-click January's Bus value, replace it with `17x` and press Enter. Confirm validation rejects it. Leave via the OpenStudio logo. Confirm **All charts** shows the unsaved cell notice naming City trips and `17x`. If blur blocks the link, record that and try the library hash route.
2. Reload the library without dismissing the notice. Record whether the browser warns, whether the recovery text remains and whether January is still 1200. The concern is losing the text. Saving an invalid number would be a different defect.
3. Control for navigation by opening another chart and returning without a reload. The notice should survive. Dismiss it, leave and return. It should stay dismissed.
4. Separately type `1799` without committing it and request reload while the cell still has focus. Cancel the dialog first and verify the edit remains. Repeat, accepting the reload. Distinguish deliberate discard from loss without a prompt.

[Grid handling](../../../apps/web/src/steps/data/grid/useCellEditing.ts#L81) guards an active editor. [Chart exit](../../../apps/web/src/editor/autosave.ts#L376) hands a message to [library state](../../../apps/web/src/app/CellDrafts.tsx#L23). [Existing coverage](../../../apps/web/src/editor/live-grid.browser.test.tsx#L291) exercises navigation. Refresh recreates that state.

**Review result.** The library lost the notice without a prompt once in each store (browser and folder). January remained 1200. Repeat after rejecting 17x and switching to Visualize instead of leaving the chart. Both stores lost the notice on reload there too. In a folder, type 1799 and have another writer reverse the rows while the cell is active. Wait for the warning, then reload. The text disappeared without a prompt. Ordinary navigation retained it, dismissal stayed effective, and an active cell still prompted for both 17x and 1799.

**Narrow fix.** Extend warning coverage to the editor's kept text and to [drafts held across chart switches](../../../apps/web/src/app/CellDrafts.tsx#L24). An active draft may become an editor notice and then a library notice. Canceling reload must retain the exact text and the last saved values. Dismissing one of two drafts must protect the other. Stop warning after the last dismissal if nothing else is at risk. Avoid writing a rejected value or duplicating the text on disk. A warning cannot guarantee survival after a forced close.

**Lock takeover is a deliberate behavior change.** [The existing test](../../../apps/web/src/editor/live-grid.browser.test.tsx#L253) expects no warning for a tab that lost the lock even though it still holds 1799. Recommend warning only for that retained text, with no write or takeover. A viewer without unsaved text stays exempt. Pin both cases and dismissal. Keep the chart save guard owner-only.

## B. Can an author lose a committed change?

### Exact replay of the December 28 report

The original five examples all reloaded **during Saving**, 140–200 ms after Enter on the previous builds. The original controls that waited for **Saved** succeeded. The following replay uses the shipped guard.

1. Use the [built editor](../../../e2e/studio.spec.ts#L15) with a fresh browser library, then repeat with a [temporary signed-in server](../../../e2e/support/accounts.ts#L41). Use the default chart type in both. Paste this original dataset and wait for Saved.

```csv
Month,Bus,Rail
Jan,1200,800
Feb,1300,900
Mar,1470,1100
Apr,1380,980
May,1590,1220
```

2. On Data, double-click January's Bus cell, enter a new four-digit value each time and press Enter. For each trial record the previous value and check it against the value after the page has fully reopened. Schedule a real reload from the Enter keydown at 140, 175 and 200 ms, once at each offset per store and choice. Record the actual offset and save badge immediately before calling `location.reload()`. A timed reload is the stimulus. Wait for actual UI states to check results.
3. First cancel each native prompt, confirm the edit remains visible, wait for Saved, then reload. In the second series accept each early reload. Finally perform three fresh edits per store and reload only after Saved, with no timed trigger.

**Replay on 29 December.** OpenStudio `3415ccdc`, Playwright Chromium 159.0.8154.6, rr m4-mini, disposable stores, no network faults. Values 1877–1885 were entered in sequence in each store. Actual early reloads started 141–211 ms after Enter. In each group the browser and accounts results were identical.

| Action | Browser library | Accounts server | Before reload |
| --- | --- | --- | --- |
| Cancel, wait for Saved, reload | 3/3 retained | 3/3 retained | All six early attempts prompted during Saving |
| Accept the early reload | 3/3 reverted to the previous value | 3/3 reverted to the previous value | All six prompted during Saving |
| Wait for Saved first | 3/3 retained | 3/3 retained | No prompt |

This demonstrates the consequence of accepting a warning while an edit is pending. It gives no estimate of how often people do so. The server was local to the test host. This run did not cover a deployed network, other browser engines, long outages or process crashes. Each lost change was one number. We have no measurements of time lost by actual authors.

### Earlier-save experiment

In a throwaway build, change only `AUTOSAVE_DELAY_MS` in [autosave.ts](../../../apps/web/src/editor/autosave.ts#L42) from 350 to 0. Repeat the early reload sequence in fresh stores with the same data, timing, host and browser, accepting any prompt. All six reloads (three per store, 142–211 ms after Enter) saw **Saved** before reload and retained the edit. None prompted. The experimental build was discarded.

This is evidence that the delay matters for this small chart on a fast connection. It does not establish the safety or cost of a global change. Keep the existing delay for continuous input. The next experiment measures the cost of saving explicit commits sooner. Keep the warning for outstanding writes. A change that increases churn without materially reducing the real exposure should be dropped.

### What does changing save timing cost?

Compare four builds on the same Chromium runner and five-row dataset. Retain the normal 350 ms delay in each. Use a clean disposable store for each build and storage mode. These are temporary diagnostics. No product change has landed.

1. Run the shipped code unchanged.
2. In [the unload guard](../../../apps/web/src/editor/autosave.ts#L354), also start the existing write when showing the prompt.
3. Instead add `if (result.ok) void commandDeps.chart?.flush();` immediately after [the grid applies an edit](../../../apps/web/src/steps/data/grid/useCellEditing.ts#L139). Both Enter and blur reach this path.
4. Limit that flush to the first successful cell commit after at least 350 ms without a successful commit. In the experiment a grid-local ref starts at negative infinity. Compare with `performance.now()` and advance the timestamp on each success. Subsequent edits still get ordinary autosave. No database schema change is needed.

Double-click and commit the five Bus cells followed by the five Rail cells with Enter, using 3101 through 3110. Wait for Saved, compare [stored revisions](../../../e2e/support/tabs.ts#L79) before and after, sum chart PUT body sizes, reload and verify all ten values. Then repeat the three single-edit early reloads, accepting any prompt. The rapid sequence is a stress case. It took 595–746 ms between first and last commits.

| Build | Single edits retained after early reload | Browser revisions for ten quick edits | Server PUTs and total body bytes for ten quick edits |
| --- | --- | --- | --- |
| Shipped | 0/6, all prompted | 1 | 1, 2,725 bytes |
| Start a write on the unload warning | 0/6, all prompted | 1 | 1, 2,725 bytes |
| Flush each successful commit | 6/6, all saved before reload | 10 | 10, 27,212 bytes |
| Flush the first commit, batch the rest | 6/6, all saved before reload | 2 | 2, 5,444 bytes |

All ten rapid edits survived in every build when the author waited for Saved. One run per build and store. The early reloads followed isolated edits. The test did not reload midway through a burst. Revisions and bytes are measured write costs, not estimates of ordinary use. Large charts, slower connections and competing writes could change the result.

**Optional optimization, deferred.** Save the first explicit edit promptly through the existing writer and leave continuous input batched. A single change can benefit without adding a second copy. The tradeoff is an extra full-chart write per rapid burst while later edits still depend on the warning. Do not apply it to every keystroke. Before landing, check cost on a large chart, repeat on a delayed connection, reload after the second edit, and verify rejection, lock loss and a newer agent revision. Keep timing policy with autosave rather than duplicating the interval in the grid. Retain the shipped behavior if the common path becomes slower or conflicts become more frequent.

### Separate tests for failures and forced termination

1. In a disposable folder, rename City trips to **Control**, press Enter, wait for Saved and reload. Confirm the name in the editor and the file. A mismatch here is a release blocker.
2. In a fresh run, after initial load, intercept only the chart's `PUT /_studio/v1/charts/<id>` before it reaches the server. Use Playwright routing and the real folder fixture in [local-mode.spec.ts](../../../e2e/local-mode.spec.ts#L19). Keep reads available. Rename to **Pending 947**, press Enter, wait for the intercepted PUT, and check that the file still says City trips.
3. Attempt reload. First cancel, release the request, wait for Saved and verify Pending 947 survives reload. In a new run, keep every matching PUT held, accept reload, verify the file while held, then explicitly abort the intercepted requests **before** removing the routes. Removing interception or closing the page can let the PUT through and produce a false pass. Check the file again after a second reload. Separately abort PUTs immediately, wait for Not saved and compare accepted reload with closing the test page without unload handlers.
4. **Library handoff.** Repeat with a pending rename. Click the OpenStudio logo, wait for All charts and the held PUT, and reload the library. Record whether a prompt appears. Abort as in step 3 before removing routes. Reopen the chart and check both the displayed title and the file. Run a success control by releasing the request and waiting for the new title on disk before reload.
5. **Failed download handoff.** Abort every chart PUT including the final retry. After Not saved, click the logo. Confirm that the library offers Download project. Reload without dismissing, then check the message and button independently. In a control, download before reloading and verify the title in the file.
6. Separate delay from failure. On a healthy connection, repeat immediately after renaming and at 200, 400 and 800 ms. Repeat with 1.5 s simulated latency, allowing requests to complete. Record whether the write reached the server. A slow connection does not necessarily lose a write.

**Review result.** A saved rename survived reload. Canceling five early reloads preserved all five. In browser and folder tests, each group of five accepted reloads or forced closes at 0 or 200 ms lost the rename. At 400 or 800 ms each group kept it. Early reloads in the editor prompted. With delayed but working requests, all 12 attempts on roughly 2 KB and 459 KB charts retained the rename. With a held PUT subsequently aborted, the editor warned in three of three runs. The library lost the rename without a prompt in three of three folder runs and one held browser-store run. In one failed folder save the library message survived reload but its download vanished.

**Narrow fix.** [The editor's guard](../../../apps/web/src/editor/autosave.ts#L351) unmounts before [the final write](../../../apps/web/src/editor/autosave.ts#L385) settles. Protect that write until it succeeds or hands off to an available recovery download. The [notice channel](../../../apps/web/src/app/notices.ts#L29) stores the message in history and the file only in memory. A message alone must not trigger the guard. Release protection on success or explicit dismissal and handle overlapping exits independently. Canceling a reload must keep a usable download. Test navigation to a second chart, dismissal, successful completion and a failed write during navigation. Do not block ordinary hash changes or prompt a clean viewer. Avoid using the mere presence of the module-level held object as the criterion. [Clearing a history notice](../../../apps/web/src/app/notices.ts#L61) does not by itself clear that object. Cover Back and opening another chart before the final write settles. The existing one-file channel is not a recovery queue. If protecting overlapping failures requires retaining additional files, scope that separately.

[Autosave](../../../apps/web/src/editor/autosave.ts#L42) waits 350 ms for ordinary edits. The [owner guard](../../../apps/web/src/editor/autosave.ts#L351) warns on unsaved changes, and [pagehide and hidden tabs](../../../apps/web/src/editor/autosave.ts#L450) attempt an asynchronous save. Only an acknowledged write to the chart store should confer **Saved** status.

### What can we reuse?

Apply a proportional test. For a small change with no new state, reproduce the failure, demonstrate the improvement, and check the cost on common paths. The annual cost calculation below applies to a new recovery feature. It is unnecessary for a wording fix or a small correction to existing logic.

- **Commit an accepted edit sooner.** [The grid](../../../apps/web/src/steps/data/grid/useCellEditing.ts#L139) already gets the operation result, and [the editor supplies a flush command](../../../apps/web/src/editor/EditorProvider.tsx#L354). It can reuse the same [owner check](../../../apps/web/src/editor/autosave.ts#L242), [revision-aware writer and pending queue](../../../apps/web/src/charts/chart-session.ts#L312). No second store or restore UI is involved. Each completed write still serializes the chart and advances the revision. The queue combines pending work only while an earlier save is in flight.
- **Recover uncommitted text.** The ordinary chart writer cannot save a rejected value. If the issue is losing an existing notice after a reload, start with an explicit lifetime warning or copy action. If a reload must preserve it, compare tab-scoped text recovery with persistent storage, including the cost of retaining sensitive text.
- **Recover an unsaved chart.** [The current IndexedDB write](../../../apps/web/src/store/indexeddb-store.ts#L146) replaces the authoritative chart and updates its revision. A separate draft would need its own identity, lifetime and resolution rules. Reusing the database library saves connection and transaction work. It does not settle which version to restore.

### When would a second copy pay for itself?

**Defer a recovery store.** The [browser library](../../../apps/web/src/store/open-store.ts#L149) already saves to IndexedDB and [waits for its transaction](../../../apps/web/src/store/indexeddb-store.ts#L65). A second copy needs to finish **earlier** or survive a failure of the main store to add any value. Storage exhaustion or a disabled database can defeat both. An on-device copy of folder or team data introduces a different risk, especially on a shared computer. [Server location](../../../packages/library/src/location.ts#L15) alone cannot identify a member.

First establish what current safeguards miss. The [editor offers a project download](../../../apps/web/src/editor/EditorNotice.tsx#L148) for some save failures. A [disconnected folder](../../../apps/web/src/editor/EditorNotice.tsx#L241) instead showed a notice that edits were held in the tab, without a project download in that notice. Separately, [chart exit](../../../apps/web/src/editor/autosave.ts#L63) can offer an unsaved project in the library. These downloads preserve a serializable chart. They cannot recover an uncommitted cell. For an ordinary reload before a write starts, use the earlier-save experiment as the comparison. For failed saves, verify the download can actually be found and reimported. For a lost warning in A, consider a copy action and clearer wording first.

**Evidence required to reopen this decision**

1. Count confirmed incidents by store and cause over a stated period, with the number of editing sessions where known. Use support reports and opt-in observations. Do not collect chart data, titles, cell contents or credentials. A warning shown, a failed request that later succeeded, or a reload is not a confirmed loss. With no denominator, give a lower bound on incident count and leave frequency unknown.
2. Record how much work had to be redone and whether the edit was reconstructible. A unique pasted dataset and a number that takes five seconds to retype carry different costs. Treat a single reproducible loss after **Saved** as an immediate investigation of the write path. A second copy is not the default fix for a broken acknowledgement.
3. Reproduce the most expensive failures and compare the cheapest viable mitigation against a prototype. Only count an extra recovery when the checkpoint finished in time, belonged to the right author and chart, and restored work the cheaper option lost. Include the time spent recovering and handling false or stale prompts.
4. Estimate annual hours saved as affected incidents per year × fraction additionally recoverable × net minutes saved per incident ÷ 60. Compare with implementation, review, tests, maintenance and support over the same horizon, using agreed costs for author and engineering time. Report uncertainty. Proceed only if a conservative estimate clears the cost and the design passes the privacy and performance checks. No incidence or payback estimate exists today.

If that case is made, require isolation by owner, library, writer and revision, explicit recovery without overwriting newer data, cleanup on dismissal and sign-out, bounded retention, and tests for late acknowledgements, two tabs, quota errors and large projects. A chart checkpoint must never make the editor claim **Saved**. Keep these as evaluation criteria until the need is established.

## C. Does measuring numbers stall a real chart?

### Reproduce the full reload

1. Run the command below from the installed baseline checkout. Use the generated project for the original ranking fixture. Its district labels and income values are both significant. The simpler Trips CSV is a separate control.
2. In a new chart, paste the **contents** of the JSON into Your data and create the chart. Open Visualize → Chart type and wait for Saved and the preview. Leave entrance animation enabled.
3. **Reload the entire page on Chart type.** Record Chrome Performance from reload until clicking Refine succeeds. Time from navigation start to the first visible chart separately from time to the completed Refine click. Include the deferred resize after the entrance animation. Capture the longest main-thread task. Allow at least 90 seconds for the slow case. Reopening from the library is a separate control.
4. Repeat three times per variant with the same browser, host and viewport. Measure timings without CPU sampling. Profile a separate run. Repeat at 100, 250 and 500 rows by changing the generator length. For a second workload import the CSV, explicitly choose Bar with Trips by District and repeat the reload. Compare letter-only names and repeated values independently.
5. Separately measure first selection of Bar, moving the second district before the first with the keyboard and Undo. Compare the complete order, focus and undo label. Attempt the same drag after a reload. Record where the interaction stops.

```sh
bun -e '
import { serializeProject } from "@openstudio/core/project";
import { chartProject } from "@openstudio/core/test/generate/charts";
import { rankingTable } from "@openstudio/core/test/generate/tables-series";
const entityNames = Array.from({length:1200}, (_, i) => "District " + (i + 1));
const table = rankingTable({entityNames, order:"unsorted"});
process.stdout.write(serializeProject(chartProject("bar", {table, refine:0})));
' > /tmp/districts-1200.studio.json

python3 - <<'PY' > /tmp/studio-districts.csv
print("District,Trips")
for i in range(1, 1201):
    print(f"District {i},{10000 + i}")
PY
```

### Reproduce the test timeout separately

Use a clean disposable checkout. The [hidden Refine case](../../../apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx#L310) timed out on initial mount in three of three original-fixture runs and passed three of three with today's letter codes and bounded rates. The keyboard-order filter alone passed four of four with the original data. It cannot establish that reload is responsive.

```sh
(
  f=apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx
  git diff --quiet HEAD -- "$f" || exit 1
  timeout 300 rr run --host prod "bun run test -- $f -t 'a hidden Refine tab'"
  trap 'git restore --source=HEAD -- "$f"' EXIT
  git show "4cf75659^:$f" > "$f" || exit 1
  timeout 300 rr run --host prod "bun run test -- $f -t 'a hidden Refine tab'"
)
```

### Independent measurements

Three reloads per variant in Playwright Chromium on the **income** fixture. Times are seconds. The diagnostic changed the served JavaScript in a disposable browser. Each run recorded long tasks and a rounded sum over distinct measured widths.

| Variant | Linux longest task | Linux time to Refine click | Mac longest task |
| --- | --- | --- | --- |
| Shipped | 34.12–34.30 | 86.19–86.38 | 18.90–18.98 |
| Raise cache cap to 65,536 | 5.77–5.95 | 14.76–14.95 | About 3.1 |
| Skip the fonts.ready check | 18.59–18.99 | 40.15–47.09 | About 9.6–9.8 |
| Reuse one attached measuring SVG | 0.70–0.79 | 4.92–5.11 | 0.31 |
| All three | About 0.6–0.7 | About 4.5 | About 0.3 |

The **Trips** CSV took about 30 seconds to show the preview on Linux after reload in one instrumented run. On first choosing Bar the longest task was 0.49 seconds, on reorder 1.60 seconds and on Undo 2.06 seconds. Letter-only names gave similar reorder and Undo results. On the Mac the income fixture's longest reload task was under 0.2 seconds at 100 rows, 0.69 at 250 and 7.15 at 500. Returning from the library with 1,200 rows took 1.28 seconds to reach Refine. These single-run comparisons establish where to look. They do not establish a universal row threshold.

**Separate unresolved observation.** After a reload on Linux, keyboard drag failed to start six times in six scripted attempts, including with cached measurements. It worked on the Mac. Check focus, drag activation and manual keyboard input on Linux before diagnosing this as an application defect or claiming the rendering change fixes it.

### OpenChart decision

In vanilla 10.0.0, `packages/vanilla/src/measure-text.ts:23–42`, `shapedWidth` attaches a hidden SVG, measures a text run and removes the SVG. `createMeasureText` at lines 45–82 clears the cache at 1,024 entries and on font changes. The income fixture exercised 2,134 distinct keys and 21,193 measurements. Profiling implicated layout at both the text-length read and the font readiness check during deferred resize. Reusing the SVG retained the same measurement count while sharply reducing the stall. A larger cache alone would pass the original 75% improvement target while still blocking input for almost six seconds.

**Proposal.** Reuse a hidden measuring SVG in the owning document. The experiment attached one SVG per document and replaced its text child. It never removed the SVG. Production needs an explicit lifetime. Prefer a mount-owned node, released on destroy and on replacement of the measurer. Check family, document and loaded-face changes in `packages/vanilla/src/theme/appearance.ts:86–98`. Verify independent mounts, disconnection, repeated updates and any standalone measurement callers. Keep font invalidation, numeric variants, letter spacing and the current cache limit. Avoid saving or exporting the measuring node.

**Acceptance.** Target no single task over one second in three Linux reloads of the original fixture and report time to Refine alongside it. Keep these measurements out of timing-sensitive CI. Require deterministic checks for each width by key, late-loading fonts, cleanup and unchanged chart geometry. The matching rounded sums alone cannot prove equality. Check small charts, editor, image exports and embeds, including tables and maps. Validate in OpenChart before releasing and pinning it in OpenStudio.

## D. Can a commit beat the replacement render?

1. Run `timeout 300 rr test apps/web/src/editor/live-grid.browser.test.tsx`. Follow [the first case](../../../apps/web/src/editor/live-grid.browser.test.tsx#L23) with the example table. Type `1799` over January, reverse the two rows from another writer, then press Enter. Expect May 1590, January 1200 and a copyable 1799. Changing only the title should still allow an edit.
2. That test waits for May to render. To probe the narrower interval, observe the current store, the old cell editor and dispatch order. In a temporary diagnostic, send Enter or blur after the outside replacement reaches [the latest state ref](../../../apps/web/src/editor/EditorProvider.tsx#L246) and before React replaces the field. A synthetic reentrant event demonstrates sensitivity, not necessarily a reachable user path. Record if the sequence cannot occur normally.
3. In a disposable checkout only, repeat with just the [current-state check](../../../apps/web/src/steps/data/grid/useCellEditing.ts#L124) bypassed, retaining the render check at line 99. Revert the mutation. Check whether any test catches a write to May. Test the rejected-value **Read as text** path if available.

**Review result and decision.** All 20 live-grid cases passed with the shipped guards. With React scheduling delayed, Enter, blur and Read as text still preserved May and the draft. Bypassing the current-state check left 305 tests green. Trusted input still did not corrupt May. With that mutation and synthetic reentrant input, the grid briefly showed the typed text on May. The file still contained 1590 after 1.2 seconds. The reason for that discrepancy is unresolved. Removing the render check instead failed 12 tests. Keep both guards. Skip a scheduler-dependent test unless a reachable failure is demonstrated.

## E. Do the MCP failures affect tools an agent can call?

1. Run `timeout 600 rr run 'bun run test:mcp-conformance'`. Record both observed counts, the exit status and any changed scenario IDs. Compare with [the pinned baseline](../../../apps/api/tests/mcp/conformance-baseline.yml). The [runner](../../../apps/api/scripts/mcp-conformance.ts#L76) starts a temporary server and compares exact failure lists. Its success means the list matched.
2. Group failures by scenario and protocol version. Check advertised capabilities and expected fixture names against the actual server. Investigate a representative fixture tool, an optional resource or prompt and a transport/header check. For every unexplained failure on an advertised feature retain a minimal request and response with secrets and chart contents removed. The runner deletes raw output on exit, so inspect the installed suite's scenario definitions or capture output in a disposable diagnostic run.
3. Control with `timeout 300 rr test-server apps/api/tests/mcp/stateless-transport.test.ts` and `timeout 300 rr test-server apps/api/tests/mcp/chart-tools-read.test.ts`. Confirm both protocol versions can list tools and read an actual chart. A missing fixture tool is distinct from a refused OpenStudio call. Earlier live checks covered all 16 tool names and reading a chart over the deployed service.

**Review result and decision.** The runner exited zero. All 70 modern and 26 legacy failures involved test fixtures, optional features or checks that could not run without a fixture. None exercised a real OpenStudio tool. The two control files passed 13/13 and 22/22. Document the distinction in [MCP development](../../../apps/api/docs/mcp.md#L275). Leave the server and baseline unchanged.

## Scope after review

1. **OpenChart first.** Address the measured reload stall upstream. Verify lifecycle and geometry separately from the unresolved Linux keyboard observation. Update OpenStudio only after the upstream release.
2. **Independent OpenStudio fix.** Cover the handoff of unfinished text, pending final writes and recoverable downloads with unload warnings. Validate native dialogs in Chromium and test cancellation, completion and dismissal in the existing feature suites. No second writer, extra persistent copies or new saved format.
3. **Defer** changes to the 350 ms delay and persistent recovery. **Close** the grid timing and MCP investigations absent new evidence.

The reviewer estimated roughly one engineering day for the unload guards with tests and one to two for OpenChart, release and pinning. This is a planning estimate. It excludes a durable recovery system, new protocol features and diagnosing the separate keyboard observation.
