/** Transitions and refusals for the optional Refine controls. */
import { contrastRatio, resolveTheme } from '@opendata-ai/openchart-core';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { choose } from '../../../test/data-step';
import {
  expectUndo,
  pressChoice,
  readChartDocument,
  typeNumber,
} from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

test('tick intervals retain fractions, reject zero inline, and clear when tick count changes', async () => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Tick interval', '0.125');
  await expectUndo(studio, 'Show a tick every 0.125 on the vertical axis');
  await expect
    .element(studio.getByRole('textbox', { name: 'Tick interval', exact: true }))
    .toHaveValue('0.125');
  await typeNumber(studio, 'Tick interval', '0');
  await expect.element(studio.getByRole('alert')).toHaveTextContent('Use a tick interval above 0.');
  await expectUndo(studio, 'Show a tick every 0.125 on the vertical axis');
  await typeNumber(studio, 'Tick interval', '0.25');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await typeNumber(studio, 'Number of ticks', '5');
  await expect
    .element(studio.getByRole('textbox', { name: 'Tick interval', exact: true }))
    .toHaveValue('');
  const chart = await readChartDocument(studio);
  expect(chart.encoding.y?.axis).toMatchObject({ tickCount: 5 });
  expect(chart.encoding.y?.axis).not.toHaveProperty('tickStep');
});

test('a log refusal stays inline and clears after fixing the range', async () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { domainMin: 0 };
  });
  const studio = await renderStudio({ project });
  await studio.getByText('Log scale', { exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Log scale needs a minimum above zero. Clear the range minimum first.');
  await expect
    .element(studio.getByRole('checkbox', { name: 'Log scale', exact: true }))
    .not.toBeChecked();
  await typeNumber(studio, 'Range minimum', '1');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await studio.getByText('Log scale', { exact: true }).click();
  await expectUndo(studio, 'Use a log scale on the vertical axis');
});

test('value palettes offer single hues and both exits remove quantitative color', async () => {
  const studio = await renderStudio({ project: refineProject('bar') });
  await pressChoice(studio, 'Color by', 'Value');
  await studio.getByRole('button', { name: /Value palette/ }).click();
  await expect
    .poll(() =>
      studio
        .getByRole('listbox')
        .getByRole('option')
        .all()
        .map((option) => option.element().textContent),
    )
    .toEqual(['Blues', 'Greens', 'Oranges', 'Purples', 'Teals']);
  await studio.getByRole('option', { name: 'Teals', exact: true }).click();
  await expectUndo(studio, 'Color the bars by value with the Teals palette');
  await pressChoice(studio, 'Color by', 'Highlight');
  await expect
    .element(studio.getByRole('button', { name: /Highlighted bar/ }))
    .toHaveTextContent('Acme');
  let chart = await readChartDocument(studio);
  expect(chart.encoding.color).toEqual({
    field: 'company',
    type: 'nominal',
    legend: null,
    highlight: ['Acme'],
  });
  await pressChoice(studio, 'Color by', 'Value');
  await pressChoice(studio, 'Color by', 'Bars');
  await expectUndo(studio, 'Stop coloring by value');
  chart = await readChartDocument(studio);
  expect(chart.encoding.color).toBeUndefined();
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar color', exact: true }))
    .toBeVisible();
});

test('endpoint edits preserve the other affix and disappear when endpoints turn off', async () => {
  const studio = await renderStudio({
    project: authored('line', (chart) => {
      chart.endpointLabels = { prefix: '$', suffix: 'bn' };
    }),
  });
  await studio.getByRole('textbox', { name: 'Endpoint prefix', exact: true }).fill('US$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the endpoint label prefix to “US$” and suffix to “bn”');
  await expect
    .element(studio.getByRole('textbox', { name: 'Endpoint suffix', exact: true }))
    .toHaveValue('bn');
  await choose(studio, 'Endpoint labels', 'Hidden · use legend');
  await expect
    .element(studio.getByRole('textbox', { name: 'Endpoint prefix', exact: true }))
    .not.toBeInTheDocument();
});

test('contrast feedback follows the single color and the editable bar highlight', async () => {
  const project = refineProject('bar');
  const studio = await renderStudio({ project });
  const light = '#f5f5f5';
  const message = `Low contrast, ${contrastRatio(light, resolveTheme(project.spec.theme).colors.background).toFixed(1)}:1 on the background.`;
  await studio.getByRole('textbox', { name: 'Bar color', exact: true }).fill(light);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText(message, { exact: true })).toBeVisible();
  await pressChoice(studio, 'Color by', 'Highlight');
  await studio.getByRole('textbox', { name: 'Highlight color', exact: true }).fill(light);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText(message, { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Highlight color', exact: true }).fill('#0f766e');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText(message, { exact: true })).not.toBeInTheDocument();
});

test('area charts omit line-only and log controls', async () => {
  const studio = await renderStudio({ project: refineProject('area') });
  await expect
    .element(studio.getByRole('checkbox', { name: 'Log scale', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Line shape', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Points', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Endpoint prefix', exact: true }))
    .toBeVisible();
});

test('arc affix examples follow automatic percentages and authored number formats', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  const help = (value: string) =>
    studio.getByText(`Prefix and suffix. Labels read ${value}.`, { exact: true });
  await expect.element(help('22.2%')).toBeVisible();
  await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(help('$22.2%')).toBeVisible();
  await expect.element(preview(studio).getByText('Acme $22.2%', { exact: true })).toBeVisible();
  await choose(studio, 'Label format', 'Whole numbers');
  await expect.element(help('$20')).toBeVisible();
  await expect.element(preview(studio).getByText('Acme $20', { exact: true })).toBeVisible();
});

test('value colors hide categorical palette and individual-row warnings', async () => {
  const rows = [
    'company,revenue',
    ...Array.from({ length: 21 }, (_, index) => `Company ${index + 1},${index + 1}`),
  ].join('\n');
  const studio = await renderStudio({ project: refineProject('bar', rows) });
  const repeat = studio.getByText('Colors repeat after 12. Consider highlighting a few.', {
    exact: true,
  });
  const limit = studio.getByText(
    'Rows for single colors stop at 20 series; this chart has 21 categories.',
    { exact: true },
  );
  await expect.element(repeat).toBeVisible();
  await expect.element(limit).toBeVisible();
  await pressChoice(studio, 'Color by', 'Value');
  await expect.element(repeat).not.toBeInTheDocument();
  await expect.element(limit).not.toBeInTheDocument();
  await pressChoice(studio, 'Color by', 'Bars');
  await expect.element(repeat).toBeVisible();
  await expect.element(limit).toBeVisible();
});
