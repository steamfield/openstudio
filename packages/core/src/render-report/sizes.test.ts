import { expect, test } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { renderReport } from './report';
import { reportSizes } from './sizes';

test('checks authored chart dimensions then Phone without changing the project', () => {
  const project = newProject({ ...revenueSpec, width: 640, height: 360 });
  const before = structuredClone(project);
  expect(reportSizes(project)).toEqual([
    { id: 'chart', width: 640, height: 360 },
    { id: 'phone', width: 320, height: 360 },
  ]);
  expect(project).toEqual(before);
});

test('fills missing dimensions for a chart and table', () => {
  expect(reportSizes(newProject(revenueSpec))).toEqual([
    { id: 'chart', width: 768, height: 480 },
    { id: 'phone', width: 320, height: 400 },
  ]);
  expect(reportSizes(pastedProject(dataTable([{ region: 'North', value: '12' }])))).toEqual([
    { id: 'chart', width: 768, height: 480 },
    { id: 'phone', width: 320, height: 400 },
  ]);
});

test('a chart without a width takes the given one, and one with a width keeps it', () => {
  expect(reportSizes(newProject(revenueSpec), 680)).toEqual([
    { id: 'chart', width: 680, height: 480 },
    { id: 'phone', width: 320, height: 400 },
  ]);
  expect(reportSizes(newProject({ ...revenueSpec, width: 640 }), 680)[0].width).toBe(640);
});

test('the phone render report draws charts and maps at their saved height', () => {
  for (const original of [newProject(revenueSpec), choroplethProject()]) {
    const project = { ...original, spec: { ...original.spec, height: 600 } };
    const expected = [
      { id: 'chart' as const, width: 768, height: 600 },
      { id: 'phone' as const, width: 320, height: 600 },
    ];
    expect(reportSizes(project)).toEqual(expected);
    const report = renderReport(project, reportSizes(project));
    expect(report.failure).toBeUndefined();
    expect(report).toEqual(renderReport(project, expected));
  }
});
