import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { importDelimited } from './document';
import { newChartFromText, tableProject } from './new-chart';
import { newProject, serializeProject } from './project';
import { builtInTheme, CLARITY_SNAPSHOT } from './theme/built-in';
import { chartTheme } from './theme/chart-theme';

const csv = 'year,revenue\n2024,120\n2025,150';
const broadsheet = builtInTheme('broadsheet');
if (!broadsheet) throw new Error('Missing Broadsheet');

describe('themes at chart creation', () => {
  it('applies Broadsheet to imported rows and pasted CSV', () => {
    for (const table of [
      tableProject(importDelimited(csv), broadsheet),
      newChartFromText(csv, broadsheet),
    ]) {
      expect(table.spec.theme).toEqual(broadsheet.config);
      expect(table.theme).toEqual({ ref: { id: 'broadsheet', name: 'Broadsheet' } });
      expect(table.spec.watermark).toBe(true);
    }
  });

  it('keeps Clarity when no default is supplied', () => {
    for (const project of [tableProject(importDelimited(csv)), newChartFromText(csv)]) {
      expect(project.spec.theme).toEqual(CLARITY_SNAPSHOT);
      expect(chartTheme(project)).toEqual({ ref: { id: 'clarity', name: 'Clarity' } });
    }
  });

  it('preserves a pasted spec or project’s own theme instead of applying the default', () => {
    const spec = { ...revenueSpec, theme: { fonts: { family: 'Georgia' } } };
    const project = {
      ...newProject(spec),
      theme: { ref: { id: 'pasted', name: 'Pasted' }, darkMode: 'auto' },
    };
    expect(newChartFromText(JSON.stringify(spec), broadsheet)).toEqual(newProject(spec));
    expect(newChartFromText(serializeProject(project), broadsheet)).toEqual(project);
  });
});
