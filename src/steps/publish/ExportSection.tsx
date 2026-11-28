import type { JSX } from 'react';

/**
 * Lane f. Section "Export". Ports PublishStep's export controls.
 *
 * Contract: Segmented "Export format" over `exportFormatOptions(isTable)`, valued
 * from `exportFormat` and dispatching `exportFormatChanged`; then the primary
 * Button "Export" (or "Exporting…", disabled, while `state.exporting`), which
 * calls `exportAs()`.
 */

/** The export section. */
export function ExportSection(): JSX.Element {
  return <div data-stub="ExportSection" />;
}
