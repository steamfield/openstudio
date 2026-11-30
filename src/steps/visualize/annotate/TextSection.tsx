/** Text fields for authored titles, descriptions, notes and sources. */
import { type ChromeKey, generateAltText } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { altTextOf } from '../../../core/operations/alt-text';
import { chartOf, type SupportedSpec } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Section } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { textSummary } from './text-summary';

const TEXT_FIELDS: readonly {
  key: ChromeKey;
  label: string;
  rows?: number;
  placeholder?: string;
  help?: string;
}[] = [
  { key: 'title', label: 'Title' },
  { key: 'subtitle', label: 'Description', rows: 2 },
  {
    key: 'footer',
    label: 'Notes',
    rows: 2,
    placeholder: 'Method, caveats or definitions, shown under the chart',
  },
  { key: 'source', label: 'Source name' },
  {
    key: 'byline',
    label: 'Byline',
    placeholder: 'Name or desk',
    help: 'Shown in the footer when filled in.',
  },
];

/** The text of chrome entry `key`, whether stored as a string or as an object. */
function chromeText(spec: SupportedSpec, key: ChromeKey): string {
  const value = spec.chrome?.[key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}

/** The text section, with one edit per field on blur. @throws Never. */
export function TextSection(): JSX.Element {
  const { spec, apply } = useEditor();
  const chart = chartOf(spec);
  const [altRevision, setAltRevision] = useState(0);
  return (
    <Section title="Text" meta={textSummary(spec)}>
      {TEXT_FIELDS.map(({ key, label, rows, placeholder, help }) => (
        <Field key={key} label={label} layout="stack" help={help}>
          <DraftTextField
            label={label}
            rows={rows}
            placeholder={placeholder}
            value={chromeText(spec, key)}
            onCommit={(text) =>
              apply({
                name: 'text.set',
                input: { key, text: text.replace(/\r\n|\r|\n/g, rows ? '\n' : ' ') },
              })
            }
          />
        </Field>
      ))}
      {chart && (
        <Field
          label="Alt text"
          layout="stack"
          help="Left empty, the generated description shown here is used."
        >
          <DraftTextField
            key={altRevision}
            label="Alt text"
            rows={3}
            value={altTextOf(spec)}
            placeholder={generateAltText(chart, chart.data)}
            onCommit={(text) => {
              if (
                apply({ name: 'text.setAltText', input: { text: text.replace(/\r\n|\r/g, '\n') } })
              )
                setAltRevision((revision) => revision + 1);
            }}
          />
        </Field>
      )}
    </Section>
  );
}
