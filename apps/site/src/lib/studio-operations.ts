/**
 * The operation reference, read from core's registry at build time: every
 * registered operation in registry order and, for each one agents may call,
 * what the MCP `list_operations` tool tells a model about it (its description
 * and input schema, from `assistantTools`). The docs page renders this list, so
 * it follows the registry without anyone editing the page.
 */
import type { JsonSchema } from '@openstudio/core/assistant/json-schema';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { operations } from '@openstudio/core/operations/registry';
import type { OperationName } from '@openstudio/core/operations/types';

/** One top-level field of an operation's input, summarized from its JSON Schema. */
export interface InputField {
  name: string;
  /** The schema's type in words, such as `string`, `"x" | "y"` or `list of string`. */
  type: string;
  required: boolean;
  description?: string;
}

/** What `list_operations` gives a model for one operation, plus its fields for a table. */
export interface AgentCall {
  description: string;
  /** The input schema exactly as `list_operations` sends it. */
  inputSchema: JsonSchema;
  fields: InputField[];
}

/** One registered operation as the reference lists it. */
export interface OperationEntry {
  name: OperationName;
  /** Present only for operations `list_operations` lists; the others are the editor's own. */
  agent?: AgentCall;
}

/** Every registered operation, in registry order. */
export function operationReference(): OperationEntry[] {
  const tools = new Map(assistantTools().map((tool) => [tool.operation, tool]));
  return Object.keys(operations).map((key) => {
    const name = key as OperationName;
    const tool = tools.get(name);
    if (!tool) return { name };
    return {
      name,
      agent: {
        description: tool.description,
        inputSchema: tool.input,
        fields: inputFields(tool.input),
      },
    };
  });
}

/** The top-level properties of an input schema, in the order the schema lists them. */
function inputFields(schema: JsonSchema): InputField[] {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map(([name, property]) => ({
    name,
    type: typeName(property),
    required: required.has(name),
    ...(property.description ? { description: property.description } : {}),
  }));
}

/**
 * A schema's accepted values in words: literals for an enum or const, else its
 * JSON types, else its alternatives. The declared type wins over `oneOf`, since
 * a schema such as annotation.add's `draft` declares `object` and lists object
 * shapes without their own type.
 */
function typeName(schema: JsonSchema): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return schema.enum.map((value) => JSON.stringify(value)).join(' | ');
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length > 0) {
    return types
      .map((type) =>
        type === 'array' && schema.items ? `list of ${typeName(schema.items)}` : type,
      )
      .join(' or ');
  }
  const members = schema.anyOf ?? schema.oneOf;
  if (members) return [...new Set(members.map(typeName))].join(' or ');
  return schema.properties ? 'object' : 'any';
}

/** Shown under an operation `list_operations` doesn't list, in place of its description. */
export const NOT_OPEN_TO_AGENTS =
  "Not open to agents: `list_operations` doesn't list it, and `change_chart` refuses it.";

/** The sentence that opens the list: how many operations there are and how many agents can call. */
export function operationCountSentence(total: number, openToAgents: number): string {
  return `${total} operations, ${openToAgents} of them open to agents.`;
}

/** A run of reference text: plain, code, or the engine's name, which links to its site. */
export interface TextPart {
  kind: 'text' | 'code' | 'engine';
  text: string;
}

/**
 * `text` as parts: each backticked span is code and each "OpenChart" is the
 * engine's name. Core's descriptions name the engine (layout.setWatermark's
 * does), and the site shows that name only as a link to the engine's site, so
 * the HTML page and the Markdown export both link it through these parts.
 */
export function textParts(text: string): TextPart[] {
  return text
    .split(/(`[^`]+`|OpenChart)/)
    .filter((part) => part !== '')
    .map((part): TextPart => {
      if (part === 'OpenChart') return { kind: 'engine', text: part };
      if (/^`[^`]+`$/.test(part)) return { kind: 'code', text: part.slice(1, -1) };
      return { kind: 'text', text: part };
    });
}

/** `parts` as Markdown, with the engine's name linked to `openchartUrl`. */
export function partsMarkdown(parts: readonly TextPart[], openchartUrl: string): string {
  return parts
    .map((part) => {
      if (part.kind === 'code') return `\`${part.text}\``;
      if (part.kind === 'engine') return `[${part.text}](${openchartUrl})`;
      return part.text;
    })
    .join('');
}

/**
 * The same list as Markdown, for the page's .md export and llms-full.txt, where
 * the Astro component can't render. `openchartUrl` links each "OpenChart" the
 * way the HTML page does.
 */
export function operationReferenceMarkdown(openchartUrl: string): string {
  const entries = operationReference();
  const markdown = (text: string) => partsMarkdown(textParts(text), openchartUrl);
  const cell = (text: string) => markdown(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
  const open = entries.filter((entry) => entry.agent).length;
  const sections = entries.map(({ name, agent }) => {
    if (!agent) return `### \`${name}\`\n\n${markdown(NOT_OPEN_TO_AGENTS)}`;
    const fields =
      agent.fields.length === 0
        ? 'Takes no input fields.'
        : [
            '| Field | Type | Required | Notes |',
            '| --- | --- | --- | --- |',
            ...agent.fields.map(
              (field) =>
                `| \`${field.name}\` | \`${field.type.replaceAll('|', '\\|')}\` | ${field.required ? 'Yes' : 'No'} | ${cell(field.description ?? '')} |`,
            ),
          ].join('\n');
    const schema = `Input schema:\n\n\`\`\`json\n${JSON.stringify(agent.inputSchema, null, 2)}\n\`\`\``;
    return `### \`${name}\`\n\n${markdown(agent.description)}\n\n${fields}\n\n${schema}`;
  });
  return [operationCountSentence(entries.length, open), ...sections].join('\n\n');
}
