/** The grouped chart type tiles. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { autoAssign } from '@openstudio/core/chart-types/assign';
import { chartTypeDef, GALLERY_GROUPS } from '@openstudio/core/chart-types/registry';
import type {
  ColumnAssignment,
  ColumnProfile,
  GalleryTypeId,
} from '@openstudio/core/chart-types/types';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useId } from 'react';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { TileGrid, type TileGridProps } from '../../../ui';
import { CommitAlert } from './CommitAlert';
import type { useTypeChange } from './TypeChange';
import type { useCommitFailure } from './useCommitFailure';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface GalleryProps {
  spec: SupportedSpec;
  profile: ColumnProfile;
  commit: ReturnType<typeof useCommitFailure>;
  propose: ReturnType<typeof useTypeChange>['propose'];
}

/** The tiles whose type needs a geography, so pressing one opens the picker. */
const MAP_TILES: readonly UploadMapType[] = ['choropleth', 'symbolMap'];

export function isMapTile(type: GalleryTypeId): type is UploadMapType {
  return MAP_TILES.some((tile) => tile === type);
}

/**
 * Shows all seven groups, with focusable reasons for types the data cannot fill.
 * @throws Never.
 */
export function Gallery({
  spec,
  profile,
  propose,
  commit,
  assignment,
}: GalleryProps & { assignment: ColumnAssignment }) {
  const current = deriveChartType(spec);
  const stack = autoAssign(chartTypeDef('stacked-bar')!, profile, [], assignment);
  const needsGroup = !stack.groupBy?.length && stack.values?.length === 1;
  return (
    <>
      {GALLERY_GROUPS.map((group) => (
        <section key={group.name} className="grid gap-2 border-t border-line px-3 pt-2 pb-3">
          <h2 className="type-label-strong text-ink">{group.name}</h2>
          <TypeTiles
            commit={commit}
            label={group.name}
            tiles={galleryTiles(group.types, profile, needsGroup)}
            selected={group.types.find((type) => type === current) ?? null}
            onSelect={(type) => {
              const call = {
                name: 'chartType.choose',
                input: { type },
              } satisfies TypedOperationCall;
              propose(call, group.name);
            }}
          />
        </section>
      ))}
    </>
  );
}

/** Gives a group's tiles their registry names, drawings and fit reasons. */
function galleryTiles(
  types: readonly GalleryTypeId[],
  profile: ColumnProfile,
  needsGroup: boolean,
) {
  return types.flatMap((type) => {
    const def = chartTypeDef(type);
    return def
      ? [
          {
            id: type,
            name: def.name,
            thumbnail: <ChartThumbnail kind={type} colored />,
            disabledReason:
              def.fits(profile) ??
              (needsGroup && def.roles.some((role) => role.id === 'groupBy' && role.min > 0)
                ? 'Needs a group or several values'
                : undefined),
            opensDialog: isMapTile(type),
          },
        ]
      : [];
  });
}

/**
 * Show a refusal on the pressed tile. The repeat fixes have their own buttons, so they
 * follow the grid in tab order and describe the same tile without nesting controls in it.
 */
export function TypeTiles({
  commit,
  ...props
}: TileGridProps<GalleryTypeId> & Pick<GalleryProps, 'commit'>) {
  const descriptionId = useId();
  const failure = commit.failure;
  const tile = failure?.tile;
  if (!tile || tile.grid !== props.label || !props.tiles.some((entry) => entry.id === tile.type))
    return <TileGrid {...props} />;
  const alert = <CommitAlert commit={commit} messageId={descriptionId} />;
  const feedback = { descriptionId, content: failure.repeats ? undefined : alert };
  return (
    <>
      <TileGrid
        {...props}
        tiles={props.tiles.map((entry) =>
          entry.id === tile.type ? { ...entry, feedback } : entry,
        )}
      />
      {failure.repeats && alert}
    </>
  );
}
