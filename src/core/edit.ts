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
import { chartOf, type SupportedSpec } from './spec-kind';

/** The pointer OpenChart emits when the author adds a note on the canvas. */
export const ANNOTATION_APPEND_PATH = '/annotations/-';

/**
 * Give old notes with missing, empty or repeated ids a stable address for editing.
 * A reserved id is already allocated to a note about to be added.
 * @throws {Error} When saved annotation lists have an invalid shape.
 */
export function withEditableAnnotationIds(spec: ChartSpec, reservedId?: string): ChartSpec;
/** Repair note ids on a supported visualization before exposing it to the editor. */
export function withEditableAnnotationIds(spec: SupportedSpec, reservedId?: string): SupportedSpec;
export function withEditableAnnotationIds(spec: SupportedSpec, reservedId?: string): SupportedSpec {
  const chart = chartOf(spec);
  if (!chart?.annotations?.length) return spec;
  const current = chart.annotations;
  const counts = new Map<string, number>();
  for (const { id } of current) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const hasUniqueId = ({ id }: Annotation) => Boolean(id && counts.get(id) === 1);
  if (current.every(hasUniqueId)) return chart;

  // Reserve old ids so a previously ambiguous reference cannot name a repaired note.
  const used = new Set(readAnnotationLists(chart).flatMap((notes) => notes.map(({ id }) => id)));
  if (reservedId !== undefined) used.add(reservedId);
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

function canvasAnchor(chart: ChartSpec, axis: 'x' | 'y', value: unknown): unknown {
  if (
    chart.encoding[axis]?.type !== 'temporal' ||
    typeof value !== 'number' ||
    !Number.isFinite(value)
  )
    return value;
  // OpenChart issue 141 tracks numeric anchors from time and UTC edits. Placement reads date strings.
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    throw new OperationRefusedError('Use a valid date for the note anchor.');
  return date.toISOString();
}

function annotationEdit(chart: ChartSpec, edit: EditOp, id: string): EditOp {
  if (edit.op === 'add' && edit.path === ANNOTATION_APPEND_PATH) {
    const { value } = edit;
    if (!isRecord(value) || value.type !== 'text' || typeof value.text !== 'string')
      throw new OperationRefusedError('Enter text to add a note on the canvas.');
    return {
      ...edit,
      value: {
        ...value,
        id,
        x: canvasAnchor(chart, 'x', value.x),
        y: canvasAnchor(chart, 'y', value.y),
      },
    };
  }
  const element = elementFromEdit(chart, edit);
  if (element?.type !== 'annotation' || !element.path) throw wrongTarget();
  if (edit.path === element.path && edit.op !== 'remove') throw wrongTarget();
  const field = edit.path.slice(element.path.length + 1);
  if (field === 'id') throw wrongTarget();
  if (edit.expect?.id !== undefined && edit.expect.id !== id)
    throw new OperationRefusedError('Annotation id changed; discard the stale edit.');
  const bound = { ...edit, expect: { ...edit.expect, id } };
  return edit.op !== 'remove' && (field === 'x' || field === 'y')
    ? { ...bound, value: canvasAnchor(chart, field, edit.value) }
    : bound;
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
    const matches = chart.annotations?.filter(({ id }) => id === target.id).length ?? 0;
    if (transaction.ops.some(({ path }) => path === ANNOTATION_APPEND_PATH)) {
      if (transaction.ops.length !== 1) throw wrongTarget();
      if (matches > 0) throw new OperationRefusedError(`A note already has the id “${target.id}”.`);
    }
    if (matches > 1)
      throw new OperationRefusedError(`More than one note has the id “${target.id}”.`);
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

function isAnchor(value: unknown): boolean {
  return typeof value === 'string'
    ? value.trim() !== ''
    : typeof value === 'number' && Number.isFinite(value);
}

function isAnchorPair(start: unknown, end: unknown): boolean {
  return (start === undefined && end === undefined) || (isAnchor(start) && isAnchor(end));
}

function checkAnnotation(note: Annotation): void {
  checkAnnotationText(note);
  switch (note.type) {
    case 'text':
      if (isAnchor(note.x) && isAnchor(note.y)) return;
      break;
    case 'refline':
      if (isAnchor(note.y === undefined ? note.x : note.y)) return;
      break;
    case 'range':
      if (isAnchorPair(note.x1, note.x2) && isAnchorPair(note.y1, note.y2)) return;
      break;
  }
  throw new OperationRefusedError('A note must have a valid type and anchors.');
}

/**
 * Apply a transaction to its named part and check the result before it can be drawn.
 * @throws {OperationRefusedError} When the edit targets a different part, is rejected by OpenChart, or produces an invalid note.
 */
export function applyCanvasEdit(
  chart: ChartSpec,
  target: ChartRef,
  transaction: EditTransaction,
): ChartSpec {
  const edited = applyElementEdit(chart, targetElementEdit(chart, target, transaction));
  if (target.kind === 'annotation') {
    const note = edited.annotations?.find(({ id }) => id === target.id);
    if (note) checkAnnotation(note);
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
