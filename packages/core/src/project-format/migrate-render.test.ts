import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { type V1ProjectFile, v1Fixtures } from '../../test/fixtures/v1-fixtures';
import { newProject } from '../project';
import { chartOf, isSupported } from '../spec-kind';
import { migrateV1 } from './migrate-v1';

const RENDER = { idPrefix: 'fixture', width: 640, height: 400 } as const;
/** A note demoted to a footnote carries its annotation id as `data-note-id`. */
const ANNOTATION_ID_ATTRIBUTE = / data-(?:annotation|note)-id="[^"]*"/g;

const samples = referencePatterns.map((sample) => {
  const { spec } = sample;
  if (!isSupported(spec)) throw new Error(`Unsupported Data sample: ${sample.id}`);
  const { format, source, sourceKey, sourceColumns, sourceFields } = newProject(spec);
  const value: V1ProjectFile = {
    format,
    version: 1,
    spec,
    source,
    sourceKey,
    sourceColumns,
    sourceFields,
    preparation: {},
  };
  return { name: `${sample.id} sample`, value };
});

it.each([...v1Fixtures.map(({ name, value }) => ({ name: `${name} fixture`, value })), ...samples])(
  'preserves the $name through migration',
  ({ value }) => {
    const migrated = migrateV1(structuredClone(value)).spec;
    const before = chartOf(value.spec);
    if (!before) {
      // Only charts receive annotation ids during migration.
      expect(migrated).toStrictEqual(value.spec);
      return;
    }

    const after = chartOf(migrated);
    if (!after) throw new Error('Migration did not return a chart');
    // Annotation ids are SVG attributes that do not change the drawing.
    expect(renderStaticSVG(after, RENDER).replace(ANNOTATION_ID_ATTRIBUTE, '')).toBe(
      renderStaticSVG(before, RENDER).replace(ANNOTATION_ID_ATTRIBUTE, ''),
    );
  },
);
