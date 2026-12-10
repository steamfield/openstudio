/** Sized downloads use real OpenChart renders and browser image decoding. */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test, vi } from 'vitest';
import { downloadImageFile, measureImage } from '../../editor/commands/image-export';
import { openThemeStore } from '../../store/open-theme-store';
import { choose, select as sizeSelect } from '../../test/data-step';
import { captureProjectDownload, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { pressChoice, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { select } from '../../test/visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
function imageButton(studio: Studio) {
  return studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true });
}
/** Checks the caption under Export image: the exported pixels, then the file name. */
async function expectCaption(scope: Pick<Studio, 'getByText'>, name: string, size: string) {
  await expect.element(scope.getByText(size, { exact: true })).toBeVisible();
  await expect.element(scope.getByText(name, { exact: true })).toBeVisible();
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
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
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
  const axisFill = (svg: Document) => {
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
  };
  const themeFill = axisFill(before);
  expect(themeFill).toMatch(/^rgb\(/);
  expect(themeFill).not.toBe('rgb(255, 255, 255)');
  expect(axisFill(after)).toBe(themeFill);
  await pressChoice(studio, 'Format', 'PNG');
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

test('An image uses the preview year changed after selecting its size', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose(studio, 'Size', 'Phone');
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
  await choose(studio, 'Size', 'Custom width');
  await typeNumber(studio, 'Width', '4000');
  await expect
    .element(studio.getByText('Too large at 3x. Choose 2x or smaller.', { exact: true }))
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
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.jpg']);
  const blob = await files[0].blob;
  const image = await createImageBitmap(blob);
  expect({ type: blob.type, width: image.width }).toEqual({ type: 'image/jpeg', width: 400 });
  image.close();
});

test('An off-screen measurement failure logs once and Export image retries the same options', async () => {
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
  await choose(studio, 'Size', 'Phone');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  expect(log.mock.calls).toEqual([['Image measurement failed.', failure]]);
  await expect.element(imageButton(studio)).toBeEnabled();
  ready.mockRestore();
  const files = captureImages();
  await imageButton(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.png']);
  const png = await createImageBitmap(await files[0].blob);
  expect(png.width).toBe(640);
  png.close();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('Your PNG export is ready.', { exact: true }),
    )
    .toBeVisible();
});

test('A pending measurement keeps the previous caption and a new option cancels it', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(imageButton(studio)).toBeEnabled();
  const section = studio.getByRole('group', { name: 'Image', exact: true });
  const caption = section.getByText(/^\d+ by \d+ px$/);
  const previous = (await caption.findElement()).textContent;
  const hosts: Node[] = [];
  const append = document.body.append.bind(document.body);
  const appendSpy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    for (const node of nodes) if (node instanceof Node) hosts.push(node);
    append(...nodes);
  });
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => new Promise(() => {}));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
    appendSpy.mockRestore();
  });
  await choose(studio, 'Size', 'Phone');
  await expect.element(caption).toHaveTextContent(previous ?? 'missing caption');
  await expect.element(imageButton(studio)).toBeDisabled();
  ready.mockRestore();
  await choose(studio, 'Size', 'Social card');
  await expectCaption(section, 'amazon-pulls-away-from-its-peers.png', '2400 by 1260 px');
  expect(log.mock.calls).toEqual([]);
  expect(hosts.map((host) => host.isConnected)).toEqual([false, false]);
});

test('Cancelling or timing out a draw releases its off-screen host', async () => {
  const appended: Node[] = [];
  const append = document.body.append.bind(document.body);
  const spy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    for (const node of nodes) if (node instanceof Node) appended.push(node);
    append(...nodes);
  });
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => new Promise(() => {}));
  onTestFinished(() => {
    spy.mockRestore();
    ready.mockRestore();
    vi.useRealTimers();
  });
  const controller = new AbortController();
  const cancelled = measureImage(revenueSpec, DEFAULT_IMAGE_OPTIONS, 768.4, controller.signal, {
    darkMode: 'off',
  });
  const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
  controller.abort();
  await rejected;
  expect(appended.map((node) => node.isConnected)).toEqual([false]);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const timed = measureImage(
    revenueSpec,
    DEFAULT_IMAGE_OPTIONS,
    768.4,
    new AbortController().signal,
    { darkMode: 'off' },
  );
  const timeout = expect(timed).rejects.toMatchObject({
    name: 'TimeoutError',
    message: 'Image rendering timed out after 10 seconds.',
  });
  await vi.advanceTimersByTimeAsync(10_000);
  await timeout;
  expect(appended.map((node) => node.isConnected)).toEqual([false, false]);
  expect(appended.map((node) => (node instanceof HTMLElement ? node.style.width : ''))).toEqual([
    '768px',
    '768px',
  ]);
});

test('A render error disables image export and replaces its caption with the reason', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const section = studio.getByRole('group', { name: 'Image', exact: true });
  const caption = section.getByText(/^\d+ by \d+ px$/);
  await expect.element(caption).toBeVisible();
  const bounds = SVGSVGElement.prototype.getBoundingClientRect;
  const broken = vi
    .spyOn(SVGSVGElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: SVGSVGElement) {
      throw new Error('SVG measurement unavailable');
    });
  onTestFinished(() => broken.mockRestore());
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect
    .element(section.getByText('Fix the chart in Visualize to export it.', { exact: true }))
    .toBeVisible();
  await expect.element(imageButton(studio)).toBeDisabled();
  await expect.element(caption).not.toBeInTheDocument();
  broken.mockImplementation(bounds);
});

