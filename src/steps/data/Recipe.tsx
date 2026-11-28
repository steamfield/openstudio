import type { JSX } from 'react';
import type { Preparation, StudioProject } from '../../project';

/**
 * Lane a. The body of Section "Recipe": the filter and summary draft, apply and
 * restore. Ports PreparationPanel.tsx:12-175 through `preparation.ts`. The
 * Section's meta is `recipeMeta(project.preparation)`.
 *
 * Contract, in order:
 * - The copy (:27-30) as help.
 * - Select "Filter field" (NONE "All rows", then the fields) and, with a filter,
 *   Select "Keep value" (`filterValueOptions`).
 * - Select "Summary" (`SUMMARY_OPTIONS`, `withSummaryOp`) and, for a summary
 *   other than count, Select "Summarize field" (`withSummaryField`).
 * - With a summary, `<div role="group" aria-label="Group by">` holding one
 *   Checkbox per field except the summarized one (`withGroupBy`).
 * - The `preparationLine` as a caption.
 * - Secondary Button "Apply preparation", disabled while `applyBlocker` gives a
 *   reason, which shows as a caption under it; it calls `onApply(draft)`.
 * - Button "Restore all source rows" resets the draft and calls `onApply({})`.
 * The draft resets when the source or the applied preparation changes (:13-16).
 */

/** Props for {@link Recipe}. */
export interface RecipeProps {
  /** The document, whose source rows and preparation the recipe starts from. */
  project: StudioProject;
  /** Applies a preparation as one undoable edit. */
  onApply(preparation: Preparation): void;
}

/** The recipe section body. */
export function Recipe({ project, onApply }: RecipeProps): JSX.Element {
  void project;
  void onApply;
  return <div data-stub="Recipe" />;
}
