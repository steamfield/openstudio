/** The ranked chart type suggestions. */
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import type { useCommitFailure } from './useCommitFailure';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface SuggestionsProps {
  spec: SupportedSpec;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Reserves the tab section for phase 2/b's implementation.
 * @throws Never.
 */
export function Suggestions(_props: SuggestionsProps): null {
  return null;
}
