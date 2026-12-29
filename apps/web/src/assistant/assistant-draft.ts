/** Keeps the text an author has typed for the open chart but not sent. */
import { useState } from 'react';
import type { FixedCohort } from '../opendata/request';

/** Unsent text with the groups and checks it was filled with. Emptying the text drops them. */
export interface AssistantDraft {
  text: string;
  cohort?: FixedCohort;
  checks?: string[];
}

/** The panel's unsent requests. A size review never replaces a half-written chart request. */
export function useAssistantDraft() {
  const [ordinary, setOrdinary] = useState<AssistantDraft>({ text: '' });
  const [sizeReview, setSizeReview] = useState<string>();
  return { ordinary, setOrdinary, sizeReview, setSizeReview };
}
