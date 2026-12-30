/** Image formats: PNG, SVG, WebP and table downloads use real OpenChart renders and browser image decoding. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, onTestFinished, test, vi } from 'vitest';
import { choose, select as sizeSelect } from '../../test/data-step';
import { RENDERED_DOWNLOAD } from '../../test/document-menu';
import { pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import {
  captureImages,
  expectCaption,
  exportedSvg,
  imageButton,
  type Studio,
  table,
} from './ImageSection.test-support';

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

const CHROME_TEXT = [
  'Amazon pulls away from its peers',
  'Annual revenue, 2019–2024 · $ billions',
  'Source: Company annual reports (SEC 10-K filings)',
  'Rounded example data; fiscal-year reporting periods differ.',
];

function svgText(svg: Document) {
  return Array.from(svg.querySelectorAll('text'), (node) => node.textContent);
}

/** The computed fill of the exported revenue axis title, drawn in this page. */
function axisFill(svg: Document) {
  const drawn = document.importNode(svg.documentElement, true);
  document.body.append(drawn);
  try {
    const axis = Array.from(drawn.querySelectorAll('text')).find(
      (node) => node.textContent === 'Revenue · $ billions',
    );
    if (!axis) throw new Error('The exported image has no revenue axis title.');
    return getComputedStyle(axis).fill;
  } finally {
    drawn.remove();
  }
}

test('Social card PNG at 2x includes notes and downloads at the captioned size', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(notes) });
  const files = captureImages();
  await choose(studio, 'Size', 'Social card');
  await expectCaption(studio, 'amazon-pulls-away-from-its-peers.png', '2400 by 1260 px');
  await imageButton(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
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
  const [, , width, height] = (svg.documentElement.getAttribute('viewBox') ?? '')
    .split(' ')
    .map(Number);
  expect([width, height]).toEqual([1200, 630]);
  await expectCaption(studio, 'amazon-pulls-away-from-its-peers.svg', `${width} by ${height} px`);
  for (const name of ['1x', '2x', '3x'])
    await expect
      .element(
        studio
          .getByRole('radiogroup', { name: 'Scale', exact: true })
          .getByRole('radio', { name, exact: true }),
      )
      .toBeDisabled();
  await expect
    .element(studio.getByText('SVG is vector; scale applies to PNG and JPG.', { exact: true }))
    .toBeVisible();
});

test('Chart only removes the title and footer text from the exported SVG', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Format', 'SVG');
  const before = await exportedSvg(studio);
  expect(svgText(before)).toContain('Amazon pulls away from its peers');
  expect(svgText(before)).toContain('Rounded example data; fiscal-year reporting periods differ.');
  const section = studio.getByRole('group', { name: 'Image', exact: true });
  await section.getByText('Chart only, without title and footer', { exact: true }).click();
  const after = await exportedSvg(studio);
  expect(svgText(after)).toEqual(
    svgText(before).filter((value) => !CHROME_TEXT.includes(value ?? '')),
  );
});

test('a transparent SVG keeps the theme’s legible axis label fill', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Format', 'SVG');
  const themeFill = axisFill(await exportedSvg(studio));
  expect(themeFill).toMatch(/^rgb\(/);
  expect(themeFill).not.toBe('rgb(255, 255, 255)');
  await pressChoice(studio, 'Background', 'Transparent');
  expect(axisFill(await exportedSvg(studio))).toBe(themeFill);
});

test('a transparent PNG leaves its corner pixel fully transparent', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Background', 'Transparent');
  const files = captureImages();
  await imageButton(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const image = await createImageBitmap(await files[0].blob);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser has no 2D canvas context.');
  context.drawImage(image, 0, 0);
  expect(Array.from(context.getImageData(1, 1, 1, 1).data)).toEqual([0, 0, 0, 0]);
  image.close();
});

async function tableProof(studio: Studio, scope: string) {
  const section = studio.getByRole('group', { name: 'Image', exact: true });
  await expect.element(section.getByText(scope, { exact: true })).toBeVisible();
  const proof = section.getByRole('img', { name: 'Table export preview' });
  await expect.element(proof).toBeVisible();
  const image = await proof.findElement();
  if (!(image instanceof HTMLImageElement)) throw new Error('Missing table proof');
  await image.decode();
  return new DOMParser().parseFromString(await (await fetch(image.src)).text(), 'image/svg+xml');
}

