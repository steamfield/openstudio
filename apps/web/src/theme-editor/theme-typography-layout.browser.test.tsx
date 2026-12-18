import { resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, test } from 'vitest';
import { choose, select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import {
  chart,
  drop,
  expectNotices,
  expectStoredTheme,
  holdThemeTime,
  store,
} from '../test/theme-editor';
import { themeAssets } from '../themes/theme-library';

test('a duplicated theme uses the uploaded title font while labels keep the body font, then returns to Same as body', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-clarity');
  const original = {
    ...structuredClone(BUILT_IN_THEMES[0]),
    id: 'copy-of-clarity',
    name: 'Copy of Clarity',
  };
  const themes = await store();
  await expectStoredTheme(themes, original, 1);
  await expect
    .element(select(studio, 'Title font'))
    .toHaveTextContent('Schibsted Grotesk Variable');
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'HeraldMono-Regular.woff2')]);
  await expect
    .element(studio.getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('Herald Mono');
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => face.family === 'Herald Mono')
          .map((face) => ({
            family: face.family,
            weight: face.weight,
            style: face.style,
            status: face.status,
          })),
      RENDERED_DOWNLOAD,
    )
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText(/^Amazon pulls away/);
  const axis = studio
    .getByRole('region', { name: 'Bar preview', exact: true })
    .getByRole('img')
    .getByText('India', { exact: true });
  async function families() {
    return [
      getComputedStyle(await title.findElement()).fontFamily,
      getComputedStyle(await axis.findElement()).fontFamily,
    ];
  }
  const reference = document.createElement('span');
  reference.style.fontFamily = resolveTheme(original.config).fonts.family;
  document.body.append(reference);
  const body = getComputedStyle(reference).fontFamily;
  reference.style.fontFamily = resolveTheme(original.config).chrome.title.fontFamily ?? '';
  const headline = getComputedStyle(reference).fontFamily;
  reference.remove();
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([headline, body]);
  await choose(studio, 'Title font', 'Source Serif 4');
  await expect
    .poll(families, RENDERED_DOWNLOAD)
    .toEqual(['"Source Serif 4", Georgia, serif', body]);
  await choose(studio, 'Title font', 'Schibsted Grotesk Variable');
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([headline, body]);
  await choose(studio, 'Title font', 'Herald Mono');
  const family = '"Herald Mono", "Inter Variable", Inter, sans-serif';
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([family, body]);
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const uploaded: StudioTheme = {
    ...original,
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
  };
  const expected = {
    ...uploaded,
    config: {
      ...original.config,
      chrome: {
        ...original.config.chrome,
        title: { ...original.config.chrome?.title, fontFamily: family },
      },
    },
  };
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(themes, expected, 2);
  expect(await themeAssets(themes, withTheme(chart, expected))).toEqual({
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', bytes }],
    missingFamilies: [],
  });
  const fontRow = studio.getByRole('group', { name: 'Uploaded font 1', exact: true });
  await fontRow
    .getByRole('textbox', { name: 'Family for font 1', exact: true })
    .fill('Renamed Mono');
  await expect.element(select(studio, 'Title font')).toHaveTextContent('Renamed Mono');
  const renamedStack = '"Renamed Mono", "Inter Variable", Inter, sans-serif';
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([renamedStack, body]);
  const renamed: StudioTheme = {
    ...uploaded,
    fonts: [{ ...uploaded.fonts[0], family: 'Renamed Mono' }],
  };
  const renamedTitle = {
    ...expected,
    fonts: renamed.fonts,
    config: {
      ...expected.config,
      chrome: {
        ...expected.config.chrome,
        title: { ...expected.config.chrome.title, fontFamily: renamedStack },
      },
    },
  };
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(themes, renamedTitle, 3);
  await choose(studio, 'Title font', 'Same as body');
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([body, body]);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const sameAsBody = structuredClone(original);
  delete sameAsBody.config.chrome?.title?.fontFamily;
  await expectStoredTheme(themes, { ...renamed, config: sameAsBody.config }, 4);
  expect(await themeAssets(themes, withTheme(chart, renamed))).toEqual({
    fonts: [],
    missingFamilies: [],
  });
  await choose(studio, 'Title font', 'Renamed Mono');
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([renamedStack, body]);
  await fontRow.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.element(select(studio, 'Title font')).toHaveTextContent('Same as body');
  await expect.poll(families, RENDERED_DOWNLOAD).toEqual([body, body]);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(themes, sameAsBody, 5);
});

test('header and footer alignment update every chrome element and Left removes all six overrides', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-clarity');
  const original = {
    ...structuredClone(BUILT_IN_THEMES[0]),
    id: 'copy-of-clarity',
    name: 'Copy of Clarity',
  };
  const line = studio.getByRole('region', { name: 'Line preview', exact: true });
  async function anchors() {
    const map = await studio
      .getByRole('region', { name: 'Map preview', exact: true })
      .findElement();
    const source = Array.from(map.querySelectorAll('svg text')).find((text) =>
      text.textContent?.startsWith('Source: World Bank'),
    );
    return [
      (await line.getByText(/^Amazon pulls away/).findElement())
        .closest('text')
        ?.getAttribute('text-anchor'),
      source?.getAttribute('text-anchor'),
    ];
  }
  await expect.poll(anchors, RENDERED_DOWNLOAD).toEqual(['start', 'start']);
  await studio
    .getByRole('radiogroup', { name: 'Header alignment', exact: true })
    .getByText('Center', { exact: true })
    .click();
  await studio
    .getByRole('radiogroup', { name: 'Footer alignment', exact: true })
    .getByText('Right', { exact: true })
    .click();
  await expect.poll(anchors, RENDERED_DOWNLOAD).toEqual(['middle', 'end']);
  const expected = structuredClone(original);
  expected.config.chrome = { ...expected.config.chrome };
  for (const key of ['eyebrow', 'title', 'subtitle'] as const)
    expected.config.chrome[key] = { ...expected.config.chrome[key], align: 'center' };
  for (const key of ['source', 'byline', 'footer'] as const)
    expected.config.chrome[key] = { ...expected.config.chrome[key], align: 'right' };
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), expected, 2);
  for (const name of ['Header alignment', 'Footer alignment'])
    await studio
      .getByRole('radiogroup', { name, exact: true })
      .getByText('Left', { exact: true })
      .click();
  await expect.poll(anchors, RENDERED_DOWNLOAD).toEqual(['start', 'start']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), original, 3);
});

