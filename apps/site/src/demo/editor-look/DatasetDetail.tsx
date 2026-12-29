/** Site-written DatasetDetail, using the editor's labels and control sizes. */
import { InertControl } from '../react/WalkthroughIsland';
import { Coverage, type SearchDataset } from './SearchPanel';
export type DetailDataset = SearchDataset & {
  pageUrl?: string;
  lastUpdated?: string;
  limitations: readonly string[];
  temporalGranularity?: string;
  geographicScope?: string;
  columns: readonly { name: string; type: string; sampleValues?: readonly unknown[] }[];
};
export type DatasetDetailProps = { dataset: DetailDataset; onUse: () => void };
const TYPES: Record<string, string> = {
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
export function DatasetDetail({ dataset, onUse }: DatasetDetailProps) {
  const date = dataset.lastUpdated ? new Date(dataset.lastUpdated) : null;
  const facts = [
    ['Rows', dataset.rows?.toLocaleString('en-US')],
    ['Period', dataset.period],
    ['Every', dataset.temporalGranularity],
    ['Geography', dataset.geographicScope],
    [
      'Updated',
      date && Number.isFinite(date.getTime())
        ? new Intl.DateTimeFormat('en-US', {
            timeZone: 'UTC',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).format(date)
        : undefined,
    ],
  ];
  return (
    <section
      aria-label="Dataset detail"
      className="border-line-strong grid min-w-0 gap-4 border-t pt-4 text-sm"
    >
      <h3 className="font-display text-xl leading-6 font-medium">{dataset.name}</h3>
      <div className="flex justify-between gap-3">
        <span className="text-muted">{dataset.provider.toUpperCase()}</span>
        {dataset.pageUrl ? (
          <InertControl>
            {(props) => (
              <a {...props} href={dataset.pageUrl}>
                View on OpenData
              </a>
            )}
          </InertControl>
        ) : null}
      </div>
      <dl className="grid gap-1">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex gap-4">
              <dt className="text-muted w-20 shrink-0">{label}</dt>
              <dd>
                {value}
                {label === 'Period' && dataset.periodYears ? (
                  <Coverage years={dataset.periodYears} />
                ) : null}
              </dd>
            </div>
          ))}
      </dl>
      {dataset.description ? <p>{dataset.description}</p> : null}
      {dataset.limitations.length ? (
        <div>
          <h4 className="font-semibold">Limitations</h4>
          <ul className="list-disc pl-4">
            {dataset.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {dataset.columns.length ? (
        <div className="min-w-0">
          <h4 className="font-semibold">Columns</h4>
          <table className="w-full table-fixed text-left text-caption">
            <thead>
              <tr className="border-line-strong border-b">
                <th className="w-1/2">Name</th>
                <th>Type</th>
                <th>Sample values</th>
              </tr>
            </thead>
            <tbody>
              {dataset.columns.map((column) => (
                <tr key={column.name} className="border-line border-b">
                  <td className="truncate font-mono" title={column.name}>
                    {column.name}
                  </td>
                  <td>{TYPES[column.type.toLowerCase()] ?? column.type}</td>
                  <td className="truncate font-mono">
                    {column.sampleValues
                      ?.slice(0, 3)
                      .map((value) =>
                        typeof value === 'string'
                          ? value
                          : (JSON.stringify(value) ?? String(value)),
                      )
                      .join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <footer className="border-line-strong grid gap-2 border-t pt-4">
        <p className="demo-hint">
          This creates an empty draft. To get rows, connect OpenData and a model provider in the
          assistant, press Send, then choose Use this data. Nothing goes to the model until you
          press Send. You can also paste a table into the draft without connecting.
        </p>
        <button type="button" className="demo-option justify-self-start" onClick={onUse}>
          Use this dataset
        </button>
      </footer>
    </section>
  );
}
