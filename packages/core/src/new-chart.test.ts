import { validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it, vi } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { importDelimited } from './document';
import { newChartFromText, pendingTableProject, tableProject } from './new-chart';
import { newProject, parseProject, serializeProject } from './project';
import { builtInTheme, CLARITY_SNAPSHOT } from './theme/built-in';
import { chartTheme, withTheme } from './theme/chart-theme';

const csv = 'year,revenue\n2024,120\n2025,150';
const broadsheet = builtInTheme('broadsheet');
if (!broadsheet) throw new Error('Missing Broadsheet');

describe('themes at chart creation', () => {
  it('applies Broadsheet to imported rows and pasted CSV', () => {
    const imported = importDelimited(csv);
    expect(tableProject(imported, broadsheet)).toEqual(
      withTheme(tableProject(imported), broadsheet),
    );
    const random = vi.spyOn(crypto, 'randomUUID');
    try {
      random
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000002');
      expect(newChartFromText(csv, broadsheet)).toEqual(
        withTheme(newChartFromText(csv), broadsheet),
      );
    } finally {
      random.mockRestore();
    }
  });

  it('keeps Clarity when no default is supplied', () => {
    for (const project of [tableProject(importDelimited(csv)), newChartFromText(csv)]) {
      expect(project.spec.theme).toEqual(CLARITY_SNAPSHOT);
      expect(project.spec.watermark).toBe(true);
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

describe('the placeholder chart a find-data search starts', () => {
  it('is a titled table with one identity-only row that saves, reopens and validates', () => {
    const project = pendingTableProject('HUD Fair Market Rents', broadsheet);

    expect(validateSpec(project.spec).errors).toEqual([]);
    expect(parseProject(serializeProject(project))).toEqual(project);
    expect(project.spec).toMatchObject({
      type: 'table',
      chrome: { title: 'HUD Fair Market Rents' },
      data: [{ _rowId: expect.any(String) }],
      columns: [],
    });
    expect(project.spec.data).toEqual([{ _rowId: expect.any(String) }]);
    expect(chartTheme(project)).toEqual({ ref: { id: 'broadsheet', name: 'Broadsheet' } });
  });
});
