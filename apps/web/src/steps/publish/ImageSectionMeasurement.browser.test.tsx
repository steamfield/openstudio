/** Image size options: captions, off-screen measurement, limits, render errors and pending fonts. */
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { SOCIAL_TARGETS } from '@openstudio/core/social-sizes';
import { expect, onTestFinished, test, vi } from 'vitest';
import { downloadImageFile, measureImage, withImage } from '../../editor/commands/image-export';
import { renderSocialPng } from '../../editor/commands/social-render';
import { openThemeStore } from '../../store/open-theme-store';
import { choose } from '../../test/data-step';
import { RENDERED_DOWNLOAD } from '../../test/document-menu';
import { pressChoice, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { select } from '../../test/visualize-step';
import {
  captureImages,
  expectCaption,
  exportedSvg,
  imageButton,
  table,
} from './ImageSection.test-support';

test('An image uses the preview year changed after selecting its size', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose(studio, 'Size', 'Phone');
  await pressChoice(studio, 'Format', 'SVG');
  const before = await exportedSvg(studio);
  const subtitle = (svg: Document) =>
    Array.from(svg.getElementsByTagName('text'), (node) => node.textContent).filter((text) =>
      /Annual revenue|Preview through/.test(text ?? ''),
    );
  expect(subtitle(before)).toEqual(['Annual revenue, 2019–2024 · $ billions']);
  await select(studio, /Preview through year$/, '2021');
  const after = await exportedSvg(studio);
  expect(subtitle(after)).toEqual(['Annual revenue, 2019–2024 · $ billions']);
  expect(
    Array.from(after.getElementsByTagName('text'), (node) => node.textContent).filter((value) =>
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

// OpenChart also appends temporary text probes. Track only Studio's off-screen hosts.
function trackImageHosts() {
  const hosts: HTMLElement[] = [];
  const append = document.body.append.bind(document.body);
  const spy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    for (const node of nodes)
      if (node instanceof HTMLElement && node.inert && node.classList.contains('studio-chart'))
        hosts.push(node);
    append(...nodes);
  });
  onTestFinished(() => spy.mockRestore());
  return hosts;
}

test('A pending measurement keeps the previous caption and a new option cancels it', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(imageButton(studio)).toBeEnabled();
  const section = studio.getByRole('group', { name: 'Image export', exact: true });
  const caption = section.getByText(/^\d+ by \d+ px$/);
  const previous = (await caption.findElement()).textContent;
  const hosts = trackImageHosts();
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => new Promise(() => {}));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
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
  const appended = trackImageHosts();
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => new Promise(() => {}));
  onTestFinished(() => {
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
  expect(appended.map((node) => node.style.width)).toEqual(['768px', '768px']);
});

test('A render error disables image export and replaces its caption with the reason', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const section = studio.getByRole('group', { name: 'Image export', exact: true });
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

test('A table size refusal removes the previous proof and prevents both image formats', async () => {
  const project = newProject({
    ...table,
    data: Array.from({ length: 60 }, (_, index) => ({
      Name: `Row ${index + 1}`,
      Value: index + 1,
    })),
    pagination: false,
  });
  const studio = await renderStudio({ hash: '#/publish', project });
  const image = studio.getByRole('group', { name: 'Image', exact: true });
  const proof = image.getByRole('img', { name: 'Table export preview' });
  await expect.element(proof).toBeVisible();
  await choose(studio, 'Size', 'Custom width');
  await typeNumber(studio, 'Width', '16384');
  const reason = 'Too many rows for a table image.';
  const repair = 'Filter the table or download the reader CSV.';
  await expect.element(image.getByRole('status')).toHaveTextContent(`${reason}${repair}`);
  await expect.element(proof).not.toBeInTheDocument();
  await expect.element(image.getByText(/by [0-9]+ px$/)).not.toBeInTheDocument();
  await expect.element(imageButton(studio)).toBeDisabled();
  await pressChoice(studio, 'Format', 'SVG');
  await expect.element(image.getByRole('status')).toHaveTextContent(`${reason}${repair}`);
  await expect.element(imageButton(studio)).toBeDisabled();
  await expect(
    downloadImageFile(
      project,
      project.spec,
      { ...DEFAULT_IMAGE_OPTIONS, format: 'svg', size: { preset: 'custom', width: 16384 } },
      768,
      new AbortController().signal,
      (await openThemeStore()).themes,
    ),
  ).rejects.toMatchObject({ name: 'ProjectFormatError', message: `${reason} ${repair}` });
});

test('Custom width is capped at 16384 and an oversized chart raster can still export SVG', async () => {
  const project = newProject({ ...revenueSpec, height: 1200 });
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
  // The file keeps the fraction that the caption rounds away.
  expect(Number.isInteger(height)).toBe(false);
  await expect
    .element(studio.getByText(`16384 by ${Math.round(height)} px`, { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('amazon-pulls-away-from-its-peers.svg', { exact: true }))
    .toBeVisible();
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
  const hosts = trackImageHosts();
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
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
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

test('a sequence measures and exports the full chart when previewing an earlier year', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: {
      ...newProject({ ...revenueSpec, chrome: { title: 'Revenue' } }),
      sequence: { version: 1, intro: { style: 'draw', durationMs: 1200 }, steps: [] },
    },
  });
  await choose(studio, 'Size', 'Phone');
  await pressChoice(studio, 'Format', 'SVG');
  const base = await exportedSvg(studio);
  const height = Number(base.documentElement.getAttribute('viewBox')?.split(' ')[3]);
  const size = `320 by ${Math.round(height)} px`;
  const caption = studio.getByText(/^320 by [0-9.]+ px$/);
  await expect.element(caption).toHaveTextContent(size);
  await select(studio, /Preview through year$/, '2021');
  await expect.element(studio.getByText('Steps and image exports use all years.')).toBeVisible();
  const after = await exportedSvg(studio);
  const labels = (svg: Document) =>
    Array.from(svg.querySelectorAll('text'), (node) => node.textContent);
  expect(labels(after)).toEqual(labels(base));
  expect(after.documentElement.getAttribute('viewBox')).toBe(
    base.documentElement.getAttribute('viewBox'),
  );
  await expect.element(caption).toHaveTextContent(size);
  await expect
    .element(studio.getByText('Image uses the full base chart.', { exact: true }))
    .toBeVisible();
});

test('an image without an authored subtitle omits the preview note', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: newProject({ ...revenueSpec, chrome: { title: 'Annual sales' } }),
  });
  await select(studio, /Preview through year$/, '2021');
  await pressChoice(studio, 'Format', 'SVG');
  const svg = await exportedSvg(studio);
  const words = Array.from(svg.getElementsByTagName('text'), (node) => node.textContent);
  expect(words.filter((text) => /Annual sales|Preview through|^20\d{2}$/.test(text ?? ''))).toEqual(
    ['2019', '2020', '2021', 'Annual sales'],
  );
});

