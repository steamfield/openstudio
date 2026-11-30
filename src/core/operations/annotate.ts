/** Operations for chart text, annotations and direct canvas edits. */
import type {
  Annotation,
  ChartSpec,
  ChromeKey,
  EditTransaction,
} from '@opendata-ai/openchart-core';
import { CHROME_KEYS, type ChartRef, refLabel } from '../chart-ref';
import {
  ANNOTATION_APPEND_PATH,
  applyCanvasEdit,
  elementFromEdit,
  readEditTransaction,
} from '../edit';
import { type StudioProject, updateSpec } from '../project';
import { withAnnotationIds } from '../project-format/annotation-ids';
import { chartOf, type SupportedSpec } from '../spec-kind';
import {
  anchorOf,
  findNote,
  noteAxes,
  noteLabel,
  readAnnotationRef,
  requireChart,
} from './annotation-input';
import {
  callInput,
  defineOperation,
  type RefInput,
  readObject,
  readOneOf,
  readRef,
  readString,
} from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** The typed values for a text, range or line note. @throws Never. */
export interface AnnotationDraft {
  kind: 'refline' | 'text' | 'range';
  axis: 'x' | 'y';
  x: string;
  y: string;
  start?: string;
  end?: string;
  text: string;
}

/**
 * Build the annotation with authored anchors and a stable id.
 * @throws {OperationRefusedError} When an anchor is blank or a quantitative anchor is not numeric.
 * @throws {OperationInputError} When a numeric or temporal range does not increase.
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
  if (draft.kind === 'range') {
    const start = draft.start ?? '';
    const end = draft.end ?? '';
    if (!start.trim() || !end.trim())
      throw new OperationRefusedError('Enter both ends of the range.');
    const first = anchorOf(chart, draft.axis, start);
    const last = anchorOf(chart, draft.axis, end);
    const type = chart.encoding[draft.axis]?.type;
    const a = type === 'temporal' ? Date.parse(start) : first;
    const b = type === 'temporal' ? Date.parse(end) : last;
    if ((type === 'quantitative' || type === 'temporal') && a >= b)
      throw new OperationInputError('The range has to end after it starts.');
    return {
      id,
      type: 'range',
      [`${draft.axis}1`]: first,
      [`${draft.axis}2`]: last,
      label: draft.text,
    };
  }
  if (draft.kind === 'text') {
    return {
      id,
      type: 'text',
      x: anchorOf(chart, 'x', draft.x),
      y: anchorOf(chart, 'y', draft.y),
      text: draft.text,
    };
  }
  return {
    id,
    type: 'refline',
    [draft.axis]: anchorOf(chart, draft.axis, draft[draft.axis]),
    label: draft.text,
    style: 'dashed',
  };
}

function readDraft(input: unknown): AnnotationDraft {
  readObject(input, 'draft');
  const kind = readOneOf(input, ['draft', 'kind'], ['text', 'range', 'refline']);
  return {
    kind,
    axis: readOneOf(input, ['draft', 'axis'], ['x', 'y']),
    x: readString(input, ['draft', 'x']),
    y: readString(input, ['draft', 'y']),
    text: readString(input, ['draft', 'text']),
    ...(kind === 'range'
      ? { start: readString(input, ['draft', 'start']), end: readString(input, ['draft', 'end']) }
      : {}),
  };
}

function canvasLabel(
  target: ChartRef,
  transaction: EditTransaction,
  project: StudioProject,
): string {
  const part = refLabel(target, project);
  const first = transaction.ops[0];
  if (first.path === ANNOTATION_APPEND_PATH) {
    const { value } = first;
    if (typeof value === 'object' && value && 'text' in value && typeof value.text === 'string')
      return `Add ${noteLabel(value.text)}`;
  }
  const chart = requireChart(project);
  if (
    transaction.ops.some(
      (edit) => edit.op === 'remove' && elementFromEdit(chart, edit)?.path === edit.path,
    )
  )
    return `Remove ${part}`;
  if (target.kind === 'annotation' && !/\/(?:label|text)$/.test(first.path)) return `Move ${part}`;
  return `Edit ${part}`;
}

/** Every operation in this area, in registry order. @throws Through each operation's parse and run. */
export const annotateOperations = [
  defineOperation({
    name: 'text.set',
    callInput: callInput<{ key: ChromeKey; text: string }>(),
    parse: (input) => ({
      key: readOneOf(input, 'key', CHROME_KEYS),
      text: readString(input, 'text'),
    }),
    label({ key, text }, project) {
      const part = refLabel({ kind: 'chrome', key }, project);
      return text === '' ? `Clear ${part}` : `Set ${part} to “${text}”`;
    },
    run(project, { key, text }) {
      const { spec } = project;
      const current = spec.chrome?.[key];
      const value = typeof current === 'object' ? { ...current, text } : text;
      return updateSpec(project, { ...spec, chrome: { ...spec.chrome, [key]: value } });
    },
  }),
  defineOperation({
    name: 'text.setAltText',
    callInput: callInput<{ text: string }>(),
    parse: (input) => ({ text: readString(input, 'text').trim() }),
    label: ({ text }) => (text ? 'Set the alt text' : 'Use automatic alt text'),
    run(project, { text }) {
      const chart = chartOf(project.spec);
      if (!chart)
        throw new OperationRefusedError(
          'Alt text applies to charts. Tables and maps describe themselves.',
        );
      const { description: _description, a11y, ...rest } = chart;
      const { description: _alt, ...otherA11y } = a11y ?? {};
      const nextA11y = text ? { ...otherA11y, description: text } : otherA11y;
      return updateSpec(project, {
        ...rest,
        ...(Object.keys(nextA11y).length ? { a11y: nextA11y } : {}),
      });
    },
  }),
  defineOperation({
    name: 'annotation.add',
    callInput: callInput<{ draft: AnnotationDraft }>(),
    parse: readDraft,
    label: (draft) =>
      draft.kind === 'text'
        ? `Add ${noteLabel(draft.text)}`
        : draft.kind === 'range'
          ? draft.text
            ? `Add the range “${draft.text}”`
            : 'Add the range'
          : `Add a line at ${draft[draft.axis].trim()}`,
    run(project, draft, context) {
      const chart = requireChart(project);
      if (draft.kind === 'text' && !draft.text.trim())
        throw new OperationRefusedError('Enter text for the annotation.');
      if (draft.kind !== 'text' && !noteAxes(chart)[draft.kind === 'range' ? 'range' : 'line'])
        throw new OperationRefusedError(
          'Range and Line need an axis of numbers or dates. Text notes still work.',
        );
      const id = context.newId();
      const annotation = annotationFrom(chart, draft, id);
      const repaired = withAnnotationIds(chart, id);
      return updateSpec(project, {
        ...repaired,
        annotations: [...(repaired.annotations ?? []), annotation],
      });
    },
  }),
  defineOperation({
    name: 'annotation.remove',
    callInput: callInput<{ ref: RefInput }>(),
    parse: readAnnotationRef,
    label: (ref, project) => `Remove ${refLabel(ref, project)}`,
    run(project, { id }) {
      const chart = requireChart(project);
      const { index } = findNote(chart, id);
      const annotations = (chart.annotations ?? []).filter((_, position) => position !== index);
      return updateSpec(project, { ...chart, annotations });
    },
  }),
  defineOperation({
    name: 'canvas.edit',
    callInput: callInput<{ target: RefInput; transaction: EditTransaction }>(),
    parse(input) {
      const target = readRef(input, 'target');
      if (target.kind === 'annotation' && target.id === '')
        throw new OperationInputError('“target” must name an annotation by id.');
      const transaction = readEditTransaction(readObject(input, 'transaction'));
      return { target, transaction };
    },
    label: ({ target, transaction }, project) => canvasLabel(target, transaction, project),
    run(project, { target, transaction }) {
      const chart = requireChart(project);
      return updateSpec(project, applyCanvasEdit(chart, target, transaction));
    },
  }),
] as const satisfies readonly AnyOperationDef[];

/** Reads authored alt text. @throws Never. */
export function altTextOf(spec: SupportedSpec): string {
  const chart = chartOf(spec);
  return chart ? (chart.a11y?.description ?? chart.description ?? '') : '';
}
