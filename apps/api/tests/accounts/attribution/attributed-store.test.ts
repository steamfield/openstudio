/** Runs the shared derived-metadata storage contract over the attributed file store. */
import { describe, expect, it } from 'bun:test';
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
