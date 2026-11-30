/** The Values picker contract for the Chart type tab. */

import type { RecipeStep } from '../../../core/recipe/types';
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import type { useCommitFailure } from './useCommitFailure';

/**
 * The chart, recipe, commands and shared refusal state supplied by ColumnsSection.
 * @throws Never.
 */
export interface ValuesPickerProps {
  spec: SupportedSpec;
  recipe: readonly RecipeStep[];
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * The Values picker stub for lane 3/b.
 * @throws Never.
 */
export function ValuesPicker(_props: ValuesPickerProps) {
  return null;
}
