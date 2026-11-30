/** The ranked chart type suggestions. */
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
import { TileGrid } from '../../../ui';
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
 * Shows up to three ranked types, keeping the author's Columns choices when they fit.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function Suggestions({ spec, commands, commit }: SuggestionsProps) {
  const { state } = useEditor();
  const project = state.history.present;
  const input = columnInputSpec(project);
  const profile = profileColumns(input);
  const current = deriveChartType(spec);
  const tiles = suggestionTiles(profile, current);
  return (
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
  );
}

/** Gives ranked tiles their registry names, drawings and current-type hint. */
function suggestionTiles(profile: ColumnProfile, current: ChartTypeId) {
  return suggestChartTypes(profile)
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
