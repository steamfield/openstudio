import { expect, onTestFinished, test } from 'vitest';
import { renderStudio } from '../../../test/studio';

test('Edit themes preserves the chart Layout return route', async () => {
  const { newProject } = await import('@openstudio/core/project');
  const { revenueSpec } = await import('@openstudio/core/samples/patterns');
  const { BUILT_IN_THEMES } = await import('@openstudio/core/theme/built-in');
  const { withTheme } = await import('@openstudio/core/theme/chart-theme');
  const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), herald),
    themes: { stored: [herald] },
  });
  const back = location.hash;
  await studio.getByRole('button', { name: 'Edit themes' }).click();
  expect(location.hash).toBe(`#/themes/herald?back=${encodeURIComponent(back)}`);
});

test('theme events refresh the rows and default note without reloading', async () => {
  const { BUILT_IN_THEMES } = await import('@openstudio/core/theme/built-in');
  const { openThemeStore } = await import('../../../store/open-theme-store');
  const { THEMES_CHANNEL } = await import('../../../themes/theme-events');
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    themes: { defaultId: 'clarity' },
  });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use · Default for new charts' }))
    .toBeVisible();
  const { themes } = await openThemeStore();
  const theme = { ...BUILT_IN_THEMES[0], id: 'herald-sport', name: 'Herald Sport' };
  await themes.put(
    {
      meta: {
        id: theme.id,
        name: theme.name,
        revision: 0,
        updatedAt: Date.now(),
        status: 'ok',
        assetIds: [],
        editable: true,
      },
      body: JSON.stringify(theme),
    },
    { expectedRevision: null },
  );
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  channel.postMessage({ type: 'themeChanged', id: theme.id });
  await expect.element(list.getByRole('row', { name: 'Herald Sport Yours' })).toBeVisible();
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
  channel.postMessage({ type: 'defaultChanged' });
  channel.close();
  await expect
    .element(list.getByRole('row', { name: 'Herald Sport Default for new charts · Yours' }))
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
  const { newProject } = await import('@openstudio/core/project');
  const { revenueSpec } = await import('@openstudio/core/samples/patterns');
  const { BUILT_IN_THEMES } = await import('@openstudio/core/theme/built-in');
  const { withTheme } = await import('@openstudio/core/theme/chart-theme');
  const { openThemeStore } = await import('../../../store/open-theme-store');
  const { THEMES_CHANNEL } = await import('../../../themes/theme-events');
  const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), herald),
    themes: { stored: [herald] },
  });
  const section = studio.getByRole('group', { name: 'Theme' });
  await expect.element(section.getByRole('row', { name: 'Herald In use · Yours' })).toBeVisible();
  await expect.element(section.getByText('Theme updated')).not.toBeInTheDocument();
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
  await themes.put({ ...record, body: JSON.stringify(updated) }, { expectedRevision: 1 });
  const channel = new BroadcastChannel(THEMES_CHANNEL);
  onTestFinished(() => channel.close());
  channel.postMessage({ type: 'themeChanged', id: 'herald' });
  await expect.element(section.getByText('Theme updated', { exact: true })).toBeVisible();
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
  await studio.getByRole('button', { name: 'More for Broadsheet' }).click();
  await studio.getByRole('menuitem', { name: 'Edit theme' }).click();
  expect(location.hash).toBe(`#/themes/broadsheet?back=${encodeURIComponent(back)}`);
});

test('a chart with its own theme opens Clarity for editing', async () => {
  const { newProject } = await import('@openstudio/core/project');
  const { revenueSpec } = await import('@openstudio/core/samples/patterns');
  const { BUILT_IN_THEMES } = await import('@openstudio/core/theme/built-in');
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject({ ...revenueSpec, theme: BUILT_IN_THEMES[1].config }),
  });
  const back = location.hash;
  await studio.getByRole('button', { name: 'Edit themes' }).click();
  expect(location.hash).toBe(`#/themes/clarity?back=${encodeURIComponent(back)}`);
});
