/**
 * Figures for "Charts on small screens". Each failure is a still at 360 px drawn
 * from a spec with the layout a desktop-first author would ship: the agency's
 * full category and series names, a legend, notes pinned to the chart. Each fix
 * is the same data in the resizable frame, with the changes the author makes.
 */
import { type Annotation, type ChartSpec, clarity } from '@opendata-ai/openchart-core';
import type { BlogFigure } from '../../components/blog/demos/figure-types';
import { jobsByIndustry, unemploymentByEducation } from './data';

/** BLS's names for the four education groups, in legend order. */
const LEVELS = [
  'Less than a high school diploma',
  'High school graduates, no college',
  'Some college or associate degree',
  "Bachelor's degree and higher",
];

/** The names an author would write for a phone. */
const SHORT_LEVELS: Record<string, string> = {
  'Less than a high school diploma': 'No diploma',
  'High school graduates, no college': 'High school',
  'Some college or associate degree': 'Some college',
  "Bachelor's degree and higher": "Bachelor's+",
};

const SHORT_INDUSTRIES: Record<string, string> = {
  'Mining and logging': 'Mining, logging',
  'Trade, transportation and utilities': 'Trade, transport',
  'Professional and business services': 'Business services',
  'Education and health services': 'Health, education',
  'Leisure and hospitality': 'Leisure, hospitality',
};

const NOTES: Annotation[] = [
  {
    type: 'text',
    x: '2010-01-01',
    y: 14.8,
    text: '14.8% in 2010, after the recession',
    anchor: 'right',
    offset: { dx: 24, dy: -6 },
  },
  {
    type: 'text',
    x: '2020-01-01',
    y: 11.9,
    text: '11.9% in the pandemic year',
    anchor: 'top',
    offset: { dx: 0, dy: -24 },
  },
];

const unemploymentChrome = {
  title: 'Recessions hit workers without a diploma hardest',
  subtitle: 'Unemployment rate by education, ages 25+, annual averages, 2000–2024 · %',
  source: { text: unemploymentByEducation.source, href: unemploymentByEducation.url },
};

function unemploymentSpec(opts: {
  names: 'agency' | 'short';
  labels: 'legend' | 'ends';
  notes: 'none' | 'pinned' | 'phone-default';
}): ChartSpec {
  const rename = (name: string) => (opts.names === 'short' ? SHORT_LEVELS[name] : name);
  return {
    theme: clarity,
    watermark: false,
    mark: 'line',
    data: unemploymentByEducation.data.map((row) => ({ ...row, education: rename(row.education) })),
    encoding: {
      x: { field: 'year', type: 'temporal', axis: { format: '%Y' } },
      y: {
        field: 'rate',
        type: 'quantitative',
        format: '.1f',
        axis: { title: 'Unemployment rate · %', format: '.0f' },
      },
      color: { field: 'education', type: 'nominal', scale: { domain: LEVELS.map(rename) } },
    },
    ...(opts.labels === 'legend'
      ? { legend: { position: 'top' as const }, endpointLabels: false }
      : { endpointLabels: { format: '.1f' } }),
    ...(opts.notes === 'none'
      ? {}
      : {
          annotations: NOTES.map((note) =>
            opts.notes === 'pinned' ? { ...note, responsive: false } : note,
          ),
        }),
    chrome: unemploymentChrome,
  };
}

function jobsSpec(layout: 'columns' | 'bars'): ChartSpec {
  const value = {
    field: 'change',
    type: 'quantitative' as const,
    format: '+.1f',
    axis: { title: 'Change in jobs · %', format: '+.0f' },
  };
  const data =
    layout === 'bars'
      ? jobsByIndustry.data.map((row) => ({
          ...row,
          industry: SHORT_INDUSTRIES[row.industry] ?? row.industry,
        }))
      : jobsByIndustry.data;
  return {
    theme: clarity,
    watermark: false,
    mark: 'bar',
    data,
    encoding:
      layout === 'columns'
        ? { x: { field: 'industry', type: 'nominal', sort: '-y', axis: { title: '' } }, y: value }
        : { y: { field: 'industry', type: 'nominal', sort: '-x', axis: { title: '' } }, x: value },
    chrome: {
      title: 'Health and education jobs grew most since 2020',
      subtitle: 'Change in payroll jobs by industry, February 2020 to November 2026 · %',
      source: { text: jobsByIndustry.source, href: jobsByIndustry.url },
    },
  };
}

export const figures = {
  columnsOnPhone: {
    kind: 'still',
    spec: jobsSpec('columns'),
    width: 360,
    height: 480,
    caption:
      'Eleven columns with BLS’s industry names, drawn at 360 px. The labels turn on their side, overlap and run into the values.',
    alt: 'Column chart of job change by industry at phone width. The eleven industry names are rotated 45 degrees, overlap one another and are cut off, so most columns cannot be matched to a name.',
  },
  barsResizable: {
    kind: 'width',
    spec: jobsSpec('bars'),
    caption:
      'The same data as horizontal bars with shorter names. Drag the frame down to phone width: every name stays level and readable.',
  },
  legendOnPhone: {
    kind: 'still',
    spec: unemploymentSpec({ names: 'agency', labels: 'legend', notes: 'none' }),
    width: 360,
    height: 480,
    caption:
      'Four lines identified by a legend at 360 px. The legend fills two rows and still hides two of the four groups behind “+2 more”.',
    alt: 'Line chart of unemployment by education at phone width. The legend above it lists only two of the four groups and ends in "+2 more", so two lines have no name.',
  },
  endLabelsResizable: {
    kind: 'width',
    spec: unemploymentSpec({ names: 'short', labels: 'ends', notes: 'none' }),
    caption:
      'Each line named at its end, with short names. Drag the frame between Phone and Desktop: the names stay beside their lines at every width.',
  },
  pinnedNotesOnPhone: {
    kind: 'still',
    spec: unemploymentSpec({ names: 'short', labels: 'ends', notes: 'pinned' }),
    width: 360,
    height: 480,
    caption:
      'Two notes set to stay on the chart at every width, drawn at 360 px. They run into each other over the peaks, and you can’t tell which text belongs to which point.',
    alt: 'Line chart of unemployment by education at phone width with two notes forced onto the chart. The two note texts overlap above the 2010 and 2020 peaks, each closer to the other note’s point.',
  },
  notesResizable: {
    kind: 'width',
    spec: unemploymentSpec({ names: 'short', labels: 'ends', notes: 'phone-default' }),
    caption:
      'The same two notes on their default phone setting. Narrow the frame and each note that no longer fits becomes a numbered marker, with its text listed under the chart.',
  },
} satisfies Record<string, BlogFigure>;
