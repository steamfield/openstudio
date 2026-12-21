/** The actual summary rows and plot room in the stacked agents chart. */
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { expect, test } from 'vitest';
import { buildAgentSession } from './agent-session';
import { stackedSpec } from './stacked-spec';

test('the highlighted summary draws only Renewables and gives the unused rows back to the plot', () => {
  const drawings = buildAgentSession().turns.map((turn) => {
    const spec = stackedSpec(turn.end.project);
    if ('type' in spec) return spec.type;
    const svg = renderStaticSVG(spec, { width: 335, height: 480 });
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const plot = document.querySelector('clipPath rect');
    if (!plot) throw new Error('The agents chart has no plot clip.');
    const rows = [...document.querySelectorAll('text.oc-series-summary')].map((row) => ({
      y: Number(row.getAttribute('y')),
      text: row.textContent,
    }));
    return { rows, plotHeight: Number(plot.getAttribute('height')) };
  });
  const all = [
    { y: 362, text: 'Coal · 26.2' },
    { y: 377.6, text: 'Oil · 31.5' },
    { y: 393.2, text: 'Gas · 23.6' },
    { y: 408.8, text: 'Nuclear · 3.9' },
    { y: 424.4, text: 'Renewables · 14.8' },
  ];
  expect(drawings).toEqual([
    'table',
    { rows: all, plotHeight: 180.1 },
    // The narrow Pandemic range now reserves a label row above the plot.
    { rows: all, plotHeight: 148.5 },
    { rows: [{ y: 424.4, text: 'Renewables · 14.8' }], plotHeight: 210.9 },
    { rows: [{ y: 412, text: 'Renewables · 14.8' }], plotHeight: 174.35 },
  ]);
});
