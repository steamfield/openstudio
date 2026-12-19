/** A scripted render tool and a client whose turns can fail, for the reply loop's render tests. */
import { type ScriptedClient, scriptedClient } from '../test/scripted-client';
import type { HostTool, HostToolOutcome } from './loop';
import type { ProviderError, ToolDefinition, TurnEvent } from './model-client';

export const RENDER_DEFINITION: ToolDefinition = {
  name: 'render_chart',
  description: 'Draw the open chart as PNG, SVG or both.',
  input: {
    type: 'object',
    properties: { format: { type: 'string', enum: ['png', 'svg', 'both'] } },
    required: ['format'],
    additionalProperties: false,
  },
};

/** A small valid base64 string standing in for PNG bytes. */
export const PNG = 'iVBORw0KGgoAAAANSUhEUg==';

/** SVG markup fenced the way the host returns it. */
export const fencedSvg = (title: string): string =>
  `\`\`\`svg\n<svg xmlns="http://www.w3.org/2000/svg"><text>${title}</text></svg>\n\`\`\``;

/** A render tool whose runs answer with `render` and record each input. */
export function renderTool(
  render: (input: unknown, signal: AbortSignal) => HostToolOutcome | Promise<HostToolOutcome>,
): HostTool & { inputs: unknown[] } {
  const inputs: unknown[] = [];
  return {
    definition: RENDER_DEFINITION,
    inputs,
    async run(input, signal) {
      inputs.push(input);
      return render(input, signal);
    },
  };
}

/** A turn that streams `before`, then fails with `error`. */
export interface FailedTurn {
  before?: readonly TurnEvent[];
  error: ProviderError;
}

function isFailure(turn: readonly TurnEvent[] | FailedTurn): turn is FailedTurn {
  return 'error' in turn;
}

/** A scripted client whose script may hold failed turns; every request is recorded in order. */
export function failingClient(
  script: readonly (readonly TurnEvent[] | FailedTurn)[],
): ScriptedClient {
  const base = scriptedClient(script.flatMap((turn) => (isFailure(turn) ? [] : [turn])));
  let next = 0;
  return {
    ...base,
    async *streamTurn(request, signal) {
      const turn = script[next];
      next += 1;
      if (turn === undefined || !isFailure(turn)) {
        yield* base.streamTurn(request, signal);
        return;
      }
      base.requests.push({
        ...request,
        messages: [...request.messages],
        tools: [...request.tools],
      });
      yield* turn.before ?? [];
      throw turn.error;
    },
  };
}
