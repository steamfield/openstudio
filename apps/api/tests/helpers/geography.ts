/** A failed external boundary chunk, using the real loader's typed refusal. */
import { GeographyLoadError } from '@openstudio/core/errors';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
export const unreachable = (id: BundledGeographyId): Promise<LoadedGeography> =>
  Promise.reject(
    new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], {
      cause: new TypeError('Failed to fetch'),
    }),
  );
