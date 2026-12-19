import type { ChartSpec } from '@opendata-ai/openchart-core';
import { newProject, serializeProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, onTestFinished, test } from 'vitest';
import { RENDERED_DOWNLOAD } from '../../../test/document-menu';
import { renderStudio } from '../../../test/studio';
import { expectTooltip } from '../../../test/tooltip';
import { preview, type Studio, select } from '../../../test/visualize-step';
import { generatedChart } from '../../steps.test-support';

// Imported chart with a thousands-scale axis, rather than the sample's values below 1,000.
const thousands: ChartSpec = generatedChart('column', {
  table: dataTable(
    [
      { name: 'Alpha', value: 1000 },
      { name: 'Beta', value: 3000 },
    ],
    { roles: { labels: ['name'], values: ['value'] } },
  ),
  refine: 0,
  edits: [
    { name: 'axis.setFormat', input: { axis: 'y', format: ',.0f' } },
    { name: 'axis.setTickStep', input: { axis: 'y', step: 1000 } },
  ],
});
const logoSource =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const herald: StudioTheme = {
  ...BUILT_IN_THEMES[0],
  id: 'herald',
  name: 'Herald',
  config: {
    ...BUILT_IN_THEMES[0].config,
    logo: { src: logoSource, height: 16, alt: 'Herald' },
    locale: 'fr-FR',
  },
};

/** The complete y-axis text drawn by OpenChart, excluding axis titles and grid lines. */
async function yTicks(studio: Studio) {
  const canvas = await preview(studio).findElement();
  return Array.from(
    canvas.querySelectorAll('svg .oc-axis-y text[data-tick-key]'),
    (tick) => tick.textContent,
  );
}

test('Output locale changes the canvas grouping and Theme default restores it', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: newProject(thousands) });
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1,000', '2,000', '3,000']);
  await select(studio, /Output locale$/, 'German (Germany)');
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1.000', '2.000', '3.000']);
  await expectTooltip(
    studio,
    studio.getByRole('button', { name: 'Undo', exact: true }),
    /^Undo: set output locale to German \(Germany\)$/,
  );
  await select(studio, /Output locale$/, 'Theme default (English (United States))');
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1,000', '2,000', '3,000']);
});

test('an imported language alias shows the canonical output locale', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const button = studio.getByRole('button', { name: 'Import projects', exact: true });
  await expect.element(button).toBeEnabled();
  const rail = await studio.getByRole('navigation', { name: 'Library' }).findElement();
  const input = rail.querySelector('input[type=file]');
  if (!input) throw new Error('Import projects is missing its file input.');
  const preventPicker = (event: Event) => event.preventDefault();
  input.addEventListener('click', preventPicker, { once: true });
  onTestFinished(() => input.removeEventListener('click', preventPicker));
  await button.click();
  await studio.userEvent.upload(input, [
    new File(
      [
        serializeProject(
          newProject({ ...thousands, locale: 'de', chrome: { title: 'German output' } }),
        ),
      ],
      'german.studio.json',
      { type: 'application/json' },
    ),
  ]);
  await studio.getByRole('link', { name: 'German output', exact: true }).click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: /Output locale$/ }))
    .toHaveTextContent('German (Germany)');
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1.000', '2.000', '3.000']);
});

test('Theme default follows the applied theme locale name and French grouping', async () => {
  const frenchTheme = { ...herald, config: { ...herald.config, logo: null, locale: 'fr' } };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject(thousands),
    themes: { stored: [frenchTheme] },
  });
  const locale = studio.getByRole('button', { name: /Output locale$/ });
  await expect.element(locale).toHaveTextContent('Theme default (English (United States))');
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1,000', '2,000', '3,000']);
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Herald Yours', exact: true })
    .click();
  await expect.element(locale).toHaveTextContent('Theme default (French (France))');
  await expect
    .poll(() => yTicks(studio), RENDERED_DOWNLOAD)
    .toEqual(['0', '1\u202f000', '2\u202f000', '3\u202f000']);
});

test('Logo hides and restores the applied theme image and disappears for a theme without a logo', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', themes: { stored: [herald] } });
  const footer = studio.getByRole('group', { name: 'Footer', exact: true });
  const logo = footer.getByRole('switch', { name: 'Logo', exact: true });
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Herald Yours', exact: true })
    .click();
  await expect.element(logo).toBeChecked();
  const images = async () =>
    Array.from((await preview(studio).findElement()).querySelectorAll('svg image'), (image) =>
      image.getAttribute('href'),
    );
  await expect.poll(images, RENDERED_DOWNLOAD).toEqual([logoSource]);
  await footer.getByText('Logo', { exact: true }).click();
  await expect.element(logo).not.toBeChecked();
  await expect.poll(images, RENDERED_DOWNLOAD).toEqual([]);
  await footer.getByText('Logo', { exact: true }).click();
  await expect.element(logo).toBeChecked();
  await expect.poll(images, RENDERED_DOWNLOAD).toEqual([logoSource]);
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Wire', exact: true })
    .click();
  await expect.element(logo).not.toBeInTheDocument();
  await expect.poll(images, RENDERED_DOWNLOAD).toEqual([]);
});
