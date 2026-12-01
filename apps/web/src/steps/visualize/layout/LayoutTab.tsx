import { chartOf } from '@openstudio/core/spec-kind';
import { DARK_MODE_NAMES, DARK_MODES, darkModeOf } from '@openstudio/core/theme/dark-mode';
import type { DarkModeSetting } from '@openstudio/core/theme/types';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Segmented, Select, Switch } from '../../../ui';
import { MOTION_OPTIONS, motionValue } from './motion';

/**
 * The Layout tab, as the Layout mock limited to existing controls: Section
 * "Appearance" (dark mode and chart motion) and Section "Footer" (the attribution
 * Switch). Edits go through Layout operations.
 */

/** The Layout tab. */
export function LayoutTab(): JSX.Element {
  const { spec, apply, state } = useEditor();
  const chart = chartOf(spec);
  return (
    <div>
      <Section title="Appearance">
        <Field label="Dark mode" layout="stack">
          <Segmented<DarkModeSetting>
            label="Dark mode"
            options={DARK_MODES.map((value) => ({ value, label: DARK_MODE_NAMES[value] }))}
            value={darkModeOf(state.history.present)}
            onChange={(mode) => apply({ name: 'theme.setDarkMode', input: { mode } })}
          />
        </Field>
        {chart && (
          <Field label="Motion">
            <Select
              label="Motion"
              options={MOTION_OPTIONS}
              value={motionValue(chart)}
              onChange={(choice) => apply({ name: 'layout.setMotion', input: { choice } })}
            />
          </Field>
        )}
      </Section>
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
