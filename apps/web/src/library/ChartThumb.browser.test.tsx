/** Library rows show stored SVG thumbnails as empty-alt images and fall back to type drawings. */

import { CHART_TYPE_LABELS, type ChartTypeId } from '@openstudio/core/chart-type';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { isSupported } from '@openstudio/core/spec-kind';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { ChartThumbnail, type ThumbnailKind } from '../shared/ChartThumbnail';
import { svgDataUrl } from '../shared/svg-data-url';
import { openStore } from '../store/open-store';
import { renameDocument } from '../test/document-menu';
import { renderStudio } from '../test/studio';

function decodeSvgDataUrl(src: string): string {
  const prefix = 'data:image/svg+xml';
  if (!src.startsWith(prefix)) throw new Error(`Expected an SVG data URL, got ${src.slice(0, 40)}`);
  const comma = src.indexOf(',');
  if (comma < 0) throw new Error('Malformed SVG data URL.');
  const header = src.slice(prefix.length, comma);
  const payload = src.slice(comma + 1);
  return header.includes(';base64') ? atob(payload) : decodeURIComponent(payload);
}

test('table values with malformed Unicode and control characters still produce a readable image', async () => {
  const svg = thumbnailFor(tableSpec([{ City: 'A\ud800B\u0001C' }, { City: '東京' }]));
  if (!svg) throw new Error('Expected a table thumbnail.');
  const image = new Image();
  image.src = svgDataUrl(svg);
  await image.decode();
  const doc = new DOMParser().parseFromString(decodeSvgDataUrl(image.src), 'image/svg+xml');
  expect(Array.from(doc.getElementsByTagName('text'), (label) => label.textContent)).toEqual([
    'CITY',
    'A�B�C',
    '東京',
  ]);
});

test('list and grid show saved chart and upgraded table previews as empty-alt images', async () => {
  const tableTitle = 'A closer look at company performance';
  const savedTitle = 'Saved with generated thumbnail';
  const studio = await renderStudio({
    charts: [chartProject('table', { title: tableTitle, refine: 0 })],
  });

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

  const previews = async () => {
    const links = [savedLink, tableLink];
    return Promise.all(
      links.map(async (link) => {
        const image = (await link.findElement()).closest('li')?.querySelector('img');
        return image ? [image.getAttribute('alt'), decodeSvgDataUrl(image.src)] : null;
      }),
    );
  };
  await expect
    .poll(async () => (await store.getMeta(tableMeta!.id))?.thumbnail)
    .toContain('oc-table-row');
  const expected = [
    ['', savedMeta!.thumbnail],
    ['', (await store.getMeta(tableMeta!.id))?.thumbnail],
  ];
  await expect.poll(previews).toEqual(expected);
  await studio
    .getByRole('radiogroup', { name: 'View' })
    .getByTitle('Grid', { exact: true })
    .click();
  await expect.element(studio.getByRole('radio', { name: 'Grid' })).toBeChecked();
  await expect.poll(previews).toEqual(expected);
});

test('a saved map row shows the map drawing instead of a stored thumbnail', async () => {
  const mapTitle = 'Saved map without a thumbnail';
  // The legacy sample reports “Map”. Gallery maps report “Choropleth map” or “Symbol map”.
  const map = referencePatterns.find(({ id }) => id === 'map');
  if (!map || !isSupported(map.spec)) throw new Error('Missing map sample.');
  const studio = await renderStudio({ project: newProject(structuredClone(map.spec)) });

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

const sketchByType: Record<ChartTypeId, ThumbnailKind> = {
  bar: 'bar',
  'stacked-bar': 'stacked-bar',
  'grouped-bar': 'grouped-bar',
  'split-bars': 'split-bars',
  dot: 'dot',
  column: 'column',
  'stacked-column': 'stacked-column',
  'grouped-column': 'grouped-column',
  'stacked-area': 'stacked-area',
  pie: 'pie',
  donut: 'donut',
  'election-donut': 'election-donut',
  line: 'line',
  area: 'area',
  point: 'point',
  lollipop: 'lollipop',
  range: 'range',
  histogram: 'histogram',
  table: 'table',
  choropleth: 'choropleth',
  symbolMap: 'symbolMap',
  map: 'map',
  custom: 'arc',
};

test('every stored chart type label maps to its own sketch and unknown labels map to arc', async () => {
  const studio = await renderStudio();
  const { store } = await openStore();
  const [original] = await store.list();
  const record = await store.get(original.id);
  if (!record) throw new Error('Expected the seeded chart.');
  const cases = [
    ...Object.entries(sketchByType).map(([id, kind]) => ({
      label: CHART_TYPE_LABELS[id as ChartTypeId],
      kind,
    })),
    { label: 'A future chart', kind: 'arc' },
  ];
  for (const [index, { label }] of cases.entries()) {
    await store.put({
      meta: {
        ...record.meta,
        id: `sketch-${index}`,
        title: label,
        typeLabel: label,
        thumbnail: undefined,
      },
      body: record.body,
    });
  }
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const reference = await render(
    <div>
      {cases.map(({ label, kind }) => (
        <div key={label}>
          <ChartThumbnail kind={kind as ThumbnailKind} colored />
        </div>
      ))}
    </div>,
  );
  // render returns before React commits on its production build; read once every sketch is drawn.
  await expect.poll(() => reference.container.querySelectorAll('svg').length).toBe(cases.length);
  const expected = Array.from(reference.container.querySelectorAll('svg'), (svg) => svg.outerHTML);
  const actual: { label: string; drawing: string }[] = [];
  // The window only mounts visible rows. Find each sketch through the library search.
  const search = studio.getByRole('textbox', { name: 'Search charts' });
  for (const { label } of cases) {
    await search.fill(label);
    const link = studio.getByRole('link', { name: label, exact: true });
    await expect.element(link).toBeVisible();
    const row = (await link.findElement()).closest('li');
    const drawing = row?.querySelector('svg[viewBox="0 0 88 56"]');
    if (!drawing) throw new Error(`Expected a sketch for ${label}.`);
    actual.push({ label, drawing: drawing.outerHTML });
  }
  expect(actual).toEqual(cases.map(({ label }, index) => ({ label, drawing: expected[index] })));
  expect(new Set(expected.slice(0, -2)).size).toBe(expected.length - 2);
});
