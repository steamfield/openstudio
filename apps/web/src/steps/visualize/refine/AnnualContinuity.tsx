/** Explain the line's scale without assuming that its observations are annual. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { checkAnnual, lineSpacing } from '@openstudio/core/annual-continuity';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import type { StudioProject } from '@openstudio/core/project';
import { useMemo, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Button } from '../../../ui';

/** Only an explicit check declares a yearly cadence. Only an approved note changes the chart. */
export function AnnualContinuity({ chart }: { chart: ChartSpec }) {
  const { stalePreparation, state } = useEditor();
  const { source } = state.history.present;
  const [checked, setChecked] = useState<StudioProject['source'] | null>(null);
  const checking = checked === source;
  if (checked && !checking) setChecked(null);
  const spacing = lineSpacing(chart);
  if (!spacing || stalePreparation) return null;
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <p className="type-body text-ink-2">{spacing}</p>
      <div>
        <Button
          variant="secondary"
          isSelected={checking}
          onPress={() => setChecked(checking ? null : source)}
        >
          {checking ? 'Hide annual check' : 'Check for missing years'}
        </Button>
      </div>
      <div aria-live="polite">{checking && <AnnualResult chart={chart} />}</div>
    </div>
  );
}

function AnnualResult({ chart }: { chart: ChartSpec }) {
  const { apply, state } = useEditor();
  const project = state.history.present;
  const { message, gaps, note } = useMemo(
    () => checkAnnual(chart, withheldColumns(project).rows),
    [chart, project],
  );
  const footer = chart.chrome?.footer;
  const existing = typeof footer === 'string' ? footer : (footer?.text ?? '');
  const included = note && existing.includes(note);
  return (
    <>
      <div className="grid gap-1 type-body">
        <p>{message}</p>
        {gaps.length > 0 && (
          <ul>
            {gaps.map((gap, index) => (
              <li key={index}>{gap}</li>
            ))}
          </ul>
        )}
      </div>
      {note && (
        <div>
          <Button
            isDisabled={!!included}
            onPress={() =>
              apply({
                name: 'text.set',
                input: {
                  key: 'footer',
                  text: [existing.trimEnd(), note].filter(Boolean).join('\n'),
                },
              })
            }
          >
            Add to chart notes
          </Button>
        </div>
      )}
    </>
  );
}
