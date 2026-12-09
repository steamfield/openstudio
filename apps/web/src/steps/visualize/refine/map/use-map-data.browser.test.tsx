/**
 * `useMapData` follows the editor's boundary store: a map whose set has not loaded has no report,
 * and the same render shows the report once the set finishes loading.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { ensureGeography } from '../../../../charts/geography';
import { useMapData } from './use-map-data';

afterEach(async () => {
  await cleanup();
});

/** A US states choropleth as a saved file holds it: the placeholder boundaries, matched on State. */
function savedStatesMap(): StudioProject {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
      { State: 'Narnia', Rate: 5.4 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
  };
}

/** One line saying what the hook returned, so the test reads it as text. */
function MapDataLine({ project }: { project: StudioProject }) {
  const { status, report, issues, geography } = useMapData(project);
  const matched = report
    ? `${report.matched.map(({ place }) => place).join(', ')} matched; ${report.unmatched.map(({ place }) => place).join(', ')} unmatched`
    : 'no report';
  return (
    <p>
      {[status, geography?.name ?? 'no set', matched, issues.map(({ code }) => code).join(', ')]
        .filter(Boolean)
        .join(' | ')}
    </p>
  );
}

test('The map data reads loading with no report, then the report once its set loads', async () => {
  const screen = await render(<MapDataLine project={savedStatesMap()} />);
  await expect
    .element(screen.getByText('loading | no set | no report', { exact: true }))
    .toBeVisible();

  await ensureGeography('us-states');

  await expect
    .element(
      screen.getByText(
        'ready | US states | Texas, Ohio matched; Narnia unmatched | partly-matched',
        { exact: true },
      ),
    )
    .toBeVisible();
});
