import type { JSX } from 'react';
import { chartOf } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select, Switch } from '../../../ui';
import { MOTION_OPTIONS, motionValue, withMotion } from './motion';

/**
 * The Layout tab, as the Layout mock limited to existing controls: Section
 * "Appearance" (Motion, charts only) and Section "Footer" (the attribution
 * Switch). Edits go to the editor's `change`.
 */

/** The Layout tab. */
export function LayoutTab(): JSX.Element {
  const { spec, change } = useEditor();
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
              onChange={(choice) => change(withMotion(chart, choice))}
            />
          </Field>
        </Section>
      )}
      <Section title="Footer">
        <Switch
          label="Include OpenChart attribution"
          value={spec.watermark === true}
          onChange={(watermark) => change({ ...spec, watermark })}
        />
      </Section>
    </div>
  );
}
