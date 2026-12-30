/** Operations for chart text, annotations and direct canvas edits. */
import type {
  Annotation,
  ChartSpec,
  ChromeKey,
  EditTransaction,
} from '@opendata-ai/openchart-core';
import { CHROME_KEYS, type ChartRef, refLabel } from '../chart-ref';
import {
  annotationEditChart,
  appendsAnnotation,
  applyCanvasEdit,
  elementFromEdit,
  readEditTransaction,
} from '../edit';
import { type StudioProject, updateSpec } from '../project';
import { withAnnotationIds } from '../project-format/annotation-ids';
import { isPlainObject } from '../project-format/fields';
import {
  anchorOf,
  checkRangeOrder,
  findNote,
  noteAxes,
  noteLabel,
  noteRefusal,
  readAnnotationRef,
  readRangePattern,
  requireChart,
} from './annotation-input';
import {
  callInput,
  defineOperation,
  type RefInput,
  readObject,
  readOneOf,
  readOptional,
  readRef,
  readString,
} from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** Typed values for a text note. A legacy axis is accepted and unused. @throws Never. */
export interface TextNoteDraft {
  kind: 'text';
  axis?: 'x' | 'y';
  x: string;
  y: string;
  text: string;
}

/** Typed values for a line at the anchor that `axis` names, which a parsed draft always has; the other anchor is unused. @throws Never. */
export interface LineNoteDraft {
  kind: 'refline';
  axis: 'x' | 'y';
  x?: string;
  y?: string;
  text: string;
}

/** Typed values for a range from start to end on `axis`; x and y are unused. @throws Never. */
export interface RangeNoteDraft {
  kind: 'range';
  axis: 'x' | 'y';
  start: string;
  end: string;
  fillPattern?: 'none' | 'hatch';
  x?: string;
  y?: string;
  text: string;
}

/** The typed values for a text, range or line note, as the editor and agents send them. @throws Never. */
export type AnnotationDraft = TextNoteDraft | LineNoteDraft | RangeNoteDraft;

/**
 * Build the annotation with authored anchors and a stable id.
 * @throws {OperationRefusedError} When an anchor is blank or a quantitative anchor is not numeric.
 * @throws {OperationInputError} When a temporal endpoint is invalid or a numeric or temporal range does not increase.
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
  if (draft.kind === 'range') {
    const { start, end } = draft;
    if (!start.trim() || !end.trim())
      throw new OperationRefusedError('Enter both ends of the range.');
    const first = anchorOf(chart, draft.axis, start);
    const last = anchorOf(chart, draft.axis, end);
    checkRangeOrder(chart, draft.axis, first, last);
    return {
      id,
      type: 'range',
      [`${draft.axis}1`]: first,
      [`${draft.axis}2`]: last,
      label: draft.text,
      ...(draft.fillPattern && { fillPattern: draft.fillPattern }),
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
    [draft.axis]: anchorOf(chart, draft.axis, draft[draft.axis] ?? ''),
    label: draft.text,
  };
}

const AXES = ['x', 'y'] as const;

/** Reads a text note; a legacy axis must still be x or y. @throws OperationInputError Naming the first missing or invalid field. */
function readTextDraft(input: unknown): TextNoteDraft {
  readOptional(input, ['draft', 'axis'], (value, field) => readOneOf(value, field, AXES));
  return {
    kind: 'text',
    x: readString(input, ['draft', 'x']),
    y: readString(input, ['draft', 'y']),
    text: readString(input, ['draft', 'text']),
  };
}

/** Reads a line or range, whose axis decides which anchors it reads. @throws OperationInputError Naming the first missing or invalid field. */
function readAxisDraft(input: unknown, kind: 'refline' | 'range'): AnnotationDraft {
  const axis = readOneOf(input, ['draft', 'axis'], AXES);
  if (kind === 'range')
    return {
      kind,
      axis,
      start: readString(input, ['draft', 'start']),
      end: readString(input, ['draft', 'end']),
      fillPattern: readOptional(input, ['draft', 'fillPattern'], readRangePattern),
      text: readString(input, ['draft', 'text']),
    };
  return {
    kind,
    axis,
    [axis]: readString(input, ['draft', axis]),
    text: readString(input, ['draft', 'text']),
  };
}

function readDraft(input: unknown): AnnotationDraft {
  const draft = readObject(input, 'draft');
  const kind = readOneOf(input, ['draft', 'kind'], ['text', 'range', 'refline']);
  if (kind !== 'range' && draft.fillPattern !== undefined)
    throw new OperationInputError('“draft.fillPattern” applies to ranges.');
  return kind === 'text' ? readTextDraft(input) : readAxisDraft(input, kind);
}

function canvasLabel(
  target: ChartRef,
  transaction: EditTransaction,
  project: StudioProject,
): string {
  const first = transaction.ops[0];
  const chart = requireChart(project);
  const part = refLabel(target, { ...project, spec: annotationEditChart(chart, first.path) });
  if (appendsAnnotation(first.path)) {
    const { value } = first;
    if (isPlainObject(value)) {
      if (value.type === 'text' && typeof value.text === 'string')
        return `Add ${noteLabel(value.text)}`;
      if (value.type === 'range')
        return typeof value.label === 'string' && value.label
          ? `Add the range “${value.label}”`
          : 'Add the range';
      if (value.type === 'refline') return `Add a line at ${value.x ?? value.y}`;
    }
  }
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
          : `Add a line at ${(draft[draft.axis] ?? '').trim()}`,
    run(project, draft, context) {
      const chart = requireChart(project);
      const refusal = noteRefusal(chart);
      if (refusal) throw new OperationRefusedError(refusal);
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
      if (transaction.ops.some(({ path }) => appendsAnnotation(path))) {
        const refusal = noteRefusal(chart);
        if (refusal) throw new OperationRefusedError(refusal);
      }
      return updateSpec(project, applyCanvasEdit(chart, target, transaction));
    },
  }),
] as const satisfies readonly AnyOperationDef[];
