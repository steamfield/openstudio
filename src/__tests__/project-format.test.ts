import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { deriveChartType } from '../core/chart-type';
import { ProjectUpgradeError } from '../core/project-format/migrate-v1';
import { parseEnvelope } from '../core/project-format/parse';
import type { StudioProjectV2 } from '../core/project-format/types';
import { APP_VERSION, NewerProjectError } from '../core/project-format/version';
import { stepsFromPreparation } from '../core/recipe/legacy';
import { revenueSpec } from '../samples/patterns';
import { v1Fixture, v1Fixtures } from '../test/fixtures/v1-fixtures';

/** Reading any version of the envelope into version 2, and refusing what cannot be read. */

const line = v1Fixture('line').value;

/** A version 2 file with every reserved field filled and a key from a later 2.x build. */
const fullV2 = {
  format: 'openchart-studio',
  version: 2,
  writtenBy: '0.1.0',
  chartType: 'line',
  spec: line.spec,
  source: line.source,
  sourceKey: line.sourceKey,
  sourceFields: line.sourceFields,
  recipe: [],
  published: { columns: ['year', 'revenue'], getTheData: ['year'] },
  columns: { revenue: { format: '$,.0f', hidden: false } },
  theme: { id: 'newsroom', snapshot: { colors: ['#0f766e'] } },
  geography: { id: 'world-110m' },
  linkedSource: { url: 'https://example.org/data.csv', refreshedAt: 1 },
  story: [{ id: 'step-1', title: 'First' }],
  tables: { main: { rows: 12 } },
  laterBuildField: { kept: ['as', 'is'] },
};

/** `fullV2` with `key` set to `value`. */
function withField(key: string, value: unknown): unknown {
  return { ...structuredClone(fullV2), [key]: value };
}

/** The error `parseEnvelope(value)` throws; throws itself when the value is accepted. */
function refusal(value: unknown): Error {
  try {
    parseEnvelope(value);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('parseEnvelope accepted the value.');
}

describe('project format: version 1 files', () => {
  it.each(
    v1Fixtures.map((fixture) => [fixture.name, fixture] as const),
  )('reads the %s fixture as version 2', (_name, fixture) => {
    const project = parseEnvelope(fixture.value);
    expect(project).toMatchObject({
      format: 'openchart-studio',
      version: 2,
      writtenBy: APP_VERSION,
      source: fixture.value.source,
    });
    expect(project.spec).toEqual(fixture.value.spec);
    expect(project.recipe).toEqual(stepsFromPreparation(fixture.value.preparation));
    expect(project.chartType).toBe(deriveChartType(fixture.value.spec));
    expect(project).not.toHaveProperty('preparation');
  });

  it.each([
    [
      'summary',
      { summary: { groupby: [], field: 'revenue', op: 'sum' } },
      'the saved summary is invalid',
      'This project could not be upgraded: the saved summary is invalid. The original file is unchanged.',
    ],
    [
      'filter',
      { filter: { field: 7, value: 'Amazon' } },
      'the saved filter is invalid',
      'This project could not be upgraded: the saved filter is invalid. The original file is unchanged.',
    ],
  ])('refuses a malformed %s with the part that failed', (_name, preparation, part, message) => {
    const error = refusal({ ...line, preparation });
    expect(error).toBeInstanceOf(ProjectUpgradeError);
    expect(error.message).toBe(message);
    expect((error as ProjectUpgradeError).part).toBe(part);
  });

  it('derives custom for a donut', () => {
    const donut = {
      mark: 'arc',
      data: [
        { kind: 'a', value: 1 },
        { kind: 'b', value: 2 },
      ],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'kind', type: 'nominal' },
      },
    } as unknown as ChartSpec;
    const {
      sourceKey: _sourceKey,
      sourceFields: _sourceFields,
      sourceColumns: _sourceColumns,
      ...envelope
    } = line;
    const project = parseEnvelope({ ...envelope, spec: donut, source: donut.data });
    expect(project.chartType).toBe('custom');
  });
});

