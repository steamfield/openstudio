import { broadsheet } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { editor, herald } from '../test/theme-editor';

async function paste(studio: Awaited<ReturnType<typeof editor>>, colors: string) {
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Paste hex values', exact: true });
  await dialog.getByRole('textbox', { name: 'Hex values', exact: true }).fill(colors);
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
}

test('red-green warnings name each partner and clear after an edit', async () => {
  const studio = await editor();
  await paste(studio, '#d62728 #2ca02c');
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  const first = palette.getByRole('textbox', { name: 'Color 1', exact: true });
  const second = palette.getByRole('textbox', { name: 'Color 2', exact: true });
  const firstText = 'Similar: hard to tell from 2 with red-green color blindness.';
  const secondText = 'Similar: hard to tell from 1 with red-green color blindness.';
  await expect.element(first).toHaveAccessibleDescription(firstText);
  await expect.element(second).toHaveAccessibleDescription(secondText);
  await expect
    .element(studio.getByRole('button', { name: 'Colors 2 categorical, 2 flags', exact: true }))
    .toBeVisible();
  await second.fill('#4170cb');
  await studio.userEvent.tab();
  await expect.element(first).toHaveAccessibleDescription('');
  await expect.element(second).toHaveAccessibleDescription('');
  await expect.element(palette.getByText(firstText, { exact: true })).not.toBeInTheDocument();
  await expect.element(palette.getByText(secondText, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Colors 2 categorical', exact: true }))
    .toBeVisible();
});

test('a low contrast warning shows the ratio and singular count, then clears', async () => {
  const studio = await editor();
  await paste(studio, '#c9a227 #4170cb');
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  const first = palette.getByRole('textbox', { name: 'Color 1', exact: true });
  const second = palette.getByRole('textbox', { name: 'Color 2', exact: true });
  await expect
    .element(first)
    .toHaveAccessibleDescription(
      'Low contrast in light mode, 2.4:1 on the background. Fine for bars and areas, too faint for text.',
    );
  await expect.element(second).toHaveAccessibleDescription('');
  await expect
    .element(studio.getByRole('button', { name: 'Colors 2 categorical, 1 flag', exact: true }))
    .toBeVisible();
  await first.fill('#d62728');
  await studio.userEvent.tab();
  await expect.element(first).toHaveAccessibleDescription('');
  await expect.element(second).toHaveAccessibleDescription('');
  await expect
    .element(studio.getByRole('button', { name: 'Colors 2 categorical', exact: true }))
    .toBeVisible();
});

test('a dark-only flag names the mode', async () => {
  const studio = await editor();
  await paste(studio, '#555555 #4170cb');
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  await expect
    .element(palette.getByRole('textbox', { name: 'Color 1', exact: true }))
    .toHaveAccessibleDescription(
      'Low contrast in dark mode, 2.6:1 on the background. Fine for bars and areas, too faint for text.',
    );
  await expect
    .element(palette.getByRole('textbox', { name: 'Color 2', exact: true }))
    .toHaveAccessibleDescription('');
  await expect
    .element(studio.getByRole('button', { name: 'Colors 2 categorical, 1 flag', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Background', exact: true }).fill('#fffdf9');
  await studio.userEvent.tab();
  await expect
    .element(palette.getByRole('textbox', { name: 'Color 1', exact: true }))
    .toHaveAccessibleDescription(
      'Low contrast in dark mode, 2.6:1 on the background. Fine for bars and areas, too faint for text.',
    );
});

test('Broadsheet shows its read-only palette without color warnings', async () => {
  const studio = await renderStudio({ hash: '#/themes/broadsheet' });
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  const colors = ['#10547e', '#bc322d', '#09836c', '#a46600', '#601c4e', '#52473d'];
  for (const [index, color] of colors.entries()) {
    const field = palette.getByRole('textbox', { name: `Color ${index + 1}`, exact: true });
    await expect.element(field).toBeDisabled();
    await expect.element(field).toHaveValue(color);
    await expect.element(field).toHaveAccessibleDescription('');
  }
  await expect
    .element(studio.getByRole('button', { name: 'Colors 6 categorical', exact: true }))
    .toBeVisible();
});

test('a saved copy of the old Broadsheet palette still reports every warning', async () => {
  const copy = { ...herald, config: broadsheet };
  const studio = await renderStudio({ hash: '#/themes/herald', themes: { stored: [copy] } });
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  const descriptions = [
    '',
    'Similar in dark mode: hard to tell from 4 with red-green color blindness.',
    'Low contrast in light mode, 2.2:1 on the background. Fine for bars and areas, too faint for text.',
    'Low contrast in light mode, 2.1:1 on the background. Fine for bars and areas, too faint for text. Similar in dark mode: hard to tell from 2 with red-green color blindness.',
    'Similar: hard to tell from 6 with red-green color blindness.',
    'Similar: hard to tell from 5 with red-green color blindness.',
  ];
  for (const [index, description] of descriptions.entries()) {
    const field = palette.getByRole('textbox', { name: `Color ${index + 1}`, exact: true });
    await expect.element(field).toHaveAccessibleDescription(description);
  }
  await expect
    .element(studio.getByRole('button', { name: 'Colors 6 categorical, 6 flags', exact: true }))
    .toBeVisible();
});

test('each swatch number sits beside its color and the warning runs below both', async () => {
  const studio = await editor();
  await paste(studio, '#555555 #4170cb');
  const palette = studio.getByRole('grid', { name: 'Categorical palette, in order', exact: true });
  const label = await palette.getByText('1', { exact: true }).findElement();
  const input = await palette.getByRole('textbox', { name: 'Color 1', exact: true }).findElement();
  const warning = await palette.getByText(/Low contrast in dark mode/).findElement();
  const labelBox = label.getBoundingClientRect();
  const inputBox = input.getBoundingClientRect();
  const warningBox = warning.getBoundingClientRect();
  expect(labelBox.right).toBeLessThanOrEqual(inputBox.left);
  expect(labelBox.bottom).toBeGreaterThan(inputBox.top);
  expect(warningBox.top).toBeGreaterThanOrEqual(inputBox.bottom);
  expect(warningBox.left).toBeLessThanOrEqual(labelBox.left);
});
