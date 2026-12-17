/** Text fields for authored titles, descriptions, notes and sources. */
import { type ChromeKey, generateAltText } from '@opendata-ai/openchart-core';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { type JSX, useState } from 'react';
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

function SourceLinkField({ value }: { value: string }) {
  const { applyInDialog, state } = useEditor();
  const project = state.history.present;
  const [error, setError] = useState<{ project: typeof project; message: string } | null>(null);
  const message = error?.project === project ? error.message : undefined;
  return (
    <Field
      label="Source link"
      layout="stack"
      help="Readers can follow the source name to this page."
      error={message}
    >
      <DraftTextField
        label="Source link"
        value={value}
        error={message}
        onCommit={(draft) => {
          if (draft === value) {
            setError(null);
            return;
          }
          const outcome = applyInDialog({ name: 'text.setSourceLink', input: { href: draft } });
          setError(outcome.ok ? null : { project, message: outcome.message });
        }}
      />
    </Field>
  );
}

/** Authored text updates live; alt text commits on blur. @throws Never. */
export function TextSection(): JSX.Element {
  const { spec, apply, state, dispatch } = useEditor();
  const focus =
    state.selectedPart === null && state.focusRequest?.field === 'Title'
      ? state.focusRequest
      : null;
  const sourceLink = typeof spec.chrome?.source === 'object' ? (spec.chrome.source.href ?? '') : '';
  const chart = chartOf(spec);
  const [altRevision, setAltRevision] = useState(0);
  return (
    <Section
      title="Text"
      meta={textSummary(spec)}
      focusRequest={
        focus
          ? {
              ...focus,
              onHandled: () => dispatch({ type: 'focusRequestHandled', key: focus.key }),
            }
          : undefined
      }
    >
      {TEXT_FIELDS.map(({ key, label, rows, placeholder, help }) => (
        <div key={key} className="grid gap-2">
          <Field label={label} layout="stack" help={help}>
            <DraftTextField
              label={label}
              rows={rows}
              placeholder={placeholder}
              value={chromeText(spec, key)}
              operation={(text) => ({
                name: 'text.set',
                input: { key, text: text.replace(/\r\n|\r|\n/g, rows ? '\n' : ' ') },
              })}
            />
          </Field>
          {key === 'source' && <SourceLinkField key={sourceLink} value={sourceLink} />}
        </div>
      ))}
      <Field
        label="Alt text"
        layout="stack"
        help={
          chart
            ? 'Left empty, the generated description shown here is used.'
            : `Screen readers read this before the ${'type' in spec ? spec.type : 'chart'}.`
        }
      >
        <DraftTextField
          key={altRevision}
          label="Alt text"
          rows={3}
          value={altTextOf(spec)}
          placeholder={chart ? generateAltText(chart, chart.data) : undefined}
          onCommit={(text) => {
            if (apply({ name: 'text.setAltText', input: { text: text.replace(/\r\n|\r/g, '\n') } }))
              setAltRevision((revision) => revision + 1);
          }}
        />
      </Field>
    </Section>
  );
}
