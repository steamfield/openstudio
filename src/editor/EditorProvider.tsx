import type { Dispatch, JSX, ReactNode, RefObject } from 'react';
import type { PreviewHandle, SupportedSpec } from '../Preview';
import type { EditorCommands } from './commands';
import type { EditorRoute } from './routes';
import type { SaveBadge } from './selectors';
import type { EditorAction, EditorState, ExportFormat } from './state';

/** Props for {@link EditorProvider}. */
export interface EditorProviderProps {
  /** False after RecoveryBoundary's restart, so the provider starts from the sample. */
  restoreDraft: boolean;
  /** The route the location hash names. */
  route: EditorRoute;
  /** The editor's frame. */
  children: ReactNode;
}

/** Everything a component in the editor reads and calls, from {@link useEditor}. */
export interface EditorApi extends EditorCommands {
  /** The reducer's state. */
  state: EditorState;
  /** Sends an action to the reducer. */
  dispatch: Dispatch<EditorAction>;
  /** The current route. */
  route: EditorRoute;
  /** Moves to `route`, pushing a history entry. */
  navigate(route: EditorRoute): void;
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** The spec the canvas shows; the same object as `spec` when nothing is filtered. */
  previewSpec: SupportedSpec;
  /** The visualization's title text. */
  title: string;
  /** Whether the visualization is a table. */
  isTable: boolean;
  /** The years "Preview through year" offers. */
  years: string[];
  /** The year the preview runs through, if the chart has years. */
  selectedYear: string | undefined;
  /** How many checks failed. */
  failedChecks: number;
  /** The save badge. */
  saveBadge: SaveBadge;
  /** The format an export produces. */
  exportFormat: ExportFormat;
  /** Whether there is an edit to undo. */
  canUndo: boolean;
  /** Whether there is an edit to redo. */
  canRedo: boolean;
  /** The canvas preview, for image exports and clearing a pinned observation. */
  previewRef: RefObject<PreviewHandle | null>;
}

/**
 * Owns the editor's state: the reducer, draft restore, autosave and the undo
 * keys, with the authoring drafts around its children.
 */
export function EditorProvider({ children }: EditorProviderProps): JSX.Element {
  return <>{children}</>;
}

/**
 * The editor's state, derived values and commands.
 * @throws Outside an {@link EditorProvider}.
 */
export function useEditor(): EditorApi {
  throw new Error('not implemented');
}
