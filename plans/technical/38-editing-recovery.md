# RFC 38 · Editing recovery and large charts

> **Status** Draft for independent reproduction, 29 December 2026
> **Product plan** [38 · Editing recovery and large charts](../38-editing-recovery.md)
> **Baseline** OpenStudio `3415ccdc`, OpenChart vanilla 10.0.0 (`118a599e` in OpenChart). [Prior measurements and tests](../archive/qa-repairs.md)
> **Dependencies** OpenChart release for the renderer change. No new interface has design approval. Use existing notices for the first experiment.

## Decisions this review should enable

Which failures merit product changes? Can we remove a stall in OpenChart without changing text geometry? Is interrupted work common or costly enough to justify storing another copy of chart data on a device? The five observations below have different levels of evidence.

| Case | Current evidence | Provisional impact | Proposed decision |
| --- | --- | --- | --- |
| A. Recovered cell text disappears | In-memory notice, reload unverified | Moderate if a normal reload loses the only copy | Try a warning and recoverable text independently |
| B. Interrupted save | In 12 early reloads on the shipping build, all 12 prompted. All six accepted reloads discarded the pending edit | Moderate for this path. No acknowledged loss observed | Defer a recovery store. Compare earlier saving first |
| C. Numeric Bar stalls | Earlier Linux profile spent 17.9 s in SVG measurement | High for affected charts if it blocks input for seconds. Frequency unknown | Fix upstream if the real editor reproduces |
| D. Commit during outside replacement | Guard exists, one timing window lacks an isolated test | Unknown. Writing to a different observation would be high | Seek a failing control before adding code |
| E. MCP baseline | 70 and 26 failed checks in two protocol runs | Unknown until tied to an advertised operation | Classify before changing protocol support |

High means silent corruption, loss of acknowledged work or an unusable editing path. Moderate means recoverable or warned loss, or a substantial delay with a practical workaround. Record incidence separately. A lab reproduction cannot establish usage frequency.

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

