import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, onTestFinished, test } from 'vitest';
import { parseAppRoute } from '../../../app/routes';
import { openThemeStore } from '../../../store/open-theme-store';
import { seedThemes } from '../../../test/storage';
import { renderStudio } from '../../../test/studio';
import { THEMES_CHANNEL } from '../../../themes/theme-events';

test('Edit themes links to Herald with the chart Layout return route', async () => {
  const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), herald),
    themes: { stored: [herald] },
  });
  await expect
    .element(studio.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
    .toBeVisible();
  const back = location.hash;
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/themes/herald?back=${encodeURIComponent(back)}`);
  expect(parseAppRoute(location.hash)).toEqual({ name: 'themes', id: 'herald', back });
});

test('theme events refresh the rows and default note without reloading', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    themes: { defaultId: 'clarity' },
  });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect
    .element(
      list.getByRole('row', { name: 'Clarity In use · Default for new charts', exact: true }),
    )
    .toBeVisible();
  const { themes } = await openThemeStore();
  const theme = { ...BUILT_IN_THEMES[0], id: 'herald-sport', name: 'Herald Sport' };
  await seedThemes({ stored: [theme], defaultId: 'clarity' });
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  channel.postMessage({ type: 'themeChanged', id: theme.id, sender: crypto.randomUUID() });
  await expect
    .element(list.getByRole('row', { name: 'Herald Sport Yours', exact: true }))
    .toBeVisible();
  expect(
    list
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'ClarityIn use · Default for new charts',
    'Broadsheet',
    'Wire',
    'High contrast',
    'Herald SportYours',
  ]);
  await themes.setDefaultId('herald-sport');
  channel.postMessage({ type: 'defaultChanged', sender: crypto.randomUUID() });
  await expect
    .element(
      list.getByRole('row', { name: 'Herald Sport Default for new charts · Yours', exact: true }),
    )
    .toBeVisible();
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use', exact: true }))
    .toBeVisible();
  expect(
    list
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'ClarityIn use',
    'Broadsheet',
    'Wire',
    'High contrast',
    'Herald SportDefault for new charts · Yours',
  ]);
});

test('a changed theme announces an update to an open chart', async () => {
  const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), herald),
    themes: { stored: [herald] },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
    .toBeVisible();
  expect(
    section
      .getByRole('paragraph')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Series colors set in Refine stay as they are.']);
  const { themes } = await openThemeStore();
  const record = await themes.get('herald');
  if (!record) throw new Error('Herald is missing');
  const updated = {
    ...herald,
    config: {
      ...herald.config,
      colors: { ...herald.config.colors, categorical: ['#123456', '#abcdef'] },
    },
  };
  await themes.put(
    { ...record, body: JSON.stringify(updated) },
    { expectedRevision: record.meta.revision },
  );
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  channel.postMessage({ type: 'themeChanged', id: 'herald', sender: crypto.randomUUID() });
  await expect.element(section.getByText('Theme updated', { exact: true })).toBeVisible();
  expect(
    section
      .getByRole('paragraph')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Theme updated', 'Series colors set in Refine stay as they are.']);
  await expect
    .element(
      section.getByText('“Herald” was updated. Apply it to this chart, or keep its current look.', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('the Broadsheet row menu opens that theme with the chart return route', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const back = location.hash;
  await studio.getByRole('button', { name: 'More for Broadsheet', exact: true }).click();
  expect(
    studio
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Use for new charts', 'Edit theme']);
  await studio.getByRole('menuitem', { name: 'Edit theme', exact: true }).click();
  await expect
    .poll(() => location.hash)
    .toBe(`#/themes/broadsheet?back=${encodeURIComponent(back)}`);
});

test('a chart with no theme ref opens Clarity for editing', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject({ ...revenueSpec, theme: BUILT_IN_THEMES[1].config }),
  });
  const back = location.hash;
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/themes/clarity?back=${encodeURIComponent(back)}`);
});

test('a missing theme ref opens Clarity with the chart return route', async () => {
  const missing = { ...BUILT_IN_THEMES[0], id: 'missing', name: 'Missing' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), missing),
  });
  await expect
    .element(studio.getByText('Theme not in this browser', { exact: true }))
    .toBeVisible();
  const back = location.hash;
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/themes/clarity?back=${encodeURIComponent(back)}`);
});

test('a legacy Layout hash still returns to the open chart', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const back = location.hash;
  history.replaceState(null, '', '#/visualize/layout');
  await studio.getByRole('row', { name: 'Wire', exact: true }).click();
  await expect.element(studio.getByRole('row', { name: 'Wire In use', exact: true })).toBeVisible();
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect
    .poll(() => parseAppRoute(location.hash))
    .toEqual({ name: 'themes', id: 'wire', back });
});
