/** The ranked chart type suggestions. */
import type { DesignQuestion } from '@opendata-ai/openchart-core';
import { type ChartTypeId, deriveChartType } from '../../../core/chart-type';
import { autoAssign, profileColumns, readAssignment } from '../../../core/chart-types/assign';
import { chartTypeDef } from '../../../core/chart-types/registry';
import { suggestChartTypes } from '../../../core/chart-types/suggest';
import type { ColumnProfile } from '../../../core/chart-types/types';
import { encodingRows } from '../../../core/composition';
import { columnInputSpec } from '../../../core/operations/columns';
import type { TypedOperationCall } from '../../../core/operations/registry';
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { useEditor } from '../../../editor/EditorProvider';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { Field, Select, type SelectOption, TileGrid } from '../../../ui';
import type { useCommitFailure } from './useCommitFailure';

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
export interface SuggestionsProps {
  spec: SupportedSpec;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Shows up to three ranked types, keeping the author's Columns choices when they fit.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function Suggestions({ spec, commands, commit }: SuggestionsProps) {
  const { state } = useEditor();
  const project = state.history.present;
  const input = columnInputSpec(project);
  const profile = profileColumns(input);
  const current = deriveChartType(spec);
  const tiles = suggestionTiles(profile, current, state.question ?? undefined);
  return (
    <>
      <QuestionPicker />
      <section className="grid gap-2 px-3 pt-2 pb-3">
        <h2 className="type-label-strong text-ink">Suggested for your data</h2>
        <TileGrid
          label="Suggested for your data"
          tiles={tiles}
          selected={tiles.find((tile) => tile.id === current)?.id ?? null}
          onSelect={(type) => {
            const def = chartTypeDef(type);
            if (!def) return;
            const assignment = autoAssign(
              def,
              profile,
              encodingRows(input),
              readAssignment(spec, project.recipe),
            );
            const call = {
              name: 'chartType.choose',
              input: type === current ? { type } : { type, assignment },
            } satisfies TypedOperationCall;
            commit.attempt(() => commands.applyInDialog(call), call);
          }}
        />
      </section>
    </>
  );
}

/** Narrows suggestions with editor state, without changing the saved chart. */
function QuestionPicker() {
  const { state, dispatch } = useEditor();
  return (
    <div className="px-3 pt-3">
      <Field label="What do you want to show?" layout="stack">
        <Select
          label="What do you want to show?"
          options={QUESTION_OPTIONS}
          value={state.question ?? 'anything'}
          onChange={(question) =>
            dispatch({
              type: 'questionChanged',
              question: question === 'anything' ? null : question,
            })
          }
        />
      </Field>
    </div>
  );
}

/** Gives ranked tiles their registry names, drawings and current-type hint. */
function suggestionTiles(profile: ColumnProfile, current: ChartTypeId, question?: DesignQuestion) {
  return suggestChartTypes(profile, question)
    .slice(0, 3)
    .flatMap((type) => {
      const def = chartTypeDef(type);
      return def
        ? [
            {
              id: type,
              name: def.name,
              thumbnail: <ChartThumbnail kind={type} />,
              hint: type === current ? 'In use' : undefined,
            },
          ]
        : [];
    });
}
