import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { chartBackground } from '../../../test/chart-background';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../../test/document-menu';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { pressChoice } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { expectTooltip } from '../../../test/tooltip';
import { goToStep, preview } from '../../../test/visualize-step';

function rgba(fill: string): number[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Missing canvas context');
  context.fillStyle = fill;
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data);
}

function luminance(fill: string): number {
  const channels = rgba(fill)
    .slice(0, 3)
    .map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function darkDevice() {
  const matchMedia = window.matchMedia.bind(window);
  const preference = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((query) =>
      matchMedia(query === '(prefers-color-scheme: dark)' ? 'all' : query),
    );
  onTestFinished(() => preference.mockRestore());
}

test('dark mode redraws the canvas, persists across steps, and can be undone', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  await expect.element(group.getByRole('radio', { name: 'Light' })).toBeChecked();
  const fill = async () => {
    const host = await preview(studio).findElement();
    return chartBackground(host);
  };
  await expect.poll(fill, RENDERED_DOWNLOAD).toBeTruthy();
  const light = await fill();
  expect(luminance(light)).toBeGreaterThan(0.8);
  await group.getByText('Dark', { exact: true }).click();
  await expect.element(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
  const undo = studio.getByRole('button', { name: 'Undo' });
  await expect.element(undo).toHaveAccessibleDescription('Set dark mode to Dark');
  await expectTooltip(studio, undo, /^Undo: set dark mode to Dark$/);
  await expect.poll(fill, RENDERED_DOWNLOAD).not.toBe(light);
  const dark = await fill();
  expect(luminance(dark)).toBeLessThan(0.2);
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await expect.element(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect.poll(fill, RENDERED_DOWNLOAD).toBe(dark);
  await studio.getByRole('button', { name: 'Undo' }).click();
  await expect.element(group.getByRole('radio', { name: 'Light' })).toBeChecked();
  await expect.poll(fill, RENDERED_DOWNLOAD).toBe(light);
});

const map = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!map) throw new Error('Missing map sample');
const table = tableSpec([{ Name: 'Alpha', Value: 10 }], {
  theme: { colors: { background: { light: '#ffffff', dark: '#09090b' } } },
});

test.each([
  ['chart', revenueSpec],
  ['table', table],
  ['map', map],
] as const)('%s exports dark as dark and reader device as light', async (kind, spec) => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: newProject(spec) });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  expect(
    group
      .getByRole('radio')
      .elements()
      .map(
        (radio) => radio.getAttribute('aria-label') ?? radio.closest('label')?.textContent?.trim(),
      ),
  ).toEqual(['Light', 'Dark', 'Reader’s device']);
  await expect.element(group.getByRole('radio', { name: 'Light' })).toBeChecked();
  const motion = studio.getByRole('button', { name: /\bMotion$/ });
  if (kind === 'chart') {
    await expect.element(motion).toBeVisible();
    expect(
      (await group.findElement()).compareDocumentPosition(await motion.findElement()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  } else await expect.element(motion).not.toBeInTheDocument();
  const files = captureProjectDownloadBytes();
  const getFill = async (index: number) => {
    await goToStep(studio, 'Publish');
    await pressChoice(studio, 'Format', 'SVG');
    await studio.getByRole('button', { name: 'Export image' }).click();
    await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(index + 1);
    const svg = new DOMParser().parseFromString(
      strFromU8(await files[index].bytes),
      'image/svg+xml',
    );
    return chartBackground(svg);
  };
  const light = await getFill(0);
  expect(luminance(light)).toBeGreaterThan(0.8);
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  const host = await preview(studio).findElement();
  const canvasFill = async () => {
    if (kind !== 'table') return chartBackground(host);
    const grid = await preview(studio).getByRole('grid').findElement();
    const wrapper = grid.closest('.oc-table-wrapper');
    if (!wrapper) throw new Error('Missing table background');
    return getComputedStyle(wrapper).backgroundColor;
  };
  const canvasLight = await canvasFill();
  expect(luminance(canvasLight)).toBeGreaterThan(0.8);
  await group.getByText('Dark', { exact: true }).click();
  await expect.poll(canvasFill, RENDERED_DOWNLOAD).not.toBe(canvasLight);
  expect(luminance(await canvasFill())).toBeLessThan(0.2);
  const dark = await getFill(1);
  expect(luminance(dark)).toBeLessThan(0.2);
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await group.getByText('Light', { exact: true }).click();
  await expect.poll(canvasFill, RENDERED_DOWNLOAD).toBe(canvasLight);
  darkDevice();
  await group.getByText('Reader’s device', { exact: true }).click();
  await expect.poll(canvasFill, RENDERED_DOWNLOAD).not.toBe(canvasLight);
  expect(luminance(await canvasFill())).toBeLessThan(0.2);
  expect(await getFill(2)).toBe(light);
});

