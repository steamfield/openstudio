/**
 * Lowers core JSON Schema 2020-12 tool schemas to the subset accepted by each provider target.
 */

import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import type { ToolDefinition } from './model-client';

/** Provider schema dialect supported by schema lowering. */
export type LoweringTarget = 'openai' | 'anthropic' | 'gemini';

/** Result of lowering a single tool schema for a provider target. */
export type Lowered = { ok: true; schema: Record<string, unknown> } | { ok: false; reason: string };

/**
 * Lowers one core `JsonSchema` to the subset accepted by `target`.
 * @throws {Error} Stub throws `'not implemented'` until lane 2/e implements lowering.
 */
export function lowerSchema(schema: JsonSchema, target: LoweringTarget): Lowered {
  void schema;
  void target;
  throw new Error('not implemented');
}

/**
 * Lowers a list of tool definitions for `target`, returning the lowered tools and any tools left out with reasons.
 *
 * Temporary scaffold stub: returns `tools` unchanged with `left: []` so adapter lanes can develop and test
 * before lane 2/e lands full schema lowering.
 * @throws {Error} Never in the pass-through stub.
 */
export function lowerTools(
  tools: readonly ToolDefinition[],
  target: LoweringTarget,
): { tools: ToolDefinition[]; left: { name: string; reason: string }[] } {
  void target;
  return { tools: [...tools], left: [] };
}
