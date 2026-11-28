import type { DesignQuestion, VizSpec } from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import type { JSX } from 'react';
import type { SupportedSpec } from '../../../Preview';

/**
 * Lane b. The question block and the suggestions row. Ports Inspector.tsx:312-411.
 *
 * Contract:
 * - Select "What do you want to show?" (stacked) over `QUESTION_OPTIONS`.
 * - One Select per `REQUIRED_ROLES[question]`, named by `ROLE_LABELS`, over
 *   `withNone(fieldOptions(...), 'None')`.
 * - The engine's explanation, or "Choose <roles> to see suggestions.", as a caption.
 * - `<div role="group" aria-label="Suggested for your data">` with one Tile per
 *   recommendation, named by its title, drawn with `ChartThumbnail`; under the
 *   row a caption list of each title's reason and tradeoff.
 * - Pressing a tile calls `onChange(suggestionSpec(spec, recommendation))`,
 *   ignoring null.
 */

/** Props for {@link Suggestions}. */
export interface SuggestionsProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** The question the suggestions answer. */
  question: DesignQuestion;
  /** The fields chosen for the question's roles. */
  roles: RecommendationRoles;
  /** Records a new question. */
  onQuestionChange(question: DesignQuestion): void;
  /** Records new roles. */
  onRolesChange(roles: RecommendationRoles): void;
  /** Commits the chosen suggestion. */
  onChange(spec: VizSpec): void;
}

/** The question, its roles, and the suggested tiles. */
export function Suggestions(props: SuggestionsProps): JSX.Element {
  void props;
  return <div data-stub="Suggestions" />;
}
