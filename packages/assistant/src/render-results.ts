/**
 * Builds the copies of a turn's tool results that differ only in their render output: the receipt
 * the history keeps, and the text-only copy for a model that refuses image input.
 */

import type { ToolResult } from './model-client';

/** The sentence a render result's receipt carries in history and every later request. */
export function renderReceipt(tool: string): string {
  return `The rendered chart was shown on the turn after this call and is not kept. Call ${tool} again after a change to see the chart as it is then.`;
}

/** The tool error a PNG-bearing result becomes when the model can't take image input. */
export function imagesUnsupportedMessage(tool: string): string {
  return `This model can't take image input, so the PNG was not shown. Call ${tool} with format "svg" to read the chart as markup instead.`;
}

/** Whether `result` is a successful run of the render tool named `tool`. */
export function isRenderSuccess(result: ToolResult, tool: string): boolean {
  return result.name === tool && !result.isError;
}

/** Whether any result carries a PNG for native image input. */
export function hasImages(results: readonly ToolResult[]): boolean {
  return results.some((result) => result.pngBase64 !== undefined);
}

/** Drops a result's PNG field, keeping every other field as it was. */
function withoutPng({ pngBase64: _png, ...rest }: ToolResult): ToolResult {
  return rest;
}

/**
 * Replaces each successful render result's markup and image with the receipt. Other results, and
 * every id and order, stay as they were.
 */
export function receiptResults(results: readonly ToolResult[], tool: string): ToolResult[] {
  return results.map((result) =>
    isRenderSuccess(result, tool)
      ? { ...withoutPng(result), content: renderReceipt(tool) }
      : result,
  );
}

/**
 * Preserve the requested SVG for a text-only model. A PNG-only result needs another tool call.
 */
export function textOnlyResults(results: readonly ToolResult[], tool: string): ToolResult[] {
  return results.map((result) => {
    if (result.pngBase64 === undefined) return result;
    if (/^`{3,}svg\n<svg\b/m.test(result.content)) return withoutPng(result);
    return { ...withoutPng(result), content: imagesUnsupportedMessage(tool), isError: true };
  });
}
