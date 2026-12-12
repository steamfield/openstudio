/**
 * Column operations against a matched map's place column: a rename follows into
 * `geography.match.columns` so every key survives, and delete and hide refuse the column the map
 * matches places on instead of leaving every place unmatched.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { choroplethProject, LOADED_SETS } from '../../test/fixtures/map-geographies';
import { applyOperation } from '../operations/apply';
import type { OperationName, OperationResult } from '../operations/types';
import type { StudioProject } from '../project';

function run(project: StudioProject, name: OperationName, input: unknown): OperationResult {
  return applyOperation(
    project,
    { name, input },
    { now: () => 0, newId: () => 'id', geography: LOADED_SETS },
  );
}

function regionKeys(project: StudioProject): unknown[] {
  return (project.spec.data as DataRow[]).map((row) => row['Region id']);
}

const REFUSAL = {
  ok: false,
  reason: 'refused',
  message: 'The map uses State to match places. Choose another place column in Visualize first.',
};

describe('column operations on a matched map', () => {
  it('a rename of the place column keeps every key and renames the match column', () => {
    const before = choroplethProject();
    const keys = regionKeys(before);
    expect(keys).toEqual(['01', '06', '13', '48', null, null]);

    const result = run(before, 'data.renameColumn', { column: 'State', name: 'Place' });

    expect(result).toMatchObject({ ok: true, label: 'Rename State to Place' });
    if (!result.ok) return;
    expect(result.project.geography).toEqual({
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['Place'] },
    });
    expect(regionKeys(result.project)).toEqual(keys);
  });

  it('deleting the place column is refused and the project is unchanged', () => {
    const before = choroplethProject();
    const snapshot = structuredClone(before);

    expect(run(before, 'data.deleteColumn', { column: 'State' })).toEqual(REFUSAL);
    expect(before).toEqual(snapshot);
  });

  it('hiding the place column is refused, and showing it still applies', () => {
    const before = choroplethProject();
    const snapshot = structuredClone(before);

    expect(run(before, 'data.setColumnHidden', { column: 'State', hidden: true })).toEqual(REFUSAL);
    expect(before).toEqual(snapshot);
    expect(run(before, 'data.setColumnHidden', { column: 'State', hidden: false })).toMatchObject({
      ok: true,
      label: 'Show State',
    });
  });
});