[Grid handling](../../apps/web/src/steps/data/grid/useCellEditing.ts#L81) guards an active editor. [Chart exit](../../apps/web/src/editor/autosave.ts#L376) hands a message to [library state](../../apps/web/src/app/CellDrafts.tsx#L23). [Existing coverage](../../apps/web/src/editor/live-grid.browser.test.tsx#L291) exercises navigation. Refresh recreates that state.

**Smallest intervention.** If step 2 fails, first weigh a specific warning that leaving loses the text plus a copy action. Test a native unload warning while recoverable text exists, including inside the chart, and remove it on dismiss. Repeated prompts for already rejected edits may be worse than the current behavior.

**If recovery is warranted**, keep exact text, chart ID, display title, column label, timestamp and a unique draft ID. Offer copy and dismiss, never a write to a row number. Record active text as it changes if step 4 is in scope. Do not parse a translated warning back into data. Keep two drafts distinct even for identical chart names. Verify cancellation, successful commit, dismissal, library switch and expiry, including a reload after each. Reuse the storage restrictions in B.

## B. Can an author lose a committed change?

### Exact replay of the December 28 report

The original five examples all reloaded **during Saving**, 140–200 ms after Enter on the previous builds. The original controls that waited for **Saved** succeeded. The following replay uses the shipped guard.

1. Use the [built editor](../../e2e/studio.spec.ts#L15) with a fresh browser library, then repeat with a [temporary signed-in server](../../e2e/support/accounts.ts#L41). Use the default chart type in both. Paste this original dataset and wait for Saved.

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

In a throwaway build, change only `AUTOSAVE_DELAY_MS` in [autosave.ts](../../apps/web/src/editor/autosave.ts#L42) from 350 to 0. Repeat the early reload sequence in fresh stores with the same data, timing, host and browser, accepting any prompt. All six reloads (three per store, 142–211 ms after Enter) saw **Saved** before reload and retained the edit. None prompted. The experimental build was discarded.

This is evidence that the delay matters for this small chart on a fast connection. It does not establish the safety or cost of a global change. Keep the existing delay for continuous input. If there is demand, try initiating a save at an explicit cell commit through the existing owner and revision checks. Measure write counts and responsiveness during rapid edits, and repeat with a slow server and a large chart. Keep the warning for outstanding writes. A change that increases churn without materially reducing the real exposure should be dropped.

### What does changing save timing cost?

Compare four builds on the same Chromium runner and five-row dataset. Retain the normal 350 ms delay in each. Use a clean disposable store for each build and storage mode. These are temporary diagnostics. No product change has landed.

1. Run the shipped code unchanged.
2. In [the unload guard](../../apps/web/src/editor/autosave.ts#L354), also start the existing write when showing the prompt.
3. Instead add `if (result.ok) void commandDeps.chart?.flush();` immediately after [the grid applies an edit](../../apps/web/src/steps/data/grid/useCellEditing.ts#L139). Both Enter and blur reach this path.
4. Limit that flush to the first successful cell commit after at least 350 ms without a successful commit. In the experiment a grid-local ref starts at negative infinity. Compare with `performance.now()` and advance the timestamp on each success. Subsequent edits still get ordinary autosave. No database schema change is needed.

Double-click and commit the five Bus cells followed by the five Rail cells with Enter, using 3101 through 3110. Wait for Saved, compare [stored revisions](../../e2e/support/tabs.ts#L79) before and after, sum chart PUT body sizes, reload and verify all ten values. Then repeat the three single-edit early reloads, accepting any prompt. The rapid sequence is a stress case. It took 595–746 ms between first and last commits.

| Build | Single edits retained after early reload | Browser revisions for ten quick edits | Server PUTs and total body bytes for ten quick edits |
| --- | --- | --- | --- |
| Shipped | 0/6, all prompted | 1 | 1, 2,725 bytes |
| Start a write on the unload warning | 0/6, all prompted | 1 | 1, 2,725 bytes |
| Flush each successful commit | 6/6, all saved before reload | 10 | 10, 27,212 bytes |
| Flush the first commit, batch the rest | 6/6, all saved before reload | 2 | 2, 5,444 bytes |

All ten rapid edits survived in every build when the author waited for Saved. One run per build and store. The early reloads followed isolated edits. The test did not reload midway through a burst. Revisions and bytes are measured write costs, not estimates of ordinary use. Large charts, slower connections and competing writes could change the result.

**Preferred experiment if we proceed.** Save the first explicit edit promptly through the existing writer and leave continuous input batched. A single change can benefit without adding a second copy. The tradeoff is an extra full-chart write per rapid burst while later edits still depend on the warning. Do not apply it to every keystroke. Before landing, check cost on a large chart, repeat on a delayed connection, reload after the second edit, and verify rejection, lock loss and a newer agent revision. Keep timing policy with autosave rather than duplicating the interval in the grid. Retain the shipped behavior if the common path becomes slower or conflicts become more frequent.

### Separate tests for failures and forced termination

1. In a disposable folder, rename City trips to **Control**, press Enter, wait for Saved and reload. Confirm the name in the editor and the file. A mismatch here is a release blocker.
2. In a fresh run, after initial load, intercept only the chart's `PUT /_studio/v1/charts/<id>` before it reaches the server. Use Playwright routing and the real folder fixture in [local-mode.spec.ts](../../e2e/local-mode.spec.ts#L19). Keep reads available. Rename to **Pending 947**, press Enter, wait for the intercepted PUT, and check that the file still says City trips.
3. Attempt reload. First cancel, release the request, wait for Saved and verify Pending 947 survives reload. In a new run, hold or abort **every** matching PUT including retries, accept reload and inspect both file and UI. In another run force-close only the test page while pending, then reopen the same URL in the same profile. Record lost text, warnings and any recovery offered. Closing a test page with unload handlers disabled models abrupt termination. It does not demonstrate a browser crash.
4. For a manual alternative, block the chart URL after loading in DevTools, commit the rename and wait for **Not saved**. Keep writes blocked until the page is closed. Unblock before reopening. Report this as a failed save, separately from a pending one.
5. Repeat an ordinary fast rename and reload without network faults. A failure confined to forced termination or choosing to leave after a warning has a different priority. Verify that canceling a prompt never loses an edit.

[Autosave](../../apps/web/src/editor/autosave.ts#L42) waits 350 ms for ordinary edits. The [owner guard](../../apps/web/src/editor/autosave.ts#L351) warns on unsaved changes, and [pagehide and hidden tabs](../../apps/web/src/editor/autosave.ts#L450) attempt an asynchronous save. A dismissed dialog or a successful local recovery write cannot confer **Saved** status.

### What can we reuse?

Apply a proportional test. For a small change with no new state, reproduce the failure, demonstrate the improvement, and check the cost on common paths. The annual cost calculation below applies to a new recovery feature. It is unnecessary for a wording fix or a small correction to existing logic.

- **Commit an accepted edit sooner.** [The grid](../../apps/web/src/steps/data/grid/useCellEditing.ts#L139) already gets the operation result, and [the editor supplies a flush command](../../apps/web/src/editor/EditorProvider.tsx#L354). It can reuse the same [owner check](../../apps/web/src/editor/autosave.ts#L242), [revision-aware writer and pending queue](../../apps/web/src/charts/chart-session.ts#L312). No second store or restore UI is involved. Each completed write still serializes the chart and advances the revision. The queue combines pending work only while an earlier save is in flight.
- **Recover uncommitted text.** The ordinary chart writer cannot save a rejected value. If the issue is losing an existing notice after a reload, start with an explicit lifetime warning or copy action. If a reload must preserve it, compare tab-scoped text recovery with persistent storage, including the cost of retaining sensitive text.
- **Recover an unsaved chart.** [The current IndexedDB write](../../apps/web/src/store/indexeddb-store.ts#L146) replaces the authoritative chart and updates its revision. A separate draft would need its own identity, lifetime and resolution rules. Reusing the database library saves connection and transaction work. It does not settle which version to restore.

### When would a second copy pay for itself?

**Defer a recovery store.** The [browser library](../../apps/web/src/store/open-store.ts#L149) already saves to IndexedDB and [waits for its transaction](../../apps/web/src/store/indexeddb-store.ts#L65). A second copy needs to finish **earlier** or survive a failure of the main store to add any value. Storage exhaustion or a disabled database can defeat both. An on-device copy of folder or team data introduces a different risk, especially on a shared computer. [Server location](../../packages/library/src/location.ts#L15) alone cannot identify a member.

First establish what current safeguards miss. The [editor already offers a project download](../../apps/web/src/editor/EditorNotice.tsx#L148) for a failed save, and [chart exit](../../apps/web/src/editor/autosave.ts#L63) can offer an unsaved project in the library. These downloads preserve a serializable chart. They cannot recover an uncommitted cell. For an ordinary reload before a write starts, use the earlier-save experiment as the comparison. For failed saves, verify the download can actually be found and reimported. For a lost warning in A, consider a copy action and clearer wording first.

**Evidence required to reopen this decision**

1. Count confirmed incidents by store and cause over a stated period, with the number of editing sessions where known. Use support reports and opt-in observations. Do not collect chart data, titles, cell contents or credentials. A warning shown, a failed request that later succeeded, or a reload is not a confirmed loss. With no denominator, give a lower bound on incident count and leave frequency unknown.
2. Record how much work had to be redone and whether the edit was reconstructible. A unique pasted dataset and a number that takes five seconds to retype carry different costs. Treat a single reproducible loss after **Saved** as an immediate investigation of the write path. A second copy is not the default fix for a broken acknowledgement.
3. Reproduce the most expensive failures and compare the cheapest viable mitigation against a prototype. Only count an extra recovery when the checkpoint finished in time, belonged to the right author and chart, and restored work the cheaper option lost. Include the time spent recovering and handling false or stale prompts.
4. Estimate annual hours saved as affected incidents per year × fraction additionally recoverable × net minutes saved per incident ÷ 60. Compare with implementation, review, tests, maintenance and support over the same horizon, using agreed costs for author and engineering time. Report uncertainty. Proceed only if a conservative estimate clears the cost and the design passes the privacy and performance checks. No incidence or payback estimate exists today.

If that case is made, require isolation by owner, library, writer and revision, explicit recovery without overwriting newer data, cleanup on dismissal and sign-out, bounded retention, and tests for late acknowledgements, two tabs, quota errors and large projects. A chart checkpoint must never make the editor claim **Saved**. Keep these as evaluation criteria until the need is established.

## C. Does measuring numbers stall a real chart?

1. Generate a CSV with the command below. Import it, record the suggested type, explicitly select Bar under Visualize → Chart type and plot Trips by District. Wait for fonts and the first draw, then switch to Refine and back. In Refine move the second district before the first using the keyboard and undo. Record blocked input and whether preview, focus and Undo are correct.
2. Capture Chrome Performance separately for first draw, an unchanged redraw and a reorder. Record browser version, CPU throttling, viewport, longest main-thread task, time to next usable control and time in SVG text layout. Measure three comparable runs without profiling for timings. A timeout alone does not identify the bottleneck.
3. Repeat at 500 and 1,200 rows. Compare numeric versus letter-only district names and unique versus repeating Trip counts independently. Use equal-sized tables. The measurement cache includes font properties as well as text. A row count is not a cache key count.
4. Separately compare the original Linux sorting case with today's control on the same host. Run the following in a **clean disposable worktree**. It restores the file on exit. This diagnostic reuses the exact generator and assertions from before the fixture change. It is not evidence of a broken reorder unless ordering actually fails.

```sh
python3 - <<'PY' > /tmp/studio-districts.csv
print("District,Trips")
for i in range(1, 1201):
    print(f"District {i},{10000 + i}")
PY
```

```sh
(
  f=apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx
  git diff --quiet HEAD -- "$f" || exit 1
  timeout 300 rr run --host prod "bun run test -- $f -t 'a large order list'"
  trap 'git restore --source=HEAD -- "$f"' EXIT
  git show "4cf75659^:$f" > "$f" || exit 1
  timeout 300 rr run --host prod "bun run test -- $f -t 'a large order list'"
)
```

[Current control](../../apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx#L290) uses letter codes and bounded rates. In OpenChart vanilla 10.0.0, `packages/vanilla/src/measure-text.ts:23–42`, `shapedWidth` attaches a hidden SVG, reads text length and removes it. `createMeasureText` at lines 46–82 clears the entire map at 1,024 entries and on font changes. Distinguish cold measurement, capacity eviction, a recreated measurer, invalidation after fonts load and work mounting the order list. The earlier 17.9 s sample covers a test workload. It is not an estimate of typical latency.

**Proposed change.** If the profile confirms repeated measurement, count misses per redraw first. Compare retaining the working set with reusing or batching hidden SVG measurements in the owning document. A larger cache cannot help a cold draw or a recreated measurer. Preserve font loading invalidation, numeric variants, tracking, fallback fonts and document isolation. Avoid unbounded caches and a Canvas shortcut that changes widths. If time is in React's list instead, scope the change to Studio. Do not change an author's chart type.

**Acceptance.** Agree a target from the reproduced baseline. Proposed starting point is at least a 75% reduction in median blocked time on the affected redraw, without slower small charts. Report absolute times as well. Verify the original numeric case, no residual measurement nodes after destroy, correct labels after a late font, identical ordering, keyboard focus and Undo. Check the editor, image export and embeds, including tables and maps that share the mount path. Release and pin the OpenChart fix before changing Studio. Keep timing comparisons out of pass/fail CI. Pin correctness and bounded repeated measurement with deterministic tests.

## D. Can a commit beat the replacement render?

1. Run `timeout 300 rr test apps/web/src/editor/live-grid.browser.test.tsx`. Follow [the first case](../../apps/web/src/editor/live-grid.browser.test.tsx#L23) with the example table. Type `1799` over January, reverse the two rows from another writer, then press Enter. Expect May 1590, January 1200 and a copyable 1799. Changing only the title should still allow an edit.
2. That test waits for May to render. To probe the narrower interval, observe the current store, the old cell editor and dispatch order. In a temporary diagnostic, send Enter or blur after the outside replacement reaches [the latest state ref](../../apps/web/src/editor/EditorProvider.tsx#L246) and before React replaces the field. A synthetic reentrant event demonstrates sensitivity, not necessarily a reachable user path. Record if the sequence cannot occur normally.
3. In a disposable checkout only, repeat with just the [current-state check](../../apps/web/src/steps/data/grid/useCellEditing.ts#L124) bypassed, retaining the render check at line 99. Revert the mutation. Check whether any test catches a write to May. Test the rejected-value **Read as text** path if available.

**Decision.** A surviving mutation is a test gap. A wrong-row write with the guard intact is a product defect. Add a deterministic regression through the real editor only if it discriminates the two paths. Avoid sleeping, adding a production test hook or duplicating identity logic. Preserve the existing operation writer and undo behavior. Do not propose another locking layer without evidence.

## E. Do the MCP failures affect tools an agent can call?

1. Run `timeout 600 rr run 'bun run test:mcp-conformance'`. Record both observed counts, the exit status and any changed scenario IDs. Compare with [the pinned baseline](../../apps/api/tests/mcp/conformance-baseline.yml). The [runner](../../apps/api/scripts/mcp-conformance.ts#L76) starts a temporary server and compares exact failure lists. Its success means the list matched.
2. Group failures by scenario and protocol version. Check advertised capabilities and expected fixture names against the actual server. Investigate a representative fixture tool, an optional resource or prompt and a transport/header check. For every unexplained failure on an advertised feature retain a minimal request and response with secrets and chart contents removed. The runner deletes raw output on exit, so inspect the installed suite's scenario definitions or capture output in a disposable diagnostic run.
3. Control with `timeout 300 rr test-server apps/api/tests/mcp/stateless-transport.test.ts` and `timeout 300 rr test-server apps/api/tests/mcp/chart-tools-read.test.ts`. Confirm both protocol versions can list tools and read an actual chart. A missing fixture tool is distinct from a refused OpenStudio call. Earlier live checks covered all 16 tool names and reading a chart over the deployed service.

**Decision.** Document unsupported optional features and conformance-fixture assumptions separately from genuine client incompatibilities. For an actual defect, add a regression using the affected request and fix it at the SDK or server boundary that owns it. Change the baseline only after explaining each delta. Do not add unrelated capabilities to score better. See [MCP development](../../apps/api/docs/mcp.md#L275).

## Delivery boundaries and open decisions

1. Have an independent reviewer execute A–E against the same revision. Record results and uncertainties alongside each recommendation. Prioritize confirmed silent data loss above performance and test gaps.
2. For A/B, keep the existing safeguards by default. Evaluate narrow improvements first. Only scope retention if the evidence above warrants it. Controller logic belongs in the editor and library, storage in the store layer. No chart format changes, automatic overwrites or new editing operations.
3. Treat C as independent. Land only the part the measurements identify. For D and E, open work only for demonstrated regressions or meaningful missing coverage.
4. Cover storage ordering with node tests, UI behavior in the existing browser suites and reload or process death with real Playwright contexts. Require a failing reproduction before each fix and preserve the original workload for comparison.

No implementation, release or deployment is requested by this draft. Re-estimate only the interventions supported by reproduction and the cost comparison above.
