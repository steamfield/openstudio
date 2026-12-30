/** Finished designs for data edits, built with the same operations as the editor. */

import type { OperationCall } from '../../src/operations/types';
import { SOCIAL_TARGETS } from '../../src/social-sizes';
import { builtInTheme } from '../../src/theme/built-in';
import { chartProject } from './charts';
import { dataTable } from './tables-custom';

const text = {
  title: 'Quarterly sales',
  subtitle: 'Ticket sales by state',
  source: 'Transit board',
  notes: 'Preliminary figures',
  byline: 'Transit desk',
  theme: builtInTheme('broadsheet') ?? undefined,
  refine: 0,
};
const accessible: OperationCall = {
  name: 'text.setAltText',
  input: { text: 'Quarterly passenger counts' },
};
const height: OperationCall = { name: 'layout.setHeight', input: { height: 480 } };

/** A line with an annotated target, custom axes and mark paint. @throws Error for invalid edits. */
export function finishedLine(swap = false) {
  const x = swap ? 'Quarter' : '2018-01-01';
  const y = swap ? 'East' : '5.5';
  const rows = swap
    ? [
        { Quarter: 'Q1', East: 3, West: 1 },
        { Quarter: 'Q2', East: 2, West: 4 },
      ]
    : ['2019-01-01', '2020-01-01', '2021-01-01'].map((date, i) => ({ [x]: date, [y]: i + 1 }));
  return chartProject('line', {
    ...text,
    table: dataTable(rows, { roles: { labels: [x], values: [y] } }),
    edits: [
      accessible,
      height,
      { name: 'colors.setSingleColor', input: { color: '#1b6ca8' } },
      { name: 'axis.setTitle', input: { axis: 'y', title: 'Passengers' } },
      { name: 'axis.setFormat', input: { axis: 'y', format: ',.1f' } },
      { name: 'labels.setEndpointLabels', input: { choice: 'on' } },
      { name: 'tooltip.set', input: { fields: [{ field: x }, { field: y }] } },
      {
        name: 'annotation.add',
        input: { draft: { kind: 'refline', axis: 'y', y: '2', text: 'Target' } },
      },
      ...(swap
        ? [
            {
              name: 'annotation.add' as const,
              input: { draft: { kind: 'text', x: 'Q1', y: '3', text: 'First quarter' } },
            },
          ]
        : []),
    ],
  });
}

/** A table with both column and whole-table settings. @throws Error for invalid edits. */
export function finishedTable() {
  return chartProject('table', {
    ...text,
    table: dataTable([
      { North: 'South', '5.5': 8 },
      { North: 'West', '5.5': 4 },
    ]),
    edits: [
      accessible,
      { name: 'table.setStickyFirstColumn', input: { sticky: true } },
      { name: 'table.setSort', input: { column: '5.5', direction: 'desc' } },
      { name: 'table.setSearch', input: { search: true } },
      { name: 'table.setRowsPerPage', input: { rowsPerPage: 20 } },
      { name: 'table.setPhoneLayout', input: { layout: 'scroll' } },
      { name: 'tableColumn.setFormat', input: { ref: 'column:5.5', format: ',.2f' } },
      { name: 'tableColumn.setWidth', input: { ref: 'column:North', width: 125 } },
    ],
  });
}

/** Highlighted bars with a private field, a reader download, and a saved note position.
 * @throws Error when an edit is refused.
 */
