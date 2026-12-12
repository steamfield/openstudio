import { adaptForLightLineStroke } from '@opendata-ai/openchart-core';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { expect, onTestFinished, vi } from 'vitest';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { openThemeStore } from '../store/open-theme-store';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { openTheme } from '../themes/theme-library';

export const herald: StudioTheme = {
  ...structuredClone(BUILT_IN_THEMES[0]),
  id: 'herald',
  name: 'Herald',
};
export const sport: StudioTheme = {
  ...structuredClone(herald),
  id: 'herald-sport',
  name: 'Herald Sport',
};
export const chart = withTheme(
  newProject({
    mark: 'bar',
    data: [{ category: 'A', value: 1 }],
    encoding: {
      x: { field: 'category', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: { title: 'Theme chart' },
  }),
  herald,
);
export const THEME_TIME = 1_800_000_000_000;
export function holdThemeTime() {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(THEME_TIME);
  onTestFinished(() => clock.mockRestore());
}
export async function editor(charts: StudioProject[] = []) {
  holdThemeTime();
  const studio = await renderStudio({
    project: chart,
    charts,
    themes: { stored: [herald, sport] },
    hash: '#/themes/herald',
  });
  const records = await (await openStore()).store.list();
  const record = records.find((item) => item.themeId === 'herald');
  if (!record) throw new Error('The seeded chart is missing.');
  const back = `#/chart/${record.id}/visualize/layout`;
  location.hash = `#/themes/herald?back=${encodeURIComponent(back)}`;
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await expect
    .element(studio.getByRole('button', { name: 'Back to the chart', exact: true }))
    .toBeVisible();
  return { ...studio, back };
}
export async function store() {
  return (await openThemeStore()).themes;
}
export async function stroke(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  colors: readonly string[],
) {
  const sheet = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  await expect
    .poll(
      () =>
        Array.from(sheet.querySelectorAll('svg path[stroke]'))
          .map((path) => path.getAttribute('stroke'))
          .filter((color) => color?.startsWith('#')),
      RENDERED_DOWNLOAD,
    )
    .toEqual(colors.map(adaptForLightLineStroke));
}
export async function expectStoredTheme(themes: ThemeStore, theme: StudioTheme, revision: number) {
  expect(await openTheme(themes, theme.id)).toEqual({
    kind: 'stored',
    theme,
    meta: {
      id: theme.id,
      name: theme.name,
      revision,
      updatedAt: THEME_TIME,
      status: 'ok',
      assetIds: [...new Set(theme.fonts.map((font) => font.assetId))],
      editable: true,
    },
  });
}
export async function expectNotices(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  expected: string[],
) {
  await expect
    .poll(async () => {
      const regions = await studio
        .getByRole('region', { name: 'Theme notices', exact: true })
        .elements();
      const messages = [
        ...(await studio.getByRole('status').elements()),
        ...(await studio.getByRole('alert').elements()),
      ].filter((element) => !regions.some((region) => region.contains(element)));
      return [...regions, ...messages]
        .map((element) => element.textContent?.trim())
        .filter(Boolean)
        .sort();
    })
    .toEqual([...expected].sort());
}
export async function themeRows(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return (
    await studio.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row').elements()
  ).map((row) => row.textContent);
}
export const builtInRows = [
  'ClarityBuilt in',
  'BroadsheetBuilt in',
  'WireBuilt in',
  'High contrastBuilt in',
];
export async function drop(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  files: File[],
  sectionTitle = 'Drop WOFF2 files here',
) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  const target = await studio.getByText(sectionTitle, { exact: true }).findElement();
  target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
}

/** Holds the real asset transaction queue until released; no timer controls the race. */
export async function holdThemeAssets() {
  const { THEMES_DB } = await import('../store/open-theme-store');
  return holdStore(THEMES_DB, 'themeAssets');
}

/** Pins chart usage reads while the theme menu opens. */
export function holdChartListing() {
  return holdStore(LIBRARY_DB, 'meta');
}

async function holdStore(database: string, name: string) {
  const { openDB } = await import('idb');
  const db = await openDB(database);
  const transaction = db.transaction(name, 'readwrite');
  let released = false;
  const completion = (async () => {
    try {
      while (!released) await transaction.store.count();
      await transaction.done;
    } finally {
      db.close();
    }
  })();
  const release = async () => {
    released = true;
    await completion;
  };
  onTestFinished(release);
  return release;
}

/** Asserts the whole leave dialog and fails on a missing dialog using the default condition wait. */
export async function expectLeaveDialog(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  name: string,
) {
  const title = `Discard changes to “${name}”?`;
  await expect
    .poll(async () =>
      (await studio.getByRole('dialog').elements()).map((dialog) => dialog.textContent),
    )
    .toEqual([
      `${title}Your edits since the last save are lost. The saved theme stays as it was.Keep editingDiscard changes`,
    ]);
  return studio.getByRole('dialog', { name: title, exact: true });
}

/** Holds browser file reads, leaving validation, hashing and persistence real. */
export function holdFileReads(name: string) {
  const original = Blob.prototype.arrayBuffer;
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const reads: Promise<ArrayBuffer>[] = [];
  const spy = vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
    const read = (async () => {
      if (this instanceof File && this.name === name) await gate;
      return original.call(this);
    })();
    reads.push(read);
    return read;
  });
  // The spy goes even when a read fails, so a failing test never holds the next test's reads.
  // Callers wait on what the released reads change on the page, so no commit is forced here.
  const release = async () => {
    resume();
    try {
      await Promise.all(reads);
    } finally {
      spy.mockRestore();
    }
  };
  onTestFinished(release);
  return release;
}

/** Holds import persistence at the browser transaction boundary. */
export function holdThemeWrites() {
  return holdStore('openstudio-themes', 'themeBodies');
}
