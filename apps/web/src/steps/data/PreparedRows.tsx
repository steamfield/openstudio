import { visibleFields } from '@openstudio/core/composition';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../editor/canvas/Preview';

const PREVIEW_LIMIT = 50;

/** Props for {@link PreparedRows}. */
export interface PreparedRowsProps {
  /** The current visualization, whose rows are the prepared rows. */
  spec: SupportedSpec;
}

/** A read-only preview with one column order across sparse or reordered rows. */
export function PreparedRows({ spec }: PreparedRowsProps): JSX.Element {
  const columns = visibleFields(spec);
  const identity = !('type' in spec)
    ? spec.encoding.key?.field
    : spec.type === 'table'
      ? spec.rowKey
      : undefined;

  return (
    <div className="grid min-w-0 gap-2 p-4">
      <p className="type-caption text-muted">
        {spec.data.length} prepared rows. Edit Source data to change values.
      </p>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 border-t border-l border-line">
          <thead className="bg-panel text-left">
            <tr>
              {columns.map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="type-label-strong border-r border-b border-line border-b-line-strong px-2 py-1"
                >
                  {key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.data.slice(0, PREVIEW_LIMIT).map((row, index) => (
              <tr key={`${String(identity ? row[identity] : 'row')}:${index}`}>
                {columns.map((key) => (
                  <td key={key} className="border-r border-b border-line px-2 py-1">
                    <span className={typeof row[key] === 'number' ? 'type-data' : undefined}>
                      {String(row[key] ?? '—')}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {spec.data.length > PREVIEW_LIMIT && (
        <p className="type-caption text-muted">
          Showing first 50 rows. Download plotted CSV for all rows.
        </p>
      )}
    </div>
  );
}
