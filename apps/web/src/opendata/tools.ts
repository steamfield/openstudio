/**
 * Binds the OpenData client and the author's OpenData key into the find-data reply's host tools.
 * The model sees search results, metadata and at most 50 preview rows; a proposal's full result
 * goes to the caller through `onProposal`, never back to the model.
 */

import type { HostTool } from '@openstudio/assistant/loop';
import type { DataProposal } from '@openstudio/core/assistant/find-data';
import type { OpenDataClient, QueryResult } from './client';

/** Rows `preview_query` returns to the model. */
export const PREVIEW_ROW_LIMIT = 50;

/** Rows `propose_data` fetches; a larger result is refused so the model aggregates further. */
export const IMPORT_ROW_LIMIT = 10_000;

/** A proposal the author can accept, with the full result it fetched. */
export interface ProposedData {
  proposal: DataProposal;
  result: QueryResult;
}

/** What the caller hears while the tools run. */
export interface OpenDataToolHooks {
  /** A plain sentence for each step the model takes: a search, a preview, the proposal. */
  onStep?(text: string): void;
  /** A proposal whose query ran and fits; the caller shows the data plan. */
  onProposal(proposed: ProposedData): void;
}

/**
 * The four find-data host tools against `client`, authenticated with `key`.
 * Their `run` turns an `OpenDataError` of kind `auth` or `signupRequired` into an ending outcome
 * (`end: true`, the error as `cause`), and rethrows aborts.
 */
export function openDataTools(
  client: OpenDataClient,
  key: string,
  hooks: OpenDataToolHooks,
): HostTool[] {
  throw new Error(
    `not implemented: openDataTools(${typeof client}, ${key.length}, ${typeof hooks})`,
  );
}
