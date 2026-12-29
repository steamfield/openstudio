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
| B. Interrupted save | Previous QA lost a pending edit before the guard shipped | High if Saved was shown, moderate if only after an explicit refusal or forced close | Measure the remaining exposure before storing charts |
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

1. In a disposable folder, rename City trips to **Control**, press Enter, wait for Saved and reload. Confirm the name in the editor and the file. A mismatch here is a release blocker.
2. In a fresh run, after initial load, intercept only the chart's `PUT /_studio/v1/charts/<id>` before it reaches the server. Use Playwright routing and the real folder fixture in [local-mode.spec.ts](../../e2e/local-mode.spec.ts#L19). Keep reads available. Rename to **Pending 947**, press Enter, wait for the intercepted PUT, and check that the file still says City trips.
3. Attempt reload. First cancel, release the request, wait for Saved and verify Pending 947 survives reload. In a new run, hold or abort **every** matching PUT including retries, accept reload and inspect both file and UI. In another run force-close only the test page while pending, then reopen the same URL in the same profile. Record lost text, warnings and any recovery offered. Closing a test page with unload handlers disabled models abrupt termination. It does not demonstrate a browser crash.
4. For a manual alternative, block the chart URL after loading in DevTools, commit the rename and wait for **Not saved**. Keep writes blocked until the page is closed. Unblock before reopening. Report this as a failed save, separately from a pending one.
5. Repeat an ordinary fast rename and reload without network faults. A failure confined to forced termination or choosing to leave after a warning has a different priority. Verify that canceling a prompt never loses an edit.

[Autosave](../../apps/web/src/editor/autosave.ts#L42) waits 350 ms for ordinary edits. The [owner guard](../../apps/web/src/editor/autosave.ts#L351) warns on unsaved changes, and [pagehide and hidden tabs](../../apps/web/src/editor/autosave.ts#L450) attempt an asynchronous save. A dismissed dialog or a successful local recovery write cannot confer **Saved** status.

**Design if justified.** Compare the current failed-save [project download](../../apps/web/src/editor/autosave.ts#L63) with an automatic recovery copy. Expose the download while the chart is still open if discovery is the problem. Durable recovery should cover a demonstrated gap beyond that. Start with browser-owned libraries. A browser-only solution will not fix the folder outage in step 2.

- Keep recovery separate from the authoritative [library](../../apps/web/src/store/open-store.ts#L20). Persist only a validated serialized chart, base revision, chart and library identity, writer ID, monotonic edit number and timestamp in a versioned IndexedDB record. No assistant history, credentials, server tags or undo stack. Measure serialization on a large map before choosing write frequency. Report the window before the first completed checkpoint.
- Queue writes per writer and chart. A late completion or acknowledgement for edit N must never erase N+1 or another tab's copy. Cancel stale writes on dismiss or sign-out. Compare against the saved body on reopen to avoid offering an already saved copy. Acknowledge only the matching generation. A successful chart save cannot clear unrelated cell text.
- After a reload, offer a validated project download and discard. Use the existing import flow for a separate chart. Never silently restore over a newer revision, deleted chart or another user's work. Invalid records, quota failures or unavailable storage must leave ordinary autosave working and show a single actionable notice. Expire abandoned copies after 24 hours on next access as a proposed default.
- [StoreLocation](../../packages/library/src/location.ts#L15) identifies a host or path, not an authenticated person or stable workspace. Keep automatic disk copies off for accounts and folders unless a separately reviewed identity, consent, retention and sign-out design permits them. Clearing on logout alone cannot protect against a shared browser profile. Never use the CSRF token as a key. Evaluate session-only recovery for reloads independently of restart recovery.

Accept only after testing quota refusal, out-of-order saves, two tabs, changed remote revision, sign-out or store switch, and a page reopened after a completed checkpoint. No promise of recovering a keystroke before any durable write finishes.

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
2. For confirmed A/B cases, compare a clearer warning and download with storing a second copy. Decide which deployments may retain data, for how long, and whether the extra copy is justified. Controller logic belongs in the editor and library, storage in the store layer. No chart format changes, automatic overwrites or new editing operations.
3. Treat C as independent. Land only the part the measurements identify. For D and E, open work only for demonstrated regressions or meaningful missing coverage.
4. Cover storage ordering with node tests, UI behavior in the existing browser suites and reload or process death with real Playwright contexts. Require a failing reproduction before each fix and preserve the original workload for comparison.

No implementation, release or deployment is requested by this draft. The initial three-to-five-day estimate excludes a new multi-user recovery policy, new protocol features and changes to the renderer's public API. Revisit it after reproduction.
