import { expect } from 'vitest';
import { applyOperation } from '../../core/operations/apply';
import type { OperationCall, OperationContext, OperationName } from '../../core/operations/types';
import type { StudioProject } from '../../core/project';

/** Applies a single operation with deterministic time and a recognizable allocated id. */
export function run(project: StudioProject, name: OperationName, input: unknown) {
  const context: OperationContext = { now: () => 0, newId: () => 'phase-3-id' };
  return applyOperation(project, { name, input }, context);
}

/** Checks the exact operation result, including the undo label and the full project. */
export function expectEdit(
  project: StudioProject,
  call: OperationCall,
  next: StudioProject,
  label: string,
): void {
  const result = run(project, call.name, call.input);
  if (!result.ok) throw new Error(result.message);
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
