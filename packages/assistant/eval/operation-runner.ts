/** Applies headless evaluation edits and checks patched strings against the reply's figure source. */
import {
  type ComputeResult,
  computeRows,
  parseComputeInput,
} from '@openstudio/core/assistant/compute';
import { checkFigures } from '@openstudio/core/assistant/figures';
import { applyOperations } from '@openstudio/core/operations/apply';
import { type OperationCall, OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import type { ApplyOutcome } from '../src/loop';
import type { TurnEvent } from '../src/model-client';
import { patchSpec } from './patch-spec';
import type { ToolShape } from './tool-shapes';

type ToolCall = Extract<TurnEvent, { type: 'toolCall' }>;

function changedStrings(
  before: unknown,
  after: unknown,
  field = '',
): { field: string; text: string }[] {
  if (typeof after === 'string') return before === after ? [] : [{ field, text: after }];
  if (!Array.isArray(after) && !isPlainObject(after)) return [];
  return Object.entries(after).flatMap(([key, value]) =>
    changedStrings(
      isPlainObject(before) || Array.isArray(before)
        ? Object.getOwnPropertyDescriptor(before, key)?.value
        : undefined,
      value,
      key,
    ),
  );
}

function collectComputed(
  calls: readonly ToolCall[],
  project: StudioProject,
  computed: ComputeResult[],
): void {
  for (const call of calls) {
    if (call.name !== 'compute_rows') continue;
    try {
      const table = computeRows(project, parseComputeInput(call.input), { sendRows: true });
      // The loop owns its computed list. Replay pure reads at each patch boundary so same-turn calls use the same project.
      computed.push(table);
    } catch (cause) {
      if (!(cause instanceof OperationInputError)) throw cause;
      // The loop already returned this expected refusal as a compute_rows result.
    }
  }
}

function patchCall(
  project: StudioProject,
  input: unknown,
  computed: readonly ComputeResult[],
): OperationCall {
  const spec = patchSpec(project, input).spec;
  for (const { text, field } of changedStrings(project.spec, spec)) {
    const checked = checkFigures(
      text,
      { project, computed, proposed: { ...project, spec } },
      { operation: 'document.replaceSpec', field },
    );
    if (!checked.ok) throw new OperationInputError(checked.message);
  }
  return { name: 'document.replaceSpec', input: { spec } };
}

/**
 * Creates the deterministic headless writer and a stream observer for patch computations.
 * @throws {Error} Propagates unexpected operation or computation failures from apply.
 */
export function operationRunner(before: StudioProject, shape: ToolShape) {
  let project = before;
  let id = 0;
  const context = { newId: () => `id-${++id}`, now: () => 0 };
  const pending: ToolCall[] = [];
  const computed: ComputeResult[] = [];
  return {
    project: () => project,
    observe(event: TurnEvent) {
      if (shape === 'patch' && event.type === 'toolCall') pending.push(event);
    },
    apply(call: OperationCall): ApplyOutcome {
      try {
        if (shape === 'patch') {
          const boundary = pending.findIndex(
            (event) => event.name === 'patch_spec' && event.input === call.input,
          );
          collectComputed(pending.splice(0, boundary + 1), project, computed);
          call = patchCall(project, call.input, computed);
        }
        const applied = applyOperations(project, [call], context);
        if (!applied.ok) {
          if (applied.reason === 'unexpected')
            throw new Error(applied.message, { cause: applied.cause });
          return { ok: false, message: applied.message };
        }
        project = applied.project;
        return {
          ok: true,
          label: applied.label,
          ...(applied.notice === undefined ? {} : { notice: applied.notice }),
        };
      } catch (cause) {
        if (cause instanceof OperationInputError) return { ok: false, message: cause.message };
        throw cause;
      }
    },
  };
}
