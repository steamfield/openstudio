/** Refine's Should controls expose their operations and inline color feedback. */
import { contrastRatio, resolveTheme } from '@opendata-ai/openchart-core';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { describe, expect, onTestFinished, test } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { choose } from '../../../test/data-step';
import {
  expectUndo,
  pressChoice,
  readChartDocument,
  typeNumber,
} from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, sectionHead } from '../../../test/visualize-step';
import { ContrastNote } from './ContrastNote';

const orange = '#d9622b';

test('log scale with gaps leaves empty values alone and draws the line', async () => {
  const project = refineProject(
    'line',
    'year,company,revenue\n2021-01-01,A,10\n2022-01-01,A,\n2023-01-01,A,1000\n2024-01-01,A,5000',
  );
  const studio = await renderStudio({ project });
  await studio.getByText('Log scale', { exact: true }).click();
  await expectUndo(studio, 'Use a log scale on the vertical axis');
  const chart = await readChartDocument(studio);
  expect(chart.encoding.y?.scale).toEqual({ type: 'log' });
  expect(chart.data).toEqual(project.spec.data);
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
});

test('log scale and tick interval apply named axis operations', async () => {
  const studio = await renderStudio();
  await expect.element(studio.getByText('Log scale', { exact: true })).toBeVisible();
  await studio.getByText('Log scale', { exact: true }).click();
  await expectUndo(studio, 'Use a log scale on the vertical axis');
  await typeNumber(studio, 'Number of ticks', '5');
  await expect
    .element(studio.getByRole('textbox', { name: 'Number of ticks', exact: true }))
    .toHaveValue('5');
  await typeNumber(studio, 'Tick interval', '100');
  await expectUndo(studio, 'Show a tick every 100 on the vertical axis');
  await expect
    .element(studio.getByRole('textbox', { name: 'Number of ticks', exact: true }))
    .toHaveValue('');
});
test('editing a highlighted series keeps highlight and the other series muted', async () => {
  const studio = await renderStudio();
  await pressChoice(studio, 'Color mode', 'Highlight');
  await expect
    .element(studio.getByRole('textbox', { name: 'Amazon color', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).fill(orange);
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, `Set the Amazon series color to ${orange}`);
  await expect
    .element(studio.getByRole('checkbox', { name: 'Highlight Amazon', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByRole('img', { name: 'Apple is muted', exact: true }))
    .toBeVisible();
});
test('bar highlight colors and sequential value palettes apply', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Color by', 'Highlight');
  await choose(studio, 'Highlighted bar', 'India');
  await expect
    .element(studio.getByRole('textbox', { name: 'Highlight color', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Highlight color', exact: true }).fill(orange);
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, `Set the highlight color to ${orange}`);
  const before = await readChartDocument(studio);
  await pressChoice(studio, 'Color by', 'Value');
  await expectUndo(studio, 'Color the bars by value with the Blues palette');
  await expect
    .element(studio.getByRole('button', { name: /Value palette/ }))
    .toHaveTextContent('Blues');
  await expect.element(sectionHead(studio, 'Colors By value, Blues palette')).toBeVisible();
  await pressChoice(studio, 'Color by', 'Highlight');
  await expect
    .element(studio.getByRole('button', { name: /Highlighted bar/ }))
    .toHaveTextContent('India');
  expect(await readChartDocument(studio)).toEqual(before);
});
test('a color below 3 to 1 reports the exact contrast and a dark color clears it', async () => {
  const studio = await renderStudio();
  const light = '#f5f5f5';
  const dark = '#0f766e';
  const input = studio.getByRole('textbox', { name: 'Amazon color', exact: true });
  await input.fill(light);
  await studio.userEvent.keyboard('{Enter}');
  const message = `Low contrast, ${contrastRatio(light, resolveTheme(revenueSpec.theme).colors.background).toFixed(1)}:1 on the background.`;
  await expect.element(studio.getByText(message, { exact: true })).toBeVisible();
  const warning = studio.getByText('Low contrast', { exact: true });
  await expect.element(warning).toBeVisible();
  await input.fill(dark);
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(warning).not.toBeInTheDocument();
});
test.each([
  ['bar', 'Bar color', 'Color by', 'Highlight color'],
  ['line', 'Acme color', 'Color mode', 'Acme color'],
] as const)(
  'a transparent background omits contrast for %s colors and highlights',
  async (type, label, mode, highlight) => {
    const project = authored(type, (chart) => {
      chart.theme = { colors: { background: 'transparent' } };
    });
    const studio = await renderStudio({ project });
    const warning = studio.getByText('Low contrast', { exact: true });
    await expect.element(studio.getByRole('textbox', { name: label, exact: true })).toBeVisible();
    await expect.element(warning).not.toBeInTheDocument();
    await pressChoice(studio, mode, 'Highlight');
    await expect
      .element(studio.getByRole('radio', { name: 'Highlight', exact: true }))
      .toBeChecked();
    await expect
      .element(studio.getByRole('textbox', { name: highlight, exact: true }))
      .toBeVisible();
    await expect.element(warning).not.toBeInTheDocument();
  },
);

// The color picker accepts only opaque hex colors.
test.each(['#ffffff80', 'unreadable'])('contrast clears for a foreground of %s', async (color) => {
  const note = await render(<ContrastNote color="#ffffff" background="#ffffff" />);
  onTestFinished(() => note.unmount());
  const warning = note.getByText('Low contrast, 1.0:1 on the background.', { exact: true });
  await expect.element(warning).toBeVisible();
  await note.rerender(<ContrastNote color={color} background="#ffffff" />);
  await expect.element(note.getByText('Low contrast', { exact: true })).not.toBeInTheDocument();
});

test('line shape, point symbols and endpoint affixes each have a named undo', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Line shape', exact: true }))
    .toBeVisible();
  await pressChoice(studio, 'Line shape', 'Straight');
  await expectUndo(studio, 'Draw straight lines');
  await pressChoice(studio, 'Points', 'Ends');
  await expectUndo(studio, 'Show points at the line ends');
  await expect
    .element(studio.getByRole('textbox', { name: 'Endpoint prefix', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Endpoint prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the endpoint label prefix to “$”');
});
test('pie values keep the share until a number format is chosen for a suffix', async () => {
  const studio = await renderStudio({ project: refineProject('pie') });
  const suffix = studio.getByRole('textbox', { name: 'Suffix', exact: true });
  await suffix.fill(' kg');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(
      studio.getByText(
        'Automatic shows shares. Choose a number format before adding a prefix or suffix.',
      ),
    )
    .toBeVisible();
  await expect.element(preview(studio).getByText('Acme 22.2%', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: /Label format$/ }).click();
  await studio.getByRole('option', { name: 'Whole numbers', exact: true }).click();
  await suffix.fill(' kg');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set label suffix to “ kg”');
  await expect.element(preview(studio).getByText('Acme 20 kg', { exact: true })).toBeVisible();
});
test('bar value labels can be limited to the highlighted category', async () => {
  const project = authored('bar', (chart) => {
    chart.labels = true;
    chart.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme'] };
  });
  const studio = await renderStudio({ project });
  await expect
    .element(studio.getByText('Label highlighted bars only', { exact: true }))
    .toBeVisible();
  await studio.getByText('Label highlighted bars only', { exact: true }).click();
  await expectUndo(studio, 'Label only highlighted bars');
});

/** Transitions and refusals for the optional Refine controls. */
describe('optional Refine controls: transitions and refusals', () => {
  test('tick intervals retain fractions, reject zero inline, and clear when tick count changes', async () => {
    const studio = await renderStudio();
    await typeNumber(studio, 'Tick interval', '0.125');
    await expectUndo(studio, 'Show a tick every 0.125 on the vertical axis');
    await expect
      .element(studio.getByRole('textbox', { name: 'Tick interval', exact: true }))
      .toHaveValue('0.125');
    await typeNumber(studio, 'Tick interval', '0');
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Use a tick interval above 0.');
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
    await expect.element(help('22.2%')).toBeVisible();
    await expect.element(preview(studio).getByText('Acme 22.2%', { exact: true })).toBeVisible();
    await studio.getByRole('button', { name: /Label format$/ }).click();
    const options = studio.getByRole('listbox');
    await expect
      .element(options.getByRole('option', { name: 'Automatic', exact: true }))
      .toHaveAccessibleDescription('22.2%');
    const whole = options.getByRole('option', { name: 'Whole numbers', exact: true });
    await expect.element(whole).toHaveAccessibleDescription('20');
    await whole.click();
    await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
    await studio.userEvent.keyboard('{Enter}');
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
});
