import type { JSX } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { stepFooter } from '../editor/routes';
import { selectProceedVariant } from '../editor/selectors';
import { Button } from '../ui';

/**
 * The foot of each step's aside: "Back" and "Proceed" through Data, the four
 * Visualize tabs and Publish. Each press navigates, which pushes a history
 * entry, so the browser's back button undoes a Proceed. It is the last child of
 * the Data aside, the Visualize inspector and the Publish aside, and nothing
 * else renders a "Back" or "Proceed". Proceed is the screen's primary unless a
 * render error or a failed save puts its own action first.
 */

/** Back and Proceed for the current route. */
export function StepFooter(): JSX.Element {
  const { route, navigate, hasData, state } = useEditor();
  const { back, proceed } = stepFooter(route, hasData);
  return (
    <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas p-3">
      {back && <Button onPress={() => navigate(back)}>Back</Button>}
      {proceed && (
        <span className="ml-auto">
          <Button variant={selectProceedVariant(state)} onPress={() => navigate(proceed)}>
            Proceed
          </Button>
        </span>
      )}
    </div>
  );
}
