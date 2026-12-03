/**
 * The prefix on an Undo label for a change the assistant made, so a reader can
 * tell its steps from their own. The editor and the site's agents demo build
 * their labels with the functions below, so both name a step the same way.
 */
export const ASSISTANT_LABEL_PREFIX = 'Assistant: ';

/**
 * The Undo label of one assistant reply's changes, which the editor records as a single
 * step named after the reply's first change (its operation label, such as "Highlight Renewables").
 */
export function assistantReplyLabel(firstChangeLabel: string): string {
  return `${ASSISTANT_LABEL_PREFIX}${firstChangeLabel}`;
}

/** The Undo label of a suggested chart the reader picked, named after the suggestion's title. */
export function pickedCandidateLabel(candidateTitle: string): string {
  return `${ASSISTANT_LABEL_PREFIX}${candidateTitle}`;
}
