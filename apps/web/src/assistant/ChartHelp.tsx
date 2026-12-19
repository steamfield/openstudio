/** The Data step's shortcut to a reviewable assistant request. */
import { useEditor } from '../editor/EditorProvider';
import { Button } from '../ui';
import { NEXT_STEP_SUGGEST_REQUEST } from './chart-request';
import { useAssistantAvailable } from './useAssistantAvailable';

/** Open the composer for review. Only the author can start a suggestion or send a message. */
export function ChartHelp() {
  const { dispatch } = useEditor();
  if (!useAssistantAvailable()) return null;
  return (
    <div className="px-3 pb-3">
      <Button
        onPress={() =>
          dispatch({ type: 'assistantRequested', text: NEXT_STEP_SUGGEST_REQUEST, checks: [] })
        }
      >
        Ask the assistant to suggest charts
      </Button>
    </div>
  );
}
