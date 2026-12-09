/**
 * Static gallery metadata with no behavior, so family modules can read their own
 * names and roles without importing the registry (which imports them).
 */

import type { ChartTypeId } from '../chart-type';
import type { ChartTypeMetadata, GalleryGroup, GalleryTypeId, RoleDef } from './types';

const AXES = [
  'axis.setTitle',
  'axis.setShown',
  'axis.setFormat',
  'axis.setZeroBaseline',
  'axis.setRange',
  'axis.setTickCount',
  'axis.setGrid',
  'axis.setAffixes',
  'axis.setTickStep',
] as const;
const VALUE_LABELS = ['labels.setDataLabels'] as const;
const END_LABELS = ['labels.setEndpointLabels', 'labels.setEndpointAffixes'] as const;
const BAR_COLORS = [
  'colors.setSingleColor',
  'colors.setSeriesColor',
  'colors.setPalette',
  'colors.setHighlight',
  'colors.setHighlightColor',
] as const;
const SERIES_COLORS = [
  'colors.setSeriesColor',
  'colors.setPalette',
  'colors.setSingleColor',
  'colors.setHighlight',
] as const;
const SLICE_COLORS = ['colors.setSeriesColor', 'colors.setPalette', 'colors.setHighlight'] as const;
const STACK_COLORS = SLICE_COLORS;
const SORTING = ['sorting.setOrder'] as const;
const LEGEND = ['legend.setPosition', 'legend.setShown'] as const;

const axes = { section: 'axes', operations: AXES } as const;
const scaleAxes = { section: 'axes', operations: [...AXES, 'axis.setScaleType'] } as const;
const pointAxes = {
  section: 'axes',
  operations: [...AXES, 'axis.swap', 'axis.setScaleType'],
} as const;
const swapAxes = { section: 'axes', operations: [...AXES, 'axis.swap'] } as const;
const valueBarColors = {
  section: 'colors',
  operations: [...BAR_COLORS, 'colors.setByValue'],
} as const;
const barColors = { section: 'colors', operations: BAR_COLORS } as const;
const seriesColors = { section: 'colors', operations: SERIES_COLORS } as const;
const sliceColors = { section: 'colors', operations: SLICE_COLORS } as const;
const stackColors = { section: 'colors', operations: STACK_COLORS } as const;
const singleColor = { section: 'colors', operations: ['colors.setSingleColor'] } as const;
const valueLabels = { section: 'labels', operations: VALUE_LABELS } as const;
const formatLabels = {
  section: 'labels',
  operations: [...VALUE_LABELS, 'labels.setFormat'],
} as const;
const barLabels = {
  section: 'labels',
  operations: [...VALUE_LABELS, 'labels.setFormat', 'labels.setPlacement'],
} as const;
const highlightBarLabels = {
  section: 'labels',
  operations: [...barLabels.operations, 'labels.setHighlightedOnly'],
} as const;
const bars = { section: 'bars', operations: ['bars.setSpacing'] } as const;
const stackedBars = { section: 'bars', operations: ['mark.setStack', 'bars.setSpacing'] } as const;
const lines = {
  section: 'lines',
  operations: [
    'lines.setWidth',
    'lines.setSeriesStyle',
    'lines.setInterpolation',
    'lines.setPoints',
  ],
} as const;
const endLabels = { section: 'labels', operations: END_LABELS } as const;
const areas = {
  section: 'areas',
  operations: ['mark.setStack'],
} as const;
const sorting = { section: 'sorting', operations: SORTING } as const;
const geography = {
  section: 'geography',
  operations: ['map.setGeography', 'map.setMatchColumns'],
} as const;
const match = { section: 'match', operations: ['map.assignRegion', 'map.ignorePlace'] } as const;
const mapColor = {
  section: 'color',
  operations: ['map.setMeasure', 'map.setPalette', 'map.setColorScale'],
} as const;
const symbols = { section: 'symbols', operations: ['map.setSymbols'] } as const;
const readers = {
  section: 'readers',
  operations: ['map.setTooltip', 'map.setKeys', 'map.setZoom'],
} as const;
const legend = { section: 'legend', operations: LEGEND } as const;

const labels: RoleDef = {
  id: 'labels',
  label: 'Labels',
  accepts: ['text', 'date'],
  min: 1,
  max: 1,
  stacks: false,
};
const textLabels: RoleDef = { ...labels, accepts: ['text'] };
const dateLabels: RoleDef = { ...labels, accepts: ['date', 'text'] };
const lineLabels: RoleDef = { ...labels, accepts: ['date', 'text', 'number'] };
const values: RoleDef = {
  id: 'values',
  label: 'Values',
  accepts: ['number'],
  min: 1,
  max: 1,
  stacks: false,
};
const stackedValues: RoleDef = { ...values, stacks: true };
const groupBy: RoleDef = {
  id: 'groupBy',
  label: 'Group by',
  accepts: ['text'],
  min: 1,
  max: 1,
  stacks: false,
};
const optionalGroup: RoleDef = { ...groupBy, min: 0 };

