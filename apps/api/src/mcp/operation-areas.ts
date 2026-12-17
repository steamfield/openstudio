/** Operation discovery uses the same public registry as agent edits. */
import { type AssistantTool, assistantTools } from '@openstudio/core/assistant/tools';
import { agentInput } from './results';

/** The area of an operation name: the part before its first dot (`text` for `text.set`). */
function areaOf(operation: string): string {
  return operation.split('.')[0];
}

/** The exposed operations in an area, or all of them when no area is given. */
export function operationsIn(area?: string): AssistantTool[] {
  return assistantTools().filter((tool) => area === undefined || areaOf(tool.operation) === area);
}

/** The distinct areas of the operations agents may call, in registry order.
 * @throws {Error} When the registry has no agent operations.
 */
export function operationAreas(): [string, ...string[]] {
  const [first, ...rest] = [...new Set(assistantTools().map((tool) => areaOf(tool.operation)))];
  if (first === undefined) throw new Error('No operations are exposed to agents.');
  return [first, ...rest];
}

/** The refusal for an area outside the exposed set, with the requested name cut to 80 characters. */
export function unknownAreaMessage(area: unknown): string {
  const problem =
    typeof area === 'string'
      ? `No operations in area “${agentInput(area)}”.`
      : 'Choose an area by name.';
  return `${problem} Areas: ${operationAreas().join(', ')}.`;
}
