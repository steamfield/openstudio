/** Recorded OpenData metadata (2026-12-06) and the landing's stored query rows (2026-12-03).
 * Keep the wire recording alongside this adapter. No client or network code runs here.
 */
import recording from './opendata-response.json' with { type: 'json' };

const hit = recording.search.results[0];
const meta = recording.detail.meta;
const periodYears: [number, number] = [
  new Date(meta.temporal_coverage_start).getUTCFullYear(),
  new Date(meta.temporal_coverage_end).getUTCFullYear(),
];
const shownColumns = ['country', 'year', 'coal_share_energy', 'renewables_share_energy'];

/** The whole recorded OpenData exchange, for the drift check's route stubs. */
export const RECORDING = recording;
export const QUERY = recording.query;
export const REQUEST = 'How has the world’s energy mix changed since 2015?';
export const RESULT = recording.result;
export const PROPOSAL = recording.proposal;
export const RETRIEVED_AT = recording.retrievedAt;
/** Same reduced shape as the editor's DatasetSummary, without importing editor code. */
export const DATASET = {
  ref: `${hit.provider}/${hit.slug}`,
  provider: hit.provider,
  slug: hit.slug,
  name: hit.name,
  rows: hit.rows,
  description: hit.description_layman,
  limitations: meta.known_limitations.slice(0, 2),
  period: `${periodYears[0]}–${periodYears[1]}`,
  periodYears,
  temporalGranularity: 'annual',
  geographicScope: 'national',
  lastUpdated: meta.last_synced_at,
  columns: shownColumns.map((name) => {
    const column = recording.detail.columns.find((item) => item.name === name);
    return {
      name,
      type: column?.type ?? 'unknown',
      sampleValues: column && 'sample_values' in column ? column.sample_values : [],
    };
  }),
  views: hit.views,
  pageUrl: `https://tryopendata.ai/datasets/${hit.provider}/${hit.slug}`,
};
