import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DataRow, FieldMetadata, TableSpec } from '@opendata-ai/openchart-core';
import type { Preparation } from '../core/project';
import type { SupportedSpec } from '../core/spec-kind';

/**
 * The version 1 project files in fixtures/v1, written by `serializeProject` at
 * cd70c7e: the eight samples, a filtered project and a summarized one.
 */

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'v1');

/** A version 1 project file as cd70c7e wrote it. */
export interface V1ProjectFile {
  format: 'openchart-studio';
  version: 1;
  spec: SupportedSpec;
  source: DataRow[];
  sourceKey?: string;
  sourceColumns?: TableSpec['columns'];
  sourceFields?: Record<string, FieldMetadata>;
  preparation: Preparation;
}

/** One version 1 file: its name, its text, and its parsed JSON. */
export interface V1Fixture {
  name: string;
  text: string;
  value: V1ProjectFile;
}

/** Every fixture, in file-name order. */
export const v1Fixtures: readonly V1Fixture[] = readdirSync(FIXTURES)
  .filter((file) => file.endsWith('.studio.json'))
  .sort()
  .map((file) => {
    const text = readFileSync(path.join(FIXTURES, file), 'utf8');
    return { name: file.replace('.studio.json', ''), text, value: JSON.parse(text) };
  });

/**
 * The fixture called `name`.
 * @throws When there is no such fixture.
 */
export function v1Fixture(name: string): V1Fixture {
  const fixture = v1Fixtures.find((item) => item.name === name);
  if (!fixture) throw new Error(`There is no v1 fixture called "${name}".`);
  return fixture;
}
