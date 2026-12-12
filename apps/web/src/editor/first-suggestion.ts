/** The first suggestion on a newly opened chart. */

import { profileColumns } from '@openstudio/core/chart-types/assign';
import { suggestChartTypes } from '@openstudio/core/chart-types/suggest';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useEffect } from 'react';
import type { ChartSession } from '../charts/chart-session';
import type { EditorCommands } from './commands/commands';

/**
 * Consumes the opening flag once the session is ready, applying a suggestion as one undo step.
 * @throws Never.
 */
export function useFirstSuggestion(
  session: ChartSession | null,
  commands: EditorCommands,
  spec: SupportedSpec,
): void {
  useEffect(() => {
    if (!session || history.state?.firstSuggestion !== true) return;
    const { firstSuggestion: _firstSuggestion, ...state } = history.state;
    history.replaceState(state, '');
    if (suggestChartTypes(profileColumns(spec), undefined, spec.data).length === 0) return;
    commands.applyInDialog({ name: 'chartType.applyFirstSuggestion', input: {} });
  }, [session, commands, spec]);
}
