/**
 * Defines the find-data tools a find-data reply offers the model, their validated inputs, and
 * their parsers. The web app executes the tools against OpenData; this module only describes them.
 */
import { OperationInputError } from '../operations/types';
import { type JsonSchema, NOT_BLANK } from './json-schema';
import { LINE_SAMPLE_SCHEMA, sampleLineQuery } from './line-query';

/** A positional value bound to one `?` placeholder in a query. */
export type QueryParam = string | number | boolean | null;

/** Validated input to `find_datasets`: one to five search phrases, trimmed. */
export interface FindDatasetsInput {
  queries: string[];
}

/** Validated input to `describe_dataset`: one dataset reference, `provider/slug`. */
export interface DescribeDatasetInput {
  dataset: string;
}

/** Validated input to `preview_query`: the SQL, its parameters, and a plain sentence on what it looks for. */
export interface PreviewQueryInput {
  sql: string;
  params: QueryParam[];
  description: string;
}

/** Validated input to `propose_data`: the query whose full result becomes the chart's data. */
export interface DataProposal {
  sql: string;
  params: QueryParam[];
  /** A short name for the table, shown on the data plan. */
  title: string;
  /** One plain sentence on what the table holds and how it was shaped. */
  description: string;
  /** The main source dataset, `provider/slug`, credited on the chart. */
  dataset: string;
}

/** Field limits shared by the schemas and the parsers. */
export const FIND_DATA_FIELD_LIMITS = {
  queries: { items: 5, length: 200 },
  sql: 20_000,
  description: 300,
  title: 120,
  params: 50,
} as const;

const PARAMS_SCHEMA: JsonSchema = {
  type: 'array',
  maxItems: FIND_DATA_FIELD_LIMITS.params,
  items: { type: ['string', 'number', 'boolean', 'null'] },
  description: 'Values for the ? placeholders in the SQL, in order. Use [] when there are none.',
};

const SQL_SCHEMA: JsonSchema = {
  type: 'string',
  minLength: 1,
  maxLength: FIND_DATA_FIELD_LIMITS.sql,
  pattern: NOT_BLANK,
  description:
    'One DuckDB SELECT (or WITH ... SELECT). Reference tables as provider/dataset, unquoted (FROM hud/fair-market-rents), or a named view in double quotes (FROM "bls/cpi-u:enriched"). Use ? placeholders for literal values from the author.',
};

const DESCRIPTION_SCHEMA: JsonSchema = {
  type: 'string',
  minLength: 1,
  maxLength: FIND_DATA_FIELD_LIMITS.description,
  pattern: NOT_BLANK,
  description:
    'One plain-English sentence for a non-technical reader saying what this query looks for, shown to the author. Present tense, no SQL terms or column names. Rewrite it whenever the SQL changes.',
};

const DATASET_SCHEMA: JsonSchema = {
  type: 'string',
  minLength: 3,
  maxLength: 200,
  pattern: '^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9][A-Za-z0-9-_.]*$',
  description: 'A dataset reference as provider/slug, exactly as find_datasets returned it.',
};

/** Tool descriptor for searching OpenData's catalog. */
export const FIND_DATASETS_TOOL: { name: 'find_datasets'; description: string; input: JsonSchema } =
  {
    name: 'find_datasets',
    description:
      'Search OpenData for public datasets. Use one concept per query ("median rent by state", not "rent, states"); compare topics with separate queries in one call. Results carry a plain description, known limitations, row counts, columns with sample values, view names and join hints, which are usually enough to write a query without describe_dataset.',
    input: {
      type: 'object',
      properties: {
        queries: {
          type: 'array',
          minItems: 1,
          maxItems: FIND_DATA_FIELD_LIMITS.queries.items,
          items: {
            type: 'string',
            minLength: 1,
            maxLength: FIND_DATA_FIELD_LIMITS.queries.length,
            pattern: NOT_BLANK,
          },
          description: 'One to five search phrases.',
        },
      },
      required: ['queries'],
    },
  };

/** Tool descriptor for reading one dataset's full metadata. */
export const DESCRIBE_DATASET_TOOL: {
  name: 'describe_dataset';
  description: string;
  input: JsonSchema;
} = {
  name: 'describe_dataset',
  description:
    "Read one dataset's full metadata: every column, its views, coverage and methodology. Use it only when find_datasets' summary leaves a question open.",
  input: {
    type: 'object',
    properties: { dataset: DATASET_SCHEMA },
    required: ['dataset'],
  },
};

/** Tool descriptor for checking a query against at most 50 rows of its result. */
export const PREVIEW_QUERY_TOOL: {
  name: 'preview_query';
  description: string;
  input: JsonSchema;
} = {
  name: 'preview_query',
  description:
    'Check up to 50 rows. On large sources, preview COUNT(*), COUNT(DISTINCT ...) and date bounds if needed, then preview the chart query itself. The preview limit is automatic.',
  input: {
    type: 'object',
    properties: {
      sql: SQL_SCHEMA,
      params: PARAMS_SCHEMA,
      description: DESCRIPTION_SCHEMA,
      downsample: LINE_SAMPLE_SCHEMA,
    },
    required: ['sql', 'params', 'description'],
  },
};

