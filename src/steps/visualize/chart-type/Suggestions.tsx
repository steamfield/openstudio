import type {
  CompositionRecommendation,
  DesignQuestion,
  VizSpec,
} from '@opendata-ai/openchart-core';
import { type RecommendationRoles, recommendCompositions } from '@opendata-ai/openchart-engine';
import { type JSX, useId, useMemo } from 'react';
import { encodingRows, visibleFields } from '../../../composition';
import { isSupported, type SupportedSpec } from '../../../Preview';
import { Field, Select, Tile } from '../../../ui';
import { ChartThumbnail } from '../../ChartThumbnail';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import {
  QUESTION_OPTIONS,
  REQUIRED_ROLES,
  ROLE_LABELS,
  suggestionSpec,
  thumbnailKind,
} from './gallery';

/**
 * Lane b. The question block and the suggestions row. Ports Inspector.tsx:312-411.
 *
 * Contract:
 * - Select "What do you want to show?" (stacked) over `QUESTION_OPTIONS`.
 * - One Select per `REQUIRED_ROLES[question]`, named by `ROLE_LABELS`, over
 *   `withNone(fieldOptions(...), 'None')`.
 * - The engine's explanation, or "Choose <roles> to see suggestions.", as a caption.
 * - A `role="group"` named by its visible "Suggested for your data" heading,
 *   with one one-shot Tile per recommendation, named by its title, drawn with
 *   `ChartThumbnail`; under the row a caption list of each title's reason and
 *   tradeoff.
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

/** The engine names missing roles by key or in words; keys read as their lower-cased labels. */
function roleWords(missing: readonly string[]): string {
  return missing
    .map((role) => ROLE_LABELS[role as keyof RecommendationRoles]?.toLowerCase() ?? role)
    .join(' and ');
}

/** The thumbnail of a recommendation's chart; one the editor cannot show draws as bars. */
function suggestionThumbnail(recommendation: CompositionRecommendation): JSX.Element {
  const kind = isSupported(recommendation.spec) ? thumbnailKind(recommendation.spec) : 'bar';
  return <ChartThumbnail kind={kind} />;
}

/** The question, its roles, and the suggested tiles. */
export function Suggestions({
  spec,
  question,
  roles,
  onQuestionChange,
  onRolesChange,
  onChange,
}: SuggestionsProps): JSX.Element {
  const headingId = useId();
  const rows = useMemo(() => encodingRows(spec), [spec]);
  const options = withNone(
    fieldOptions(rows, spec.fields, visibleFields({ ...spec, data: rows })),
    'None',
  );
  const result = useMemo(
    () => recommendCompositions(rows, question, roles),
    [rows, question, roles],
  );
  const caption =
    result.explanation ??
    (result.missingRoles.length > 0
      ? `Choose ${roleWords(result.missingRoles)} to see suggestions.`
      : undefined);

  const apply = (recommendation: CompositionRecommendation) => {
    const next = suggestionSpec(spec, recommendation);
    if (next) onChange(next);
  };

  return (
    <div className="grid gap-2 p-3">
      <Field label="What do you want to show?" layout="stack">
        <Select
          label="What do you want to show?"
          options={QUESTION_OPTIONS}
          value={question}
          onChange={onQuestionChange}
        />
      </Field>
      {REQUIRED_ROLES[question].map((role) => (
        <Field key={role} label={ROLE_LABELS[role]}>
          <Select
            label={ROLE_LABELS[role]}
            options={options}
            value={toOption(roles[role])}
            onChange={(value) => onRolesChange({ ...roles, [role]: fromOption(value) })}
          />
        </Field>
      ))}
      {caption && <p className="type-caption text-muted">{caption}</p>}
      <h2 id={headingId} className="type-label-strong m-0 pt-2 text-ink">
        Suggested for your data
      </h2>
      <fieldset
        aria-labelledby={headingId}
        className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0"
      >
        {result.recommendations.map((recommendation) => (
          <Tile
            key={recommendation.id}
            name={recommendation.title}
            thumbnail={suggestionThumbnail(recommendation)}
            onPress={() => apply(recommendation)}
          />
        ))}
      </fieldset>
      {result.recommendations.length > 0 && (
        <ul className="m-0 grid list-none gap-1 p-0">
          {result.recommendations.map((recommendation) => (
            <li key={recommendation.id} className="type-caption text-muted">
              <span className="text-ink-2">{recommendation.title}.</span> {recommendation.reason}{' '}
              {recommendation.tradeoff}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
