import { within } from '@testing-library/dom';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoContext, type OperationCall, type StudioProject } from '../../lib/studio-demo';
import { DemoScriptError, useDemoProject } from '..';
import { CALLS } from '../test/fixture/meta';
import { end, fieldCall, fieldValue, start } from '../test/fixture/state';

const REFUSED: OperationCall = { name: 'text.set', input: { key: 'nope', text: 'Invalid' } };
const ADD: OperationCall = {
  name: 'annotation.add',
  input: { draft: { kind: 'text', axis: 'x', x: '2024-01-01', y: '638', text: 'Note' } },
};
function notesOf(project: StudioProject) {
  return 'annotations' in project.spec
    ? (project.spec.annotations ?? []).filter((note) => note.type === 'text')
    : [];
}
function noteCall(project: StudioProject, text: string): OperationCall | null {
  const note = notesOf(project).at(-1);
  return note
    ? { name: 'annotation.update', input: { ref: `annotation:${note.id}`, changes: { text } } }
    : null;
}
function StateIsland({ draftUndo = false }: { draftUndo?: boolean }) {
  const project = useDemoProject({
    start,
    end,
    context: () => demoContext('fresh', () => 1000),
    fieldCall: (current, key, text) =>
      text === 'Refused draft'
        ? REFUSED
        : key === 'note'
          ? noteCall(current, text)
          : fieldCall(current, key, text),
    draftUndo,
    fieldValue: (current, key) =>
      key === 'note' ? notesOf(current).at(-1)?.text : fieldValue(current, key),
  });
  const [result, setResult] = useState('');
  const [factoryFailure, setFactoryFailure] = useState('No factory failure');
  const checkpoint = async (bad: boolean) => {
    try {
      await project.applyCheckpoint({
        calls: bad ? [CALLS[0], REFUSED, CALLS[1]] : CALLS.slice(0, 2),
        ui: { panel: 'Subtitle' },
      });
      // This reads the committed DOM immediately after the promise, before another frame.
      setResult(
        within(document.body).getByLabelText('Snapshot').textContent ?? 'Missing committed state',
      );
    } catch (error) {
      if (!(error instanceof DemoScriptError)) throw error;
      setResult(`${error.name}: ${error.message}`);
    }
  };
  const spec = project.project.spec;
  const notes = 'annotations' in spec ? (spec.annotations ?? []) : [];
  return (
    <section aria-label="Project state">
      <output name="snapshot" aria-label="Snapshot">
        {JSON.stringify({
          title: fieldValue(project.project, 'title'),
          subtitle: fieldValue(project.project, 'subtitle'),
          undo: project.undoLabel,
          ui: project.checkpointUi ?? null,
          notes,
        })}
      </output>
      <output aria-label="Factory failure">{factoryFailure}</output>
      <output aria-label="Draft">{JSON.stringify(project.draftValue)}</output>
      <label>
        Note
        <input
          value={
            project.draftValue?.key === 'note'
              ? project.draftValue.text
              : (notesOf(project.project).at(-1)?.text ?? '')
          }
          onChange={(e) => project.draft('note', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') project.commit('note');
          }}
        />
      </label>
      <button
        type="button"
        onClick={() => project.apply({ name: 'chartType.choose', input: { type: 'line' } })}
      >
        Choose line
      </button>
      <button
        type="button"
        onClick={() => {
          project.apply((latest) =>
            fieldCall(latest, 'title', `${fieldValue(latest, 'title')} one`),
          );
          project.apply((latest) =>
            fieldCall(latest, 'title', `${fieldValue(latest, 'title')} two`),
          );
        }}
      >
        Apply pair
      </button>
      <button
        type="button"
        onClick={() => {
          const add = (latest: StudioProject) => (notesOf(latest).length ? null : ADD);
          try {
            const first = project.apply(add);
            const second = project.apply(add);
            if (!first.ok) setFactoryFailure(first.message);
            if (!second.ok) setFactoryFailure(second.message);
          } catch (error) {
            setFactoryFailure(error instanceof Error ? error.message : String(error));
          }
        }}
      >
        Add only if absent
      </button>
      <button
        type="button"
        onClick={async () => {
          try {
            await project.applyCheckpoint({ calls: [ADD, REFUSED], ui: { panel: 'Wrong' } });
          } catch (error) {
            if (!(error instanceof DemoScriptError)) throw error;
            setResult(error.message);
          }
        }}
      >
        Refused note checkpoint
      </button>
      <output aria-label="Checkpoint result">{result}</output>
      <output aria-label="Refusal">{project.refusal ?? 'No refusal'}</output>
      <label>
        Title
        <input
          value={project.draftValue?.text ?? fieldValue(project.project, 'title')}
          onChange={(e) => project.draft('title', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') project.commit('title');
          }}
        />
      </label>
      <button type="button" onClick={() => project.apply(CALLS[0])}>
        Apply title
      </button>
      <button type="button" onClick={() => project.apply(CALLS[1])}>
        Apply subtitle
      </button>
      <button type="button" onClick={() => project.apply(REFUSED)}>
        Refuse
      </button>
      <button type="button" onClick={() => project.apply(ADD)}>
        Add note
      </button>
      <button
        type="button"
        onClick={() => {
          project.draft('nope', 'Ignored');
          project.commit('nope');
        }}
      >
        Unknown field
      </button>
      <button type="button" onClick={project.clearDraft}>
        Clear draft
      </button>
      <button type="button" onClick={project.undo}>
        Undo
      </button>
      <button type="button" onClick={project.reset}>
        Reset
      </button>
      <button type="button" onClick={project.showEnd}>
        Show end
      </button>
      <button type="button" onClick={() => checkpoint(false)}>
        Checkpoint
      </button>
      <button type="button" onClick={() => checkpoint(true)}>
        Bad checkpoint
      </button>
    </section>
  );
}
const root = () => page.getByRole('region', { name: 'Project state' });
const click = (name: string) => root().getByRole('button', { name, exact: true }).click();
const snapshot = () => JSON.parse(root().getByLabelText('Snapshot').element().textContent ?? '{}');
const empty = {
  title: fieldValue(start(), 'title'),
  subtitle: fieldValue(start(), 'subtitle'),
  undo: null,
  ui: null,
  notes: [],
};

