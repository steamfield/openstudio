import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect } from 'vitest';
import { openStore } from '../store/open-store';
import { openThemeStore } from '../store/open-theme-store';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { renderStudio } from '../test/studio';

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
export const chart = withTheme(newProject(structuredClone(revenueSpec)), herald);
export let back = '#/chart/sample/visualize/layout';
export async function editor(charts: StudioProject[] = []) {
  const studio = await renderStudio({
    project: chart,
    charts,
    themes: { stored: [herald, sport] },
    hash: '#/themes/herald',
  });
  const records = await (await openStore()).store.list();
  const record = records.find((item) => item.themeId === 'herald');
  if (!record) throw new Error('The seeded chart is missing.');
  back = `#/chart/${record.id}/visualize/layout`;
  location.hash = `#/themes/herald?back=${encodeURIComponent(back)}`;
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  return studio;
}
export async function store() {
  return (await openThemeStore()).themes;
}
export async function stroke(studio: Awaited<ReturnType<typeof renderStudio>>, color: string) {
  const sheet = await studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .findElement();
  await expect
    .poll(
      () =>
        Array.from(sheet.querySelectorAll('svg path[stroke]'))
          .map((p) => p.getAttribute('stroke'))
          .includes(color),
      RENDERED_DOWNLOAD,
    )
    .toBe(true);
}
export async function drop(studio: Awaited<ReturnType<typeof renderStudio>>, files: File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  const target = await studio.getByText('Drop WOFF2 files here', { exact: true }).findElement();
  target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
}
