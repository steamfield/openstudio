# RFC 39.1 · Return from OpenData without losing the draft

> **Status** · DRAFT
>
> **Product plan** · [39.1 Return from OpenData without losing the draft](../../39-assistant-tray/01-connection.md), cases C1, C2, C3
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · nothing. RFC [39.3](03-continuity.md) relies on the attempt and draft ownership rules here
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Let the static callback page load without a workspace session, tie each connection to one attempt, and let a waiting draft choose a dataset again. The callback page gains no access to the workspace. Protected APIs still require a session. Nothing here sends a question.

## Current state

The following behavior is visible in the current code.

- [guard.ts:36](../../../../apps/api/src/accounts/guard.ts#L36) lets only the pages in [guard.ts:91-100](../../../../apps/api/src/accounts/guard.ts#L91-L100) through without a session. `/opendata-callback.html` is missing, and [guard.ts:51-53](../../../../apps/api/src/accounts/guard.ts#L51-L53) sends any other signed-out page request to `/sign-in`.
- The session cookie is `SameSite=Strict` ([auth.ts:109](../../../../apps/api/src/accounts/auth.ts#L109)), so a browser leaves it off a navigation that starts at another site.
- The popup callback broadcasts its query on a channel named after the random state, then closes ([opendata-callback.ts:34-40](../../../../apps/web/src/opendata/opendata-callback.ts#L34-L40)). The same-tab callback stores the query and returns to the saved address ([opendata-callback.ts:29-33](../../../../apps/web/src/opendata/opendata-callback.ts#L29-L33)). The originating tab checks state, denial and the missing code ([connect.ts:83-93](../../../../apps/web/src/opendata/connect.ts#L83-L93)).
- The callback address is relative to the current directory ([connect.ts:36](../../../../apps/web/src/opendata/connect.ts#L36)), so it keeps an editor path prefix.
- While waiting, the panel shows only “Waiting for OpenData” and Cancel ([FindDataPanel.tsx:221-225](../../../../apps/web/src/assistant/FindDataPanel.tsx#L221-L225)). It hides the key form ([FindDataPanel.tsx:242](../../../../apps/web/src/assistant/FindDataPanel.tsx#L242)).
- `accept` stores the key before any check that its attempt is still current ([useConnectOpenData.ts:98-112](../../../../apps/web/src/opendata/useConnectOpenData.ts#L98-L112)).
- A draft with no saved search gets a link that starts a separate chart ([PendingRequestNotice.tsx:36-49](../../../../apps/web/src/opendata/PendingRequestNotice.tsx#L36-L49), [DataStep.tsx:127-128](../../../../apps/web/src/steps/data/DataStep.tsx#L127-L128)). The dataset page always says to connect both services ([DatasetDetail.tsx:143-147](../../../../apps/web/src/opendata/DatasetDetail.tsx#L143-L147)).

The original consent return carrying a code was never captured. The guard and cookie explain the controlled comparison in C1, and they predict the original failure, but phase 1 has to reproduce the full return before the cause is called confirmed.

## Design

### Modules and boundaries

#### C1 · a public callback page

Add only `GET /opendata-callback.html` to `publicPage`. The file is static. The asset server injects workspace settings only into `index.html` ([assets.ts:121-127](../../../../apps/api/src/assets.ts#L121-L127)), and that branch is not reached here, so the page carries no member, workspace or chart data. Setup mode is unchanged because `beforeSetup` runs first ([guard.ts:26-27](../../../../apps/api/src/accounts/guard.ts#L26-L27)).

The page's script is a separate request from our own origin, so a live Strict cookie should accompany it. This is expected browser behavior and needs the cross-site test below. If the login has expired, the script request is redirected and never runs. If the script cannot run, show the static message “If this page does not finish, return to OpenStudio, sign in and connect OpenData again.” Keep hashed assets behind the guard.

Keep `SameSite=Strict`, state checks, PKCE and the single-use rule in [connect.ts:215-225](../../../../apps/web/src/opendata/connect.ts#L215-L225). The request log records the path without its query ([logging.ts:51](../../../../apps/api/src/logging.ts#L51)). New log lines name only an error class.

In a deployment with `editorPath` set to `/app/`, test the exact path the guard receives behind the real proxy. Add a prefixed path only if that test shows one arriving. Do not match by suffix.

#### C1 and C2 · one owner per attempt

`useConnectOpenData` gives each start an attempt id and a start time. An attempt ends on success, denial, error, Cancel, Open again, pasting a key, or leaving the chart. `accept` checks the attempt after its dynamic import and immediately before the vault write, and again before calling `onConnected`.

Bind the attempt to the initiating library, member and draft. Persist that identity with the same-tab return and verify it after navigation, before exchange and again before storing a result. A changed member or obsolete attempt discards its result. Keep the existing single-use exchange when only the saved question is unavailable.

The vault record gains an optional `connectedAt`. A finishing attempt that started before the stored key's `connectedAt` leaves that key alone and reports “OpenData is already connected.” This covers two tabs where the older consent finishes last. A record without the field counts as older. Replaying a callback finds no listener or saved verifier, so it changes nothing.

Two tabs that both try to write at the same moment can still race. IndexedDB serializes the writes, so do the comparison inside the write transaction for remembered keys. The [tab-only branch](../../../../apps/web/src/assistant/keys/vault.ts#L344-L348) can also delete the remembered record. Guard that deletion with the same transaction and a final attempt check. Cover a cancel during encryption, sign-out during exchange and a pasted key racing the previous callback.

| State | What the author can do |
| --- | --- |
| Not connected | Connect, or paste a key |
| Waiting | Open again, Paste a key instead, Cancel |
| Denied, failed or malformed return | Read the reason, connect again, paste a key |
| Popup blocked | Connect in this tab, paste a key |
| Connected | Edit the restored question and press Send |

#### C2 · guidance without guessing

Throughout the wait, show “Finish connecting in the OpenData window. If you closed it, open it again or paste a key.” Do not poll `popup.closed`. The comment at [connect.ts:148](../../../../apps/web/src/opendata/connect.ts#L148) records that browser isolation can report a closed window during consent. There is no automatic cancel and no timer. Open again starts a new attempt, which closes the old channel. The dataset and question stay in `findDataRequest` throughout.

#### C3 · fill the same draft

Accept an optional chart id on the find route as `#/new/find?chart=<id>`. The Data step links there for a pending draft with no saved search. The assistant shows the same action in place of ordinary chat, which has no public-data tools for that draft.

In this mode the find screen never calls `createChart`. Use this dataset calls [keepOpeningSearch](../../../../apps/web/src/opendata/pending-owner.ts#L99) with the current chart and owner, returns to the chart, then calls `stageOpeningSearch`, the same handoff creation uses ([use-start-chart.ts:82-84](../../../../apps/web/src/library/use-start-chart.ts#L82-L84)). The editor claims it on open ([open-chart.ts:73](../../../../apps/web/src/editor/open-chart.ts#L73)).

Accept the handoff only when the chart exists for this member, this tab holds the edit lock, `isPendingData` is still true, and the session owner still matches. Otherwise open the chart unchanged and explain why. `editorReducer` remains the final guard, since it drops a request once the chart has source columns.

The saved chart holds its title, not the question. Say “This browser does not have your original question. Choose a dataset and ask again,” and offer the title as editable text. Do not send it to OpenData until the author submits a search. Leave the chart title alone if the author picks a different dataset. Paste, import, Discard and same-tab Resume keep their current behavior.

Dataset detail names OpenData as a needed step only when the find screen has no key. For the model it says “The assistant shows any connection it still needs,” because the find screen does not load model connection state.

### Project format and operations

No project format or operation changes. Choosing a dataset is not an edit and has no undo step. The import that follows stays one operation through the single writer.

### Engine work

None.

### Interface

Keep the existing setup card. Announce a changed waiting or error state politely, and return focus to the connection steps on success as [FindDataPanel.tsx:141](../../../../apps/web/src/assistant/FindDataPanel.tsx#L141) does today. A viewer sees the draft's state without its actions.

### Errors

| Failure | Result |
| --- | --- |
| Missing or foreign state | Missing state shows a connection error. A foreign state must never complete another attempt. Same-tab mismatch reports an error on return. A popup broadcasting to an unmatched channel cannot tell whether anyone received it, so the original tray retains restart guidance |
| Denial | Notice in the originating draft with the question preserved |
| Expired workspace login | Static fallback on the callback page. The editor's signed-out notice owns recovery |
| Exchange fails | Connection error with Connect and Paste a key |
| Draft filled meanwhile | Open the unchanged chart and show “This chart already has data.” |

### Privacy

Authorization codes stay in the URL, the broadcast channel or tab storage as they do today, and are never logged. The find link carries only a chart id. Another member who opens the draft gets no saved search.

## Testing

- API, `apps/api/tests/accounts/mode/accounts-mode-guard.test.ts` · signed-out GET returns the callback file with no server tag or cookie. POST, a sibling path, `/index.html` and chart APIs stay refused. Setup mode still redirects.
- Playwright, `e2e/opendata-connect.spec.ts` · use two distinct sites in Chromium with the built Docker assets. Changing only a port still gives a same-site test. Compare direct navigation and a real top-level link from the other site, check the HTML and its module dependencies, then complete the simulated exchange. If a module cannot load with a live session, serve the minimal callback as a self-contained page under the existing script policy before shipping. Cover popup return, same-tab return, denial, missing state, expired session and two drafts. Assert exactly one code exchange and no model request before Send. The boundary is a cross-site navigation with a real Strict cookie.
- Browser, `use-connect-opendata.browser.test.tsx` · cancel during exchange, restart, paste while waiting, an older attempt finishing after a newer key.
- Browser, `pending-request.browser.test.tsx` and `find-data-screen-search.browser.test.tsx` · the store still holds one chart after choosing a dataset. Viewer, populated and changed-owner cases leave its rows alone.
- Manual · one real OpenData consent against a Docker accounts deployment, recording only which page loaded. This is what confirms C1.

## Phases

1. C1 · reproduce the real return, open the callback path, add the static fallback and attempt checks. An accounts author returns to the same waiting draft. Touches `apps/api/src/accounts`, `apps/web/src/opendata` and the key vault.
2. C2 · replace the bare wait with guidance and working alternatives. Touches the connection hook and find-data panel.
3. C3 · choose a dataset for an existing empty draft. Touches routes, the find screen, Data step and assistant panel.

## Alternatives considered

`SameSite=Lax` would fix the navigation by weakening the cookie for every page. Treating a closed popup as canceled breaks valid consent. Saving the question in the project would expose private text to everyone who can open the chart.

## Risks

A proxy can change the path the guard sees, so a test on a bare server is not enough for prefixed deployments. A public page can be opened by anyone. It is safe only while it holds no workspace data, which the API test pins.

## Open decisions

1. `/openrouter-callback.html` is a similar static return page and is also absent from `publicPage`. Reproduce it in phase 1 and open it with the same test if it fails.
2. Keep the draft name when the author chooses another dataset unless they choose to rename it.
