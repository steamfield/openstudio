# Phase 3 Briefs

The required reading, "Read" line, Test quality and Error states sections in [phase-1-mvp.md](phase-1-mvp.md) bind these lanes too. Rows are from [error-audit.md](error-audit.md).

## Lane 3/a: export failures beside their button (rows 13 to 15, 32, 33)

- **Goal:** An image, embed or CSV failure shows once, under the button that started it, with what happened and **Try again**.
- **Contract:** Read `apps/web/src/editor/commands/downloads.ts` (`:35`, `:62`, `:104-105`), `image-export.ts:175`, `apps/web/src/steps/publish/ImageSection.tsx`, `EmbedSection.tsx` (its inline feedback is the pattern), `GetTheData.tsx`, `packages/core/src/embed-document.ts:164`. Export failures stop going to the editor notice row: retire `exportFailed`'s notice in `overlayReducers.ts` and route `downloads.ts`/`commands.ts` failures to their section; each section shows its own failure inline with **Try again** (the same export with the same options). Successful exports keep the notice from lane 1/b. Row 32: the too-large message shows only inline, never also in the notice row. Row 33: "The map hasn't loaded yet" / "Load its boundaries, then export." with no new button: the body names the map's own Try again ("Press Try again on the map, then export.").
- **Key behaviors and edge cases:** A failed PNG shows the reason under Export image and nothing in the notice row; Try again exports again with the same format and scale. Embed failures and refusals show in one place. CSV failure under Get the data. A later success clears the inline failure.
- **Quick proof:** new `apps/web/src/steps/publish/export-errors.browser.test.tsx`, one case per section plus "Try again repeats the export" and "A failed export shows nowhere else" (scope the negative to the notice row and assert the inline one first). Break each by routing back to the notice row. Existing export-failure tests that assert the old placement are updated and listed.
- **Out of scope:** what makes exports fail.
- **Done when:** filtered tests, typecheck and lint pass, and `check-lane` is clean.

## Lane 3/b: inspector input errors under their control (rows 7, 35)

- **Goal:** An inspector value the operation refuses shows its reason under that control in plain words, not in the notice row.
- **Contract:** Read `packages/core/src/operations/refine-axis-scale.ts:96`, `refine-marks.ts:27,52`, `columns.ts:188`, and `apps/web/src/steps/visualize/refine/AxisScaleRows.tsx` (its `applyInDialog` plus field error is the pattern), `AxisSection.tsx`, `LinesSection.tsx`, `BarsSection.tsx`. Rewrite the `OperationInputError` sentences to name the setting and the allowed range in the author's words ("Use 2 ticks or more.", "Use a width from 1 to 8."). Route those controls' refusals to a field error under the control (`aria-invalid`, `aria-describedby`), and the "needs a group" refusal (row 35) under its toggle in `ColumnsSection.tsx`.
- **Key behaviors and edge cases:** Entering an out-of-range value shows the error under that field and nothing in the notice row; a valid value clears it and applies. Each sentence asserted in full.
- **Quick proof:** new `apps/web/src/steps/visualize/refine/field-errors.browser.test.tsx`, one case per control plus the clear-on-valid transition. Break by restoring the notice-row route. Core sentence tests updated.
- **Out of scope:** controls outside these sections.
- **Done when:** filtered core and web-browser tests, typecheck and lint pass, and `check-lane` is clean.

## Lane 3/c: assistant run endings (rows 19 to 21, 24)

- **Goal:** The chat's endings match what happened: the author's own Stop is info, a designed limit is a short warning, an unexpected error says what is kept and offers **Try again**, and the assistant's own errors show in the assistant panel.
- **Contract:** Read `apps/web/src/assistant/assistant-copy.ts` (`STOPPED_COPY`, `limitCopy`, `UNEXPECTED_STOP_COPY`), `Conversation.tsx` (`EndingNotice`), `assistant-session.ts:803` (organization read failure), `AssistantPanel.tsx`, and DESIGN.md's chat error row. Set the ending notice's tone per ending kind; rewrite the three copies per rows 19 to 21; keep the Continue offer on limits; **Try again** resends the last request. Row 24: the organization read failure shows in the assistant panel under its header, not the editor notice row.
- **Key behaviors and edge cases:** Stop shows an info "Stopped" with the undo note; a limit shows a warning with Continue; an unexpected stop shows danger with Try again, which sends the same request again. The org failure appears once, in the panel.
- **Quick proof:** new `apps/web/src/assistant/assistant-endings.browser.test.tsx`, one case per ending kind asserting title, body, role and action, plus "Try again resends the last request" and the org-failure placement. Break by restoring the danger tone, or the notice-row route. Existing tests asserting the old sentences are updated and listed.
- **Out of scope:** model prompts and run limits themselves.
- **Done when:** filtered tests, typecheck and lint pass, and `check-lane` is clean.

## Lane 3/d: an unselectable note says why (row 22)

- **Goal:** Clicking a note that shares or lacks an id gives one plain warning in one wording from both the canvas and the note list, with **View JSON**.
- **Contract:** Read `apps/web/src/steps/visualize/annotate/AnnotationList.tsx:11` and `apps/web/src/editor/canvas/useCanvasParts.ts:20` (as merged after lane 2/b). Both raise the same notice: warning tone, "This note can't be selected" / "It shares an id with another note. Fix it in View JSON." with **View JSON** opening the JSON view. No repair operation (Deferred).
- **Key behaviors and edge cases:** Same title, body and action from the canvas click and from the list row; a note with a unique id selects as before.
- **Quick proof:** new `apps/web/src/steps/visualize/annotate/note-id-errors.browser.test.tsx` with a project seeded with two notes sharing an id (seeding is allowed here: a user can only reach it by editing JSON), one case per entry point plus the near miss. Break by restoring either old wording.
- **Out of scope:** the repair operation.
- **Done when:** filtered tests, typecheck and lint pass, and `check-lane` is clean.
