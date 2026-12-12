/**
 * A choropleth on uploaded boundaries, built as the upload operation leaves one (the operation's
 * contract in `@openstudio/core/operations/map-upload`): the file's shapes in `geo.features`, the
 * picked field as `geo.idField`, and an embedded source named for the file. Shared by the
 * geography package's format tests and the server's map tests, which read the fixture files here.
 */
import { readFileSync } from 'node:fs';
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { REGION_KEY_FIELD } from '@openstudio/core/geography/types';
import { newProject, prepareProject, type StudioProject } from '@openstudio/core/project';

/** The fixture boundary files under `test/fixtures/uploads/`. */
export type UploadFixture = 'wards.geojson' | 'wards.topojson' | 'wards-web-mercator.geojson';

/** A fixture file's parsed contents, a fresh copy per call. */
export function uploadFixture(file: UploadFixture): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/uploads/${file}`, import.meta.url), 'utf8'));
}

/** How an uploaded set is drawn: its shapes, the TopoJSON object, and the field naming regions. */
export interface UploadedShapes {
  features: unknown;
  objectKey?: string;
  idField: string;
}

/**
 * A `Ward, Rate` choropleth over `rows` on the uploaded `shapes`, named `name`, matching places on
 * Ward, with its rows prepared (keyed to regions).
 */
export function uploadedChoropleth(
  name: string,
  shapes: UploadedShapes,
  rows: { Ward: string; Rate: number }[],
): StudioProject {
  const { features, objectKey, idField } = shapes;
  // Authored uploaded geo fields pin saved shape identity and matching independently of map creation.
  const spec: GeoMapSpec = {
    type: 'map',
    data: rows,
    geo: { features, idField, ...(objectKey === undefined ? {} : { objectKey }) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rate by ward' },
  };
  const project: StudioProject = {
    ...newProject(spec),
    geography: { source: { kind: 'embedded', name }, match: { columns: ['Ward'] } },
  };
  return prepareProject(project, project.recipe);
}
