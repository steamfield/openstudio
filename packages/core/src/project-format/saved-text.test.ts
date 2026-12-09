import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { run } from '../../test/fixtures/operation-assertions';
import { ImportRefusedError } from '../errors';
import { UNATTACHED_TOPOLOGY } from '../geography/types';
import {
  newProject,
  parseProject,
  projectFileText,
  type StudioProject,
  serializeProject,
} from '../project';
import { APP_VERSION } from './version';

const bar = newProject({ ...revenueSpec, mark: 'bar' } as typeof revenueSpec);

/** A choropleth on uploaded square wards, `shapes` of them with `points` positions each. */
function uploadedMap(shapes: number, points = 5): StudioProject {
  const features = {
    type: 'FeatureCollection',
    features: Array.from({ length: shapes }, (_, index) => ({
      type: 'Feature',
      id: `Ward ${index + 1}`,
      properties: { name: `Ward ${index + 1}` },
      geometry: {
        type: 'Polygon',
        coordinates: [
          Array.from({ length: points }, (_, step) => {
            const angle = (step / (points - 1)) * 2 * Math.PI;
            return [
              Number((-87.6 + index * 0.002 + 0.0009 * Math.cos(angle)).toFixed(6)),
              Number((41.8 + 0.0009 * Math.sin(angle)).toFixed(6)),
            ];
          }),
        ],
      },
    })),
  };
  const map = choroplethProject();
  if (!('type' in map.spec) || map.spec.type !== 'map') throw new Error('Not a map');
  return {
    ...map,
    spec: { ...map.spec, geo: { features, idField: 'name' } },
    geography: { source: { kind: 'embedded', name: 'wards' }, match: { columns: ['State'] } },
  };
}

describe('saved format version', () => {
  it('saves a map at version 3', () => {
    // Builds before maps read version 2 and would misdraw a map's saved shape (placeholder
    // boundaries, no Region id values); at version 3 they refuse it as saved by a newer build.
    const saved = JSON.parse(serializeProject(choroplethProject()));
    expect([saved.version, saved.geography]).toEqual([
      3,
      { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
    ]);
  });

  it('reads a saved map back as the same project', () => {
    const text = serializeProject(choroplethProject());
    expect(serializeProject(parseProject(text))).toBe(text);
  });

  it('saves a bar chart at version 2, byte for byte as before maps', () => {
    expect(serializeProject(bar)).toBe(JSON.stringify({ ...bar, writtenBy: APP_VERSION }));
  });

  it('saves a map changed back to a bar chart at version 2 again', () => {
    const result = run(choroplethProject(), 'chartType.choose', { type: 'bar' });
    if (!result.ok) throw new Error(result.message);
    expect(JSON.parse(serializeProject(result.project)).version).toBe(2);
  });

  it('reads a map an earlier build saved at version 2', () => {
    const text = serializeProject(choroplethProject()).replace('"version":3', '"version":2');
    expect(parseProject(text).geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'] },
    });
  });
});

describe('chart file text', () => {
  it('indents a chart for hand editing', () => {
    expect(projectFileText(bar)).toBe(JSON.stringify(bar, null, 2));
  });

  it('keeps a map’s boundaries on one line and reads back byte for byte', () => {
    const map = uploadedMap(2);
    const text = projectFileText(map);
    const { features } = (map.spec as { geo: { features: unknown } }).geo;
    expect(text.split('\n').filter((line) => line.includes('"features"'))).toEqual([
      `      "features": ${JSON.stringify(features)},`,
    ]);
    expect(JSON.parse(text)).toEqual(JSON.parse(serializeProject(map)));
    expect(projectFileText(parseProject(text))).toBe(text);
  });

  it('keeps a bundled map’s placeholder on one line', () => {
    const text = projectFileText(choroplethProject());
    expect(text).toContain(`"features": ${JSON.stringify(UNATTACHED_TOPOLOGY)}`);
  });

  it('writes a project compact when indenting it would pass the limit', () => {
    // 20,000 rows of 50 one-digit columns, kept as source and as chart rows: 16 MB compact and
    // about 36 MB indented, which the store could not read back.
    const row = Object.fromEntries(Array.from({ length: 50 }, (_, column) => [`c${column}`, 1]));
    const rows = Array.from({ length: 20_000 }, () => ({ ...row }));
    const wide = { ...bar, source: rows, spec: { ...bar.spec, data: rows } };
    expect(projectFileText(wide)).toBe(JSON.stringify(wide));
  });

  it('refuses a project over the limit measured compact', () => {
    const map = uploadedMap(1_800, 600);
    expect(() => projectFileText(map)).toThrow(
      new ImportRefusedError('Choose a Studio project smaller than 20 MB.'),
    );
  });
});
