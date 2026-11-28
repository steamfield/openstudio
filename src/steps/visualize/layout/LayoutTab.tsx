import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { AttributionField, MotionField } from '../../../Inspector';
import { chartOf } from '../../spec';

/**
 * Lane e. The Layout tab, as the Layout mock limited to existing controls.
 *
 * Contract:
 * - Section "Appearance", for charts only: Select "Motion" over `MOTION_OPTIONS`
 *   (`motionValue` / `withMotion`).
 * - Section "Footer": Switch "Include OpenChart attribution" (`watermark`).
 * Edits go to `change`.
 *
 * Interim: the legacy MotionField and AttributionField inside `data-legacy`.
 */

/** The Layout tab. */
export function LayoutTab(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        {chart && <MotionField chart={chart} onChange={change} />}
        <AttributionField spec={spec} onChange={change} />
      </div>
    </div>
  );
}
