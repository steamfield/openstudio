import { resolveTheme } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { themeFamilies } from '@openstudio/core/theme/files';
import { Field, NumberField, Section, Select, type SelectOption } from '../../ui';
import { fontFamilyError, uploadedStack } from './FontUpload';
import { TypographyTitle } from './TypographyTitle';
import type { ThemeSectionProps } from './types';

export function TypographySection({
  theme,
  disabled,
  onChange,
  children,
}: ThemeSectionProps & { children: React.ReactNode }) {
  const resolved = resolveTheme(theme.config);
  const options: SelectOption<string>[] = [
    { value: BUILT_IN_THEMES[0].config.fonts?.family ?? '', label: 'Inter' },
    { value: BUILT_IN_THEMES[1].config.fonts?.family ?? '', label: 'Source Serif 4' },
    ...Array.from(
      new Set(theme.fonts.map((font) => font.family).filter((family) => !fontFamilyError(family))),
    ).map((family) => ({
      value: uploadedStack(family),
      label: family,
    })),
  ];
  if (!options.some((option) => option.value === resolved.fonts.family))
    options.push({
      value: resolved.fonts.family,
      label:
        themeFamilies({ fonts: { family: resolved.fonts.family } })[0] ??
        resolved.fonts.family.split(',')[0].trim(),
      isDisabled: true,
    });
  function changeText(
    key: 'title' | 'subtitle' | 'source',
    mirror: 'title' | 'subtitle' | 'small',
    property: 'fontSize' | 'fontWeight',
    value: number,
  ) {
    const config = theme.config;
    const next = { ...config.chrome?.[key], [property]: value };
    onChange({
      ...theme,
      config: {
        ...config,
        chrome: {
          ...config.chrome,
          [key]: next,
          ...(key === 'source' ? { footer: { ...config.chrome?.footer, [property]: value } } : {}),
        },
        ...(property === 'fontSize'
          ? { fonts: { ...config.fonts, sizes: { ...config.fonts?.sizes, [mirror]: value } } }
          : {}),
      },
    });
  }
  return (
    <Section
      title="Typography"
      meta={options.find((option) => option.value === resolved.fonts.family)?.label}
    >
      <Field label="Font">
        <Select
          label="Font"
          options={options}
          value={resolved.fonts.family}
          isDisabled={disabled}
          onChange={(family) =>
            onChange({
              ...theme,
              config: { ...theme.config, fonts: { ...theme.config.fonts, family } },
            })
          }
        />
      </Field>
      <TypographyTitle theme={theme} disabled={disabled} onChange={onChange} />
      {children}
      {(
        [
          ['Title', 'title', 'title'],
          ['Description', 'subtitle', 'subtitle'],
          ['Notes and source', 'source', 'small'],
        ] as const
      ).map(([label, key, mirror]) => (
        <Field key={key} label={label} layout="stack">
          <NumberField
            label={`${label} size`}
            value={resolved.chrome[key].fontSize}
            unit="px"
            minValue={1}
            maxValue={200}
            isRequired
            isDisabled={disabled}
            onChange={(value) => {
              if (value !== null) changeText(key, mirror, 'fontSize', value);
            }}
          />
          <Select
            label={`${label} weight`}
            value={String(resolved.chrome[key].fontWeight)}
            options={Array.from({ length: 9 }, (_, i) => ({
              value: String((i + 1) * 100),
              label: [
                'Thin',
                'Extra light',
                'Light',
                'Regular',
                'Medium',
                'Semibold',
                'Bold',
                'Extra bold',
                'Black',
              ][i],
            }))}
            isDisabled={disabled}
            onChange={(value) => changeText(key, mirror, 'fontWeight', Number(value))}
          />
        </Field>
      ))}
      <Field label="Axis labels">
        <NumberField
          label="Axis labels size"
          value={resolved.fonts.sizes.axisTick}
          unit="px"
          minValue={1}
          maxValue={200}
          isRequired
          isDisabled={disabled}
          onChange={(value) => {
            if (value !== null)
              onChange({
                ...theme,
                config: {
                  ...theme.config,
                  fonts: {
                    ...theme.config.fonts,
                    sizes: { ...theme.config.fonts?.sizes, axisTick: value },
                  },
                },
              });
          }}
        />
      </Field>
    </Section>
  );
}
