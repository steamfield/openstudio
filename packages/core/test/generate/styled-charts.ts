/** Finished charts for exploring Refine without losing unrelated work. */
import { SOCIAL_TARGETS } from '../../src/social-sizes';
import { authored } from '../fixtures/refine-assertions';

/** A sales chart with custom colors, notes and a separate social placement. */
export function styledChart(type: 'line' | 'bar' | 'stacked-bar' | 'stacked-area' | 'dot') {
  const horizontal = type === 'bar' || type === 'stacked-bar' || type === 'dot';
  const project = authored(type, (chart) => {
    const value = horizontal ? chart.encoding.x : chart.encoding.y;
    if (!value) throw Error('Expected a sales axis');
    value.axis = { title: 'Sales', grid: true, format: '$,.0f', tickCount: 5, labelSuffix: 'm' };
    value.scale = { zero: false };
    chart.height = 480;
    chart.chrome = {
      title: 'Sales by company',
      subtitle: 'Annual totals',
      source: 'Annual accounts',
    };
    chart.a11y = { description: 'Acme sales increased.' };
    chart.annotations = [
      { type: 'refline', id: 'target', label: 'Target', ...(horizontal ? { x: 400 } : { y: 400 }) },
      {
        type: 'text',
        id: 'first',
        text: 'First sale',
        ...(horizontal
          ? { x: 20, y: type === 'bar' || type === 'dot' ? 'Acme' : '2023-01-01' }
          : { x: '2023-01-01', y: 20 }),
      },
    ];
    chart.encoding.color = {
      type: 'nominal',
      field: 'company',
      scale: { domain: ['Acme', 'Beta'], range: ['steelblue', 'orange'] },
      highlight: ['Acme'],
    };
    if (type === 'stacked-area') chart.encoding.color.scale = { scheme: 'green' };
    if (type === 'line') {
      chart.mark = { type: 'line', point: true, interpolate: 'linear' };
      chart.endpointLabels = { show: true, format: '$,.1f', suffix: 'm' };
      chart.seriesStyles = { Acme: { lineStyle: 'dashed' } };
      chart.legend = { show: true, position: 'top', columns: 2 };
    } else {
      delete chart.seriesStyles;
      if (horizontal && type !== 'dot')
        chart.labels = { density: 'all', format: '$,.1f', suffix: 'm', placement: 'inside' };
    }
    if (type === 'bar' && chart.encoding.y) chart.encoding.y.sort = '-x';
  });
  return {
    ...project,
    socialLayouts: [
      { target: SOCIAL_TARGETS[0], noteOffsets: [{ annotationId: 'first', dx: 5, dy: 10 }] },
    ],
  };
}
