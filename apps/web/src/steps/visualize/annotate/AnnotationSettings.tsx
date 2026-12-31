/** Inline edits for the currently selected note. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import type { DrawnAxisTicks, DrawnTicks } from '@openstudio/core/axis-ticks';
import { formatRef } from '@openstudio/core/chart-ref';
import { anchorText, findNote } from '@openstudio/core/operations/annotation-input';
import { chartOf } from '@openstudio/core/spec-kind';
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { anchorInput, axisText, shareAxis } from '../axis-units';
import { annotationLabel } from './annotations';

type AnchorKey = 'x' | 'y' | 'x1' | 'x2' | 'y1' | 'y2';
type Changes = Partial<Record<AnchorKey | 'text' | 'label', string>> & {
  connector?: boolean;
  fillPattern?: 'none' | 'hatch';
  phone?: 'show' | 'notes' | 'hide';
};
type Anchor = { key: AnchorKey; label: string; value: string };

/** Show hundredths, or hundredths of a tick when the scale is finer. */
function displayedAnchor(value: string | number, share: boolean, ticks?: DrawnAxisTicks): string {
  if (typeof value === 'string') return anchorText(value);
  const step = ticks && Math.abs(ticks.last - ticks.first) / (ticks.count - 1);
  const places = step && step < 1 ? 2 - Math.floor(Math.log10(Number(step.toPrecision(8)))) : 2;
  const rounded = Number(value.toFixed(Math.min(places, 100)));
  return axisText(rounded || Number(value.toPrecision(3)), share);
}

function noteAnchors(chart: ChartSpec, note: Annotation, ticks: DrawnTicks): Anchor[] {
  const field = (axis: 'x' | 'y') => chart.encoding[axis]?.field ?? axis;
  const anchor = (key: AnchorKey, label: string, value: string | number | undefined): Anchor => {
    const axis = key.startsWith('x') ? 'x' : 'y';
    return {
      key,
      label,
      value: value === undefined ? '' : displayedAnchor(value, shareAxis(chart, axis), ticks[axis]),
    };
  };
  if (note.type === 'text')
    return [
      anchor('x', `Anchor ${field('x')}`, note.x),
      anchor('y', `Anchor ${field('y')}`, note.y),
    ];
  if (note.type === 'refline')
    return [
      note.x !== undefined ? anchor('x', 'Line value', note.x) : anchor('y', 'Line value', note.y),
    ];
  return note.x1 !== undefined || note.x2 !== undefined
    ? [
        anchor('x1', `Range start ${field('x')}`, note.x1),
        anchor('x2', `Range end ${field('x')}`, note.x2),
      ]
    : [
        anchor('y1', `Range start ${field('y')}`, note.y1),
        anchor('y2', `Range end ${field('y')}`, note.y2),
      ];
}

function useNoteEdit(note: Annotation, id: string) {
  const { applyInDialog, commandDeps, dispatch } = useEditor();
  const [error, setError] = useState<{ field: string; message: string; saved: string } | null>(
    null,
  );
  // A refusal is about the note as it was. Undo or a drag changes the note, so it no longer applies.
  const saved = JSON.stringify(note);
  if (error && error.saved !== saved) setError(null);
  // Leaving the note removes the field that shows the refusal, so the notice row says it instead.
  const refused = useRef<{ message: string; saved: string } | null>(null);
  useEffect(
    () => () => {
      const spec = chartOf(commandDeps.getState().history.present.spec);
      const present = spec?.annotations?.find((candidate) => candidate.id === id);
      if (!present || refused.current?.saved !== JSON.stringify(present)) return;
      dispatch({
        type: 'noticeShown',
        tone: 'warning',
        message: refused.current.message,
        body: `“${annotationLabel(present)}” kept its saved settings.`,
      });
    },
    [commandDeps, dispatch, id],
  );
  const commit = (field: string, changes: Changes) => {
    const outcome = applyInDialog({
      name: 'annotation.update',
      input: { ref: formatRef({ kind: 'annotation', id }), changes },
    });
    refused.current = outcome.ok ? null : { message: outcome.message, saved };
    setError(outcome.ok ? null : { field, message: outcome.message, saved });
  };
  const message = (field: string) => (error?.field === field ? error.message : undefined);
  return { commit, message };
}

