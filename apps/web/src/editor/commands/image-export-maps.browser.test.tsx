/**
 * Image export of each kind of map: a choropleth, a symbol map placed by coordinates and a symbol
 * map on regions, drawn from the real US states and downloaded as the SVG the Publish step writes.
 * The Symbol map tile is not in the gallery yet, so the symbol maps start from the project the
 * `chartType.choose` operation builds, which is what choosing the tile will run.
 */
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { expect, test } from 'vitest';
import { captureProjectDownload, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { regionMarks, symbolMarks } from '../../test/map-marks';
import { pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

/** The project the editor holds once `csv` is pasted and the map `type` chosen on the US states. */
async function mapProject(csv: string, type: 'choropleth' | 'symbolMap'): Promise<StudioProject> {
  const states = await loadGeography('us-states');
  const result = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type, geography: 'us-states' } },
    { now: () => 0, newId: () => 'id', geography: () => states },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** Opens Publish on `project` and downloads its image as SVG, parsed. */
async function exportedSvg(project: StudioProject) {
  const studio = await renderStudio({ hash: '#/publish', project });
  await pressChoice(studio, 'Format', 'SVG');
  const files = captureProjectDownload();
  await studio
    .getByRole('group', { name: 'Image export', exact: true })
    .getByRole('button', { name: 'Export image', exact: true })
    .click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const svg = new DOMParser().parseFromString(await files[0].text, 'image/svg+xml');
  expect(svg.querySelector('parsererror')).toBeNull();
  return svg;
}

/** Each region the SVG draws, by name, with its fill as written. */
function regionsOf(svg: Document) {
  return regionMarks(svg).map((region) => ({
    name: region.getAttribute('aria-label'),
    fill: region.getAttribute('fill'),
  }));
}

/** Each symbol the SVG draws, by name, with its radius and fill as written. */
function symbolsOf(svg: Document) {
  return symbolMarks(svg).map((symbol) => ({
    name: symbol.getAttribute('aria-label'),
    radius: Number(symbol.getAttribute('r')),
    fill: symbol.getAttribute('fill'),
  }));
}

const HEX = /^#[0-9a-f]{6}$/;
const NO_DATA = /^url\(#oc-pattern-\d+\)$/;

test('a choropleth exports its matched regions in their scale colors and the rest as no data', async () => {
  const svg = await exportedSvg(await mapProject('State,Rate\nTexas,4.2\nOhio,3.1', 'choropleth'));
  const regions = regionsOf(svg);
  expect(regions).toHaveLength(51);
  const colored = regions.filter(({ fill }) => HEX.test(fill ?? ''));
  expect(colored.map(({ name }) => name).sort()).toEqual(['Ohio: 3.10', 'Texas: 4.20']);
  expect(new Set(colored.map(({ fill }) => fill)).size).toBe(2);
  expect(
    regions
      .filter(({ fill }) => NO_DATA.test(fill ?? ''))
      .every(({ name }) => name?.endsWith(': no data')),
  ).toBe(true);
  expect(regions.filter(({ fill }) => NO_DATA.test(fill ?? ''))).toHaveLength(49);
  expect(symbolsOf(svg)).toEqual([]);
  expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
    'What does your data show?',
    '3.10',
    '3.40',
    '3.60',
    '3.80',
    '4',
    '4.20',
    'No data',
    'Rate',
    'OpenChart',
  ]);
});

test('a symbol map placed by coordinates exports a sized, filled symbol for each city', async () => {
  const svg = await exportedSvg(
    await mapProject(
      'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95',
      'symbolMap',
    ),
  );
  const symbols = symbolsOf(svg);
  expect(symbols.map(({ name }) => name).sort()).toEqual(['Atlanta', 'Austin', 'Columbus']);
  expect(symbols.every(({ fill }) => HEX.test(fill ?? ''))).toBe(true);
  const radius = Object.fromEntries(symbols.map(({ name, radius }) => [name, radius]));
  expect(radius.Austin).toBeGreaterThan(radius.Atlanta);
  expect(radius.Atlanta).toBeGreaterThan(radius.Columbus);
  expect(regionsOf(svg)).toHaveLength(51);
});

test('a symbol map on regions exports the regions and a sized symbol on each matched state', async () => {
  const svg = await exportedSvg(await mapProject('State,Visits\nTexas,120\nOhio,80', 'symbolMap'));
  expect(regionsOf(svg)).toHaveLength(51);
  const symbols = symbolsOf(svg);
  expect(symbols).toHaveLength(2);
  expect(symbols.every(({ fill }) => HEX.test(fill ?? ''))).toBe(true);
  expect(symbols[0].radius).not.toBe(symbols[1].radius);
});
