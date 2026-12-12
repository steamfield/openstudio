/** Image formats: PNG, SVG, WebP and table downloads use real OpenChart renders and browser image decoding. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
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

test('Table SVG contains every first-page cell and unavailable formats and heights explain why', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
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
  const [, , width, height] = (svg.documentElement.getAttribute('viewBox') ?? '')
    .split(' ')
    .map(Number);
  await expectCaption(studio, 'first-page.svg', `${width} by ${height} px`);
  await pressChoice(studio, 'Format', 'PNG');
  const files = captureImages();
  await imageButton(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const png = await createImageBitmap(await files[0].blob);
  expect([png.width, png.height]).toEqual([width * 2, height * 2]);
  png.close();
});

test('WebP downloads a transparent image at the captioned size', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureImages();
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
