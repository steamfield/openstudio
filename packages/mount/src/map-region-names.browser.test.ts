/**
 * Regions are named for readers by their display names: a county map's two Washington Counties
 * read "Washington County, GA" and "Washington County, OR" in their accessible names, the tooltip
 * and the pinned evidence, not "Washington" twice. The set is core's hand-made counties named as
 * enrich names the real ones: the atlas's bare name, the Census name as display name, and the
 * state's terms.
 */
import '@opendata-ai/openchart-core/styles.css';
import type { ReaderSelection } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { choroplethProject, US_COUNTIES } from '@openstudio/core/test/fixtures/map-geographies';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { regionMarks, tooltipOf } from '../test/map-marks';
import { mountVisualization } from './index';

/** `US_COUNTIES` with the atlas's bare names and the Census names enrich writes as display names. */
function namedCounties(): typeof US_COUNTIES {
  const set = structuredClone(US_COUNTIES);
  const features = set.geo.features as {
    objects: {
      counties: { geometries: { id: string; properties: Record<string, unknown> }[] };
    };
  };
  for (const geometry of features.objects.counties.geometries) {
    geometry.properties.displayName = geometry.properties.name;
    geometry.properties.name = String(geometry.properties.name).replace(' County', '');
  }
  return set;
}

test('county regions are named with their state in accessible names, the tooltip and pinned evidence', async () => {
  const spec = choroplethProject({
    set: namedCounties(),
    rows: [
      { County: 'Washington', State: 'Georgia', Rate: 2.2 },
      { County: 'Washington', State: 'Oregon', Rate: 3.1 },
    ],
    match: { columns: ['County', 'State'] },
  }).spec as SupportedSpec;
  const container = document.createElement('div');
  container.style.width = '480px';
  container.style.height = '320px';
  document.body.append(container);
  const pinned: ReaderSelection[] = [];
  const mounted = mountVisualization(container, { ...spec, animation: false } as SupportedSpec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
    onInspect: (selection) => pinned.push(selection),
  });
  onTestFinished(() => {
    mounted.destroy();
    container.remove();
  });
  await mounted.whenDrawn();

  expect(regionMarks(container).map((region) => region.getAttribute('aria-label'))).toEqual([
    'Washington County, GA: 2.20',
    'Multnomah County, OR: no data',
    'Washington County, OR: 3.10',
  ]);

  const oregon = page.getByRole('listitem', { name: /^Washington County, OR\b/ });
  await oregon.hover();
  await expect
    .poll(() => tooltipOf(container)?.textContent ?? 'no tooltip')
    .toMatch(/Washington County, OR/);

  await oregon.click();
  await expect
    .poll(() => pinned.at(-1)?.pinned.map(({ datum }) => datum))
    .toEqual([
      { Region: 'Washington County, OR', County: 'Washington', State: 'Oregon', Rate: 3.1 },
    ]);
});
