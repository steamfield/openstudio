/**
 * The agents section's words and its scripted assistant session: what the reader
 * asks in each of the five turns, the OpenData search and data plan of turn 1,
 * the charts the assistant suggests in turn 2, and the change each later turn
 * asks for. The rows come from opendata.ts. The section's builder
 * (components/landing/agents/agent-session.ts) runs the real operations over
 * them, so every chart and Undo label in the demo is the editor's own.
 */
import { site } from '../config';
import type { DemoMeta } from '../demo/authoring';
import type { LinkedCopyPart } from './copy';
import { OPENDATA_DATASET_URL, OPENDATA_SOURCE, worldEnergyShare } from './opendata';

/** The section's lede, beside its heading. */
export const agentsLede =
  'The assistant in the editor changes a chart with the same operations as its controls, and everything it changes in one reply is one step on the Undo button. In local mode, Claude Code or any other MCP client makes the same changes to the charts in a folder on your computer.';

export const agentsPortability = [
  'Every chart is an ',
  { text: 'OpenChart', href: site.openchartUrl },
  ' spec. Import one your code or agent wrote and finish it here, or ',
  { text: 'download the project', href: '/docs/project-format/studio-json/' },
  ' and take the JSON with you.',
] satisfies LinkedCopyPart[];

/** The query the assistant proposes: the dataset's world rows, one row per year and source. */
export const AGENTS_SQL = `SELECT year, source, share
FROM (
  UNPIVOT (
    SELECT year,
      coal_share_energy AS Coal,
      oil_share_energy AS Oil,
      gas_share_energy AS Gas,
      nuclear_share_energy AS Nuclear,
      renewables_share_energy AS Renewables
    FROM eia/electricity-generation
    WHERE country = 'World' AND year BETWEEN 2015 AND 2024
  )
  ON Coal, Oil, Gas, Nuclear, Renewables
  INTO NAME source VALUE share
)
ORDER BY year`;

/** The rows the query returns, in its column order. */
export const agentsResult = {
  columns: ['year', 'source', 'share'],
  rows: worldEnergyShare.map(({ year, source, share }) => [year, source, share]),
};

/** How many distinct values `key` takes across the rows. */
function distinct(key: 'year' | 'source'): number {
  return new Set(worldEnergyShare.map((row) => row[key])).size;
}

/** Turn 1: the reader's question, the search and the data plan they accept. */
export const findDataTurn = {
  question: 'How has the world’s energy mix changed since 2015?',
  search: 'world primary energy share by source',
  searchResult: 'eia/electricity-generation: electricity and energy mix by country and year',
  preview: 'World share of primary energy by source, 2015 to 2024',
  reply: `The plan has ${worldEnergyShare.length} rows: ${distinct('source')} sources over ${distinct('year')} years.`,
  /** The data plan the assistant proposes, as the editor's `propose_data` tool takes it. */
  proposal: {
    sql: AGENTS_SQL,
    params: [],
    title: 'World energy mix, 2015 to 2024',
    description: 'The share of the world’s primary energy that came from each source, by year.',
    dataset: 'eia/electricity-generation',
  },
  /** The dataset's page, which the import links the credit to. */
  pageUrl: OPENDATA_DATASET_URL,
  /** The day the rows in opendata.ts were queried. */
  retrievedAt: '2026-12-03T00:00:00.000Z',
};

/** Every suggestion puts the years along the bottom, the shares up the side and one series per source. */
const BY_SOURCE = { labels: ['year'], values: ['share'], groupBy: ['source'] };

/** One chart the assistant suggests in turn 2: its title and caption, and the gallery type and columns that build it. */
export interface SuggestedChart {
  title: string;
  /** A few words on what the chart shows best, as `start_candidate` takes them. */
  caption: string;
  type: 'line' | 'stacked-area';
  assignment: typeof BY_SOURCE;
}

/** Turn 2: the reader asks for suggestions and picks the first one. */
export const suggestTurn = {
  request: 'Suggest a chart for this.',
  reply: 'Oil is the largest source every year, and renewables rise every year.',
  suggestions: [
    {
      title: 'Each source as a line',
      caption: 'How each share moved',
      type: 'line',
      assignment: BY_SOURCE,
    },
    {
      title: 'The mix as a stacked area',
      caption: 'How the whole mix splits',
      type: 'stacked-area',
      assignment: BY_SOURCE,
    },
  ] satisfies SuggestedChart[],
};

/** Turn 3: shade the pandemic years. */
export const rangeTurn = {
  request: 'Shade 2020 to 2021 and call it Pandemic.',
  range: { start: '2020', end: '2021', text: 'Pandemic' },
  reply: 'The range covers 2020 and 2021, and oil’s share dropped in 2020.',
};

/** Turn 4: pick out one series. */
export const highlightTurn = {
  request: 'Highlight renewables.',
  series: 'Renewables',
  reply: 'Renewables keeps its color and the other sources turn gray.',
};

/** Turn 5: the headline and the source line. */
export const titleTurn = {
  request: 'Add a title that says what changed, and credit the source.',
  /** Checked against the rows by the builder's test: Renewables was 10% in 2015 and 14.8% in 2024. */
  title: 'Renewables grew from 10% to 14.8% of the world’s energy',
  source: OPENDATA_SOURCE,
  reply: 'The source line now names Our World in Data and the dataset.',
};

export const AGENTS_DEMO_ID = 'landing/agents';

export const agentsMeta: DemoMeta = { title: 'Assistant session', chapters: [] };
