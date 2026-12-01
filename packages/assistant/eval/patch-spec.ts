/** Applies an evaluation-only batch of JSON pointer assignments to a cloned spec. */
import { validateSpec } from '@opendata-ai/openchart-engine';
import type { AssistantTool } from '@openstudio/core/assistant/tools';
import { messageOf } from '@openstudio/core/errors';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { isSupported } from '@openstudio/core/spec-kind';

/** Raw spec tool used only as the evaluation's patch baseline. */
export const PATCH_TOOL: AssistantTool = {
  name: 'patch_spec',
  operation: 'document.replaceSpec',
  description:
    'Assign values at JSON pointers relative to the visualization spec. Use an empty pointer to replace the spec, or /annotations/- to append. The batch is atomic.',
  input: {
    type: 'object',
    properties: {
      patches: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: { pointer: { type: 'string' }, value: {} },
          required: ['pointer', 'value'],
          additionalProperties: false,
        },
      },
    },
    required: ['patches'],
    additionalProperties: false,
  },
};

function pointerParts(pointer: unknown): string[] {
  if (typeof pointer !== 'string' || !/^(?:\/(?:[^~/]|~[01])*)*$/.test(pointer))
    throw new OperationInputError('pointer must be a JSON pointer relative to the spec.');
  const parts =
    pointer === ''
      ? []
      : pointer
          .slice(1)
          .split('/')
          .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (parts.some((part) => ['__proto__', 'prototype', 'constructor'].includes(part)))
    throw new OperationInputError('pointer must not name prototype properties.');
  return parts;
}

function assignPointer(spec: unknown, pointer: unknown, value: unknown): unknown {
  const parts = pointerParts(pointer);
  if (!parts.length) return structuredClone(value);
  let parent = spec;
  for (const part of parts.slice(0, -1)) {
    if ((!isPlainObject(parent) && !Array.isArray(parent)) || !Object.hasOwn(parent, part))
      throw new OperationInputError(`no ${JSON.stringify(part)} in the spec.`);
    parent = Object.getOwnPropertyDescriptor(parent, part)?.value;
  }
  const key = parts[parts.length - 1];
  if (Array.isArray(parent)) {
    const index = key === '-' ? parent.length : /^(0|[1-9][0-9]*)$/.test(key) ? Number(key) : -1;
    if (index < 0 || index > parent.length)
      throw new OperationInputError('pointer array index must name an item or the next position.');
    parent[index] = structuredClone(value);
  } else if (isPlainObject(parent)) {
    parent[key] = structuredClone(value);
  } else {
    throw new OperationInputError('pointer must name an object property or array item.');
  }
  return spec;
}

function atPatch<T>(index: number, patch: unknown, assign: () => T): T {
  try {
    return assign();
  } catch (cause) {
    if (!(cause instanceof OperationInputError)) throw cause;
    const pointer = isPlainObject(patch) ? JSON.stringify(patch.pointer) : 'undefined';
    throw new OperationInputError(`patches[${index}].pointer ${pointer}: ${messageOf(cause)}`, {
      cause,
    });
  }
}

function assignPatch(spec: unknown, patch: unknown): unknown {
  if (
    !isPlainObject(patch) ||
    !Object.hasOwn(patch, 'value') ||
    Object.keys(patch).some((key) => key !== 'pointer' && key !== 'value')
  )
    throw new OperationInputError('Each patch must contain only pointer and value.');
  return assignPointer(spec, patch.pointer, patch.value);
}

/**
 * Builds a validated candidate without committing it; the runner writes it through `document.replaceSpec`.
 * @throws {OperationInputError} When patches, pointers or the resulting spec are invalid, naming the patch.
 * @throws {Error} Propagates unexpected cloning or validator failures.
 */
export function patchSpec(project: StudioProject, input: unknown): StudioProject {
  if (
    !isPlainObject(input) ||
    Object.keys(input).some((key) => key !== 'patches') ||
    !Array.isArray(input.patches) ||
    !input.patches.length
  )
    throw new OperationInputError('patches must be a non-empty array of { pointer, value }.');
  let spec: unknown = structuredClone(project.spec);
  for (const [index, patch] of input.patches.entries())
    spec = atPatch(index, patch, () => assignPatch(spec, patch));
  const validation = validateSpec(spec);
  const invalidPath = validation.errors[0]?.path;
  const index = input.patches.findLastIndex(
    (patch) =>
      isPlainObject(patch) &&
      typeof patch.pointer === 'string' &&
      (invalidPath === patch.pointer || invalidPath?.startsWith(`${patch.pointer}/`)),
  );
  return atPatch(
    index < 0 ? input.patches.length - 1 : index,
    input.patches[index < 0 ? input.patches.length - 1 : index],
    () => {
      if (!validation.valid)
        throw new OperationInputError(validation.errors.map((error) => error.message).join('\n'));
      if (!validation.normalized || !isSupported(validation.normalized))
        throw new OperationInputError('patches must produce a chart, table, or map.');
      return { ...project, spec: validation.normalized };
    },
  );
}
