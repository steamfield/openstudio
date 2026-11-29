/** Inline notice shown while another tab owns the open chart. */

import { type JSX, useEffect, useRef, useState } from 'react';
import { Button, Notice } from '../ui';
import { useEditor } from './EditorProvider';
import { messageOf } from './errors';

const READ_ONLY_TITLE = 'This chart is open in another tab.';

/** Props for {@link ReadOnlyNotice}. */
export interface ReadOnlyNoticeProps {
  /** Called when the author presses Take over. */
  onTakeOver?: () => void;
}

/** Announces that another tab owns this chart and offers Take over as the primary action. */
export function ReadOnlyNotice({ onTakeOver }: ReadOnlyNoticeProps): JSX.Element | null {
  const { state, dispatch, takeOver } = useEditor();
  const [isTakingOver, setTakingOver] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (state.access !== 'viewer') return null;

  const handleTakeOver = (): void => {
    if (isTakingOver) return;
    setTakingOver(true);
    const run = onTakeOver ?? takeOver;
    void Promise.resolve()
      .then(() => run())
      .catch((error: unknown) => {
        console.error('Could not take over the chart.', error);
        if (mounted.current) {
          dispatch({
            type: 'noticeShown',
            message: `Could not take over this chart. ${messageOf(error)}`,
            tone: 'danger',
          });
        }
      })
      .finally(() => {
        if (mounted.current) setTakingOver(false);
      });
  };

  return (
    <section aria-label="Read-only notice" className="min-w-0 px-4">
      <Notice
        title={READ_ONLY_TITLE}
        actions={
          <Button variant="primary" isDisabled={isTakingOver} onPress={handleTakeOver}>
            Take over
          </Button>
        }
      >
        You are viewing a read-only copy. Take over to edit here.
      </Notice>
    </section>
  );
}
