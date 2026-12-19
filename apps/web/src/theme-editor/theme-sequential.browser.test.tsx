import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, test } from 'vitest';
import { choose, select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { expectNotices, expectStoredTheme, holdThemeTime, store } from '../test/theme-editor';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const copied = {
  ...structuredClone(BUILT_IN_THEMES[0]),
  id: 'copy-of-clarity',
  name: 'Copy of Clarity',
};
async function bins(studio: Studio) {
  const map = await studio.getByRole('region', { name: 'Map preview', exact: true }).findElement();
  return [
    ...new Set(
      Array.from(
        map.querySelectorAll('svg path[data-bin-index]'),
        (path) => `${path.getAttribute('data-bin-index')}: ${path.getAttribute('fill')}`,
      ),
    ),
  ].sort();
}
const blue = ['#e2eff5', '#b7d8ea', '#509bc5', '#2176a9', '#08456e'];
const green = ['#e5f5e0', '#c7e9c0', '#74c476', '#31a354', '#006d2c'];
function filled(colors: string[]) {
  return colors.map((color, index) => `${index}: ${color}`);
}

test('choosing another default ramp and returning to blue leaves the copied theme unchanged', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-clarity');
  await expect.element(select(studio, 'Default ramp')).toHaveTextContent('blue');
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(blue));
  await choose(studio, 'Default ramp', 'green');
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(green));
  await expectNotices(studio, ['Unsaved changes']);
  await choose(studio, 'Default ramp', 'blue');
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(blue));
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), copied, 1);
});

test('custom dark sequential stops preserve light colors and return to plain derived stops', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-clarity');
  await expect.element(studio.getByText('Categorical dark variant', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Sequential dark variant', { exact: true })).toBeVisible();
  const colors = copied.config.colors;
  if (!colors || Array.isArray(colors) || !colors.sequential)
    throw new Error('Expected sequential theme colors');
  const dark = adaptTheme(resolveTheme(copied.config)).colors.sequential.blue;
  const darkBins = [dark[0], dark[1], dark[3], dark[4], dark[5]];
  const preview = studio.getByRole('radiogroup', { name: 'Preview', exact: true });
  await preview.getByText('Dark', { exact: true }).click();
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(darkBins));
  const variant = studio.getByRole('radiogroup', { name: 'Sequential dark variant', exact: true });
  await variant.getByText('Custom', { exact: true }).click();
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(darkBins));
  await studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }).fill('#102030');
  await studio.userEvent.tab();
  await expect
    .poll(() => bins(studio), RENDERED_DOWNLOAD)
    .toEqual(filled(['#102030', ...darkBins.slice(1)]));
  const stops = colors.sequential.blue.map((stop, index) => ({
    light: typeof stop === 'string' ? stop : stop.light,
    dark: index === 0 ? '#102030' : dark[index],
  }));
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    {
      ...copied,
      config: {
        ...copied.config,
        colors: { ...colors, sequential: { ...colors.sequential, blue: stops } },
      },
    },
    2,
  );
  await preview.getByText('Light', { exact: true }).click();
  await expect.poll(() => bins(studio), RENDERED_DOWNLOAD).toEqual(filled(blue));
  await variant.getByText('Made from these colors', { exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const plain = {
    ...copied.config,
    colors: {
      ...colors,
      sequential: { ...colors.sequential, blue: stops.map(({ light }) => light) },
    },
  };
  await expectStoredTheme(await store(), { ...copied, config: plain }, 3);
  await preview.getByText('Dark', { exact: true }).click();
  const derived = adaptTheme(resolveTheme(plain)).colors.sequential.blue;
  await expect
    .poll(() => bins(studio), RENDERED_DOWNLOAD)
    .toEqual(filled([derived[0], derived[1], derived[3], derived[4], derived[5]]));
});

test('changing the default ramp preserves another ramp’s custom dark stops and names them in the picker', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-clarity');
  const colors = copied.config.colors;
  if (!colors || Array.isArray(colors) || !colors.sequential)
    throw new Error('Expected sequential colors');
  const dark = adaptTheme(resolveTheme(copied.config)).colors.sequential.blue;
  const variant = studio.getByRole('radiogroup', { name: 'Sequential dark variant', exact: true });
  await variant.getByText('Custom', { exact: true }).click();
  await studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }).fill('#102030');
  await studio.userEvent.tab();
  await choose(studio, 'Default ramp', 'green');
  await expect
    .element(variant.getByRole('radio', { name: 'Made from these colors', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }))
    .not.toBeInTheDocument();
  await select(studio, 'Default ramp').click();
  const listbox = studio.getByRole('listbox');
  await expect
    .element(listbox.getByRole('option', { name: 'blue', exact: true }))
    .toHaveTextContent('blueCustom dark');
  await expect
    .element(listbox.getByRole('option', { name: 'blue', exact: true }))
    .toHaveAccessibleDescription('Custom dark');
  await expect
    .element(listbox.getByRole('option', { name: 'green', exact: true }))
    .toHaveTextContent('green');
  await studio.userEvent.keyboard('{Escape}');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    {
      ...copied,
      config: {
        ...copied.config,
        colors: {
          ...colors,
          defaultSequential: 'green',
          sequential: {
            ...colors.sequential,
            blue: colors.sequential.blue.map((stop, index) => ({
              light: typeof stop === 'string' ? stop : stop.light,
              dark: index === 0 ? '#102030' : dark[index],
            })),
          },
        },
      },
    },
    2,
  );
});

const importedRamps: { name: string; theme: StudioTheme }[] = [
  {
    name: 'no sequential object',
    theme: {
      ...copied,
      id: 'imported',
      name: 'Imported',
      config: { colors: { categorical: ['#123456', '#abcdef'] } },
    },
  },
  {
    name: 'another authored ramp',
    theme: {
      ...copied,
      id: 'imported',
      name: 'Imported',
      config: {
        colors: {
          categorical: ['#123456', '#abcdef'],
          sequential: { green: ['#abcdef', '#123456'] },
        },
      },
    },
  },
];
test.each(importedRamps)(
  'derived colors remove a temporary default ramp from an imported theme with $name',
  async ({ theme }) => {
    holdThemeTime();
    const studio = await renderStudio({ themes: { stored: [theme] }, hash: '#/themes/imported' });
    const variant = studio.getByRole('radiogroup', {
      name: 'Sequential dark variant',
      exact: true,
    });
    await variant.getByText('Custom', { exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }))
      .toBeVisible();
    await expectNotices(studio, ['Unsaved changes']);
    await variant.getByText('Made from these colors', { exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Dark stop 1', exact: true }))
      .not.toBeInTheDocument();
    await expectNotices(studio, []);
    await expectStoredTheme(await store(), theme, 1);
  },
);
