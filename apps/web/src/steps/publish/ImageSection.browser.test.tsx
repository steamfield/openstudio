/** Sized downloads use real OpenChart renders and browser image decoding. */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test, vi } from 'vitest';
import { captureProjectDownload } from '../../test/document-menu';
import { pressChoice, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { select } from '../../test/visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
function imageButton(studio: Studio) {
  return studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true });
}
function captureImages() {
  const files: { name: string; blob: Promise<Blob> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: fetch(this.href).then((response) => response.blob()) });
  });
  onTestFinished(() => click.mockRestore());
  return files;
}
async function exportedSvg(studio: Studio) {
  const files = captureProjectDownload();
  await imageButton(studio).click();
  await expect.poll(() => files.length).toBe(1);
  return new DOMParser().parseFromString(await files[0].text, 'image/svg+xml');
}
const notes: ChartSpec = {
  ...revenueSpec,
  annotations: [
    {
      id: 'note',
      type: 'text',
      x: '2021-01-01',
      y: 300,
      text: 'A note in the image',
      responsive: false,
    },
  ],
};

test('Social card PNG at 2x includes notes and downloads at the captioned size', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(notes) });
  const files = captureImages();
  await pressChoice(studio, 'Size', 'Social card');
  await expect
    .element(
      studio.getByText('amazon-pulls-away-from-its-peers.png · 2400 by 1260 px', { exact: true }),
    )
    .toBeVisible();
  await imageButton(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['amazon-pulls-away-from-its-peers.png']);
  const blob = await files[0].blob;
  const image = await createImageBitmap(blob);
  expect({ type: blob.type, width: image.width, height: image.height }).toEqual({
    type: 'image/png',
    width: 2400,
    height: 1260,
  });
  image.close();
  // SVG exposes the note text, in addition to the raster's decoded dimensions.
  await pressChoice(studio, 'Format', 'SVG');
  const svg = await exportedSvg(studio);
  expect(svg.documentElement.textContent).toContain('A note in the image');
});

test('Chart only removes title and footer while transparent SVG keeps legible axis labels', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Format', 'SVG');
  const before = await exportedSvg(studio);
  const text = (svg: Document) =>
    Array.from(svg.querySelectorAll('text'), (node) => node.textContent);
  expect(text(before)).toContain('Amazon pulls away from its peers');
  expect(text(before)).toContain('Rounded example data; fiscal-year reporting periods differ.');
  const section = studio.getByRole('group', { name: 'Image', exact: true });
  await section.getByText('Chart only, without title and footer', { exact: true }).click();
  await pressChoice(studio, 'Background', 'Transparent');
  const after = await exportedSvg(studio);
  const expected = text(before).filter(
    (value) =>
      ![
        'Amazon pulls away from its peers',
        'Annual revenue, 2019–2024 · $ billions',
        'Source: Company annual reports (SEC 10-K filings)',
        'Rounded example data; fiscal-year reporting periods differ.',
      ].includes(value ?? ''),
  );
  expect(text(after)).toEqual(expected);
  const axis = Array.from(after.querySelectorAll('text')).find(
    (node) => node.textContent === 'Revenue · $ billions',
  );
  expect(axis).toBeDefined();
  expect(axis?.getAttribute('fill')).not.toBe('transparent');
  expect(after.documentElement.outerHTML).toContain('transparent');
});

const table: TableSpec = {
  type: 'table',
  data: [
    { Name: 'Alpha', Value: 10 },
    { Name: 'Beta', Value: 20 },
    { Name: 'Gamma', Value: 30 },
  ],
  columns: [{ key: 'Name' }, { key: 'Value' }],
  pagination: { pageSize: 2 },
  search: false,
  chrome: { title: 'First page' },
};
test('Table SVG contains every first-page cell and unavailable formats and heights explain why', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
  await expect.element(studio.getByRole('radio', { name: 'JPG', exact: true })).toBeDisabled();
  for (const name of ['Social card', 'Square'])
    await expect
      .element(
        studio
          .getByRole('radiogroup', { name: 'Size', exact: true })
          .getByRole('radio', { name, exact: true }),
      )
      .toBeDisabled();
  await expect
    .element(studio.getByText('Tables export as PNG or SVG.', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText("A table's height follows its rows. Choose a width.", { exact: true }),
    )
    .toBeVisible();
  await pressChoice(studio, 'Format', 'SVG');
  const svg = await exportedSvg(studio);
  expect(Array.from(svg.querySelectorAll('text'), (node) => node.textContent)).toEqual([
    'First page',
    'NAME',
    'VALUE',
    'Alpha',
    '10',
    'Beta',
    '20',
    'OpenChart',
  ]);
});

test('An image uses the preview year changed after selecting its size', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Size', 'Phone');
  await pressChoice(studio, 'Format', 'SVG');
  const before = await exportedSvg(studio);
  const subtitle = (svg: Document) =>
    Array.from(svg.querySelectorAll('text tspan'), (node) => node.textContent).join(' ');
  expect(subtitle(before)).not.toContain('Preview through 2021');
  await select(studio, /Preview through year$/, '2021');
  const after = await exportedSvg(studio);
  expect(subtitle(after)).toContain('Preview through 2021');
  expect(
    Array.from(after.querySelectorAll('text'), (node) => node.textContent).filter((value) =>
      /^20\d{2}$/.test(value ?? ''),
    ),
  ).toEqual(['2019', '2020', '2021']);
  expect(after.documentElement.getAttribute('viewBox')?.split(' ')[2]).toBe('320');
});

test('Custom width measures its scale limit and JPG requires the theme background', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Size', 'Custom width');
  await typeNumber(studio, 'Width', '4000');
  await expect
    .element(studio.getByText('Too large at 3x. Largest available: 2x', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Scale', exact: true })
        .getByRole('radio', { name: '3x', exact: true }),
    )
    .toBeDisabled();
  await pressChoice(studio, 'Scale', '1x');
  await typeNumber(studio, 'Width', '400');
  await pressChoice(studio, 'Background', 'Transparent');
  await pressChoice(studio, 'Format', 'JPG');
  await expect
    .element(studio.getByRole('radio', { name: 'Transparent', exact: true }))
    .toBeDisabled();
  await expect.element(studio.getByRole('radio', { name: 'Theme', exact: true })).toBeChecked();
  const files = captureImages();
  await imageButton(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['amazon-pulls-away-from-its-peers.jpg']);
  const blob = await files[0].blob;
  const image = await createImageBitmap(blob);
  expect({ type: blob.type, width: image.width }).toEqual({ type: 'image/jpeg', width: 400 });
  image.close();
});

test('An off-screen font readiness failure shows the image failure once and a later size recovers', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(imageButton(studio)).toBeEnabled();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const failure = new Error('Font readiness failed');
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => Promise.reject(failure));
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await pressChoice(studio, 'Size', 'Phone');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('The image could not be made. Try again.');
  expect(log.mock.calls).toEqual([['Export failed.', failure]]);
  await expect.element(imageButton(studio)).toBeDisabled();
  ready.mockRestore();
  await pressChoice(studio, 'Size', 'Tablet');
  await expect.element(imageButton(studio)).toBeEnabled();
  await pressChoice(studio, 'Format', 'SVG');
  const svg = await exportedSvg(studio);
  expect(svg.documentElement.textContent).toContain('Amazon pulls away from its peers');
});
