import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { chartBackground } from '../test/chart-background';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { failThemeWrites } from '../test/storage';
import {
  editor,
  expectNotices,
  expectStoredTheme,
  herald,
  holdThemeTime,
  store,
  stroke,
} from '../test/theme-editor';
import { defaultTheme } from '../themes/theme-library';

test('edits the live draft, saves all edited paths and offers the update on the chart', async () => {
  const studio = await editor();
  const palette = resolveTheme(herald.config).colors.categorical.slice(0, 5);
  await stroke(studio, palette);
  for (const [name, value] of [
    ['Color 1', '#123456'],
    ['Muted', '#654321'],
    ['Title size', '30'],
  ]) {
    await studio.getByRole('textbox', { name, exact: true }).fill(value);
    await studio.userEvent.tab();
  }
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await stroke(studio, ['#123456', ...resolveTheme(herald.config).colors.categorical.slice(1, 5)]);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const expected = structuredClone(herald);
  if (Array.isArray(expected.config.colors) || !expected.config.colors)
    throw new Error('Expected named theme colors');
  expected.config.colors.categorical = [
    '#123456',
    ...(expected.config.colors.categorical?.slice(1) ?? []),
  ];
  delete expected.config.colors.categoricalFill;
  expected.config.colors.muted = '#654321';
  expected.config.chrome = {
    ...expected.config.chrome,
    title: { ...expected.config.chrome?.title, fontSize: 30 },
  };
  expected.config.fonts = {
    ...expected.config.fonts,
    sizes: { ...expected.config.fonts?.sizes, title: 30 },
  };
  await expectStoredTheme(await store(), expected, 2);
  await expectNotices(studio, []);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect
    .element(
      studio.getByText('“Herald” was updated. Apply it to this chart, or keep its current look.', {
        exact: true,
      }),
    )
    .toBeVisible();
});
test('discard restores both fields and the live drawing', async () => {
  const studio = await editor();
  const palette = resolveTheme(herald.config).colors.categorical.slice(0, 5);
  const original = palette[0];
  await stroke(studio, palette);
  await studio.getByRole('textbox', { name: 'Color 1', exact: true }).fill('#123456');
  await studio.userEvent.tab();
  await stroke(studio, ['#123456', ...resolveTheme(herald.config).colors.categorical.slice(1, 5)]);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Color 1', exact: true }))
    .toHaveValue(original);
  await stroke(studio, palette);
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), herald, 1);
});
test('preview switches between dark and light sheets', async () => {
  const studio = await editor();
  const region = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  const rgb = () => {
    const color = chartBackground(region);
    const hex = color.replace('#', '');
    const channels = [0, 2, 4]
      .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((channel) =>
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
      );
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(0.8);
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Dark', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeLessThan(0.2);
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Light', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(0.8);
});
test('default is written immediately and clearing it names Clarity', async () => {
  const studio = await editor();
  await expectNotices(studio, []);
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect.poll(async () => defaultTheme(await store())).toEqual(herald);
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toBeChecked();
  await expectNotices(studio, []);
  await expect
    .element(
      studio.getByText(
        'New charts start with Herald now. Charts you already made keep their theme.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect.poll(async () => defaultTheme(await store())).toBeNull();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .not.toBeChecked();
  await expectNotices(studio, []);
  await expect
    .element(
      studio.getByText(
        'New charts start with Clarity now. Charts you already made keep their theme.',
        { exact: true },
      ),
    )
    .toBeVisible();
  failThemeWrites();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expectNotices(studio, [
    'The theme was not saved. This browser is out of space; delete charts or themes.',
  ]);
  expect(await defaultTheme(await store())).toBeNull();
  await expectStoredTheme(await store(), herald, 1);
});

test('palette paste refuses invalid colors and length, then saves the entire palette', async () => {
  const studio = await editor();
  await studio.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Paste hex values', exact: true });
  const values = dialog.getByRole('textbox', { name: 'Hex values', exact: true });
  for (const [text, error] of [
    ['blue', '“blue” is not a hex color like #1d4e89.'],
    ['#123456', 'A palette needs 2 to 12 colors.'],
    [Array(13).fill('#123456').join(' '), 'A palette needs 2 to 12 colors.'],
  ]) {
    await values.fill(text);
    await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
    await expect
      .poll(async () => (await dialog.getByRole('alert').findElement()).textContent)
      .toBe(error);
  }
  await values.fill('#ABC, #123456');
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const expected = structuredClone(herald);
  if (Array.isArray(expected.config.colors) || !expected.config.colors)
    throw new Error('Expected named colors');
  expected.config.colors.categorical = ['#aabbcc', '#123456'];
  delete expected.config.colors.categoricalFill;
  await expectStoredTheme(await store(), expected, 2);
  await expectNotices(studio, []);
});

test('stored CSS color names open as hex controls without changing the saved tokens', async () => {
  holdThemeTime();
  const { renderStudio } = await import('../test/studio');
  const cssTheme = {
    ...herald,
    config: {
      ...herald.config,
      colors: { background: 'white', text: 'black', categorical: ['red', 'rgb(0, 128, 0)'] },
    },
  };
  const studio = await renderStudio({ themes: { stored: [cssTheme] }, hash: '#/themes/herald' });
  for (const [name, value] of [
    ['Background', '#ffffff'],
    ['Text', '#000000'],
    ['Color 1', '#ff0000'],
    ['Color 2', '#008000'],
  ]) {
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  }
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('CSS colors');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expectStoredTheme(await store(), { ...cssTheme, name: 'CSS colors' }, 2);
  await expectNotices(studio, []);
});

test('an empty stored palette can be filled without creating an undefined color', async () => {
  holdThemeTime();
  const { renderStudio } = await import('../test/studio');
  const empty = { ...herald, config: { ...herald.config, colors: { categorical: [] } } };
  const studio = await renderStudio({ themes: { stored: [empty] }, hash: '#/themes/herald' });
  await studio.getByRole('button', { name: 'Add a color', exact: true }).click();
  const expected = resolveTheme().colors.categorical.slice(0, 2);
  for (const [index, color] of expected.entries())
    await expect
      .element(studio.getByRole('textbox', { name: `Color ${index + 1}`, exact: true }))
      .toHaveValue(color);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  await expectStoredTheme(
    await store(),
    { ...empty, config: { ...empty.config, colors: { categorical: expected } } },
    2,
  );
  await expectNotices(studio, []);
});

test('an empty name is refused without changing the saved theme and a corrected name saves', async () => {
  const studio = await editor();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, [
    'The theme\'s "name" field must be nonempty text.',
    'Unsaved changes',
  ]);
  await expectStoredTheme(await store(), herald, 1);
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Recovered');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), { ...herald, name: 'Recovered' }, 2);
});
