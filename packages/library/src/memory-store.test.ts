import { describe, expect, it } from 'vitest';
import { describeChartStore } from '../test/describe-chart-store';
import { createMemoryStore } from './memory-store';

describeChartStore({ describe, it, expect }, createMemoryStore, 'caller-meta');

it('reserves the derived metadata variant for phase 2', () => {
  expect(() =>
    describeChartStore({ describe, it, expect }, createMemoryStore, 'derived-meta'),
  ).toThrow('derived-meta cases land in phase 2');
});
