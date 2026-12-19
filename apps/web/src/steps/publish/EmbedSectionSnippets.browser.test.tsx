/** The Embed section's layout, iframe snippet, measurement help and site address. */
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { App } from '../../app/App';
import { measureImage } from '../../editor/commands/image-export';
import { pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { chart, download, embed, publicChart } from './EmbedSection.test-support';

test('Publish opens Image before a collapsed Embed and keeps Export image in the footer', async () => {
  const studio = await renderStudio({ project: newProject(chart) });
  const primary = getComputedStyle(
    await studio.getByRole('button', { name: 'Proceed', exact: true }).findElement(),
  ).backgroundColor;
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: /^Publish/ })
    .click();
  const aside = studio.getByRole('complementary', { name: 'Publish', exact: true });
  const heading = aside.getByRole('button', { name: 'Embed', exact: true });
  await expect.element(heading).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(aside.getByRole('button', { name: 'Image', exact: true }))
    .toHaveAttribute('aria-expanded', 'true');
  await expect.element(download(studio)).not.toBeInTheDocument();
  await expect
    .element(aside.getByRole('button', { name: /^Checks/ }))
    .toHaveAttribute('aria-expanded', 'false');
  await aside.getByRole('button', { name: /^Checks/ }).click();
  await expect.element(aside.getByText(/What leaves with the chart/)).not.toBeInTheDocument();
  await expect
    .element(aside.getByRole('button', { name: 'Download data' }))
    .not.toBeInTheDocument();
  await heading.click();
  await expect.element(download(studio)).toBeEnabled();
  expect(
    aside
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['Image', 'Embed', 'Checks0 open']);
  expect(getComputedStyle(await download(studio).findElement()).backgroundColor).not.toBe(primary);
  const image = aside
    .getByRole('group', { name: 'Image export' })
    .getByRole('button', { name: 'Export image', exact: true });
  await expect.element(image).toBeEnabled();
  await expect.poll(() => getComputedStyle(image.element()).backgroundColor).toBe(primary);
  await aside.getByRole('button', { name: 'Image', exact: true }).click();
  await expect.element(image).toBeEnabled();
});

test('A failed iframe measurement replaces measuring text with inline help and can switch to Responsive', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  const error = new Error('Font measurement unavailable');
  let rejectReady = (_error: Error) => {};
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockImplementation(
    () =>
      new Promise((_, reject) => {
        rejectReady = reject;
      }),
  );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await pressChoice(studio, 'Code', 'Iframe');
  await expect
    .element(embed(studio).getByText('Measuring iframe height…', { exact: true }))
    .toBeVisible();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Copy', exact: true }))
    .not.toBeInTheDocument();
  rejectReady(error);
  await expect
    .element(
      embed(studio).getByText(
        'The iframe height could not be measured. Use Responsive, or try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(log.mock.calls).toEqual([['Could not measure iframe for rates-growth at 768px.', error]]);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await pressChoice(studio, 'Code', 'Responsive');
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      '<div data-openstudio="https://YOUR-SITE/rates-growth/" title="Rates &amp; growth"></div> <script async src="https://YOUR-SITE/rates-growth/embed.js"></script>',
    );
});

test('Site address fills both snippets, survives reopening the app and clears to the placeholder', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const snippets = embed(studio).getByRole('region', { name: 'Embed code' });
  const address = embed(studio).getByRole('textbox', { name: 'Site address', exact: true });
  const responsive = (site: string) =>
    `<div data-openstudio="${site}/rates-growth/" title="Rates &amp; growth"></div> <script async src="${site}/rates-growth/embed.js"></script>`;
  await expect.element(address).toHaveValue('');
  await expect.element(snippets).toHaveTextContent(responsive('https://YOUR-SITE'));
  await address.fill('https://graphics.example.org/charts');
  await expect
    .element(snippets)
    .toHaveTextContent(responsive('https://graphics.example.org/charts'));
  // Recreate all app state while keeping the browser's storage, as a reload does.
  await studio.rerender(<p>Reloading</p>);
  await expect.element(studio.getByText('Reloading', { exact: true })).toBeVisible();
  await studio.rerender(<App />);
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(address).toHaveValue('https://graphics.example.org/charts');
  await expect
    .element(snippets)
    .toHaveTextContent(responsive('https://graphics.example.org/charts'));
  await pressChoice(studio, 'Code', 'Iframe');
  const size = await measureImage(
    publicChart,
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode: 'off' },
  );
  const iframe = (site: string) =>
    `<iframe src="${site}/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(size.height)}" style="border:0"></iframe>`;
  await expect.element(snippets).toHaveTextContent(iframe('https://graphics.example.org/charts'));
  await address.fill('');
  await expect.element(snippets).toHaveTextContent(iframe('https://YOUR-SITE'));
});

test('Iframe includes a data link row when the chart has no source line', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await embed(studio).getByText('Get the data', { exact: true }).click();
  await pressChoice(studio, 'Code', 'Iframe');
  const size = await measureImage(
    publicChart,
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode: 'off' },
  );
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(size.height) + 26}" style="border:0"></iframe>`,
    );
});
