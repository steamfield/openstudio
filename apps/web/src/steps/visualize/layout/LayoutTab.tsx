import { chartOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select, Switch } from '../../../ui';
import { MOTION_OPTIONS, motionValue } from './motion';

/**
 * The Layout tab, as the Layout mock limited to existing controls: Section
 * "Appearance" (Motion, charts only) and Section "Footer" (the attribution
 * Switch). Edits go through Layout operations.
 */

/** The Layout tab. */
export function LayoutTab(): JSX.Element {
  const { spec, apply } = useEditor();
  const chart = chartOf(spec);
  return (
    <div>
      {chart && (
        <Section title="Appearance">
          <Field label="Motion">
            <Select
              label="Motion"
              options={MOTION_OPTIONS}
              value={motionValue(chart)}
              onChange={(choice) => apply({ name: 'layout.setMotion', input: { choice } })}
            />
          </Field>
        </Section>
      )}
      <Section title="Footer">
        <Switch
          label="Include OpenChart attribution"
          value={spec.watermark === true}
          onChange={(watermark) => apply({ name: 'layout.setWatermark', input: { watermark } })}
        />
      </Section>
    </div>
  );
}