/** Every gallery type's static metadata in group and tile order, with its final role contracts. */
export const CHART_TYPE_METADATA: readonly ChartTypeMetadata[] = [
  {
    id: 'bar',
    name: 'Bar',
    plural: 'Bar charts',
    group: 'Bars',
    roles: [labels, values],
    channels: { labels: 'y', values: 'x' },
    smallMultiples: false,
    refine: [axes, valueBarColors, highlightBarLabels, bars, sorting],
  },
  {
    id: 'stacked-bar',
    name: 'Stacked bar',
    plural: 'Stacked bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, stackColors, barLabels, stackedBars, sorting, legend],
  },
  {
    id: 'grouped-bar',
    name: 'Grouped bar',
    plural: 'Grouped bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, stackColors, barLabels, stackedBars, sorting, legend],
  },
  {
    id: 'split-bars',
    name: 'Split bars',
    plural: 'Split bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'column' },
    smallMultiples: false,
    refine: [axes, barColors, barLabels, bars, sorting],
  },
  {
    id: 'lollipop',
    name: 'Lollipop',
    plural: 'Lollipop charts',
    group: 'Bars',
    roles: [textLabels, stackedValues, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, seriesColors, formatLabels, sorting, legend],
  },
  {
    id: 'dot',
    name: 'Dot plot',
    plural: 'Dot plots',
    group: 'Bars',
    roles: [textLabels, stackedValues, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [swapAxes, seriesColors, formatLabels, sorting, legend],
  },
  {
    id: 'range',
    name: 'Range plot',
    plural: 'Range plots',
    group: 'Bars',
    roles: [textLabels, { ...values, label: 'Start' }, { ...values, id: 'end', label: 'End' }],
    channels: { labels: 'y', values: 'x', end: 'x2' },
    smallMultiples: false,
    refine: [axes, singleColor, formatLabels, sorting],
  },
  {
    id: 'column',
    name: 'Column',
    plural: 'Column charts',
    group: 'Columns',
    roles: [labels, values],
    channels: { labels: 'x', values: 'y' },
    smallMultiples: true,
    refine: [axes, valueBarColors, highlightBarLabels, bars, sorting],
  },
  {
    id: 'stacked-column',
    name: 'Stacked column',
    plural: 'Stacked column charts',
    group: 'Columns',
    roles: [dateLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, stackColors, barLabels, stackedBars, sorting, legend],
  },
  {
    id: 'grouped-column',
    name: 'Grouped column',
    plural: 'Grouped column charts',
    group: 'Columns',
    roles: [dateLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, stackColors, barLabels, stackedBars, sorting, legend],
  },
  {
    id: 'line',
    name: 'Line',
    plural: 'Line charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: true,
    refine: [scaleAxes, seriesColors, endLabels, lines, legend],
  },
  {
    id: 'area',
    name: 'Area',
    plural: 'Area charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, seriesColors, endLabels, areas, legend],
  },
  {
    id: 'stacked-area',
    name: 'Stacked area',
    plural: 'Stacked area charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [axes, seriesColors, endLabels, areas, legend],
  },
  {
    id: 'pie',
    name: 'Pie',
    plural: 'Pie charts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [sliceColors, formatLabels, legend],
  },
  {
    id: 'donut',
    name: 'Donut',
    plural: 'Donut charts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [sliceColors, formatLabels, legend],
  },
  {
    id: 'election-donut',
    name: 'Election donut',
    plural: 'Election donuts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [sliceColors, formatLabels, legend],
  },
  {
    id: 'histogram',
    name: 'Histogram',
    plural: 'Histograms',
    group: 'Distribution',
    roles: [values],
    channels: { values: 'x' },
    smallMultiples: false,
    refine: [axes, singleColor, valueLabels],
  },
  {
    id: 'point',
    name: 'Scatter',
    plural: 'Scatter plots',
    group: 'Correlation',
    roles: [
      { ...values, id: 'x', label: 'X' },
      { ...values, id: 'y', label: 'Y' },
      { ...values, id: 'size', label: 'Size', min: 0 },
      optionalGroup,
    ],
    channels: { x: 'x', y: 'y', size: 'size', groupBy: 'color' },
    smallMultiples: false,
    refine: [pointAxes, seriesColors, valueLabels, legend],
  },
  {
    id: 'table',
    name: 'Table',
    plural: 'Tables',
    group: 'Tables and maps',
    roles: [],
    channels: {},
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'choropleth',
    name: 'Choropleth map',
    plural: 'Choropleth maps',
    group: 'Tables and maps',
    roles: [],
    channels: {},
    smallMultiples: false,
    refine: [geography, match, mapColor, readers],
  },
  {
    id: 'symbolMap',
    name: 'Symbol map',
    plural: 'Symbol maps',
    group: 'Tables and maps',
    roles: [],
    channels: {},
    smallMultiples: false,
    // Match applies only while symbols stand on regions; the interface hides it otherwise.
    refine: [geography, match, symbols, readers],
  },
];

/** The seven gallery groups in display order, with each tile listed once. */
export const GALLERY_GROUPS: { name: GalleryGroup; types: GalleryTypeId[] }[] = [
  {
    name: 'Bars',
    types: ['bar', 'stacked-bar', 'grouped-bar', 'split-bars', 'lollipop', 'dot', 'range'],
  },
  { name: 'Columns', types: ['column', 'stacked-column', 'grouped-column'] },
  { name: 'Lines and areas', types: ['line', 'area', 'stacked-area'] },
  { name: 'Parts of a whole', types: ['pie', 'donut', 'election-donut'] },
  { name: 'Distribution', types: ['histogram'] },
  { name: 'Correlation', types: ['point'] },
  { name: 'Tables and maps', types: ['table', 'choropleth', 'symbolMap'] },
];

/** Returns a gallery type's metadata, or undefined for map and custom charts. */
export function chartTypeMetadata(id: ChartTypeId): ChartTypeMetadata | undefined {
  return CHART_TYPE_METADATA.find((meta) => meta.id === id);
}