test('Custom width is capped at 16384 and an oversized raster can still export SVG', async () => {
  const project = newProject({
    ...table,
    data: Array.from({ length: 60 }, (_, index) => ({
      Name: `Row ${index + 1}`,
      Value: index + 1,
    })),
    pagination: false,
  });
  const studio = await renderStudio({ hash: '#/publish', project });
  await choose(studio, 'Size', 'Custom width');
  await typeNumber(studio, 'Width', '20000');
  await expect
    .element(studio.getByRole('textbox', { name: 'Width', exact: true }))
    .toHaveValue('16384');
  await expect
    .element(studio.getByText('Too large at 1x. Choose a smaller size.', { exact: true }))
    .toBeVisible();
  await expect.element(imageButton(studio)).toBeDisabled();
  await pressChoice(studio, 'Format', 'SVG');
  const svg = await exportedSvg(studio);
  const [, , width, height] = (svg.documentElement.getAttribute('viewBox') ?? '')
    .split(' ')
    .map(Number);
  expect(width).toBe(16384);
  await expectCaption(studio, 'first-page.svg', `${width} by ${height} px`);
  await expect(
    downloadImageFile(
      project,
      project.spec,
      { ...DEFAULT_IMAGE_OPTIONS, size: { preset: 'custom', width: 16384 }, scale: 1 },
      768,
      new AbortController().signal,
      (await openThemeStore()).themes,
    ),
  ).rejects.toMatchObject({
    name: 'ImageTooLargeError',
    message: 'Too large at 1x. Choose a smaller size.',
  });
});

test('Leaving a chart with image fonts pending downloads nothing and shows no notice', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(imageButton(studio)).toBeEnabled();
  let release = () => {};
  const fonts = new Promise<FontFaceSet>((resolve) => {
    release = () => resolve(document.fonts);
  });
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(fonts);
  const hosts: Node[] = [];
  const append = document.body.append.bind(document.body);
  const appended = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    hosts.push(...nodes.filter((node): node is Node => node instanceof Node));
    append(...nodes);
  });
  onTestFinished(() => appended.mockRestore());
  const files = captureImages();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    release();
    log.mockRestore();
  });
  await imageButton(studio).click();
  await expect
    .element(studio.getByRole('button', { name: 'Exporting…', exact: true }))
    .toBeDisabled();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  expect(hosts.map((node) => node.isConnected)).toEqual([false]);
  ready.mockRestore();
  release();
  await fonts;
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .not.toBeInTheDocument();
});

test('Changing to an oversized width keeps Export disabled until the current measurement finishes', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose(studio, 'Size', 'Custom width');
  await pressChoice(studio, 'Scale', '3x');
  await expect.element(imageButton(studio)).toBeEnabled();
  let release = () => {};
  const fonts = new Promise<FontFaceSet>((resolve) => {
    release = () => resolve(document.fonts);
  });
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(fonts);
  onTestFinished(() => {
    ready.mockRestore();
    release();
  });
  await typeNumber(studio, 'Width', '4000');
  await expect.element(imageButton(studio)).toBeDisabled();
  ready.mockRestore();
  release();
  await expect
    .element(studio.getByText('Too large at 3x. Choose 2x or smaller.', { exact: true }))
    .toBeVisible();
  await expect.element(imageButton(studio)).toBeDisabled();
});

test('An oversized retry reports the scale limit instead of a generic image failure', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose(studio, 'Size', 'Custom width');
  await pressChoice(studio, 'Scale', '3x');
  await expect.element(imageButton(studio)).toBeEnabled();
  const failure = new Error('Font readiness failed');
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockRejectedValue(failure);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await typeNumber(studio, 'Width', '4000');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  await expect.element(imageButton(studio)).toBeEnabled();
  ready.mockRestore();
  const files = captureImages();
  await imageButton(studio).click();
  await expect
    .element(studio.getByRole('group', { name: 'Image', exact: true }).getByRole('status'))
    .toHaveTextContent('Too large at 3x.Choose 2x or smaller.Try again');
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([['Image measurement failed.', failure]]);
});

test('Choosing an image size shows that width in the preview, and other image options leave it', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const width = studio.getByRole('textbox', { name: 'Width in pixels' });
  const paper = await studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .findElement();
  await expect.element(width).toHaveValue('768');

  await choose(studio, 'Size', 'Phone');
  await expect.element(width).toHaveValue('320');
  await expect.poll(() => paper.getBoundingClientRect().width).toBe(320);
  await width.fill('600');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(width).toHaveValue('600');
  await pressChoice(studio, 'Format', 'SVG');
  await pressChoice(studio, 'Background', 'Transparent');
  await expect.element(width).toHaveValue('600');

  await choose(studio, 'Size', 'Desktop');
  await expect.element(width).toHaveValue('1280');
  await choose(studio, 'Size', 'Custom width');
  await typeNumber(studio, 'Width', '500');
  await expect.element(width).toHaveValue('500');
  await expect.poll(() => paper.getBoundingClientRect().width).toBe(500);
  await typeNumber(studio, 'Width', '4000');
  await expect
    .element(studio.getByRole('textbox', { name: 'Width', exact: true }))
    .toHaveValue('4000');
  await expect.element(width).toHaveValue('500');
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
