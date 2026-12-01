import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { chartBackground } from '../test/chart-background';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { failThemeWrites } from '../test/storage';
import { defaultTheme, openTheme } from '../themes/theme-library';
import { back, editor, herald, store, stroke } from './test-support';

test('edits the live draft, saves all edited paths and offers the update on the chart', async () => {
  const studio = await editor();
  await stroke(studio, resolveTheme(herald.config).colors.categorical[0]);
  for (const [name, value] of [
    ['Color 1', '#123456'],
    ['Muted', '#654321'],
    ['Title size', '30'],
  ]) {
    await studio.getByRole('textbox', { name, exact: true }).fill(value);
    await studio.userEvent.tab();
  }
  await expect.element(studio.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await stroke(studio, '#123456');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const opened = await openTheme(await store(), 'herald');
  expect(opened.kind).toBe('stored');
  if (opened.kind !== 'stored') throw new Error('Herald was not saved');
  const colors = opened.theme.config.colors;
  if (Array.isArray(colors)) throw new Error('Expected named theme colors');
  expect({
    palette: colors?.categorical?.[0],
    muted: colors?.muted,
    title: opened.theme.config.chrome?.title?.fontSize,
    mirrored: opened.theme.config.fonts?.sizes?.title,
  }).toEqual({ palette: '#123456', muted: '#654321', title: 30, mirrored: 30 });
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe(back);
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
  const original = resolveTheme(herald.config).colors.categorical[0];
  await stroke(studio, original);
  await studio.getByRole('textbox', { name: 'Color 1', exact: true }).fill('#123456');
  await studio.userEvent.tab();
  await stroke(studio, '#123456');
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Color 1', exact: true }))
    .toHaveValue(original);
  await stroke(studio, original);
});
test('preview switches between dark and light sheets', async () => {
  const studio = await editor();
  const region = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  const rgb = () => {
    const color = chartBackground(region);
    const hex = color.replace('#', '');
    return Number.parseInt(hex.slice(0, 2), 16);
  };
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(200);
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Dark', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeLessThan(80);
  await studio
    .getByRole('radiogroup', { name: 'Preview', exact: true })
    .getByText('Light', { exact: true })
    .click();
  await expect.poll(rgb, RENDERED_DOWNLOAD).toBeGreaterThan(200);
});
test('default is written immediately and clearing it names Clarity', async () => {
  const studio = await editor();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect.poll(async () => defaultTheme(await store())).toEqual(herald);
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
    .element(
      studio.getByText(
        'New charts start with Clarity now. Charts you already made keep their theme.',
        { exact: true },
      ),
    )
    .toBeVisible();
  failThemeWrites();
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'The theme was not saved. This browser is out of space; delete charts or themes.',
        { exact: true },
      ),
    )
    .toBeVisible();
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
    await expect.element(dialog.getByRole('alert')).toHaveTextContent(error);
  }
  await values.fill('#ABC, #123456');
  await dialog.getByRole('button', { name: 'Use colors', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const opened = await openTheme(await store(), 'herald');
  if (opened.kind !== 'stored') throw new Error('Herald is missing');
  const colors = opened.theme.config.colors;
  expect(Array.isArray(colors) ? colors : colors?.categorical).toEqual(['#aabbcc', '#123456']);
  expect(resolveTheme(opened.theme.config).colors.categoricalFill).toEqual(['#aabbcc', '#123456']);
});

test('stored CSS color names open as hex controls without changing the saved tokens', async () => {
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
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const opened = await openTheme(await store(), 'herald');
  expect(opened.kind === 'stored' ? opened.theme : opened).toEqual({
    ...cssTheme,
    name: 'CSS colors',
  });
});

test('an empty stored palette can be filled without creating an undefined color', async () => {
  const { renderStudio } = await import('../test/studio');
  const empty = { ...herald, config: { ...herald.config, colors: { categorical: [] } } };
  const studio = await renderStudio({ themes: { stored: [empty] }, hash: '#/themes/herald' });
  await studio.getByRole('button', { name: 'Add a color', exact: true }).click();
  const expected = resolveTheme().colors.categorical.slice(0, 2);
  for (const [index, color] of expected.entries())
    await expect
      .element(studio.getByRole('textbox', { name: `Color ${index + 1}`, exact: true }))
      .toHaveValue(color);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const opened = await openTheme(await store(), 'herald');
  expect(opened.kind === 'stored' ? opened.theme.config.colors : opened).toEqual({
    categorical: expected,
  });
});
