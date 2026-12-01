/**
 * Lowers tool schemas for provider function declarations. Gemini accepts type,
 * description, properties, required, additionalProperties, items, minItems,
 * maxItems, enum, anyOf, minimum, maximum, pattern, format and title here.
 * pattern comes from the API reference's Schema type, not its JSON Schema support list.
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

function variantDescription(variant: JsonSchema, base: JsonSchema): JsonSchema {
  if (!variant.properties) return variant;
  const properties = Object.fromEntries(
    Object.entries(variant.properties).filter(
      ([name, child]) => JSON.stringify(child) !== JSON.stringify(base.properties?.[name]),
    ),
  );
  const { properties: _properties, ...rest } = variant;
  return Object.keys(properties).length ? { ...rest, properties } : rest;
}

// Anthropic rejects root oneOf/anyOf/allOf and OpenAI expects an object root; otherwise both pass through.
function flattenRoot(schema: JsonSchema): JsonSchema {
  const variants = schema.oneOf ?? schema.anyOf;
  if (!variants) return schema;
  const { oneOf: _oneOf, anyOf: _anyOf, ...base } = schema;
  const properties: Record<string, JsonSchema> = { ...base.properties };
  const variantProperties: Record<string, JsonSchema[]> = {};
  for (const variant of variants) {
    for (const [name, child] of Object.entries(variant.properties ?? {})) {
      if (base.properties?.[name]) continue;
      const children = variantProperties[name] ?? [];
      if (!children.some((existing) => JSON.stringify(existing) === JSON.stringify(child)))
        children.push(child);
      variantProperties[name] = children;
    }
  }
  for (const [name, children] of Object.entries(variantProperties)) {
    properties[name] = children.length === 1 ? children[0] : { anyOf: children };
  }
  const shared =
    variants[0]?.required?.filter((name) =>
      variants.every((variant) => variant.required?.includes(name)),
    ) ?? [];
  const required = [...new Set([...(base.required ?? []), ...shared])];
  return {
    ...base,
    type: 'object',
    description: [
      base.description,
      `Variants: ${JSON.stringify(variants.map((variant) => variantDescription(variant, base)))}`,
    ]
      .filter(Boolean)
      .join(' '),
    properties,
    ...(required.length ? { required } : {}),
  };
}

type Keyword =
  | { action: 'keep'; key: string; value: unknown }
  | { action: 'drop' }
  | { action: 'refuse'; reason: string };

function geminiKeyword(key: string, value: unknown, schema: JsonSchema): Keyword {
  if (key === 'minLength' || key === 'maxLength') return { action: 'drop' };
  if (key === 'const') return { action: 'keep', key: 'enum', value: [value] };
  if (key === 'oneOf') return { action: 'keep', key: 'anyOf', value };
  if (geminiKeywords.has(key)) return { action: 'keep', key, value };
  if (schema.description?.trim()) return { action: 'drop' };
  return { action: 'refuse', reason: `${key} needs a description` };
}

function lowerChild(child: JsonSchema, path: string, target: LoweringTarget): Lowered {
  const result = lowerNode(child, target);
  return result.ok ? result : { ok: false, reason: `${path}: ${result.reason}` };
}

function lowerProperties(
  properties: Readonly<Record<string, JsonSchema>>,
  target: LoweringTarget,
): Lowered {
  const lowered: Record<string, unknown> = {};
  for (const [name, child] of Object.entries(properties)) {
    const result = lowerChild(child, `properties.${name}`, target);
    if (!result.ok) return result;
    lowered[name] = result.schema;
  }
  return { ok: true, schema: lowered };
}

function lowerVariants(
  variants: readonly JsonSchema[],
  key: string,
  target: LoweringTarget,
): { ok: true; children: Record<string, unknown>[] } | { ok: false; reason: string } {
  const children: Record<string, unknown>[] = [];
  for (const [index, child] of variants.entries()) {
    const result = lowerChild(child, `${key}[${index}]`, target);
    if (!result.ok) return result;
    children.push(result.schema);
  }
  return { ok: true, children };
}

function lowerNode(schema: JsonSchema, target: LoweringTarget): Lowered {
  const lowered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    const keyword: Keyword =
      target === 'gemini' ? geminiKeyword(key, value, schema) : { action: 'keep', key, value };
    if (keyword.action === 'refuse') return { ok: false, reason: keyword.reason };
    if (keyword.action === 'drop') continue;
    if (key === 'const' && target === 'gemini' && schema.type === undefined) {
      const type = value === null ? 'null' : typeof value;
      if (type === 'string' || type === 'number' || type === 'boolean' || type === 'null')
        lowered.type = type;
    }
    if (key === 'properties' && schema.properties) {
      const result = lowerProperties(schema.properties, target);
      if (!result.ok) return result;
      lowered[keyword.key] = result.schema;
    } else if (
      (key === 'items' && schema.items) ||
      (key === 'additionalProperties' && typeof schema.additionalProperties === 'object')
    ) {
      const child = key === 'items' ? schema.items : schema.additionalProperties;
      if (typeof child !== 'object' || child === null) continue;
      const result = lowerChild(child, key, target);
      if (!result.ok) return result;
      lowered[keyword.key] = result.schema;
    } else if ((key === 'oneOf' || key === 'anyOf') && Array.isArray(value)) {
      const result = lowerVariants(
        key === 'oneOf' ? (schema.oneOf ?? []) : (schema.anyOf ?? []),
        key,
        target,
      );
      if (!result.ok) return result;
      lowered[keyword.key] = result.children;
    } else {
      lowered[keyword.key] = Array.isArray(keyword.value) ? [...keyword.value] : keyword.value;
    }
  }
  return { ok: true, schema: lowered };
}

/** Lowers one tool schema for a provider, reporting unsupported constraints. */
export function lowerSchema(schema: JsonSchema, target: LoweringTarget): Lowered {
  if (schema.oneOf && schema.anyOf) return { ok: false, reason: 'root has both oneOf and anyOf' };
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
