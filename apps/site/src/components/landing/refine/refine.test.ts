// @vitest-environment node
/** The real Astro section's stills, including its wiring to the shared end state. */
import reactRenderer from '@astrojs/react/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { REFINE_AXIS_TITLE, REFINE_PHONE_HEIGHT, REFINE_TITLE } from '../../../landing/refine';
import Refine from './Refine.astro';

it('server-renders the end-state line chart at both still sizes with its axis title field', async () => {
  const container = await AstroContainer.create();
  container.addServerRenderer({ renderer: reactRenderer });
  const window = new Window();
  try {
    window.document.body.innerHTML = await container.renderToString(Refine);
    const charts = [...window.document.querySelectorAll('[role="img"]')];
    const name = `Line chart showing ${REFINE_TITLE} across 8 categories with 5 series (Oil, Natural Gas, Coal, Renewables, Nuclear) (40 data points)`;
    expect(
      charts.map((chart) => ({
        name: chart.getAttribute('aria-label'),
        box: chart.closest('svg')?.getAttribute('viewBox'),
      })),
    ).toEqual([
      { name, box: `0 0 335 ${REFINE_PHONE_HEIGHT}` },
      { name, box: '0 0 880 440' },
    ]);
    // The phone still names every series in a legend; the desktop one labels the lines' ends.
    const series = ['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'];
    expect(
      charts.map((chart) => {
        const entries = chart.closest('svg')?.querySelectorAll('[data-legend-label]') ?? [];
        return [...entries].map((entry) => entry.getAttribute('data-legend-label'));
      }),
    ).toEqual([series, []]);
    expect(
      [...window.document.querySelectorAll('input')].map((field) => ({
        value: field.value,
        disabled: field.disabled,
      })),
    ).toEqual([{ value: REFINE_AXIS_TITLE, disabled: true }]);
  } finally {
    await window.happyDOM.close();
  }
});