/** Tool descriptor for proposing the query whose full result becomes the chart's data. */
export const PROPOSE_DATA_TOOL: { name: 'propose_data'; description: string; input: JsonSchema } = {
  name: 'propose_data',
  description:
    'Repeat the verified SQL, params and any downsample settings. Studio imports the result directly after author review. Never transcribe rows. Stay within 10,000 rows and usually far fewer.',
  input: {
    type: 'object',
    properties: {
      sql: SQL_SCHEMA,
      params: PARAMS_SCHEMA,
      downsample: LINE_SAMPLE_SCHEMA,
      title: {
        type: 'string',
        minLength: 1,
        maxLength: FIND_DATA_FIELD_LIMITS.title,
        pattern: NOT_BLANK,
        description:
          'A short name for the table, such as "Two-bedroom rent by state, 2015 and 2024".',
      },
      description: DESCRIPTION_SCHEMA,
      dataset: DATASET_SCHEMA,
    },
    required: ['sql', 'params', 'title', 'description', 'dataset'],
  },
};

/** Every find-data tool descriptor, in the order the model is offered them. */
export const FIND_DATA_TOOLS = [
  FIND_DATASETS_TOOL,
  DESCRIBE_DATASET_TOOL,
  PREVIEW_QUERY_TOOL,
  PROPOSE_DATA_TOOL,
] as const;

const DATASET_REF = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9-_.]*$/;

/** Whether text is a dataset reference, `provider/slug`, with no view suffix. */
export function isDatasetRef(text: string): boolean {
  return text.length <= 200 && DATASET_REF.test(text);
}

function objectInput(input: unknown): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new OperationInputError('The input must be an object.');
  return input as Record<string, unknown>;
}

function readText(input: Record<string, unknown>, field: string, max: number): string {
  const value = input[field];
  if (typeof value !== 'string') throw new OperationInputError(`“${field}” must be text.`);
  const trimmed = value.trim();
  if (!trimmed) throw new OperationInputError(`“${field}” must contain more than spaces.`);
  if (trimmed.length > max)
    throw new OperationInputError(
      `“${field}” must be 1 to ${max} characters; it has ${trimmed.length}.`,
    );
  return trimmed;
}

function readDataset(input: Record<string, unknown>): string {
  const value = input.dataset;
  if (typeof value !== 'string' || !isDatasetRef(value.trim()))
    throw new OperationInputError(
      '“dataset” must be a dataset reference such as hud/fair-market-rents, as find_datasets returned it.',
    );
  return value.trim();
}

function readParams(input: Record<string, unknown>): QueryParam[] {
  const value = input.params ?? [];
  if (!Array.isArray(value)) throw new OperationInputError('“params” must be a list.');
  if (value.length > FIND_DATA_FIELD_LIMITS.params)
    throw new OperationInputError(
      `“params” must have at most ${FIND_DATA_FIELD_LIMITS.params} values; it has ${value.length}.`,
    );
  return value.map((param, index) => {
    if (
      param === null ||
      typeof param === 'string' ||
      typeof param === 'boolean' ||
      (typeof param === 'number' && Number.isFinite(param))
    )
      return param;
    throw new OperationInputError(
      `“params.${index}” must be text, a finite number, true, false or null.`,
    );
  });
}

/**
 * Validates `find_datasets` input, trimming each query.
 * @throws {OperationInputError} Naming `queries` when it isn't a list of one to five phrases of 1 to 200 characters.
 */
export function parseFindDatasetsInput(input: unknown): FindDatasetsInput {
  const value = objectInput(input).queries;
  const { items, length } = FIND_DATA_FIELD_LIMITS.queries;
  if (!Array.isArray(value) || value.length < 1 || value.length > items)
    throw new OperationInputError(`“queries” must be a list of 1 to ${items} search phrases.`);
  const queries = value.map((query, index) => {
    if (typeof query !== 'string')
      throw new OperationInputError(`“queries.${index}” must be text.`);
    const trimmed = query.trim();
    if (!trimmed || trimmed.length > length)
      throw new OperationInputError(`“queries.${index}” must be 1 to ${length} characters.`);
    return trimmed;
  });
  return { queries };
}

/**
 * Validates `describe_dataset` input.
 * @throws {OperationInputError} Naming `dataset` when it isn't a `provider/slug` reference.
 */
export function parseDescribeDatasetInput(input: unknown): DescribeDatasetInput {
  return { dataset: readDataset(objectInput(input)) };
}

/**
 * Validates `preview_query` input; `params` defaults to none.
 * @throws {OperationInputError} Naming the field when the SQL, params or description is missing or out of range.
 */
export function parsePreviewQueryInput(input: unknown): PreviewQueryInput {
  const fields = objectInput(input);
  const sql = readText(fields, 'sql', FIND_DATA_FIELD_LIMITS.sql);
  const params = readParams(fields);
  const description = readText(fields, 'description', FIND_DATA_FIELD_LIMITS.description);
  if (fields.downsample === undefined) return { sql, params, description };
  const sampled = sampleLineQuery(sql, fields.downsample);
  if (sampled.length > FIND_DATA_FIELD_LIMITS.sql)
    throw new OperationInputError('Shorten the query to leave room for line sampling.');
  return {
    sql: sampled,
    params,
    description: `${description} Lines over 500 points keep the first, last, high and low in each interval.`,
  };
}

/**
 * Validates `propose_data` input; `params` defaults to none.
 * @throws {OperationInputError} Naming the field when any field is missing, the wrong type or out of range.
 */
export function parseProposeDataInput(input: unknown): DataProposal {
  const fields = objectInput(input);
  return {
    ...parsePreviewQueryInput(fields),
    title: readText(fields, 'title', FIND_DATA_FIELD_LIMITS.title),
    dataset: readDataset(fields),
  };
}
