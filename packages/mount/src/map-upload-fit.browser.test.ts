/**
 * A map on uploaded boundaries fills the map with its own shapes, whatever their size: a city's
 * wards, a country-sized region and the world, each made by `map.uploadGeography` from a pasted
 * table as the upload dialog makes it, then drawn through the mount contract and real OpenChart.
 * The regions' box must span over 85% of the drawing (the most
 * OpenChart's padding allows is about 90%) in one direction, and a city's square wards
 * must stand level (Albers USA turned a city's grid on its side and drew it small).
 */
import '@opendata-ai/openchart-core/styles.css';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import {
  type BoundaryGridSize,
  boundaryGrid,
  gridNames,
  gridTable,
} from '@openstudio/core/test/fixtures/boundary-grids';
import { expect, onTestFinished, test } from 'vitest';
import { regionMarks } from '../test/map-marks';
import { mountVisualization } from './index';

/** The map `map.uploadGeography` makes from the grid's table and file, with no title or keys. */
function uploadedMap(size: BoundaryGridSize): SupportedSpec {
  const result = applyOperation(
    newChartFromText(gridTable(size)),
    {
      name: 'map.uploadGeography',
      input: { type: 'choropleth', name: size, features: boundaryGrid(size), idField: 'name' },
    },
    { now: () => 0, newId: () => 'id' },
  );
  if (!result.ok) throw new Error(result.message);
  // The title and keys are left off so the drawing is the map alone.
  return {
    ...result.project.spec,
    chrome: {},
    legend: { show: false },
    watermark: false,
    animation: false,
  } as SupportedSpec;
}

/** Draws `spec` in a 480 by 320 host removed when the test ends; resolves with the host. */
async function drawn(spec: SupportedSpec): Promise<HTMLElement> {
  const container = document.createElement('div');
  container.style.width = '480px';
  container.style.height = '320px';
  document.body.append(container);
  const mounted = mountVisualization(container, spec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
  });
  onTestFinished(() => {
    mounted.destroy();
    container.remove();
  });
  await mounted.whenDrawn();
  return container;
}

/** The drawn regions' names, and their box as a share of the drawing's width and height. */
function coverage(container: HTMLElement) {
  const svg = container.querySelector('svg')?.getBoundingClientRect();
  const regions = regionMarks(container);
  if (!svg || regions.length === 0) throw new Error('No regions are drawn.');
  const boxes = regions.map((region) => region.getBoundingClientRect());
  const left = Math.min(...boxes.map(({ left }) => left));
  const right = Math.max(...boxes.map(({ right }) => right));
  const top = Math.min(...boxes.map(({ top }) => top));
  const bottom = Math.max(...boxes.map(({ bottom }) => bottom));
  return {
    names: regions.map((region) => region.getAttribute('data-feature-name')),
    spans: Math.max((right - left) / svg.width, (bottom - top) / svg.height),
    tops: boxes.map(({ top: edge }) => Math.round(edge - top)),
  };
}

test.each<BoundaryGridSize>(['city', 'country', 'world'])(
  'an uploaded %s-sized set fills the map with its own shapes',
  async (size) => {
    const shown = coverage(await drawn(uploadedMap(size)));
    expect(shown.names).toEqual(gridNames(size));
    expect(shown.spans).toBeGreaterThan(0.85);
  },
);

test('an uploaded city’s square wards stand level', async () => {
  const shown = coverage(await drawn(uploadedMap('city')));
  expect(shown.tops).toEqual([0, 0, 0, 0, 0]);
});
