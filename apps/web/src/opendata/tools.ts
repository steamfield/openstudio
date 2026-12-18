/**
 * Binds the OpenData client and the author's OpenData key into the find-data reply's host tools.
 * The model sees search results, metadata and at most 50 preview rows; a proposal's full result
 * goes to the caller through `onProposal`, never back to the model.
 */

import type { HostTool, HostToolOutcome } from '@openstudio/assistant/loop';
import {
  type DataProposal,
  DESCRIBE_DATASET_TOOL,
  FIND_DATASETS_TOOL,
  PREVIEW_QUERY_TOOL,
  PROPOSE_DATA_TOOL,
  parseDescribeDatasetInput,
  parseFindDatasetsInput,
  parsePreviewQueryInput,
  parseProposeDataInput,
  type QueryParam,
} from '@openstudio/core/assistant/find-data';
import type { ImportedData } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { OperationInputError } from '@openstudio/core/operations/types';
import {
  type DatasetSummary,
  type DiscoverResult,
  type OpenDataClient,
  OpenDataError,
  type QueryResult,
} from './client';
import { READING_DATASET_COPY, searchingOpenDataCopy } from './copy';

import {
  IMPORT_ROW_LIMIT,
  PREVIEW_ROW_LIMIT,
  type Preview,
  previewForModel,
  queryKey,
  TOO_MANY_ROWS,
  tooLarge,
} from './query-preview';

export { IMPORT_ROW_LIMIT, PREVIEW_ROW_LIMIT } from './query-preview';

/** Datasets `find_datasets` asks for per search phrase. */
const DATASETS_PER_QUERY = 5;
/** Sample values per column the model sees in search results. */
const SAMPLE_VALUE_LIMIT = 5;
/** Characters of dataset metadata the model sees. */
const METADATA_CHARACTER_LIMIT = 8_000;
const TRUNCATED_MARKER = '…(truncated)';

const NO_ROWS = 'This query returns no rows. Check the filters against the data and propose again.';

/** OpenData failures only the author can fix, so the reply ends instead of the model retrying. */
const ENDING_KINDS: ReadonlySet<OpenDataError['kind']> = new Set(['auth', 'signupRequired']);

/** A proposal the author can accept, with the full result it fetched and that result imported. */
export interface ProposedData {
  /** Captured when the result returns, before the author spends time reviewing it. */
  retrievedAt: string;
  proposal: DataProposal;
  result: QueryResult;
  /** `result` as the chart's rows, already accepted by the importer. */
  imported: ImportedData;
  /** What a search said about `proposal.dataset`, when one described it. */
  dataset?: DatasetSummary;
}

/** What the caller hears while the tools run. */
export interface OpenDataToolHooks {
  /** A plain sentence for each step the model takes: a search, a preview, the proposal. */
  onStep?(text: string, sql?: string, params?: QueryParam[]): void;
  /** A proposal whose query ran and fits; the caller shows the data plan. */
  onProposal(proposed: ProposedData): void;
}

/**
 * The four find-data host tools against `client`, authenticated with `key`, in the order of the
 * core descriptors. Their `run` turns an `OpenDataError` of kind `auth` or `signupRequired` into
 * an ending outcome (`end: true`, the error as `cause`), other OpenData errors and invalid input
 * into failures the model can act on, and rethrows aborts and anything unexpected. The tools
 * remember every summary `find_datasets` returns by ref, starting from `options.known` (such as
 * the dataset the author picked on `#/new`). A caller can share `options.summaries` across
 * replies to retain discoveries while refreshing the key and hooks.
 */
