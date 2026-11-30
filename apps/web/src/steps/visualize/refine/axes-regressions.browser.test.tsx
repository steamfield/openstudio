/** Axis drafts recover from invalid input without losing authored formatting. */

import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, readChartDocument, typeNumber } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { select } from '../../../test/visualize-step';

test('a refused log range keeps the automatic range when no bounds were authored', async () => {
  const studio = await renderStudio();
  await studio.getByText('Log scale', { exact: true }).click();
  await expectUndo(studio, 'Use a log scale on the vertical axis');
  const before = await readChartDocument(studio);
  expect(before.encoding.y?.scale).toEqual({ type: 'log' });
  await typeNumber(studio, 'Range minimum', '0');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Range not appliedA log scale needs a minimum above zero. The chart keeps its automatic range until this is fixed.',
    );
  expect(await readChartDocument(studio)).toEqual(before);
});

test.each([
  ['Number format', ',.0f', '.1%%'],
  ['Date format', '%Y', '%K%%'],
])('restoring the saved %s clears its refusal without adding history', async (label, saved, invalid) => {
  const studio = await renderStudio();
  const before = await readChartDocument(studio);
  if (label === 'Number format')
    await studio.getByRole('button', { name: 'Write a custom format', exact: true }).click();
  else await select(studio, /Date labels/, 'Custom format');
  const format = studio.getByRole('textbox', { name: label, exact: true });
  await format.fill(invalid);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('alert')).toBeVisible();
  await format.fill(saved);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(format).toHaveValue(saved);
  await expectUndo(studio, 'Nothing to undo');
  expect(await readChartDocument(studio)).toEqual(before);
});

test('an empty custom number format returns to the automatic builder on Enter', async () => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Decimals', '');
  await expectUndo(studio, 'Use automatic formatting on the vertical axis');
  const before = await readChartDocument(studio);
  await studio.getByRole('button', { name: 'Write a custom format', exact: true }).click();
  const format = studio.getByRole('textbox', { name: 'Number format', exact: true });
  await expect.element(format).toHaveValue('');
  await format.click();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(format).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .toHaveAttribute('placeholder', '0');
  await expectUndo(studio, 'Use automatic formatting on the vertical axis');
  expect(await readChartDocument(studio)).toEqual(before);
  await studio.getByRole('button', { name: 'Write a custom format', exact: true }).click();
  await format.fill('.1%%');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('alert')).toBeVisible();
  await format.fill('');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(format).not.toBeInTheDocument();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expectUndo(studio, 'Use automatic formatting on the vertical axis');
  expect(await readChartDocument(studio)).toEqual(before);
});

test('editing a numeric domain preserves its other bound and channel settings', async () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.scale = { domain: [0, 500] };
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Range maximum', exact: true }))
    .toHaveValue('500');
  await expect
    .element(studio.getByRole('button', { name: 'Vertical axis 0 to 500', exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Range minimum', '50');
  await expectUndo(studio, 'Set the vertical axis range to 50 to 500');
  expect(await readChartDocument(studio)).toEqual({
    ...before,
    encoding: {
      ...before.encoding,
      y: { ...before.encoding.y, scale: { domainMin: 50, domainMax: 500 } },
    },
  });
});

test('swapping a refused numeric axis to categories clears its invalid summary', async () => {
  const studio = await renderStudio({ project: refineProject('dot') });
  await typeNumber(studio, 'Range maximum', '500');
  await typeNumber(studio, 'Range minimum', '700');
  await expect
    .element(studio.getByRole('button', { name: 'Horizontal axis Not applied', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Swap axes', exact: true }).click();
  await expectUndo(studio, 'Swap the axes');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Horizontal axis Acme to Core', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Range maximum', exact: true }))
    .toHaveValue('500');
});

test('changing the project resets a refused date draft with its error', async () => {
  const studio = await renderStudio();
  const before = await readChartDocument(studio);
  await select(studio, /Date labels/, 'Custom format');
  const format = studio.getByRole('textbox', { name: 'Date format', exact: true });
  await format.fill('%K%%');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('alert')).toBeVisible();
  await studio
    .getByRole('group', { name: /^Horizontal axis/ })
    .getByRole('radiogroup', { name: 'Grid', exact: true })
    .getByText('Off', { exact: true })
    .click();
  await expectUndo(studio, 'Hide gridlines on the horizontal axis');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(format).toHaveValue('%Y');
  expect(await readChartDocument(studio)).toEqual({
    ...before,
    encoding: {
      ...before.encoding,
      x: { ...before.encoding.x, axis: { format: '%Y', grid: false } },
    },
  });
});

test('both range bounds stay inside the laptop inspector', async () => {
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  const panel = await studio.getByRole('tabpanel', { name: 'Refine', exact: true }).findElement();
  const bounds = panel.getBoundingClientRect();
  for (const name of ['Range minimum', 'Range maximum']) {
    const input = await studio.getByRole('textbox', { name, exact: true }).findElement();
    const frame = input.getBoundingClientRect();
    expect(frame.left).toBeGreaterThanOrEqual(bounds.left);
    expect(frame.right).toBeLessThanOrEqual(bounds.right - 12);
  }
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
});

test('a refused date format can be corrected with Enter', async () => {
  const studio = await renderStudio();
  await select(studio, /Date labels/, 'Custom format');
  const format = studio.getByRole('textbox', { name: 'Date format', exact: true });
  await format.fill('%K%%');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('“%K%%” is not a date format, such as %b %Y.');
  await format.fill('%B %Y');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the horizontal axis format to “%B %Y”');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  expect((await readChartDocument(studio)).encoding.x).toMatchObject({
    format: '%B %Y',
    axis: { format: '%B %Y' },
  });
});

test('a project change clears a refused range draft and its section summary', async () => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Range maximum', '500');
  await typeNumber(studio, 'Range minimum', '700');
  await expect
    .element(studio.getByRole('button', { name: 'Vertical axis Not applied', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum', exact: true }))
    .toHaveValue('');
  await expect
    .element(studio.getByRole('textbox', { name: 'Range maximum', exact: true }))
    .toHaveValue('');
  await expect
    .element(studio.getByRole('button', { name: /^Vertical axis .*automatic$/ }))
    .toBeVisible();
  expect((await readChartDocument(studio)).encoding.y?.scale).toBeUndefined();
});

test('builder edits retain percent and automatic precision comes from the field data', async () => {
  const project = authored('line', (chart) => {
    if (chart.encoding.y) chart.encoding.y.axis = { format: ',.2%' };
  });
  const studio = await renderStudio({ project });
  await typeNumber(studio, 'Decimals', '1');
  await expectUndo(studio, 'Set the vertical axis format to “,.1%”');
  await studio.getByText('Thousands separator', { exact: true }).click();
  await expectUndo(studio, 'Set the vertical axis format to “.1%”');
  await typeNumber(studio, 'Decimals', '');
  await expectUndo(studio, 'Use automatic formatting on the vertical axis');
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .toHaveAttribute('placeholder', '0');
  await studio.getByText('Thousands separator', { exact: true }).click();
  await expectUndo(studio, 'Set the vertical axis format to “.0f”');
  expect((await readChartDocument(studio)).encoding.y).toMatchObject({
    format: '.0f',
    axis: { format: '.0f' },
  });
});