const allRows = '3 rows in saved order, across all pages. Search is ignored.';

test('Table SVG and PNG use the complete sorted proof from page two and explain unavailable formats and heights', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: newProject({
      ...table,
      sort: { column: 'Value', direction: 'desc' },
      totalRow: true,
    }),
  });
  await studio.getByRole('button', { name: 'Next page' }).click();
  await expect.element(studio.getByRole('gridcell', { name: 'Alpha' })).toBeVisible();
  await expect.element(studio.getByRole('radio', { name: 'JPG', exact: true })).toBeDisabled();
  await sizeSelect(studio, 'Size').click();
  const sizes = studio.getByRole('listbox');
  for (const name of ['Chart size', 'Phone', 'Tablet', 'Desktop', 'Custom width'])
    await expect.element(sizes.getByRole('option', { name, exact: true })).toBeEnabled();
  for (const name of ['Social card', 'Square'])
    await expect.element(sizes.getByRole('option', { name, exact: true })).toBeDisabled();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(sizes).not.toBeInTheDocument();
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
  expect(svgText(svg)).toEqual([
    'First page',
    'NAME',
    'VALUE',
    'Gamma',
    '30',
    'Beta',
    '20',
    'Alpha',
    '10',
    'Total · 3 rows',
    '60',
    'OpenChart',
  ]);
  const proof = await tableProof(studio, allRows);
  expect(svgText(proof)).toEqual(svgText(svg));
  await studio.getByRole('button', { name: 'Enlarge preview' }).click();
  const enlarged = studio.getByRole('dialog', { name: 'Table image' });
  await expect.element(enlarged.getByRole('img', { name: 'Table export preview' })).toBeVisible();
  await expect.element(enlarged.getByText(allRows, { exact: true })).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(enlarged).not.toBeInTheDocument();
  expect(proof.documentElement.getAttribute('viewBox')).toBe(
    svg.documentElement.getAttribute('viewBox'),
  );
  const [, , width, height] = (svg.documentElement.getAttribute('viewBox') ?? '')
    .split(' ')
    .map(Number);
  await expectCaption(studio, 'first-page.svg', `${Math.round(width)} by ${Math.round(height)} px`);
  await pressChoice(studio, 'Format', 'PNG');
  const files = captureImages();
  await imageButton(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const png = await createImageBitmap(await files[0].blob);
  expect([png.width, png.height]).toEqual([width * 2, height * 2]);
  png.close();
});

test('Phone discloses omitted totals and exports the saved order even during a live search', async () => {
  const project = newProject(
    tableSpec(
      [
        { Stop: 'West', Trips: 500, Dispatcher: 'Private' },
        { Stop: 'Central', Trips: 800, Dispatcher: 'Secret' },
        { Stop: 'North', Trips: 700, Dispatcher: 'Hidden' },
      ],
      {
        columns: [
          { key: 'Stop', priority: 3 },
          { key: 'Trips', priority: 2, total: true },
          { key: 'Dispatcher' },
        ],
        pagination: { pageSize: 2 },
        sort: { column: 'Trips', direction: 'desc' },
        search: true,
        totalRow: true,
        mobileLayout: 'priority',
        watermark: false,
      },
    ),
  );
  const hidden = applyOperation(
    project,
    { name: 'tableColumn.hide', input: { ref: 'column:Dispatcher' } },
    { now: () => 0, newId: () => 'id' },
  );
  if (!hidden.ok) throw new Error(hidden.message);
  const studio = await renderStudio({ hash: '#/publish', project: hidden.project });
  await pressChoice(studio, 'Format', 'SVG');
  await choose(studio, 'Size', 'Phone');
  await expect.element(studio.getByText('Showing 1-2 of 3', { exact: true })).toBeVisible();
  await studio.getByRole('searchbox', { name: 'Search table' }).fill('Central');
  await expect.element(studio.getByText('Showing 1-1 of 1', { exact: true })).toBeVisible();
  const phone = await tableProof(studio, `${allRows} Omitted at 320 px: Trips (including total).`);
  expect(svgText(phone)).toEqual(['STOP', 'Central', 'North', 'West']);
  const exported = await exportedSvg(studio);
  expect(svgText(exported)).toEqual(svgText(phone));
  expect(exported.documentElement.getAttribute('viewBox')?.split(' ')[2]).toBe('320');
  await choose(studio, 'Size', 'Desktop');
  const desktop = await tableProof(studio, allRows);
  expect(svgText(desktop)).toEqual([
    'STOP',
    'TRIPS',
    'Central',
    '800',
    'North',
    '700',
    'West',
    '500',
    'Total · 3 rows',
    '2,000',
  ]);
});

