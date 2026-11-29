/** Lists chart annotations and holds the draft for a new annotation. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { formatRef } from '../../../core/chart-ref';
import { messageOf } from '../../../core/errors';
import { useAuthoringDraft } from '../../../editor/AuthoringDrafts';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Field, Section, Segmented, Select, TextField } from '../../../ui';
import {
  ANNOTATION_KIND_OPTIONS,
  type AnnotationDraft,
  annotationLabel,
  REFERENCE_AXIS_OPTIONS,
} from './annotations';

/** Props for {@link AnnotationsSection}. */
export interface AnnotationsSectionProps {
  /** The chart whose annotations these are. */
  chart: ChartSpec;
}

/** The annotations section. */
export function AnnotationsSection({ chart }: AnnotationsSectionProps): JSX.Element {
  const { apply, applyInDialog, dispatch } = useEditor();
  const [kind, setKind] = useAuthoringDraft<AnnotationDraft['kind']>('annotation.kind', 'refline');
  const [axis, setAxis] = useAuthoringDraft<AnnotationDraft['axis']>('annotation.axis', 'y');
  const [x, setX] = useAuthoringDraft('annotation.x', '');
  const [y, setY] = useAuthoringDraft('annotation.y', '');
  const [text, setText] = useAuthoringDraft('annotation.text', '');
  const [error, setError] = useState('');
  const annotations = chart.annotations ?? [];

  const add = () => {
    try {
      applyInDialog({ name: 'annotation.add', input: { draft: { kind, axis, x, y, text } } });
      setError('');
      setText('');
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const remove = (id: string | undefined) => {
    if (!id) {
      dispatch({
        type: 'noticeShown',
        message: 'This note needs an id. Give it one in View JSON.',
      });
      return;
    }
    apply({ name: 'annotation.remove', input: { ref: formatRef({ kind: 'annotation', id }) } });
  };

  return (
    <Section title="Annotations" meta={String(annotations.length)}>
      {annotations.length > 0 && (
        <ul aria-label="Annotations" className="grid gap-1">
          {annotations.map((annotation, index) => (
            <li
              key={annotation.id ?? index}
              className="type-body flex min-h-control items-center gap-2 text-ink"
            >
              <span className="min-w-0 flex-1 truncate">{annotationLabel(annotation)}</span>
              <Button
                variant="text"
                aria-label={`Remove annotation ${index + 1}`}
                onPress={() => remove(annotation.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Field label="Type">
        <Segmented
          label="Annotation type"
          options={ANNOTATION_KIND_OPTIONS}
          value={kind}
          onChange={setKind}
        />
      </Field>
      {kind === 'refline' && (
        <Field label="Axis">
          <Select
            label="Reference axis"
            options={REFERENCE_AXIS_OPTIONS}
            value={axis}
            onChange={setAxis}
          />
        </Field>
      )}
      {(kind === 'text' || axis === 'x') && (
        <Field label="X anchor">
          <TextField label="X anchor" value={x} onChange={setX} />
        </Field>
      )}
      {(kind === 'text' || axis === 'y') && (
        <Field label="Y anchor">
          <TextField label="Y anchor" value={y} onChange={setY} />
        </Field>
      )}
      <Field label="Text" error={error}>
        <TextField label="Annotation text" value={text} onChange={setText} />
      </Field>
      <Button isDisabled={!text.trim()} onPress={add}>
        Add annotation
      </Button>
    </Section>
  );
}
