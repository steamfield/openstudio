import type { StudioProject } from '../core/project';
import type { EditorRoute } from './routes';

/**
 * Starting a new document from a sample or an import. Today it replaces the
 * open document: commit the project as the new present, reset what belonged
 * to the old one, then navigate.
 */

/** What starting a document calls, in this order. */
export interface StartDocumentDeps {
  /**
   * Makes `project` the present; false when it is refused and the refusal was reported.
   * @throws When the caller reports refusals by throwing, as a dialog does.
   */
  commit(project: StudioProject): boolean;
  /** Resets the editor state that belonged to the old document, such as roles and the selection. */
  resetDocumentState(): void;
  /** Moves the editor to `route`. */
  navigate(route: EditorRoute): void;
}

/**
 * Makes `project` the open document and opens `route`; true when it started,
 * false when the commit was refused, which leaves everything else unchanged.
 * @throws Whatever `deps.commit` throws for a refused project.
 */
export function startDocument(
  deps: StartDocumentDeps,
  project: StudioProject,
  route: EditorRoute,
): boolean {
  if (!deps.commit(project)) return false;
  deps.resetDocumentState();
  deps.navigate(route);
  return true;
}