describe('project format: plain OpenChart specs', () => {
  it('wraps a plain spec as a new version 2 project with a derived chart type', () => {
    const project = parseEnvelope(structuredClone(revenueSpec));
    expect(project).toMatchObject({
      format: 'openchart-studio',
      version: 2,
      writtenBy: APP_VERSION,
      chartType: 'line',
      recipe: [],
      source: revenueSpec.data,
    });
    expect(project.spec).toEqual(revenueSpec);
  });

  it('gives each annotation without an id a stable one', () => {
    const annotated = {
      ...structuredClone(revenueSpec),
      annotations: [
        { type: 'text', x: '2021-01-01', y: 300, text: 'Peak' },
        { type: 'text', x: '2022-01-01', y: 400, text: 'Second', id: 'note-a' },
        { type: 'text', x: '2023-01-01', y: 500, text: 'Third' },
      ],
    } as ChartSpec;
    const spec = parseEnvelope(annotated).spec as ChartSpec;
    expect(spec.annotations?.map((annotation) => annotation.id)).toEqual([
      'annotation-1',
      'note-a',
      'annotation-3',
    ]);
  });
});

describe('project format: version 2 files', () => {
  it('round-trips unknown top-level keys and every reserved field byte for byte', () => {
    const text = JSON.stringify(fullV2);
    const project: StudioProjectV2 = parseEnvelope(JSON.parse(text));
    expect(JSON.stringify(project)).toBe(text);
  });

  it.each([
    ['theme', 'dark'],
    ['theme', null],
    ['theme', ['newsroom']],
    ['geography', 'world'],
    ['geography', []],
    ['linkedSource', null],
    ['linkedSource', 'https://example.org'],
    ['tables', []],
    ['columns', []],
    ['columns', { revenue: 'currency' }],
  ])('refuses a %s field of %j, naming it', (field, value) => {
    expect(refusal(withField(field, value)).message).toBe(
      `The project's "${field}" field must be an object.`,
    );
  });

  it.each([
    ['an object', { id: 'step-1' }],
    ['null', null],
    ['a list holding a non-object', [{ id: 'step-1' }, 'step-2']],
    ['a list holding a list', [[]]],
  ])('refuses a story that is %s, naming it', (_name, value) => {
    expect(refusal(withField('story', value)).message).toBe(
      `The project's "story" field must be a list of objects.`,
    );
  });
});

describe('project format: versions this build does not read', () => {
  it('refuses version 3 with the version that wrote it', () => {
    const error = refusal({ ...fullV2, version: 3, writtenBy: '0.4.0' });
    expect(error).toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe('Saved by OpenStudio 0.4.0. Update this install to open it.');
    expect((error as NewerProjectError).writtenBy).toBe('0.4.0');
  });

  it('refuses version 3 without a writer as a newer OpenStudio', () => {
    const { writtenBy: _omitted, ...unsigned } = fullV2;
    const error = refusal({ ...unsigned, version: 3 });
    expect(error).toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe('Saved by a newer OpenStudio. Update this install to open it.');
    expect((error as NewerProjectError).writtenBy).toBeUndefined();
  });

  it.each([
    ['missing', undefined, 'none'],
    ['the text "2"', '2', '"2"'],
    ['2.5', 2.5, '2.5'],
    ['0', 0, '0'],
    ['-1', -1, '-1'],
  ])('refuses a version that is %s, naming it', (_name, version, shown) => {
    const error = refusal({ ...fullV2, version });
    expect(error).not.toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe(`This Studio project version is not supported: ${shown}.`);
  });
});

describe('project format: build version', () => {
  it('writes the version package.json gives', () => {
    const manifest = JSON.parse(
      readFileSync(path.join(import.meta.dirname, '..', '..', 'package.json'), 'utf8'),
    );
    expect(APP_VERSION).toBe(manifest.version);
  });
});
