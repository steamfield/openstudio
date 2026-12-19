import type { ChartSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, onTestFinished, test, vi } from 'vitest';
import { RENDERED_DOWNLOAD } from '../../../test/document-menu';
import { seedRawThemes } from '../../../test/storage';
import { renderStudio } from '../../../test/studio';
import { expectTooltip } from '../../../test/tooltip';
import { goToStep, preview } from '../../../test/visualize-step';
import { generatedChart } from '../../steps.test-support';

const paletteSpec: ChartSpec = generatedChart('line', {
  table: dataTable(
    ['Alpha', 'Beta', 'Gamma'].flatMap((company, index) => [
      { company, year: '2023', value: index + 1 },
      { company, year: '2024', value: index + 2 },
    ]),
    { roles: { labels: ['year'], values: ['value'], groupBy: ['company'] } },
  ),
  refine: 0,
  title: 'Theme series',
  edits: [],
});

const herald: StudioTheme = {
  ...BUILT_IN_THEMES[0],
  id: 'herald',
  name: 'Herald',
  config: {
    ...BUILT_IN_THEMES[0].config,
    colors: { ...BUILT_IN_THEMES[0].config.colors, categorical: ['#135724', '#246813', '#357924'] },
  },
};
const oldHerald = {
  ...herald,
  config: {
    ...herald.config,
    colors: { ...herald.config.colors, categorical: ['#a12345', '#b23456', '#c34567'] },
  },
};
const updated = '“Herald” was updated. Apply it to this chart, or keep its current look.';
const missing =
  'This chart uses “Herald”, which is not in this browser. It keeps its look. Import the theme or choose another to change it.';

function seriesColors(host: Element) {
  return Array.from(host.querySelectorAll('svg path[stroke]'))
    .map((path) => path.getAttribute('stroke'))
    .filter((color) => color?.startsWith('#'));
}

test('an updated theme keeps the snapshot until Apply, and Undo and Redo restore the notice and drawing', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(paletteSpec), oldHerald),
    themes: { stored: [herald] },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect.element(section.getByText(updated, { exact: true })).toBeVisible();
  await expect.element(section.getByText('Theme updated', { exact: true })).toBeVisible();
  await expect.element(section.getByRole('status')).not.toBeInTheDocument();
  const host = await preview(studio).findElement();
  await expect.poll(() => seriesColors(host)[0], RENDERED_DOWNLOAD).toBe('#a12345');
  const oldColors = seriesColors(host);
  await section.getByRole('button', { name: 'Apply theme update' }).click();
  await expect.poll(() => seriesColors(host)[0], RENDERED_DOWNLOAD).toBe('#135724');
  const newColors = seriesColors(host);
  await expect.element(section.getByText(updated, { exact: true })).not.toBeInTheDocument();
  await expectTooltip(
    studio,
    studio.getByRole('button', { name: 'Undo', exact: true }),
    /^Undo: apply theme “Herald”$/,
  );
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(section.getByText(updated, { exact: true })).toBeVisible();
  await expect.poll(() => seriesColors(host), RENDERED_DOWNLOAD).toEqual(oldColors);
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(section.getByText(updated, { exact: true })).not.toBeInTheDocument();
  await expect.poll(() => seriesColors(host), RENDERED_DOWNLOAD).toEqual(newColors);
});

