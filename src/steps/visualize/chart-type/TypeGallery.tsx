/** The grouped chart type tiles. */
import { deriveChartType } from '../../../core/chart-type';
import { profileColumns } from '../../../core/chart-types/assign';
import { chartTypeDef, GALLERY_GROUPS } from '../../../core/chart-types/registry';
import type { ColumnProfile, GalleryTypeId } from '../../../core/chart-types/types';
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
export interface GalleryProps {
  spec: SupportedSpec;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Shows all seven groups, with focusable reasons for types the data cannot fill.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function Gallery({ spec, commands, commit }: GalleryProps) {
  const { state } = useEditor();
  const profile = profileColumns(columnInputSpec(state.history.present));
  const current = deriveChartType(spec);
  return (
    <>
      {GALLERY_GROUPS.map((group) => (
        <section key={group.name} className="grid gap-2 border-t border-line px-3 pt-2 pb-3">
          <h2 className="type-label-strong text-ink">{group.name}</h2>
          <TileGrid
            label={group.name}
            tiles={galleryTiles(group.types, profile)}
            selected={group.types.find((type) => type === current) ?? null}
            onSelect={(type) => {
              const call = {
                name: 'chartType.choose',
                input: { type },
              } satisfies TypedOperationCall;
              commit.attempt(() => commands.applyInDialog(call), call);
            }}
          />
        </section>
      ))}
      <p className="type-caption px-3 pb-3 text-muted">
        Notes that no longer fit the chart are removed. Undo brings them back.
      </p>
    </>
  );
}

/** Gives a group's tiles their registry names, drawings and fit reasons. */
function galleryTiles(types: readonly GalleryTypeId[], profile: ColumnProfile) {
  return types.flatMap((type) => {
    const def = chartTypeDef(type);
    return def
      ? [
          {
            id: type,
            name: def.name,
            thumbnail: <ChartThumbnail kind={type} />,
            disabledReason: def.fits(profile),
          },
        ]
      : [];
  });
}
