/**
 * Every operation in the registry, run on a real chart, changes exactly the parts it should. An
 * agent refused over a part nobody set learns to accept everything, so a part too many is as wrong
 * as one too few.
 */
import type { SpecPatch } from '@opendata-ai/openchart-core';
import { compileChart, diagnoseChart } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { requiredTheme } from '../../test/fixtures/built-in-theme';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { changedParts } from '../changed-parts';
import { operations, type TypedOperationCall } from '../operations/registry';
import type { StudioProject } from '../project';
import { SOCIAL_TARGETS } from '../social-sizes';
import { chartOf } from '../spec-kind';
import {
  after,
  BARS,
  DOTS,
  GROUPED,
  INTERVALS,
  LINES,
  NEXT_ROWS,
  NOTED,
  PREPARED,
  REGIONS,
  STATE_TABLE,
  SYMBOLS,
  UPLOADED_SHAPES,
} from './operations.test-support';

type Row = [start: StudioProject, call: TypedOperationCall, parts: string[]];

const PORTRAIT = { ...SOCIAL_TARGETS[0] };
const MONTHLY = monthlyRates();
const RATE_COLUMN = { ref: 'column:Rate' } as const;
const HIGHLIGHTED = after(BARS, { name: 'colors.setHighlight', input: { values: ['Texas'] } });
const PLACED = after(NOTED, {
  name: 'social.setNoteOffset',
  input: { target: PORTRAIT, annotationId: 'new-1', dx: 8, dy: 8 },
});
const origin = {
  kind: 'opendata',
  title: 'Rates by state',
  datasets: ['bls/rates'],
  sql: 'SELECT * FROM bls/rates',
  params: [],
  retrievedAt: '2026-12-02T09:30:00Z',
  url: 'https://tryopendata.ai/datasets/bls/rates',
} as const;
const bars = chartOf(BARS.spec);
if (!bars) throw new Error('Expected the bars to be a chart.');

const SMALL_TYPE = after(BARS, {
  name: 'document.replaceSpec',
  input: { spec: { ...bars, theme: { fonts: { sizes: { axisTick: 8 } } } } },
});

/** The fix Checks offers for axis labels too small to read. */
function axisFix({ spec }: StudioProject): SpecPatch {
  const chart = chartOf(spec);
  if (!chart) throw new Error('Expected a chart.');
  const layout = compileChart(chart, { width: 640, height: 480, onWarn: () => {} });
  const fix = diagnoseChart(chart, layout).find(({ code }) => code === 'type.small-axis')?.fix;
  if (!fix) throw new Error('A chart with small axis labels must offer a fix.');
  return fix;
}

