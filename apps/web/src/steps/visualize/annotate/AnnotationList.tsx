/** Selectable annotation rows connected to the canvas selection. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { elementFromRef, formatRef } from '@openstudio/core/chart-ref';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, SelectList } from '../../../ui';
import { annotationLabel, TYPE_WORDS } from './annotations';

function useNoteList() {
  const { spec, state, apply, dispatch, previewRef } = useEditor();
  const missingId = () =>
    dispatch({ type: 'noticeShown', message: 'This note needs an id. Give it one in View JSON.' });
  const status = (note: Annotation) =>
    note.id && state.unplaced.includes(note.id) ? 'Not on the chart' : TYPE_WORDS[note.type];
  const select = (note: Annotation) => {
    if (!note.id) return missingId();
    const part = { kind: 'annotation' as const, id: note.id };
    dispatch({ type: 'partSelected', part });
    previewRef.current?.select(elementFromRef(part, spec));
  };
  const remove = (note: Annotation) => {
    if (!note.id) return missingId();
    apply({
      name: 'annotation.remove',
      input: { ref: formatRef({ kind: 'annotation', id: note.id }) },
    });
  };
  return {
    status,
    select,
    remove,
    selectedKey: state.selectedPart?.kind === 'annotation' ? state.selectedPart.id : null,
  };
}

function NoteRow({
  note,
  status,
  remove,
}: {
  note: Annotation;
  status: string;
  remove: () => void;
}) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-ink group-data-selected:font-semibold">
        {annotationLabel(note)}
      </span>
      <span className="type-caption shrink-0 text-muted">{status}</span>
      <Button variant="text" aria-label={`Remove ${annotationLabel(note)}`} onPress={remove}>
        Remove
      </Button>
    </>
  );
}

/** Notes in source order, including notes the chart could not place. @throws Never. */
export function AnnotationList({ chart }: { chart: ChartSpec }) {
  const { status, select, remove, selectedKey } = useNoteList();
  const notes = (chart.annotations ?? []).map((note, index) => ({
    note,
    key: note.id ?? String(index),
  }));
  if (!notes.length) return <p className="type-body text-muted">No notes yet.</p>;
  return (
    <SelectList
      label="Annotations"
      items={notes}
      getKey={({ key }) => key}
      getTextValue={({ note }) => `${annotationLabel(note)}, ${status(note)}`}
      selectedKey={selectedKey}
      onSelect={({ note }) => select(note)}
    >
      {({ note }) => <NoteRow note={note} status={status(note)} remove={() => remove(note)} />}
    </SelectList>
  );
}
