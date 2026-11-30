/** Applies Publish check fixes and sets the published-data policy. */

import type { EditOp, SpecPatch } from '@opendata-ai/openchart-core';
import { applySpecPatch } from '@opendata-ai/openchart-engine';
import { updateSpec } from '../project';
import { isPlainObject, isPlainObjectList, isStringList } from '../project-format/fields';
import { columnPhrase } from '../shipped-data';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { callInput, defineOperation, readColumnNames } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

const STALE_FIX_MESSAGE = 'The document changed. Close this preview and run the review again.';
const PATCH_POINTER = /^\/(?:[^~]|~[01])*$/;
const UNSAFE_POINTER_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

function isPatchChange(
  change: Record<string, unknown>,
): change is Record<string, unknown> & EditOp {
  const { op, path, expect } = change;
  return (
    typeof path === 'string' &&
    PATCH_POINTER.test(path) &&
    !path.split('/').some((segment) => UNSAFE_POINTER_SEGMENTS.has(segment)) &&
    (op === 'remove' || ((op === 'set' || op === 'add') && Object.hasOwn(change, 'value'))) &&
    (expect === undefined ||
      (isPlainObject(expect) &&
        [expect.id, expect.type, expect.text].every(
          (part) => part === undefined || typeof part === 'string',
        )))
  );
}

/** Reads the engine patch sent by the Checks control.
 * @throws {OperationInputError} When `patch` lacks a label, precondition, or valid changes.
 */
function readPatch(input: unknown): SpecPatch {
  const patch = isPlainObject(input) ? input.patch : undefined;
  if (
    !isPlainObject(patch) ||
    typeof patch.label !== 'string' ||
    typeof patch.precondition !== 'string' ||
    !isPlainObjectList(patch.changes) ||
    !patch.changes.every(isPatchChange)
  )
    throw new OperationInputError(
      '“patch” must contain a label, a precondition, and valid changes.',
    );
  return { label: patch.label, precondition: patch.precondition, changes: patch.changes };
}

/** Returns the candidate spec for both the fix preview and the confirmed operation.
 * @throws {OperationRefusedError} When the patch cannot be applied to the current supported spec.
 */
export function applyPublishFix(spec: SupportedSpec, patch: SpecPatch): SupportedSpec {
  if (JSON.stringify(spec) !== patch.precondition)
    throw new OperationRefusedError(STALE_FIX_MESSAGE);
  let next: ReturnType<typeof applySpecPatch>['spec'];
  try {
    next = applySpecPatch(spec, patch).spec;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'This check fix could not be applied.';
    throw new OperationRefusedError(message, { cause });
  }
  if (!isSupported(next)) throw new OperationRefusedError('Choose a chart, map, or table.');
  if (patch.changes.some(({ path }) => path === '/data' || path.startsWith('/data/')))
    throw new OperationRefusedError(
      'A check fix cannot edit prepared rows. Edit the source in Data.',
    );
  return next;
}

/** "the Year and Rate columns", or "no columns", for labels. */
function namedColumns(columns: readonly string[]): string {
  return columns.length ? `the ${columnPhrase(columns)}` : 'no columns';
}

/** Every operation in this area, in the order the registry lists them. */
export const publishOperations = [
  defineOperation({
    name: 'publish.applyFix',
    callInput: callInput<{ patch: SpecPatch }>(),
    parse: readPatch,
    label: (patch) => patch.label,
    run: (project, patch) => updateSpec(project, applyPublishFix(project.spec, patch)),
  }),
  defineOperation({
    name: 'published.setColumns',
    callInput: callInput<{ columns: 'chart' | string[] }>(),
    parse(input) {
      const columns = isPlainObject(input) ? input.columns : undefined;
      if (columns === 'chart') return columns;
      if (isStringList(columns)) return [...columns];
      throw new OperationInputError('“columns” must be “chart” or a list of column names.');
    },
    label: (columns) =>
      columns === 'chart'
        ? 'Publish the columns the chart reads'
        : `Publish ${namedColumns(columns)}`,
    run: (project, columns) => ({
      ...project,
      published: { ...project.published, columns },
    }),
  }),
  defineOperation({
    name: 'published.setGetTheData',
    callInput: callInput<{ columns: string[] }>(),
    parse: (input) => readColumnNames(input, 'columns'),
    label: (columns) => `Offer ${namedColumns(columns)} in Get the data`,
    run: (project, getTheData) => ({
      ...project,
      published: { columns: 'chart', ...project.published, getTheData },
    }),
  }),
] as const satisfies readonly AnyOperationDef[];
