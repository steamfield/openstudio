import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, test } from 'vitest';
import { choose, select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import {
  expectChartLogo,
  expectChartSource,
  logoDropzone,
  oversizedPngLogo,
  PNG_LOGO,
  uploadLogo,
} from '../test/theme-brand';
import {
  drop,
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  holdFileReads,
  holdThemeTime,
  store,
} from '../test/theme-editor';

const refusal =
  'This file is not a PNG or SVG logo, or it is over 200 KB. Upload a PNG or SVG up to 200 KB.';
const source = 'Source: Company annual reports (SEC 10-K filings)';

// A built-in's read-only Brand fields are asserted with the rest of its controls in
// theme-editor.browser.test.tsx ("a built-in opens read-only with every editing control disabled").
test('a copy of a built-in saves and reloads every brand field', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/clarity' });
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Clarity');
  await expectChartLogo(studio, null);
  const line = studio.getByRole('region', { name: 'Line preview', exact: true });
  await expectChartSource(studio, source);
  await uploadLogo(studio);
  await expectChartLogo(studio, { src: PNG_LOGO, height: 24, alt: 'Copy of Clarity' });
  await expect
    .element(studio.getByRole('img', { name: 'Copy of Clarity', exact: true }))
    .toHaveAttribute('src', PNG_LOGO);
  await expect
    .poll(async () => {
      const preview = await studio
        .getByRole('img', { name: 'Copy of Clarity', exact: true })
        .findElement();
      return preview instanceof HTMLImageElement
        ? { width: preview.naturalWidth, height: preview.naturalHeight }
        : null;
    }, RENDERED_DOWNLOAD)
    .toEqual({ width: 1, height: 1 });
  await expect.element(select(studio, 'Position')).toHaveTextContent('Bottom right');
  await expect
    .element(studio.getByRole('textbox', { name: 'Height', exact: true }))
    .toHaveValue('24');
  await expect
    .element(studio.getByRole('textbox', { name: 'Logo description', exact: true }))
    .toHaveValue('Copy of Clarity');
  await choose(studio, 'Position', 'Top left');
  await studio.getByRole('textbox', { name: 'Height', exact: true }).fill('32');
  await studio.userEvent.tab();
  await studio.getByRole('textbox', { name: 'Logo description', exact: true }).fill('Herald logo');
  await studio.getByRole('textbox', { name: 'Source prefix', exact: true }).fill('Quelle:');
  await expectChartLogo(studio, { src: PNG_LOGO, height: 32, alt: 'Herald logo' });
  await expectChartSource(studio, 'Quelle: Company annual reports (SEC 10-K filings)');
  const drawing = await line.findElement();
  await expect
    .poll(() => {
      const image = drawing.querySelector('svg image');
      const title = Array.from(drawing.querySelectorAll('svg text')).find((text) =>
        text.textContent?.startsWith('Amazon pulls away'),
      );
      return image && title
        ? {
            alignedWithTitle: image.getAttribute('x') === title.getAttribute('x'),
            aboveTitle: Number(image.getAttribute('y')) < Number(title.getAttribute('y')),
          }
        : null;
    }, RENDERED_DOWNLOAD)
    .toEqual({ alignedWithTitle: true, aboveTitle: true });
  await expect
    .element(studio.getByRole('button', { name: 'Brand Logo, Quelle:', exact: true }))
    .toBeVisible();
  await expectChartLogo(studio, { src: PNG_LOGO, height: 32, alt: 'Herald logo' }, 'Map preview');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const original = BUILT_IN_THEMES[0];
  const expected: StudioTheme = {
    ...original,
    id: 'copy-of-clarity',
    name: 'Copy of Clarity',
    config: {
      ...original.config,
      logo: { src: PNG_LOGO, position: 'top-left', height: 32, alt: 'Herald logo' },
      chrome: {
        ...original.config.chrome,
        source: { ...original.config.chrome?.source, prefix: 'Quelle: ' },
      },
    },
  };
  await expectStoredTheme(await store(), expected, 2);
  await studio.getByRole('row', { name: 'Wire Built in', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Source prefix', exact: true }))
    .toHaveValue('');
  await studio.getByRole('row', { name: 'Copy of Clarity No charts', exact: true }).click();
  for (const [name, value] of [
    ['Name', 'Copy of Clarity'],
    ['Height', '32'],
    ['Logo description', 'Herald logo'],
    ['Source prefix', 'Quelle:'],
  ])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  await expect.element(select(studio, 'Position')).toHaveTextContent('Top left');
  await expectChartLogo(studio, { src: PNG_LOGO, height: 32, alt: 'Herald logo' });
  await expectChartSource(studio, 'Quelle: Company annual reports (SEC 10-K filings)');
  await expect
    .element(studio.getByRole('button', { name: 'Brand Logo, Quelle:', exact: true }))
    .toBeVisible();
  await expectNotices(studio, []);
});

test.each([
  { kind: 'TTF', file: new File([new Uint8Array(ttfBytes())], 'Herald.ttf', { type: 'font/ttf' }) },
  {
    kind: '201 KB PNG',
    file: oversizedPngLogo(),
  },
])('$kind logo uploads leave a clean draft and the sheet unchanged', async ({ file }) => {
  const studio = await editor();
  await expectChartLogo(studio, null);
  const dropzone = await logoDropzone(studio);
  await drop(studio, [file], 'Drop a PNG or SVG logo here');
  await expect.element(dropzone.getByRole('alert')).toHaveTextContent(refusal);
  await expectNotices(studio, [refusal]);
  await expectChartLogo(studio, null);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expectStoredTheme(await store(), herald, 1);
});

test('Remove logo clears a saved logo from the draft and marks it unsaved', async () => {
  const studio = await editor();
  await uploadLogo(studio);
  await expectChartLogo(studio, { src: PNG_LOGO, height: 24, alt: 'Herald' });
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const settings = studio.getByRole('complementary', { name: 'Theme settings', exact: true });
  await expect
    .element(settings.getByRole('img', { name: 'Herald', exact: true }))
    .toHaveAttribute('src', PNG_LOGO);
  await settings.getByRole('button', { name: 'Remove logo', exact: true }).click();
  await expectChartLogo(studio, null);
  await expect
    .element(settings.getByRole('img', { name: 'Herald', exact: true }))
    .not.toBeInTheDocument();
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(await store(), herald, 3);
  await expectNotices(studio, []);
});

test('clearing the source prefix removes its key and preserves the other source settings', async () => {
  const studio = await editor();
  const prefix = studio.getByRole('textbox', { name: 'Source prefix', exact: true });
  await prefix.fill('Quelle:');
  await expectChartSource(studio, 'Quelle: Company annual reports (SEC 10-K filings)');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await prefix.fill('');
  await expectChartSource(studio, source);
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        chrome: { ...herald.config.chrome, source: { ...herald.config.chrome?.source } },
      },
    },
    3,
  );
  await expectNotices(studio, []);
});

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8"><text>é</text></svg>';
const SVG_LOGO = `data:image/svg+xml;base64,${btoa(Array.from(new TextEncoder().encode(svg), (byte) => String.fromCharCode(byte)).join(''))}`;

