import { expect, test } from 'vitest';
import { openThemeStore } from '../store/open-theme-store';
import { renderStudio } from './studio';
import { studioSetup } from './studio-setup';
import { goToStep } from './visualize-step';

test('the library lists the open chart and every generated chart by its title', async () => {
  const setup = studioSetup({ open: 'line', library: ['bar', 'pie', 'column'] });
  const studio = await renderStudio({ ...setup.options, hash: '#/' });
  const titles = [setup.open, ...setup.library].map(({ project }) =>
    String(project.spec.chrome?.title),
  );

  expect(new Set(titles).size).toBe(4);
  for (const title of titles) {
    await expect.element(studio.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect.element(studio.getByText('4 charts', { exact: true })).toBeVisible();
});

test('the editor opens the chosen chart at the chosen step', async () => {
  const setup = studioSetup({ open: 'bar', step: { name: 'publish' } });
  const studio = await renderStudio(setup.options);

  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: /^Publish/ }),
    )
    .toHaveAttribute('aria-current', 'step');
  await expect
    .element(
      studio.getByText(String(setup.open.project.spec.chrome?.title), { exact: true }).first(),
    )
    .toBeVisible();
});

test('the editor opens the chosen Visualize tab', async () => {
  const studio = await renderStudio(
    studioSetup({ open: 'column', step: { name: 'visualize', tab: 'annotate' } }).options,
  );

  await goToStep(studio, 'Visualize');
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

test('a map opens on its real boundaries with its generated rows colored', async () => {
  const setup = studioSetup({ open: { type: 'choropleth', options: { rows: 12 } }, library: 1 });
  const studio = await renderStudio(setup.options);
  const [row] = setup.open.table.rows;
  const value = `${(row['Unemployment rate'] as number).toFixed(1)}%`;

  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview', exact: true })
        .getByRole('listitem', { name: `${row.State}: ${value}`, exact: true }),
    )
    .toBeInTheDocument();
});

test('house themes are in the theme store and the first is the default', async () => {
  const setup = studioSetup({ themes: 2 });
  await renderStudio(setup.options);
  const { themes } = await openThemeStore();

  expect(setup.themes).toHaveLength(2);
  expect(await themes.getDefaultId()).toBe(setup.themes[0].id);
  for (const theme of setup.themes) {
    const record = await themes.get(theme.id);
    expect(record && JSON.parse(record.body)).toEqual(theme);
  }
});
