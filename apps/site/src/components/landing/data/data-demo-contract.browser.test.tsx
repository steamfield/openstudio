/**
 * The data demo's shared demo contract.
 * Real import reader, suggestions and chart drawn through `mountVisualization`; shared fixtures are in data.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import { region } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DATA_EDITED_CSV,
  DATA_EDITS,
  DATA_SCRIPT,
  DATA_SOURCE,
  DATA_SUBTITLE,
} from '../../../landing/data';
import { DataDemo } from './DataDemo';
import { chart, seen, showServerRender } from './data.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

let contractEditCell = 0;

function contractServer() {
  const server = showServerRender('Data contract server');
  try {
    return seen(server);
  } finally {
    server.element().remove();
  }
}

const CONTRACT_LABEL = 'Data contract';

describeDemo(demoEntry('landing/data'), {
  script: DATA_SCRIPT,
  server: contractServer,
  edited: () => ({
    ...contractServer(),
    title: 'Reader',
    chart:
      'Pie chart showing Reader with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)',
  }),
  act: async (step, root) => {
    if (step.kind !== 'type' || step.target.name !== 'Paste a table') return false;
    const box = root.getByRole('textbox', { name: 'Paste a table', exact: true });
    const element = box.element();
    if (!(element instanceof HTMLTextAreaElement)) throw new Error('Expected the paste box');
    const cell = DATA_EDITS[contractEditCell++];
    if (!cell) throw new Error('Unexpected CSV edit');
    await box.fill(
      element.value
        .split('\n')
        .map((row) => (row.startsWith(`${cell.party},`) ? `${cell.party},${step.text}` : row))
        .join('\n'),
    );
    return true;
  },
  render: async () => {
    contractEditCell = 0;
    const rendered = await render(
      <section aria-label={CONTRACT_LABEL} style={{ paddingInline: 20 }}>
        <DataDemo timing={FAST_TIMING} />
      </section>,
    );
    const root = region(CONTRACT_LABEL);
    // Reduced motion keeps the authored project; normal playback starts with an empty chart.
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches)
      await expect.element(chart(root)).toBeVisible();
    return {
      root,
      read: () => seen(root),
      reset: async () => {
        const box = root.getByRole('textbox', { name: 'Paste a table', exact: true });
        await box.fill('other,value\na,1\nb,2');
        await box.fill('');
      },
      edit: async () => {
        await root
          .getByRole('textbox', { name: 'Paste a table', exact: true })
          .fill(DATA_EDITED_CSV);
        await root.getByRole('button', { name: 'Donut', exact: true }).click();
        for (const [name, text] of [
          ['Title', 'Reader'],
          ['Subtitle', DATA_SUBTITLE],
          ['Source', DATA_SOURCE],
        ]) {
          await root.getByRole('textbox', { name, exact: true }).fill(text);
        }
      },
      unmount: rendered.unmount,
    };
  },
});