test('SVG upload uses the PNG defaults', async () => {
  const studio = await editor();
  await uploadLogo(studio, SVG_LOGO, 'herald.svg');
  await expectChartLogo(studio, { src: SVG_LOGO, height: 24, alt: 'Herald' });
  await expect.element(select(studio, 'Position')).toHaveTextContent('Bottom right');
  for (const [name, value] of [
    ['Height', '24'],
    ['Logo description', 'Herald'],
  ])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        logo: { src: SVG_LOGO, height: 24, position: 'bottom-right', alt: 'Herald' },
      },
    },
    2,
  );
  await expectNotices(studio, []);
});

test('an empty description blocks saving', async () => {
  const studio = await editor();
  await uploadLogo(studio);
  const description = studio.getByRole('textbox', { name: 'Logo description', exact: true });
  await expect.element(description).toHaveValue('Herald');
  await description.fill('');
  await expect.element(description).toHaveAccessibleDescription('Describe the logo.');
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expectNotices(studio, ['Describe the logo.', 'Unsaved changes']);
  await expectStoredTheme(await store(), herald, 1);
  await description.fill('Herald symbol');
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeEnabled();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        logo: { src: PNG_LOGO, height: 24, position: 'bottom-right', alt: 'Herald symbol' },
      },
    },
    2,
  );
  await expectNotices(studio, []);
});

test('height clamps to 8 and 96', async () => {
  const studio = await editor();
  await uploadLogo(studio);
  await expectChartLogo(studio, { src: PNG_LOGO, height: 24, alt: 'Herald' });
  const bounds: [string, number][] = [
    ['1', 8],
    ['100', 96],
  ];
  for (const [input, height] of bounds) {
    await studio.getByRole('textbox', { name: 'Height', exact: true }).fill(input);
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('textbox', { name: 'Height', exact: true }))
      .toHaveValue(String(height));
    await expectChartLogo(studio, { src: PNG_LOGO, height, alt: 'Herald' });
  }
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        logo: { src: PNG_LOGO, height: 96, position: 'bottom-right', alt: 'Herald' },
      },
    },
    2,
  );
  await expectNotices(studio, []);
});

