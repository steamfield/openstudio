/**
 * Which chart and Undo line go with a moment of the agents demo. The answer is
 * read from the view the controller renders, never kept between renders, so a
 * jump back to an earlier turn shows that turn's chart again.
 */
import type { DemoView } from '@steamfield/ui/sequencer';
import type { AgentSession, ChangeState, SessionBody } from './agent-session';

/**
 * The state left by the last change step the view shows as finished, or null
 * before the first change (the import) has finished.
 */
export function changeInView(
  session: Pick<AgentSession, 'changes'>,
  view: Pick<DemoView<SessionBody>, 'entries'>,
): ChangeState | null {
  for (let at = view.entries.length - 1; at >= 0; at -= 1) {
    const entry = view.entries[at];
    const state = entry && session.changes.get(entry.index);
    if (state && entry.phase === 'done') return state;
  }
  return null;
}
