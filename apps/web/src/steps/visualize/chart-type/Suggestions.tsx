/** The ranked chart type suggestions. */
import type { DesignQuestion } from '@opendata-ai/openchart-core';
import { type ChartTypeId, deriveChartType } from '@openstudio/core/chart-type';
import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { suggestChartTypes } from '@openstudio/core/chart-types/suggest';
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import { encodingRows } from '@openstudio/core/composition';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useMemo } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { Field, Select, type SelectOption } from '../../../ui';
import { useTypeChange } from './TypeChange';
import { type GalleryProps, TypeTiles } from './TypeGallery';
import { useCommitFailure } from './useCommitFailure';

const SUGGESTIONS = 'Suggested for your data';
const QUESTION_OPTIONS: readonly SelectOption<DesignQuestion | 'anything'>[] = [
  { value: 'anything', label: 'Anything' },
  { value: 'comparison', label: 'Comparison' },
  { value: 'change', label: 'Change over time' },
  { value: 'distribution', label: 'Distribution' },
  { value: 'composition', label: 'Parts of a whole' },
  { value: 'relationships', label: 'Relationship' },
];

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface SuggestionsProps extends GalleryProps {
  inputSpec: SupportedSpec;
  question?: DesignQuestion;
}

/** Show the two highest ranked chart types alongside a table for inspecting individual values. */
export function DataSuggestions() {
  const { state, spec, navigate } = useEditor();
  const project = state.history.present;
  const types = useMemo(() => {
    const input = columnInputSpec(project);
    const ranked = suggestChartTypes(
      profileColumns(input),
      undefined,
      encodingRows(input),
      readAssignment(spec, project.recipe),
    );
    return [...ranked.filter((type) => type !== 'table').slice(0, 2), 'table' as const];
  }, [project, spec]);
  const showChart = () => navigate({ name: 'visualize', tab: 'chart-type' });
  const commit = useCommitFailure(spec, showChart);
  const change = useTypeChange(commit, showChart);
  return (
    <>
      <SuggestionGrid spec={spec} types={types} commit={commit} propose={change.propose} />
      {change.dialog}
    </>
  );
}

/** Show the types that fit the author's question in the full gallery. */
export function Suggestions({ inputSpec, profile, question, ...props }: SuggestionsProps) {
  const { state } = useEditor();
  const types = suggestChartTypes(
    profile,
    question,
    encodingRows(inputSpec),
    readAssignment(props.spec, state.history.present.recipe),
  );
  return (
    <>
      <QuestionPicker clear={props.commit.clear} />
      <SuggestionGrid {...props} types={types} />
    </>
  );
}

/** The operation keeps compatible column choices and leaves an already selected type alone. */
function SuggestionGrid({
  spec,
  types,
  commit,
  propose,
}: Omit<GalleryProps, 'profile'> & { types: GalleryTypeId[] }) {
  const current = deriveChartType(spec);
  const tiles = suggestionTiles(types, current);
  return (
    <section className="grid gap-2 px-3 pt-2 pb-3">
      <h2 className="type-label-strong text-ink">{SUGGESTIONS}</h2>
      <TypeTiles
        commit={commit}
        label={SUGGESTIONS}
        tiles={tiles}
        selected={tiles.find((tile) => tile.id === current)?.id ?? null}
        onSelect={(type) => propose({ name: 'chartType.choose', input: { type } }, SUGGESTIONS)}
      />
    </section>
  );
}

/** Narrows suggestions with editor state, without changing the saved chart. */
function QuestionPicker({ clear }: { clear(): void }) {
  const { state, dispatch } = useEditor();
  return (
    <div className="px-3 pt-3">
      <Field label="What do you want to show?" layout="stack">
        <Select
          label="What do you want to show?"
          options={QUESTION_OPTIONS}
          value={state.question ?? 'anything'}
          onChange={(question) => {
            clear();
            dispatch({
              type: 'questionChanged',
              question: question === 'anything' ? null : question,
            });
          }}
        />
      </Field>
    </div>
  );
}

/** Gives ranked tiles their registry names, drawings and current-type hint. */
function suggestionTiles(types: GalleryTypeId[], current: ChartTypeId) {
  return types.flatMap((type) => {
    const def = chartTypeDef(type);
    return def
      ? [
          {
            id: type,
            name: def.name,
            thumbnail: <ChartThumbnail kind={type} colored />,
            hint: type === current ? 'In use' : undefined,
          },
        ]
      : [];
  });
}
