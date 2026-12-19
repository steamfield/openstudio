/** Keeps the request that carries render output under the proxy's body ceiling. */

import type { ToolResult } from './model-client';
import { isRenderSuccess } from './render-results';

const MIB = 1024 * 1024;

/** The tool error a render result becomes when the next request would pass the ceiling. */
export function oversizeRenderMessage(tool: string, bytes: number, limit: number): string {
  const size = (bytes / MIB).toFixed(1);
  const ceiling = (limit / MIB).toFixed(0);
  return `${tool} output was not sent: with it the next request is ${size} MiB and the limit is ${ceiling} MiB. Ask for format "svg" or "png" alone, or render one target per turn.`;
}

/**
 * Refuses successful render results, the last first, until `measure` of the remaining results
 * fits `limit` bytes. Returns the results unchanged when they already fit, and stops refusing once
 * no render output is left, since the rest of the request is not this function's to shrink.
 */
export function fitRenderResults(
  results: readonly ToolResult[],
  tool: string,
  measure: (results: readonly ToolResult[]) => number,
  limit: number,
): ToolResult[] {
  const fitted = [...results];
  for (let index = fitted.length - 1; index >= 0; index -= 1) {
    const bytes = measure(fitted);
    if (bytes <= limit) return fitted;
    if (!isRenderSuccess(fitted[index], tool)) continue;
    const { id, name } = fitted[index];
    fitted[index] = { id, name, content: oversizeRenderMessage(tool, bytes, limit), isError: true };
  }
  return fitted;
}
