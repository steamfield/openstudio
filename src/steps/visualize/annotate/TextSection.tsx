import type { VizSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../Preview';
import { Field, Section } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';

/**
 * Section "Text": Title, Description, Notes and Source, each committing one edit
 * on blur and keeping the object form of a chrome value.
 */

type ChromeKey = 'title' | 'subtitle' | 'footer' | 'source';

const TEXT_FIELDS: readonly { key: ChromeKey; label: string; rows?: number }[] = [
  { key: 'title', label: 'Title' },
  { key: 'subtitle', label: 'Description', rows: 2 },
  { key: 'footer', label: 'Notes', rows: 2 },
  { key: 'source', label: 'Source' },
];

/** Props for {@link TextSection}. */
export interface TextSectionProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** Commits the edited chrome. */
  onChange(spec: VizSpec): void;
}

/** The text of chrome entry `key`, whether stored as a string or as an object. */
function chromeText(spec: SupportedSpec, key: ChromeKey): string {
  const value = spec.chrome?.[key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}

/** `spec` with chrome entry `key` set to `text`, keeping an object entry's other fields. */
function withChromeText(spec: SupportedSpec, key: ChromeKey, text: string): VizSpec {
  const current = spec.chrome?.[key];
  return {
    ...spec,
    chrome: {
      ...spec.chrome,
      [key]: typeof current === 'object' ? { ...current, text } : text,
    },
  };
}

/** The text section. */
export function TextSection({ spec, onChange }: TextSectionProps): JSX.Element {
  return (
    <Section title="Text">
      {TEXT_FIELDS.map(({ key, label, rows }) => (
        <Field key={key} label={label} layout={rows ? 'stack' : 'row'}>
          <DraftTextField
            label={label}
            rows={rows}
            value={chromeText(spec, key)}
            onCommit={(text) => onChange(withChromeText(spec, key, text))}
          />
        </Field>
      ))}
    </Section>
  );
}
