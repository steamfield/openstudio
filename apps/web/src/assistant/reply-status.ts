/** Describes what is true of a reply's edits now, apart from the answer it gave. */

/** One line beside the original answer, with the history step it may offer. */
export interface ReplyStatus {
  kind: 'applied' | 'undone' | 'redone' | 'partial' | 'stopped' | 'superseded' | 'unverifiable';
  text: string;
  /** The reply's own step is the editor's next Undo or Redo. */
  action?: 'undo' | 'redo';
}
