/** Routes the player's text to the island's mapped draft field. */
import type { RunIsland } from '../player/run-script';
import type { useDemoProject } from './use-demo-project';

export function bindField(
  project: Pick<ReturnType<typeof useDemoProject>, 'draft' | 'commit'>,
  fieldFor: (element: HTMLElement) => string | null,
): NonNullable<RunIsland['type']> {
  return ({ element, text, complete }) => {
    const key = fieldFor(element);
    if (key === null) return;
    project.draft(key, text);
    if (complete) project.commit(key);
  };
}