test('the source prefix stops at 24 characters', async () => {
  const studio = await editor();
  const prefix = studio.getByRole('textbox', { name: 'Source prefix', exact: true });
  await prefix.fill('A source prefix longer than 24 characters');
  await expect.element(prefix).toHaveValue('A source prefix longer t');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        chrome: {
          ...herald.config.chrome,
          source: { ...herald.config.chrome?.source, prefix: 'A source prefix longer t ' },
        },
      },
    },
    2,
  );
  await expectNotices(studio, []);
});

test('a valid logo uploads while Name is empty', async () => {
  const studio = await editor();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('');
  await uploadLogo(studio);
  await expectChartLogo(studio, { src: PNG_LOGO, height: 24, alt: '' });
  await expectNotices(studio, ['Name the theme.', 'Describe the logo.', 'Unsaved changes']);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expectStoredTheme(await store(), herald, 1);
});

test('replacing a logo keeps its height position and description', async () => {
  const studio = await editor();
  await uploadLogo(studio);
  await expectChartLogo(studio, { src: PNG_LOGO, height: 24, alt: 'Herald' });
  await choose(studio, 'Position', 'Top left');
  await studio.getByRole('textbox', { name: 'Height', exact: true }).fill('32');
  await studio.userEvent.tab();
  await studio.getByRole('textbox', { name: 'Logo description', exact: true }).fill('Herald logo');
  await expectChartLogo(studio, { src: PNG_LOGO, height: 32, alt: 'Herald logo' });
  await uploadLogo(studio, SVG_LOGO, 'replacement.svg');
  for (const [name, value] of [
    ['Height', '32'],
    ['Logo description', 'Herald logo'],
  ])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  await expect.element(select(studio, 'Position')).toHaveTextContent('Top left');
  await expectChartLogo(studio, { src: SVG_LOGO, height: 32, alt: 'Herald logo' });
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      config: {
        ...herald.config,
        logo: { src: SVG_LOGO, height: 32, position: 'top-left', alt: 'Herald logo' },
      },
    },
    2,
  );
  await expectNotices(studio, []);
});

test('whitespace prefix input stays raw and clearing it restores a clean draft without empty containers', async () => {
  holdThemeTime();
  const plain: StudioTheme = { ...herald, config: {} };
  const studio = await renderStudio({ themes: { stored: [plain] }, hash: '#/themes/herald' });
  const prefix = studio.getByRole('textbox', { name: 'Source prefix', exact: true });
  await expect.element(prefix).toHaveValue('');
  await prefix.fill('  Quelle:  ');
  await expect.element(prefix).toHaveValue('  Quelle:  ');
  await expectChartSource(studio, 'Quelle: Company annual reports (SEC 10-K filings)');
  await prefix.fill('   ');
  await expect.element(prefix).toHaveValue('   ');
  await expectChartSource(studio, source);
  await expect
    .element(studio.getByRole('button', { name: 'Brand No logo', exact: true }))
    .toBeVisible();
  await expectNotices(studio, []);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expectStoredTheme(await store(), plain, 1);
  await prefix.fill('Quelle:');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(
    await store(),
    { ...plain, config: { chrome: { source: { prefix: 'Quelle: ' } } } },
    2,
  );
  await prefix.fill('');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectStoredTheme(await store(), plain, 3);
  await expectNotices(studio, []);
});

test('leaving during a held logo read keeps the newly selected theme clean', async () => {
  const studio = await editor();
  const release = holdFileReads('held.svg');
  await drop(studio, [new File([svg], 'held.svg')], 'Drop a PNG or SVG logo here');
  await expectNotices(studio, ['Unsaved changes']);
  await studio.getByRole('row', { name: 'Herald Sport No charts', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald Sport');
  await release();
  await expectChartLogo(studio, null);
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald Sport');
  await expectNotices(studio, []);
});

test("the samples draw the theme's brand line", async () => {
  const branded = { ...herald, footer: { attribution: true, brand: 'herald.example' } };
  const studio = await renderStudio({
    themes: { stored: [branded] },
    hash: `#/themes/${herald.id}`,
  });
  const line = studio.getByRole('region', { name: 'Line preview', exact: true });
  await expect.element(line.getByText('herald.example', { exact: true })).toBeVisible();
});
