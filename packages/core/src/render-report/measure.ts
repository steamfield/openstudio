import { resolveTheme } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../spec-kind';
import type { MeasureText } from './report';

/** OpenChart omits the family argument for body text; restore the authored stack. */
export function measureFor(spec: SupportedSpec, measure: MeasureText): MeasureText {
  const family = resolveTheme(spec.theme).fonts.family;
  return (text, size, weight, requested, ...options) =>
    measure(text, size, weight, requested ?? family, ...options);
}