test('download embed carries dark mode and renders a matching fallback', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  const files = captureProjectDownloadBytes();
  const download = async (index: number) => {
    await goToStep(studio, 'Publish');
    await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    await studio.getByRole('button', { name: 'Download embed' }).click();
    await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(index + 1);
    const folder = unzipSync(await files[index].bytes);
    const html = Object.entries(folder).find(([path]) => path.endsWith('/index.html'))?.[1];
    const png = Object.entries(folder).find(([path]) => path.endsWith('/fallback.png'))?.[1];
    if (!html || !png) throw new Error('Missing embed output');
    const page = new DOMParser().parseFromString(strFromU8(html), 'text/html');
    const doc = JSON.parse(page.getElementById('openstudio-chart')?.textContent ?? 'null');
    const image = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Missing canvas context');
    context.drawImage(image, 0, 0);
    image.close();
    return { mode: doc.darkMode, color: Array.from(context.getImageData(0, 0, 1, 1).data) };
  };
  const light = await download(0);
  expect(light.mode).toBe('off');
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  const host = await preview(studio).findElement();
  const lightFill = chartBackground(host);
  await group.getByText('Dark', { exact: true }).click();
  await expect.poll(() => chartBackground(host), RENDERED_DOWNLOAD).not.toBe(lightFill);
  const expectedDark = rgba(chartBackground(host));
  const dark = await download(1);
  expect(dark.mode).toBe('force');
  expect(dark.color).toEqual(expectedDark);
  expect(dark.color).not.toEqual(light.color);
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  darkDevice();
  await group.getByText('Reader’s device', { exact: true }).click();
  const auto = await download(2);
  expect(auto.mode).toBe('auto');
  expect(auto.color).toEqual(light.color);
});

test('a selected canvas note stays selected when dark mode changes in place', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  const chart = await preview(studio).findElement();
  await preview(studio).getByText('Peak', { exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Peak');
  const light = chartBackground(chart);
  const svg = chart.querySelector('svg');
  expect(svg).not.toBeNull();
  const selectedOutline = () => {
    const svg = chart.querySelector('svg');
    if (!svg) return false;
    const accent = getComputedStyle(svg).getPropertyValue('--accent').trim();
    return Array.from(svg.querySelectorAll('rect')).some(
      (rect) => rect.getAttribute('stroke') === accent,
    );
  };
  await expect.poll(selectedOutline, RENDERED_DOWNLOAD).toBe(true);
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await studio
    .getByRole('radiogroup', { name: 'Dark mode' })
    .getByText('Dark', { exact: true })
    .click();
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).not.toBe(light);
  await expect.poll(selectedOutline, RENDERED_DOWNLOAD).toBe(true);
  expect(chart.querySelector('svg')).toBe(svg);
  await studio
    .getByRole('radiogroup', { name: 'Dark mode' })
    .getByText('Light', { exact: true })
    .click();
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).toBe(light);
  expect(chart.querySelector('svg')).toBe(svg);
  await expect.poll(selectedOutline, RENDERED_DOWNLOAD).toBe(true);
  await studio.getByRole('tab', { name: 'Annotate' }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Peak');
});

test('undo on Data keeps the hidden preview mounted until Visualize returns', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const chart = await preview(studio).findElement();
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).toBeTruthy();
  const light = chartBackground(chart);
  await studio
    .getByRole('radiogroup', { name: 'Dark mode' })
    .getByText('Dark', { exact: true })
    .click();
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).not.toBe(light);
  const svg = chart.querySelector('svg');
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  expect(chart.querySelector('svg')).toBe(svg);
  await goToStep(studio, 'Visualize');
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).toBe(light);
});
