/** The author's design question, its field roles, and the suggestions they produce. */
import type { CompositionRecommendation } from '@opendata-ai/openchart-core';
import { type RecommendationRoles, recommendCompositions } from '@opendata-ai/openchart-engine';
import { type JSX, useId, useMemo } from 'react';
import { encodingRows } from '../../../core/composition';
import { suggestionFields } from '../../../core/preview-spec';
import { isSupported } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { Field, Select, Tile } from '../../../ui';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import { QUESTION_OPTIONS, REQUIRED_ROLES, ROLE_LABELS, thumbnailKind } from './gallery';
import { useCommitFailure } from './useCommitFailure';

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
export function Suggestions(): JSX.Element {
  const { spec, state, dispatch, applyInDialog } = useEditor();
  const { question, roles } = state;
  const { failure, attempt } = useCommitFailure(spec);
  const headingId = useId();
  const rows = useMemo(() => encodingRows(spec), [spec]);
  const options = withNone(fieldOptions(rows, spec.fields, suggestionFields(spec, rows)), 'None');
  const result = useMemo(
    () => recommendCompositions(rows, question, roles),
    [rows, question, roles],
  );
  const caption =
    result.explanation ??
    (result.missingRoles.length > 0
      ? `Choose ${roleWords(result.missingRoles)} to see suggestions.`
      : undefined);

  const apply = (id: string) =>
    attempt(() =>
      applyInDialog({ name: 'chartType.applySuggestion', input: { id, question, roles } }),
    );

  return (
    <div className="grid gap-2 p-3">
      <Field label="What do you want to show?" layout="stack">
        <Select
          label="What do you want to show?"
          options={QUESTION_OPTIONS}
          value={question}
          onChange={(question) => dispatch({ type: 'questionChanged', question })}
        />
      </Field>
      {REQUIRED_ROLES[question].map((role) => (
        <Field key={role} label={ROLE_LABELS[role]}>
          <Select
            label={ROLE_LABELS[role]}
            options={options}
            value={toOption(roles[role])}
            onChange={(value) =>
              dispatch({ type: 'rolesChanged', roles: { ...roles, [role]: fromOption(value) } })
            }
          />
        </Field>
      ))}
      {caption && <p className="type-caption text-muted">{caption}</p>}
      <h2 id={headingId} className="type-label-strong pt-2 text-ink">
        Suggested for your data
      </h2>
      <fieldset aria-labelledby={headingId} className="grid min-w-0 grid-cols-3 gap-2">
        {result.recommendations.map((recommendation) => (
          <Tile
            key={recommendation.id}
            name={recommendation.title}
            thumbnail={suggestionThumbnail(recommendation)}
            onPress={() => apply(recommendation.id)}
          />
        ))}
      </fieldset>
      {result.recommendations.length > 0 && (
        <ul className="grid gap-1">
          {result.recommendations.map((recommendation) => (
            <li key={recommendation.id} className="type-caption text-muted">
              <span className="text-ink-2">{recommendation.title}.</span> {recommendation.reason}{' '}
              {recommendation.tradeoff}
            </li>
          ))}
        </ul>
      )}
      {failure && (
        <p key={failure.attempt} role="alert" className="type-caption text-danger">
          {failure.message}
        </p>
      )}
    </div>
  );
}