test('A scrolling Phone table keeps every column in the proof and the file', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: newProject({ ...table, mobileLayout: 'scroll' }),
  });
  await choose(studio, 'Size', 'Phone');
  await pressChoice(studio, 'Format', 'SVG');
  const proof = await tableProof(studio, allRows);
  expect(svgText(proof)).toEqual([
    'First page',
    'NAME',
    'VALUE',
    'Alpha',
    '10',
    'Beta',
    '20',
    'Gamma',
    '30',
    'OpenChart',
  ]);
  expect(svgText(await exportedSvg(studio))).toEqual(svgText(proof));
});

test('WebP downloads a transparent image at the captioned size', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureImages();
  const formats = await studio
    .getByRole('radiogroup', { name: 'Format', exact: true })
    .findElement();
  await document.fonts.ready;
  expect(formats.scrollWidth).toBe(formats.clientWidth);
  await pressChoice(studio, 'Format', 'WebP');
  await pressChoice(studio, 'Background', 'Transparent');
  await choose(studio, 'Size', 'Social card');
  await expectCaption(studio, 'amazon-pulls-away-from-its-peers.webp', '2400 by 1260 px');
  await imageButton(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.webp']);
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('Your WebP export is ready.', { exact: true }),
    )
    .toBeVisible();
  const blob = await files[0].blob;
  const image = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context?.drawImage(image, 0, 0);
  expect({
    type: blob.type,
    width: image.width,
    height: image.height,
    cornerAlpha: context?.getImageData(0, 0, 1, 1).data[3],
  }).toEqual({ type: 'image/webp', width: 2400, height: 1260, cornerAlpha: 0 });
  image.close();
});

test('a browser that cannot encode WebP disables it and says why', async () => {
  const toDataURL = HTMLCanvasElement.prototype.toDataURL;
  // Safari's canvas answers a WebP request with a PNG.
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
    this: HTMLCanvasElement,
    type,
    quality,
  ) {
    return toDataURL.call(this, type === 'image/webp' ? 'image/png' : type, quality);
  });
  onTestFinished(() => encode.mockRestore());
  const studio = await renderStudio({ hash: '#/publish' });
  const formats = studio.getByRole('radiogroup', { name: 'Format', exact: true });
  for (const name of ['PNG', 'SVG', 'JPG'])
    await expect.element(formats.getByRole('radio', { name, exact: true })).toBeEnabled();
  await expect.element(formats.getByRole('radio', { name: 'WebP', exact: true })).toBeDisabled();
  await expect
    .element(
      studio.getByText(
        'This browser can’t save WebP. Use PNG, or open OpenStudio in Chrome, Edge or Firefox.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test('disabled social sizes explain the table limit and focus the width or open chart types', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
  const output = studio.getByRole('radiogroup', { name: 'Image output' });
  await expect.element(output.getByRole('radio', { name: 'Social sizes' })).toBeDisabled();
  await expect.element(imageButton(studio)).toBeEnabled();
  await output.getByText('Social sizes', { exact: true }).hover();
  await expect
    .element(studio.getByRole('tooltip'))
    .toHaveTextContent(
      'Social sizes need a fixed height. Tables grow with their rows. Choose a width or switch to a chart.',
    );
  await studio.getByRole('button', { name: 'Set table width' }).click();
  await expect.element(sizeSelect(studio, 'Size')).toHaveFocus();
  await studio.getByRole('button', { name: 'Choose a chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', selected: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('grid', { name: 'Suggested for your data' })).toBeVisible();
});