export function openDataTools(
  client: OpenDataClient,
  key: string,
  hooks: OpenDataToolHooks,
  options: { known?: readonly DatasetSummary[]; summaries?: Map<string, DatasetSummary> } = {},
): HostTool[] {
  let latest: Preview | undefined;
  const summaries =
    options.summaries ?? new Map((options.known ?? []).map((summary) => [summary.ref, summary]));
  return [
    {
      definition: FIND_DATASETS_TOOL,
      run: guarded(async (input, signal) => {
        const { queries } = parseFindDatasetsInput(input);
        hooks.onStep?.(searchingOpenDataCopy(queries));
        const found = await client.discover(queries, {
          key,
          limitPerQuery: DATASETS_PER_QUERY,
          signal,
        });
        for (const summary of found.datasets) summaries.set(summary.ref, summary);
        return { ok: true, content: JSON.stringify(searchForModel(found)) };
      }),
    },
    {
      definition: DESCRIBE_DATASET_TOOL,
      run: guarded(async (input, signal) => {
        const { dataset } = parseDescribeDatasetInput(input);
        hooks.onStep?.(READING_DATASET_COPY);
        const meta = await client.datasetMeta(dataset, { key, signal });
        return { ok: true, content: cappedText(JSON.stringify(meta), METADATA_CHARACTER_LIMIT) };
      }),
    },
    {
      definition: PREVIEW_QUERY_TOOL,
      run: guarded(async (input, signal) => {
        const query = parsePreviewQueryInput(input);
        const { sql, params, description } = query;
        latest = undefined;
        hooks.onStep?.(description, sql, params);
        const preview = await client.query(sql, params, {
          key,
          rowLimit: PREVIEW_ROW_LIMIT,
          signal,
        });
        const outcome = previewForModel(preview);
        if (
          outcome.ok &&
          (tooLarge(preview) ||
            (preview.truncated === false && preview.rows.length <= PREVIEW_ROW_LIMIT))
        ) {
          latest = { key: queryKey(query), result: preview, retrievedAt: new Date().toISOString() };
        }
        return outcome;
      }),
    },
    {
      definition: PROPOSE_DATA_TOOL,
      run: guarded(async (input, signal) => {
        const proposal = parseProposeDataInput(input);
        hooks.onStep?.(proposal.description, proposal.sql, proposal.params);
        const cached = latest?.key === queryKey(proposal) ? latest : undefined;
        if (cached && tooLarge(cached.result)) return { ok: false, message: TOO_MANY_ROWS };
        const result =
          cached?.result ??
          (await client.query(proposal.sql, proposal.params, {
            key,
            rowLimit: IMPORT_ROW_LIMIT,
            signal,
          }));
        const checked = checkedProposalResult(result);
        if ('refusal' in checked) return { ok: false, message: checked.refusal };
        const dataset = summaries.get(proposal.dataset);
        signal.throwIfAborted();
        hooks.onProposal({
          retrievedAt: cached?.retrievedAt ?? new Date().toISOString(),
          proposal,
          result,
          imported: checked.imported,
          ...(dataset && { dataset }),
        });
        return {
          ok: true,
          content: `Shown to the author as a data plan with ${result.rows.length} rows and ${result.columns.length} columns. Reply with one short sentence.`,
        };
      }),
    },
  ];
}

/**
 * Wraps a tool's run so expected failures become outcomes for the loop: invalid input and
 * OpenData errors the model can work around come back as failures, author-only OpenData errors
 * as ending outcomes. Aborts and unexpected errors propagate.
 */
function guarded(run: HostTool['run']): HostTool['run'] {
  return async (input, signal) => {
    try {
      return await run(input, signal);
    } catch (error) {
      return failureOutcome(error);
    }
  };
}

/**
 * The outcome the model or the session gets for an expected failure.
 * @throws The error itself when it isn't an expected failure (aborts included).
 */
function failureOutcome(error: unknown): HostToolOutcome {
  if (error instanceof OperationInputError) return { ok: false, message: error.message };
  if (!(error instanceof OpenDataError)) throw error;
  if (ENDING_KINDS.has(error.kind))
    return { ok: false, message: error.message, end: true, cause: error };
  return { ok: false, message: error.message };
}

/**
 * A proposal's result as imported rows, or why it can't be shown to the author: it was cut at
 * the row limit, it's empty, or the importer refuses it.
 * @throws Errors from the importer other than its expected refusals.
 */
function checkedProposalResult(
  result: QueryResult,
): { imported: ImportedData } | { refusal: string } {
  if (result.truncated || result.rows.length > IMPORT_ROW_LIMIT) return { refusal: TOO_MANY_ROWS };
  if (result.rows.length === 0) return { refusal: NO_ROWS };
  try {
    return { imported: importedFromResult(result) };
  } catch (error) {
    if (error instanceof ImportRefusedError || error instanceof ProjectFormatError)
      return { refusal: error.message };
    throw error;
  }
}

/** Search results reduced to what the model needs to pick and query a dataset. */
function searchForModel(found: DiscoverResult) {
  return {
    datasets: found.datasets.map((dataset) => ({
      ref: dataset.ref,
      name: dataset.name,
      description: dataset.descriptionLayman ?? dataset.description,
      rows: dataset.rows,
      limitations: dataset.limitations,
      granularity: dataset.temporalGranularity,
      geography: dataset.geographicScope,
      columns: dataset.columns.map((column) => ({
        name: column.name,
        type: column.type,
        description: column.description,
        sample_values: column.sampleValues.slice(0, SAMPLE_VALUE_LIMIT),
      })),
      views: dataset.views,
    })),
    join_hints: found.joinHints.map((hint) => ({
      datasets: hint.datasets,
      join_key: hint.joinKey,
      join_sql: hint.joinSql,
    })),
  };
}

/** `text` cut to `limit` characters, marked when cut. */
function cappedText(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}${TRUNCATED_MARKER}` : text;
}
