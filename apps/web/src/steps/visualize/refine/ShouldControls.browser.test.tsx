/** Refine's Should controls expose their operations and inline color feedback. */
import { contrastRatio, resolveTheme } from '@opendata-ai/openchart-core';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { choose } from '../../../test/data-step';
import { expectUndo, pressChoice, typeNumber } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, sectionHead } from '../../../test/visualize-step';

const orange = '#d9622b';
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
  await pressChoice(studio, 'Color by', 'Value');
  await expectUndo(studio, 'Color the bars by value with the Blues palette');
  await expect
    .element(studio.getByRole('button', { name: /Value palette/ }))
    .toHaveTextContent('Blues');
  await expect.element(sectionHead(studio, 'Colors By value, Blues palette')).toBeVisible();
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
test('pie values accept a prefix', async () => {
  const studio = await renderStudio({ project: refineProject('pie') });
  await expect.element(studio.getByRole('textbox', { name: 'Prefix', exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set label prefix to “$”');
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