it('previews drafts, commits one real Undo step, and ignores unchanged and unknown commits', async () => {
  await render(<StateIsland />);
  expect(snapshot()).toEqual({
    ...empty,
    title: 'Finished',
    subtitle: 'Fourth',
    undo: 'Set the title to “Finished”',
  });
  await click('Reset');
  const field = root().getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Preview');
  expect(snapshot()).toEqual({ ...empty, title: 'Preview' });
  await userEvent.keyboard('{Enter}');
  expect(snapshot()).toEqual({ ...empty, title: 'Preview', undo: 'Set the title to “Preview”' });
  await field.fill('Temporary edit');
  await field.fill('Preview');
  await userEvent.keyboard('{Enter}');
  await click('Unknown field');
  await click('Undo');
  expect(snapshot()).toEqual(empty);
  await click('Apply title');
  expect(snapshot()).toEqual({ ...empty, title: 'First', undo: 'Set the title to “First”' });
  await click('Undo');
  expect(snapshot()).toEqual(empty);
});

it('shows a refused operation and clears it on a successful change, Undo, reset and showEnd', async () => {
  await render(<StateIsland />);
  const refusal = root().getByLabelText('Refusal');
  await click('Refuse');
  const message = refusal.element().textContent;
  expect(message).not.toBe('No refusal');
  const before = snapshot();
  await click('Refuse');
  expect(snapshot()).toEqual(before);
  const field = root().getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Refused draft');
  await userEvent.keyboard('{Enter}');
  expect(snapshot()).toEqual(before);
  await expect.element(field).toHaveValue('Refused draft');
  await expect
    .element(refusal)
    .toHaveTextContent(
      '“key” must be one of title, subtitle, source, byline, footer; received "nope".',
    );
  for (const action of ['Apply title', 'Undo', 'Reset', 'Show end']) {
    await click('Refuse');
    await expect.element(refusal).toHaveTextContent(message ?? '');
    await click(action);
    await expect.element(refusal).toHaveTextContent('No refusal');
  }
});

it('reset and showEnd restart generated annotation ids with a fresh operation context', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Add note');
  const first = snapshot();
  await click('Add note');
  const second = snapshot();
  expect(second.notes).not.toEqual(first.notes);
  await click('Reset');
  await click('Add note');
  expect(snapshot()).toEqual(first);
  await click('Show end');
  await click('Add note');
  expect(snapshot()).toEqual({ ...first, title: 'Finished', subtitle: 'Fourth' });
});

it('checkpoint calls match individual edits and resolve after the committed DOM, while a refusal preserves the previous state', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Apply title');
  await click('Apply subtitle');
  const sequential = snapshot();
  await click('Show end');
  await click('Checkpoint');
  const checkpoint = { ...sequential, ui: { panel: 'Subtitle' } };
  expect(snapshot()).toEqual(checkpoint);
  expect(
    JSON.parse(root().getByLabelText('Checkpoint result').element().textContent ?? '{}'),
  ).toEqual(checkpoint);
  await click('Undo');
  expect(snapshot()).toEqual({
    ...empty,
    title: 'First',
    undo: 'Set the title to “First”',
    ui: { panel: 'Subtitle' },
  });
  await click('Show end');
  const beforeRefusal = snapshot();
  await click('Bad checkpoint');
  expect(snapshot()).toEqual(beforeRefusal);
  expect(root().getByLabelText('Checkpoint result').element().textContent).toBe(
    'DemoScriptError: The demo\'s text.set step was refused: “key” must be one of title, subtitle, source, byline, footer; received "nope". Update the section\'s script to match the operation.',
  );
});

