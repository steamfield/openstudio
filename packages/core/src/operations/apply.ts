import { validateSpec } from '@opendata-ai/openchart-engine';
import { CompositionError } from '../composition';
import { sameJson } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { type StudioProject, serializeProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { checkSocialLayouts } from '../project-format/social-references';
import { pointNoteReminder } from '../sequence';
import { isSupported } from '../spec-kind';
import { totalSelectionNotice } from '../table/total-selection';
import { checkSavedFilters } from './recipe-filter';
import { operations } from './registry';
import { checkSocialChange } from './social-guard';
import {
  type NoticedProject,
  type OperationCall,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
  type OperationResult,
} from './types';

/**
 * Running operations: lookup in the registry, input parsing, the pure run, and
 * the same validation a commit does (project size, supported type, the
 * engine's `validateSpec`). Never throws to a control; every failure is an
 * `{ ok: false }` result.
 */

const UNSUPPORTED_SPEC =
  'Studio supports charts, maps, and tables. Use the library for other visualization types.';

type OperationFailure = Extract<OperationResult, { ok: false }>;

/** The sentence shown for a failure that is a bug rather than a refusal. */
export const UNEXPECTED_FAILURE_MESSAGE =
  "That change didn't work. Your chart is unchanged. If it keeps failing, download the project, then reload.";

/** Whether `cause` is a refusal whose message is written for the author to read. */
function isExpectedRefusal(cause: unknown): cause is Error {
  return (
    cause instanceof OperationInputError ||
    cause instanceof OperationRefusedError ||
    cause instanceof ProjectFormatError ||
    cause instanceof ImportRefusedError ||
    cause instanceof CompositionError
  );
}

/**
 * The failure for a caught throw: an expected refusal keeps `reason` and its own
 * message; anything else is `unexpected` with a fixed sentence.
 */
function caughtFailure(reason: OperationFailure['reason'], cause: unknown): OperationFailure {
  const failure: OperationFailure = isExpectedRefusal(cause)
    ? { ok: false, reason, message: cause.message }
    : { ok: false, reason: 'unexpected', message: UNEXPECTED_FAILURE_MESSAGE };
  // Like Error.cause, the diagnostic stays available without becoming part of serialized output.
  return Object.defineProperty(failure, 'cause', { value: cause });
}

/** What `run` returned, split into the project and its notice; a project always has `format`. */
function ranProject(
  ran: StudioProject | NoticedProject,
): NoticedProject | { project: StudioProject } {
  return 'format' in ran ? { project: ran } : ran;
}

/**
 * `value` without keys set to undefined, at any depth, or the same object when it has none. Saving
 * drops those keys, and OpenChart refuses to add a note to a list that is set to undefined, so a
 * chart must not hold one until it is reopened. Rows and map boundaries are left alone.
 */
function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    const items = value.map(withoutUndefined);
    return items.every((item, i) => item === value[i]) ? value : (items as T);
  }
  if (!isPlainObject(value)) return value;
  let changed = false;
  const kept: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const next = key === 'data' || key === 'geo' ? item : withoutUndefined(item);
    changed ||= next !== item || next === undefined;
    if (next !== undefined) kept[key] = next;
  }
  return changed ? (kept as T) : value;
}

function validationFailure(project: StudioProject, before: StudioProject): OperationFailure | null {
  try {
    serializeProject(project);
    if (!isSupported(project.spec))
      return { ok: false, reason: 'invalid', message: UNSUPPORTED_SPEC };
    const validation = validateSpec(project.spec);
    if (validation.valid) {
      if (project.socialLayouts !== undefined)
        checkSocialLayouts(
          project.spec,
          project.socialLayouts,
          project.spec === before.spec ? before.socialLayouts : undefined,
        );
      return null;
    }
    return {
      ok: false,
      reason: 'invalid',
      message: validation.errors.map((error) => error.message).join('\n'),
    };
  } catch (cause) {
    return caughtFailure('invalid', cause);
  }
}

/**
 * The project after `call`, with the operation's label and its notice when the run gave one, or
 * why it did not apply:
 * `unknown` (no such operation), `input` (naming the field), `refused` (the
 * operation's sentence), `invalid` (the engine's messages joined, or the
 * project-size or unsupported-type message) or `unexpected` (a bug, with a
 * fixed sentence and the original error as `cause`). Never mutates `project`.
 * `labelBefore` names a continuing edit from the project at the start of its group.
 * Any operation other than `theme.apply` that changes `spec.theme` drops `theme.ref`.
 * A `social.*` operation may change only `socialLayouts`; any other operation that would lose a
 * saved size choice is `refused` with a `SocialLossError` as `cause`, and the saved size layouts
 * of every result are checked like a saved project's.
 * @throws Never.
 */
export function applyOperation(
  project: StudioProject,
  call: OperationCall,
  context: OperationContext,
  labelBefore: StudioProject = project,
): OperationResult {
  const { name, input } = call;
  if (!Object.hasOwn(operations, name))
    return { ok: false, reason: 'unknown', message: `There is no operation named “${name}”.` };

  const operation = operations[name];
  try {
    const parsed = operation.parse(input);
    let ran = ranProject(operation.run(project, parsed, context));
    // An edit that changed nothing returns the same chart, which is how callers know to skip it.
    if (ran.project.spec !== project.spec) {
      const spec = withoutUndefined(ran.project.spec);
      if (spec !== ran.project.spec) ran = { ...ran, project: { ...ran.project, spec } };
    }
    checkSavedFilters(ran.project);
    checkSocialChange(name, project, ran.project);
    if (
      name !== 'theme.apply' &&
      !sameJson(project.spec.theme, ran.project.spec.theme) &&
      ran.project.theme
    ) {
      const { ref: _ref, ...theme } = ran.project.theme;
      ran.project = { ...ran.project, theme };
    }
    const warning = [
      pointNoteReminder(project, ran.project),
      name !== 'table.setTotalRow' && totalSelectionNotice(project, ran.project),
    ]
      .filter(Boolean)
      .join(' ');
    if (warning) {
      ran = {
        project: ran.project,
        notice: 'notice' in ran ? `${ran.notice} ${warning}` : warning,
      };
    }
    return (
      validationFailure(ran.project, project) ?? {
        ok: true,
        ...ran,
        label: operation.label(parsed, labelBefore, ran.project),
      }
    );
  } catch (cause) {
    return caughtFailure(cause instanceof OperationInputError ? 'input' : 'refused', cause);
  }
}

/**
 * The project after every call in order, as one change labelled `label` or the
 * first call's label, with the last notice any call gave; all or nothing, so the
 * first failure is the result and no partial project is returned. An empty list
 * leaves the project as it was and uses the given label or an empty string.
 */
export function applyOperations(
  project: StudioProject,
  calls: readonly OperationCall[],
  context: OperationContext,
  label?: string,
): OperationResult {
  let next = project;
  let notice: string | undefined;
  for (const call of calls) {
    const applied = applyOperation(next, call, context);
    if (!applied.ok) return applied;
    next = applied.project;
    label ??= applied.label;
    notice = applied.notice ?? notice;
  }
  return { ok: true, project: next, label: label ?? '', ...(notice !== undefined && { notice }) };
}
