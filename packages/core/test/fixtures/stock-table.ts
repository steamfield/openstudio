/** The authored sample pins column labels, hidden fields and rich table formats. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { referencePatterns } from '../../samples/patterns';

export function stockTable(): TableSpec {
  const spec = referencePatterns.find(({ id }) => id === 'table')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'table')
    throw new Error('The stock table sample is missing from the reference patterns.');
  return spec;
}
