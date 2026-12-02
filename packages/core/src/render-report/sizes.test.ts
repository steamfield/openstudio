import { expect, test } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newChartFromText } from '../new-chart';
import { newProject } from '../project';
import { reportSizes } from './sizes';

test('checks authored chart dimensions then Phone without changing the project', () => {
  const project = newProject({ ...revenueSpec, width: 640, height: 360 });
  const before = structuredClone(project);
  expect(reportSizes(project)).toEqual([
    { id: 'chart', width: 640, height: 360 },
    { id: 'phone', width: 320, height: 400 },
  ]);
  expect(project).toEqual(before);
});

test('fills missing dimensions for a chart and table', () => {
  expect(reportSizes(newProject(revenueSpec))).toEqual([
    { id: 'chart', width: 768, height: 480 },
    { id: 'phone', width: 320, height: 400 },
  ]);
  expect(reportSizes(newChartFromText('region,value\nNorth,12'))).toEqual([
    { id: 'chart', width: 768, height: 480 },
    { id: 'phone', width: 320, height: 400 },
  ]);
});
