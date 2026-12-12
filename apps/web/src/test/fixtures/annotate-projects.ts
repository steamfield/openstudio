/** Authored notes for selection, settings and responsive annotation journeys. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';

/**
 * Historical revenue sample: editor, canvas, assistant and step tests share its year/revenue
 * axes and drawing. Keep Peak (peak, 2022-01-01, 300) and Later (later, 2023-01-01, 450)
 * exact: selection, anchor fields, movement, replay and responsive placement assert them.
 * Supplied notes are authored spec inputs for the annotation type/settings under test.
 * @throws {Error} For an invalid project spec.
 */
export function annotatedProject(notes: Annotation[] = [
  { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
  { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
]) {
  return newProject({ ...structuredClone(revenueSpec), annotations: notes });
}
