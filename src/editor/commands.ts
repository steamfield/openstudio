import type { DataRow, VizSpec } from '@opendata-ai/openchart-core';
import type { Dispatch, RefObject } from 'react';
import type { createDraftSession } from '../drafts';
import type { PreviewHandle } from '../Preview';
import type { StudioProject } from '../project';
import type { EditorRoute } from './routes';
import type { EditorAction, EditorState } from './state';

/**
 * The editor's commands: every change to the document and every side effect
 * (storage, downloads, export, navigation) goes through one of these.
 */

/** How an import of delimited text treats the current document. */
export interface ImportOptions {
  /** 'new' starts a new document; 'replace' swaps the rows and keeps the design. */
  mode: 'new' | 'replace';
  /** For 'replace': each current field name to the imported column that replaces it. */
  mapping: Record<string, string>;
}

/** What the commands read and call. */
export interface CommandDeps {
  /** The latest state, read when a command runs rather than when it was created. */
  getState(): EditorState;
  /** Sends an action to the editor's reducer. */
  dispatch: Dispatch<EditorAction>;
  /** Moves the editor to `route`, pushing a history entry. */
  navigate(route: EditorRoute): void;
  /** The canvas preview, which renders image exports. */
  preview: RefObject<PreviewHandle | null>;
  /** The provider's one draft session. */
  drafts: ReturnType<typeof createDraftSession>;
}

/** The commands the steps, dialogs and top bar call. */
export interface EditorCommands {
  /** Validates `next` and makes it the present; a failure shows a notice instead. */
  commit(next: StudioProject): void;
  /** Validates `next` and keeps the source and preparation; a failure shows a notice instead. */
  change(next: VizSpec): void;
  /** Steps back one edit. */
  undo(): void;
  /** Steps forward one edit. */
  redo(): void;
  /** Replaces the source rows and field metadata, and prepares them again. */
  editSource(source: DataRow[], sourceFields: StudioProject['sourceFields']): void;
  /** Applies a filter or summary to the source rows. */
  prepare(preparation: StudioProject['preparation']): void;
  /** Starts a new document from the sample `id` and opens Visualize on its last tab. */
  chooseSample(id: string): void;
  /**
   * Imports a project, a spec or delimited text, closes the dialog and opens Data.
   * @throws When `text` cannot be parsed; the import dialog shows the message.
   */
  importDocument(text: string, options: ImportOptions): void;
  /**
   * Applies an edited JSON spec to the document.
   * @throws When the JSON is invalid, unsupported, too large, or would change prepared rows.
   */
  applyJson(text: string): void;
  /** Sets the visualization's title, keeping the object form when the title has one. */
  rename(title: string): void;
  /** Reads the browser's draft again and commits it, or explains why there is none. */
  reopenDraft(): void;
  /** Exports the chart in the current format and shows a notice when it is ready or fails. */
  exportAs(): Promise<void>;
  /** Downloads the document as `openchart.studio.json`. */
  downloadProject(): void;
  /** Downloads the recovery draft stored under `key`. */
  downloadRecovery(key: string): void;
  /** Downloads `contents` as a file called `name`, as JSON unless `type` says otherwise. */
  saveFile(contents: string, name: string, type?: string): void;
}

/** The command set over `deps`. */
export function createCommands(_deps: CommandDeps): EditorCommands {
  throw new Error('not implemented');
}
