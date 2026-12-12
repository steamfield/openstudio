/** Value labels expose placement, affixes or arc formats according to the chart type. */

import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, sectionHead, select } from '../../../test/visualize-step';

test('Show values off and on', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await expect.element(sectionHead(studio, 'Labels Values')).toBeVisible();
  const toggle = studio.getByRole('switch', { name: 'Show values', exact: true });
  await expect.element(toggle).toBeChecked();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .toBeVisible();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeVisible();
  await studio.getByText('Show values', { exact: true }).click();
  expect((await readChartDocument(studio)).labels).toBe(false);
  await expectUndo(studio, 'Hide data labels');
  await expect.element(sectionHead(studio, 'Labels Off')).toBeVisible();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Prefix', 'Suffix'])
    await expect
      .element(studio.getByRole('textbox', { name, exact: true }))
      .not.toBeInTheDocument();
  await studio.getByText('Show values', { exact: true }).click();
  expect((await readChartDocument(studio)).labels).toEqual({ density: 'all' });
  await expectUndo(studio, 'Show all data labels');
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .toBeVisible();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeVisible();
});
test('Placement writes adaptive, inside or outside', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const group = studio.getByRole('radiogroup', { name: 'Label placement', exact: true });
  await expect.element(group.getByRole('radio', { name: 'Automatic', exact: true })).toBeChecked();
  for (const [option, placement, label] of [
    ['Inside', 'inside', 'Place labels inside the bars'],
    ['Outside', 'outside', 'Place labels outside the bars'],
    ['Automatic', 'adaptive', 'Place labels automatically'],
  ]) {
    await pressChoice(studio, 'Label placement', option);
    expect((await readChartDocument(studio)).labels).toEqual({
      density: 'all',
      format: '.3~s',
      placement,
    });
    await expectUndo(studio, label);
  }
});
test('Around values updates the live example', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const help = (example: string) =>
    studio.getByText(
      `Prefix and suffix. Labels read ${example}. Automatic puts a label inside each part tall enough to hold it.`,
      { exact: true },
    );
  await expect.element(help('1.46B')).toBeVisible();
  await expect.element(preview(studio).getByText('1.46B', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.tab();
  expect((await readChartDocument(studio)).labels).toEqual({
    density: 'all',
    format: '.3~s',
    prefix: '$',
  });
  await expectUndo(studio, 'Set label prefix to “$”');
  await expect.element(help('$1.46B')).toBeVisible();
  await expect.element(preview(studio).getByText('$1.46B', { exact: true })).toBeVisible();
  await studio.getByRole('textbox', { name: 'Suffix', exact: true }).fill('!');
  await studio.userEvent.tab();
  expect((await readChartDocument(studio)).labels).toEqual({
    density: 'all',
    format: '.3~s',
    prefix: '$',
    suffix: '!',
  });
  await expect.element(help('$1.46B!')).toBeVisible();
  await expect.element(preview(studio).getByText('$1.46B!', { exact: true })).toBeVisible();
  await expectUndo(studio, 'Set label suffix to “!”');
});
test('Donut labels offer values, format, prefix and suffix, without placement', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  await expect
    .element(studio.getByRole('switch', { name: 'Show values', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Automatic Label format', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText('A donut has no axes and no sorting: slices are ordered by value.', {
        exact: true,
      }),
    )
    .toBeVisible();
  const labels = studio.getByRole('group', { name: /^Labels\b/ });
  await expect
    .element(labels.getByRole('radiogroup', { name: 'Label placement', exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Prefix', 'Suffix'])
    await expect.element(labels.getByRole('textbox', { name, exact: true })).toBeVisible();
});
test('a donut label prefix draws before every slice value and is one undo step', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  const labels = studio.getByRole('group', { name: /^Labels\b/ });
  await labels.getByRole('textbox', { name: 'Prefix', exact: true }).fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set label prefix to “$”');
  for (const text of ['Core $44.4%', 'Beta $33.3%', 'Acme $22.2%'])
    await expect.element(preview(studio).getByText(text, { exact: true })).toBeVisible();
});
test('a donut label format is saved on the labels and is one undo step', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  const before = await readChartDocument(studio);
  if (typeof before.labels !== 'object' || !before.labels)
    throw new Error('Expected authored labels.');
  await select(studio, /Label format$/, 'Percent (fraction times 100)');
  expect((await readChartDocument(studio)).labels).toEqual({ ...before.labels, format: '.1%' });
  await expectUndo(studio, 'Set label format to “.1%”');
});
test('Lines keep Endpoint labels', async () => {
  const studio = await renderStudio();
  await expect.element(sectionHead(studio, 'Labels Names at line ends')).toBeVisible();
  await expect.element(studio.getByRole('button', { name: /Endpoint labels$/ })).toBeVisible();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Labels Names at line ends', exact: true })
        .getByRole('switch', { name: 'Show values', exact: true }),
    )
    .not.toBeInTheDocument();
});
