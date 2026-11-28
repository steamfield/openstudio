/** Operations for chart text, annotations and direct canvas edits. */
import type {
  Annotation,
  ChartSpec,
  ChromeKey,
  EditTransaction,
} from '@opendata-ai/openchart-core';
import { type ChartRef, refLabel } from '../chart-ref';
import {
  ANNOTATION_APPEND_PATH,
  applyCanvasEdit,
  elementFromEdit,
  readEditTransaction,
  withEditableAnnotationIds,
} from '../edit';
import { type StudioProject, updateSpec } from '../project';
import { chartOf } from '../spec-kind';
import { defineOperation, readOneOf, readRef, readString } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** The typed values for a reference line or text callout. */
export interface AnnotationDraft {
  kind: 'refline' | 'text';
  axis: 'x' | 'y';
  x: string;
  y: string;
  text: string;
}

const CHROME_KEYS: readonly ChromeKey[] = ['title', 'subtitle', 'footer', 'source', 'byline'];

function anchorOf(chart: ChartSpec, axis: 'x' | 'y', typed: string): string | number {
  if (!typed.trim()) throw new OperationRefusedError('Enter an anchor value.');
  if (chart.encoding[axis]?.type !== 'quantitative') return typed;
  const number = Number(typed);
  if (!Number.isFinite(number))
    throw new OperationRefusedError('Use a numeric anchor on a numeric axis.');
  return number;
}

/**
 * Build the annotation with authored anchors and a stable id.
 * @throws {OperationRefusedError} When an anchor is blank or a quantitative anchor is not numeric.
 */
export function annotationFrom(chart: ChartSpec, draft: AnnotationDraft, id: string): Annotation {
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
  if (typeof input !== 'object' || input === null || !('draft' in input))
    throw new OperationInputError('“draft” must describe an annotation.');
  const { draft } = input;
  if (typeof draft !== 'object' || draft === null || Array.isArray(draft))
    throw new OperationInputError('“draft” must describe an annotation.');
  return {
    kind: readOneOf(draft, 'kind', ['text', 'refline']),
    axis: readOneOf(draft, 'axis', ['x', 'y']),
    x: readString(draft, 'x'),
    y: readString(draft, 'y'),
    text: readString(draft, 'text'),
  };
}

function requireChart(project: StudioProject): ChartSpec {
  const chart = chartOf(project.spec);
  if (chart) return chart;
  throw new OperationRefusedError('This edit requires a chart.');
}

function readAnnotationRef(input: unknown): Extract<ChartRef, { kind: 'annotation' }> {
  const ref = readRef(input, 'ref');
  if (ref.kind === 'annotation' && ref.id !== '') return ref;
  throw new OperationInputError('“ref” must name an annotation.');
}

function noteLabel(text: string): string {
  return text === '' ? 'the note' : `the note “${text}”`;
}

function editableRefLabel(ref: ChartRef, project: StudioProject): string {
  return ref.kind === 'annotation'
    ? refLabel(ref, { ...project, spec: withEditableAnnotationIds(requireChart(project)) })
    : refLabel(ref, project);
}

function canvasLabel(
  target: ChartRef,
  transaction: EditTransaction,
  project: StudioProject,
): string {
  const part = editableRefLabel(target, project);
  const first = transaction.ops[0];
  if (first.path === ANNOTATION_APPEND_PATH) {
    const { value } = first;
    if (typeof value === 'object' && value && 'text' in value && typeof value.text === 'string')
      return `Add ${noteLabel(value.text)}`;
  }
  if (first.op === 'remove' && elementFromEdit(requireChart(project), first)?.path === first.path)
    return `Remove ${part}`;
  if (target.kind === 'annotation' && !/\/(?:label|text)$/.test(first.path)) return `Move ${part}`;
  return `Edit ${part}`;
}

/** Every operation in this area, in the order the registry lists them. */
export const annotateOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: 'text.set',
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
    parse: readDraft,
    label: ({ text }) => `Add ${noteLabel(text)}`,
    run(project, draft, context) {
      const chart = withEditableAnnotationIds(requireChart(project));
      if (!draft.text.trim()) throw new OperationRefusedError('Enter text for the annotation.');
      const annotation = annotationFrom(chart, draft, context.newId());
      return updateSpec(project, {
        ...chart,
        annotations: [...(chart.annotations ?? []), annotation],
      });
    },
  }),
  defineOperation({
    name: 'annotation.remove',
    parse: readAnnotationRef,
    label: (ref, project) => `Remove ${editableRefLabel(ref, project)}`,
    run(project, { id }) {
      const chart = withEditableAnnotationIds(requireChart(project));
      const current = chart.annotations ?? [];
      const annotations = current.filter((annotation) => annotation.id !== id);
      if (annotations.length === current.length)
        throw new OperationRefusedError(`There is no note with id “${id}” in this chart.`);
      return updateSpec(project, { ...chart, annotations });
    },
  }),
  defineOperation({
    name: 'canvas.edit',
    parse(input) {
      const target = readRef(input, 'target');
      if (target.kind === 'annotation' && target.id === '')
        throw new OperationInputError('“target” must name an annotation by id.');
      const transaction = readEditTransaction(
        typeof input === 'object' && input && 'transaction' in input
          ? input.transaction
          : undefined,
      );
      return { target, transaction };
    },
    label: ({ target, transaction }, project) => canvasLabel(target, transaction, project),
    run(project, { target, transaction }) {
      const chart = requireChart(project);
      return updateSpec(project, applyCanvasEdit(chart, target, transaction));
    },
  }),
];
