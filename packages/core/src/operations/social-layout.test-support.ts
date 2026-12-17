/** Charts with notes and saved size layouts, reached through the same operations an editor sends. */

import { applyOk } from '../../test/fixtures/operation-assertions';
import { chartProject } from '../../test/generate/charts';
import type { StudioProject } from '../project';
import { SOCIAL_TARGETS, type SocialTarget } from '../social-sizes';
import type { OperationCall } from './types';

function builtIn(id: string): SocialTarget {
  const target = SOCIAL_TARGETS.find((candidate) => candidate.id === id);
  if (!target) throw new Error(`No built-in size ${id}.`);
  return { ...target };
}

/** Instagram portrait: logical 432 wide, the medium breakpoint. */
export const PORTRAIT = builtIn('builtin:instagram-portrait');
/** LinkedIn landscape: logical 800 wide, the full breakpoint. */
export const LINKEDIN = builtIn('builtin:linkedin-landscape');
/** Instagram square: same logical width as portrait, a distinct id. */
export const SQUARE = builtIn('builtin:instagram-square');

/** A personal size with its own id and name. */
export const DESK: SocialTarget = {
  id: 'custom:00000000-0000-4000-8000-000000000001',
  name: 'Desk square',
  width: 1080,
  height: 1080,
  recipe: 'custom-v1',
};

/**
 * A two-series line chart with the text notes `note-1` and `note-2`, made the way a user makes
 * one: paste, choose Lines, add two notes.
 */
export function notedChart(): StudioProject {
  return chartProject('line', { annotations: 2, series: 2, refine: 0 });
}

/** A note move as the editor sends it. */
export function moveNote(target: SocialTarget, annotationId: string, dx: number, dy: number) {
  return { name: 'social.setNoteOffset', input: { target, annotationId, dx, dy } } as const;
}

/** A legend placement as the editor sends it. */
export function placeLegend(target: SocialTarget, position: string) {
  return { name: 'social.setLegendPosition', input: { target, position } } as const;
}

/** `project` after each call in order, failing the test on the first refusal. */
export function applied(project: StudioProject, calls: readonly OperationCall[]): StudioProject {
  return calls.reduce((current, { name, input }) => applyOk(current, name, input).project, project);
}
