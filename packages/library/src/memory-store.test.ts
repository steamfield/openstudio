import { describe, expect, it } from 'vitest';
import { describeChartStore } from '../test/describe-chart-store';
import { createMemoryStore } from './memory-store';

describeChartStore({ describe, it, expect }, createMemoryStore, 'caller-meta');
