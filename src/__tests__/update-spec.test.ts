import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyOperation } from '../core/operations/apply';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from '../core/project';
import { stepsFromPreparation } from '../core/recipe/legacy';
import { referencePatterns } from '../samples/patterns';

function summarizedTable(): StudioProject {
  const spec = referencePatterns.find((pattern) => pattern.id === 'table')!.spec;
  const project = newProject(structuredClone(spec));
  const [group, field] = Object.keys(project.source[0]);
  return prepareProject(
    project,
    stepsFromPreparation({ summary: { groupby: [group], field, op: 'count' } }),
  );
}

describe('updateSpec on a summarized table', () => {
  it('keeps derived columns out of sourceColumns so a renamed project reads back', () => {
    const result = applyOperation(
      summarizedTable(),
      { name: 'document.rename', input: { title: 'Jobs' } },
      { now: () => 0, newId: () => 'id' },
    );
    if (!result.ok) throw new Error(result.message);
    const sourceKeys = new Set(result.project.source.flatMap(Object.keys));
    expect(result.project.sourceColumns?.every((column) => sourceKeys.has(column.key))).toBe(true);
    expect(parseProject(serializeProject(result.project)).spec).toMatchObject({
      chrome: { title: 'Jobs' },
    });
  });

  it('keeps a source column edit made while summarized', () => {
    const project = summarizedTable();
    const spec = project.spec as TableSpec;
    const key = spec.columns.find((column) => column.key !== 'Row count')!.key;
    const next = updateSpec(project, {
      ...spec,
      columns: spec.columns.map((column) =>
        column.key === key ? { ...column, label: 'Renamed' } : column,
      ),
    });
    expect(next.sourceColumns?.find((column) => column.key === key)?.label).toBe('Renamed');
    expect(() => parseProject(serializeProject(next))).not.toThrow();
  });
});
