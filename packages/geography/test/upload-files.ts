/**
 * The upload fixtures as browser `File`s, for the editor's upload dialog tests: each file's text is
 * bundled by Vite (`?raw`), so these run in the browser where the Node reader in
 * `uploaded-project.ts` cannot.
 */
import divisionsParts from './fixtures/uploads/divisions-parts.geojson?raw';
import empty from './fixtures/uploads/empty.geojson?raw';
import protoObject from './fixtures/uploads/proto-object.topojson?raw';
import regions from './fixtures/uploads/regions.topojson?raw';
import routes from './fixtures/uploads/routes.geojson?raw';
import shapesOnly from './fixtures/uploads/shapes-only.geojson?raw';
import stations from './fixtures/uploads/stations.geojson?raw';
import unnamed from './fixtures/uploads/unnamed.geojson?raw';
import wardList from './fixtures/uploads/ward-list.json?raw';
import wards from './fixtures/uploads/wards.geojson?raw';
import wardsTopology from './fixtures/uploads/wards.topojson?raw';
import wardsExtra from './fixtures/uploads/wards-extra.geojson?raw';
import wardsMixed from './fixtures/uploads/wards-mixed.geojson?raw';
import wardsTruncated from './fixtures/uploads/wards-truncated.geojson?raw';
import wardsMercator from './fixtures/uploads/wards-web-mercator.geojson?raw';

/** Each text fixture's contents by file name. */
export const UPLOAD_TEXTS = {
  'divisions-parts.geojson': divisionsParts,
  'empty.geojson': empty,
  'proto-object.topojson': protoObject,
  'regions.topojson': regions,
  'routes.geojson': routes,
  'shapes-only.geojson': shapesOnly,
  'stations.geojson': stations,
  'unnamed.geojson': unnamed,
  'ward-list.json': wardList,
  'wards.geojson': wards,
  'wards-extra.geojson': wardsExtra,
  'wards-mixed.geojson': wardsMixed,
  'wards.topojson': wardsTopology,
  'wards-truncated.geojson': wardsTruncated,
  'wards-web-mercator.geojson': wardsMercator,
} as const;

/** A text fixture's file name. */
export type UploadFileName = keyof typeof UPLOAD_TEXTS;

/** The fixture `name` as a File the dialog can be given, named as on disk. */
export function uploadFile(name: UploadFileName): File {
  return new File([UPLOAD_TEXTS[name]], name, { type: 'application/geo+json' });
}
