import { describe, expect, it } from 'vitest';
import { describeChartStore } from '../test/describe-chart-store';
import { describeProjectStore } from '../test/describe-project-store';
import { createMemoryStore } from './memory-store';

describeChartStore({ describe, it, expect }, createMemoryStore, 'caller-meta');

describeProjectStore({ describe, it, expect }, createMemoryStore);
