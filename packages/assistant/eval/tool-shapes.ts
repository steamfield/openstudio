/** Presents area tools to providers while keeping the reply loop's operation interface. */
import type { AssistantTool } from '@openstudio/core/assistant/tools';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import type { ModelClient, ToolDefinition, TurnEvent } from '../src/model-client';

/** Tool presentations compared by the model evaluation. */
export type ToolShape = 'named' | 'area' | 'patch';

/** Supported evaluation tool presentations, in CLI help order. */
export const TOOL_SHAPES: readonly ToolShape[] = ['named', 'area', 'patch'];

function areaOf(tool: AssistantTool): string {
  return tool.operation.split('.')[0];
}

function areaTools(tools: readonly AssistantTool[]): ToolDefinition[] {
  const areas = [...new Set(tools.map(areaOf))];
  return areas.map((area) => {
    const members = tools.filter((tool) => areaOf(tool) === area);
    return {
      name: area,
      description: members.map((tool) => `${tool.operation}: ${tool.description}`).join('\n'),
      input: {
        type: 'object',
        properties: {
          operation: { type: 'string', enum: members.map((tool) => tool.operation) },
          input: { anyOf: members.map((tool) => tool.input) },
        },
        required: ['operation', 'input'],
        additionalProperties: false,
      },
    };
  });
}

function namedCall(event: TurnEvent, tools: readonly AssistantTool[]): TurnEvent {
  if (event.type !== 'toolCall' || !isPlainObject(event.input)) return event;
  const { operation, input } = event.input;
  const tool = tools.find((tool) => tool.operation === operation && areaOf(tool) === event.name);
  return tool ? { ...event, name: tool.name, input } : event;
}

/**
 * Binds a model and translates area calls and their result names around the real loop.
 * Native assistant messages stay untouched for provider replay.
 * @throws {Error} Propagates client failures during streaming or message construction.
 */
export function shapeClient(
  client: ModelClient,
  tools: readonly AssistantTool[],
  shape: ToolShape,
  model: string,
): ModelClient {
  const originalNames = new Map<string, string>();
  return {
    provider: client.provider,
    checkKey: (signal) => client.checkKey(signal),
    listModels: (signal) => client.listModels(signal),
    userMessage: (text) => client.userMessage(text),
    toolResults: (replies) =>
      client.toolResults(
        replies.map((reply) => ({
          ...reply,
          name: originalNames.get(reply.id) ?? reply.name,
        })),
      ),
    async *streamTurn(request, signal) {
      const auxiliary = request.tools.filter(
        (tool) => !tools.some(({ name }) => name === tool.name),
      );
      const definitions = shape === 'area' ? [...areaTools(tools), ...auxiliary] : request.tools;
      for await (const event of client.streamTurn(
        { ...request, model, tools: definitions },
        signal,
      )) {
        if (event.type === 'toolCall') originalNames.set(event.id, event.name);
        yield shape === 'area' ? namedCall(event, tools) : event;
      }
    },
  };
}
