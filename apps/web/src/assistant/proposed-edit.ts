/** Holds an assistant color edit that would change marks the author did not name. */

/** The paused edit as the conversation shows it. Nothing is applied until the author agrees. */
export interface ProposedEdit {
  replyId: string;
  /** The edit in the author's words, as its undo step would name it. */
  label: string;
  /** What else on the chart would change. */
  effect: string;
}
