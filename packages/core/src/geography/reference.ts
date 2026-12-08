/**
 * Reads `project.geography` and moves a bundled map between its saved form, which names its
 * boundaries without carrying them, and its attached form. Pure.
 */
import type { StudioProject } from '../project';
import type { BundledGeographyId, GeographyRef } from './types';

/**
 * Checks a saved `geography` value and returns it typed.
 * @throws {ProjectFormatError} With a sentence naming the field that is wrong, or "This map uses a
 * geography this version does not have." for an unknown bundled id.
 */
export function checkGeography(_value: unknown): GeographyRef {
  throw new Error('not implemented');
}

/**
 * The project as it is saved: a bundled map's `geo.features` replaced by `UNATTACHED_TOPOLOGY` and
 * its `geo.detailLayers` removed. Any other project is returned as it is. Never mutates `project`.
 */
export function withoutBundledGeometry(_project: StudioProject): StudioProject {
  throw new Error('not implemented');
}

/** The bundled geography a map is waiting for, or undefined when its boundaries are attached or it names none. */
export function needsGeography(_project: StudioProject): BundledGeographyId | undefined {
  throw new Error('not implemented');
}
