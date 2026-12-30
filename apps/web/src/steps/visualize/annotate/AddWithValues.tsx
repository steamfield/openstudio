/** Typed note drafts retained while the author visits other tabs. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { noteAxes } from '@openstudio/core/operations/annotation-input';
import { useState } from 'react';
import { useAuthoringDraft } from '../../../editor/AuthoringDrafts';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Field, Section, Segmented, TextField } from '../../../ui';
import { anchorInput } from '../axis-units';
import { ANNOTATION_KIND_OPTIONS, type AnnotationDraft, rangeLineReason } from './annotations';

function useNoteDraft(chart: ChartSpec) {
  const [kind, setKind] = useAuthoringDraft<AnnotationDraft['kind']>('annotation.kind', 'text');
  const [x, setX] = useAuthoringDraft('annotation.x', '');
  const [y, setY] = useAuthoringDraft('annotation.y', '');
  const [start, setStart] = useAuthoringDraft('annotation.start', '');
  const [end, setEnd] = useAuthoringDraft('annotation.end', '');
  const [text, setText] = useAuthoringDraft('annotation.text', '');
  const axes = noteAxes(chart);
  const axis = (kind === 'range' ? axes.range : axes.line) ?? 'y';
  return {
    draft: { kind, axis, x, y, start, end, text },
    setKind,
    setX,
    setY,
    setStart,
    setEnd,
    setText,
  };
}

function DraftAnchors({
  chart,
  draft,
  setX,
  setY,
  setStart,
  setEnd,
}: {
  chart: ChartSpec;
} & ReturnType<typeof useNoteDraft>) {
  const field = chart.encoding[draft.axis]?.field ?? draft.axis;
  const anchors =
    draft.kind === 'range'
      ? [
          { label: `Range start ${field}`, value: draft.start, onChange: setStart },
          { label: `Range end ${field}`, value: draft.end, onChange: setEnd },
        ]
      : draft.kind === 'refline'
        ? [
            {
              label: 'Line value',
              value: draft[draft.axis],
              onChange: draft.axis === 'x' ? setX : setY,
            },
          ]
        : [
            { label: `Anchor ${chart.encoding.x?.field ?? 'x'}`, value: draft.x, onChange: setX },
            { label: `Anchor ${chart.encoding.y?.field ?? 'y'}`, value: draft.y, onChange: setY },
          ];
  return anchors.map((anchor, index) => (
    <DraftAnchor key={anchor.label} {...anchor} showTo={draft.kind === 'range' && index === 1} />
  ));
}

function DraftAnchor({
  label,
  value,
  onChange,
  showTo,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  showTo: boolean;
}) {
  return (
    <>
      {showTo && <span className="type-caption text-muted">to</span>}
      <TextField label={label} value={value} onChange={onChange} isMono />
    </>
  );
}

function DraftContent({
  chart,
  authoring,
}: {
  chart: ChartSpec;
  authoring: ReturnType<typeof useNoteDraft>;
}) {
  const { draft, setText } = authoring;
  return (
    <>
      <Field
        label="Anchored at"
        layout="stack"
        help={
          draft.kind === 'refline'
            ? `Draw a ${draft.axis === 'x' ? 'vertical' : 'horizontal'} line at this point on the ${chart.encoding[draft.axis]?.field ?? draft.axis} axis.`
            : undefined
        }
      >
        <DraftAnchors chart={chart} {...authoring} />
      </Field>
      <Field label={draft.kind === 'text' ? 'Text' : 'Label'} layout="stack">
        <TextField
          label={draft.kind === 'text' ? 'Text' : 'Label'}
          value={draft.text}
          onChange={setText}
        />
      </Field>
      <div>
        <Button isDisabled={!draft.text.trim()} type="submit">
          {draft.kind === 'text' ? 'Add note' : draft.kind === 'range' ? 'Add range' : 'Add line'}
        </Button>
      </div>
    </>
  );
}

function DraftForm({ chart }: { chart: ChartSpec }) {
  const { applyInDialog } = useEditor();
  const authoring = useNoteDraft(chart);
  const { draft, setKind, setText } = authoring;
  const [error, setError] = useState('');
  const reason = draft.kind === 'text' ? undefined : rangeLineReason(chart);
  const add = () => {
    const input = {
      ...draft,
      x: anchorInput(chart, 'x', draft.x),
      y: anchorInput(chart, 'y', draft.y),
      start: anchorInput(chart, draft.axis, draft.start),
      end: anchorInput(chart, draft.axis, draft.end),
    };
    const outcome = applyInDialog({ name: 'annotation.add', input: { draft: input } });
    if (!outcome.ok) return setError(outcome.message);
    setError('');
    setText('');
  };
  return (
    <form
      noValidate
      onChange={() => setError('')}
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason && draft.text.trim()) add();
      }}
    >
      <fieldset aria-label="Add with values" className="grid min-w-0 gap-2">
        <Field label="Type" error={error}>
          <Segmented
            label="Note type"
            options={ANNOTATION_KIND_OPTIONS}
            value={draft.kind}
            onChange={setKind}
          />
        </Field>
        {reason ? (
          <p className="type-caption text-muted">{reason}</p>
        ) : (
          <DraftContent chart={chart} authoring={authoring} />
        )}
      </fieldset>
    </form>
  );
}

/** The value-based alternative to placing a note on the chart. @throws Never. */
export function AddWithValues({ chart }: { chart: ChartSpec }) {
  return (
    <div className="-mx-3">
      <Section title="Add with values" defaultExpanded={false}>
        <DraftForm chart={chart} />
      </Section>
    </div>
  );
}