// The reference drawing uses only the first three years and the author's original chrome.
const through2021 = {
  ...revenueSpec,
  data: revenueSpec.data.filter((row) =>
    ['2019', '2020', '2021'].includes(String(row.year).slice(0, 4)),
  ),
};

async function digest(image: Blob) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', await image.arrayBuffer()));
}

for (const [label, format] of [
  ['PNG', 'png'],
  ['WebP', 'webp'],
] as const) {
  test(`the ${label} preview matches the first three years with the original subtitle`, async () => {
    const studio = await renderStudio({ hash: '#/publish', project: newProject(revenueSpec) });
    await choose(studio, 'Size', 'Phone');
    await pressChoice(studio, 'Format', label);
    await select(studio, /Preview through year$/, '2021');
    const files = captureImages();
    await imageButton(studio).click();
    await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
    const expected = await withImage(
      through2021,
      { ...DEFAULT_IMAGE_OPTIONS, format, size: { preset: 'phone' } },
      320,
      new AbortController().signal,
      { darkMode: 'off' },
      async (mounted) => {
        const image = await mounted.export({ format, scale: 2 });
        if (typeof image === 'string') throw new Error('Expected a raster image.');
        return digest(image);
      },
    );
    expect(await digest(await files[0].blob)).toEqual(expected);
  });
}

test('the social download matches the first three years with the original subtitle', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(revenueSpec) });
  await select(studio, /Preview through year$/, '2021');
  await studio.getByRole('radiogroup', { name: 'Image output' }).getByText('Social sizes').click();
  const files = captureImages();
  await studio.getByRole('button', { name: 'Download PNG', exact: true }).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const portrait = SOCIAL_TARGETS.find(({ name }) => name === 'Instagram portrait');
  if (!portrait) throw new Error('No Instagram portrait size.');
  const expected = await renderSocialPng(
    through2021,
    portrait,
    { darkMode: 'off' },
    new AbortController().signal,
  );
  expect(await digest(await files[0].blob)).toEqual(await digest(expected));
});
