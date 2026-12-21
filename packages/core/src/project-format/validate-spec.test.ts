/** Opening specs saved before OpenChart 10: its documented safe repairs, and nothing more. */

import type { ChartSpec, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { thrownBy } from '../../test/fixtures/thrown-and-frozen';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { chartProject } from '../../test/generate/charts';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { ProjectFormatError } from '../errors';
import { applied, moveNote, notedChart, PORTRAIT } from '../operations/social-layout.test-support';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { chartOf, mapOf } from '../spec-kind';
import { parseEnvelope } from './parse';
import { validateProjectSpec } from './validate-spec';

/** The saved envelope of `project`, as plain JSON to edit. */
function savedJson(project: StudioProject): Record<string, unknown> {
  return JSON.parse(serializeProject(project));
}

/**
 * `spec` as OpenChart 9 accepted it: a `type: 'chart'` discriminator and the credit at the top
 * level instead of in `chrome.source`.
 */
function v9Chart(spec: ChartSpec): Record<string, unknown> {
  const { source, ...chrome } = spec.chrome ?? {};
  expect(typeof source).toBe('string');
  return { type: 'chart', ...structuredClone(spec), chrome, source };
}

function chartSpecOf(project: StudioProject): ChartSpec {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart project.');
  return chart;
}

const sequenced = (): StudioProject =>
  applyOk(monthlyRates(), 'sequence.set', { sequence: springSequence() }).project;
const sized = (): StudioProject => applied(notedChart(), [moveNote(PORTRAIT, 'note-1', 8, -16)]);

describe('a chart saved for OpenChart 9', () => {
  it.each([
    ['version 2', () => chartProject('column'), 2],
    ['version 4, with a sequence', sequenced, 4],
    ['version 5, with size layouts', sized, 5],
  ])('opens from a %s file with its credit and type repaired', (_name, make, version) => {
    const project = make();
    const saved = savedJson(project);
    expect(saved.version).toBe(version);
    const old = { ...saved, spec: v9Chart(chartSpecOf(project)) };
    const frozen = structuredClone(old);

    expect(parseProject(JSON.stringify(old))).toEqual(parseProject(serializeProject(project)));
    // Reading never edits what it was given, so the file on disk stays as it was.
    parseEnvelope(old);
    expect(old).toEqual(frozen);
  });

  it('opens from a version 1 file with its credit and type repaired', () => {
    const { value } = v1Fixture('line');
    const old = { ...structuredClone(value), spec: v9Chart(value.spec as ChartSpec) };
    expect(parseProject(JSON.stringify(old))).toEqual(parseEnvelope(value));
  });

  it('opens as a plain spec with its credit and type repaired', () => {
    const spec = chartSpecOf(chartProject('line'));
    expect(parseProject(JSON.stringify(v9Chart(spec)))).toEqual(parseProject(JSON.stringify(spec)));
  });

  it('keeps OpenChart 8 upgrades alongside the OpenChart 9 repairs', () => {
    const spec = chartSpecOf(chartProject('pie'));
    const theta = spec.encoding.theta;
    expect(theta).toBeDefined();
    const { theta: _, ...encoding } = spec.encoding;
    // OpenChart 8 read a pie's angle from y.
    const old = { ...v9Chart(spec), encoding: { ...encoding, y: theta } };
    const result = validateProjectSpec(old);
    expect(result).toEqual({ valid: true, errors: [], spec });
  });

  it.each([
    [
      'a credit in both places',
      (spec: ChartSpec) => ({ ...spec, source: 'Census Bureau' }),
      'Unknown field "source" at the top level',
    ],
    [
      'a credit on a layer',
      (spec: ChartSpec) => {
        const { data, ...rest } = spec;
        return { data, layer: [{ ...rest, source: 'Census Bureau' }] };
      },
      'Unknown field "source" at /layer/0',
    ],
    [
      'a misspelled field',
      (spec: ChartSpec) => ({ ...spec, chrome: { ...spec.chrome, subtitel: 'Since 2020' } }),
      'Unknown field "subtitel" at /chrome',
    ],
  ])('refuses %s instead of guessing or dropping it', (_name, edit, message) => {
    const project = chartProject('column');
    const old = { ...savedJson(project), spec: edit(chartSpecOf(project)) };
    const error = thrownBy(() => parseProject(JSON.stringify(old)));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as Error).message).toBe(message);
  });
});

