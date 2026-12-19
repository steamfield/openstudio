/**
 * What `map.uploadGeography` stores of the author's file: the drawing keys and the fields that can
 * name a region, and nothing else, so the saved project and the embed carry none of the file's
 * other members. Also which field names regions for readers, and that rows match on the chosen
 * field alone.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { embedDocument } from '../embed-document';
import { imageSpec } from '../export-options';
import { featureIndex } from '../geography/feature-index';
import { newChartFromText } from '../new-chart';
import { type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { applyOperation } from './apply';

const WARDS = ['Riverside', 'Northgate', 'Old Town'];
const NAME_TABLE = dataTable([
  { Ward: 'Riverside', Turnout: '41' },
  { Ward: 'Northgate', Turnout: '38' },
  { Ward: 'Old Town', Turnout: '52' },
]).csv;
const CODE_TABLE = dataTable([
  { Ward: 'W00', Turnout: '41' },
  { Ward: 'W01', Turnout: '38' },
  { Ward: 'W02', Turnout: '52' },
]).csv;

const square = (i: number) => [
  [
    [-87.7 + i * 0.02, 41.8],
    [-87.69 + i * 0.02, 41.8],
    [-87.69 + i * 0.02, 41.81],
    [-87.7 + i * 0.02, 41.81],
    [-87.7 + i * 0.02, 41.8],
  ],
];

/** The review's file: personal data outside `properties`, and a contact name inside them. */
function plantedFile() {
  return {
    type: 'FeatureCollection',
    crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
    metadata: { exportedBy: 'jane.doe@city.gov', internalPath: '/Users/jane/secret/wards.shp' },
    bbox: [-87.7, 41.8, -87.63, 41.81],
    features: WARDS.map((name, i) => ({
      type: 'Feature',
      owner_email: `owner${i}@example.com`,
      properties: { GEOID: `W0${i}`, contact_name: `Person ${i}`, NAME: name, phone: '555' },
      geometry: { type: 'Polygon', coordinates: square(i), note: 'traced by jane.doe' },
    })),
  };
}

const PLANTED = [
  'jane.doe',
  'internalPath',
  'owner0@',
  'contact_name',
  'Person 0',
  'phone',
  'urn:ogc',
  'traced',
];

function upload(table: string, features: unknown, idField: string, objectKey?: string) {
  const result = applyOperation(
    newChartFromText(table),
    {
      name: 'map.uploadGeography',
      input: {
        type: 'choropleth',
        name: 'wards',
        features,
        idField,
        ...(objectKey ? { objectKey } : {}),
      },
    },
    { now: () => 0, newId: () => 'id' },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

function geoOf(project: StudioProject): GeoMapSpec['geo'] {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map');
  return map.geo;
}

function plantedIn(text: string): string[] {
  return PLANTED.filter((value) => text.includes(value));
}

describe('map.uploadGeography stores', () => {
  it('only the drawing keys and the region names of a GeoJSON file', () => {
    const project = upload(NAME_TABLE, plantedFile(), 'NAME');
    expect(geoOf(project).features).toEqual({
      type: 'FeatureCollection',
      features: WARDS.map((name, i) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: square(i) },
        id: name,
        properties: { NAME: name },
      })),
    });
    expect(plantedIn(serializeProject(project))).toEqual([]);
    const embed = JSON.stringify(embedDocument(project, { runtime: 'runtime.js', width: 600 }));
    expect(plantedIn(embed)).toEqual([]);
    const image = imageSpec(project.spec, {
      format: 'svg',
      size: { preset: 'custom', width: 600 },
      scale: 1,
      background: 'theme',
      chartOnly: false,
    });
    expect(plantedIn(JSON.stringify(image))).toEqual([]);
  });

  it('the chosen code beside an exact NAME field, never a field that only contains "name"', () => {
    const project = upload(CODE_TABLE, plantedFile(), 'GEOID');
    const features = geoOf(project).features as { features: { properties: unknown }[] };
    expect(features.features.map(({ properties }) => properties)).toEqual(
      WARDS.map((name, i) => ({ GEOID: `W0${i}`, NAME: name })),
    );
    expect(featureIndex(geoOf(project)).features).toEqual(
      WARDS.map((name, i) => ({ id: `W0${i}`, name })),
    );
  });

  it('at most five fields, each one the table can key on', () => {
    const file = {
      type: 'FeatureCollection',
      features: WARDS.map((name, i) => ({
        type: 'Feature',
        properties: Object.fromEntries([
          ...['a', 'b', 'c', 'd', 'e', 'f'].map((key) => [key, name]),
          ['district', `District ${i}`],
        ]),
        geometry: { type: 'Polygon', coordinates: square(i) },
      })),
    };
    const project = upload(NAME_TABLE, file, 'c');
    const features = geoOf(project).features as { features: { properties: object }[] };
    expect(Object.keys(features.features[0]?.properties ?? {})).toEqual(['c', 'a', 'b', 'd', 'e']);
  });

  it('a TopoJSON file’s type, chosen object, arcs, transform and bbox only', () => {
    const file = {
      type: 'Topology',
      metadata: { exportedBy: 'jane.doe@city.gov' },
      bbox: [0, 0, 3, 1],
      transform: { scale: [0.01, 0.01], translate: [-87.7, 41.8] },
      objects: {
        wards: {
          type: 'GeometryCollection',
          note: 'traced by jane.doe',
          geometries: WARDS.map((name, i) => ({
            type: 'Polygon',
            arcs: [[i]],
            owner_email: `owner${i}@example.com`,
            properties: { NAME: name, contact_name: `Person ${i}` },
          })),
        },
        outline: { type: 'GeometryCollection', geometries: [] },
      },
      arcs: WARDS.map((_, i) => [
        [i * 2, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]),
    };
    const project = upload(NAME_TABLE, file, 'NAME', 'wards');
    expect(geoOf(project).features).toEqual({
      type: 'Topology',
      arcs: file.arcs,
      transform: file.transform,
      bbox: file.bbox,
      objects: {
        wards: {
          type: 'GeometryCollection',
          geometries: WARDS.map((name, i) => ({
            type: 'Polygon',
            arcs: [[i]],
            id: name,
            properties: { NAME: name },
          })),
        },
      },
    });
    expect(plantedIn(serializeProject(project))).toEqual([]);
  });
});

describe('rows on uploaded boundaries', () => {
  it('match on the chosen field alone, not also on a kept name', () => {
    const file = {
      type: 'FeatureCollection',
      features: WARDS.map((name, i) => ({
        type: 'Feature',
        properties: { code: `W0${i}`, name },
        geometry: { type: 'Polygon', coordinates: square(i) },
      })),
    };
    const project = upload(NAME_TABLE, file, 'code');
    const keys = ((mapOf(project.spec)?.data ?? []) as DataRow[]).map((row) => row['Region id']);
    expect(keys).toEqual([null, null, null]);
  });
});
