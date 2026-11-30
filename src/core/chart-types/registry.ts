/** Ordered gallery metadata joined with the chart families' behavior. */

import type { ChartTypeId } from '../chart-type';
import { barBehaviors } from './bars';
import { columnBehaviors } from './columns';
import { distributionBehaviors } from './distribution';
import { lineBehaviors } from './lines';
import { partBehaviors } from './parts';
import { pointBehaviors } from './points';
import { tableBehaviors } from './table';
import type { ChartTypeDef, GalleryGroup, GalleryTypeId, RoleDef } from './types';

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
const groupBy: RoleDef = {
  id: 'groupBy',
  label: 'Group by',
  accepts: ['text'],
  min: 1,
  max: 1,
  stacks: false,
};
const optionalGroup: RoleDef = { ...groupBy, min: 0 };

/** Every gallery type in group and tile order, with its final role contracts. */
export const CHART_TYPES: readonly ChartTypeDef[] = [
  {
    id: 'bar',
    name: 'Bar',
    plural: 'Bar charts',
    group: 'Bars',
    roles: [labels, values],
    channels: { labels: 'y', values: 'x' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors.bar,
  },
  {
    id: 'stacked-bar',
    name: 'Stacked bar',
    plural: 'Stacked bar charts',
    group: 'Bars',
    roles: [labels, values, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors['stacked-bar'],
  },
  {
    id: 'grouped-bar',
    name: 'Grouped bar',
    plural: 'Grouped bar charts',
    group: 'Bars',
    roles: [labels, values, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors['grouped-bar'],
  },
  {
    id: 'split-bars',
    name: 'Split bars',
    plural: 'Split bar charts',
    group: 'Bars',
    roles: [labels, values, groupBy],
    channels: { labels: 'y', values: 'x', groupBy: 'column' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors['split-bars'],
  },
  {
    id: 'lollipop',
    name: 'Lollipop',
    plural: 'Lollipop charts',
    group: 'Bars',
    roles: [textLabels, values, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors.lollipop,
  },
  {
    id: 'dot',
    name: 'Dot plot',
    plural: 'Dot plots',
    group: 'Bars',
    roles: [textLabels, values, optionalGroup],
    channels: { labels: 'y', values: 'x', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...barBehaviors.dot,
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
    ...barBehaviors.range,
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
    ...columnBehaviors.column,
  },
  {
    id: 'stacked-column',
    name: 'Stacked column',
    plural: 'Stacked column charts',
    group: 'Columns',
    roles: [dateLabels, values, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...columnBehaviors['stacked-column'],
  },
  {
    id: 'grouped-column',
    name: 'Grouped column',
    plural: 'Grouped column charts',
    group: 'Columns',
    roles: [dateLabels, values, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...columnBehaviors['grouped-column'],
  },
  {
    id: 'line',
    name: 'Line',
    plural: 'Line charts',
    group: 'Lines and areas',
    roles: [lineLabels, values, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: true,
    refine: [],
    ...lineBehaviors.line,
  },
  {
    id: 'area',
    name: 'Area',
    plural: 'Area charts',
    group: 'Lines and areas',
    roles: [lineLabels, values, optionalGroup],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...lineBehaviors.area,
  },
  {
    id: 'stacked-area',
    name: 'Stacked area',
    plural: 'Stacked area charts',
    group: 'Lines and areas',
    roles: [lineLabels, values, groupBy],
    channels: { labels: 'x', values: 'y', groupBy: 'color' },
    smallMultiples: false,
    refine: [],
    ...lineBehaviors['stacked-area'],
  },
  {
    id: 'pie',
    name: 'Pie',
    plural: 'Pie charts',
    group: 'Parts of a whole',
    roles: [textLabels, values],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [],
    ...partBehaviors.pie,
  },
  {
    id: 'donut',
    name: 'Donut',
    plural: 'Donut charts',
    group: 'Parts of a whole',
    roles: [textLabels, values],
    channels: { labels: 'color', values: 'theta' },
    smallMultiples: true,
    refine: [],
    ...partBehaviors.donut,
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
    ...distributionBehaviors.histogram,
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
    ...pointBehaviors.point,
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
    ...tableBehaviors.table,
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
  { name: 'Parts of a whole', types: ['pie', 'donut'] },
  { name: 'Distribution', types: ['histogram'] },
  { name: 'Correlation', types: ['point'] },
  { name: 'Tables and maps', types: ['table'] },
];

/** Returns a gallery definition, or undefined for map and custom charts. */
export function chartTypeDef(id: ChartTypeId): ChartTypeDef | undefined {
  return CHART_TYPES.find((def) => def.id === id);
}
