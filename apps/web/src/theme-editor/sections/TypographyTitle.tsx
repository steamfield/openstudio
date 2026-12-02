import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { themeFamilies } from '@openstudio/core/theme/files';
import { Field, Select, type SelectOption } from '../../ui';
import { fontFamilyError, uploadedStack } from './FontUpload';
import type { ThemeSectionProps } from './types';

export function TypographyTitle({ theme, disabled, onChange }: ThemeSectionProps) {
  const options: SelectOption<string>[] = [
    { value: '', label: 'Same as body' },
    { value: BUILT_IN_THEMES[0].config.fonts?.family ?? '', label: 'Inter' },
    { value: BUILT_IN_THEMES[1].config.fonts?.family ?? '', label: 'Source Serif 4' },
    ...Array.from(
      new Set(theme.fonts.map((font) => font.family).filter((family) => !fontFamilyError(family))),
    ).map((family) => ({
      value: uploadedStack(family),
      label: family,
    })),
  ];
  const value = theme.config.chrome?.title?.fontFamily ?? '';
  if (value && !options.some((option) => option.value === value))
    options.push({
      value,
      label: themeFamilies({ fonts: { family: value } })[0] ?? value.split(',')[0].trim(),
      isDisabled: true,
    });
  return (
    <Field label="Title font">
      <Select
        label="Title font"
        options={options}
        value={value}
        isDisabled={disabled}
        onChange={(family) => {
          const title = { ...theme.config.chrome?.title };
          if (family) title.fontFamily = family;
          else delete title.fontFamily;
          const chrome = { ...theme.config.chrome };
          if (Object.keys(title).length) chrome.title = title;
          else delete chrome.title;
          const config: ThemeConfig = { ...theme.config, chrome };
          if (!Object.keys(chrome).length) delete config.chrome;
          onChange({
            ...theme,
            config,
          });
        }}
      />
    </Field>
  );
}
