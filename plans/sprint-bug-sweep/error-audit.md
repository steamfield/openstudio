# Error-state audit (2026-12-10)

Audited against `ce:handling-errors` (what, why, next step; about 100 characters of UI copy; one place only; field errors at the field) and DESIGN.md (Inline notice, Error state). Lanes cite rows by number. Rewrites are proposals: keep their intent (what happened, the way forward, the action), and adjust wording to fit the real values and DESIGN.md.

## Systemic causes

- Every refusal from the generic operation path shows in the `info` tone. `applyWithNotice` (`apps/web/src/editor/commands/run-operation.ts:205`) dispatches `noticeShown` with no tone, and `overlayReducers.ts:68` defaults it to `info`. An error gets an ink title, no icon and only a polite announcement, the same look as "Your CSV export is ready." The same holds for `showNotice` in `commands.ts`, `useCanvasParts.ts`, `AnnotationList.tsx` and the `AssistantPanel` stale-change notice.
- The notice row (`Shell.tsx:311`) spans the window under the top bar, 300 to 700px from a grid cell or inspector control. Showing it pushes the step body down (estimated 60 to 80px, not measured), and it stays until dismissed or replaced, so a refusal outlives its fix.
- Callers put a whole sentence in `title`; `Notice` already supports a short title plus a body (`children`) for the next step.
- The grid has no error state, so a rejected value closes the editor and loses the typed text.

Tone mapping for operation results: `refused`, `input` and `invalid` become `warning`; `unexpected` becomes `danger`. A user's own action (Stop) is `info`.

## States

