import { type JSX, useContext } from 'react';
import { stepFooter } from '../app/routes';
import { AssistantDisplayContext } from '../editor/assistant-display';
import { useEditor } from '../editor/EditorProvider';
import { selectActionVariant } from '../editor/state/selectors';
import { Button } from '../ui';

/**
 * The foot of each step's aside: "Back" and "Proceed" through Data, the four
 * Visualize tabs and Publish. Each press navigates, which pushes a history
 * entry, so the browser's back button undoes a Proceed. It is the last child of
 * the Data aside, the Visualize inspector and the Publish aside, and nothing
 * else renders a "Back" or "Proceed". Proceed is primary when `primaryAction`
 * is `proceed`, and secondary while another button or a render error leads.
 */

/** Back and Proceed for the current route. */
export function StepFooter(): JSX.Element {
  const { route, navigate, hasData, primaryAction } = useEditor();
  const assistant = useContext(AssistantDisplayContext);
  const setupOwnsPrimary = assistant?.setupVisible ?? false;
  const { back, proceed } = stepFooter(route, hasData);
  return (
    <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas p-3">
      {back && <Button onPress={() => navigate(back)}>Back</Button>}
      {proceed && (
        <span className="ml-auto">
          <Button
            variant={setupOwnsPrimary ? 'secondary' : selectActionVariant(primaryAction, 'proceed')}
            onPress={() => navigate(proceed)}
          >
            Proceed
          </Button>
        </span>
      )}
    </div>
  );
}
