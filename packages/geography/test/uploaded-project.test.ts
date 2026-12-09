import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, validateSpec } from '@opendata-ai/openchart-engine';
import { needsGeography } from '@openstudio/core/geography/reference';
import { REGION_KEY_FIELD } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { describe, expect, it } from 'vitest';
import { uploadedChoropleth, uploadFixture } from './uploaded-project';

/**
 * A map on uploaded boundaries in the project format: its shapes are saved in the project (only
 * bundled sets are left out), it needs no bundled set to prepare or draw, and its rows match the
 * field the author picked by name as well as by code.
 */

/** The table as an author might type it: case, spacing and one place the file does not have. */
const ROWS = [
  { Ward: 'Riverside', Rate: 4.1 },
  { Ward: 'northgate', Rate: 5.2 },
  { Ward: 'Old  Town', Rate: 3.3 },
  { Ward: 'EASTFIELD', Rate: 6.4 },
  { Ward: 'Harbour', Rate: 2.5 },
];

function mapSpec(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map');
  return map;
}

function keysOf(project: StudioProject): unknown[] {
  return mapSpec(project).data.map((row) => row[REGION_KEY_FIELD]);
}

/** The ids of the drawn regions that have a row, in the engine's order. */
function drawnWithData(project: StudioProject): string[] {
  const layout = compileGeoMap(mapSpec(project), { width: 640, height: 360 });
  return layout.features.filter((feature) => !feature.noData).map(({ id }) => String(id));
}

describe('a choropleth on an uploaded GeoJSON file, regions named by its name field', () => {
  const wards = uploadFixture('wards.geojson');
  const project = uploadedChoropleth('wards', { features: wards, idField: 'name' }, ROWS);

  it('keys each row to the region whose name it gives, ignoring case and spacing', () => {
    expect(keysOf(project)).toEqual(['Riverside', 'Northgate', 'Old Town', 'Eastfield', null]);
    expect(needsGeography(project)).toBeUndefined();
    expect(validateSpec(project.spec).errors).toEqual([]);
    expect(drawnWithData(project).sort()).toEqual([
      'Eastfield',
      'Northgate',
      'Old Town',
      'Riverside',
    ]);
  });

  it('saves the shapes as given and the rows without their region ids', () => {
    const saved = JSON.parse(serializeProject(project));
    expect(saved.spec.geo).toEqual({ features: uploadFixture('wards.geojson'), idField: 'name' });
    expect(saved.geography).toEqual({
      source: { kind: 'embedded', name: 'wards' },
      match: { columns: ['Ward'] },
    });
    expect(saved.spec.data).toEqual(ROWS);
  });

  it('reopens keyed and drawn without loading anything, and saves again to the same text', () => {
    const text = serializeProject(project);
    const reopened = parseProject(text);
    expect(needsGeography(reopened)).toBeUndefined();
    expect(keysOf(reopened)).toEqual(keysOf(project));
    expect(reopened.spec).toEqual(project.spec);
    expect(serializeProject(reopened)).toBe(text);
  });

  it('takes an operation with no geography in the context and keeps its shapes', () => {
    const renamed = applyOperation(
      project,
      { name: 'document.rename', input: { title: 'Wards' } },
      { now: () => 0, newId: () => 'id' },
    );
    if (!renamed.ok) throw new Error(renamed.message);
    expect(mapSpec(renamed.project).geo).toEqual(mapSpec(project).geo);
    expect(keysOf(renamed.project)).toEqual(keysOf(project));
  });
});

describe('a choropleth on an uploaded TopoJSON object, regions keyed by a code field', () => {
  const topology = uploadFixture('wards.topojson');
  const shapes = { features: topology, objectKey: 'wards', idField: 'ward_id' };

  it('matches rows by the picked field alone, as a code or a name, and not by the shapes’ own names', () => {
    const project = uploadedChoropleth('wards', shapes, [
      { Ward: 'w01', Rate: 1 },
      { Ward: 'W-02', Rate: 2 },
      { Ward: 'Old Town', Rate: 3 },
      { Ward: 'W09', Rate: 4 },
    ]);
    expect(keysOf(project)).toEqual(['W01', 'W02', null, null]);
  });

  it('round-trips through save byte for byte with its object and field', () => {
    const project = uploadedChoropleth('wards', shapes, [{ Ward: 'W04', Rate: 4 }]);
    const text = serializeProject(project);
    expect(JSON.parse(text).spec.geo).toEqual({
      features: uploadFixture('wards.topojson'),
      idField: 'ward_id',
      objectKey: 'wards',
    });
    expect(serializeProject(parseProject(text))).toBe(text);
    expect(keysOf(parseProject(text))).toEqual(['W04']);
  });
});
