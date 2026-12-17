import type { JSX, ReactNode } from 'react';
import { stepFooter } from '../app/routes';
import { useEditor } from '../editor/EditorProvider';
import { selectActionVariant } from '../editor/state/selectors';
import { Button } from '../ui';

/**
 * Walk the steps and Visualize tabs in order. Data names its destination so
 * authors can distinguish this path from Visualize, which resumes the last tab.
 * The waiting Data step has no footer.
 */
export function StepFooter({
  waiting = false,
  children,
}: {
  waiting?: boolean;
  children?: ReactNode;
}): JSX.Element | null {
  const { route, navigate, hasData, primaryAction } = useEditor();
  const { back, proceed } = stepFooter(route, hasData, waiting);
  if (!back && !proceed) return null;
  return (
    <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas p-3">
      {back && <Button onPress={() => navigate(back)}>Back</Button>}
      {children}
      {proceed && (
        <span className="ml-auto">
          <Button
            variant={selectActionVariant(primaryAction, 'proceed')}
            onPress={() => navigate(proceed)}
          >
            {proceed.name === 'visualize' && proceed.tab === 'chart-type'
              ? 'Choose chart type'
              : 'Proceed'}
          </Button>
        </span>
      )}
    </div>
  );
}