export function finishedBars() {
  const target = SOCIAL_TARGETS.find((size) => size.id === 'builtin:instagram-portrait');
  const table = dataTable(
    [
      { State: 'Ohio', Sales: 4, Internal: 'A' },
      { State: 'Iowa', Sales: 6, Internal: 'B' },
    ],
    { roles: { labels: ['State'], values: ['Sales'] } },
  );
  return chartProject('bar', {
    ...text,
    table,
    edits: [
      accessible,
      height,
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', x: '4', y: 'Ohio', text: 'New service' } },
      },
      { name: 'social.setNoteOffset', input: { target, annotationId: 'note-1', dx: 6, dy: 9 } },
      { name: 'colors.setHighlight', input: { values: ['Ohio'], color: '#1b6ca8' } },
      { name: 'axis.setTitle', input: { axis: 'x', title: 'Tickets' } },
      { name: 'axis.setFormat', input: { axis: 'x', format: ',.1f' } },
      { name: 'axis.setTitle', input: { axis: 'y', title: 'Home state' } },
      { name: 'axis.setShown', input: { axis: 'y', shown: false } },
      { name: 'labels.setDataLabels', input: { choice: 'all' } },
      { name: 'labels.setFormat', input: { format: ',.1f', prefix: '$' } },
      { name: 'bars.setSpacing', input: { percent: 23 } },
      {
        name: 'tooltip.set',
        input: { fields: [{ field: 'Sales', title: 'Revenue', format: ',.2f' }] },
      },
      { name: 'layout.setMotion', input: { choice: 'off' } },
      { name: 'layout.setWatermark', input: { watermark: false } },
      { name: 'text.setSourceLink', input: { href: 'https://example.org/tickets' } },
      { name: 'data.setColumnHidden', input: { column: 'Internal', hidden: true } },
      {
        name: 'recipe.setFilter',
        input: { match: 'all', conditions: [{ column: 'Sales', op: 'gt', value: '0' }] },
      },
      { name: 'published.setColumns', input: { columns: ['State', 'Sales'] } },
      { name: 'published.setGetTheData', input: { columns: ['State', 'Sales'] } },
    ],
  });
}

/** A map with real state names and matching generated boundaries. @throws Error on invalid edits. */
export function finishedMap() {
  const table = dataTable([
    { State: 'Ohio', Sales: 4 },
    { State: 'Iowa', Sales: 6 },
  ]);
  return chartProject('choropleth', {
    ...text,
    table,
    geography: 'us-states',
    edits: [accessible, height, { name: 'map.setFormat', input: { format: ',.2f' } }],
  });
}

/** A timed, grouped line with a styled series and a legend. @throws Error on invalid edits. */
export function finishedSequence() {
  const table = dataTable(
    [
      { Date: '2023-01-01', State: 'Ohio', Sales: 4 },
      { Date: '2024-01-01', State: 'Iowa', Sales: 6 },
    ],
    { roles: { labels: ['Date'], values: ['Sales'], groupBy: ['State'] } },
  );
  return chartProject('line', {
    ...text,
    table,
    edits: [
      accessible,
      height,
      {
        name: 'lines.setSeriesStyle',
        input: { ref: 'series:Ohio', lineStyle: 'dashed', strokeWidth: 3 },
      },
      { name: 'legend.setPosition', input: { position: 'right' } },
      {
        name: 'sequence.set',
        input: {
          sequence: {
            version: 1,
            start: 'visible',
            steps: [{ id: 'start', name: 'All states', atMs: 1000, durationMs: 500, spec: {} }],
          },
        },
      },
    ],
  });
}

/** Three measures pasted side by side, with a custom line and a hidden time axis.
 * @throws Error if a chart edit fails.
 */
export function channelSales() {
  return chartProject('line', {
    ...text,
    table: dataTable(
      [
        { Month: '2024-01-01', Online: 12, Retail: 18, Wholesale: 7 },
        { Month: '2024-02-01', Online: 22, Retail: 16, Wholesale: 9 },
        { Month: '2024-03-01', Online: 30, Retail: 15, Wholesale: 11 },
      ],
      { roles: { labels: ['Month'], values: ['Online', 'Retail', 'Wholesale'] } },
    ),
    edits: [
      accessible,
      height,
      { name: 'axis.setTitle', input: { axis: 'y', title: 'Units sold' } },
      { name: 'axis.setFormat', input: { axis: 'y', format: ',.1f' } },
      { name: 'axis.setAffixes', input: { axis: 'y', prefix: '$', suffix: '' } },
      { name: 'axis.setShown', input: { axis: 'x', shown: false } },
      { name: 'labels.setEndpointLabels', input: { choice: 'on' } },
      {
        name: 'lines.setSeriesStyle',
        input: { ref: 'series:Online', lineStyle: 'dashed', strokeWidth: 3 },
      },
      { name: 'colors.setHighlight', input: { values: ['Online'], color: '#ff8800' } },
      {
        name: 'annotation.add',
        input: { draft: { kind: 'refline', axis: 'y', y: '20', text: 'Goal' } },
      },
      { name: 'layout.setMotion', input: { choice: 'off' } },
    ],
  });
}
