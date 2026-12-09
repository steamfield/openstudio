/** Presents a stable-width two-week report by member and provider model. */
import { useState } from 'react';
import type { ModelUsage as ModelReport } from '../../../accounts/api';
import { tokenCount } from '../../../assistant/usage-words';
import { Segmented } from '../../../ui';
import { modelRows } from './usage-report';
import type { UsageData } from './use-usage';

/** Switches the weekly columns between dollars and combined input/output tokens. */
export function ModelUsage({ current, previous, settings }: UsageData) {
  const [view, setView] = useState('cost');
  const value = (usage: ModelReport | undefined) =>
    view === 'cost'
      ? (usage?.spentUsd ?? 0).toFixed(2)
      : tokenCount((usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0));
  return (
    <section className="grid gap-3" aria-label="By model">
      <div className="flex items-center justify-between gap-4">
        <h3 className="type-heading">By model</h3>
        <Segmented
          label="Show usage as"
          options={[
            { value: 'cost', label: 'Cost' },
            { value: 'tokens', label: 'Tokens' },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <table aria-label="By model" className="type-body w-full table-fixed text-left">
        <caption className="type-caption pb-2 text-left text-muted">
          {view === 'cost' ? 'Cost in US dollars' : 'Tokens, input and output'}
        </caption>
        <thead className="type-body-strong border-b border-line-strong">
          <tr>
            <th scope="col" className="w-1/6 py-2 pr-3">
              Member
            </th>
            <th scope="col" className="w-1/3 py-2 pr-3">
              Model
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              Last week
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              This week
            </th>
            <th scope="col" className="py-2 text-right">
              Tokens this week
            </th>
          </tr>
        </thead>
        <tbody>
          {modelRows(current, previous, settings.models).map((row) => (
            <tr key={row.key} className="border-b border-line">
              <td className="py-3 pr-3">{row.name}</td>
              <td className="py-3 pr-3">{row.label}</td>
              <td className="type-data py-3 pr-3 text-right">
                {previous === null ? '' : value(row.previous)}
              </td>
              <td className="type-data py-3 pr-3 text-right">{value(row.current)}</td>
              <td className="type-data py-3 text-right">
                {tokenCount((row.current?.inputTokens ?? 0) + (row.current?.outputTokens ?? 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
