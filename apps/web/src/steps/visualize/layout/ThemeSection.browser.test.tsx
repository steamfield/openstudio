import type { TableSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { openDB } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { RENDERED_DOWNLOAD, SAMPLE_TITLE } from '../../../test/document-menu';
import { renderStudio } from '../../../test/studio';
import { builtInNames } from '../../../test/theme-editor';
import { expectTooltip } from '../../../test/tooltip';
import { goToStep, preview } from '../../../test/visualize-step';

async function holdThemeStore() {
  const db = await openDB('openstudio-themes');
  const transaction = db.transaction(['themes', 'themeBodies', 'settings'], 'readwrite');
  let held = true;
  const holding = (async () => {
    while (held) await transaction.objectStore('themes').count();
    await transaction.done;
  })();
  return async () => {
    held = false;
    await holding;
    db.close();
  };
}

test('Layout lists the complete built-in and stored themes with their notes', async () => {
  const stored: StudioTheme[] = ['Zulu', 'Herald'].map((name) => ({
    ...BUILT_IN_THEMES[0],
    id: name.toLowerCase(),
    name,
  }));
  const studio = await renderStudio({ hash: '#/visualize/layout', themes: { stored } });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect.element(list.getByRole('row', { name: 'Herald Yours', exact: true })).toBeVisible();
  expect(
    list
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['ClarityIn use', ...builtInNames.slice(1), 'HeraldYours', 'ZuluYours']);
  const herald = list.getByRole('row', { name: 'Herald Yours', exact: true });
  const name = (
    await herald.getByText('Herald', { exact: true }).findElement()
  ).getBoundingClientRect();
  const note = (
    await herald.getByText('Yours', { exact: true }).findElement()
  ).getBoundingClientRect();
  expect(Math.abs(name.y + name.height / 2 - note.y - note.height / 2)).toBeLessThanOrEqual(1);
  expect(note.left).toBeGreaterThanOrEqual(name.right);
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use' }))
    .toHaveAttribute('aria-selected', 'true');
  expect(
    studio
      .getByRole('tabpanel')
      .getByRole('heading')
      .elements()
      .map((head) => head.textContent),
  ).toEqual(['Theme', 'Appearance', 'Output', 'Footer']);
  await expect
    .element(studio.getByRole('link', { name: 'Edit themes', exact: true }))
    .toBeVisible();
});

test('Broadsheet redraws the title and one Undo and Redo restore the project selection', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  const title = preview(studio).getByText(SAMPLE_TITLE, { exact: true });
  const family = async () => getComputedStyle(await title.findElement()).fontFamily;
  await expect.poll(family, RENDERED_DOWNLOAD).toContain('Inter');
  await list.getByRole('row', { name: 'Broadsheet', exact: true }).click();
  await expect
    .element(list.getByRole('row', { name: 'Broadsheet In use' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.poll(family, RENDERED_DOWNLOAD).toContain('Source Serif 4');
  expect((await title.findElement()).namespaceURI).toBe('http://www.w3.org/2000/svg');
  await expect
    .poll(() => document.fonts.check('700 24px "Source Serif 4"'), RENDERED_DOWNLOAD)
    .toBe(true);
  await expectTooltip(
    studio,
    studio.getByRole('button', { name: 'Undo', exact: true }),
    /^Undo: apply theme “Broadsheet”$/,
  );
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.poll(family, RENDERED_DOWNLOAD).toContain('Inter');
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect
    .element(list.getByRole('row', { name: 'Broadsheet In use' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.poll(family, RENDERED_DOWNLOAD).toContain('Source Serif 4');
  await expect
    .element(studio.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
});

const map = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!map) throw new Error('Missing map sample');
const table: TableSpec = tableSpec([{ Name: 'Alpha', Value: 10 }]);

test.each([
  ['table', table],
  ['map', map],
] as const)('Wire redraws a %s and selects its row', async (_kind, spec) => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: newProject({ ...spec, chrome: { ...spec.chrome, title: 'Theme drawing' } }),
  });
  const title = preview(studio).getByText('Theme drawing', { exact: true });
  const size = async () => getComputedStyle(await title.findElement()).fontSize;
  await expect.poll(size, RENDERED_DOWNLOAD).toBe('26px');
  await studio
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Wire', exact: true })
    .click();
  await expect
    .element(studio.getByRole('row', { name: 'Wire In use' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.poll(size, RENDERED_DOWNLOAD).toBe('16px');
});

test('Use for new charts refreshes default notes and keeps the edit menu', async () => {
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
  // Focus without applying the palette to the sample's custom series.
  (
    list
      .getByRole('row', { name: 'Clarity In use · Default for new charts', exact: true })
      .element() as HTMLElement
  ).focus();
  await studio.userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}');
  await expect
    .element(list.getByRole('button', { name: 'More for Wire', exact: true }))
    .toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  expect(
    studio
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Use for new charts', 'Edit theme']);
  const release = await holdThemeStore();
  try {
    await studio.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
    await expect.element(list.getByRole('row', { name: 'Wire', exact: true })).toHaveFocus();
    await studio.userEvent.keyboard('{ArrowRight}');
    await expect
      .element(list.getByRole('button', { name: 'More for Wire', exact: true }))
      .toHaveFocus();
  } finally {
    await release();
  }
  await expect
    .element(list.getByRole('row', { name: 'Wire Default for new charts', exact: true }))
    .toBeVisible();
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await list.getByRole('button', { name: 'More for Wire', exact: true }).click();
  expect(
    studio
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Edit theme']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list.getByRole('button', { name: 'More for Clarity' })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('the project ref selects Clarity even when the saved default is Wire', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', themes: { defaultId: 'wire' } });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect
    .element(list.getByRole('row', { name: 'Wire Default for new charts', exact: true }))
    .toBeVisible();
  await expect
    .element(list.getByRole('row', { name: 'Clarity In use', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(list.getByRole('row', { name: 'Wire Default for new charts', exact: true }))
    .toHaveAttribute('aria-selected', 'false');
});

test('a missing saved default gives no row a default note', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', themes: { defaultId: 'gone' } });
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect.element(list).toBeVisible();
  await expect
    .poll(() =>
      list
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual(['ClarityIn use', ...builtInNames.slice(1)]);
});

test.each(['QuotaExceededError', 'UnknownError'])(
  'default write failure %s stays inline and can be retried',
  async (errorName) => {
    const studio = await renderStudio({
      hash: '#/visualize/layout',
      themes: { defaultId: 'clarity' },
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = IDBObjectStore.prototype.put;
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (this.name === 'settings') throw new DOMException('Write rejected', errorName);
      return original.call(this, value, key);
    });
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    const list = studio.getByRole('grid', { name: 'Theme', exact: true });
    await list.getByRole('button', { name: 'More for Wire' }).click();
    await studio.getByRole('menuitem', { name: 'Use for new charts' }).click();
    const message =
      errorName === 'QuotaExceededError'
        ? 'The theme was not saved. This browser is out of space; delete charts or themes.'
        : 'The default theme could not be saved. Try again.';
    await expect
      .element(studio.getByRole('tabpanel').getByText(message, { exact: true }))
      .toBeVisible();
    expect(errors.mock.calls.map(([message]) => message)).toEqual(
      errorName === 'QuotaExceededError' ? [] : ['The default theme could not be saved.'],
    );
    await expect
      .element(
        list.getByRole('row', { name: 'Clarity In use · Default for new charts', exact: true }),
      )
      .toHaveAttribute('aria-selected', 'true');
    failure.mockRestore();
    await list.getByRole('button', { name: 'More for Wire' }).click();
    await studio.getByRole('menuitem', { name: 'Use for new charts' }).click();
    await expect
      .element(list.getByRole('row', { name: 'Wire Default for new charts', exact: true }))
      .toBeVisible();
    await expect.element(studio.getByText(message, { exact: true })).not.toBeInTheDocument();
  },
);

test('choosing the current theme replaces a Refine color and Undo restores it', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const note = studio
    .getByRole('tabpanel')
    .getByText('Choosing a theme replaces custom chart colors.', { exact: true });
  await expect.element(studio.getByRole('grid', { name: 'Theme', exact: true })).toBeVisible();
  await expect.element(note).not.toBeInTheDocument();
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).fill('#123456');
  await studio.userEvent.keyboard('{Enter}');
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await expect.element(note).toBeVisible();
  await studio.getByRole('row', { name: 'Clarity In use', exact: true }).click();
  await expect.element(note).not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Apply theme “Clarity”');
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  const amazon = studio.getByRole('textbox', { name: 'Amazon color', exact: true });
  await expect.element(amazon).toHaveValue('#1f6afc');
  await undo.click();
  await expect.element(amazon).toHaveValue('#123456');
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await expect.element(note).toBeVisible();
  await undo.click();
  await expect.element(note).not.toBeInTheDocument();
});

test('built-in themes remain available while the stored themes and default are loading', async () => {
  const stored = [{ ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' }];
  const studio = await renderStudio({ hash: '#/data', themes: { stored, defaultId: 'clarity' } });
  const release = await holdThemeStore();
  try {
    await goToStep(studio, 'Visualize');
    await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    const list = studio.getByRole('grid', { name: 'Theme', exact: true });
    expect(
      list
        .getByRole('row')
        .elements()
        .map((row) => row.textContent),
    ).toEqual(['ClarityIn use', ...builtInNames.slice(1)]);
    await expect
      .element(list.getByRole('row', { name: 'Clarity In use', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
  } finally {
    await release();
  }
  const list = studio.getByRole('grid', { name: 'Theme', exact: true });
  await expect.element(list.getByRole('row', { name: 'Herald Yours', exact: true })).toBeVisible();
  expect(
    list
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['ClarityIn use · Default for new charts', ...builtInNames.slice(1), 'HeraldYours']);
});
