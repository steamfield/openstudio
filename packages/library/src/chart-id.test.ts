import { expect, it } from 'vitest';
import { isChartId } from './chart-id';

it('accepts letters, digits and hyphens up to 64 characters and refuses anything else', () => {
  const accepted = ['a', 'A-9', 'x'.repeat(64), 'k3Jd-90aZ'];
  const refused = [undefined, '', 'x'.repeat(65), 'a_b', 'a.b', '../a', 'a/b', 'a b', 'é'];
  expect(accepted.filter((id) => !isChartId(id))).toEqual([]);
  expect(refused.filter((id) => isChartId(id))).toEqual([]);
});
