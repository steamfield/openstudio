import { chartOf } from '@openstudio/core/spec-kind';
import { DARK_MODE_NAMES, DARK_MODES, darkModeOf } from '@openstudio/core/theme/dark-mode';
import type { DarkModeSetting } from '@openstudio/core/theme/types';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { SequenceLauncher, useSequenceSupport } from '../../../editor/SequenceLauncher';
import { Field, Section, SectionMarkContext, Segmented, Select, Switch } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
import { MOTION_OPTIONS, motionValue } from './motion';
import { OutputSection } from './OutputSection';
import { ThemeSection } from './ThemeSection';

/**
 * Theme selection, appearance, output formatting, and footer branding.
 * Chart edits go through operations.
 */

/** The Layout tab. */
export function LayoutTab(): JSX.Element {
  const { spec, apply, state } = useEditor();
  const chart = chartOf(spec);
  const supported = useSequenceSupport();
  const sequenceReady = Boolean(state.history.present.sequence) || supported;
  const { section, mark } = useChangeMark();
  return (
    <div>
      <SectionMarkContext.Provider value={section === 'theme' ? mark : null}>
        <ThemeSection />
      </SectionMarkContext.Provider>
      <SectionMarkContext.Provider value={section === 'appearance' ? mark : null}>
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
                value={
                  state.history.present.sequence && chart.animation === undefined
                    ? 'default'
                    : motionValue(chart)
                }
                onChange={(choice) => apply({ name: 'layout.setMotion', input: { choice } })}
              />
            </Field>
          )}
          {chart && (
            <Field label="Sequence" layout={sequenceReady ? 'row' : 'stack'}>
              <SequenceLauncher />
            </Field>
          )}
        </Section>
      </SectionMarkContext.Provider>
      <SectionMarkContext.Provider value={section === 'output' ? mark : null}>
        <OutputSection />
      </SectionMarkContext.Provider>
      <SectionMarkContext.Provider value={section === 'footer' ? mark : null}>
        <Section title="Footer">
          {spec.theme?.logo && (
            <Switch
              label="Logo"
              value={spec.chrome?.logo !== false}
              onChange={(show) => apply({ name: 'layout.setLogo', input: { show } })}
            />
          )}
          <Switch
            label="Include OpenChart attribution"
            value={spec.watermark === true}
            onChange={(watermark) => apply({ name: 'layout.setWatermark', input: { watermark } })}
          />
        </Section>
      </SectionMarkContext.Provider>
    </div>
  );
}
