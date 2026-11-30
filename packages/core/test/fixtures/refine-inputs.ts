/** Representative operation inputs for the gallery round trip. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { OperationName } from '../../core/operations/types';
import { categoryField, seriesNames } from '../../core/series-style';

/** Inputs admitted by the fixture's fields and chart family. @throws {Error} When a declaration has no representative input. */
export function refineInputs(chart: ChartSpec, name: OperationName): unknown[] {
  const axes = (['x', 'y'] as const).filter((axis) => chart.encoding[axis]);
  const category = axes.find((axis) => ['nominal', 'ordinal'].includes(chart.encoding[axis]?.type ?? ''));
  const colorNames = seriesNames(chart, chart.data);
  const field = categoryField(chart);
  const first = colorNames[0] ?? (field ? String(chart.data[0]?.[field]) : undefined);
  switch (name) {
    case 'axis.setTitle': return axes.map((axis) => ({ axis, title: 'T' }));
    case 'axis.setShown': return axes.map((axis) => ({ axis, shown: false }));
    case 'axis.setFormat': return axes.map((axis) => ({ axis, format: chart.encoding[axis]?.type === 'temporal' ? '%Y' : ',.1f' }));
    case 'axis.setZeroBaseline': return axes.map((axis) => ({ axis, choice: 'true' }));
    case 'labels.setEndpointLabels': return [{ choice: 'off' }];
    case 'labels.setDataLabels': return [{ choice: 'all' }];
    case 'labels.setFormat': return 'theta' in chart.encoding ? [{ format: '.0%' }] : [{ format: ',.0f', prefix: '$', suffix: 'bn' }];
    case 'labels.setPlacement': return [{ placement: 'inside' }];
    case 'colors.setSeriesColor': return first === undefined ? [] : [{ ref: `series:${first}`, color: '#d9622b' }];
    case 'colors.setPalette': return [{ scheme: 'blue' }, { scheme: null }];
    case 'colors.setSingleColor': return colorNames.length ? [] : [{ color: '#1b7fa3' }];
    case 'colors.setHighlight': return first === undefined ? [] : [{ values: [first] }];
    case 'legend.setPosition': return [{ position: 'top' }];
    case 'legend.setShown': return [{ choice: 'off' }];
    case 'mark.setStack': return ['stacked', 'grouped', 'percent'].map((choice) => ({ choice }));
    case 'bars.setSpacing': return [{ percent: 30 }];
    case 'lines.setWidth': return [{ width: 3 }];
    case 'lines.setSeriesStyle': return [{ ref: 'series:Acme', lineStyle: 'dashed' }];
    case 'axis.setRange': return axes.filter((axis) => chart.encoding[axis]?.type === 'quantitative').flatMap((axis) => [{ axis, min: 0, max: 100 }, { axis, min: null, max: 50 }]);
    case 'axis.setTickCount': return axes.map((axis) => ({ axis, count: 5 }));
    case 'axis.setGrid': return axes.map((axis) => ({ axis, choice: 'on' }));
    case 'axis.setAffixes': return axes.map((axis) => ({ axis, prefix: '$', suffix: 'bn' }));
    case 'axis.setScaleType': return axes.filter((axis) => chart.encoding[axis]?.type === 'quantitative').map((axis) => ({axis, type:'linear'}));
    case 'axis.setTickStep': return axes.filter((axis) => chart.encoding[axis]?.type === 'quantitative').map((axis) => ({axis, step:10}));
    case 'colors.setByValue': return [{scheme:'blue'}, {scheme:null}];
    case 'colors.setHighlightColor': return [];
    case 'lines.setInterpolation': return [{curve:'linear'}];
    case 'lines.setPoints': return [{choice:'all'}];
    case 'labels.setHighlightedOnly': return [{on:false}];
    case 'labels.setEndpointAffixes': return [{prefix:'$', suffix:'bn'}];
    case 'axis.swap': return [{}];
    case 'sorting.setOrder': return category ? ['data', 'value', 'name', 'manual'].map((by) => ({ axis: category, by, descending: false, ...(by === 'manual' ? { order: [...new Set(chart.data.map((row) => String(row[chart.encoding[category]?.field ?? ''])))].reverse() } : {}) })) : [];
  }
  throw new Error(`No representative input for ${name}.`);
}
