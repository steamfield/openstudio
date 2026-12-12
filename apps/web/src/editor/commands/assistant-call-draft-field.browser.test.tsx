/** Exercises an assistant reply while the author edits a DraftTextField: blur, typing mid-reply and unmounting. */

import { chartOf } from '@openstudio/core/spec-kind';
import { describe, expect, it } from 'vitest';
import {
  addPeakNoteCall,
  firstNoteId,
  INITIAL_TITLE,
  mountEditorWithDraftField,
  newReply,
  REVENUE_ASSIGNMENT,
} from './assistant-call.test-support';

describe('DraftTextField during an assistant reply', () => {
  it('keeps the reply one entry across a field blur and keeps the field edit its own entry', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField();
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    const outsideButton = screen.getByRole('button', { name: 'Outside target', exact: true });
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);

    const reply = newReply('reply-live-blur');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await titleField.click();
    await outsideButton.click();

    const noteId = firstNoteId(editor().state.history.present);
    expect(
      editor().applyAssistantCall(
        {
          name: 'annotation.update',
          input: { ref: `annotation:${noteId}`, changes: { y: '525' } },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' }]);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await titleField.fill('Author edited title');
    await outsideButton.click();
    await expect.element(titleField).toHaveValue('Author edited title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author edited title”');

    await undoButton.click();
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    expect(chartOf(editor().state.history.present.spec)?.annotations).toEqual([
      { id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' },
    ]);

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(undoButton).toBeDisabled();
  });

  it('splits the reply when the author types in Title mid-reply', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField();
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    const outsideButton = screen.getByRole('button', { name: 'Outside target', exact: true });
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);

    const reply = newReply('reply-mid-type');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');
    const noteId = firstNoteId(editor().state.history.present);

    await titleField.fill('Author mid-reply title');
    await outsideButton.click();
    await expect.element(titleField).toHaveValue('Author mid-reply title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author mid-reply title”');

    expect(
      editor().applyAssistantCall(
        {
          name: 'annotation.update',
          input: { ref: `annotation:${noteId}`, changes: { y: '525' } },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Move the note “Peak”', ref: `annotation:${noteId}` });
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 525, text: 'Peak' }]);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Move the note “Peak”');

    await undoButton.click();
    await expect
      .poll(() => chartOf(editor().state.history.present.spec)?.annotations)
      .toEqual([{ id: noteId, type: 'text', x: '2024', y: 600, text: 'Peak' }]);
    await expect.element(titleField).toHaveValue('Author mid-reply title');
    await expect
      .element(undoButton)
      .toHaveAccessibleDescription('Set the title to “Author mid-reply title”');

    await undoButton.click();
    await expect.element(titleField).toHaveValue(INITIAL_TITLE);
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(undoButton).toBeDisabled();
  });

  it('keeps the reply one entry when a chart-type change unmounts DraftTextField mid-reply', async () => {
    const { screen, editor, seeded } = await mountEditorWithDraftField(true);
    const titleField = screen.getByRole('textbox', { name: 'Title', exact: true });
    const undoButton = screen.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(titleField).toBeVisible();

    const reply = newReply('reply-unmount');
    expect(editor().applyAssistantCall(addPeakNoteCall(), reply)).toEqual({
      ok: true,
      label: 'Add the note “Peak”',
      ref: `annotation:${firstNoteId(editor().commandDeps.getState().history.present)}`,
    });
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    expect(
      editor().applyAssistantCall(
        {
          name: 'chartType.choose',
          input: { type: 'stacked-area', assignment: REVENUE_ASSIGNMENT },
        },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Change chart type to Stacked area' });
    await expect.element(titleField).not.toBeInTheDocument();

    expect(
      editor().applyAssistantCall(
        { name: 'text.set', input: { key: 'title', text: 'Stacked area revenue' } },
        reply,
      ),
    ).toEqual({ ok: true, label: 'Set the title to “Stacked area revenue”', ref: 'chrome:title' });
    await expect
      .poll(() => editor().state.history.present.spec.chrome?.title)
      .toBe('Stacked area revenue');
    await expect.element(undoButton).toHaveAccessibleDescription('Assistant: Add the note “Peak”');

    await undoButton.click();
    await expect.poll(() => editor().state.history.present).toEqual(seeded);
    await expect.element(titleField).toBeVisible();
    await expect.element(undoButton).toBeDisabled();
  });
});
