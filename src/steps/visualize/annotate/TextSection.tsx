/** Text fields for authored titles, descriptions, notes and sources. */
import type { ChromeKey } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';

const TEXT_FIELDS: readonly { key: ChromeKey; label: string; rows?: number }[] = [
  { key: 'title', label: 'Title' },
  { key: 'subtitle', label: 'Description', rows: 2 },
  { key: 'footer', label: 'Notes', rows: 2 },
  { key: 'source', label: 'Source' },
];

/** The text of chrome entry `key`, whether stored as a string or as an object. */
function chromeText(spec: SupportedSpec, key: ChromeKey): string {
  const value = spec.chrome?.[key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}

/** The text section, with one edit per field on blur. */
export function TextSection(): JSX.Element {
  const { spec, apply } = useEditor();
  return (
    <Section title="Text">
      {TEXT_FIELDS.map(({ key, label, rows }) => (
        <Field key={key} label={label} layout={rows ? 'stack' : 'row'}>
          <DraftTextField
            label={label}
            rows={rows}
            value={chromeText(spec, key)}
            onCommit={(text) => apply({ name: 'text.set', input: { key, text } })}
          />
        </Field>
      ))}
    </Section>
  );
}
