/**
 * The `data.importOpenData` call that accepting an OpenData data plan makes: the plan's rows,
 * where they came from, and the credit line the chart shows. The editor's "Use this data" and
 * the landing site's agents demo both build the call here, so they credit a dataset the same way.
 */
import type { DataProposal } from '../assistant/find-data';
import type { ImportedData } from '../document';
import type { ImportOpenDataInput } from '../operations/import-open-data';
import { outlineQuery } from './query-outline';

/** What a search said about the proposal's dataset that the credit uses. */
export interface ProposalDataset {
  /** The publishing agency's name, when OpenData provides it. */
  agency?: string;
  provider: string;
  /** The dataset's page on OpenData. */
  pageUrl: string;
}

/** A data plan the author accepted: the proposal, its rows imported, and any search summary of its dataset. */
export interface AcceptedProposal {
  proposal: DataProposal;
  imported: ImportedData;
  dataset?: ProposalDataset;
}

/** What the caller supplies that core can't know: the fallback page link and the fetch time. */
export interface ImportCallOptions {
  /** The proposal's dataset page, used when no search summary gives one. */
  pageUrl: string;
  /** When the rows were fetched, as an ISO 8601 timestamp. */
  retrievedAt: string;
}

/**
 * The `data.importOpenData` call for `accepted`. The origin lists every dataset the query reads,
 * or the proposal's dataset when none can be read from the SQL. The credit names the agency when
 * OpenData gives one, otherwise the provider in capitals, and links to the dataset's page.
 */
export function openDataImportCall(
  accepted: AcceptedProposal,
  options: ImportCallOptions,
): { name: 'data.importOpenData'; input: ImportOpenDataInput } {
  const { proposal, imported, dataset } = accepted;
  const url = dataset?.pageUrl ?? options.pageUrl;
  const sources = outlineQuery(proposal.sql).sources;
  return {
    name: 'data.importOpenData',
    input: {
      imported,
      mapping: {},
      origin: {
        kind: 'opendata',
        title: proposal.title,
        datasets: sources.length ? sources : [proposal.dataset],
        sql: proposal.sql,
        params: proposal.params,
        retrievedAt: options.retrievedAt,
        url,
      },
      credit: {
        // `||`, not `??`: an empty agency name falls back to the provider too.
        text:
          dataset?.agency || (dataset?.provider ?? proposal.dataset.split('/')[0]).toUpperCase(),
        href: url,
      },
    },
  };
}
