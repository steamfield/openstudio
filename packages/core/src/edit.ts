/** Bind source-addressed edits from OpenChart to stable chart elements. */
import {
  type Annotation,
  applyEditTransaction,
  type Breakpoint,
  type ChartSpec,
  type EditOp,
  type EditTransaction,
  type ElementRef,
} from '@opendata-ai/openchart-core';
import { CHROME_KEYS, type ChartRef } from './chart-ref';
import { OperationInputError, OperationRefusedError } from './operations/types';
import { isPlainObject } from './project-format/fields';

/** The pointer OpenChart emits when the author adds a note on the canvas. @throws Never. */
export const ANNOTATION_APPEND_PATH = '/annotations/-';

const NOTE_PATH = /^(?:\/overrides\/(compact|medium|full))?\/annotations\/(0|[1-9]\d*|-$)(?=\/|$)/;

function annotationBreakpoint(path: string): Breakpoint | undefined {
  return NOTE_PATH.exec(path)?.[1] as Breakpoint | undefined;
}

/** Resolve a canvas edit against the list that OpenChart drew. Keep the original edit paths. */
export function annotationEditChart(chart: ChartSpec, path: string): ChartSpec {
  const breakpoint = annotationBreakpoint(path);
  if (!breakpoint) return chart;
  return { ...chart, annotations: chart.overrides?.[breakpoint]?.annotations };
}

/** Whether the pointer adds a new note to the base or a breakpoint's annotation list. */
export function appendsAnnotation(path: string | undefined): boolean {
  return path !== undefined && NOTE_PATH.exec(path)?.[2] === '-';
}

function isExpectation(input: unknown): boolean {
  return (
    isPlainObject(input) &&
    ['id', 'type', 'text'].every(
      (key) => !Object.hasOwn(input, key) || typeof input[key] === 'string',
    )
  );
}

function isEditOp(input: unknown): input is EditOp {
  if (!isPlainObject(input) || typeof input.path !== 'string') return false;
  const { op, expect } = input;
  if (expect !== undefined && !isExpectation(expect)) return false;
  return op === 'remove' || ((op === 'add' || op === 'set') && Object.hasOwn(input, 'value'));
}

/**
 * Read the transaction format the renderer emits.
 * @throws {OperationInputError} When the transaction, an edit, or its precondition is malformed.
 */
export function readEditTransaction(input: unknown): EditTransaction {
  if (isPlainObject(input)) {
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

/** Identify the edited chart element from a source pointer emitted by OpenChart. @throws Never. */
export function elementFromEdit(chart: ChartSpec, edit: EditOp): ElementRef | null {
  const { path } = edit;
  const notes = annotationEditChart(chart, path).annotations;
  if (appendsAnnotation(path) && edit.op === 'add')
    return { type: 'annotation', index: notes?.length ?? 0, path };
  const annotation = NOTE_PATH.exec(path);
  if (annotation && annotation[2] !== '-') {
    const index = Number(annotation[2]);
    return {
      type: 'annotation',
      index,
      id: edit.expect?.id ?? notes?.[index]?.id,
      path: annotation[0],
    };
  }
  if (path === '/legend' || path.startsWith('/legend/')) return { type: 'legend', path: '/legend' };
  const [, root, name] = /^(\/(?:chrome\/)?([^/]+))(?:\/|$)/.exec(path) ?? [];
  const key = CHROME_KEYS.find((chromeKey) => chromeKey === name);
  return key ? { type: 'chrome', key, path: root } : null;
}

function canvasAnchor(chart: ChartSpec, axis: 'x' | 'y', value: unknown, path: string): unknown {
  const breakpoint = annotationBreakpoint(path);
  const override = breakpoint && chart.overrides?.[breakpoint]?.encoding?.[axis];
  if (
    (override?.type ?? chart.encoding[axis]?.type) !== 'temporal' ||
    typeof value !== 'number' ||
    !Number.isFinite(value)
  )
    return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    throw new OperationRefusedError('Use a valid date for the note anchor.');
  return date.toISOString();
}

const ANCHOR_KEYS = ['x', 'y', 'x1', 'x2', 'y1', 'y2'];

function placedAnnotation(chart: ChartSpec, value: unknown, id: string, path: string) {
  if (!isPlainObject(value) || !['text', 'range', 'refline'].includes(String(value.type)))
    throw new OperationRefusedError('Notes on the canvas are text, ranges or lines.');
  if (value.type === 'text' && (typeof value.text !== 'string' || !value.text.trim()))
    throw new OperationRefusedError('Enter text to add a note on the canvas.');
  const anchors = Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => ANCHOR_KEYS.includes(key))
      .map(([key, anchor]) => [
        key,
        canvasAnchor(chart, key.startsWith('x') ? 'x' : 'y', anchor, path),
      ]),
  );
  return { ...value, ...anchors, id };
}

function annotationEdit(chart: ChartSpec, edit: EditOp, id: string): EditOp {
  if (edit.op === 'add' && appendsAnnotation(edit.path))
    return { ...edit, value: placedAnnotation(chart, edit.value, id, edit.path) };
  const element = elementFromEdit(chart, edit);
  if (element?.type !== 'annotation' || !element.path) throw wrongTarget();
  if (edit.path === element.path && edit.op !== 'remove') throw wrongTarget();
  const field = edit.path.slice(element.path.length + 1);
  if (field === 'id') throw wrongTarget();
  if (edit.expect?.id !== undefined && edit.expect.id !== id)
    throw new OperationRefusedError('Annotation id changed; discard the stale edit.');
  const bound = { ...edit, expect: { ...edit.expect, id } };
  return edit.op !== 'remove' && ANCHOR_KEYS.includes(field)
    ? {
        ...bound,
        value: canvasAnchor(chart, field.startsWith('x') ? 'x' : 'y', edit.value, edit.path),
      }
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
    const path = transaction.ops[0].path;
    const breakpoint = annotationBreakpoint(path);
    const source = annotationEditChart(chart, path);
    if (breakpoint && !source.annotations) throw wrongTarget();
    if (transaction.ops.some((edit) => annotationBreakpoint(edit.path) !== breakpoint))
      throw wrongTarget();
    const matches = source.annotations?.filter(({ id }) => id === target.id).length ?? 0;
    if (transaction.ops.some(({ path }) => appendsAnnotation(path))) {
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
      throw new OperationRefusedError('A line needs a position on the chart.');
    case 'range':
      if (
        (note.x1 !== undefined || note.y1 !== undefined) &&
        isAnchorPair(note.x1, note.x2) &&
        isAnchorPair(note.y1, note.y2)
      )
        return;
      throw new OperationRefusedError('A range needs a start and an end.');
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
    const note = annotationEditChart(edited, transaction.ops[0].path).annotations?.find(
      ({ id }) => id === target.id,
    );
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
