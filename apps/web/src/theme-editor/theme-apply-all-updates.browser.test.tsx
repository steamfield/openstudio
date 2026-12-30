/** Exercises applying a theme update to every chart that uses it: which charts are updated, skipped, excluded or stopped. */

import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ChartRecord } from '@openstudio/library/types';
import { expect, onTestFinished, test } from 'vitest';
import { claimChart } from '../charts/chart-lock';
import { openStore } from '../store/open-store';
import { chartBackground } from '../test/chart-background';
import { holdChartLock } from '../test/chart-lock';
import { documentTrigger, renameDocument } from '../test/document-menu';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { chart, herald, sport, store as themeStore } from '../test/theme-editor';
import { preview } from '../test/visualize-step';
import { openTheme } from '../themes/theme-library';
import {
  changed,
  confirm,
  named,
  records,
  result,
  saveChartTheme,
} from './theme-apply-all.test-support';

async function savedTheme(): Promise<StudioTheme> {
  const opened = await openTheme(await themeStore(), herald.id);
  if (opened.kind !== 'stored') throw new Error('Herald is missing');
  return opened.theme;
}

function expectUpdated(actual: ChartRecord | undefined, before: ChartRecord, theme: StudioTheme) {
  if (!actual) throw new Error('The updated chart is missing');
  const expected = withTheme(parseProject(before.body), theme);
  expect(parseProject(actual.body)).toEqual(expected);
  expect(actual.meta).toEqual({
    ...before.meta,
    revision: before.meta.revision + 1,
    updatedAt: actual.meta.updatedAt,
    bytes: new TextEncoder().encode(serializeProject(expected)).length,
    thumbnail: expect.any(String),
    themeId: theme.id,
  });
  expect(actual.meta.updatedAt).toBeGreaterThan(before.meta.updatedAt);
  expect(actual.meta.thumbnail).toMatch(/^<svg[\s>]/);
}

