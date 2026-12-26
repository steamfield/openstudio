/** The settings of a chart spec: its marks, encoding, labels and what differs at one width. */
import type { ChartSpec, MarkDef } from '@opendata-ai/openchart-core';
import { columnsFold } from '../chart-types/columns-fold';
import { chromeSettings, DOCUMENT_KEYS } from './document-settings';
import { encodingSettings } from './encoding-settings';
import { type KeyOf, type KeyPart, type Setting, settingsByKey } from './settings';

const CHART_KEYS = {
  ...DOCUMENT_KEYS,
  mark: 'split',
  encoding: 'split',
  overrides: 'split',
  // `noteSettings` reads the notes of every kind of spec.
  annotations: 'split',
  transform: 'split',
  title: 'title',
  subtitle: 'subtitle',
  description: 'split',
  width: 'size',
  height: 'size',
  frame: 'size',
  chromeLayout: 'size',
  responsive: 'size',
  legend: 'legend',
  hiddenSeries: 'legend',
  labels: 'labels',
  endpointLabels: 'labels',
  crosshair: 'labels',
  playback: 'motion',
  // Settings with no control in the editor, or none that a listed name would tell an author about.
  seriesStyles: 'other',
  metrics: 'other',
  seriesSearch: 'other',
  youDrawIt: 'other',
  display: 'other',
  resolve: 'other',
  zIndex: 'other',
  $schema: 'other',
} as const satisfies Record<KeyOf<ChartSpec>, KeyPart>;

const MARK_KEYS = {
  // What tells one gallery type from another.
  type: 'type',
  orient: 'type',
  mirror: 'type',
  style: 'type',
  shape: 'type',
  innerRadius: 'type',
  outerRadius: 'type',
  startAngle: 'type',
  endAngle: 'type',
  normalize: 'type',
  cumulative: 'type',
  // Paint.
  fill: 'colors',
  stroke: 'colors',
  filled: 'colors',
  opacity: 'colors',
  fillOpacity: 'colors',
  fillPattern: 'colors',
  colorByDirection: 'colors',
  // Words and values drawn on or beside the marks.
  centerLabel: 'labels',
  tooltip: 'labels',
  // The shape of lines, bars and dots.
  strokeWidth: 'other',
  interpolate: 'other',
  point: 'other',
  cornerRadius: 'other',
  size: 'other',
  sizeUnit: 'other',
  clip: 'other',
  trendline: 'other',
  ticks: 'other',
  binCount: 'other',
  bandwidth: 'other',
  steps: 'other',
  dx: 'other',
  dy: 'other',
  align: 'other',
  baseline: 'other',
  fontSize: 'other',
  units: 'other',
  columns: 'other',
  other: 'other',
  weekStart: 'other',
  cellRadius: 'other',
  seatRadius: 'other',
  majorityLine: 'other',
} as const satisfies Record<KeyOf<MarkDef>, KeyPart>;

/** The final fold that several Values write belongs to the columns; the author's own steps don't. */
function transformSettings(chart: ChartSpec): Setting[] {
  const fold = columnsFold(chart);
  const authored = fold ? chart.transform?.slice(0, -1) : chart.transform;
  return [
    { part: 'columns', path: 'spec.transform.fold', value: fold },
    {
      part: 'recipe',
      path: 'spec.transform',
      value: authored?.length ? authored : undefined,
    },
  ];
}

/** What one breakpoint draws differently, filed as the same setting on the chart itself would be. */
function overrideSettings({ overrides }: ChartSpec): Setting[] {
  return Object.entries(overrides ?? {}).flatMap(([width, override]) => {
    const path = `spec.overrides.${width}`;
    return [
      ...settingsByKey(override, CHART_KEYS, path),
      ...chromeSettings(override?.chrome, `${path}.chrome`),
      ...encodingSettings(override?.encoding as ChartSpec['encoding'], `${path}.encoding`),
    ];
  });
}

/** Every setting in a chart spec except its notes, theme and document texts. */
export function chartSettings(chart: ChartSpec): Setting[] {
  const mark = typeof chart.mark === 'string' ? { type: chart.mark } : chart.mark;
  return [
    ...settingsByKey(chart, CHART_KEYS, 'spec'),
    ...settingsByKey(mark, MARK_KEYS, 'spec.mark'),
    ...encodingSettings(chart.encoding, 'spec.encoding'),
    ...transformSettings(chart),
    ...overrideSettings(chart),
  ];
}
