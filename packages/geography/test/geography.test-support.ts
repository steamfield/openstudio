/** Independent atlas copies and decoded features shared by geography tests. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';

const require = createRequire(import.meta.url);
export interface Feature {
  id?: string | number;
  properties: {
    name: string;
    codes: string[];
    aliases: string[];
    parent?: string;
    parentTerms?: string[];
    [key: string]: unknown;
  };
}

export function readAtlasTopology(specifier: string): Topology {
  return JSON.parse(readFileSync(require.resolve(specifier), 'utf8')) as Topology;
}

export function normalized(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function featuresIn(topology: Topology, objectKey: string): Feature[] {
  return (feature(topology, topology.objects[objectKey]) as unknown as { features: Feature[] })
    .features;
}

/** Decode the loaded set's drawn object, independently of its index. */
export function featuresOf(loaded: LoadedGeography): Feature[] {
  return featuresIn(loaded.geo.features as Topology, loaded.geo.objectKey as string);
}
