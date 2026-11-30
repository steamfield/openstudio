/**
 * Static gallery metadata with no behavior, so family modules can read their own
 * names and roles without importing the registry (which imports them).
 */

import type { ChartTypeId } from '../chart-type';
import type { ChartTypeMetadata, GalleryGroup, GalleryTypeId, RoleDef } from './types';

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
    refine: [],
  },
  {
    id: 'stacked-bar',
    name: 'Stacked bar',
    plural: 'Stacked bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'grouped-bar',
    name: 'Grouped bar',
    plural: 'Grouped bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'split-bars',
    name: 'Split bars',
    plural: 'Split bar charts',
    group: 'Bars',
    roles: [labels, stackedValues, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'column' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'lollipop',
    name: 'Lollipop',
    plural: 'Lollipop charts',
    group: 'Bars',
    roles: [textLabels, stackedValues, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'dot',
    name: 'Dot plot',
    plural: 'Dot plots',
    group: 'Bars',
    roles: [textLabels, stackedValues, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'range',
    name: 'Range plot',
    plural: 'Range plots',
    group: 'Bars',
    roles: [textLabels, { ...values, label: 'Start' }, { ...values, id: 'end', label: 'End' }],
    channels: { labels: 'y', values: 'x', end: 'x2' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'column',
    name: 'Column',
    plural: 'Column charts',
    group: 'Columns',
    roles: [labels, values],
    channels: { labels: 'x', values: 'y' },
    smallMultiples: true,
    refine: [],
  },
  {
    id: 'stacked-column',
    name: 'Stacked column',
    plural: 'Stacked column charts',
    group: 'Columns',
    roles: [dateLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'grouped-column',
    name: 'Grouped column',
    plural: 'Grouped column charts',
    group: 'Columns',
    roles: [dateLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'line',
    name: 'Line',
    plural: 'Line charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: true,
    refine: [],
  },
  {
    id: 'area',
    name: 'Area',
    plural: 'Area charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'stacked-area',
    name: 'Stacked area',
    plural: 'Stacked area charts',
    group: 'Lines and areas',
    roles: [lineLabels, stackedValues, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
  },
  {
    id: 'pie',
    name: 'Pie',
    plural: 'Pie charts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [],
  },
  {
    id: 'donut',
    name: 'Donut',
    plural: 'Donut charts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [],
  },
  {
    id: 'election-donut',
    name: 'Election donut',
    plural: 'Election donuts',
    group: 'Parts of a whole',
    roles: [textLabels, stackedValues],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [],
  },
  {
    id: 'histogram',
    name: 'Histogram',
    plural: 'Histograms',
    group: 'Distribution',
    roles: [values],
    channels: { values: 'x' },
    smallMultiples: false,
    refine: [],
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
    refine: [],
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
  { name: 'Tables and maps', types: ['table'] },
];

/** Returns a gallery type's metadata, or undefined for map and custom charts. */
export function chartTypeMetadata(id: ChartTypeId): ChartTypeMetadata | undefined {
  return CHART_TYPE_METADATA.find((meta) => meta.id === id);
}