const ROWS: Row[] = [
  [BARS, { name: 'document.rename', input: { title: 'Rates rose' } }, ['title']],
  [
    BARS,
    { name: 'document.replaceSpec', input: { spec: { ...bars, height: 480, crosshair: true } } },
    ['labels', 'size'],
  ],
  [
    BARS,
    {
      name: 'data.importOpenData',
      input: {
        imported: NEXT_ROWS,
        mapping: {},
        origin: { ...origin, datasets: [...origin.datasets], params: [] },
        credit: { text: 'BLS', href: origin.url },
      },
    },
    ['source', 'data'],
  ],
  [
    BARS,
    {
      name: 'data.editSource',
      input: {
        source: BARS.source.map((row) => ({ ...row, Rate: 1 })),
        sourceFields: BARS.sourceFields,
      },
    },
    ['data'],
  ],
  [BARS, { name: 'data.setColumnType', input: { column: 'Goal', type: 'text' } }, ['data']],
  [BARS, { name: 'data.setFilter', input: { column: 'Area', value: 'West' } }, ['recipe']],
  [
    after(BARS, { name: 'data.setFilter', input: { column: 'Area', value: 'West' } }),
    { name: 'data.clearFilter', input: {} },
    ['recipe'],
  ],
  [
    STATE_TABLE,
    { name: 'data.setSummary', input: { groupby: ['Area'], field: 'Rate', op: 'mean' } },
    ['recipe', 'table'],
  ],
  [
    after(STATE_TABLE, {
      name: 'data.setSummary',
      input: { groupby: ['Area'], field: 'Rate', op: 'mean' },
    }),
    { name: 'data.clearSummary', input: {} },
    ['recipe', 'table'],
  ],
  [
    BARS,
    { name: 'data.setPreparation', input: { filter: { field: 'Area', value: 'West' } } },
    ['recipe'],
  ],
  [BARS, { name: 'data.replaceData', input: { imported: NEXT_ROWS, mapping: {} } }, ['data']],
  [
    BARS,
    { name: 'data.setCells', input: { start: { row: 0, column: 'Rate' }, cells: [['9']] } },
    ['data'],
  ],
  [BARS, { name: 'data.insertRows', input: { at: 4, count: 1 } }, ['data']],
  [BARS, { name: 'data.deleteRows', input: { rows: ['row-1'] } }, ['data']],
  [BARS, { name: 'data.addColumn', input: { name: 'Note' } }, ['data']],
  [BARS, { name: 'data.renameColumn', input: { column: 'Goal', name: 'Target' } }, ['data']],
  [BARS, { name: 'data.deleteColumn', input: { column: 'Goal' } }, ['data']],
  [BARS, { name: 'data.setColumnHidden', input: { column: 'Goal', hidden: true } }, ['data']],
  [STATE_TABLE, { name: 'data.setHeaderRow', input: { on: false } }, ['data', 'table']],
  [STATE_TABLE, { name: 'data.transpose', input: {} }, ['data', 'table']],
  [
    BARS,
    {
      name: 'recipe.setFilter',
      input: { match: 'all', conditions: [{ column: 'Rate', op: 'gt', value: '3' }] },
    },
    ['recipe'],
  ],
  [PREPARED, { name: 'recipe.clearFilter', input: { id: 'new-1' } }, ['recipe']],
  [
    STATE_TABLE,
    { name: 'recipe.stack', input: { columns: ['Rate', 'Goal'], key: 'Measure', value: 'Amount' } },
    ['recipe', 'table'],
  ],
  [
    BARS,
    { name: 'recipe.setSort', input: { by: [{ column: 'Rate', direction: 'ascending' }] } },
    ['recipe'],
  ],
  [PREPARED, { name: 'recipe.removeStep', input: { id: 'new-2' } }, ['recipe']],
  [PREPARED, { name: 'recipe.moveStep', input: { id: 'new-2', to: 0 } }, ['recipe']],
  [
    BARS,
    {
      name: 'recipe.derive',
      input: { transform: { calculate: { op: '-', field: 'Goal', field2: 'Rate' }, as: 'Gap' } },
    },
    ['recipe'],
  ],
  [LINES, { name: 'chartType.choose', input: { type: 'stacked-area' } }, ['type']],
  [
    STATE_TABLE,
    { name: 'chartType.applyFirstSuggestion', input: {} },
    ['type', 'columns', 'table'],
  ],
  [BARS, { name: 'columns.set', input: { role: 'values', columns: ['Goal'] } }, ['columns']],
  [LINES, { name: 'columns.setSmallMultiples', input: { on: true } }, ['columns']],
  [BARS, { name: 'axis.setField', input: { axis: 'x', field: 'Goal' } }, ['columns']],
  [BARS, { name: 'axis.setTitle', input: { axis: 'x', title: 'Percent' } }, ['axis:x']],
  [BARS, { name: 'axis.setShown', input: { axis: 'y', shown: false } }, ['axis:y']],
  [BARS, { name: 'axis.setFormat', input: { axis: 'x', format: ',.1f' } }, ['axis:x']],
  [BARS, { name: 'axis.setZeroBaseline', input: { axis: 'x', choice: 'true' } }, ['axis:x']],
  [
    INTERVALS,
    { name: 'axis.setIntervalEndpoint', input: { axis: 'x', field: 'Lat' } },
    ['columns'],
  ],
  [LINES, { name: 'labels.setEndpointLabels', input: { choice: 'on' } }, ['labels']],
  [BARS, { name: 'labels.setDataLabels', input: { choice: 'all' } }, ['labels']],
  [LINES, { name: 'mark.setSmallMultiples', input: { field: 'Region' } }, ['columns']],
  [
    BARS,
    { name: 'sorting.setOrder', input: { axis: 'y', by: 'name', descending: true } },
    ['axis:y'],
  ],
  [BARS, { name: 'colors.setByValue', input: { scheme: 'blue' } }, ['colors']],
  [HIGHLIGHTED, { name: 'colors.setHighlightColor', input: { color: '#b3412c' } }, ['colors']],
  [BARS, { name: 'colors.setField', input: { field: 'Area' } }, ['type', 'columns']],
  [
    BARS,
    { name: 'colors.setSeriesColor', input: { ref: 'series:Texas', color: '#b3412c' } },
    ['colors'],
  ],
  [LINES, { name: 'colors.setPalette', input: { scheme: 'blue' } }, ['colors']],
  [BARS, { name: 'colors.setSingleColor', input: { color: '#b3412c' } }, ['colors']],
  [BARS, { name: 'colors.setHighlight', input: { values: ['Texas'] } }, ['highlight']],
  [HIGHLIGHTED, { name: 'labels.setHighlightedOnly', input: { on: true } }, ['labels']],
  [LINES, { name: 'labels.setEndpointAffixes', input: { prefix: '$', suffix: '' } }, ['labels']],
  [LINES, { name: 'legend.setPosition', input: { position: 'top' } }, ['legend']],
  [LINES, { name: 'legend.setShown', input: { choice: 'off' } }, ['legend']],
  [BARS, { name: 'labels.setFormat', input: { format: ',.0f' } }, ['labels']],
  [BARS, { name: 'labels.setPlacement', input: { placement: 'inside' } }, ['labels']],
  [LINES, { name: 'lines.setInterpolation', input: { curve: 'step' } }, ['other']],
  [LINES, { name: 'lines.setPoints', input: { choice: 'all' } }, ['other']],
  [GROUPED, { name: 'mark.setStack', input: { choice: 'stacked' } }, ['type']],
  [BARS, { name: 'bars.setSpacing', input: { percent: 40 } }, ['axis:y']],
  [LINES, { name: 'lines.setWidth', input: { width: 4 } }, ['other']],
  [
    LINES,
    { name: 'lines.setSeriesStyle', input: { ref: 'series:North', lineStyle: 'dashed' } },
    ['other'],
  ],
  [LINES, { name: 'axis.setScaleType', input: { axis: 'y', type: 'log' } }, ['axis:y']],
  [BARS, { name: 'axis.setTickStep', input: { axis: 'x', step: 2 } }, ['axis:x']],
  [BARS, { name: 'axis.setRange', input: { axis: 'x', min: 0, max: 20 } }, ['axis:x']],
  [BARS, { name: 'axis.setTickCount', input: { axis: 'x', count: 4 } }, ['axis:x']],
  [BARS, { name: 'axis.setGrid', input: { axis: 'y', choice: 'on' } }, ['axis:y']],
  [BARS, { name: 'axis.setAffixes', input: { axis: 'x', prefix: '', suffix: '%' } }, ['axis:x']],
  [DOTS, { name: 'axis.swap', input: {} }, ['columns']],
  [REGIONS, { name: 'map.setPlaceIdentifier', input: { field: 'Area' } }, ['map']],
  [REGIONS, { name: 'map.setFeatureIdentifier', input: { idField: 'name' } }, ['map']],
  [REGIONS, { name: 'map.setMeasure', input: { field: 'Goal' } }, ['map']],
  [REGIONS, { name: 'map.setFormat', input: { format: ',.1f' } }, ['map']],
  [REGIONS, { name: 'map.setPalette', input: { scheme: 'purple' } }, ['colors']],
  [REGIONS, { name: 'map.setZoom', input: { zoom: true } }, ['map']],
  [REGIONS, { name: 'map.setGeography', input: { id: 'world-countries' } }, ['map']],
  [REGIONS, { name: 'map.setMatchColumns', input: { columns: ['Area'] } }, ['map']],
  [REGIONS, { name: 'map.assignRegion', input: { place: 'Texas', featureId: '06' } }, ['map']],
  [REGIONS, { name: 'map.ignorePlace', input: { places: ['Texas'], ignored: true } }, ['map']],
  [
    REGIONS,
    { name: 'map.setColorScale', input: { mode: 'stepped', method: 'quantile', classes: 4 } },
    ['colors'],
  ],
  [SYMBOLS, { name: 'map.setSymbols', input: { shape: 'square' } }, ['map']],
  [
    REGIONS,
    {
      name: 'map.uploadGeography',
      input: { type: 'choropleth', name: 'Squares', features: UPLOADED_SHAPES, idField: 'name' },
    },
    ['map'],
  ],
  [
    after(REGIONS, {
      name: 'map.uploadGeography',
      input: { type: 'choropleth', name: 'Squares', features: UPLOADED_SHAPES, idField: 'name' },
    }),
    { name: 'map.setRegionNames', input: { field: 'NAME' } },
    ['map'],
  ],
  [REGIONS, { name: 'map.setTooltip', input: { fields: ['State', 'Goal'] } }, ['map']],
  [REGIONS, { name: 'map.setKeys', input: { color: false } }, ['legend']],
  [
    STATE_TABLE,
    { name: 'tableColumn.setAlign', input: { ...RATE_COLUMN, align: 'left' } },
    ['table'],
  ],
  [STATE_TABLE, { name: 'tableColumn.setWidth', input: { ...RATE_COLUMN, width: 120 } }, ['table']],
  [STATE_TABLE, { name: 'table.setSort', input: { column: 'Rate', direction: 'desc' } }, ['table']],
  [STATE_TABLE, { name: 'table.setStickyFirstColumn', input: { sticky: true } }, ['table']],
  [STATE_TABLE, { name: 'table.setTotalRow', input: { show: true } }, ['table']],
  [STATE_TABLE, { name: 'tableColumn.move', input: { ...RATE_COLUMN, to: 0 } }, ['table']],
  [STATE_TABLE, { name: 'tableColumn.hide', input: RATE_COLUMN }, ['table']],
  [
    after(STATE_TABLE, { name: 'tableColumn.hide', input: RATE_COLUMN }),
    { name: 'table.showColumn', input: { field: 'Rate' } },
    ['table'],
  ],
  [STATE_TABLE, { name: 'table.setSearch', input: { search: true } }, ['table']],
  [STATE_TABLE, { name: 'table.setRowsPerPage', input: { rowsPerPage: 25 } }, ['table']],
  [STATE_TABLE, { name: 'table.setPhoneLayout', input: { layout: 'scroll' } }, ['table']],
  [
    STATE_TABLE,
    { name: 'tableColumn.setHeading', input: { ...RATE_COLUMN, heading: 'Share' } },
    ['table'],
  ],
  [
    STATE_TABLE,
    { name: 'tableColumn.setPriority', input: { ...RATE_COLUMN, priority: 1 } },
    ['table'],
  ],
  [
    STATE_TABLE,
    { name: 'tableColumn.setSortable', input: { ...RATE_COLUMN, sortable: false } },
    ['table'],
  ],
  [
    STATE_TABLE,
    { name: 'tableColumn.setFormat', input: { ...RATE_COLUMN, format: ',.1f' } },
    ['table'],
  ],
  [
    STATE_TABLE,
    { name: 'tableColumn.setCellVisualization', input: { ...RATE_COLUMN, visualization: 'bar' } },
    ['table'],
  ],
  [STATE_TABLE, { name: 'tableColumn.moveEarlier', input: RATE_COLUMN }, ['table']],
  [BARS, { name: 'text.set', input: { key: 'footer', text: 'Preliminary.' } }, ['notes']],
  [
    NOTED,
    {
      name: 'annotation.add',
      input: { draft: { kind: 'refline', axis: 'y', y: '12', text: 'Goal' } },
    },
    ['note:new-2'],
  ],
  [NOTED, { name: 'annotation.remove', input: { ref: 'annotation:new-1' } }, ['note:new-1']],
  [
    NOTED,
    { name: 'annotation.update', input: { ref: 'annotation:new-1', changes: { y: '14' } } },
    ['note:new-1'],
  ],
  [
    NOTED,
    {
      name: 'canvas.edit',
      input: {
        target: 'annotation:new-1',
        transaction: {
          ops: [{ op: 'add', path: '/annotations/0/offset', value: { dx: 4, dy: -8 } }],
        },
      },
    },
    ['note:new-1'],
  ],
  [BARS, { name: 'text.setAltText', input: { text: 'Texas is highest.' } }, ['alt']],
  [BARS, { name: 'tooltip.set', input: { fields: [{ field: 'Goal' }] } }, ['labels']],
  [
    after(BARS, { name: 'text.set', input: { key: 'source', text: 'BLS' } }),
    { name: 'text.setSourceLink', input: { href: 'https://www.bls.gov' } },
    ['source'],
  ],
  [BARS, { name: 'layout.setMotion', input: { choice: 'subtle' } }, ['motion']],
  [
    {
      ...BARS,
      spec: {
        ...bars,
        theme: {
          ...bars.theme,
          logo: { src: 'data:image/svg+xml,%3Csvg/%3E', width: 20, height: 20 },
        },
      },
    } as StudioProject,
    { name: 'layout.setLogo', input: { show: false } },
    ['theme'],
  ],
  [BARS, { name: 'layout.setHeight', input: { height: 480 } }, ['size']],
  [BARS, { name: 'layout.setWatermark', input: { watermark: false } }, ['theme']],
  [MONTHLY, { name: 'sequence.set', input: { sequence: springSequence() } }, ['sequence']],
  [
    { ...MONTHLY, sequence: springSequence() },
    { name: 'sequence.edit', input: { stepId: 'zoom', atMs: 7500 } },
    ['sequence'],
  ],
  [
    { ...MONTHLY, sequence: springSequence() },
    { name: 'sequence.remove', input: {} },
    ['sequence'],
  ],
  [
    NOTED,
    {
      name: 'social.setNoteOffset',
      input: { target: PORTRAIT, annotationId: 'new-1', dx: 8, dy: 8 },
    },
    ['social'],
  ],
  [
    LINES,
    { name: 'social.setLegendPosition', input: { target: PORTRAIT, position: 'top' } },
    ['social'],
  ],
  [PLACED, { name: 'social.reset', input: { targetId: PORTRAIT.id, field: 'all' } }, ['social']],
  [BARS, { name: 'theme.apply', input: { theme: requiredTheme('broadsheet') } }, ['theme']],
  [BARS, { name: 'theme.setLocale', input: { locale: 'de-DE' } }, ['theme']],
  [BARS, { name: 'theme.setDarkMode', input: { mode: 'auto' } }, ['theme']],
  [BARS, { name: 'published.setColumns', input: { columns: ['State'] } }, ['publish']],
  [BARS, { name: 'published.setGetTheData', input: { columns: ['State', 'Rate'] } }, ['publish']],
  [
    { ...BARS, published: { columns: 'chart', getTheData: ['State'] } },
    { name: 'published.turnOffGetTheData', input: {} },
    ['publish'],
  ],
  [SMALL_TYPE, { name: 'publish.applyFix', input: { patch: axisFix(SMALL_TYPE) } }, ['theme']],
];

it.each(ROWS.map(([start, call, parts]) => ({ name: call.name, start, call, parts })))(
  '$name changes $parts',
  ({ start, call, parts }) => {
    expect(changedParts(start, after(start, call))).toEqual(parts);
  },
);

it('covers every operation in the registry', () => {
  const covered = new Set<string>(ROWS.map(([, { name }]) => name));
  expect(Object.keys(operations).filter((name) => !covered.has(name))).toEqual([]);
});
