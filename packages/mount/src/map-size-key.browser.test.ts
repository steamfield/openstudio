/**
 * A symbol map's size key never covers the map. Drawn by its width alone, as an embed draws, a
 * map whose regions fill the drawing has no free corner for the key, and OpenChart 9.14 laid the
 * key over the regions and symbols; the mount asks OpenChart to reserve room for it instead. Each
 * case is a symbol map sized by a column, made by `map.uploadGeography` on a country-sized grid,
 * drawn through the mount contract and real OpenChart.
 */
import '@opendata-ai/openchart-core/styles.css';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { boundaryGrid, gridTable } from '@openstudio/core/test/fixtures/boundary-grids';
import { expect, onTestFinished, test } from 'vitest';
import { mountVisualization } from './index';

/** Symbols at the grid's region centers, sized by Value, with no title. */
function symbolMap(): SupportedSpec {
  const result = applyOperation(
    newChartFromText(gridTable('country')),
    {
      name: 'map.uploadGeography',
      input: {
        type: 'symbolMap',
        name: 'districts',
        features: boundaryGrid('country'),
        idField: 'name',
      },
    },
    { now: () => 0, newId: () => 'id' },
  );
  if (!result.ok) throw new Error(result.message);
  return {
    ...result.project.spec,
    chrome: {},
    watermark: false,
    animation: false,
  } as SupportedSpec;
}

/** Draws `spec` in a host `width` wide that sets no height; resolves with the host. */
async function drawnAt(spec: SupportedSpec, width: number): Promise<HTMLElement> {
  const container = document.createElement('div');
  container.style.width = `${width}px`;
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

/** The area two boxes share, in square pixels. */
function overlap(a: DOMRect, b: DOMRect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

/**
 * Whether the size key is drawn, and how much of it lies over a region or a symbol. OpenChart
 * gives the key, regions and symbols no role to tell them apart by, so they are read by class.
 */
function sizeKey(container: HTMLElement) {
  const key = container.querySelector('.oc-legend--size')?.getBoundingClientRect();
  if (!key) return { drawn: false, covered: 0 };
  const marks = [...container.querySelectorAll('.oc-map-feature, .oc-map-point')];
  const covered = marks.reduce((sum, mark) => sum + overlap(key, mark.getBoundingClientRect()), 0);
  return { drawn: true, covered: Math.round(covered) };
}

test.each([
  320, 480,
])('at %i px the size key is drawn clear of the regions and symbols', async (width) => {
  expect(sizeKey(await drawnAt(symbolMap(), width))).toEqual({ drawn: true, covered: 0 });
});