test('an imported unavailable title family stays named and Same as body removes the empty chrome', async () => {
  holdThemeTime();
  const imported: StudioTheme = {
    ...BUILT_IN_THEMES[0],
    id: 'imported',
    name: 'Imported',
    config: { chrome: { title: { fontFamily: '"Archive Serif", Georgia, serif' } } },
  };
  const studio = await renderStudio({ themes: { stored: [imported] }, hash: '#/themes/imported' });
  const trigger = select(studio, 'Title font');
  await expect.element(trigger).toHaveTextContent('Archive Serif');
  await trigger.click();
  await expect
    .element(studio.getByRole('option', { name: 'Archive Serif', exact: true }))
    .toBeDisabled();
  await studio.userEvent.keyboard('{Escape}');
  await choose(studio, 'Title font', 'Same as body');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), { ...imported, config: {} }, 2);
});

test('returning sparse imported chrome to its defaults leaves no unsaved changes', async () => {
  holdThemeTime();
  const imported: StudioTheme = {
    ...BUILT_IN_THEMES[0],
    id: 'imported',
    name: 'Imported',
    config: { chrome: { title: { fontSize: 30 }, source: { prefix: 'Data: ' } } },
  };
  const studio = await renderStudio({ themes: { stored: [imported] }, hash: '#/themes/imported' });
  await choose(studio, 'Title font', 'Source Serif 4');
  await expectNotices(studio, ['Unsaved changes']);
  await choose(studio, 'Title font', 'Same as body');
  await expectNotices(studio, []);
  for (const name of ['Header alignment', 'Footer alignment']) {
    const group = studio.getByRole('radiogroup', { name, exact: true });
    await group.getByText('Center', { exact: true }).click();
    await expectNotices(studio, ['Unsaved changes']);
    await group.getByText('Left', { exact: true }).click();
    await expectNotices(studio, []);
  }
  await expectStoredTheme(await store(), imported, 1);
});

test('mixed header and footer alignments show no selection until the designer chooses a shared alignment', async () => {
  holdThemeTime();
  const imported: StudioTheme = {
    ...BUILT_IN_THEMES[0],
    id: 'imported',
    name: 'Imported',
    config: {
      chrome: {
        eyebrow: { align: 'center' },
        title: { align: 'right' },
        source: { align: 'center' },
        byline: { align: 'right' },
      },
    },
  };
  const studio = await renderStudio({ themes: { stored: [imported] }, hash: '#/themes/imported' });
  for (const name of ['Header alignment', 'Footer alignment']) {
    const group = studio.getByRole('radiogroup', { name, exact: true });
    for (const option of ['Left', 'Center', 'Right'])
      await expect
        .element(group.getByRole('radio', { name: option, exact: true }))
        .not.toBeChecked();
    await group.getByText('Center', { exact: true }).click();
    await expect.element(group.getByRole('radio', { name: 'Center', exact: true })).toBeChecked();
    await group.getByText('Left', { exact: true }).click();
  }
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), { ...imported, config: {} }, 2);
});

test('renaming and removing an uploaded family retargets every chrome stack and preserves a near-matching body family', async () => {
  holdThemeTime();
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const imported: StudioTheme = {
    ...BUILT_IN_THEMES[0],
    id: 'imported',
    name: 'Imported',
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
    config: {
      fonts: { family: '"Herald Mono Display", serif', mono: '"Herald Mono", monospace' },
      chrome: {
        eyebrow: { fontFamily: "'Herald Mono', serif" },
        title: { fontFamily: 'Herald Mono, serif', fontSize: 30 },
        subtitle: { fontFamily: '"Herald Mono", serif' },
        source: { fontFamily: 'Herald Mono', prefix: 'Data: ' },
        byline: { fontFamily: '  "Herald Mono", serif' },
        footer: { fontFamily: 'herald mono, serif' },
      },
    },
  };
  const studio = await renderStudio({
    themes: { stored: [imported], assets: [bytes] },
    hash: '#/themes/imported',
  });
  const row = studio.getByRole('group', { name: 'Uploaded font 1', exact: true });
  await row.getByRole('textbox', { name: 'Family for font 1', exact: true }).fill('');
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expectStoredTheme(await store(), imported, 1);
  await row.getByRole('textbox', { name: 'Family for font 1', exact: true }).fill('Renamed Mono');
  const expected = structuredClone(imported);
  expected.fonts[0].family = 'Renamed Mono';
  for (const key of ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'] as const) {
    expected.config.chrome = {
      ...expected.config.chrome,
      [key]: {
        ...expected.config.chrome?.[key],
        fontFamily: '"Renamed Mono", "Inter Variable", Inter, sans-serif',
      },
    };
  }
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), expected, 2);
  await row.getByRole('button', { name: 'Remove', exact: true }).click();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    {
      ...imported,
      fonts: [],
      config: {
        fonts: imported.config.fonts,
        chrome: { title: { fontSize: 30 }, source: { prefix: 'Data: ' } },
      },
    },
    3,
  );
});
