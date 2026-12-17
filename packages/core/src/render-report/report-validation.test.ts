/** Render report: validation and compile failures, phone dimensions, annotations and mutation. */
import { type ChartSpec, wrapText } from '@opendata-ai/openchart-core';
import { compileChart, diagnoseChart, validateSpec } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject } from '../project';
import { renderReport } from './report';
import { sample, sizes } from './report.test-support';
import { reportSizes } from './sizes';

it('flags the formatted starter title at both sizes without treating a similar headline as unfinished', () => {
  const spec = {
    ...structuredClone(revenueSpec),
    chrome: { title: { text: 'What does your data show?' } },
  };
  const warning = {
    code: 'title.starter',
    severity: 'warning',
    path: '/chrome/title',
    message: 'Readers will see the starter title “What does your data show?”',
  };
  expect(renderReport(newProject(spec), sizes).sizes.map((view) => view.checks)).toEqual([
    [warning],
    [warning],
  ]);
  spec.chrome.title.text = 'What does your data show? A recovery';
  expect(renderReport(newProject(spec), sizes).sizes.map((view) => view.checks)).toEqual([[], []]);
});

it('returns validation problems for an invalid chart rather than throwing', () => {
  const spec = {
    ...structuredClone(revenueSpec),
    encoding: { ...revenueSpec.encoding, x: { field: 'missing', type: 'quantitative' } },
  } as ChartSpec;
  const problems = validateSpec(spec).errors.map(({ message }) => message);
  expect(problems).toHaveLength(2);
  const report = renderReport(newProject(spec), sizes);
  expect(report.failure?.message).toBeTruthy();
  expect(report.failure?.problems).toEqual(problems);
  expect(report.sizes).toEqual([]);
});

it('reports a compile error even when validation accepts the map', () => {
  const spec = sample('map');
  if (!('type' in spec) || spec.type !== 'map') throw new Error('Map sample missing');
  spec.geo.features = {
    type: 'Topology',
    objects: {
      countries: {
        type: 'GeometryCollection',
        geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
      },
    },
    arcs: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  };
  spec.geo.objectKey = 'missing';
  expect(validateSpec(spec).errors).toEqual([]);
  const report = renderReport(newProject(spec), sizes);
  expect(report.failure).toEqual({
    message: 'Geographic object "missing" is missing from the topology.',
    problems: [],
  });
  expect(report.sizes).toEqual([]);
});

it('diagnoses each layout separately when a note is hidden on the phone', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ type: 'text', x: 'not-a-date', y: 200, text: 'Outside', responsive: 'hide' }],
  };
  const layouts = sizes.map((size) => compileChart(structuredClone(spec), size));
  const expected = layouts.map((layout) =>
    diagnoseChart(spec, layout).map(({ code, severity, message, path }) => ({
      code,
      severity,
      message,
      path,
    })),
  );
  expect(expected.map((checks) => checks.map(({ code }) => code))).toEqual([
    ['annotations.unplaced'],
    [],
  ]);
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ checks }) =>
      checks.map(({ code, severity, message, path }) => ({ code, severity, message, path })),
    ),
  ).toEqual(expected);
});

it('uses the requested phone dimensions even when the spec has authored dimensions', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    width: 768,
    height: 480,
    chrome: { title: 'A title that wraps on a narrow phone screen' },
  };
  const phone = sizes[1];
  const title = compileChart(
    { ...structuredClone(spec), width: phone.width, height: phone.height },
    phone,
  ).chrome.title;
  if (!title) throw new Error('Title missing from phone layout');
  const lines = wrapText(
    title.text,
    title.style.fontSize,
    title.style.fontWeight,
    title.maxWidth,
    undefined,
    title.style.fontFamily,
  ).length;
  expect(lines).toBe(2);
  const report = renderReport(newProject(spec), sizes);
  expect(report.sizes[1]?.chrome.find((item) => item.part === 'title')?.lines).toBe(lines);
});

it('reports validation failure for a chart with no rows', () => {
  const project = newProject({ ...structuredClone(revenueSpec), data: [] });
  const problems = validateSpec(project.spec).errors.map(({ message }) => message);
  expect(problems).toEqual(['Spec error: "data" must be a non-empty array']);
  const report = renderReport(project, sizes);
  expect(report.failure).toEqual({ message: problems[0], problems });
  expect(report.sizes).toEqual([]);
});

it('identifies an annotation without text by index', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ type: 'refline', y: 300 }],
  };
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ annotations }) => annotations.map(({ index, text }) => ({ index, text }))),
  ).toEqual([[{ index: 0, text: 'refline' }], [{ index: 0, text: 'refline' }]]);
});

it('reports placed annotation boxes and unplaced notes in spec order', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [
      { type: 'text', x: '2020-01-01', y: 200, text: 'Placed' },
      { type: 'text', x: 'not-a-date', y: 200, text: 'Outside' },
    ],
  };
  const layouts = sizes.map((size) => compileChart(structuredClone(spec), size));
  expect(layouts.map((layout) => layout.unplacedAnnotations)).toEqual([[1], [1]]);
  const report = renderReport(newProject(spec), sizes);
  expect(
    report.sizes.map(({ annotations }) =>
      annotations.map(({ index, text, drawn }) => ({ index, text, drawn })),
    ),
  ).toEqual(
    layouts.map((layout) => [
      { index: 0, text: 'Placed', drawn: layout.annotations[0].bounds },
      { index: 1, text: 'Outside', drawn: null },
    ]),
  );
  for (const size of report.sizes) expect(size.annotations[1].reason).toBeTruthy();
});

it('does not mutate the input project while compiling', () => {
  const project = newProject(structuredClone(revenueSpec));
  const before = structuredClone(project);
  const report = renderReport(project, reportSizes(project));
  expect(report.sizes.map(({ size }) => size)).toEqual(sizes);
  expect(project).toEqual(before);
});

it('marks missing theme fonts as estimated when no measurer is available', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    theme: { fonts: { family: 'Unavailable Test Font' } },
  };
  const report = renderReport(newProject(spec), sizes);
  expect(report.estimated).toBe(true);
  expect(Array.isArray(report.fallbackFonts)).toBe(true);
  expect(report.sizes.map(({ size }) => size)).toEqual(sizes);
});
