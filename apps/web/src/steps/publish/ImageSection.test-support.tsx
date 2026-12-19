/** Helpers shared by the Image section's browser tests. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, onTestFinished, vi } from 'vitest';
import { captureProjectDownload, RENDERED_DOWNLOAD } from '../../test/document-menu';
import type { renderStudio } from '../../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export function imageButton(studio: Studio) {
  return studio
    .getByRole('group', { name: 'Image export', exact: true })
    .getByRole('button', { name: 'Export image', exact: true });
}

/** Checks the caption under Export image: the exported pixels, then the file name. */
export async function expectCaption(scope: Pick<Studio, 'getByText'>, name: string, size: string) {
  await expect.element(scope.getByText(size, { exact: true })).toBeVisible();
  await expect.element(scope.getByText(name, { exact: true })).toBeVisible();
}

export function captureImages() {
  const files: { name: string; blob: Promise<Blob> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: fetch(this.href).then((response) => response.blob()) });
  });
  onTestFinished(() => click.mockRestore());
  return files;
}

export async function exportedSvg(studio: Studio) {
  const files = captureProjectDownload();
  await imageButton(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  return new DOMParser().parseFromString(await files[0].text, 'image/svg+xml');
}

export const table: TableSpec = tableSpec(
  [
    { Name: 'Alpha', Value: 10 },
    { Name: 'Beta', Value: 20 },
    { Name: 'Gamma', Value: 30 },
  ],
  { pagination: { pageSize: 2 }, search: false, chrome: { title: 'First page' } },
);
