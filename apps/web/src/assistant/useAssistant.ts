/** Binds the open chart's assistant session to React. */

import type { AssistantSession, AssistantView } from './assistant-session';

/** The open chart's session and its current view. Lane 4/a implements it. */
export function useAssistant(): { view: AssistantView; session: AssistantSession } {
  throw new Error('useAssistant is not implemented yet.');
}
