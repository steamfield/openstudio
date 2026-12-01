import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../../test/document-menu';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { pressChoice } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { goToStep, preview } from '../../../test/visualize-step';

test('dark mode redraws the canvas, persists across steps, and can be undone', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  await expect.element(group.getByRole('radio', { name: 'Light' })).toBeChecked();
  const fill = async () => {
    const host = await preview(studio).findElement();
    return host.querySelector('svg rect')?.getAttribute('fill');
  };
  await expect.poll(fill).toBeTruthy();
  const light = await fill();
  await group.getByText('Dark', { exact: true }).click();
  await expect.element(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
  const undo = studio.getByRole('button', { name: 'Undo' });
  await vi.waitFor(
    async () => {
      await undo.unhover();
      await undo.hover();
      await expect
        .element(studio.getByRole('tooltip').filter({ hasText: /^Undo: set dark mode to Dark$/ }), {
          timeout: 1000,
        })
        .toBeVisible();
    },
    { timeout: 10_000, interval: 200 },
  );
  await expect.poll(fill).not.toBe(light);
  const dark = await fill();
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await expect.element(group.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect.poll(fill).toBe(dark);
  await studio.getByRole('button', { name: 'Undo' }).click();
  await expect.element(group.getByRole('radio', { name: 'Light' })).toBeChecked();
  await expect.poll(fill).toBe(light);
});

const map = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!map) throw new Error('Missing map sample');
const table = {
  type: 'table' as const,
  data: [{ Name: 'Alpha', Value: 10 }],
  columns: [{ key: 'Name' }, { key: 'Value' }],
};

test.each([
  ['chart', revenueSpec],
  ['table', table],
  ['map', map],
] as const)('%s exports dark as dark and reader device as light', async (kind, spec) => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: newProject(spec) });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  for (const name of ['Light', 'Dark', 'Reader’s device'])
    await expect.element(group.getByRole('radio', { name })).toBeVisible();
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
    return svg.querySelector('rect')?.getAttribute('fill');
  };
  const light = await getFill(0);
  expect(light).toBeTruthy();
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await group.getByText('Dark', { exact: true }).click();
  const dark = await getFill(1);
  expect(dark).not.toBe(light);
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  const matchMedia = window.matchMedia.bind(window);
  const preference = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((query) =>
      matchMedia(
        query === '(prefers-color-scheme: dark)' ? '(prefers-color-scheme: light)' : query,
      ),
    );
  onTestFinished(() => preference.mockRestore());
  await group.getByText('Reader’s device', { exact: true }).click();
  if (kind !== 'table') {
    const host = await preview(studio).findElement();
    await expect.poll(() => host.querySelector('svg rect')?.getAttribute('fill')).toBe(dark);
  }
  expect(await getFill(2)).toBe(light);
});

test('download embed carries dark mode and renders a matching fallback', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  const files = captureProjectDownloadBytes();
  const download = async (index: number) => {
    await goToStep(studio, 'Publish');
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
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await group.getByText('Dark', { exact: true }).click();
  const host = await preview(studio).findElement();
  await expect.poll(() => host.querySelector('svg rect')?.getAttribute('fill')).not.toBe('#ffffff');
  const background = host.querySelector('svg rect')?.getAttribute('fill');
  if (!background) throw new Error('Missing background fill');
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = 1;
  const colorContext = colorCanvas.getContext('2d');
  if (!colorContext) throw new Error('Missing canvas context');
  colorContext.fillStyle = background;
  colorContext.fillRect(0, 0, 1, 1);
  const expectedDark = Array.from(colorContext.getImageData(0, 0, 1, 1).data);
  const dark = await download(1);
  expect(dark.mode).toBe('force');
  expect(dark.color).toEqual(expectedDark);
  expect(dark.color).not.toEqual(light.color);
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await group.getByText('Reader’s device', { exact: true }).click();
  const auto = await download(2);
  expect(auto.mode).toBe('auto');
  expect(auto.color).toEqual(light.color);
});

test('a selected canvas note remains outlined after dark mode remounts', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  const chart = await preview(studio).findElement();
  await preview(studio).getByText('Peak', { exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-selection-overlay')).not.toBeNull();
  await studio.getByRole('tab', { name: 'Layout' }).click();
  await studio
    .getByRole('radiogroup', { name: 'Dark mode' })
    .getByText('Dark', { exact: true })
    .click();
  await expect
    .poll(() => chart.querySelector('svg rect')?.getAttribute('fill'))
    .not.toBe('#ffffff');
  await expect.poll(() => chart.querySelector('.oc-selection-overlay')).not.toBeNull();
});
