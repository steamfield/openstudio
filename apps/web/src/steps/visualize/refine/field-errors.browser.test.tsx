/** Inspector refusals stay beside the control and clear after a corrected value. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { choose, goToTab, importData } from '../../../test/data-step';
import { expectUndo, readChartDocument, typeNumber } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample } from '../../../test/visualize-step';

const numericCases = [
  {
    name: 'Tick count',
    label: 'Number of ticks',
    invalid: '1',
    valid: '5',
    message: 'Use 2 ticks or more.',
    undo: 'Show about 5 ticks on the vertical axis',
    change: (chart: ChartSpec) => {
      const channel = chart.encoding.y;
      if (channel)
        channel.axis = { ...(typeof channel.axis === 'object' ? channel.axis : {}), tickCount: 5 };
    },
  },
  {
    name: 'Tick interval',
    label: 'Tick interval',
    invalid: '0',
    valid: '100',
    message: 'Use a tick interval above 0.',
    undo: 'Show a tick every 100 on the vertical axis',
    change: (chart: ChartSpec) => {
      const channel = chart.encoding.y;
      if (channel)
        channel.axis = { ...(typeof channel.axis === 'object' ? channel.axis : {}), tickStep: 100 };
    },
  },
  {
    name: 'Line width',
    label: 'Line width',
    invalid: '9',
    valid: '4',
    message: 'Use a width from 0.5 to 8.',
    undo: 'Set line width to 4',
    change: (chart: ChartSpec) => {
      chart.mark = {
        ...(typeof chart.mark === 'string' ? { type: chart.mark } : chart.mark),
        strokeWidth: 4,
      };
    },
  },
  {
    name: 'Series width',
    label: 'Microsoft line width',
    invalid: '9',
    valid: '4',
    message: 'Use a width from 0.5 to 8.',
    undo: 'Set the Microsoft line width to 4',
    change: (chart: ChartSpec) => {
      chart.seriesStyles = { ...chart.seriesStyles, Microsoft: { strokeWidth: 4 } };
    },
  },
  {
    name: 'Bar spacing',
    label: 'Bar spacing value',
    invalid: '95',
    valid: '35',
    message: 'Use spacing from 0% to 90%.',
    undo: 'Set bar spacing to 35%',
    change: (chart: ChartSpec) => {
      const channel = chart.encoding.y;
      if (channel) channel.scale = { ...channel.scale, paddingInner: 0.35 };
    },
  },
];

test.each(numericCases)(
  '$name refusal stays under the control and clears on a valid value',
  async ({ name, label, invalid, valid, message, undo, change }) => {
    const studio = await renderStudio();
    if (name === 'Line width') {
      await importData(studio, 'Year,Value\n2023-01-01,10\n2024-01-01,20');
      await goToTab(studio, 'Refine');
    }
    if (name === 'Bar spacing') await chooseSample(studio, 'A clear comparison');
    const before = await readChartDocument(studio);
    const panel = studio.getByRole('tabpanel', { name: 'Refine', exact: true });
    const section = panel.getByRole('group', {
      name:
        name === 'Bar spacing' ? /^Bars / : name.includes('width') ? /^Lines / : /^Vertical axis /,
    });
    const field = section.getByRole('textbox', { name: label, exact: true });
    const error = section.getByRole('alert');
    await typeNumber(studio, label, invalid);
    await expect.element(error).toHaveTextContent(message);
    await expect.element(field).toHaveValue(invalid);
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).toHaveAccessibleDescription(message);
    if (name === 'Series width') {
      await expect
        .element(section.getByRole('button', { name: /Microsoft line style$/ }))
        .not.toHaveAccessibleDescription(message);
    }
    await expect
      .element(studio.getByRole('region', { name: 'Notification', exact: true }))
      .not.toBeInTheDocument();
    expect(await readChartDocument(studio)).toEqual(before);
    if (name === 'Bar spacing') {
      await typeNumber(studio, label, '35.5');
      await expect
        .element(error)
        .toHaveTextContent('Use a whole percentage for spacing, from 0% to 90%.');
      await expect.element(field).toHaveValue('35.5');
      await expect
        .element(field)
        .toHaveAccessibleDescription('Use a whole percentage for spacing, from 0% to 90%.');
      expect(await readChartDocument(studio)).toEqual(before);
    }
    await typeNumber(studio, label, valid);
    await expect.element(error).not.toBeInTheDocument();
    await expect.element(field).toHaveValue(valid);
    await expect.element(field).not.toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).not.toHaveAccessibleDescription(message);
    const expected = structuredClone(before);
    change(expected);
    expect(await readChartDocument(studio)).toEqual(expected);
    await expectUndo(studio, undo);
  },
);

test('Small multiples refusal stays under its toggle and clears after choosing a group', async () => {
  const studio = await renderStudio();
  await importData(
    studio,
    'Year,Value,Region\n2022-01-01,10,North\n2023-01-01,20,South\n2024-01-01,30,North',
  );
  await goToTab(studio, 'Chart type');
  // The import can suggest a grouping; clearing it reaches the ungrouped chart through Columns.
  await choose(studio, 'Group by', 'None');
  const before = await readChartDocument(studio);
  const section = studio.getByRole('group', { name: 'Small multiples', exact: true });
  const toggle = section.getByRole('switch', { name: 'Small multiples', exact: true });
  await section.getByText('Small multiples', { exact: true }).click();
  await expect
    .element(section.getByRole('alert'))
    .toHaveTextContent('Choose a Group by column or several Values first.');
  await expect.element(toggle).not.toBeChecked();
  await expect.element(toggle).toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(toggle)
    .toHaveAccessibleDescription('Choose a Group by column or several Values first.');
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
  expect(await readChartDocument(studio)).toEqual(before);
  await choose(studio, 'Group by', 'Region');
  await expect.element(section.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(toggle).not.toHaveAttribute('aria-invalid', 'true');
  const grouped = await readChartDocument(studio);
  await section.getByText('Small multiples', { exact: true }).click();
  await expect.element(toggle).toBeChecked();
  expect(await readChartDocument(studio)).toEqual({
    ...grouped,
    encoding: { ...grouped.encoding, facet: { field: 'Region', type: 'nominal' } },
  });
  await expectUndo(studio, 'Split into small multiples');
});
