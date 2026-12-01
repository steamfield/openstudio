import { matchLocale, SUPPORTED_LOCALES } from '@opendata-ai/openchart-core';
import { LOCALE_NAMES } from '@openstudio/core/theme/locales';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section, Select } from '../../../ui';

const THEME_DEFAULT = 'theme-default';

/** Output formatting, with a per-chart locale or the theme's default. */
export function OutputSection(): JSX.Element {
  const { spec, apply } = useEditor();
  const themeLocale = spec.theme?.locale;
  const defaultLocale = matchLocale(themeLocale ?? '') ?? 'en-US';
  return (
    <Section title="Output">
      <Field label="Output locale" layout="stack">
        <Select
          label="Output locale"
          options={[
            { value: THEME_DEFAULT, label: `Theme default (${LOCALE_NAMES[defaultLocale]})` },
            ...SUPPORTED_LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] })),
          ]}
          value={spec.locale === undefined ? THEME_DEFAULT : (matchLocale(spec.locale) ?? 'en-US')}
          onChange={(value) =>
            apply({
              name: 'theme.setLocale',
              input: { locale: value === THEME_DEFAULT ? null : value },
            })
          }
        />
      </Field>
    </Section>
  );
}
