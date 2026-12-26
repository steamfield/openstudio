/** Runs the shared derived-metadata storage contract over the attributed file store. */
import { describe, expect, it } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { describeProjectStore } from '@openstudio/library/test/describe-project-store';
import type { ChartMeta } from '@openstudio/library/types';
import { fixture } from './fixture';

const attribution: Pick<ChartMeta, 'createdBy' | 'updatedBy'> = {};

describeProjectStore({ describe, it, expect }, async () => {
  const now = () => 1000;
  const f = await fixture();
  const ada = { id: f.ada.id, name: f.ada.name };
  attribution.createdBy = ada;
  attribution.updatedBy = ada;
  Object.defineProperty(f.clock, 'time', { get: now });
  return f.attribution.storeFor(f.store, f.ada.id);
});
describeChartStore(
  { describe, expect, it },
  async ({ now }) => {
    const f = await fixture();
    const ada = { id: f.ada.id, name: f.ada.name };
    attribution.createdBy = ada;
    attribution.updatedBy = ada;
    Object.defineProperty(f.clock, 'time', { get: now });
    return f.attribution.storeFor(f.store, f.ada.id);
  },
  'derived-meta',
  { attribution },
);

it('a title set by one member is protected for both members', async () => {
  const f = await fixture();
  const ada = f.attribution.storeFor(f.store, f.ada.id);
  const bea = f.attribution.storeFor(f.store, f.bea.id);
  await ada.put(chartFixture(), { origin: { by: 'Agent', changes: [] } });
  await bea.put(chartFixture('chart-1', { title: 'Bea’s title' }));
  const known = {
    status: 'known' as const,
    parts: [{ part: 'title' as const, at: 1000, revision: 2 }],
  };
  expect([await ada.personParts?.('chart-1'), await bea.personParts?.('chart-1')]).toEqual([
    known,
    known,
  ]);
});
