import { type ChromeAlign, resolveTheme, type ThemeConfig } from '@opendata-ai/openchart-core';
import { Field, NumberField, Section, Segmented } from '../../ui';
import type { ThemeSectionProps } from './types';
export function LayoutSection({ theme, disabled, onChange }: ThemeSectionProps) {
  const spacing = resolveTheme(theme.config).spacing;
  return (
    <Section title="Layout" meta={`${spacing.chromeToChart} and ${spacing.chartToFooter} px`}>
      {(
        [
          ['Header alignment', ['eyebrow', 'title', 'subtitle']],
          ['Footer alignment', ['source', 'byline', 'footer']],
        ] as const
      ).map(([label, keys]) => {
        const aligns = keys.map((key) => theme.config.chrome?.[key]?.align ?? 'left');
        const shared = aligns.every((align) => align === aligns[0]) ? aligns[0] : null;
        return (
          <Field label={label} layout="stack" key={label}>
            <Segmented<ChromeAlign>
              label={label}
              value={shared}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Center' },
                { value: 'right', label: 'Right' },
              ]}
              isDisabled={disabled}
              onChange={(align) => {
                const chrome = { ...theme.config.chrome };
                for (const key of keys) {
                  const text = { ...chrome[key] };
                  if (align === 'left') delete text.align;
                  else text.align = align;
                  if (Object.keys(text).length) chrome[key] = text;
                  else delete chrome[key];
                }
                const config: ThemeConfig = { ...theme.config, chrome };
                if (!Object.keys(chrome).length) delete config.chrome;
                onChange({ ...theme, config });
              }}
            />
          </Field>
        );
      })}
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
