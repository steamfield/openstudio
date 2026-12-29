import type { OperationName } from '../operations/types';

/**
 * JSON Schema 2020-12 subset and tool-spec contract shared by operation tool
 * definitions, schema agreement tests and provider schema lowering.
 */

/** A `pattern` for text with more than spaces, over the whole string. */
export const NOT_BLANK = '^\\s*\\S[\\s\\S]*$';

/** Primitive JSON Schema 2020-12 type names supported by assistant tools. */
export type JsonSchemaType =
  'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

/**
 * Recursive JSON Schema 2020-12 subset used to describe tool inputs.
 * Schemas are written inline (no `$ref` or `$defs`) so provider lowering stays simple.
 */
export type JsonSchema = {
  type?: JsonSchemaType | readonly JsonSchemaType[];
  description?: string;
  properties?: Readonly<Record<string, JsonSchema>>;
  required?: readonly string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  enum?: readonly unknown[];
  const?: unknown;
  oneOf?: readonly JsonSchema[];
  anyOf?: readonly JsonSchema[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minLength?: number;
  maxLength?: number;
  /** Anchor both ends: a provider that generates to the schema matches it against the whole string. */
  pattern?: string;
  format?: string;
};

/**
 * Metadata exposing one operation as an assistant tool, with examples checked
 * against both the schema and the operation's `parse`.
 */
export interface ToolSpec {
  /** One or two sentences the model can act on, naming units and what an empty value means. */
  description: string;
  /** Inline JSON Schema 2020-12 describing the input `parse` accepts. */
  input: JsonSchema;
  /** Inputs used by the agreement suite to verify schema and parser match. */
  examples: {
    /** Inputs both the schema and `parse` accept. */
    accepted: readonly unknown[];
    /** Inputs both the schema and `parse` refuse. */
    rejected: readonly unknown[];
    /**
     * Inputs the schema refuses but `parse` tolerates, because `parse` ignores unread keys or
     * takes no input. The schema may be stricter than `parse`, never looser.
     */
    parseAccepts?: readonly unknown[];
  };
}

/** Map of operation names to their assistant tool specifications. */
export type ToolSpecs = Partial<Record<OperationName, ToolSpec>>;
