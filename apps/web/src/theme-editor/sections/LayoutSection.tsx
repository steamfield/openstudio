import { resolveTheme } from '@opendata-ai/openchart-core';
import { Field, NumberField, Section } from '../../ui';
import type { ThemeSectionProps } from './types';
export function LayoutSection({ theme, disabled, onChange }: ThemeSectionProps) {
  const spacing = resolveTheme(theme.config).spacing;
  return (
    <Section title="Layout" meta={`${spacing.chromeToChart} and ${spacing.chartToFooter} px`}>
      {(
        [
          ['Header and chart', 'chromeToChart', 'Space between header and chart'],
          ['Chart and footer', 'chartToFooter', 'Space between chart and footer'],
        ] as const
      ).map(([label, key, accessible]) => (
        <Field label={label} key={key}>
          <NumberField
            label={accessible}
            value={spacing[key]}
            unit="px"
            isRequired
            minValue={0}
            maxValue={200}
            isDisabled={disabled}
            onChange={(value) => {
              if (value !== null)
                onChange({
                  ...theme,
                  config: { ...theme.config, spacing: { ...theme.config.spacing, [key]: value } },
                });
            }}
          />
        </Field>
      ))}
    </Section>
  );
}