test('a renamed stored theme stays current without an Updated notice', async () => {
  const renamed = { ...herald, name: 'Herald renamed' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(paletteSpec), herald),
    themes: { stored: [renamed] },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByRole('row', { name: 'Herald renamed In use · Yours', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(section.getByText('Theme updated', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
});

test('a missing theme notice stays in Theme and the chart keeps its snapshot colors', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(paletteSpec), oldHerald),
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .toBeVisible();
  await expect.element(section.getByText(missing, { exact: true })).toBeVisible();
  await expect.element(section.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(section.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeVisible();
  const host = await preview(studio).findElement();
  await expect.poll(() => seriesColors(host)[0], RENDERED_DOWNLOAD).toBe('#a12345');
  const oldColors = seriesColors(host);
  await section.getByRole('row', { name: 'Clarity', exact: true }).click();
  await expect.element(section.getByText(missing, { exact: true })).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(section.getByText(missing, { exact: true })).toBeVisible();
  await expect.poll(() => seriesColors(host), RENDERED_DOWNLOAD).toEqual(oldColors);
});

test('a pasted spec with its own theme has no selected row and no theme notice', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject({ ...paletteSpec, theme: herald.config }),
    themes: { defaultId: 'wire' },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByRole('row', { name: 'Wire Default for new charts', exact: true }))
    .toBeVisible();
  expect(
    section
      .getByRole('row')
      .elements()
      .map((row) => row.getAttribute('aria-selected')),
  ).toEqual(['false', 'false', 'false', 'false']);
  await expect.element(section.getByText('Theme updated', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
});

test.each(['damaged', 'newer'] as const)(
  'a ref to a %s theme is disabled and in use without Updated or Missing notices',
  async (status) => {
    const studio = await renderStudio({
      hash: '#/data',
      project: withTheme(newProject(paletteSpec), { ...oldHerald, id: status, name: status }),
    });
    await seedRawThemes(
      ['damaged', 'newer'].map((id) => ({
        meta: {
          id,
          name: id,
          revision: 1,
          updatedAt: Date.now(),
          status: id === 'newer' ? 'newer' : 'damaged',
          assetIds: [],
          editable: true,
        },
        body: id === 'newer' ? JSON.stringify({ ...herald, id, version: 2 }) : '{broken',
      })),
      indexedDB,
    );
    await goToStep(studio, 'Visualize');
    await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    const section = studio.getByRole('group', { name: 'Theme', exact: true });
    const note = status === 'newer' ? 'Needs a newer OpenStudio' : "Can't be read";
    const row = section.getByRole('row', { name: `${status} In use · ${note}`, exact: true });
    await expect.element(row).toHaveAttribute('aria-disabled', 'true');
    expect(
      section
        .getByRole('row')
        .elements()
        .map((item) => item.textContent),
    ).toEqual([
      'Clarity',
      'Broadsheet',
      'Wire',
      'High contrast',
      `damaged${status === 'damaged' ? 'In use · ' : ''}Can't be read`,
      `newer${status === 'newer' ? 'In use · ' : ''}Needs a newer OpenStudio`,
    ]);
    const host = await preview(studio).findElement();
    await expect.poll(() => seriesColors(host)[0], RENDERED_DOWNLOAD).toBe('#a12345');
    const oldColors = seriesColors(host);
    await row.click({ force: true });
    await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
    await expect
      .element(section.getByRole('button', { name: `More for ${status}` }))
      .not.toBeInTheDocument();
    expect(
      section
        .getByRole('row')
        .elements()
        .map((item) => item.getAttribute('aria-selected')),
    ).toEqual(['false', 'false', 'false', 'false', null, null]);
    await expect
      .element(section.getByText('Theme updated', { exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(section.getByText('Theme not in this browser', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => seriesColors(host), RENDERED_DOWNLOAD).toEqual(oldColors);
  },
);

test.each(['list failure', 'memory fallback'])(
  '%s leaves built-ins available with a standing notice',
  async (failure) => {
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    if (failure === 'memory fallback') {
      const original = IDBFactory.prototype.open;
      vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
        this: IDBFactory,
        name,
        version,
      ) {
        if (name === 'openstudio-themes') throw new DOMException('Denied', 'SecurityError');
        return original.call(this, name, version);
      });
    } else {
      const original = IDBObjectStore.prototype.getAll;
      vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
        this: IDBObjectStore,
        ...args
      ) {
        if (this.name === 'themes') throw new DOMException('Denied', 'SecurityError');
        return original.apply(this, args);
      });
    }
    const studio = await renderStudio({ hash: '#/visualize/layout' });
    const section = studio.getByRole('group', { name: 'Theme', exact: true });
    const message =
      failure === 'memory fallback'
        ? 'This browser is not keeping themes. Export themes to save them.'
        : 'Themes could not be loaded. Reload the page to try again.';
    await expect.element(section.getByRole('paragraph').filter({ hasText: message })).toBeVisible();
    await expect.element(section.getByRole('status')).not.toBeInTheDocument();
    expect(
      section
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    ).toEqual(['ClarityIn use', 'Broadsheet', 'Wire', 'High contrast']);
    await section.getByRole('row', { name: 'Wire', exact: true }).click();
    await expect
      .element(section.getByRole('row', { name: 'Wire In use' }))
      .toHaveAttribute('aria-selected', 'true');
  },
);

test('a failed theme listing does not claim a stored chart theme is missing', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: withTheme(newProject(paletteSpec), herald),
    themes: { stored: [herald] },
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const original = IDBObjectStore.prototype.getAll;
  vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'themes') throw new DOMException('Denied', 'SecurityError');
    return original.apply(this, args);
  });
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(
      section.getByText('Themes could not be loaded. Reload the page to try again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
});
