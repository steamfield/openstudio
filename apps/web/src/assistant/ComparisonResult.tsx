/** Displays the answer and its evidence together inside the conversation's live log. */
import { comparisonHeading, omittedLabels } from '@openstudio/assistant/compare-tool';
import type { Comparison } from '@openstudio/core/assistant/compare';

/** A restored local marker has no accompanying table. */
export interface ComparisonResultProps {
  comparison?: Comparison;
  local: boolean;
  replaced: boolean;
}

/** Shows both measures so an undefined percentage still has its absolute change. */
export function ComparisonResult({ comparison, local, replaced }: ComparisonResultProps) {
  if (!comparison)
    return (
      <p className="type-body">
        {replaced ? 'The data changed.' : 'Calculated locally.'} Use Compare values to recalculate
        with the current chart.
      </p>
    );
  const { rows, conclusion, input, omitted } = comparison;
  return (
    <>
      <p className="type-body-strong wrap-anywhere">{conclusion}</p>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full table-fixed wrap-anywhere text-right type-data">
          <caption className="text-left type-label pb-2">{comparisonHeading(comparison)}</caption>
          <thead className="border-b border-line-strong type-body-strong">
            <tr>
              <th scope="col" className="text-left">
                {input.label ?? 'Measure'}
              </th>
              <th scope="col" className="px-1">
                Absolute
              </th>
              <th scope="col">Percentage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-line">
                <th scope="row" className="type-body text-left py-1">
                  {row.label}
                </th>
                <td className="px-1">{row.absoluteText}</td>
                <td className={row.percent === null ? 'type-label py-1' : undefined}>
                  {row.percentText}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {omitted > 0 && <p className="type-label">{omittedLabels(omitted)}</p>}
      {local && (
        <p className="type-label text-muted">
          Calculated in this browser. The comparison was not sent to the model.
        </p>
      )}
    </>
  );
}