test('Apply to all removes the custom series palette but keeps the target, title and subtitle', async () => {
  const base = named('Quarterly sales');
  const encoding = {
    x: { field: 'quarter', type: 'ordinal' as const },
    y: { field: 'sales', type: 'quantitative' as const, axis: { title: 'Dollars' } },
    color: { field: 'team', type: 'nominal' as const, scale: { domain: ['East', 'West'] } },
  };
  const spec = {
    mark: 'line' as const,
    data: [
      { quarter: 'Q1', team: 'East', sales: 10 },
      { quarter: 'Q2', team: 'East', sales: 12 },
      { quarter: 'Q1', team: 'West', sales: 18 },
      { quarter: 'Q2', team: 'West', sales: 17 },
    ],
    chrome: { title: 'Quarterly sales', subtitle: 'First half of the year' },
    annotations: [{ id: 'goal', type: 'refline' as const, y: 15, label: 'Target' }],
    encoding,
    theme: herald.config,
    watermark: herald.footer.attribution,
  };
  const project = {
    ...newProject({
      ...spec,
      encoding: {
        ...encoding,
        color: {
          ...encoding.color,
          scale: { domain: ['East', 'West'], range: ['#a0195a', '#276dd3'] },
        },
      },
    }),
    theme: base.theme,
  };
  const studio = await renderStudio({
    project,
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const dialog = await confirm(studio, 'Herald', 1);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 1 chart.');
  const saved = await records(store);
  expect(saved).toHaveLength(1);
  expect(parseProject(saved[0].body).spec).toEqual({ ...spec, theme: changed.config });
});

// Makes three charts through the UI, which takes CI's runner past the 15 s default.
test('saves a theme update to three user-created Herald charts and reopens the new drawing', async () => {
  const studio = await renderStudio({
    project: newProject(chart.spec),
    themes: { stored: [herald] },
    hash: '#/visualize/layout',
  });
  await studio
    .getByRole('group', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Herald Yours', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Apply theme “Herald”');
  await renameDocument(studio, 'First chart');
  for (const [original, title] of [
    ['First chart', 'Second chart'],
    ['Second chart', 'Third chart'],
  ]) {
    const before = location.hash;
    await documentTrigger(studio).click();
    await studio
      .getByRole('dialog')
      .getByRole('button', { name: 'Duplicate', exact: true })
      .click();
    await expect.poll(() => location.hash).not.toBe(before);
    await expect
      .element(documentTrigger(studio))
      .toHaveAccessibleName(`${original} copy, document menu`);
    await renameDocument(studio, title);
  }
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.list()).map(({ title }) => title).sort())
    .toEqual(['First chart', 'Second chart', 'Third chart']);
  const before = await records(store);
  expect(
    before
      .map(({ meta, body }) => ({ title: meta.title, theme: parseProject(body).theme }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  ).toEqual(
    ['First chart', 'Second chart', 'Third chart'].map((title) => ({
      title,
      theme: { ref: { id: 'herald', name: 'Herald' } },
    })),
  );
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Background', exact: true }).fill('#f0e0d0');
  await studio.userEvent.tab();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toBeEnabled();
  const saved = await savedTheme();
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Theme', exact: true })
        .getByText('Theme updated', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unsaved name');
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toHaveAccessibleDescription('Save the theme first.');
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  let dialog = await confirm(studio, 'Herald', 3);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await records(store)).toEqual(before);
  dialog = await confirm(studio, 'Herald', 3);
  const first = before.find(({ meta }) => meta.title === 'First chart');
  if (!first) throw new Error('The first chart is missing');
  const external = await saveChartTheme(store, first.meta.id, saved);
  const release = await holdChartWrites();
  onTestFinished(release);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await expect.element(dialog.getByRole('status')).toHaveTextContent('Applying… 0 of 3');
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
  await release();
  await result(studio, 'Updated 2 charts.Already up to date: First chart.');
  expect(await store.get(first.meta.id)).toEqual(external);
  const updatedRecords = await records(store);
  for (const original of before) {
    if (original.meta.id !== first.meta.id)
      expectUpdated(
        updatedRecords.find(({ meta }) => meta.id === original.meta.id),
        original,
        saved,
      );
  }
  await expect
    .poll(async () =>
      Object.fromEntries(
        (await records(store)).map(({ meta, body }) => [meta.id, parseProject(body)]),
      ),
    )
    .toEqual(
      Object.fromEntries(
        before.map(({ meta, body }) => [meta.id, withTheme(parseProject(body), saved)]),
      ),
    );
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  for (const [index, { meta }] of before.entries()) {
    if (index === 0) {
      await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
      await studio.getByRole('link', { name: meta.title, exact: true }).click();
      await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    } else location.hash = `#/chart/${meta.id}/visualize/layout`;
    await expect
      .element(documentTrigger(studio))
      .toHaveAccessibleName(`${meta.title}, document menu`);
    const section = studio.getByRole('group', { name: 'Theme', exact: true });
    await expect
      .element(section.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    await expect
      .element(section.getByText('Theme updated', { exact: true }))
      .not.toBeInTheDocument();
    const host = await preview(studio).findElement();
    await expect.poll(() => chartBackground(host)).toBe('#f0e0d0');
  }
}, 45_000);

test('skips owners in another tab and this tab, and leaves current and unrelated charts untouched', async () => {
  const studio = await renderStudio({
    project: named('Update me'),
    charts: [
      named('Other tab'),
      named('This tab'),
      named('Already current', changed),
      named('Sport chart', sport),
    ],
    themes: { stored: [changed, sport] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const before = await records(store);
  const other = before.find(({ meta }) => meta.title === 'Other tab');
  const local = before.find(({ meta }) => meta.title === 'This tab');
  if (!other || !local) throw new Error('The owner charts are missing');
  const releaseOther = await holdChartLock(other.meta.id);
  const claim = await claimChart(local.meta.id);
  onTestFinished(() => claim.release());
  expect(claim.role).toBe('owner');
  const dialog = await confirm(studio, 'Herald', 3);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 1 chart.Skipped 2 charts open in another tab: Other tab, This tab. Close them and apply again.',
  );
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.title === 'Update me') {
      expectUpdated(actual, original, changed);
    } else expect(actual).toEqual(original);
  }
  claim.release();
  await releaseOther();
  const retry = await confirm(studio, 'Herald', 2);
  await retry.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 2 charts.');
  const retried = await records(store);
  for (const original of before) {
    const actual = retried.find(({ meta }) => meta.id === original.meta.id);
    if (['Other tab', 'This tab'].includes(original.meta.title))
      expectUpdated(actual, original, changed);
    else expect(actual).toEqual(after.find(({ meta }) => meta.id === original.meta.id));
  }
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByRole('region', { name: 'Theme application results', exact: true }))
    .not.toBeInTheDocument();
});

test('excludes damaged charts and names each save failure, then releases claims for retry', async () => {
  const studio = await renderStudio({
    project: named('First chart'),
    charts: [named('Second chart'), named('Damaged chart')],
    themes: { stored: [changed] },
    hash: '#/',
  });
  const { store } = await openStore();
  const initial = await records(store);
  const damaged = initial.find(({ meta }) => meta.title === 'Damaged chart');
  if (!damaged) throw new Error('The damaged chart is missing');
  await store.put(
    {
      meta: { ...damaged.meta, status: 'damaged', statusReason: 'This chart cannot be read.' },
      body: '{broken',
    },
    { expectedRevision: damaged.meta.revision },
  );
  const before = await records(store);
  location.hash = '#/themes/herald';
  let dialog = await confirm(studio, 'Herald', 2);
  failChartWrites();
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Could not update 2 charts: First chart, Second chart.This browser is out of space',
  );
  expect(await records(store)).toEqual(before);
  restoreChartWrites();
  dialog = await confirm(studio, 'Herald', 2);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 2 charts.');
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.status === 'damaged') expect(actual).toEqual(original);
    else
      expect(actual && parseProject(actual.body)).toEqual(
        withTheme(parseProject(original.body), changed),
      );
  }
});

