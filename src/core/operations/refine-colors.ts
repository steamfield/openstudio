/** Color operations shared by Refine and scripts. */
import {
  type ChartSpec,
  type EncodingChannel,
  SEQUENTIAL_PALETTES,
  SUPPORTED_SCHEME_NAMES,
} from '@opendata-ai/openchart-core';
import { deriveChartType, markOf } from '../chart-type';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { highlightOf } from '../refine/color-controls';
import { requireRefineOperation } from '../refine/controls';
import { paletteName } from '../refine/palettes';
import { categoryField, seriesNames, withSeriesColor } from '../series-style';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  type RefInput,
  readNullable,
  readOneOf,
  readRef,
  readString,
  readStringList,
} from './define';
import { chartEdit } from './refine-chart-edit';
import { checkedEncoding, withNominalField } from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

function hexColor(input: unknown): string {
  const color = readString(input, 'color');
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color))
    throw new OperationInputError('“color” must be a six-digit hex color beginning with #.');
  return (
    color.length === 4 ? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}` : color
  ).toLowerCase();
}

function seriesColorInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  return { ref, color: hexColor(input) };
}

function colorNoun(chart: ChartSpec): 'bar' | 'column' | 'series' {
  const type = deriveChartType(chart);
  return type === 'column' ? 'column' : ['bar', 'split-bars'].includes(type) ? 'bar' : 'series';
}

function withPalette(chart: ChartSpec, scheme: string | null): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color))
    throw new OperationRefusedError('This chart has one color. Color the bars by category first.');
  const next = { ...color, scale: { ...color.scale } };
  delete next.scale.range;
  delete next.highlight;
  if (scheme === null) delete next.scale.scheme;
  else next.scale.scheme = scheme;
  return checkedEncoding(chart, { ...chart.encoding, color: next });
}

function withSingleColor(chart: ChartSpec, color: string): ChartSpec {
  if (seriesField(chart))
    throw new OperationRefusedError(
      'One color would merge the series. Use Highlight, or remove Group by in Columns.',
    );
  const encoding = { ...chart.encoding };
  delete encoding.color;
  const next = checkedEncoding(chart, encoding);
  const mark = typeof chart.mark === 'string' ? { type: chart.mark } : { ...chart.mark };
  if ('color' in mark) delete mark.color;
  if ('fill' in mark) delete mark.fill;
  if ('stroke' in mark) delete mark.stroke;
  if (mark.type === 'line') next.mark = { ...mark, stroke: color };
  else if (mark.type === 'area') next.mark = { ...mark, fill: color, stroke: color };
  else next.mark = { ...mark, fill: color };
  return next;
}

function highlightChannel(chart: ChartSpec): EncodingChannel {
  const color = chart.encoding.color;
  if (color && 'field' in color) return color;
  const field = categoryField(chart);
  const category = [chart.encoding.x, chart.encoding.y].find((channel) => channel?.field === field);
  const categoryType = category?.type;
  if (
    field &&
    (categoryType === 'nominal' ||
      categoryType === 'ordinal' ||
      (deriveChartType(chart) === 'column' && categoryType === 'temporal'))
  )
    return { field, type: 'nominal', legend: null };
  throw new OperationRefusedError(
    'Highlight needs series or categories. Choose a Group by column in Chart type first.',
  );
}

function withHighlight(chart: ChartSpec, values: string[]): ChartSpec {
  if (!values.length) {
    const color = chart.encoding.color;
    if (!color || !('field' in color)) return chart;
    const next = { ...color };
    delete next.highlight;
    return checkedEncoding(chart, { ...chart.encoding, color: next });
  }
  const color = highlightChannel(chart);
  const names = seriesNames(
    checkedEncoding(chart, { ...chart.encoding, color }),
    encodingRows(chart),
  );
  for (const value of values) {
    if (!names.includes(value))
      throw new OperationRefusedError(
        `There is no ${value || 'blank'} ${colorNoun(chart)} in this chart.`,
      );
  }
  const next = { ...color, highlight: values };
  if (color.scale) {
    next.scale = { ...color.scale };
    delete next.scale.range;
    delete next.scale.scheme;
  }
  return checkedEncoding(chart, { ...chart.encoding, color: next });
}

/** Color operation definitions. @throws Through each operation's parse and run. */
export const refineColorOperations = [
  defineOperation({
    name: 'colors.setByValue',
    callInput: callInput<{ scheme: string | null }>(),
    parse: (input) => ({
      scheme: readNullable(input, 'scheme', (value, field) =>
        readOneOf(value, field, Object.keys(SEQUENTIAL_PALETTES)),
      ),
    }),
    label: ({ scheme }, project) =>
      scheme === null
        ? 'Stop coloring by value'
        : `Color the ${deriveChartType(project.spec) === 'column' ? 'columns' : 'bars'} by value with the ${paletteName(scheme)} palette`,
    run: () => {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'colors.setHighlightColor',
    callInput: callInput<{ color: string }>(),
    parse: (input) => ({ color: hexColor(input) }),
    label: ({ color }) => `Set the highlight color to ${color}`,
    run: () => {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'colors.setField',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Color by ${field}` : 'Use one color'),
    run: (project, field) =>
      chartEdit(project, (chart) =>
        checkedEncoding(chart, withNominalField(chart, 'color', field)),
      ),
  }),
  defineOperation({
    name: 'colors.setSeriesColor',
    callInput: callInput<{ ref: RefInput; color: string }>(),
    parse: seriesColorInput,
    label: ({ ref, color }, project) => {
      const chart = chartOf(project.spec);
      return `Set the ${ref.name || 'blank'} ${chart ? colorNoun(chart) : 'series'} color to ${color}`;
    },
    run: (project, { ref, color }) => {
      requireRefineOperation(project, 'colors.setSeriesColor');
      return chartEdit(project, (chart) => withSeriesColor(chart, ref.name, color));
    },
  }),
  defineOperation({
    name: 'colors.setPalette',
    callInput: callInput<{ scheme: string | null }>(),
    parse: (input) => ({
      scheme: readNullable(input, 'scheme', (value, field) =>
        readOneOf(value, field, SUPPORTED_SCHEME_NAMES),
      ),
    }),
    label: ({ scheme }, project) => {
      const chart = chartOf(project.spec);
      const label =
        scheme === null ? 'Use the theme palette' : `Use the ${paletteName(scheme)} palette`;
      return label + (chart && highlightOf(chart).length ? ' and turn off highlight' : '');
    },
    run: (project, { scheme }) => {
      requireRefineOperation(project, 'colors.setPalette');
      return chartEdit(project, (chart) => withPalette(chart, scheme));
    },
  }),
  defineOperation({
    name: 'colors.setSingleColor',
    callInput: callInput<{ color: string }>(),
    parse: (input) => ({ color: hexColor(input) }),
    label: ({ color }) => `Use one color, ${color}`,
    run: (project, { color }) => {
      requireRefineOperation(project, 'colors.setSingleColor');
      return chartEdit(project, (chart) => withSingleColor(chart, color));
    },
  }),
  defineOperation({
    name: 'colors.setHighlight',
    callInput: callInput<{ values: string[] }>(),
    parse: (input) => ({ values: readStringList(input, 'values') }),
    label: ({ values }, project) => {
      if (!values.length) return 'Turn off highlight';
      if (values.length === 1) return `Highlight ${values[0]}`;
      const chart = chartOf(project.spec);
      const noun = chart && markOf(chart) === 'arc' ? 'slice' : chart ? colorNoun(chart) : 'series';
      return `Highlight ${values.length} ${noun === 'series' ? noun : `${noun}s`}`;
    },
    run: (project, { values }) => {
      requireRefineOperation(project, 'colors.setHighlight');
      return chartEdit(project, (chart) => withHighlight(chart, values));
    },
  }),
] as const satisfies readonly AnyOperationDef[];