it('refused checkpoints preserve the complete state, UI, draft, refusal and operation context', async () => {
  await render(<StateIsland />);
  await click('Checkpoint');
  await click('Apply pair');
  await click('Add note');
  await click('Add note');
  await root().getByRole('textbox', { name: 'Title', exact: true }).fill('Preserved draft');
  await click('Refuse');
  const whole = () => ({
    snapshot: snapshot(),
    draft: root().getByLabelText('Draft').element().textContent,
    refusal: root().getByLabelText('Refusal').element().textContent,
  });
  const before = whole();
  await click('Refused note checkpoint');
  expect(whole()).toEqual(before);
  await click('Add note');
  expect(snapshot()).toEqual({
    ...before.snapshot,
    title: 'First one two',
    notes: [...before.snapshot.notes, { ...before.snapshot.notes[0], id: 'fresh-3' }],
  });
});
it('operation factories use the latest project for successive edits in one batch', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Apply pair');
  expect(snapshot()).toEqual({
    ...empty,
    title: `${empty.title} one two`,
    undo: `Set the title to “${empty.title} one two”`,
  });
  await click('Undo');
  expect(snapshot()).toEqual({
    ...empty,
    title: `${empty.title} one`,
    undo: `Set the title to “${empty.title} one”`,
  });
});
it('a null operation factory preserves the project and leaves no extra Undo step or refusal', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Add only if absent');
  const withNote = snapshot();
  await click('Add only if absent');
  expect(snapshot()).toEqual(withNote);
  expect(root().getByLabelText('Refusal').element().textContent).toBe('No refusal');
  expect(root().getByLabelText('Factory failure').element().textContent).toBe('No factory failure');
  await click('Undo');
  expect(snapshot()).toEqual(empty);
});
it('a same-project operation result adds no Undo step', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Apply title');
  const before = snapshot();
  await click('Choose line');
  expect(snapshot()).toEqual(before);
  await click('Undo');
  expect(snapshot()).toEqual(empty);
});
for (const draftUndo of [false, true])
  it(`Undo with draftUndo=${draftUndo} ${draftUndo ? 'drops only the named draft' : 'undoes the committed step'}`, async () => {
    await render(<StateIsland draftUndo={draftUndo} />);
    await click('Reset');
    await click('Apply title');
    await root().getByRole('textbox', { name: 'Title', exact: true }).fill('Draft');
    expect(snapshot()).toEqual({
      ...empty,
      title: 'Draft',
      undo: draftUndo ? 'Set the title to “Draft”' : 'Set the title to “First”',
    });
    await click('Undo');
    expect(snapshot()).toEqual(
      draftUndo ? { ...empty, title: 'First', undo: 'Set the title to “First”' } : empty,
    );
    if (draftUndo) {
      await root().getByRole('textbox', { name: 'Title', exact: true }).fill('Refused draft');
      expect(snapshot()).toEqual({ ...empty, title: 'First', undo: 'Set the title to “First”' });
      await click('Undo');
      expect(snapshot()).toEqual(empty);
    }
  });
it('field calls preview and commit using the note id in the latest committed project', async () => {
  await render(<StateIsland />);
  await click('Reset');
  await click('Add note');
  await click('Add note');
  const before = snapshot();
  await root().getByRole('textbox', { name: 'Note', exact: true }).fill('Latest note');
  const expected = {
    ...before,
    notes: before.notes.map((note: { id: string }) =>
      note.id === 'fresh-2' ? { ...note, text: 'Latest note' } : note,
    ),
  };
  expect(snapshot()).toEqual(expected);
  await userEvent.keyboard('{Enter}');
  expect(snapshot()).toEqual({ ...expected, undo: 'Edit the note “Note”' });
});

it('clears a draft and refusal without changing the committed project or Undo label', async () => {
  await render(<StateIsland />);
  const committed = snapshot();
  const field = root().getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Preview only');
  expect(snapshot()).toEqual({ ...committed, title: 'Preview only' });
  await click('Refuse');
  await expect
    .element(root().getByLabelText('Refusal'))
    .toHaveTextContent(
      '“key” must be one of title, subtitle, source, byline, footer; received "nope".',
    );
  await click('Clear draft');
  expect(snapshot()).toEqual(committed);
  await expect.element(field).toHaveValue('Finished');
  await expect.element(root().getByLabelText('Draft')).toHaveTextContent('null');
  await expect.element(root().getByLabelText('Refusal')).toHaveTextContent('No refusal');
});
