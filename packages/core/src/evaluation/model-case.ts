/** Parses model evaluation cases and compares their resulting projects. */
import { messageOf } from '../errors';
import { parseProject, type StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { checkPointers, type EvaluationResult, firstDifference, jsonValue } from './run';

const JSON_POINTER = /^(?:\/(?:[^~/]|~[01])*)*$/;
const TAGS = ['type', 'settings', 'annotation', 'reshape', 'text', 'compute', 'cannot'] as const;
type Tag = (typeof TAGS)[number];
type Expectation =
  | { pointers: Record<string, unknown>; alsoChanges?: string[] }
  | { project: string }
  | { unchanged: true };

/** An author request, its starting fixture, and the expected project outcome. */
export interface ModelEvaluationCase {
  name: string;
  project: string;
  request: string;
  selected?: string;
  expect: Expectation;
  tags: Tag[];
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isTag(value: unknown): value is Tag {
  return TAGS.some((tag) => tag === value);
}

function parseExpectation(value: unknown, name: string): Expectation {
  if (!isPlainObject(value)) throw new Error(`${name}: expect must be an object.`);
  const keys = ['pointers', 'project', 'unchanged'].filter((key) => Object.hasOwn(value, key));
  if (keys.length !== 1) throw new Error(`${name}: expect must have exactly one expectation kind.`);
  if (
    keys[0] === 'pointers' &&
    isPlainObject(value.pointers) &&
    Object.keys(value.pointers).length
  ) {
    for (const pointer of Object.keys(value.pointers)) {
      if (!JSON_POINTER.test(pointer))
        throw new Error(`${name}: expect.pointers has invalid JSON pointer "${pointer}".`);
    }
    const { alsoChanges } = value;
    if (alsoChanges === undefined) return { pointers: value.pointers };
    if (
      !Array.isArray(alsoChanges) ||
      !alsoChanges.every((path) => nonempty(path) && JSON_POINTER.test(path))
    )
      throw new Error(`${name}: expect.alsoChanges must list JSON pointers.`);
    return { pointers: value.pointers, alsoChanges };
  }
  if (keys[0] === 'project' && nonempty(value.project)) return { project: value.project };
  if (keys[0] === 'unchanged' && value.unchanged === true) return { unchanged: true };
  throw new Error(`${name}: expect.${keys[0]} is invalid.`);
}

/**
 * Validates an unknown model case.
 * @throws {Error} When a field is missing or invalid, naming the case and field.
 */
export function parseModelCase(input: unknown): ModelEvaluationCase {
  if (!isPlainObject(input) || !nonempty(input.name))
    throw new Error('Model case: name must be a non-empty string.');
  const { name } = input;
  if (!nonempty(input.project))
    throw new Error(`${name}: project must be a non-empty fixture name.`);
  if (!nonempty(input.request)) throw new Error(`${name}: request must be a non-empty string.`);
  if (input.selected !== undefined && !nonempty(input.selected))
    throw new Error(`${name}: selected must be a non-empty string.`);
  if (!Array.isArray(input.tags) || !input.tags.length || !input.tags.every(isTag))
    throw new Error(`${name}: tags must contain known tags.`);
  const tags = input.tags;
  const expectation = parseExpectation(input.expect, name);
  if (tags.includes('cannot') && !('unchanged' in expectation))
    throw new Error(`${name}: expect for cannot must be unchanged.`);
  return {
    name,
    project: input.project,
    request: input.request,
    ...(input.selected === undefined ? {} : { selected: input.selected }),
    expect: expectation,
    tags,
  };
}

/**
 * Compares the outcome against an expectation, loading expected project fixtures as needed.
 * Pointers into ids assume the runner's fixed context: newId yields id-1, id-2, and so on,
 * and now yields 0, as in runEvaluationCase.
 */
export function checkModelCase(
  after: StudioProject,
  before: StudioProject,
  expectation: Expectation,
  load: (file: string) => string,
  caseName: string,
): EvaluationResult {
  if ('pointers' in expectation) {
    const checked = checkPointers(after, expectation.pointers, caseName);
    if (!checked.pass) return checked;
    const paths = new Set([
      ...Object.keys(expectation.pointers),
      ...(expectation.alsoChanges ?? []),
    ]);
    return firstDifference(jsonValue(before), jsonValue(after), '', paths) ?? checked;
  }
  if ('unchanged' in expectation)
    return firstDifference(jsonValue(before), jsonValue(after), '') ?? { pass: true };
  try {
    const expected = parseProject(load(expectation.project));
    return firstDifference(jsonValue(expected), jsonValue(after), '') ?? { pass: true };
  } catch (cause) {
    return Object.defineProperty(
      {
        pass: false,
        message: `${caseName}: Could not read fixture "${expectation.project}". ${messageOf(cause)}`,
      },
      'cause',
      { value: cause },
    );
  }
}