describe('a map saved for OpenChart 9', () => {
  const { value } = v1Fixture('map');
  const base = mapOf(value.spec);
  if (!base) throw new Error('The map fixture is not a map.');
  const [first, second] = base.data.map((row) => String(row.id));

  /** The fixture map with a typed points layer and a flow between its first two regions. */
  const typed: GeoMapSpec = {
    ...structuredClone(base),
    points: {
      data: [{ city: 'Capital', lat: 10, lon: 20 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
    lines: {
      data: [{ from: first, to: second }],
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
    },
  };

  /** `typed` without the channel types OpenChart 9 did not require. */
  function untyped(): Record<string, unknown> {
    const map = structuredClone(typed);
    const loose = (channel?: { type?: string }) => {
      if (channel) delete channel.type;
    };
    loose(map.encoding.key);
    loose(map.points?.latitude);
    loose(map.points?.longitude);
    loose(map.lines?.feature);
    loose(map.lines?.feature2);
    return map as unknown as Record<string, unknown>;
  }

  it('opens as a plain spec with its join, place and flow types filled', () => {
    expect(parseProject(JSON.stringify(untyped()))).toEqual(parseProject(JSON.stringify(typed)));
  });

  it('opens from a version 2 file with its join, place and flow types filled', () => {
    const project = newProject(typed);
    const old = { ...savedJson(project), spec: untyped() };
    expect(parseProject(JSON.stringify(old))).toEqual(parseProject(serializeProject(project)));
  });

  it('opens from a version 1 file with its join type filled', () => {
    const spec = structuredClone(base) as unknown as { encoding: { key: { type?: string } } };
    delete spec.encoding.key.type;
    const old = { ...structuredClone(value), spec };
    expect(parseProject(JSON.stringify(old))).toEqual(parseEnvelope(value));
  });

  it('refuses an untyped color instead of guessing its type', () => {
    const spec = structuredClone(base) as unknown as { encoding: { color: { type?: string } } };
    delete spec.encoding.color.type;
    const error = thrownBy(() => parseProject(JSON.stringify(spec)));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as Error).message).toBe('Missing required field "type" at /encoding/color');
  });
});

it('opens a v9 split chart with the old duplicate scale only on its original color channel', () => {
  const project = monthlyRates();
  const spec = chartSpecOf(project);
  const color = {
    field: 'Region',
    type: 'nominal' as const,
    scale: { range: ['#334455', '#556677'] },
  };
  const facet = { field: 'Region', type: 'nominal' as const };
  const saved = {
    ...savedJson(project),
    spec: { ...spec, encoding: { ...spec.encoding, color, facet: structuredClone(color) } },
  };
  expect(parseEnvelope(saved).spec).toEqual({
    ...spec,
    encoding: { ...spec.encoding, color, facet },
  });
});

it('rejects a facet scale that is not a redundant copy', () => {
  const spec = chartSpecOf(monthlyRates());
  const facet = { ...spec.encoding.color, scale: { range: ['#334455', '#556677'] } };
  expect(() =>
    parseProject(JSON.stringify({ ...spec, encoding: { ...spec.encoding, facet } })),
  ).toThrow(new ProjectFormatError('Unknown field "scale" at /encoding/facet'));
});

it('uses engine defaults for a legacy empty series palette, retaining the other colors', () => {
  const spec = chartSpecOf(monthlyRates());
  const colors = { background: '#334455' };
  const old = { ...spec, theme: { colors: { ...colors, categorical: [] } } };
  expect(parseProject(JSON.stringify(old)).spec).toEqual(
    parseProject(JSON.stringify({ ...spec, theme: { colors } })).spec,
  );
});

it.each([
  [{ transform: [{}] }, 'Missing required field "filter" at /transform/0'],
  [
    { encoding: { ...chartSpecOf(monthlyRates()).encoding, note: 'draft' } },
    'Unknown field "note" at /encoding',
  ],
  [
    { layer: [{ mark: 'line', encoding: chartSpecOf(monthlyRates()).encoding }] },
    'Unknown field "fields" at the top level\nUnknown field "mark" at the top level',
  ],
])('refuses malformed chart settings before opening the editor: %j', (settings, reason) => {
  const spec = { ...monthlyRates().spec, ...settings };
  expect(() => parseProject(JSON.stringify(spec))).toThrow(new ProjectFormatError(reason));
});

it('opens a split v9 project after a later palette edit left a stale facet scale', () => {
  const project = monthlyRates();
  const spec = chartSpecOf(project);
  const color = { field: 'Region', type: 'nominal' as const, scale: {} };
  const facet = { field: 'Region', type: 'nominal' as const };
  const expected = { ...spec, encoding: { ...spec.encoding, color, facet } };
  const old = {
    ...savedJson(project),
    spec: {
      ...spec,
      encoding: { ...spec.encoding, color, facet: { ...facet, scale: { scheme: 'blue' } } },
    },
  };
  expect(parseEnvelope(old).spec).toEqual(expected);
});

it('does not discard an unrelated option on a saved facet', () => {
  const project = monthlyRates();
  const spec = chartSpecOf(project);
  const facet = { field: 'Region', type: 'nominal', scle: { scheme: 'blue' } };
  const old = { ...savedJson(project), spec: { ...spec, encoding: { ...spec.encoding, facet } } };
  expect(() => parseEnvelope(old)).toThrow(
    new ProjectFormatError('Unknown field "scle" at /encoding/facet'),
  );
});

it('restores the default palette for empty v9 shorthand without dropping fonts', () => {
  const spec = chartSpecOf(monthlyRates());
  const fonts = { family: 'Inter' };
  const old = { ...spec, theme: { colors: [], fonts } };
  expect(parseProject(JSON.stringify(old)).spec).toEqual(
    parseProject(JSON.stringify({ ...spec, theme: { fonts } })).spec,
  );
});

it('opens wrapped rows without writing inferred types or renderer defaults into the project', () => {
  const { data } = rates;
  const encoding = { x: { field: 'Year' }, y: { field: 'Rate' } };
  const spec = { mark: 'line', encoding, data };
  const wrapped = { ...spec, data: { values: data } };
  const project = parseProject(JSON.stringify(wrapped));
  expect({ spec: project.spec, source: project.source }).toEqual({ spec, source: data });
  expect(parseProject(serializeProject(project))).toEqual(project);
});
