/** The selected public dataset in full, with the action that builds a chart. */

import { Button } from '../ui';
import { CoverageBar } from './CoverageBar';
import type { DatasetSummary } from './client';

/** Props for {@link DatasetDetail}. */
export interface DatasetDetailProps {
  dataset: DatasetSummary;
  pending: boolean;
  disabled: boolean;
  onUse(): void;
}

/** Formats a sample value for the columns table. */
function sample(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value) ?? String(value);
}

/** OpenData's storage types, named the way the Data step names column types. */
const TYPE_LABELS: Record<string, string> = {
  string: 'Text',
  text: 'Text',
  varchar: 'Text',
  integer: 'Number',
  int: 'Number',
  bigint: 'Number',
  float: 'Number',
  double: 'Number',
  decimal: 'Number',
  number: 'Number',
  date: 'Date',
  datetime: 'Date',
  timestamp: 'Date',
  boolean: 'Yes or no',
};

/** A column type as a reader names it; unknown types are shown as OpenData sends them. */
function typeLabel(type: string): string {
  return TYPE_LABELS[type.toLowerCase()] ?? type;
}

/** Renders the selected dataset and its chart action. */
export function DatasetDetail({ dataset, pending, disabled, onUse }: DatasetDetailProps) {
  const date = dataset.lastUpdated && new Date(dataset.lastUpdated);
  const updated =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
      : dataset.lastUpdated;
  const facts = [
    ['Rows', dataset.rows?.toLocaleString('en-US')],
    ['Period', dataset.period],
    ['Every', dataset.temporalGranularity],
    ['Geography', dataset.geographicScope],
    ['Updated', updated],
  ];
  return (
    <section
      aria-label="Dataset detail"
      className="grid content-start gap-4 border-l border-line-strong px-6 py-5"
    >
      <h2 className="type-headline-small text-ink">{dataset.name}</h2>
      <div className="flex justify-between gap-3 type-body text-ink-2">
        <span>{dataset.agency ?? dataset.provider.toUpperCase()}</span>
        <a
          className="text-ink underline focus-visible:focus-ring"
          href={dataset.pageUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          View on OpenData
        </a>
      </div>
      <dl className="grid gap-1 border-y border-line py-3">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex gap-4 type-body">
              <dt className="w-24 text-muted">{label}</dt>
              <dd className="flex items-center gap-2 text-ink">
                {value}
                {label === 'Period' && dataset.periodYears && (
                  <CoverageBar
                    years={dataset.periodYears}
                    from={1980}
                    to={new Date().getFullYear()}
                  />
                )}
              </dd>
            </div>
          ))}
      </dl>
      {(dataset.descriptionLayman ?? dataset.description) && (
        <p className="type-body text-ink-2">{dataset.descriptionLayman ?? dataset.description}</p>
      )}
      {dataset.limitations.length > 0 && (
        <div>
          <h3 className="type-body-strong">Limitations</h3>
          <ul className="list-disc pl-4 type-body text-ink-2">
            {dataset.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {dataset.columns.length > 0 && (
        <div>
          <h3 className="type-body-strong">Columns</h3>
          <table className="w-full table-fixed text-left type-caption">
            <thead>
              <tr className="border-b border-line-strong">
                <th>Name</th>
                <th>Type</th>
                <th>Sample values</th>
              </tr>
            </thead>
            <tbody>
              {dataset.columns.map((column) => {
                const values = column.sampleValues.slice(0, 3).map(sample).join(', ');
                return (
                  <tr key={column.name} className="border-b border-line">
                    <td className="truncate type-code" title={column.name}>
                      {column.name}
                    </td>
                    <td>{typeLabel(column.type)}</td>
                    <td className="truncate type-code text-muted" title={values}>
                      {values}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <Button variant="primary" isDisabled={disabled} onPress={onUse}>
          {pending ? 'Creating chart' : 'Use this dataset'}
        </Button>
        <p className="type-caption text-muted">
          Opens a new chart with the assistant. Nothing is sent to a model until you send it.
        </p>
      </div>
    </section>
  );
}
