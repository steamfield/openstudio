/** Library rows show stored SVG thumbnails as empty-alt images and fall back to type drawings. */

import { expect, test } from 'vitest';
import { newProject } from '../core/project';
import { isSupported } from '../core/spec-kind';
import { renameDocument } from '../editor/document-menu.browser';
import { referencePatterns } from '../samples/patterns';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';

function patternProject(id: string) {
  const pattern = referencePatterns.find((item) => item.id === id);
  if (!pattern || !isSupported(pattern.spec)) {
    throw new Error(`Expected a supported ${id} pattern.`);
  }
  return newProject(structuredClone(pattern.spec));
}

function tableProject() {
  return patternProject('table');
}

function decodeSvgDataUrl(src: string): string {
  const prefix = 'data:image/svg+xml';
  if (!src.startsWith(prefix)) throw new Error(`Expected an SVG data URL, got ${src.slice(0, 40)}`);
  const comma = src.indexOf(',');
  if (comma < 0) throw new Error('Malformed SVG data URL.');
  const header = src.slice(prefix.length, comma);
  const payload = src.slice(comma + 1);
  return header.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
}

test('a saved chart row shows an empty-alt image with the stored thumbnail and a table row shows the type drawing', async () => {
  const tableTitle = 'A closer look at company performance';
  const savedTitle = 'Saved with generated thumbnail';
  const studio = await renderStudio({ charts: [tableProject()] });

  await renameDocument(studio, savedTitle);
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  const { store } = await openStore();
  const metas = await store.list();
  const savedMeta = metas.find((meta) => meta.title === savedTitle);
  const tableMeta = metas.find((meta) => meta.title === tableTitle);
  expect(savedMeta?.thumbnail).toBeDefined();
  expect(savedMeta?.thumbnail?.trim().startsWith('<svg')).toBe(true);
  expect(tableMeta?.thumbnail).toBeUndefined();

  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const savedLink = studio.getByRole('link', { name: savedTitle, exact: true });
  const tableLink = studio.getByRole('link', { name: tableTitle, exact: true });
  await expect.element(savedLink).toBeVisible();
  await expect.element(tableLink).toBeVisible();

  const savedRow = (await savedLink.findElement()).closest('li');
  const image = savedRow?.querySelector('img');
  expect(image).not.toBeNull();
  expect(image?.getAttribute('alt')).toBe('');
  expect(decodeSvgDataUrl(image?.getAttribute('src') ?? '')).toBe(savedMeta!.thumbnail);

  const tableRow = (await tableLink.findElement()).closest('li');
  expect(tableRow?.querySelector('img')).toBeNull();
  expect(tableRow?.querySelector('svg[viewBox="0 0 88 56"]')).not.toBeNull();
});

test('a saved map row shows the map drawing instead of a stored thumbnail', async () => {
  const mapTitle = 'Saved map without a thumbnail';
  const studio = await renderStudio({ project: patternProject('map') });

  await renameDocument(studio, mapTitle);
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  const { store } = await openStore();
  const mapMeta = (await store.list()).find((meta) => meta.title === mapTitle);
  expect(mapMeta).toMatchObject({ typeLabel: 'Map', revision: 2 });
  expect(mapMeta?.thumbnail).toBeUndefined();

  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const mapLink = studio.getByRole('link', { name: mapTitle, exact: true });
  await expect.element(mapLink).toBeVisible();
  const mapRow = (await mapLink.findElement()).closest('li');
  expect(mapRow?.querySelector('img')).toBeNull();
  expect(mapRow?.querySelector('svg[viewBox="0 0 88 56"]')).not.toBeNull();
});
