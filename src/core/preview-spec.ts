/** Temporary specs for check previews and suggestion field lists. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { visibleFields } from './composition';
import type { SupportedSpec } from './spec-kind';

/** Returns a spec for drawing a preview with its entrance animation disabled. */
export function staticPreviewSpec(spec: SupportedSpec): SupportedSpec {
  return { ...spec, animation: false };
}

/** Lists the fields available to suggestions from the already transformed rows. */
export function suggestionFields(spec: SupportedSpec, rows: DataRow[]): string[] {
  return visibleFields({ ...spec, data: rows });
}
