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
import type { SupportedSpec } from '../spec-kind';
import { anchorOf, findNote, noteLabel, readAnnotationRef, requireChart } from './annotation-input';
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
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
  if (draft.kind === 'range') throw new Error('not implemented');
  if (draft.kind === 'text') {
    return {
      id,
      type: 'text',
      x: anchorOf(chart, 'x', draft.x),
      y: anchorOf(chart, 'y', draft.y),
      text: draft.text,
      responsive: false,
    };
  }
  return {
    id,
    type: 'refline',
    [draft.axis]: anchorOf(chart, draft.axis, draft[draft.axis]),
    label: draft.text,
    style: 'dashed',
    responsive: false,
  };
}

function readDraft(input: unknown): AnnotationDraft {
  readObject(input, 'draft');
  return {
    kind: readOneOf(input, ['draft', 'kind'], ['text', 'refline']),
    axis: readOneOf(input, ['draft', 'axis'], ['x', 'y']),
    x: readString(input, ['draft', 'x']),
    y: readString(input, ['draft', 'y']),
    text: readString(input, ['draft', 'text']),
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
    parse: (input) => ({ text: readString(input, 'text') }),
    label: () => {
      throw new Error('not implemented');
    },
    run: () => {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'annotation.add',
    callInput: callInput<{ draft: AnnotationDraft }>(),
    parse: readDraft,
    label: ({ text }) => `Add ${noteLabel(text)}`,
    run(project, draft, context) {
      const chart = requireChart(project);
      if (!draft.text.trim()) throw new OperationRefusedError('Enter text for the annotation.');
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
export function altTextOf(_spec: SupportedSpec): string {
  return '';
}
