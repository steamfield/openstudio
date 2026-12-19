/**
 * Composes the native tool-result messages for one turn that may carry render output: the full
 * copy only the next request sees, the receipt copy the history keeps, and the text-only copy a
 * model that refuses image input is retried with.
 */

import type { ModelClient, NativeMessage, ToolResult } from './model-client';
import { fitRenderResults } from './render-budget';
import { hasImages, isRenderSuccess, receiptResults, textOnlyResults } from './render-results';

/** A turn's tool-result messages; `next` and `textOnly` are set only when render output is in it. */
export interface ToolTurnMessages {
  /** What the history keeps and every later request sends. */
  kept: NativeMessage;
  /** What the next request sends in place of `kept`. */
  next?: NativeMessage;
  /** The same pair without images, for retrying the next request if the model refuses them. */
  textOnly?: { kept: NativeMessage; next: NativeMessage };
}

/** What `toolTurnMessages` needs to know about the reply. */
export interface ToolTurnContext {
  client: Pick<ModelClient, 'toolResults'>;
  /** The render tool's name, or undefined when the reply offers none. */
  renderTool: string | undefined;
  /** Bytes of the next request if it ended with `message`. */
  measure(message: NativeMessage): number;
  limit: number;
  /** The model already refused image input in this reply, so no PNG is sent again. */
  imagesRefused: boolean;
  /** Allow the model to request an omitted rendering separately. */
  onOmitted(index: number): void;
}

/**
 * Builds the turn's messages, refusing render results that would push the next request past
 * `limit` and, once the model refused images, turning each PNG into a request for SVG.
 */
export function toolTurnMessages(
  results: readonly ToolResult[],
  context: ToolTurnContext,
): ToolTurnMessages {
  const tool = context.renderTool;
  if (tool === undefined || !results.some((result) => isRenderSuccess(result, tool))) {
    return { kept: context.client.toolResults(results) };
  }
  const allowed = context.imagesRefused ? textOnlyResults(results, tool) : results;
  const fitted = fitRenderResults(
    allowed,
    tool,
    (candidate) => context.measure(context.client.toolResults(candidate)),
    context.limit,
  );
  // Only release the repeat guard for output displaced by another successful rendering.
  if (fitted.some((result) => isRenderSuccess(result, tool))) {
    for (const [index, result] of allowed.entries()) {
      if (isRenderSuccess(result, tool) && fitted[index].isError) context.onOmitted(index);
    }
  }
  return {
    kept: context.client.toolResults(receiptResults(fitted, tool)),
    next: context.client.toolResults(fitted),
    ...(hasImages(fitted) ? { textOnly: textOnlyPair(fitted, tool, context.client) } : {}),
  };
}

function textOnlyPair(
  results: readonly ToolResult[],
  tool: string,
  client: ToolTurnContext['client'],
): { kept: NativeMessage; next: NativeMessage } {
  const textOnly = textOnlyResults(results, tool);
  return {
    kept: client.toolResults(receiptResults(textOnly, tool)),
    next: client.toolResults(textOnly),
  };
}
