/**
 * The latitude and longitude columns the symbol picker counts rows by: the ones a symbol map
 * already stands on; else the pair the column names give; else, when the names give none or two,
 * the pair the author chooses in the picker's selects. Until a map stands on them, the author can
 * swap the pair, for a table whose latitudes sit in its longitude column.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '@openstudio/core/chart-type';
import type { Coordinates } from '@openstudio/core/chart-types/symbol-map';
import type { FieldTypes } from '@openstudio/core/geography/data-checks';
import { coordinatesOf } from '@openstudio/core/operations/map-coordinates';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { StudioProject } from '@openstudio/core/project';
import { useMemo, useState } from 'react';
import { coordinateQuestion, tableCoordinates } from './coordinate-fit';
import type { PickedCoordinates } from './PickerCoordinateFields';

/** What {@link usePickerCoordinates} gives the picker. */
export interface PickerCoordinates {
  /** The number columns the selects offer, when the picker asks for the pair; else undefined. */
  asking: readonly string[] | undefined;
  /** The selects' values while asking. */
  picked: PickedCoordinates;
  setPicked: (next: PickedCoordinates) => void;
  /** The pair rows are placed by, or undefined for no coordinates (yet). */
  coordinates: Coordinates | undefined;
  /** Whether the author swapped the pair the table gives. */
  swapped: boolean;
  /** Swaps the pair; undefined once a symbol map stands on its coordinates (Refine swaps those). */
  swap: (() => void) | undefined;
}

/** The coordinates a symbol map of `project` would stand on, asking for them when needed. */
export function usePickerCoordinates(
  project: StudioProject,
  type: UploadMapType,
  fields: FieldTypes,
): PickerCoordinates {
  const placed =
    type === 'symbolMap' && deriveChartType(project.spec) === 'symbolMap'
      ? coordinatesOf(project.spec as GeoMapSpec)
      : undefined;
  const isPlaced = placed !== undefined;
  const question = useMemo(
    () => (type === 'symbolMap' && !isPlaced ? coordinateQuestion(fields) : undefined),
    [type, isPlaced, fields],
  );
  const [picked, setPicked] = useState<PickedCoordinates>(() => ({
    latitude: question?.guess?.latitude,
    longitude: question?.guess?.longitude,
  }));
  const [swapped, setSwapped] = useState(false);
  const placedLatitude = placed?.latitude;
  const placedLongitude = placed?.longitude;
  const coordinates = useMemo((): Coordinates | undefined => {
    if (type !== 'symbolMap') return undefined;
    if (placedLatitude && placedLongitude)
      return { latitude: placedLatitude, longitude: placedLongitude };
    const given = question?.ask ? picked : tableCoordinates(fields);
    const { latitude, longitude } = given ?? {};
    if (!latitude || !longitude) return undefined;
    return swapped ? { latitude: longitude, longitude: latitude } : { latitude, longitude };
  }, [type, placedLatitude, placedLongitude, fields, question, picked, swapped]);
  return {
    asking: question?.ask ? question.columns : undefined,
    picked,
    setPicked,
    coordinates,
    swapped,
    swap: isPlaced ? undefined : () => setSwapped((was) => !was),
  };
}
