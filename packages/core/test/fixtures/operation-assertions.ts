import { expect } from 'vitest';
import { applyOperation } from '../../src/operations/apply';
import type {
  OperationCall,
  OperationContext,
  OperationName,
  OperationResult,
} from '../../src/operations/types';
import type { StudioProject } from '../../src/project';

/** Applies a single operation with deterministic time and a recognizable allocated id. */
export function run(project: StudioProject, name: OperationName, input: unknown) {
  const context: OperationContext = { now: () => 0, newId: () => 'phase-3-id' };
  return applyOperation(project, { name, input }, context);
}

/** The applied result, or a thrown error naming the refusal's reason, message and the operation when given. */
export function okResult(
  result: OperationResult,
  name?: string,
): Extract<OperationResult, { ok: true }> {
  if (result.ok) return result;
  const subject = name ? `${name} was refused` : 'The operation was refused';
  throw new Error(`${subject} (${result.reason}): ${result.message}`);
}

/**
 * Applies one operation and returns the applied result, throwing when it is refused. `context`
 * overrides the deterministic defaults (time 0, id 'phase-3-id'), for example to load a geography.
 */
export function applyOk(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  context: Partial<OperationContext> = {},
): Extract<OperationResult, { ok: true }> {
  const full: OperationContext = { now: () => 0, newId: () => 'phase-3-id', ...context };
  return okResult(applyOperation(project, { name, input }, full), name);
}

/** Checks the exact operation result, including the undo label and the full project. */
export function expectEdit(
  project: StudioProject,
  call: OperationCall,
  next: StudioProject,
  label: string,
): void {
  const result = applyOk(project, call.name, call.input);
  expect(result).toEqual({ ok: true, project: next, label });
}

/** Checks that malformed input is rejected during parsing and the error names the field. */
export function expectBadInput(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  field?: string,
): void {
  const result = run(project, name, input);
  expect(result).toMatchObject({ ok: false, reason: 'input' });
  if (field) expect(result.ok === false && result.message).toContain(field);
}
