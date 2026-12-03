import type { JSX } from 'react';
import { stepFooter } from '../app/routes';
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
 * Renders nothing when neither destination exists, as on the waiting Data step.
 */

/** Back and Proceed for the current route. */
export function StepFooter({ waiting = false }: { waiting?: boolean }): JSX.Element | null {
  const { route, navigate, hasData, primaryAction } = useEditor();
  const { back, proceed } = stepFooter(route, hasData, waiting);
  if (!back && !proceed) return null;
  return (
    <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas p-3">
      {back && <Button onPress={() => navigate(back)}>Back</Button>}
      {proceed && (
        <span className="ml-auto">
          <Button
            variant={selectActionVariant(primaryAction, 'proceed')}
            onPress={() => navigate(proceed)}
          >
            Proceed
          </Button>
        </span>
      )}
    </div>
  );
}