test('offers apply-all for an outdated built-in snapshot while a current theme has no action', async () => {
  const broadsheet = BUILT_IN_THEMES[1];
  const old = {
    ...broadsheet,
    config: {
      ...broadsheet.config,
      colors: { ...broadsheet.config.colors, background: '#f0e0d0' },
    },
  };
  const studio = await renderStudio({
    project: named('Old broadsheet', old),
    charts: [named('Current broadsheet', broadsheet), named('Current Clarity', BUILT_IN_THEMES[0])],
    hash: '#/themes/clarity',
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clarity');
  const usage = studio.getByRole('region', { name: 'Theme chart usage', exact: true });
  await expect.element(usage).toHaveAttribute('aria-busy', 'false');
  await expect.element(usage).toHaveTextContent('1 chart');
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  await studio
    .getByRole('grid', { name: 'Themes', exact: true })
    .getByRole('row', { name: 'Broadsheet Built in', exact: true })
    .click();
  const { store } = await openStore();
  const before = await records(store);
  const dialog = await confirm(studio, 'Broadsheet', 1);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 1 chart.');
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.title === 'Old broadsheet')
      expect(actual && parseProject(actual.body)).toEqual(
        withTheme(parseProject(original.body), broadsheet),
      );
    else expect(actual).toEqual(original);
  }
});

test.each(['content', 'revision', 'deletion'] as const)(
  'stops when the confirmed theme changes by %s',
  async (change) => {
    const studio = await renderStudio({
      project: named('First chart'),
      charts: [named('Second chart')],
      themes: { stored: [changed] },
      hash: '#/themes/herald',
    });
    const { store } = await openStore();
    const before = await records(store);
    const dialog = await confirm(studio, 'Herald', 2);
    const themes = await themeStore();
    const current = await themes.get('herald');
    if (!current) throw new Error('The confirmed theme is missing');
    if (change === 'deletion')
      await themes.delete('herald', { expectedRevision: current.meta.revision });
    else
      await themes.put(
        {
          ...current,
          body: JSON.stringify(
            change === 'content'
              ? {
                  ...changed,
                  config: {
                    ...changed.config,
                    colors: { ...changed.config.colors, background: '#aabbcc' },
                  },
                }
              : changed,
          ),
        },
        { expectedRevision: current.meta.revision },
      );
    await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
    await result(studio, 'Herald changed since you opened this. Review it and apply again.');
    expect(await records(store)).toEqual(before);
  },
);

test('keeps a chart snapshot changed since confirmation and names it for review', async () => {
  const studio = await renderStudio({
    project: named('Changed chart'),
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const [before] = await records(store);
  const dialog = await confirm(studio, 'Herald', 1);
  const newer = {
    ...changed,
    config: { ...changed.config, colors: { ...changed.config.colors, background: '#aabbcc' } },
  };
  const external = await saveChartTheme(store, before.meta.id, newer);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Changed since confirmation: Changed chart. Review them and apply again.',
  );
  expect(await store.get(before.meta.id)).toEqual(external);
});

test('keeps a brand line written since confirmation', async () => {
  const studio = await renderStudio({
    project: named('Branded chart'),
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const [before] = await records(store);
  const dialog = await confirm(studio, 'Herald', 1);
  const project = parseProject(before.body);
  project.spec.chrome = { ...project.spec.chrome, brand: 'Written by hand' };
  await store.put(
    { ...before, body: serializeProject(project) },
    { expectedRevision: before.meta.revision },
  );
  const external = await store.get(before.meta.id);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Changed since confirmation: Branded chart. Review them and apply again.',
  );
  expect(await store.get(before.meta.id)).toEqual(external);
});