type NoteEdit = ReturnType<typeof useNoteEdit>;

function NoteStyleFields({ note, commit, message }: { note: Annotation } & NoteEdit) {
  const phone =
    note.responsive === 'hide'
      ? 'hide'
      : note.type !== 'text' || note.responsive === false
        ? 'show'
        : 'notes';
  const help = {
    show: 'The note stays on the chart at every width.',
    notes:
      'A narrow chart can move the note to the numbered list below; below 400px one note stays on the chart.',
    hide: 'Phones and other narrow screens leave this note out.',
  };
  return (
    <>
      {note.type === 'text' && (
        <Field label="" layout="stack" error={message('connector')}>
          <Checkbox
            label="Draw a connector to the anchor"
            value={note.connector !== false}
            onChange={(connector) => commit('connector', { connector })}
          />
        </Field>
      )}
      {note.type === 'range' && (
        <Field label="" layout="stack" error={message('fillPattern')}>
          <Checkbox
            label="Use diagonal stripes"
            value={note.fillPattern === 'hatch'}
            onChange={(checked) =>
              commit('fillPattern', { fillPattern: checked ? 'hatch' : 'none' })
            }
          />
        </Field>
      )}
      <Field label="On phones" layout="stack" error={message('phone')} help={help[phone]}>
        <Select
          label="On phones"
          value={phone}
          options={[
            { value: 'show', label: 'Keep on the chart' },
            ...(note.type === 'text'
              ? [{ value: 'notes' as const, label: 'Move to the numbered list' }]
              : []),
            { value: 'hide', label: 'Hide on phones' },
          ]}
          onChange={(value) => commit('phone', { phone: value })}
        />
      </Field>
    </>
  );
}

function NoteFields({ chart, note, id }: { chart: ChartSpec; note: Annotation; id: string }) {
  const { state } = useEditor();
  const edit = useNoteEdit(note, id);
  const { commit, message } = edit;
  const text = note.type === 'text';
  return (
    <fieldset aria-label="Selected note" className="grid min-w-0 gap-2">
      <Field label={text ? 'Text' : 'Label'} layout="stack">
        <DraftTextField
          label={text ? 'Text' : 'Label'}
          value={text ? note.text : (note.label ?? '')}
          operation={(value) => ({
            name: 'annotation.update',
            input: {
              ref: formatRef({ kind: 'annotation', id }),
              changes: text ? { text: value } : { label: value },
            },
          })}
        />
      </Field>
      <Field label="Anchored at" layout="stack" error={message('anchors')}>
        {noteAnchors(chart, note, state.drawnTicks).map(({ key, label, value }, index) => (
          <AnchorField
            key={key}
            anchor={{ key, label, value }}
            showTo={note.type === 'range' && index === 1}
            error={message('anchors')}
            onCommit={(value) =>
              commit('anchors', {
                [key]: anchorInput(chart, key.startsWith('x') ? 'x' : 'y', value),
              })
            }
          />
        ))}
      </Field>
      <NoteStyleFields note={note} {...edit} />
    </fieldset>
  );
}

function AnchorField({
  anchor,
  showTo,
  error,
  onCommit,
}: {
  anchor: Anchor;
  showTo: boolean;
  error?: string;
  onCommit: (value: string) => void;
}) {
  return (
    <>
      {showTo && <span className="type-caption text-muted">to</span>}
      <DraftTextField
        label={anchor.label}
        value={anchor.value}
        error={error}
        isMono
        onCommit={onCommit}
      />
    </>
  );
}

/** The selected note's fields, absent when no note is selected. @throws OperationRefusedError When a selected note has duplicate ids. */
export function AnnotationSettings({
  chart,
  selectedId,
}: {
  chart: ChartSpec;
  selectedId: string | null;
}) {
  if (!selectedId || !chart.annotations?.some((note) => note.id === selectedId)) return null;
  const { note } = findNote(chart, selectedId);
  return <NoteFields key={selectedId} chart={chart} note={note} id={selectedId} />;
}