| # | State (source) | Current text | Problems | Rewrite (title / body / action) and placement |
|---|---|---|---|---|
| 1 | Grid cell edit refused (`core/reading/cells.ts:93` via `DataGrid.tsx:93`) | "“8.1*” is not a number in Rate. Correct the value or read Rate as text." | Info tone, far from the cell, typed text lost, fix has no button, layout shift | Editor stays open with the text, `danger` edge, caption under the cell: "“8.1*” isn't a number. Rate reads numbers like 1,234.5." Esc cancels. Action **Read Rate as text** |
| 2 | Paste refused (same path) | Same sentence, first bad value only | No row given; whole paste dropped | Warning: "Paste didn't fit Rate" / "“8.1*” in row 6 isn't a number." / **Show the cell**, **Read Rate as text** |
| 3 | Column menu Read as Number refused (`data.setColumnType`, `unreadable: 'refuse'`) | "“n/a*” is not a number in Rate. Correct the value or read Rate as text." | Circular advice; the `unreadable: 'empty'` fix exists (`ColumnNotices.tsx:101`) with no button | Warning: "Some Rate values aren't numbers" / "“n/a*” and others would become empty." / **Read as numbers anyway**, **Show the first one** |
| 4 | Download project failed (`commands.ts:161`) | "The project could not be downloaded. Reload the page and try again." | Reload loses edits that exist only in this tab | Danger: "The project file couldn't be made" / "Keep this tab open, your edits are still here." / **Try again**, **View JSON** |
| 5 | Unexpected operation failure (`apply.ts:31`) | "This change could not be applied. Reload the page and try again." | A bug shown as info; reload risk | Danger: "That change didn't work" / "Your chart is unchanged. If it keeps failing, download the project, then reload." / **Download project** |
| 6 | Delete column used by chart (`source-columns.ts:109`) | "Rate is used by the chart. Choose another field first." | Chart not in view on Data; "field" unclear | Warning: "Rate is in the chart" / "Take it out of the chart in Visualize, then delete it." |
| 7 | Inspector input errors via `apply` (`refine-axis-scale.ts:96`, `refine-marks.ts:27`) | "“count” must be a whole number of at least 2." / "“width” must be between 1 and 8." | Raw field names; far from the control | Field error under the control, as `AxisScaleRows.tsx` does with `applyInDialog`: "Use 2 ticks or more." / "Use a width from 1 to 8." |
| 8 | Engine validation (`apply.ts:73`, `invalid`) | OpenChart messages joined with newlines, all in the bold title | Engine wording, no next step | Warning: "This change would break the chart" / first engine message / the rest in a Details disclosure; suggest Undo |
| 9 | OpenData search failed (`opendata/copy.ts`, `FindDataScreen.tsx:276`) | "Couldn’t reach OpenData. Try again, or go back to New chart to use your own data." | Plain paragraph, no tone or button | Danger: "Couldn't reach OpenData" / "Check your connection and search again." / **Search again**, **Use your own data** |
| 10 | OpenData key rejected (`use-dataset-search.ts:159`) | "Your OpenData connection expired." | No why or next step; no button | See lane 1/c (bug 1) |
| 11 | OpenData 4xx/429 (`client.ts:180-200`) | Server `detail` verbatim, or "OpenData refused the request." | Server jargon; fallback has no next step | "OpenData couldn't run this search" / "Try shorter or different words." / server detail in Details |
| 12 | Connect failures (`connect.ts:88-222`) | "OpenData returned no code. Connect again." and similar | Protocol jargon; "Connect again" with no button (`FindDataScreen.tsx:288`) | "OpenData didn't finish connecting" / "Nothing changed. Try again." / **Connect again** |
| 13 | Image export failed (`downloads.ts:105`) | "The image could not be made. Try again." | Far from the Export image button; no retry | Inline under Export image: "The image couldn't be made. Try again, or export SVG." / **Try again** |
| 14 | Embed unexpected failure (`downloads.ts:104`) | "The embed could not be made. Reload the page and try again." | Embed errors split between two places | Inline in `EmbedSection`: "The embed couldn't be made. Try again." |
| 15 | CSV download failed (`downloads.ts:35`) | "The data could not be downloaded. Try again." | Far from Get the data; no button | Inline in Get the data, **Try again** |
| 16 | Suggestions crashed (`assistant-session.ts:1444`) | "The assistant stopped unexpectedly. Your chart is as it was before this reply." | Can sit below the fold (`NewChartSuggest.tsx:150`); "reply" is wrong; no retry | "Couldn't suggest charts" / "Your chart is unchanged." / **Try again**, above the list |
| 17 | Suggestion run `failed` (`candidatesEndingCopy`, `:337`) | `ending.message`, written for the model | Model-facing jargon | `CANDIDATES_FAILED_COPY` for every `failed` ending; raw message in Details |
| 18 | Pick refused (`pickCandidate`, `:1548`) | The raw operation refusal | Doesn't say the pick failed | "This suggestion no longer fits the data" / refusal / **Suggest again** |
| 19 | User pressed Stop (`STOPPED_COPY`) | "Stopped. The changes made before that are kept as one step you can undo." | Danger title and icon for the user's own action | Info: "Stopped" / "Changes so far are one undo step." |
| 20 | Reply limits (`limitCopy`) | About 190 characters, danger | Too long; error tone for a designed limit | Warning: "Stopped at the N-edit limit" / "Changes so far are one undo step." / keep Continue |
| 21 | Unexpected stop (`UNEXPECTED_STOP_COPY`) | "The assistant stopped on an unexpected error." | No next step | "The assistant hit an error" / "Changes so far are kept." / **Try again** |
| 22 | Note without a unique id (`AnnotationList.tsx:11`, `useCanvasParts.ts:20`) | "This note needs an id. Give it one in View JSON." / "This note has no unique id. Edit another note." | Two wordings, info tone, "id" is internal | One wording: "This note can't be selected" / "It shares an id with another note. Fix it in View JSON." / **View JSON** |
| 23 | Assistant change row stale (`AssistantPanel.tsx:209`) | "This change no longer identifies a chart part." | Jargon; shown in the notice row, away from the chat | Inline under the change row, muted: "That part of the chart is gone." |
| 24 | Assistant organization read failed (`assistant-session.ts:803`) | Server message in the editor notice row | Raised by the assistant, shown outside it | Show in the assistant panel under its header |
| 25 | Delete column used by a recipe step or Columns (`source-columns.ts:119-135`) | "Rate is used by the recipe step “Filter rows”. Remove that step first." / "Rate is a value in Columns. Remove it there first." | Info tone | Warning, title pattern as row 6 |
| 26 | Row limit (`source-rows.ts:24,112`) | "Studio accepts up to 20,000 rows." / "Rows can be added up to row 41." | No "what happened"; second unclear | "Can't add rows: the table is at 20,000" / "Delete rows or filter them in the recipe." |
| 27 | Reserved heading on rename/add (`source-columns.ts:56`) | "Rename the reserved column heading before importing." | Wrong context; doesn't name the heading | "“Region id” is reserved. Choose another heading." |
| 28 | Rename heading (`source-columns.ts:55`) | "Give every column a unique, nonempty heading." | Doesn't say which rule failed | "Enter a heading." / "Another column is already called Rate." |
| 29 | Delete stale row (`source-rows.ts:129`) | "Row 3f9c… is not in the data." | Shows the internal row id | "That row was already removed." |
| 30 | Locked columns (`source-cells.ts:86-88`) | "The row identity cannot be edited." / "“x” is not an editable source column." | Internal terms | "This column is set by the import and can't be edited." |
| 31 | Minimums (`source-rows.ts:132`, `source-columns.ts:253`) | "Keep at least one data row." / "Keep at least one column." | No why | "A table needs at least one row. Clear the cells instead." |
| 32 | Image too large (`image-export.ts:175`, `ImageSection.tsx:25`) | "Too large at 3x. Largest available: 2x" | Can show in two places | "Too large at 3x. Choose 2x or smaller." Inline only |
| 33 | Map not loaded on export (`embed-document.ts:164`) | "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export." | 105 chars; points elsewhere | "The map hasn't loaded yet" / "Load its boundaries, then export." / **Load boundaries** |
| 34 | Storage full (`EditorNotice.tsx:66`) | Body of about 230 characters | Too long to scan in a crisis | "Edits since 14:02 are only in this tab. Download the project to keep them." |
| 35 | Small multiples / marks need a group (`columns.ts:188`, `refine-marks.ts:52`) | "Choose a Group by column or several Values first." | Info tone; far from the toggle | Inline under the toggle |

Not checked: OpenChart's exact validation wording (row 8) and the measured layout shift.
