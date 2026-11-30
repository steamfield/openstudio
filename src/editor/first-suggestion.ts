/** The first suggestion on a newly opened chart. */
import type { ChartSession } from '../charts/chart-session';
import type { EditorCommands } from './commands/commands';

/**
 * Reserves the opening suggestion hook; phase 2/c fills in the one-time application.
 * @throws Never.
 */
export function useFirstSuggestion(
  _session: ChartSession | null,
  _commands: EditorCommands,
): void {}
