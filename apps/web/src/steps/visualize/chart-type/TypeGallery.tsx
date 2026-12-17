/** The grouped chart type tiles. */
import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef, GALLERY_GROUPS } from '@openstudio/core/chart-types/registry';
import type { ColumnProfile, GalleryTypeId } from '@openstudio/core/chart-types/types';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { ChartThumbnail } from '../../../shared/ChartThumbnail';
import { TileGrid } from '../../../ui';
import type { useTypeChange } from './TypeChange';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface GalleryProps {
  spec: SupportedSpec;
  profile: ColumnProfile;
  propose: ReturnType<typeof useTypeChange>['propose'];
}

/** The tiles whose type needs a geography, so pressing one opens the picker. */
const MAP_TILES: readonly UploadMapType[] = ['choropleth', 'symbolMap'];

function isMapTile(type: GalleryTypeId): type is UploadMapType {
  return MAP_TILES.some((tile) => tile === type);
}

/**
 * Shows all seven groups, with focusable reasons for types the data cannot fill.
 * @throws Never.
 */
export function Gallery({ spec, profile, propose }: GalleryProps) {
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
              propose(call);
            }}
          />
        </section>
      ))}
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
            thumbnail: <ChartThumbnail kind={type} colored />,
            disabledReason: def.fits(profile),
            opensDialog: isMapTile(type),
          },
        ]
      : [];
  });
}
