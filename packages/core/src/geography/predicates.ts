/**
 * Two questions about a map that the reference, index, prepare and publish modules all ask: is it
 * keyed on matched regions, and are its boundaries the saved placeholder. Pure. Kept apart from
 * those modules, and free of `project-format/`, so none of them has to import another to ask.
 */
import { mapOf, type SupportedSpec } from '../spec-kind';
import { REGION_KEY_FIELD, type UNATTACHED_TOPOLOGY } from './types';

/** The object `UNATTACHED_TOPOLOGY` holds, which marks a saved map's missing boundaries. */
const UNATTACHED_OBJECT: keyof typeof UNATTACHED_TOPOLOGY.objects = 'unattached';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True when `spec` is a map joined to its regions on `Region id`. Only such a map gets the column
 * written, and every place that hides the column from authors and readers asks this same question.
 */
export function keyedOnRegions(spec: SupportedSpec): boolean {
  return mapOf(spec)?.encoding.key?.field === REGION_KEY_FIELD;
}

/** True when `features` is the saved placeholder `UNATTACHED_TOPOLOGY` rather than real boundaries. */
export function isUnattached(features: unknown): boolean {
  return (
    isRecord(features) &&
    isRecord(features.objects) &&
    Object.hasOwn(features.objects, UNATTACHED_OBJECT)
  );
}
