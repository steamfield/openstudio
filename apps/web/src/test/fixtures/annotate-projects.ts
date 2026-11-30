/** Authored notes for selection, settings and responsive annotation journeys. */
import type { Annotation } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';

/** Builds an authored revenue project with the supplied notes. @throws {Error} For an invalid project spec. */
export function annotatedProject(notes: Annotation[] = [
  { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
  { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
]) {
  return newProject({ ...structuredClone(revenueSpec), annotations: notes });
}
