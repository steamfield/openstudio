/** Bind source-addressed edits from OpenChart to stable chart elements. */
import {
  type Annotation,
  applyEditTransaction,
  type ChartSpec,
  type EditOp,
  type EditTransaction,
  type ElementRef,
} from '@opendata-ai/openchart-core';
import type { ChartRef } from './chart-ref';
import { OperationInputError, OperationRefusedError } from './operations/types';
import { readAnnotationLists } from './project-format/annotation-ids';

/** The pointer OpenChart emits when the author adds a note on the canvas. */
export const ANNOTATION_APPEND_PATH = '/annotations/-';

/**
 * Give old notes with missing, empty or repeated ids a stable address for editing.
 * @throws {Error} When saved annotation lists have an invalid shape.
 */
export function withEditableAnnotationIds(chart: ChartSpec): ChartSpec {
  const current = chart.annotations;
  if (!current?.length) return chart;
  const counts = new Map<string, number>();
  for (const { id } of current) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const hasUniqueId = ({ id }: Annotation) => Boolean(id && counts.get(id) === 1);
  if (current.every(hasUniqueId)) return chart;

  // Reserve old ids so a previously ambiguous reference cannot name a repaired note.
  const used = new Set(readAnnotationLists(chart).flatMap((notes) => notes.map(({ id }) => id)));
  let nextNumber = 1;
  const annotations = current.map((note, index) => {
    if (hasUniqueId(note)) return note;
    nextNumber = Math.max(nextNumber, index + 1);
    while (used.has(`annotation-${nextNumber}`)) nextNumber += 1;
    const id = `annotation-${nextNumber}`;
    nextNumber += 1;
    return { ...note, id };
  });
  return { ...chart, annotations };
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isExpectation(input: unknown): boolean {
  return (
    isRecord(input) &&
    ['id', 'type', 'text'].every(
      (key) => !Object.hasOwn(input, key) || typeof input[key] === 'string',
    )
  );
}

function isEditOp(input: unknown): input is EditOp {
  if (!isRecord(input) || typeof input.path !== 'string') return false;
  const { op, expect } = input;
  if (expect !== undefined && !isExpectation(expect)) return false;
  return op === 'remove' || ((op === 'add' || op === 'set') && Object.hasOwn(input, 'value'));
}

/**
 * Read the transaction format the renderer emits.
 * @throws {OperationInputError} When the transaction, an edit, or its precondition is malformed.
 */
export function readEditTransaction(input: unknown): EditTransaction {
  if (isRecord(input)) {
    const { ops: entries, revision } = input;
    const ops: unknown[] | null = Array.isArray(entries) ? Array.from(entries) : null;
    if (
      ops &&
      ops.length > 0 &&
      ops.every(isEditOp) &&
      (revision === undefined ||
        typeof revision === 'string' ||
        (typeof revision === 'number' && Number.isFinite(revision)))
    )
      return { ops, revision };
  }
  throw new OperationInputError('“transaction” must contain chart edits with paths and values.');
}

/** Identify the edited chart element from a source pointer emitted by OpenChart. */
export function elementFromEdit(chart: ChartSpec, edit: EditOp): ElementRef | null {
  const { path } = edit;
  if (path === ANNOTATION_APPEND_PATH && edit.op === 'add')
    return { type: 'annotation', index: chart.annotations?.length ?? 0, path };
  const annotation = /^\/annotations\/(0|[1-9]\d*)(?:\/|$)/.exec(path);
  if (annotation) {
    const index = Number(annotation[1]);
    return {
      type: 'annotation',
      index,
      id: edit.expect?.id ?? chart.annotations?.[index]?.id,
      path: `/annotations/${annotation[1]}`,
    };
  }
  if (path === '/legend' || path.startsWith('/legend/')) return { type: 'legend', path: '/legend' };
  const [, root, key] = /^(\/(?:chrome\/)?([^/]+))(?:\/|$)/.exec(path) ?? [];
  switch (key) {
    case 'title':
    case 'subtitle':
    case 'source':
    case 'byline':
    case 'footer':
      return { type: 'chrome', key, path: root };
    default:
      return null;
  }
}

function annotationEdit(chart: ChartSpec, edit: EditOp, id: string): EditOp {
  if (edit.op === 'add' && edit.path === ANNOTATION_APPEND_PATH) {
    if (isRecord(edit.value) && edit.value.type === 'text' && typeof edit.value.text === 'string')
      return { ...edit, value: { ...edit.value, id } };
    throw new OperationRefusedError('Enter text to add a note on the canvas.');
  }
  const element = elementFromEdit(chart, edit);
  if (element?.type !== 'annotation') throw wrongTarget();
  if (edit.path === element.path && edit.op !== 'remove') throw wrongTarget();
  if (edit.path === `${element.path}/id`) throw wrongTarget();
  if (edit.expect?.id !== undefined && edit.expect.id !== id)
    throw new OperationRefusedError('Annotation id changed; discard the stale edit.');
  return { ...edit, expect: { ...edit.expect, id } };
}

function wrongTarget(): OperationRefusedError {
  return new OperationRefusedError('The edit must address the named part of the chart.');
}

function targetElementEdit(
  chart: ChartSpec,
  target: ChartRef,
  transaction: EditTransaction,
): EditTransaction {
  if (target.kind === 'annotation') {
    if (transaction.ops.some(({ path }) => path === ANNOTATION_APPEND_PATH)) {
      if (transaction.ops.length !== 1) throw wrongTarget();
      if (chart.annotations?.some(({ id }) => id === target.id))
        throw new OperationRefusedError(`A note already has the id “${target.id}”.`);
    }
    return {
      ...transaction,
      ops: transaction.ops.map((edit) => annotationEdit(chart, edit, target.id)),
    };
  }
  for (const edit of transaction.ops) {
    const element = elementFromEdit(chart, edit);
    if (target.kind === 'legend' && element?.type === 'legend') continue;
    if (target.kind === 'chrome' && element?.type === 'chrome' && target.key === element.key)
      continue;
    throw wrongTarget();
  }
  return transaction;
}

function checkAnnotationText(note: Annotation): void {
  const valid =
    note.type === 'text'
      ? typeof note.text === 'string' &&
        (note.subtitle === undefined || typeof note.subtitle === 'string')
      : note.label === undefined || typeof note.label === 'string';
  if (!valid) throw new OperationRefusedError('A note’s text and labels must be text.');
}

/**
 * Apply a transaction to its named part and check the result before it can be drawn.
 * @throws {OperationRefusedError} When the edit targets a different part, is rejected by OpenChart, or produces invalid note text.
 * @throws {Error} When saved annotation lists have an invalid shape.
 */
export function applyCanvasEdit(
  chart: ChartSpec,
  target: ChartRef,
  transaction: EditTransaction,
): ChartSpec {
  const source = target.kind === 'annotation' ? withEditableAnnotationIds(chart) : chart;
  const edited = applyElementEdit(source, targetElementEdit(source, target, transaction));
  if (target.kind === 'annotation') {
    const note = edited.annotations?.find(({ id }) => id === target.id);
    if (note) checkAnnotationText(note);
  }
  return edited;
}

/**
 * Apply a transaction without mutating the source chart.
 * @throws {OperationRefusedError} When OpenChart rejects an edit in the transaction.
 */
export function applyElementEdit(spec: ChartSpec, edit: EditTransaction): ChartSpec {
  const applied = applyEditTransaction(spec, edit);
  if (!applied.ok) throw new OperationRefusedError(applied.error.reason, { cause: applied.error });
  return applied.spec;
}
