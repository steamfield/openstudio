/** The list_operations tool: a short index of every operation, or full entries by area or name. */
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { AssistantTool } from '@openstudio/core/assistant/tools';
import { readOptional, readString, readStringList } from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import { operationAreas, operationsIn, unknownAreaMessage } from './operation-areas';
import { agentInput, operationFailure, textResult } from './results';
import type { ToolContext } from './run';

const HOW_TO_GET_INPUTS =
  'For inputs, call list_operations with names, such as {"names":["text.set"]}, or with one area, such as {"area":"text"}.';

function firstSentence(description: string): string {
  return description.split(/(?<=[.!?])\s+/, 1)[0];
}

/** Every operation's name and purpose under its area, then how to get inputs. */
function operationIndex(): string {
  const sections = operationAreas().map((area) =>
    [
      area,
      ...operationsIn(area).map(
        ({ operation, description }) => `- ${operation}: ${firstSentence(description)}`,
      ),
    ].join('\n'),
  );
  return [...sections, HOW_TO_GET_INPUTS].join('\n\n');
}

/** Operations as an agent reads them, with their full descriptions and input schemas. */
function fullEntries(tools: readonly AssistantTool[]): string {
  return JSON.stringify(
    tools.map(({ operation, description, input }) => ({
      name: operation,
      description,
      inputSchema: input,
    })),
  );
}

/** @throws {OperationInputError} When the area is not one agents can use. */
function operationsInArea(area: string): AssistantTool[] {
  const tools = operationsIn(area);
  if (!tools.length) throw new OperationInputError(unknownAreaMessage(area));
  return tools;
}

/**
 * The named operations in the order asked.
 * @throws {OperationInputError} When the list is empty or names an operation agents cannot use.
 */
function operationsNamed(names: readonly string[]): AssistantTool[] {
  if (!names.length)
    throw new OperationInputError('“names” must list at least one operation, such as text.set.');
  const tools = operationsIn();
  return names.map((name) => {
    const tool = tools.find(({ operation }) => operation === name);
    if (tool) return tool;
    throw new OperationInputError(
      `“${agentInput(name)}” is not an operation agents can use. Call list_operations with no arguments for the names.`,
    );
  });
}

/** Lists the exposed operations: the index, or the full entries of one area or of given names. */
export async function listOperations(
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  try {
    const area = readOptional(input, 'area', readString);
    const names = readOptional(input, 'names', readStringList);
    if (area !== undefined && names !== undefined)
      throw new OperationInputError('Send area or names, not both.');
    if (area !== undefined) return textResult(fullEntries(operationsInArea(area)));
    if (names !== undefined) return textResult(fullEntries(operationsNamed(names)));
    return textResult(operationIndex());
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}
