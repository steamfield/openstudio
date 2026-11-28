import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { useAuthoringDraft } from '../../../AuthoringDrafts';
import { Button, Field, Section, Segmented, Select, TextField } from '../../../ui';
import {
  ANNOTATION_KIND_OPTIONS,
  type AnnotationDraft,
  annotationFrom,
  annotationLabel,
  REFERENCE_AXIS_OPTIONS,
} from './annotations';

/**
 * Section "Annotations", with the annotation count as its meta: the list with a
 * Remove button per item, then the draft form that adds a reference line or text
 * callout. The draft lives in `useAuthoringDraft` so it survives the phone sheet.
 */

/** Props for {@link AnnotationsSection}. */
export interface AnnotationsSectionProps {
  /** The chart whose annotations these are. */
  chart: ChartSpec;
  /** Commits the edited annotations. */
  onChange(spec: ChartSpec): void;
}

/** The annotations section. */
export function AnnotationsSection({ chart, onChange }: AnnotationsSectionProps): JSX.Element {
  const [kind, setKind] = useAuthoringDraft<AnnotationDraft['kind']>('annotation.kind', 'refline');
  const [axis, setAxis] = useAuthoringDraft<AnnotationDraft['axis']>('annotation.axis', 'y');
  const [x, setX] = useAuthoringDraft('annotation.x', '');
  const [y, setY] = useAuthoringDraft('annotation.y', '');
  const [text, setText] = useAuthoringDraft('annotation.text', '');
  const [error, setError] = useState('');
  const annotations = chart.annotations ?? [];

  const add = () => {
    try {
      const annotation = annotationFrom(chart, { kind, axis, x, y, text }, crypto.randomUUID());
      onChange({ ...chart, annotations: [...annotations, annotation] });
      setError('');
      setText('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <Section title="Annotations" meta={String(annotations.length)}>
      {annotations.length > 0 && (
        <ul aria-label="Annotations" className="m-0 grid list-none gap-1 p-0">
          {annotations.map((annotation, index) => (
            <li
              key={annotation.id ?? index}
              className="type-body flex min-h-control items-center gap-2 text-ink"
            >
              <span className="min-w-0 flex-1 truncate">{annotationLabel(annotation)}</span>
              <Button
                variant="text"
                aria-label={`Remove annotation ${index + 1}`}
                onPress={() =>
                  onChange({ ...chart, annotations: annotations.filter((_, i) => i !== index) })
                }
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
