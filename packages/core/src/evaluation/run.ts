/** Runs fixture-based evaluations against the project reader and operation registry. */

import { messageOf } from '../errors';
import { applyOperations } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import { parseProject, type StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { shippedData } from '../shipped-data';

/** A fixture and operation sequence with the refusal or output it should produce. */
export interface EvaluationCase {
  name: string;
  project: string;
  operations: readonly OperationCall[];
  expect: { refused: string } | { pointers: Record<string, unknown> } | { project: string };
}

/** A pass, the first differing pointer, or a failure message. */
export type EvaluationResult =
  | { pass: true }
  | { pass: false; pointer: string; expected: unknown; actual: unknown }
  | { pass: false; message: string };

type Difference = Extract<EvaluationResult, { pointer: string }>;
type EvaluationError = Extract<EvaluationResult, { message: string }>;

const EXPECTATION_KEYS = ['refused', 'pointers', 'project'] as const;

function caseShapeError(input: unknown): string | undefined {
  if (!isPlainObject(input) || typeof input.name !== 'string' || !input.name.trim())
    return 'Evaluation case: "name" must be a non-empty string.';
  const { name, project, operations, expect: expectation } = input;
  if (typeof project !== 'string') return `${name}: "project" must be a string.`;
  if (!Array.isArray(operations)) return `${name}: "operations" must be an array.`;
  if (!isPlainObject(expectation)) return `${name}: "expect" must be an object.`;

  const keys = EXPECTATION_KEYS.filter((key) => Object.hasOwn(expectation, key));
  if (keys.length !== 1)
    return `${name}: "expect" must have exactly one of refused, pointers or project; found ${keys.join(', ') || 'none'}.`;

  const [key] = keys;
  const value = expectation[key];
  if (key === 'pointers') {
    if (!isPlainObject(value) || Object.keys(value).length === 0)
      return `${name}: "expect.pointers" must be an object with at least one entry.`;
  } else if (typeof value !== 'string') {
    return `${name}: "expect.${key}" must be a string.`;
  }
}

function evaluationFailure(message: string, cause?: unknown): EvaluationError {
  const failure: EvaluationError = { pass: false, message };
  return cause === undefined ? failure : Object.defineProperty(failure, 'cause', { value: cause });
}

function readFixture(
  file: string,
  load: (file: string) => string,
  caseName: string,
): { project: StudioProject } | { failure: EvaluationError } {
  try {
    return { project: parseProject(load(file)) };
  } catch (cause) {
    const detail = messageOf(cause);
    return {
      failure: evaluationFailure(`${caseName}: Could not read fixture "${file}". ${detail}`, cause),
    };
  }
}

function ownValue(value: unknown, key: string): unknown {
  if (Array.isArray(value) || isPlainObject(value))
    return Object.getOwnPropertyDescriptor(value, key)?.value;
}

/** Converts a value to its JSON representation for comparison. */
export function jsonValue(value: unknown): unknown {
  const text = JSON.stringify(value);
  return text === undefined ? undefined : JSON.parse(text);
}

/** Returns the first JSON difference at or below the given pointer. */
export function firstDifference(
  expected: unknown,
  actual: unknown,
  pointer: string,
  allowed?: ReadonlySet<string>,
): Difference | null {
  if (Object.is(expected, actual) || allowed?.has(pointer)) return null;
  // A listed child can introduce a container. Still check every unlisted sibling.
  if (
    allowed &&
    expected === undefined &&
    (Array.isArray(actual) || isPlainObject(actual)) &&
    Object.keys(actual).length
  )
    return firstDifference(Array.isArray(actual) ? [] : {}, actual, pointer, allowed);
  const bothArrays = Array.isArray(expected) && Array.isArray(actual);
  const bothObjects = isPlainObject(expected) && isPlainObject(actual);
  if (!bothArrays && !bothObjects) return { pass: false, pointer, expected, actual };

  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of keys) {
    const childPointer = `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
    const expectedValue = ownValue(expected, key);
    const actualValue = ownValue(actual, key);
    if (!allowed && Object.hasOwn(expected, key) !== Object.hasOwn(actual, key))
      return { pass: false, pointer: childPointer, expected: expectedValue, actual: actualValue };
    const difference = firstDifference(expectedValue, actualValue, childPointer, allowed);
    if (difference) return difference;
  }
  return null;
}

const SHIPPED_DATA = 'shippedData';
const JSON_POINTER = /^(?:\/(?:[^~/]|~[01])*)*$/;
const ARRAY_INDEX = /^(?:0|[1-9][0-9]*)$/;

function atPointer(project: StudioProject, pointer: string): unknown {
  if (pointer === '') return project;
  const segments = pointer.slice(1).split('/');
  const usesProjection = segments[0] === SHIPPED_DATA;
  let value: unknown = usesProjection ? shippedData(project) : project;
  for (const segment of usesProjection ? segments.slice(1) : segments) {
    const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (Array.isArray(value) && !ARRAY_INDEX.test(key)) return undefined;
    value = ownValue(value, key);
  }
  return value;
}

/** Checks JSON pointer expectations against a project. */
export function checkPointers(
  project: StudioProject,
  pointers: Record<string, unknown>,
  caseName: string,
): EvaluationResult {
  for (const [pointer, expected] of Object.entries(pointers)) {
    if (!JSON_POINTER.test(pointer))
      return { pass: false, message: `${caseName}: "${pointer}" is not a JSON pointer.` };
    const difference = firstDifference(
      jsonValue(expected),
      jsonValue(atPointer(project, pointer)),
      pointer,
    );
    if (difference) return difference;
  }
  return { pass: true };
}

/**
 * Evaluates operations against a project, a set of JSON pointers, or an expected refusal.
 * Pointer and expected-project values are compared as JSON.
 */
export function runEvaluationCase(
  input: unknown,
  load: (file: string) => string,
): EvaluationResult {
  const shapeError = caseShapeError(input);
  if (shapeError) return evaluationFailure(shapeError);

  const { name, project: file, operations, expect: expectation } = input as EvaluationCase;
  const fixture = readFixture(file, load, name);
  if ('failure' in fixture) return fixture.failure;

  const { project } = fixture;
  const original = 'refused' in expectation ? structuredClone(project) : project;
  let id = 0;
  const applied = applyOperations(project, operations, {
    newId: () => `id-${++id}`,
    now: () => 0,
  });

  if ('refused' in expectation) {
    if (applied.ok)
      return evaluationFailure(
        `${name}: Expected refusal "${expectation.refused}", but the operations succeeded ("${applied.label}").`,
      );
    if (applied.reason !== 'refused' || applied.message !== expectation.refused) {
      return evaluationFailure(
        `${name}: Expected refusal "${expectation.refused}", got ${applied.reason} "${applied.message}".`,
        applied.cause,
      );
    }
    return firstDifference(original, project, '') ?? { pass: true };
  }

  if (!applied.ok)
    return evaluationFailure(
      `${name}: Expected the operations to succeed, got ${applied.reason} "${applied.message}".`,
      applied.cause,
    );
  if ('pointers' in expectation) return checkPointers(applied.project, expectation.pointers, name);

  const expected = readFixture(expectation.project, load, name);
  if ('failure' in expected) return expected.failure;
  return (
    firstDifference(jsonValue(expected.project), jsonValue(applied.project), '') ?? { pass: true }
  );
}
