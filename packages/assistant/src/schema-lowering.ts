/**
 * Lowers tool schemas for provider function declarations. Gemini's JSON Schema
 * subset supports type arrays, pattern, properties, required, additionalProperties,
 * items, minItems, maxItems, enum, anyOf, minimum, maximum, format and description.
 */
import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import type { ToolDefinition } from './model-client';

/** Provider schema dialect supported by schema lowering. */
export type LoweringTarget = 'openai' | 'anthropic' | 'gemini';

/** Result of lowering a single tool schema for a provider target. */
export type Lowered = { ok: true; schema: Record<string, unknown> } | { ok: false; reason: string };

const geminiKeywords = new Set([
  'type',
  'description',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'enum',
  'anyOf',
  'minimum',
  'maximum',
  'pattern',
  'format',
  'title',
]);

function flattenRoot(schema: JsonSchema): JsonSchema {
  const variants = schema.oneOf ?? schema.anyOf;
  if (!variants) return schema;
  const { oneOf: _oneOf, anyOf: _anyOf, ...base } = schema;
  const properties: Record<string, JsonSchema> = { ...base.properties };
  for (const variant of variants) {
    for (const [name, child] of Object.entries(variant.properties ?? {})) {
      if (base.properties?.[name]) continue;
      const previous = properties[name];
      properties[name] = previous ? { anyOf: [previous, child] } : child;
    }
  }
  const shared =
    variants[0]?.required?.filter((name) =>
      variants.every((variant) => variant.required?.includes(name)),
    ) ?? [];
  const required = [...new Set([...(base.required ?? []), ...shared])];
  return {
    ...base,
    type: 'object',
    description: [base.description, `Variants: ${JSON.stringify(variants)}`]
      .filter(Boolean)
      .join(' '),
    properties,
    ...(required.length ? { required } : {}),
  };
}

function lowerNode(schema: JsonSchema, target: LoweringTarget): Lowered {
  const lowered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (target === 'gemini' && (key === 'minLength' || key === 'maxLength')) continue;
    if (target === 'gemini' && (key === 'exclusiveMinimum' || key === 'exclusiveMaximum')) {
      if (!schema.description?.trim()) return { ok: false, reason: `${key} needs a description` };
      continue;
    }
    if (target === 'gemini' && key === 'const') {
      lowered.enum = [value];
      continue;
    }
    if (target === 'gemini' && key !== 'oneOf' && !geminiKeywords.has(key)) {
      if (!schema.description?.trim()) return { ok: false, reason: `${key} needs a description` };
      continue;
    }
    if (key === 'properties' && schema.properties) {
      const properties: Record<string, unknown> = {};
      for (const [name, child] of Object.entries(schema.properties)) {
        const result = lowerNode(child, target);
        if (!result.ok) return { ok: false, reason: `${name}: ${result.reason}` };
        properties[name] = result.schema;
      }
      lowered.properties = properties;
    } else if (key === 'items' && schema.items) {
      const result = lowerNode(schema.items, target);
      if (!result.ok) return result;
      lowered.items = result.schema;
    } else if (key === 'additionalProperties' && typeof schema.additionalProperties === 'object') {
      const result = lowerNode(schema.additionalProperties, target);
      if (!result.ok) return result;
      lowered.additionalProperties = result.schema;
    } else if ((key === 'oneOf' || key === 'anyOf') && Array.isArray(value)) {
      const variants = key === 'oneOf' ? schema.oneOf : schema.anyOf;
      const children: Record<string, unknown>[] = [];
      for (const child of variants ?? []) {
        const result = lowerNode(child, target);
        if (!result.ok) return result;
        children.push(result.schema);
      }
      lowered[target === 'gemini' && key === 'oneOf' ? 'anyOf' : key] = children;
    } else {
      lowered[key] = value;
    }
  }
  return { ok: true, schema: lowered };
}

/** Lowers one tool schema for a provider, reporting unsupported constraints. */
export function lowerSchema(schema: JsonSchema, target: LoweringTarget): Lowered {
  return lowerNode(flattenRoot(schema), target);
}

/** Lowers tool definitions and lists each tool whose schema cannot be represented. */
export function lowerTools(
  tools: readonly ToolDefinition[],
  target: LoweringTarget,
): { tools: ToolDefinition[]; left: { name: string; reason: string }[] } {
  const lowered: ToolDefinition[] = [];
  const left: { name: string; reason: string }[] = [];
  for (const tool of tools) {
    const result = lowerSchema(tool.input, target);
    if (result.ok) lowered.push({ ...tool, input: result.schema });
    else left.push({ name: tool.name, reason: result.reason });
  }
  return { tools: lowered, left };
}
