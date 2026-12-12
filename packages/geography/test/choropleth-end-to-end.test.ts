import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { expect, it } from 'vitest';
import { loadGeography } from '../src/load';

/**
 * A choropleth built by hand over a `State, Rate` table, named against the bundled
 * US states, loaded, attached, drawn, saved without its boundaries and opened again.
 */

/** Each state and DC as written in the table, its two-digit FIPS code, and a 2024 rate. */
const STATES: readonly [state: string, fips: string, rate: number][] = [
  ['Alabama', '01', 2.9],
  ['Alaska', '02', 4.6],
  ['Arizona', '04', 3.6],
  ['Arkansas', '05', 3.4],
  ['California', '06', 5.4],
  ['Colorado', '08', 4.0],
  ['Connecticut', '09', 3.6],
  ['Delaware', '10', 4.2],
  ['District of Columbia', '11', 5.5],
  ['Florida', '12', 3.3],
  ['Georgia', '13', 3.5],
  ['Hawaii', '15', 2.9],
  ['Idaho', '16', 3.6],
  ['Illinois', '17', 5.1],
  ['Indiana', '18', 4.4],
  ['Iowa', '19', 2.9],
  ['Kansas', '20', 3.4],
  ['Kentucky', '21', 5.1],
  ['Louisiana', '22', 4.3],
  ['Maine', '23', 3.0],
  ['Maryland', '24', 2.8],
  ['Massachusetts', '25', 4.1],
  ['Michigan', '26', 4.7],
  ['Minnesota', '27', 3.4],
  ['Mississippi', '28', 3.0],
  ['Missouri', '29', 3.8],
  ['Montana', '30', 3.1],
  ['Nebraska', '31', 2.7],
  ['Nevada', '32', 5.7],
  ['New Hampshire', '33', 2.6],
  ['New Jersey', '34', 4.6],
  ['New Mexico', '35', 4.2],
  ['New York', '36', 4.4],
  ['North Carolina', '37', 3.7],
  ['North Dakota', '38', 2.1],
  ['Ohio', '39', 4.6],
  ['Oklahoma', '40', 3.2],
  ['Oregon', '41', 4.2],
  ['Pennsylvania', '42', 3.4],
  ['Rhode Island', '44', 4.5],
  ['South Carolina', '45', 4.4],
  ['South Dakota', '46', 1.9],
  ['Tennessee', '47', 3.5],
  ['Texas', '48', 4.2],
  ['Utah', '49', 3.3],
  ['Vermont', '50', 2.3],
  ['Virginia', '51', 3.0],
  ['Washington', '53', 4.6],
  ['West Virginia', '54', 4.2],
  ['Wisconsin', '55', 3.0],
  ['Wyoming', '56', 3.1],
];

it('attaches US states to a State, Rate choropleth, draws every state and reopens to the same map', async () => {
  // Authored unattached map is the attach/save/reopen contract, including its exact state rates.
  const spec: GeoMapSpec = {
    type: 'map',
    data: STATES.map(([State, , Rate]) => ({ State, Rate })),
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Unemployment rate by state, 2024' },
  };
  const project: StudioProject = {
    ...newProject(spec),
    geography: {
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    },
  };

  const loaded = await loadGeography('us-states');
  const attached = attachGeography(project, loaded);

  expect(attached.spec.data).toEqual(
    STATES.map(([State, fips, Rate]) => ({ State, Rate, [REGION_KEY_FIELD]: fips })),
  );
  expect(validateSpec(attached.spec).errors).toEqual([]);
  const layout = compileGeoMap(attached.spec, { width: 640, height: 360 });
  // Every table row matched. The five territories have no row and albersUsa cannot project them,
  // and those two warnings are all the engine reports.
  expect(
    layout.warnings.map((warning) => ({ code: warning.code, context: warning.context })),
  ).toEqual([
    { code: 'UNMATCHED_FEATURES', context: { count: 5 } },
    {
      code: 'NULL_PROJECTION',
      context: {
        features: [
          'American Samoa',
          'Guam',
          'Commonwealth of the Northern Mariana Islands',
          'Puerto Rico',
          'United States Virgin Islands',
        ],
      },
    },
  ]);
  expect(
    layout.features
      .filter((feature) => !feature.noData)
      .map((feature) => String(feature.id))
      .sort(),
  ).toEqual(STATES.map(([, fips]) => fips).sort());

  const text = serializeProject(attached);
  expect(JSON.parse(text).spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  // The region ids are matched again on open, so the saved rows are the table as the author has it.
  expect(JSON.parse(text).spec.data).toEqual(STATES.map(([State, , Rate]) => ({ State, Rate })));
  // The placeholder's one arc list is the only topology left in the saved text.
  expect(text.match(/"arcs":\[\[\[/g)).toEqual(['"arcs":[[[']);

  const reopened = parseProject(text);
  expect(needsGeography(reopened)).toBe('us-states');
  expect(serializeProject(reopened)).toBe(text);
  expect(attachGeography(reopened, loaded).spec).toEqual(attached.spec);
});
