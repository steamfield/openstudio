/** The current chart type's column assignments. */
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import type { useCommitFailure } from './useCommitFailure';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface ColumnsSectionProps {
  spec: SupportedSpec;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Reserves the tab section for phase 2/b's implementation.
 * @throws Never.
 */
export function ColumnsSection(_props: ColumnsSectionProps): null {
  return null;
}
