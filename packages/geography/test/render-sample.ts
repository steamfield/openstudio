/**
 * Writes the end-to-end test's map as a static SVG for a look: the same `State, Rate` choropleth that
 * `choropleth-end-to-end.test.ts` builds, attached to the bundled US states.
 *
 * Run it from the worktree root: `bun packages/geography/test/render-sample.ts <output.svg>`.
 */
import { writeFileSync } from 'node:fs';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { attachGeography } from '@openstudio/core/geography/attach';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { loadGeography } from '../src/load';

const SIZE = { width: 640, height: 360 };

/** Each state and DC as written in the table, with a 2024 rate; the end-to-end test's rows. */
const STATE_RATES: readonly [state: string, rate: number][] = [
  ['Alabama', 2.9],
  ['Alaska', 4.6],
  ['Arizona', 3.6],
  ['Arkansas', 3.4],
  ['California', 5.4],
  ['Colorado', 4.0],
  ['Connecticut', 3.6],
  ['Delaware', 4.2],
  ['District of Columbia', 5.5],
  ['Florida', 3.3],
  ['Georgia', 3.5],
  ['Hawaii', 2.9],
  ['Idaho', 3.6],
  ['Illinois', 5.1],
  ['Indiana', 4.4],
  ['Iowa', 2.9],
  ['Kansas', 3.4],
  ['Kentucky', 5.1],
  ['Louisiana', 4.3],
  ['Maine', 3.0],
  ['Maryland', 2.8],
  ['Massachusetts', 4.1],
  ['Michigan', 4.7],
  ['Minnesota', 3.4],
  ['Mississippi', 3.0],
  ['Missouri', 3.8],
  ['Montana', 3.1],
  ['Nebraska', 2.7],
  ['Nevada', 5.7],
  ['New Hampshire', 2.6],
  ['New Jersey', 4.6],
  ['New Mexico', 4.2],
  ['New York', 4.4],
  ['North Carolina', 3.7],
  ['North Dakota', 2.1],
  ['Ohio', 4.6],
  ['Oklahoma', 3.2],
  ['Oregon', 4.2],
  ['Pennsylvania', 3.4],
  ['Rhode Island', 4.5],
  ['South Carolina', 4.4],
  ['South Dakota', 1.9],
  ['Tennessee', 3.5],
  ['Texas', 4.2],
  ['Utah', 3.3],
  ['Vermont', 2.3],
  ['Virginia', 3.0],
  ['Washington', 4.6],
  ['West Virginia', 4.2],
  ['Wisconsin', 3.0],
  ['Wyoming', 3.1],
];

/** The demo choropleth before its boundaries are attached, as the end-to-end test builds it. */
function sampleProject(): StudioProject {
  // Authored state rates and map encoding are the visual sample this script renders for inspection.
  const spec: GeoMapSpec = {
    type: 'map',
    data: STATE_RATES.map(([State, Rate]) => ({ State, Rate })),
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Unemployment rate by state, 2024' },
  };
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
  };
}

/**
 * Renders the demo map and writes it to `outputPath`.
 * @throws {Error} When no output path is given, or the US states fail to load.
 */
async function renderSample(outputPath: string | undefined): Promise<void> {
  if (!outputPath) {
    throw new Error('Give the SVG path: bun packages/geography/test/render-sample.ts <out.svg>');
  }
  const attached = attachGeography(sampleProject(), await loadGeography('us-states'));
  const spec = structuredClone(attached.spec) as GeoMapSpec;
  writeFileSync(outputPath, renderStaticSVG(spec, SIZE));
}

await renderSample(process.argv[2]);
