/** Inline notice shown while another tab owns the open chart. */

import { type JSX, useEffect, useRef, useState } from 'react';
import { Button, Dialog, Notice } from '../ui';
import { useEditor } from './EditorProvider';

const TAKE_OVER_FAILED =
  'Could not take over this chart. Close it in the other tab, then try again.';
const READ_ONLY_TITLE = 'This chart is open in another tab.';

/** Announces that another tab owns this chart and offers Take over as the primary action. */
export function ReadOnlyNotice(): JSX.Element | null {
  const { state, dispatch, takeOver, needsRecovery, downloadProject } = useEditor();
  const [confirming, setConfirming] = useState(false);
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
    setConfirming(false);
    setTakingOver(true);
    void Promise.resolve()
      .then(() => takeOver())
      .catch((error: unknown) => {
        console.error('Could not take over the chart.', error);
        if (mounted.current) {
          dispatch({
            type: 'noticeShown',
            message: TAKE_OVER_FAILED,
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
          <Button
            variant="primary"
            isDisabled={isTakingOver}
            onPress={() => (needsRecovery() ? setConfirming(true) : handleTakeOver())}
          >
            Take over
          </Button>
        }
      >
        You are viewing a read-only copy. Take over to edit here.
      </Notice>
      <Dialog
        isOpen={confirming}
        onOpenChange={setConfirming}
        title="Take over this chart?"
        actions={
          <>
            <Button autoFocus onPress={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              onPress={() => {
                setConfirming(false);
                downloadProject();
              }}
            >
              Download project
            </Button>
            <Button variant="primary" onPress={handleTakeOver}>
              Discard edits and take over
            </Button>
          </>
        }
      >
        Taking over replaces this tab’s unsaved edits with the latest saved chart. Download the
        project first to keep a copy.
      </Dialog>
    </section>
  );
}
