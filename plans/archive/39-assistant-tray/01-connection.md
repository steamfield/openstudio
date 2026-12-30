# 39.1 · Return from OpenData without losing the draft

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/01-connection.md) · High priority for accounts deployments

## C1 · The provider return reaches workspace sign-in

**Replay.** Sign in to a Docker accounts workspace in Chrome. Start U without a saved OpenData key. Choose Connect OpenData and complete consent in the popup. Check the popup destination and the waiting tab separately. For a controlled comparison, open the workspace's `/opendata-callback.html` directly in a signed-in tab without parameters. Follow a normal link to the same bare URL from another site. Repeat the direct navigation. Use a genuinely different site for the regression test. Changing only the port stays on the same site.

**Observed.** The original tab stayed on Waiting for OpenData. The direct visits reached the connection page and correctly reported missing connection state. A link from a local HTML document landed at workspace sign-in even with the editor open and authenticated. The tester used an API key and queries worked. The controlled comparison isolates a navigation problem. The original consent return with a real code was not captured. Verify that flow before calling the cause confirmed.

**Expected.** Consent finishes in the originating draft, restores the question, shows both providers ready and waits for Send. A return without valid state shows a connection error. It must never authorize the wrong tab, grant access to the editor or change another member's session. Test denial, expired login, malformed return and two simultaneous drafts. A replayed response must not overwrite a newer connection.

**Investigate.** Compare the Strict cookie in [accounts auth](../../../apps/api/src/accounts/auth.ts) with [publicPage and browserRequest](../../../apps/api/src/accounts/guard.ts). The existing exception is for organization sign-in. Trace the HTML and script loads, [callback handler](../../../apps/web/src/opendata/opendata-callback.ts), [popup channel and same-tab fallback](../../../apps/web/src/opendata/connect.ts). Check the installed build and any editor path prefix. Keep session isolation and state verification intact. Never log codes or keys.

## C2 · A closed popup looks busy

**Replay.** Close the connection window before completing sign-in. Return to the editor, wait, then Cancel and reconnect. Compare an actually closed popup to one still open during a provider redirect.

**Observed.** Waiting for OpenData and a disabled composer remained. Cancel recovered the form. There was no explanation of whether to wait, reopen or paste a key.

**Expected.** Explain where to finish, offer a deliberate restart and key alternative, and retain the current dataset and question. Reject late replies to canceled attempts. No silent query, duplicate draft or indefinite wait without guidance.

**Investigate.** Follow [the connection hook](../../../apps/web/src/opendata/useConnectOpenData.ts) and [setup UI](../../../apps/web/src/assistant/FindDataSteps.tsx). Browser isolation can report a closed window during legitimate consent. A closed flag alone is insufficient proof of cancellation.

## C3 · A waiting chart becomes a dead end elsewhere

**Replay.** Choose Use this dataset and leave before Send. First reload the same tab and Resume search. Then open the waiting draft through the library in another signed-in profile with no tab history. Ask the tray for monthly unemployment since 2000.

**Observed.** Same-tab resume restored the question. In the fresh profile the name survived, the page offered paste/import or a separate chart, and ordinary chat said it could not fetch public data. Restarting left an additional empty draft. The dataset detail also instructed already-connected users to connect both services again.

**Expected.** Offer to choose or reconnect a public dataset in that empty draft. Recover only context the member can access. If the original question is unavailable, say so and ask again. Preserve paste, discard and same-tab recovery. Show connection steps only when necessary. A viewer, a late response or a meanwhile-populated chart cannot replace rows.

**Investigate.** Start at [the waiting notice](../../../apps/web/src/opendata/PendingRequestNotice.tsx), [pending request](../../../apps/web/src/opendata/pending-request.ts), [dataset detail](../../../apps/web/src/opendata/DatasetDetail.tsx) and [Data step](../../../apps/web/src/steps/data/DataStep.tsx). Check chart identity, ownership and the empty-source rule before reusing the creation path.
