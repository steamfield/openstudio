/** A chart waits for data only while it is a table with no source field besides its identity. */
import { describe, expect, it } from 'vitest';
import { run } from '../test/fixtures/operation-assertions';
import { chartProject } from '../test/generate/charts';
import { pastedProject } from '../test/generate/projects';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { pendingTableProject } from './new-chart';
import { isPendingData } from './pending-data';
import { replacedSource } from './replace-source';

const table = dataTable([
  { State: 'Illinois', Rent: '1200' },
  { State: 'Iowa', Rent: '900' },
]);

describe('isPendingData', () => {
  it('is true for the identity-only table a find-data request starts', () => {
    expect(isPendingData(pendingTableProject('HUD Fair Market Rents'))).toBe(true);
  });

  it('is false once the first OpenData import fills the pending table', () => {
    const pending = pendingTableProject('HUD Fair Market Rents');
    const filled = run(pending, 'data.importOpenData', {
      imported: importDelimited(table.csv),
      mapping: {},
      origin: {
        kind: 'opendata',
        title: 'Rent by state',
        datasets: ['hud/fair-market-rents'],
        sql: 'SELECT State, Rent FROM "hud/fair-market-rents"',
        params: [],
        retrievedAt: '2026-12-02T09:30:00Z',
        url: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
      },
      credit: { text: 'HUD', href: 'https://tryopendata.ai/datasets/hud/fair-market-rents' },
    });
    if (!filled.ok) throw new Error(filled.message);
    expect(isPendingData(filled.project)).toBe(false);
  });

  it('is false for a filtered table, whose source keeps its fields', () => {
    const filtered = run(pastedProject(table), 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'State', op: 'equals', value: 'Iowa' }],
    });
    if (!filtered.ok) throw new Error(filtered.message);
    expect(isPendingData(filtered.project)).toBe(false);
  });

  it('keeps a refreshed table with zero matching rows distinct from a first import', () => {
    const filtered = run(pastedProject(table), 'recipe.setFilter', {
      match: 'all',
      conditions: [{ column: 'State', op: 'equals', value: 'Iowa' }],
    });
    if (!filtered.ok) throw new Error(filtered.message);
    // Inspect the candidate before operation validation refuses an empty drawing.
    const { project } = replacedSource(
      filtered.project,
      importDelimited('State,Rent\nOhio,950'),
      {},
    );
    expect(project.spec.data).toEqual([]);
    expect(isPendingData(project)).toBe(false);
  });

  it('is false for a chart whose source holds only identities, because only a table waits', () => {
    const pending = pendingTableProject('Rent');
    const bar = chartProject('bar');
    expect(isPendingData({ ...bar, source: pending.source, sourceKey: pending.sourceKey })).toBe(
      false,
    );
  });
});
