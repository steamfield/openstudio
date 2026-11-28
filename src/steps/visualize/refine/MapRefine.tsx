import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { MapControls } from '../../../TableMapControls';

/**
 * Lane d. Refine for maps: Section "Map data & appearance". Ports
 * TableMapControls.tsx:156-301.
 *
 * Contract, in order: the help copy (:175-178); Select "Place identifier";
 * DraftTextField "Feature identifier" (trimmed, ignored when empty); Select "Map
 * measure"; for a quantitative measure NumberFormatSelect "Number format" and
 * Select "Map palette" (`MAP_PALETTE_OPTIONS`; NONE clears the scheme, and any
 * choice clears the range); Checkbox "Allow reader zoom & pan"; then
 * `<section aria-label="Join report">` from a `useMemo` over `joinReport(spec)`,
 * saying "N data rows · M geographic shapes", each warning, or "Every data key
 * matched a feature.", or the error.
 *
 * Interim: the legacy MapControls inside `data-legacy`.
 */

/** Props for {@link MapRefine}. */
export interface MapRefineProps {
  /** The map being refined. */
  spec: GeoMapSpec;
  /** Commits the edited map as one undoable change. */
  onChange(spec: GeoMapSpec): void;
}

/** The map Refine body. */
export function MapRefine({ spec, onChange }: MapRefineProps): JSX.Element {
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        <MapControls spec={spec} onChange={onChange} />
      </div>
    </div>
  );
}
